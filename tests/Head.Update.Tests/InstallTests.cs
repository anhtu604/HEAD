using System.Net;
using System.Text;
using static Head.Update.Tests.ReleaseTests;

namespace Head.Update.Tests;

public sealed class InstallTests
{
    [Theory]
    [InlineData("win-x64")]
    [InlineData("osx-arm64")]
    [InlineData("linux-x64")]
    public void Update_from_file_installs_confirms_and_cleans_up(string rid)
    {
        using var key = new TestKey();
        using var temp = new TempDir();
        var release = TestRelease.Build(temp.Sub("release"), "2.0.1", key).Directory;
        var app = TestRelease.InstalledApp(temp.Sub("app"), "2.0.0", rid);
        var data = temp.Sub("data");
        var manager = Manager(data, "2.0.0", app, key, rid);

        var staged = manager.StageFile(TestRelease.Offline(release, "2.0.1", rid));
        Assert.Equal("2.0.1", staged.Release.Manifest.Version);
        Assert.Equal("primary", staged.Release.Key.Role);
        Assert.StartsWith("file:", staged.Origin, StringComparison.Ordinal);

        // Bản đã lấy từ tệp còn đó ở lần chạy sau (người dùng chọn "Để sau").
        manager = Manager(data, "2.0.0", app, key, rid);
        Assert.Equal("2.0.1", manager.Staged?.Release.Manifest.Version);

        var launch = manager.Apply();
        Assert.Equal(app.Path, launch);
        Assert.StartsWith("HEAD 2.0.1 " + rid, Executable(app));
        Assert.Contains("2.0.0", Executable(app, previous: manager.Installer.PreviousPath), StringComparison.Ordinal);
        Assert.Equal("applied", manager.Installer.ReadState()!.Status);
        Assert.Null(manager.Staged);

        // Bản mới chạy, mở được CSDL: xóa bản cũ; thông báo hiện một lần rồi xóa trạng thái.
        var updated = Manager(data, "2.0.1", app, key, rid);
        Assert.False(updated.Installer.CanRollback("2.0.0"));
        Assert.True(updated.Installer.CanRollback("2.0.1"));
        updated.Installer.Confirm("2.0.1");
        Assert.False(File.Exists(updated.Installer.PreviousPath) || Directory.Exists(updated.Installer.PreviousPath));
        Assert.Equal("confirmed", updated.Installer.ReadState()!.Status);
        Assert.False(Directory.Exists(Path.Combine(data, "updates", "staged")));
        updated.Installer.Acknowledge();
        Assert.Null(updated.Installer.ReadState());
        Assert.Empty(Directory.GetFileSystemEntries(Path.GetDirectoryName(app.Path)!, ".head-update-*"));
    }

    /// <summary>QĐ-T93: tệp chạy cũ chỉ bị xóa khi đã nằm trong bản lưu.</summary>
    [Fact]
    public void Previous_program_is_deleted_only_after_it_has_been_kept()
    {
        using var key = new TestKey();
        using var temp = new TempDir();
        var app = TestRelease.InstalledApp(temp.Sub("app"), "2.0.0", "win-x64");
        var data = temp.Sub("data");
        var kept = false;
        UpdateManager At(string version) => new(data, version, app, new TrustedKeyList(1, [key.Trusted]), TestRelease.NoSources, null, "win-x64", previousKept: _ => kept);
        void Stage(UpdateManager manager, string version) =>
            manager.StageFile(TestRelease.Offline(TestRelease.Build(temp.Sub("release-" + version), version, key, ["win-x64"]).Directory, version, "win-x64"));

        var manager = At("2.0.0");
        Stage(manager, "2.0.1");
        manager.Apply();

        var updated = At("2.0.1");
        var previous = updated.Installer.PreviousPath;
        updated.Installer.Cleanup();
        updated.Installer.Confirm("2.0.1");
        updated.Installer.Cleanup();
        Assert.Equal("confirmed", updated.Installer.ReadState()!.Status);
        updated.Installer.Acknowledge();
        updated.Installer.Cleanup();
        Assert.Contains("2.0.0", File.ReadAllText(previous), StringComparison.Ordinal);

        // Cập nhật tiếp: dừng để hỏi, chưa đổi gì; đồng ý thì làm.
        Stage(updated, "2.0.2");
        Assert.Equal("update.previousKept", Code(() => updated.Apply()));
        Assert.StartsWith("HEAD 2.0.1", Executable(app));
        Assert.Contains("2.0.0", File.ReadAllText(previous), StringComparison.Ordinal);
        Assert.Equal("2.0.2", updated.Staged?.Release.Manifest.Version);
        updated.Apply(discardPrevious: true);
        Assert.StartsWith("HEAD 2.0.2", Executable(app));
        Assert.Contains("2.0.1", File.ReadAllText(previous), StringComparison.Ordinal);

        // Lưu được ở lần mở sau thì dọn, kể cả khi thông báo đã đóng.
        var next = At("2.0.2");
        next.Installer.Confirm("2.0.2");
        next.Installer.Acknowledge();
        Assert.True(File.Exists(previous));
        kept = true;
        next.Installer.Cleanup();
        Assert.False(File.Exists(previous));
    }

