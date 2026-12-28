using System.Globalization;
using System.Text;
using System.Text.Json;

namespace Head.Update;

/// <summary>Bản phát hành đã kiểm tra chữ ký, kèm gói cho máy này.</summary>
/// <param name="RawManifest">Nguyên văn tệp mô tả đã kiểm tra chữ ký.</param>
public sealed record ReleaseInfo(
    ReleaseManifest Manifest, TrustedKey Key, ReleasePackage Package, UpdateSource? Source, byte[] RawManifest, byte[] RawSignature);

/// <summary>Bản mới đã tải (hoặc lấy từ tệp) và kiểm tra xong, chờ khởi động lại để cài.</summary>
public sealed record StagedUpdate(ReleaseInfo Release, string PackagePath, string Origin);

/// <summary>
/// Điều phối cập nhật cho cầu nối: kiểm tra qua mạng, tải, lấy từ tệp <c>.headupdate</c>, cài. Mọi đường đều qua cùng một
/// bước kiểm tra (<see cref="Accept"/>): chữ ký Ed25519 bằng khóa nhúng, sản phẩm, kênh, phiên bản mới hơn bản đang chạy,
/// gói đúng máy; gói kiểm tra cỡ và SHA-256 khi lấy về và một lần nữa ngay trước khi cài.
/// </summary>
public sealed class UpdateManager
{
    private readonly object gate = new();
    private readonly TrustedKeyList keys;
    private readonly SourceList sources;
    private readonly UpdateClient? client;
    private readonly string rid;
    private readonly TimeProvider clock;

    public UpdateManager(
        string dataDirectory, string appVersion, AppLocation location, TrustedKeyList keys, SourceList sources, UpdateClient? client,
        string? rid = null, TimeProvider? clock = null, Func<string, bool>? previousKept = null)
    {
        CurrentText = appVersion.Split('+')[0];
        Current = SemVersion.Parse(CurrentText);
        this.keys = keys;
        this.sources = sources;
        this.client = client;
        this.rid = rid ?? UpdatePlatform.CurrentRid;
        this.clock = clock ?? TimeProvider.System;
        Installer = new UpdateInstaller(dataDirectory, location, this.clock) { PreviousKept = previousKept };
        LastCheck = ReadCheck();
        Staged = LoadStaged();
    }

    public SemVersion Current { get; }

    public string CurrentText { get; }

    public UpdateInstaller Installer { get; }

    public bool HasKeys => keys.Keys.Length > 0;

    public bool HasSources => sources.Sources.Length > 0;

    public string Rid => rid;

    /// <summary>Bản mới hơn tìm thấy ở lần kiểm tra gần nhất trong lần chạy này.</summary>
    public ReleaseInfo? Latest { get; private set; }

    public CheckRecord? LastCheck { get; private set; }

    public StagedUpdate? Staged { get; private set; }

    /// <summary>Đang tải: số byte đã nhận và tổng.</summary>
    public (long Received, long Total)? Download { get; private set; }

    /// <summary>Bản đang chạy cũ hơn bản tối thiểu mà bản phát hành mới nhất yêu cầu (chỉ cảnh báo, không chặn dùng).</summary>
    public SemVersion? RequiredMinimum
    {
        get
        {
            var manifest = Staged?.Release.Manifest ?? Latest?.Manifest;
            return manifest?.Minimum is { } minimum && Current.CompareTo(minimum) < 0 ? minimum : null;
        }
    }

    private string StagedDirectory => Path.Combine(Installer.UpdatesDirectory, "staged");

    private string CheckPath => Path.Combine(Installer.UpdatesDirectory, "check.json");

    /// <summary>Hỏi nguồn phát hành. Trả về bản mới hơn, hoặc null khi đang dùng bản mới nhất.</summary>
    public async Task<ReleaseInfo?> CheckAsync(CancellationToken cancel)
    {
        if (client is null || !HasSources)
        {
            throw new UpdateException("update.network", "Bản này không có nguồn cập nhật qua mạng. Cập nhật từ tệp do đơn vị phát hành gửi.");
        }

        RequireKeys();
        var (manifest, signature, source) = await client.FetchAsync(sources, cancel).ConfigureAwait(false);
        var info = Accept(manifest, signature, source, requireNewer: false, filePackages: null);
        var newer = info.Manifest.SemVersion.CompareTo(Current) > 0 ? info : null;
        lock (gate)
        {
            Latest = newer;
            LastCheck = new CheckRecord(Stamp(clock.GetUtcNow()), info.Manifest.Version);
        }

        WriteCheck(LastCheck);
        return newer;
    }

