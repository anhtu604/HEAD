using System.Security.Cryptography;
using System.Text;
using Head.Data;
using Head.Security;
using Microsoft.Data.Sqlite;

namespace Head.Session.Tests;

/// <summary>Giữ lại bản cũ khi cập nhật (QĐ-T93). Dữ liệu giả, tạo ngay trong phép thử.</summary>
public sealed class VersionArchiveTests : IDisposable
{
    private const string Password = "mat-khau-thu-nghiem-1";
    private const string Changed = "mat-khau-da-doi-2";
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private readonly DirectoryInfo root = Directory.CreateTempSubdirectory("head-ban-cu-");
    private readonly ManualClock clock = new(new DateTimeOffset(2026, 12, 28, 9, 45, 0, TimeSpan.Zero));
    private readonly string data;

    public VersionArchiveTests() => data = root.CreateSubdirectory("data").FullName;

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        root.Delete(recursive: true);
    }

    private string Db => Path.Combine(data, HeadDatabase.FileName);

    private string Kept => Path.Combine(data, "backup", "ban-cu");

    private static string Sha(string path) => Convert.ToHexStringLower(SHA256.HashData(File.ReadAllBytes(path)));

    /// <summary>Dữ liệu do bản cũ để lại: chưa có dấu phiên bản.</summary>
    private string? OldData(string value = "cu", bool recovery = false)
    {
        using var session = new SessionManager(data, "2.0.3", clock, Fast);
        var code = session.CreateAccount("Cán bộ thử", Password, recovery);
        session.Database.Settings.Set("thu", $"\"{value}\"", clock.GetUtcNow());
        return code;
    }

    private VersionArchive Archive(string version) => new(data, version, clock);

    private SessionManager Session(VersionArchive archive, string version = "2.1.0") => new(data, version, clock, Fast) { Archive = archive };

    /// <summary>Mở HEAD phiên bản này, mở khóa, ghi một giá trị, đóng.</summary>
    private VersionArchive Use(string version, string value, PreviousProgram? previous = null)
    {
        clock.Advance(TimeSpan.FromMinutes(1));
        var archive = Archive(version);
        archive.Run(previous);
        using var session = Session(archive, version);
        Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        session.Database.Settings.Set("thu", $"\"{value}\"", clock.GetUtcNow());
        return archive;
    }

    /// <summary>Chép bản lưu ra thư mục mới rồi mở như người dùng làm theo HUONG_DAN.txt.</summary>
    private string? Restore(string archive, string password, string kind = EnvelopeKinds.Password)
    {
        var target = root.CreateSubdirectory(Guid.NewGuid().ToString("N")).FullName;
        foreach (var file in Directory.GetFiles(Path.Combine(archive, "du-lieu")))
        {
            File.Copy(file, Path.Combine(target, Path.GetFileName(file)));
        }

        using var session = new SessionManager(target, "2.0.3", clock, Fast);
        var result = kind == EnvelopeKinds.Password ? session.Unlock(password) : session.UnlockWithRecovery(password);
        return result.Outcome == UnlockOutcome.Success ? session.Database.Settings.Get("thu") : null;
    }

    private void AssertIntact((string Path, ArchiveManifest Manifest) archive)
    {
        Assert.NotEmpty(archive.Manifest.Files);
        Assert.All(archive.Manifest.Files, f =>
        {
            var path = Path.Combine(archive.Path, f.Name);
            Assert.Equal((f.Size, f.Sha256), (new FileInfo(path).Length, Sha(path)));
        });
    }

    [Fact]
    public void First_open_by_a_new_version_keeps_the_old_data_and_program()
    {
        OldData();
        Directory.CreateDirectory(Path.Combine(data, "backup"));
        File.WriteAllText(Path.Combine(data, "backup", "head-migration.db"), "bản sao lưu trước khi nâng lược đồ");
        var program = Path.Combine(root.FullName, "HEAD.previous.exe");
        File.WriteAllText(program, "HEAD 2.0.3");
        var before = Sha(Db);

        var archive = Use("2.1.0", "moi", new PreviousProgram(program, "2.0.3"));

        var kept = Assert.Single(archive.List());
        Assert.Equal("2.0.3-20261228T094600Z", Path.GetFileName(kept.Path));
        Assert.Equal(("2.0.3", "2.1.0", VersionArchive.NewVersion, false, "HEAD-cu.exe"),
            (kept.Manifest.From, kept.Manifest.To, kept.Manifest.Reason, kept.Manifest.OpenedByNewVersion, kept.Manifest.Program));
        Assert.Equal("2026-12-28T09:46:00.000Z", kept.Manifest.At);
        Assert.Equal(["HEAD-cu.exe", "du-lieu/head.db", "du-lieu/keystore.json"], kept.Manifest.Files.Select(f => f.Name).Order(StringComparer.Ordinal));
        AssertIntact(kept);
        Assert.Equal(before, Sha(Path.Combine(kept.Path, "du-lieu", "head.db")));
        Assert.Equal("\"cu\"", Restore(kept.Path, Password));
        Assert.True(archive.HasProgram(program));
        Assert.Equal((kept.Path, null), (archive.Notice!.Path, archive.Notice.Error));

        var guide = File.ReadAllBytes(Path.Combine(kept.Path, "HUONG_DAN.txt"));
        Assert.Equal([0xEF, 0xBB, 0xBF], guide[..3]);
        var text = Encoding.UTF8.GetString(guide);
        Assert.Contains("HEAD 2.0.3", text, StringComparison.Ordinal);
        Assert.Contains(data, text, StringComparison.Ordinal);
        Assert.DoesNotContain("Cán bộ thử", text, StringComparison.Ordinal);
        Assert.DoesNotContain("\n", text.Replace("\r\n", "", StringComparison.Ordinal), StringComparison.Ordinal);
    }

    [Fact]
    public void Old_version_without_a_mark_is_kept_as_unknown()
    {
        OldData();
        var archive = Archive("2.1.0");
        archive.Run(null);
        var kept = Assert.Single(archive.List());
        Assert.StartsWith("khong-ro-phien-ban-", Path.GetFileName(kept.Path), StringComparison.Ordinal);
        Assert.Null(kept.Manifest.From);
        Assert.Null(kept.Manifest.Program);
    }

    [Fact]
    public void New_data_and_second_open_keep_nothing()
    {
        var first = Archive("2.1.0");
        first.Run(null);
        using (var session = Session(first))
        {
            session.CreateAccount("A", Password, false);
        }

        Use("2.1.0", "a");
        Use("2.1.0", "b");
        Assert.Empty(Archive("2.1.0").List());

        Use("2.2.0", "c");
        var kept = Assert.Single(Archive("2.2.0").List());
        Assert.Equal("2.1.0", kept.Manifest.From);
        Use("2.2.0", "d");
        Assert.Single(Archive("2.2.0").List());
    }

    [Fact]
    public void Database_cannot_be_opened_before_the_old_version_is_kept()
    {
        OldData();
        var before = Sha(Db);
        using (var session = Session(Archive("2.1.0")))
        {
            Assert.Throws<InvalidOperationException>(() => session.Unlock(Password));
            Assert.False(File.Exists(Db + "-wal"));
        }

        // So sau khi phiên đã đóng: lần ghi còn nằm trong WAL cũng phải lộ ra.
        Assert.Equal(before, Sha(Db));
    }

    [Fact]
    public void Write_ahead_log_left_by_a_killed_old_version_is_kept_with_the_database()
    {
        OldData();
        var live = root.CreateSubdirectory("dang-mo").FullName;
        using (var old = new SessionManager(data, "2.0.3", clock, Fast))
        {
            // Bản cũ bị tắt khi chưa dồn WAL: chép nguyên trạng lúc CSDL còn mở.
            old.Unlock(Password);
            old.Database.Settings.Set("thu", "\"trong-wal\"", clock.GetUtcNow());
            foreach (var file in Directory.GetFiles(data))
            {
                using var from = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                using var to = File.Create(Path.Combine(live, Path.GetFileName(file)));
                from.CopyTo(to);
            }
        }

        Assert.True(new FileInfo(Path.Combine(live, "head.db-wal")).Length > 0);
        var archive = new VersionArchive(live, "2.1.0", clock);
        archive.Run(null);
        var kept = Assert.Single(archive.List());
        Assert.Contains(kept.Manifest.Files, f => f.Name == "du-lieu/head.db-wal");
        AssertIntact(kept);
        Assert.Equal("\"trong-wal\"", Restore(kept.Path, Password));

        // Kiểm khóa của bản lưu không được động vào CSDL và WAL trong đó.
        using var session = new SessionManager(live, "2.1.0", clock, Fast) { Archive = archive };
        session.Unlock(Password);
        session.ChangePassword(Password, Changed);
        Assert.Equal(0, archive.KeysFailed);
        AssertIntact(Assert.Single(archive.List()));
        Assert.Equal(["head.db", "head.db-shm", "head.db-wal", "keystore.json"],
            Directory.GetFiles(Path.Combine(kept.Path, "du-lieu")).Select(Path.GetFileName).Order(StringComparer.Ordinal));
        Assert.Equal("\"trong-wal\"", Restore(kept.Path, Changed));
    }

    [Theory]
    [InlineData("copied")]
    [InlineData("finishing")]
    public void Interrupted_copy_is_not_accepted_and_is_done_again(string at)
    {
        OldData();
        var before = Sha(Db);
        var archive = Archive("2.1.0");
        archive.Step = (step, _) =>
        {
            if (step == at)
            {
                throw new OperationCanceledException("tắt máy");
            }
        };
        Assert.Throws<OperationCanceledException>(() => archive.Run(null));
        Assert.Empty(archive.List());
        Assert.Single(Directory.GetDirectories(Kept));

        var again = Archive("2.1.0");
        again.Run(null);
        var kept = Assert.Single(again.List());
        Assert.Equal([kept.Path], Directory.GetDirectories(Kept));
        Assert.Equal(before, Sha(Path.Combine(kept.Path, "du-lieu", "head.db")));
        Assert.False(kept.Manifest.OpenedByNewVersion);
    }

    [Fact]
    public void Copy_that_differs_from_the_source_is_rejected()
    {
        OldData();
        var archive = Archive("2.1.0");
        archive.Step = (step, path) =>
        {
            if (step == "copied" && path.EndsWith("head.db", StringComparison.Ordinal))
            {
                using var stream = new FileStream(path, FileMode.Open);
                stream.Position = 5000;
                var b = stream.ReadByte();
                stream.Position = 5000;
                stream.WriteByte((byte)(b ^ 1));
            }
        };
        archive.Run(null);
        Assert.Equal("verify", archive.Notice!.Error);
        Assert.Empty(Directory.GetDirectories(Kept));
    }

    [Fact]
    public void Full_disk_does_not_block_work_and_is_retried_next_time()
    {
        OldData();
        var program = Path.Combine(root.FullName, "HEAD.previous.exe");
        File.WriteAllText(program, "HEAD 2.0.3");
        var archive = Archive("2.1.0");
        archive.FreeSpace = _ => 10;
        archive.Run(new PreviousProgram(program, "2.0.3"));
        Assert.Equal((null, "disk"), (archive.Notice!.Path, archive.Notice.Error));
        Assert.Empty(archive.List());
        Assert.False(archive.HasProgram(program));
        using (var session = Session(archive))
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
            session.Database.Settings.Set("thu", "\"moi\"", clock.GetUtcNow());
            var line = Assert.Single(session.Database.Audit.Recent(), e => e.Kind == AuditKinds.VersionArchived).Detail;
            Assert.Contains("\"saved\":false", line, StringComparison.Ordinal);
            Assert.Contains("\"error\":\"disk\"", line, StringComparison.Ordinal);
            Assert.DoesNotContain("Cán bộ", line, StringComparison.Ordinal);
        }

        archive.Acknowledge();
        // Lần sau: trạng thái của bộ cập nhật đã xóa, chỉ còn tệp chạy cũ.
        var next = Archive("2.1.0");
        next.Run(new PreviousProgram(program, null));
        var kept = Assert.Single(next.List());
        Assert.True(kept.Manifest.OpenedByNewVersion);
        Assert.Equal("2.0.3", kept.Manifest.From);
        Assert.True(Archive("2.1.0").HasProgram(program));
        Assert.Contains("đã mở dữ liệu trước khi có bản lưu này", File.ReadAllText(Path.Combine(kept.Path, "HUONG_DAN.txt")), StringComparison.Ordinal);
        Assert.Equal("\"moi\"", Restore(kept.Path, Password));
    }

    [Fact]
    public void Failure_before_any_open_then_a_newer_version_still_keeps_the_original_version_name()
    {
        OldData();
        var archive = Archive("2.1.0");
        archive.FreeSpace = _ => 10;
        archive.Run(new PreviousProgram("khong-co", "2.0.3"));
        var newer = Archive("2.2.0");
        newer.Run(null);
        Assert.Equal("2.0.3", Assert.Single(newer.List()).Manifest.From);
    }

    [Fact]
    public void Backup_folder_that_cannot_be_written_is_reported()
    {
        OldData();
        File.WriteAllText(Path.Combine(data, "backup"), "không phải thư mục");
        var archive = Archive("2.1.0");
        archive.Run(null);
        Assert.Equal("io", archive.Notice!.Error);
        using var session = Session(archive);
        Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        Assert.Equal(0, archive.KeysFailed);
    }

    [Fact]
    public void Read_only_folder_is_reported_even_when_the_mark_cannot_be_written()
    {
        Assert.SkipWhen(OperatingSystem.IsWindows() || Environment.IsPrivilegedProcess, "Cần tài khoản thường trên Linux hoặc macOS để quyền thư mục có tác dụng.");
        OldData();
        var mode = OperatingSystem.IsWindows() ? default : File.GetUnixFileMode(data);
        SetMode(UnixFileMode.UserRead | UnixFileMode.UserExecute);
        try
        {
            var archive = Archive("2.1.0");
            archive.Run(null);
            Assert.Equal("access", archive.Notice!.Error);
        }
        finally
        {
            SetMode(mode);
        }

        void SetMode(UnixFileMode value)
        {
            if (!OperatingSystem.IsWindows())
            {
                File.SetUnixFileMode(data, value);
            }
        }
    }

    [Fact]
    public void Unreadable_copies_do_not_block_unlocking()
    {
        Assert.SkipWhen(OperatingSystem.IsWindows() || Environment.IsPrivilegedProcess, "Cần tài khoản thường trên Linux hoặc macOS để quyền thư mục có tác dụng.");
        OldData();
        var archive = Archive("2.1.0");
        archive.Run(null);
        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(Kept, UnixFileMode.None);
            try
            {
                using var session = Session(archive);
                Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
                Assert.Equal(1, archive.KeysFailed);
            }
            finally
            {
                File.SetUnixFileMode(Kept, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
            }
        }
    }

    [Fact]
    public void Three_updates_leave_two_copies_and_never_touch_other_folders()
    {
        OldData();
        string[] foreign = [Path.Combine(data, "backup", "cua-toi"), Path.Combine(Kept, "2.0.1-20260101T000000Z"), Path.Combine(Kept, "khac")];
        foreach (var path in foreign)
        {
            Directory.CreateDirectory(path);
            File.WriteAllText(Path.Combine(path, "ghi-chu.txt"), "giữ");
        }

        // Có tệp cùng tên mô tả nhưng không do HEAD ghi.
        File.WriteAllText(Path.Combine(foreign[2], "ban-luu.json"), "{\"format\":1,\"createdBy\":\"khac\",\"files\":[]}");

        Use("2.1.0", "mot");
        Use("2.2.0", "hai");
        var last = Use("2.3.0", "ba");
        Assert.Equal(["2.2.0", "2.1.0"], last.List().Select(a => a.Manifest.From));
        Assert.Equal(["\"hai\"", "\"mot\""], last.List().Select(a => Restore(a.Path, Password)));
        Assert.All(foreign, path => Assert.Equal("giữ", File.ReadAllText(Path.Combine(path, "ghi-chu.txt"))));
        Assert.Equal(4, Directory.GetDirectories(Kept).Length);
    }

    [Fact]
    public void Failed_copy_does_not_remove_older_copies()
    {
        OldData();
        Use("2.1.0", "mot");
        Use("2.2.0", "hai");
        clock.Advance(TimeSpan.FromMinutes(1));
        var archive = Archive("2.3.0");
        archive.FreeSpace = _ => 0;
        archive.Run(null);
        Assert.Equal(["2.1.0", null], archive.List().Select(a => a.Manifest.From));
    }

    [Fact]
    public void Data_changed_while_closed_is_kept_again_but_the_copy_from_another_version_stays()
    {
        OldData();
        Use("2.1.0", "moi");
        for (var i = 1; i <= 3; i++)
        {
            // Mở bằng 2.0.3 rồi lại bằng 2.1.0: 2.0.3 không ghi dấu.
            clock.Advance(TimeSpan.FromMinutes(1));
            using (var old = new SessionManager(data, "2.0.3", clock, Fast))
            {
                old.Unlock(Password);
                old.Database.Settings.Set("thu", $"\"203-{i}\"", clock.GetUtcNow());
            }

            File.SetLastWriteTimeUtc(Db, clock.GetUtcNow().UtcDateTime);
            Use("2.1.0", "moi-" + i);
        }

        var kept = Archive("2.1.0").List();
        Assert.Equal([VersionArchive.ChangedOutside, VersionArchive.ChangedOutside, VersionArchive.NewVersion], kept.Select(a => a.Manifest.Reason));
        Assert.Equal(["\"203-3\"", "\"203-2\"", "\"cu\""], kept.Select(a => Restore(a.Path, Password)));
    }

    [Fact]
    public void Crash_while_open_does_not_make_a_copy()
    {
        OldData();
        Use("2.1.0", "moi");
        Archive("2.1.0").Run(null);
        var crashed = Archive("2.1.0");
        crashed.Run(null);
        crashed.MarkOpen();
        File.SetLastWriteTimeUtc(Db, clock.GetUtcNow().UtcDateTime.AddDays(1));
        var next = Archive("2.1.0");
        next.Run(null);
        Assert.Single(next.List());
    }

    [Fact]
    public void Old_password_and_recovery_code_stop_working_everywhere_after_a_change()
    {
        var oldCode = OldData(recovery: true)!;
        Use("2.1.0", "mot");
        Use("2.2.0", "hai");
        clock.Advance(TimeSpan.FromMinutes(1));
        var archive = Archive("2.2.0");
        archive.Run(null);
        using var session = Session(archive, "2.2.0");
        session.Unlock(Password);
        string?[] values = ["\"mot\"", "\"cu\""];
        Assert.Equal(values, Paths().Select(p => Restore(p, oldCode, EnvelopeKinds.Recovery)));

        session.ChangePassword(Password, Changed);
        Assert.All(Paths(), p => Assert.Null(Restore(p, Password)));
        Assert.Equal(values, Paths().Select(p => Restore(p, Changed)));

        var newCode = session.RegenerateRecovery();
        Assert.All(Paths(), p => Assert.Null(Restore(p, oldCode, EnvelopeKinds.Recovery)));
        Assert.Equal(values, Paths().Select(p => Restore(p, newCode, EnvelopeKinds.Recovery)));

        session.RemoveRecovery();
        Assert.All(Paths(), p => Assert.Null(Restore(p, newCode, EnvelopeKinds.Recovery)));
        Assert.Equal(values, Paths().Select(p => Restore(p, Changed)));
        Assert.Equal(0, archive.KeysFailed);
        Assert.All(archive.List(), AssertIntact);

        session.Lock(LockReason.Manual);
        Assert.Equal(UnlockOutcome.WrongSecret, session.Unlock(Password).Outcome);
        Assert.Equal(UnlockOutcome.Success, session.Unlock(Changed).Outcome);

        IEnumerable<string> Paths() => archive.List().Select(a => a.Path);
    }

    [Theory]
    [InlineData("keystore.json")]
    [InlineData("ban-luu.json")]
    public void Interrupted_key_change_is_finished_at_the_next_unlock(string notYetWritten)
    {
        OldData();
        var archive = Archive("2.1.0");
        archive.Run(null);
        var kept = Assert.Single(archive.List()).Path;
        var manifest = File.ReadAllBytes(Path.Combine(kept, "ban-luu.json"));
        var keys = File.ReadAllBytes(Path.Combine(kept, "du-lieu", "keystore.json"));
        using (var session = Session(archive))
        {
            session.Unlock(Password);
            session.ChangePassword(Password, Changed);
        }

        // Tắt máy trước khi thay khóa của bản lưu, hoặc sau khi thay khóa mà chưa sửa mô tả.
        File.WriteAllBytes(Path.Combine(kept, "ban-luu.json"), manifest);
        if (notYetWritten == "keystore.json")
        {
            File.WriteAllBytes(Path.Combine(kept, "du-lieu", "keystore.json"), keys);
            Assert.NotNull(Restore(kept, Password));
        }

        var next = Archive("2.1.0");
        next.Run(null);
        using var again = Session(next);
        again.Unlock(Changed);
        Assert.Equal(0, next.KeysFailed);
        AssertIntact(Assert.Single(next.List()));
        Assert.Null(Restore(kept, Password));
        Assert.Equal("\"cu\"", Restore(kept, Changed));
    }

    [Fact]
    public void Copy_whose_database_does_not_open_with_the_current_key_is_reported_not_rewritten()
    {
        OldData();
        var archive = Archive("2.1.0");
        archive.Run(null);
        var kept = Assert.Single(archive.List()).Path;
        var db = Path.Combine(kept, "du-lieu", "head.db");
        var good = File.ReadAllBytes(db);
        File.WriteAllBytes(db, RandomNumberGenerator.GetBytes(good.Length));
        var keys = Sha(Path.Combine(kept, "du-lieu", "keystore.json"));
        using var session = Session(archive);
        session.Unlock(Password);
        session.ChangePassword(Password, Changed);
        Assert.Equal(1, archive.KeysFailed);
        Assert.Equal(keys, Sha(Path.Combine(kept, "du-lieu", "keystore.json")));

        File.WriteAllBytes(db, good);
        session.Lock(LockReason.Manual);
        session.Unlock(Changed);
        Assert.Equal(0, archive.KeysFailed);
        Assert.Null(Restore(kept, Password));
    }

    [Fact]
    public void Reset_leaves_no_copy_behind()
    {
        OldData();
        Use("2.1.0", "mot");
        var archive = Archive("2.2.0");
        archive.Run(null);
        Assert.NotEmpty(archive.List());
        using var session = Session(archive, "2.2.0");
        session.Reset("XÓA TOÀN BỘ DỮ LIỆU");
        Assert.Empty(Directory.GetFileSystemEntries(data, "*", SearchOption.AllDirectories));
        session.CreateAccount("B", Password, false);
        session.Lock(LockReason.Manual);
        var next = Archive("2.2.0");
        next.Run(null);
        Assert.Empty(next.List());
    }

    [Fact]
    public void Rollback_journal_left_during_a_large_import_is_kept()
    {
        OldData();
        File.WriteAllText(Db + "-journal", "nhật ký giả");
        var archive = Archive("2.1.0");
        archive.Run(null);
        var kept = Assert.Single(archive.List());
        Assert.Contains(kept.Manifest.Files, f => f.Name == "du-lieu/head.db-journal");
        Assert.Equal("nhật ký giả", File.ReadAllText(Path.Combine(kept.Path, "du-lieu", "head.db-journal")));
    }

    [Fact]
    public void Program_damaged_inside_the_copy_does_not_count_as_kept()
    {
        OldData();
        var program = Path.Combine(root.FullName, "HEAD.previous.exe");
        File.WriteAllText(program, "HEAD 2.0.3");
        Archive("2.1.0").Run(new PreviousProgram(program, "2.0.3"));
        var archive = Archive("2.1.0");
        Assert.True(archive.HasProgram(program));

        // Cùng cỡ, khác nội dung: mô tả vẫn ghi đúng mã băm nhưng tệp trong bản lưu đã hỏng.
        var copy = Path.Combine(Assert.Single(archive.List()).Path, "HEAD-cu.exe");
        File.WriteAllText(copy, "HEAD 2.0.9");
        Assert.False(archive.HasProgram(program));
        File.Delete(copy);
        Assert.False(archive.HasProgram(program));
    }

    [Fact]
    public void Mac_bundle_is_kept_whole()
    {
        OldData();
        var bundle = Path.Combine(root.FullName, "HEAD.previous.app");
        Directory.CreateDirectory(Path.Combine(bundle, "Contents", "MacOS"));
        File.WriteAllText(Path.Combine(bundle, "Contents", "MacOS", "HEAD"), "HEAD 2.0.3");
        File.WriteAllText(Path.Combine(bundle, "Contents", "Info.plist"), "<plist/>");
        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(Path.Combine(bundle, "Contents", "MacOS", "HEAD"), UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }

        Archive("2.1.0").Run(new PreviousProgram(bundle, "2.0.3"));
        var archive = Archive("2.1.0");
        var kept = Assert.Single(archive.List());
        Assert.Equal("HEAD-cu.app", kept.Manifest.Program);
        AssertIntact(kept);
        Assert.True(archive.HasProgram(bundle));
        if (!OperatingSystem.IsWindows())
        {
            Assert.True(File.GetUnixFileMode(Path.Combine(kept.Path, "HEAD-cu.app", "Contents", "MacOS", "HEAD")).HasFlag(UnixFileMode.UserExecute));
        }

        File.AppendAllText(Path.Combine(bundle, "Contents", "Info.plist"), " ");
        Assert.False(archive.HasProgram(bundle));
    }
}
