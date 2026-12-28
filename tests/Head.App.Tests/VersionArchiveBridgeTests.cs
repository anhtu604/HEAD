using System.Text.Json.Nodes;
using Head.Data;
using Head.Session;
using Head.Update;

namespace Head.App.Tests;

/// <summary>Giữ lại bản cũ (QĐ-T93) ở cầu nối: chặn lệnh trong lúc lưu, thông báo và lỗi gửi giao diện.</summary>
public sealed class VersionArchiveBridgeTests : IDisposable
{
    private const string Password = "mat-khau-thu-nghiem-1";
    private readonly DirectoryInfo root = Directory.CreateTempSubdirectory("head-ban-cu-");
    private readonly string data;
    private readonly AppLocation location;

    public VersionArchiveBridgeTests()
    {
        data = root.CreateSubdirectory("data").FullName;
        location = new AppLocation(false, Path.Combine(root.FullName, "HEAD.exe"), null);
        File.WriteAllText(location.Path, "HEAD 2.1.0");
        using var old = new SessionManager(data, "2.0.3");
        old.CreateAccount("Cán bộ thử", Password, withRecovery: false);
    }

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        root.Delete(recursive: true);
    }

    private UpdateManager Manager(VersionArchive archive) =>
        new(data, "2.1.0", location, new TrustedKeyList(1, []), new SourceList(1, "stable", []), null, "win-x64", previousKept: archive.HasProgram);

    [Fact]
    public void Commands_wait_until_the_old_version_is_kept()
    {
        var archive = new VersionArchive(data, "2.1.0");
        using var session = new SessionManager(data, "2.1.0") { Archive = archive };
        var preparing = new TaskCompletionSource();
        var bridge = new SessionBridge(session) { Preparing = preparing.Task };
        var update = new UpdateBridge(Manager(archive), session, archive) { Preparing = preparing.Task };
        var before = File.ReadAllBytes(Path.Combine(data, "head.db"));

        Assert.True((bool)bridge.Invoke("session.status", null)!["preparing"]!);
        foreach (var method in new[] { "session.unlock", "session.create", "session.reset", "session.unlockRecovery" })
        {
            Assert.Equal("session.preparing", Assert.Throws<BridgeException>(() => bridge.Invoke(method, new JsonObject { ["password"] = Password })).Code);
        }

        Assert.Equal("session.preparing", Assert.Throws<BridgeException>(() => update.PrepareRestart("update.apply")).Code);
        Assert.Equal(before, File.ReadAllBytes(Path.Combine(data, "head.db")));

        archive.Run(null);
        preparing.SetResult();
        Assert.False((bool)bridge.Invoke("session.status", null)!["preparing"]!);
        Assert.Equal("Success", (string)bridge.Invoke("session.unlock", new JsonObject { ["password"] = Password })!["outcome"]!);
    }

    [Fact]
    public void Update_without_the_updater_still_announces_the_new_version_and_where_the_copy_is()
    {
        var archive = new VersionArchive(data, "2.1.0");
        archive.Run(null);
        using var session = new SessionManager(data, "2.1.0") { Archive = archive };
        var update = new UpdateBridge(Manager(archive), session, archive);
        var status = update.Invoke("update.status", null)!;
        Assert.Equal(("confirmed", "", "2.1.0"), ((string)status["last"]!["status"]!, (string)status["last"]!["from"]!, (string)status["last"]!["to"]!));
        Assert.False((bool)status["canRollback"]!);
        Assert.Equal(archive.List()[0].Path, (string)status["archive"]!["path"]!);
        Assert.Null(status["archive"]!["error"]);

        // Hiện một lần, kể cả sau khi mở lại.
        status = update.Invoke("update.ack", null)!;
        Assert.Null(status["last"]);
        Assert.Null(status["archive"]);
        var next = new VersionArchive(data, "2.1.0");
        next.Run(null);
        Assert.Null(next.Notice);
    }

    [Fact]
    public void Failure_is_shown_before_unlocking_and_blocks_replacing_the_old_program()
    {
        var installer = new UpdateInstaller(data, location);
        File.WriteAllText(installer.PreviousPath, "HEAD 2.0.3");
        Directory.CreateDirectory(Path.Combine(data, "updates"));
        File.WriteAllText(Path.Combine(data, "updates", "state.json"), new JsonObject
        {
            ["format"] = 1, ["status"] = "applied", ["from"] = "2.0.3", ["to"] = "2.1.0", ["previousPath"] = installer.PreviousPath, ["at"] = "", ["appPath"] = location.Path, ["isBundle"] = false,
        }.ToJsonString());
        var previous = Program.PreviousProgram(installer, "2.1.0")!;
        Assert.Equal((installer.PreviousPath, "2.0.3"), (previous.Path, previous.Version));
        Assert.Null(Program.PreviousProgram(installer, "2.2.0")!.Version);

        var archive = new VersionArchive(data, "2.1.0") { FreeSpace = _ => 0 };
        archive.Run(previous);
        using var session = new SessionManager(data, "2.1.0") { Archive = archive };
        var update = new UpdateBridge(Manager(archive), session, archive);
        var bridge = new SessionBridge(session) { Opened = update.SessionOpened };
        var shown = bridge.Invoke("session.status", null)!["archiveError"]!;
        Assert.Equal(("disk", data), ((string)shown["error"]!, (string)shown["dataDirectory"]!));

        bridge.Invoke("session.unlock", new JsonObject { ["password"] = Password });
        Assert.True(File.Exists(installer.PreviousPath));
        Assert.Equal("update.previousKept", Assert.Throws<BridgeException>(() => update.PrepareRestart("update.apply")).Code);
        Assert.Equal(SessionState.Unlocked, session.State);
        // Đã đồng ý thì qua bước này; ở đây chưa tải bản mới nên dừng ở bước sau.
        Assert.Equal("update.nothing", Assert.Throws<BridgeException>(() => update.PrepareRestart("update.apply", new JsonObject { ["discardPrevious"] = true })).Code);

        // Lần mở sau lưu được: tệp chạy cũ nằm trong bản lưu rồi mới bị xóa.
        session.Lock(LockReason.Manual);
        var next = new VersionArchive(data, "2.1.0");
        next.Run(Program.PreviousProgram(installer, "2.1.0"));
        Manager(next).Installer.Cleanup();
        Assert.False(File.Exists(installer.PreviousPath));
        Assert.Equal("HEAD 2.0.3", File.ReadAllText(Path.Combine(next.List()[0].Path, "HEAD-cu.exe")));
    }

    [Fact]
    public void Password_change_reports_copies_that_still_have_the_old_key()
    {
        var archive = new VersionArchive(data, "2.1.0");
        archive.Run(null);
        using var session = new SessionManager(data, "2.1.0") { Archive = archive };
        var bridge = new SessionBridge(session);
        bridge.Invoke("session.unlock", new JsonObject { ["password"] = Password });
        File.Delete(Path.Combine(archive.List()[0].Path, "du-lieu", "head.db"));
        var reply = bridge.Invoke("session.changePassword", new JsonObject { ["current"] = Password, ["password"] = "mat-khau-da-doi-2" })!;
        Assert.Equal(1, (int)reply["archivesFailed"]!);
        Assert.Equal(1, (int)bridge.Invoke("session.regenerateRecovery", null)!["archivesFailed"]!);
        Assert.Equal(1, (int)new UpdateBridge(Manager(archive), session, archive).Invoke("update.status", null)!["archive"]!["keysFailed"]!);
    }
}