    /// <summary>Tải gói của bản mới tìm được, kiểm tra, giữ trong <c>updates/staged</c>.</summary>
    public async Task<StagedUpdate> DownloadAsync(IProgress<long>? progress, CancellationToken cancel)
    {
        var info = Latest ?? throw new UpdateException("update.nothing", "Chưa có bản mới để tải. Kiểm tra cập nhật trước.");
        if (client is null || info.Source is null)
        {
            throw new UpdateException("update.network", "Không có nguồn để tải.");
        }

        Installer.RequireWritable();
        var directory = ResetStaging(info, "network");
        var target = Path.Combine(directory, info.Package.File);
        var part = target + ".part";
        lock (gate)
        {
            Download = (0, info.Package.Size);
        }

        try
        {
            // Báo ngay trên luồng tải (không qua Progress<T>, vốn đẩy sang luồng khác và có thể đến sau khi đã tải xong).
            var report = new SyncProgress(received =>
            {
                lock (gate)
                {
                    Download = (received, info.Package.Size);
                }

                progress?.Report(received);
            });
            await client.DownloadAsync(info.Source.PackageUri(info.Manifest.Version, info.Package.File), part, info.Package.Size, report, cancel)
                .ConfigureAwait(false);
            PackageFile.Verify(part, info.Package);
            File.Move(part, target, overwrite: true);
            var staged = new StagedUpdate(info, target, "network");
            lock (gate)
            {
                Staged = staged;
            }

            return staged;
        }
        catch
        {
            UpdateInstaller.DeletePath(directory);
            throw;
        }
        finally
        {
            lock (gate)
            {
                Download = null;
            }
        }
    }

    /// <summary>Lấy bản mới từ tệp <c>.headupdate</c>: kiểm tra như qua mạng, chép gói vào <c>updates/staged</c>.</summary>
    public StagedUpdate StageFile(string path)
    {
        RequireKeys();
        var content = OfflinePackage.Read(path);
        var info = Accept(content.Manifest, content.Signature, null, requireNewer: true, content.Packages);
        Installer.RequireWritable();
        var directory = ResetStaging(info, "file:" + Path.GetFileName(path));
        var target = Path.Combine(directory, info.Package.File);
        try
        {
            OfflinePackage.ExtractPackage(path, info.Package, target);
        }
        catch
        {
            UpdateInstaller.DeletePath(directory);
            throw;
        }

        var staged = new StagedUpdate(info, target, "file:" + Path.GetFileName(path));
        lock (gate)
        {
            Staged = staged;
        }

        return staged;
    }

    /// <summary>Bỏ bản đã tải.</summary>
    public void Discard()
    {
        lock (gate)
        {
            Staged = null;
        }

        UpdateInstaller.DeletePath(StagedDirectory);
    }

    /// <summary>
    /// Cài bản đã tải: kiểm tra lại chữ ký và gói (tệp có thể bị sửa trong lúc chờ), đặt vào chỗ bản đang chạy. Trả về đường
    /// dẫn cần chạy; người gọi khóa phiên trước, chạy bản mới rồi đóng cửa sổ.
    /// </summary>
    /// <param name="discardPrevious">Người dùng đồng ý bỏ tệp chạy cũ chưa lưu được (<see cref="UpdateInstaller.RequirePreviousKept"/>).</param>
    public string Apply(bool discardPrevious = false)
    {
        var staged = Staged ?? throw new UpdateException("update.nothing", "Chưa có bản mới đã tải.");
        var manifest = File.ReadAllBytes(Path.Combine(StagedDirectory, OfflinePackage.ManifestName));
        var signature = File.ReadAllBytes(Path.Combine(StagedDirectory, OfflinePackage.SignatureName));
        var info = Accept(manifest, signature, staged.Release.Source, requireNewer: true, filePackages: null);
        PackageFile.Verify(staged.PackagePath, info.Package);
        var path = Installer.Install(staged.PackagePath, CurrentText, info.Manifest.Version, info.Manifest.Notes, discardPrevious);
        lock (gate)
        {
            Staged = null;
        }

        return path;
    }

