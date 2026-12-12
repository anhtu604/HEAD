using Head.Data;
using Head.Domain.Tables;
using Head.Security;
using Microsoft.Data.Sqlite;

namespace Head.Session.Tests;

public sealed class SessionManagerTests : IDisposable
{
    private const string Password = "mat-khau-thu-nghiem-1";
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-session-");
    private readonly ManualClock clock = new(new DateTimeOffset(2026, 12, 12, 8, 0, 0, TimeSpan.Zero));

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private SessionManager NewSession() => new(dir.FullName, "2.0.0-test", clock, Fast);

    private string DbPath => Path.Combine(dir.FullName, HeadDatabase.FileName);

    [Fact]
    public void Create_account_opens_session_and_relocks_with_password()
    {
        using var session = NewSession();
        Assert.Equal(SessionState.NoAccount, session.State);
        var recovery = session.CreateAccount("Cán bộ GSCB", Password, withRecovery: false);
        Assert.Null(recovery);
        Assert.Equal(SessionState.Unlocked, session.State);
        Assert.Equal(HeadDatabase.LatestVersion, HeadDatabase.SchemaVersion(session.Database.Connection));
        Assert.False(EncryptedDatabase.LooksUnencrypted(DbPath));

        Assert.True(session.Lock(LockReason.Manual));
        Assert.Equal(SessionState.Locked, session.State);
        Assert.Throws<SessionException>(() => session.Database);
        Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        var kinds = session.Database.Audit.Recent().Select(e => e.Kind).ToList();
        Assert.Equal([AuditKinds.Login, AuditKinds.Locked, AuditKinds.AccountCreated], kinds);
    }

    [Fact]
    public void Weak_password_is_rejected_and_nothing_is_created()
    {
        using var session = NewSession();
        var e = Assert.Throws<SessionException>(() => session.CreateAccount("A", "ngan", false));
        Assert.Equal("password.tooshort", e.Code);
        Assert.Equal(SessionState.NoAccount, session.State);
        Assert.False(File.Exists(DbPath));
    }

    [Fact]
    public void Wrong_password_counts_failures_and_locks_out_then_success_is_logged()
    {
        using (var setup = NewSession())
        {
            setup.CreateAccount("A", Password, false);
        }

        using var session = NewSession();
        for (var i = 1; i <= 4; i++)
        {
            var r = session.Unlock("sai-mat-khau-" + i);
            Assert.Equal(UnlockOutcome.WrongSecret, r.Outcome);
            Assert.Equal(i, r.FailedCount);
        }

        var fifth = session.Unlock("sai-mat-khau-5");
        Assert.Equal(UnlockOutcome.LockedOut, fifth.Outcome);
        Assert.Equal(TimeSpan.FromSeconds(30), fifth.RetryAfter);

        // Đang chờ thì kể cả mật khẩu đúng cũng không được thử.
        Assert.Equal(UnlockOutcome.LockedOut, session.Unlock(Password).Outcome);
        clock.Advance(TimeSpan.FromSeconds(31));
        Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        var login = session.Database.Audit.Recent().First();
        Assert.Equal(AuditKinds.Login, login.Kind);
        Assert.Equal("""{"failedBefore":5}""", login.Detail);
        Assert.Equal(0, KeystoreFile.TryLoad(session.KeystorePath)!.Lockout.FailedCount);
    }

    [Fact]
    public void Recovery_code_unlocks_and_forces_new_password()
    {
        string code;
        using (var setup = NewSession())
        {
            code = setup.CreateAccount("A", Password, true)!;
        }

        Assert.Matches("^([0-9A-Z]{4}-){5}[0-9A-Z]{4}$", code);
        using var session = NewSession();
        Assert.Equal(UnlockOutcome.Success, session.UnlockWithRecovery(code.ToLowerInvariant()).Outcome);
        Assert.True(session.PasswordChangeRequired);
        session.SetNewPassword("mat-khau-moi-sau-khoi-phuc");
        Assert.False(session.PasswordChangeRequired);
        session.Lock(LockReason.Manual);
        Assert.Equal(UnlockOutcome.WrongSecret, session.Unlock(Password).Outcome);
        Assert.Equal(UnlockOutcome.Success, session.Unlock("mat-khau-moi-sau-khoi-phuc").Outcome);
    }

    [Fact]
    public void Account_without_recovery_rejects_recovery_unlock()
    {
        using var session = NewSession();
        session.CreateAccount("A", Password, false);
        session.Lock(LockReason.Manual);
        Assert.Equal(UnlockOutcome.NoRecovery, session.UnlockWithRecovery("0000-0000-0000-0000-0000-0000").Outcome);
    }