    [Fact]
    public void Failed_migration_rolls_back_to_previous_version()
    {
        using var key = new TestKey();
        using var temp = new TempDir();
        var release = TestRelease.Build(temp.Sub("release"), "2.0.1", key, ["win-x64"]).Directory;
        var app = TestRelease.InstalledApp(temp.Sub("app"), "2.0.0", "win-x64");
        var data = temp.Sub("data");
        var manager = Manager(data, "2.0.0", app, key, "win-x64");
        manager.StageFile(TestRelease.Offline(release, "2.0.1", "win-x64"));
        manager.Apply();

        var updated = Manager(data, "2.0.1", app, key, "win-x64");
        Assert.Equal(app.Path, updated.Installer.Rollback("2.0.1"));
        Assert.StartsWith("HEAD 2.0.0", Executable(app));
        var state = updated.Installer.ReadState()!;
        Assert.Equal(("rolledBack", "2.0.0", "2.0.1"), (state.Status, state.From, state.To));
        Assert.Equal("update.noRollback", Code(() => updated.Installer.Rollback("2.0.1")));

        // Bản cũ khởi động lại: dọn bản lỗi, hiện thông báo rồi xóa trạng thái.
        var old = Manager(data, "2.0.0", app, key, "win-x64");
        old.Installer.Cleanup();
        Assert.Empty(Directory.GetFileSystemEntries(Path.GetDirectoryName(app.Path)!, ".head-update-*"));
        old.Installer.Acknowledge();
        Assert.Null(old.Installer.ReadState());
    }

    [Fact]
    public void Update_file_is_rejected_when_not_newer_wrong_platform_tampered_or_untrusted()
    {
        using var key = new TestKey();
        using var stranger = new TestKey();
        using var temp = new TempDir();
        var app = TestRelease.InstalledApp(temp.Sub("app"), "2.0.1", "win-x64");
        var manager = Manager(temp.Sub("data"), "2.0.1", app, key, "win-x64");

        var same = TestRelease.Build(temp.Sub("same"), "2.0.1", key, ["win-x64"]).Directory;
        var ex = Assert.Throws<UpdateException>(() => manager.StageFile(TestRelease.Offline(same, "2.0.1", "win-x64")));
        Assert.Equal("update.notNewer", ex.Code);
        Assert.Contains("không mới hơn bản đang dùng (2.0.1)", ex.Message, StringComparison.Ordinal);

        var mac = TestRelease.Build(temp.Sub("mac"), "2.0.2", key).Directory;
        ex = Assert.Throws<UpdateException>(() => manager.StageFile(TestRelease.Offline(mac, "2.0.2", "osx-arm64")));
        Assert.Equal("update.platform", ex.Code);
        Assert.Equal("Tệp dành cho macOS (chip Apple); máy này chạy Windows. Cần tệp HEAD_2.0.2_windows_x64.headupdate.", ex.Message);

        var noWindows = TestRelease.Build(temp.Sub("linux"), "2.0.2", key, ["linux-x64"]).Directory;
        Assert.Equal("update.platform", Code(() => manager.StageFile(TestRelease.Offline(noWindows, "2.0.2", "linux-x64"))));

        var untrusted = TestRelease.Build(temp.Sub("untrusted"), "2.0.2", stranger, ["win-x64"]).Directory;
        Assert.Equal("update.signature", Code(() => manager.StageFile(TestRelease.Offline(untrusted, "2.0.2", "win-x64"))));

        // Gói trong tệp bị thay (cùng cỡ, khác nội dung): chữ ký của tệp mô tả vẫn đúng nhưng sai mã băm.
        var good = TestRelease.Build(temp.Sub("good"), "2.0.2", key, ["win-x64"]);
        var package = Path.Combine(good.Directory, "HEAD_2.0.2_windows_x64.exe");
        var bytes = File.ReadAllBytes(package);
        bytes[^1] ^= 1;
        File.WriteAllBytes(package, bytes);
        var swapped = Path.Combine(temp.Path, "swapped.headupdate");
        OfflinePackage.Write(swapped, good.Manifest, good.Signature, package, "HEAD_2.0.2_windows_x64.exe");
        Assert.Equal("update.package", Code(() => manager.StageFile(swapped)));

        var notZip = Path.Combine(temp.Path, "x.headupdate");
        File.WriteAllText(notZip, "không phải zip");
        Assert.Equal("update.file", Code(() => manager.StageFile(notZip)));
        Assert.Null(manager.Staged);
    }