    /// <summary>Kiểm tra một bản phát hành (chữ ký, dạng, phiên bản, gói cho máy này).</summary>
    public ReleaseInfo Accept(byte[] manifestBytes, byte[] signature, UpdateSource? source, bool requireNewer, IReadOnlyList<string>? filePackages)
    {
        var key = ReleaseSignature.Verify(manifestBytes, signature, keys);
        var manifest = ReleaseManifest.Parse(manifestBytes, sources.Channel);
        if (requireNewer && manifest.SemVersion.CompareTo(Current) <= 0)
        {
            throw new UpdateException("update.notNewer", $"Tệp là bản {manifest.Version}, không mới hơn bản đang dùng ({CurrentText}).");
        }

        var package = manifest.Packages.GetValueOrDefault(rid);
        if (filePackages is not null && (package is null || !filePackages.Contains(package.File)))
        {
            var other = manifest.Packages.FirstOrDefault(p => filePackages.Contains(p.Value.File));
            var need = package is null ? "" : $" Cần tệp {OfflinePackage.FileName(package)}.";
            throw new UpdateException(
                "update.platform",
                other.Key is null
                    ? "Tệp không có gói cho máy này." + need
                    : $"Tệp dành cho {UpdatePlatform.Label(other.Key)}; máy này chạy {UpdatePlatform.Label(rid)}.{need}");
        }

        if (package is null)
        {
            throw new UpdateException("update.platform", $"Bản {manifest.Version} chưa có gói cho {UpdatePlatform.Label(rid)}.");
        }

        return new ReleaseInfo(manifest, key, package, source, manifestBytes, signature);
    }

    private void RequireKeys()
    {
        if (!HasKeys)
        {
            throw new UpdateException("update.noKeys", "Bản HEAD này chưa có khóa phát hành nên không cập nhật được. Tải bản mới để cài bằng tay.");
        }
    }

    private string ResetStaging(ReleaseInfo info, string origin)
    {
        lock (gate)
        {
            Staged = null;
        }

        UpdateInstaller.DeletePath(StagedDirectory);
        Directory.CreateDirectory(StagedDirectory);
        // Giữ nguyên văn tệp mô tả và chữ ký để kiểm tra lại trước khi cài, kể cả ở lần chạy sau.
        File.WriteAllBytes(Path.Combine(StagedDirectory, OfflinePackage.ManifestName), info.RawManifest);
        File.WriteAllBytes(Path.Combine(StagedDirectory, OfflinePackage.SignatureName), info.RawSignature);
        File.WriteAllText(Path.Combine(StagedDirectory, "origin.txt"), origin, Encoding.UTF8);
        return StagedDirectory;
    }

    private StagedUpdate? LoadStaged()
    {
        try
        {
            var manifestPath = Path.Combine(StagedDirectory, OfflinePackage.ManifestName);
            var signaturePath = Path.Combine(StagedDirectory, OfflinePackage.SignatureName);
            var originPath = Path.Combine(StagedDirectory, "origin.txt");
            if (!File.Exists(manifestPath) || !File.Exists(signaturePath) || !File.Exists(originPath))
            {
                UpdateInstaller.DeletePath(StagedDirectory);
                return null;
            }

            var info = Accept(File.ReadAllBytes(manifestPath), File.ReadAllBytes(signaturePath), null, requireNewer: true, filePackages: null);
            var package = Path.Combine(StagedDirectory, info.Package.File);
            PackageFile.Verify(package, info.Package);
            return new StagedUpdate(info, package, File.ReadAllText(originPath, Encoding.UTF8).Trim());
        }
        catch (Exception ex) when (ex is UpdateException or IOException or UnauthorizedAccessException)
        {
            UpdateInstaller.DeletePath(StagedDirectory);
            return null;
        }
    }

    private CheckRecord? ReadCheck()
    {
        try
        {
            return File.Exists(CheckPath) ? JsonSerializer.Deserialize(File.ReadAllBytes(CheckPath), UpdateJsonContext.Default.CheckRecord) : null;
        }
        catch (Exception ex) when (ex is JsonException or IOException)
        {
            return null;
        }
    }

    private void WriteCheck(CheckRecord? record)
    {
        try
        {
            Directory.CreateDirectory(Installer.UpdatesDirectory);
            File.WriteAllBytes(CheckPath, JsonSerializer.SerializeToUtf8Bytes(record!, UpdateJsonContext.Default.CheckRecord));
        }
        catch (IOException)
        {
        }
    }

    private sealed class SyncProgress(Action<long> report) : IProgress<long>
    {
        public void Report(long value) => report(value);
    }

    private static string Stamp(DateTimeOffset at) =>
        at.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
}