    [Fact]
    public void Change_password_requires_current_password()
    {
        using var session = NewSession();
        session.CreateAccount("A", Password, false);
        Assert.Equal("password.wrong", Assert.Throws<SessionException>(() => session.ChangePassword("sai", "mat-khau-moi-12345")).Code);
        Assert.Equal("password.oldRequired", Assert.Throws<SessionException>(() => session.SetNewPassword("mat-khau-moi-12345")).Code);
        session.ChangePassword(Password, "mat-khau-moi-12345");
        session.Lock(LockReason.Manual);
        Assert.Equal(UnlockOutcome.Success, session.Unlock("mat-khau-moi-12345").Outcome);
    }

    [Fact]
    public void Regenerated_recovery_code_replaces_the_old_one()
    {
        using var session = NewSession();
        var old = session.CreateAccount("A", Password, true)!;
        var fresh = session.RegenerateRecovery();
        session.Lock(LockReason.Manual);
        Assert.Equal(UnlockOutcome.WrongSecret, session.UnlockWithRecovery(old).Outcome);
        Assert.Equal(UnlockOutcome.Success, session.UnlockWithRecovery(fresh).Outcome);
        session.SetNewPassword("mat-khau-moi-12345");
        session.RemoveRecovery();
        Assert.False(session.HasRecovery);
    }

    [Fact]
    public void Idle_timeout_locks_and_activity_postpones_it()
    {
        using var session = NewSession();
        session.CreateAccount("A", Password, false);
        var reasons = new List<LockReason>();
        session.Locked += reasons.Add;
        session.Workspace = new object();

        clock.Advance(TimeSpan.FromMinutes(14));
        session.Touch();
        clock.Advance(TimeSpan.FromMinutes(14));
        Assert.Equal(SessionState.Unlocked, session.State);
        clock.Advance(TimeSpan.FromMinutes(1));
        Assert.Equal(SessionState.Locked, session.State);
        Assert.Equal([LockReason.Idle], reasons);
        Assert.Null(session.Workspace);
    }

    [Fact]
    public void Idle_timeout_setting_is_validated_and_persisted()
    {
        using (var session = NewSession())
        {
            session.CreateAccount("A", Password, false);
            Assert.Equal("idle.range", Assert.Throws<SessionException>(() => session.SetIdleTimeout(4)).Code);
            Assert.Equal("idle.range", Assert.Throws<SessionException>(() => session.SetIdleTimeout(61)).Code);
            session.SetIdleTimeout(5);
        }

        using var again = NewSession();
        again.Unlock(Password);
        Assert.Equal(TimeSpan.FromMinutes(5), again.IdleTimeout);
        clock.Advance(TimeSpan.FromMinutes(5));
        Assert.Equal(SessionState.Locked, again.State);
    }

    [Fact]
    public void Lock_is_idempotent_and_workspace_needs_open_session()
    {
        using var session = NewSession();
        session.CreateAccount("A", Password, false);
        Assert.True(session.Lock(LockReason.ScreenLocked));
        Assert.False(session.Lock(LockReason.SystemSleep));
        Assert.Throws<SessionException>(() => session.Workspace = new object());
        Assert.Throws<SessionException>(() => session.DedupGroupKey("k"));
    }

    [Fact]
    public void Dedup_group_key_is_keyed_and_stable_across_sessions()
    {
        string first;
        using (var session = NewSession())
        {
            session.CreateAccount("A", Password, false);
            first = session.DedupGroupKey("079123456789");
            Assert.Equal(64, first.Length);
            Assert.DoesNotContain("079123456789", first);
        }

        using var again = NewSession();
        again.Unlock(Password);
        Assert.Equal(first, again.DedupGroupKey("079123456789"));
        Assert.NotEqual(first, again.DedupGroupKey("079123456780"));
    }

    [Fact]
    public void Reset_requires_phrase_and_removes_account_and_data()
    {
        using var session = NewSession();
        session.CreateAccount("A", Password, true);
        Assert.Equal("reset.phrase", Assert.Throws<SessionException>(() => session.Reset("xoa")).Code);
        Assert.Equal(SessionState.Unlocked, session.State);
        session.Reset("  xóa toàn bộ dữ liệu ");
        Assert.Equal(SessionState.NoAccount, session.State);
        Assert.False(File.Exists(DbPath));
        Assert.False(File.Exists(session.KeystorePath));
        Assert.Null(session.CreateAccount("B", "mat-khau-tai-khoan-moi", false));
    }

    [Fact]
    public void Leftover_database_without_keystore_is_replaced_on_create()
    {
        File.WriteAllBytes(DbPath, [1, 2, 3, 4]);
        using var session = NewSession();
        Assert.Equal(SessionState.NoAccount, session.State);
        session.CreateAccount("A", Password, false);
        Assert.Equal(SessionState.Unlocked, session.State);
    }