    [Fact]
    public void Staged_package_is_checked_again_before_install()
    {
        using var key = new TestKey();
        using var temp = new TempDir();
        var release = TestRelease.Build(temp.Sub("release"), "2.0.1", key, ["win-x64"]).Directory;
        var app = TestRelease.InstalledApp(temp.Sub("app"), "2.0.0", "win-x64");
        var manager = Manager(temp.Sub("data"), "2.0.0", app, key, "win-x64");
        var staged = manager.StageFile(TestRelease.Offline(release, "2.0.1", "win-x64"));
        var bytes = File.ReadAllBytes(staged.PackagePath);
        bytes[10] ^= 1;
        File.WriteAllBytes(staged.PackagePath, bytes);

        Assert.Equal("update.package", Code(() => manager.Apply()));
        Assert.StartsWith("HEAD 2.0.0", Executable(app));
        Assert.Null(manager.Installer.ReadState());
    }

    [Fact]
    public void Development_build_and_read_only_folder_cannot_update()
    {
        Assert.NotNull(AppLocation.Detect("C:/x/HEAD.exe", singleFile: false, macOS: false).Problem);
        Assert.Null(AppLocation.Detect("C:/x/HEAD.exe", singleFile: true, macOS: false).Problem);
        var bundle = AppLocation.Detect("/Applications/HEAD.app/Contents/MacOS/HEAD", singleFile: true, macOS: true);
        Assert.True(bundle.IsBundle);
        Assert.Equal("/Applications/HEAD.app", bundle.Path.Replace('\\', '/'));
        Assert.False(AppLocation.Detect("/opt/head/HEAD", singleFile: true, macOS: true).IsBundle);

        using var key = new TestKey();
        using var temp = new TempDir();
        var release = TestRelease.Build(temp.Sub("release"), "2.0.1", key, ["win-x64"]).Directory;
        var dev = new AppLocation(false, Path.Combine(temp.Path, "HEAD.exe"), "Bản dựng phát triển.");
        var manager = Manager(temp.Sub("data"), "2.0.0", dev, key, "win-x64");
        Assert.Equal("update.notInstallable", Code(() => manager.StageFile(TestRelease.Offline(release, "2.0.1", "win-x64"))));

        var missing = new AppLocation(false, Path.Combine(temp.Path, "không-có", "HEAD.exe"), null);
        manager = Manager(temp.Sub("data2"), "2.0.0", missing, key, "win-x64");
        Assert.Equal("update.readOnly", Code(() => manager.StageFile(TestRelease.Offline(release, "2.0.1", "win-x64"))));
    }

    [Fact]
    public void Referenced_assemblies_are_loaded_before_the_swap()
    {
        Assert.True(UpdateInstaller.PreloadAssemblies() > 20);
        Assert.Contains(AppDomain.CurrentDomain.GetAssemblies(), a => a.GetName().Name == "System.Diagnostics.Process");
    }

    [Fact]
    public void No_embedded_keys_means_no_update()
    {
        using var temp = new TempDir();
        var app = TestRelease.InstalledApp(temp.Sub("app"), "2.0.0", "win-x64");
        var manager = new UpdateManager(temp.Sub("data"), "2.0.0", app, new TrustedKeyList(1, []), TestRelease.NoSources, null, "win-x64");
        Assert.False(manager.HasKeys);
        Assert.Equal("update.noKeys", Code(() => manager.StageFile(Path.Combine(temp.Path, "x.headupdate"))));
    }

    [Fact]
    public async Task Network_check_tries_sources_in_order_and_downloads_verified_package()
    {
        using var key = new TestKey();
        using var temp = new TempDir();
        var release = TestRelease.Build(temp.Sub("release"), "2.0.1", key, ["win-x64", "linux-x64"], minimum: "2.0.1");
        var handler = new FakeHandler(release.Directory);
        var sources = new SourceList(1, "stable",
        [
            new UpdateSource("hỏng", "https://down.example/release.json", "https://down.example/release.json.sig", "https://down.example/{version}/"),
            new UpdateSource("chính", "https://ok.example/latest/release.json", "https://ok.example/latest/release.json.sig", "https://ok.example/v{version}/"),
        ]);
        var app = TestRelease.InstalledApp(temp.Sub("app"), "2.0.0", "win-x64");
        var data = temp.Sub("data");
        var manager = new UpdateManager(
            data, "2.0.0+abc", app, new TrustedKeyList(1, [key.Trusted]), sources, new UpdateClient(new HttpClient(handler)), "win-x64");

        var latest = await manager.CheckAsync(CancellationToken.None);
        Assert.Equal("2.0.1", latest?.Manifest.Version);
        Assert.Equal("chính", latest?.Source?.Name);
        Assert.Equal("2.0.1", manager.LastCheck?.Latest);
        Assert.Equal("2.0.1", manager.RequiredMinimum?.ToString());

        var reported = new List<long>();
        var staged = await manager.DownloadAsync(new SyncProgress(reported.Add), CancellationToken.None);
        Assert.Equal("network", staged.Origin);
        Assert.Contains("https://ok.example/v2.0.1/HEAD_2.0.1_windows_x64.exe", handler.Requests);
        Assert.Equal(staged.Release.Package.Size, reported[^1]);
        Assert.Null(manager.Download);

        // Bản đang chạy đã mới nhất: không có bản mới, vẫn ghi lần kiểm tra.
        var current = new UpdateManager(
            temp.Sub("data2"), "2.0.1", app, new TrustedKeyList(1, [key.Trusted]), sources, new UpdateClient(new HttpClient(handler)), "win-x64");
        Assert.Null(await current.CheckAsync(CancellationToken.None));
        Assert.Equal("2.0.1", current.LastCheck?.Latest);
        Assert.Null(current.RequiredMinimum);

        // Máy chủ gửi gói khác: sai mã băm, không giữ lại gì.
        handler.Corrupt = true;
        await manager.CheckAsync(CancellationToken.None);
        var ex = await Assert.ThrowsAsync<UpdateException>(() => manager.DownloadAsync(null, CancellationToken.None));
        Assert.Equal("update.package", ex.Code);
        Assert.False(Directory.Exists(Path.Combine(data, "updates", "staged")));

        handler.Offline = true;
        ex = await Assert.ThrowsAsync<UpdateException>(() => manager.CheckAsync(CancellationToken.None));
        Assert.Equal("update.network", ex.Code);

        // Kết nối được nhưng chưa có bản phát hành (mọi nguồn trả 404): báo riêng, không báo mất mạng.
        var empty = new UpdateManager(
            temp.Sub("data3"), "2.0.0", app, new TrustedKeyList(1, [key.Trusted]),
            new SourceList(1, "stable", [new UpdateSource("trống", "https://ok.example/none/x.json", "https://ok.example/none/x.json.sig", "https://ok.example/v{version}/")]),
            new UpdateClient(new HttpClient(new FakeHandler(temp.Sub("trong")))), "win-x64");
        ex = await Assert.ThrowsAsync<UpdateException>(() => empty.CheckAsync(CancellationToken.None));
        Assert.Equal("update.unpublished", ex.Code);
        Assert.DoesNotContain(handler.Headers, h => h.Contains("Cookie", StringComparison.OrdinalIgnoreCase));
    }

    private static UpdateManager Manager(string data, string version, AppLocation app, TestKey key, string rid) =>
        new(data, version, app, new TrustedKeyList(1, [key.Trusted]), TestRelease.NoSources, null, rid);

    private static string Executable(AppLocation app, string? previous = null)
    {
        var root = previous ?? app.Path;
        return File.ReadAllText(app.IsBundle ? Path.Combine(root, "Contents", "MacOS", "HEAD") : root, Encoding.UTF8);
    }

    private sealed class SyncProgress(Action<long> report) : IProgress<long>
    {
        public void Report(long value) => report(value);
    }

    /// <summary>Máy chủ giả: down.example luôn lỗi; ok.example trả các tệp trong thư mục phát hành.</summary>
    private sealed class FakeHandler(string directory) : HttpMessageHandler
    {
        public List<string> Requests { get; } = [];

        public List<string> Headers { get; } = [];

        public bool Corrupt { get; set; }

        public bool Offline { get; set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var uri = request.RequestUri!;
            Requests.Add(uri.ToString());
            Headers.AddRange(request.Headers.Select(h => h.Key));
            if (Offline || uri.Host == "down.example")
            {
                throw new HttpRequestException("Không kết nối được.");
            }

            var path = Path.Combine(directory, Uri.UnescapeDataString(uri.Segments[^1]));
            if (!File.Exists(path))
            {
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NotFound));
            }

            var bytes = File.ReadAllBytes(path);
            if (Corrupt && path.EndsWith(".exe", StringComparison.Ordinal))
            {
                bytes[0] ^= 1;
            }

            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) });
        }
    }
}