    [Fact]
    public void Datasets_round_trip_exact_cells_and_switch_active()
    {
        using var session = NewSession();
        session.CreateAccount("A", Password, false);
        var table = new ImportedTable(
            "DATA",
            ["Họ tên", "Ngày XNKĐ", "Số CCCD"],
            [
                new ImportedRow(["Nguyễn Văn Mẫu", "15/03/2020", "079123456789"], null),
                new ImportedRow([null, "", "0\u00a0"], null),
                new ImportedRow(["Lê \"Thị\" B", null, null], [false, false, true]),
                new ImportedRow(["\ud83d\ude00 \u1ebf", "45292", "a\\b\nc"], null),
            ]);
        var now = clock.GetUtcNow();
        var store = session.Database.Datasets;
        var first = store.Save(DatasetKinds.HivInfo, @"C:\Users\x\Downloads\hivinfo.xlsx", DatasetStore.Hash([1, 2, 3]), "2026-12-01", table, "{}", now);
        session.Lock(LockReason.Manual);
        session.Unlock(Password);
        store = session.Database.Datasets;
        var info = store.Active(DatasetKinds.HivInfo)!;
        Assert.Equal(first, info.Id);
        Assert.Equal("hivinfo.xlsx", info.FileName);
        Assert.Equal(4, info.RowCount);
        var back = store.Load(info);
        Assert.Equal("DATA", back.SheetName);
        Assert.Equal(table.Columns, back.Columns);
        for (var i = 0; i < table.Rows.Count; i++)
        {
            Assert.Equal(table.Rows[i].Values, back.Rows[i].Values);
            Assert.Equal(table.Rows[i].Missing, back.Rows[i].Missing);
        }

        var second = store.Save(DatasetKinds.HivInfo, "moi.csv", DatasetStore.Hash([4]), null, ImportedTable.Empty with { Columns = ["A"] }, null, now);
        Assert.Equal(second, store.Active(DatasetKinds.HivInfo)!.Id);
        Assert.Equal(2, store.List(DatasetKinds.HivInfo).Count);
        store.Delete(first);
        Assert.Single(store.List());
    }

    [Fact]
    public void Settings_and_dedup_decisions_persist()
    {
        using (var session = NewSession())
        {
            session.CreateAccount("A", Password, false);
            session.Database.Settings.Set("tier", """{"id":"TINH","area":{"provinceCode":"79"}}""", clock.GetUtcNow());
            var key = session.DedupGroupKey("CCCD|079123456789");
            session.Database.DedupDecisions.Set(key, """{"unmerge":[3,7]}""", clock.GetUtcNow());
            Assert.ThrowsAny<System.Text.Json.JsonException>(() => session.Database.Settings.Set("x", "{không phải JSON", clock.GetUtcNow()));
        }

        using var again = NewSession();
        again.Unlock(Password);
        Assert.Equal("""{"id":"TINH","area":{"provinceCode":"79"}}""", again.Database.Settings.Get("tier"));
        Assert.Equal("""{"unmerge":[3,7]}""", again.Database.DedupDecisions.Get(again.DedupGroupKey("CCCD|079123456789")));
        Assert.Single(again.Database.DedupDecisions.All());
    }

    [Fact]
    public void Plaintext_does_not_reach_the_database_files()
    {
        using (var session = NewSession())
        {
            session.CreateAccount("A", Password, false);
            var table = new ImportedTable(null, ["Họ tên"], [new ImportedRow(["NGUYEN-VAN-MAU-079123456789"], null)]);
            session.Database.Datasets.Save(DatasetKinds.HivInfo, "f.xlsx", "00", null, table, null, clock.GetUtcNow());
        }

        foreach (var file in Directory.EnumerateFiles(dir.FullName, "head.db*"))
        {
            var bytes = File.ReadAllBytes(file);
            Assert.Equal(-1, bytes.AsSpan().IndexOf("NGUYEN-VAN-MAU"u8));
        }
    }

    [Fact]
    public void Last_lock_reason_and_time_are_kept_until_the_next_lock()
    {
        using var session = NewSession();
        Assert.Null(session.LastLockReason);
        session.CreateAccount("A", Password, false);
        clock.Advance(TimeSpan.FromMinutes(3));
        session.Lock(LockReason.SystemSleep);
        Assert.Equal(LockReason.SystemSleep, session.LastLockReason);
        Assert.Equal(clock.GetUtcNow(), session.LastLockedAt);

        // Khóa khi đã khóa không đổi lý do đã ghi.
        Assert.False(session.Lock(LockReason.Manual));
        Assert.Equal(LockReason.SystemSleep, session.LastLockReason);
    }
}
