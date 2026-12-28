using System.Globalization;
using System.Text;
using System.Text.Json;
using Head.Data;
using Head.Security;

namespace Head.Session;

/// <summary>Trạng thái phiên.</summary>
public enum SessionState
{
    /// <summary>Chưa có tài khoản trên máy (khởi tạo lần đầu).</summary>
    NoAccount,

    /// <summary>Có tài khoản, CSDL đóng, khóa không có trong bộ nhớ.</summary>
    Locked,

    /// <summary>Đã mở khóa, CSDL mở.</summary>
    Unlocked,
}

/// <summary>Lý do khóa phiên (thiết kế mục 11.3).</summary>
public enum LockReason
{
    Manual,
    Idle,
    SystemSleep,
    ScreenLocked,
    WindowClosing,
    Reset,
}

public enum UnlockOutcome
{
    Success,
    WrongSecret,

    /// <summary>Đang trong thời gian chờ sau nhiều lần sai.</summary>
    LockedOut,
    NoAccount,

    /// <summary>Tài khoản chưa tạo mã khôi phục.</summary>
    NoRecovery,
    AlreadyUnlocked,
}

/// <param name="RetryAfter">Thời gian còn phải chờ trước lần thử tiếp theo (0 khi không phải chờ).</param>
/// <param name="FailedCount">Số lần sai liên tiếp (đã gồm lần này).</param>
public sealed record UnlockResult(UnlockOutcome Outcome, TimeSpan RetryAfter, int FailedCount);

/// <summary>Lỗi thao tác phiên, kèm mã để giao diện hiển thị thông báo phù hợp.</summary>
public sealed class SessionException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}

/// <summary>
/// Phiên làm việc (thiết kế mục 11): tạo tài khoản, mở khóa bằng mật khẩu hoặc mã khôi phục, khóa phiên (đóng CSDL, bỏ dữ
/// liệu ca trong bộ nhớ, ghi đè khóa bằng số 0), tự khóa khi không thao tác, đổi mật khẩu, mã khôi phục, đặt lại ứng dụng.
/// Mọi thao tác an toàn khi gọi từ nhiều luồng (bộ hẹn giờ tự khóa chạy trên luồng khác).
/// </summary>
public sealed class SessionManager : IDisposable
{
    public const string IdleSettingKey = "session.idleMinutes";
    public const int DefaultIdleMinutes = 15;
    public const int MinIdleMinutes = 5;
    public const int MaxIdleMinutes = 60;

    /// <summary>Cụm người dùng phải gõ để đặt lại ứng dụng (so sánh không phân biệt hoa thường, sau khi bỏ khoảng trắng hai đầu).</summary>
    public const string ResetPhrase = "XÓA TOÀN BỘ DỮ LIỆU";

    private readonly Lock gate = new();
    private readonly string directory;
    private readonly string appVersion;
    private readonly TimeProvider clock;
    private readonly KdfParameters kdf;
    private HeadDatabase? database;
    private SecretKey? dataKey;
    private SecretKey? dedupKey;
    private ITimer? idleTimer;
    private object? workspace;

    /// <param name="dataDirectory">Thư mục dữ liệu (thiết kế mục 10.1).</param>
    /// <param name="kdf">Tham số Argon2id cho phong bì mới; null là mức mặc định.</param>
    public SessionManager(string dataDirectory, string appVersion, TimeProvider? clock = null, KdfParameters? kdf = null)
    {
        directory = dataDirectory;
        this.appVersion = appVersion;
        this.clock = clock ?? TimeProvider.System;
        this.kdf = kdf ?? KdfParameters.Default;
    }

    /// <summary>Phiên vừa bị khóa (kể cả khi tự khóa). Gọi ngoài khóa nội bộ, sau khi đã đóng CSDL.</summary>
    public event Action<LockReason>? Locked;

    /// <summary>Bản lưu khi cập nhật (QĐ-T93): ghi dấu lúc mở, đóng CSDL và đổi khóa của bản lưu theo mật khẩu.</summary>
    public VersionArchive? Archive { get; init; }

    public string KeystorePath => Path.Combine(directory, KeystoreFile.FileName);

    public SessionState State
    {
        get
        {
            lock (gate)
            {
                return database is not null ? SessionState.Unlocked : File.Exists(KeystorePath) ? SessionState.Locked : SessionState.NoAccount;
            }
        }
    }

    /// <summary>Tên hiển thị của tài khoản trên máy; chưa có tài khoản thì null.</summary>
    public string? UserName => KeystoreFile.TryLoad(KeystorePath)?.User.Name;

    /// <summary>Tài khoản có mã khôi phục.</summary>
    public bool HasRecovery => KeystoreFile.TryLoad(KeystorePath)?.FindEnvelope(EnvelopeKinds.Recovery) is not null;

    /// <summary>Phiên mở bằng mã khôi phục: phải đặt mật khẩu mới (<see cref="SetNewPassword"/>) trước khi làm việc.</summary>
    public bool PasswordChangeRequired { get; private set; }

    /// <summary>Lý do của lần khóa gần nhất trong lần chạy này (màn mở khóa ghi "đã khóa lúc … vì …"); chưa khóa lần nào thì null.</summary>
    public LockReason? LastLockReason { get; private set; }

    /// <summary>Thời điểm của lần khóa gần nhất trong lần chạy này.</summary>
    public DateTimeOffset? LastLockedAt { get; private set; }

    /// <summary>Số đo của lần khóa gần nhất (D01, để kiểm thử báo rõ phần nào chậm); chưa khóa lần nào thì null.</summary>
    public LockTimings? LastLockTimings { get; private set; }

    /// <summary>Thời gian không thao tác trước khi tự khóa.</summary>
    public TimeSpan IdleTimeout { get; private set; } = TimeSpan.FromMinutes(DefaultIdleMinutes);

    /// <summary>CSDL của phiên đang mở.</summary>
    public HeadDatabase Database
    {
        get
        {
            lock (gate)
            {
                return database ?? throw new SessionException("locked", "Phiên đang khóa.");
            }
        }
    }

    /// <summary>
    /// Mở một kết nối chỉ đọc riêng cho luồng nền (D01): cùng khóa, cùng tệp. Đang có lần ghi lớn (nạp tệp) thì chờ nó xong
    /// (chờ ngoài khóa nội bộ). Phiên khóa thì ném <see cref="SessionException"/> mã <c>locked</c>. Bên gọi phải đóng kết nối
    /// ngay sau khi đọc; khóa phiên thu hồi mọi kết nối đọc (<see cref="DatabaseReader.Revoked"/>) và chờ chúng đóng.
    /// </summary>
    public DatabaseReader OpenReader()
    {
        for (var attempt = 0; ; attempt++)
        {
            DatabaseReaders readers;
            lock (gate)
            {
                RequireUnlocked();
                readers = database!.Readers;
                try
                {
                    if (readers.TryOpen(dataKey!.Span) is { } reader)
                    {
                        return reader;
                    }
                }
                catch (ObjectDisposedException)
                {
                    throw new SessionException("locked", "Phiên đang khóa.");
                }
            }

            if (attempt >= ReaderWaitAttempts)
            {
                throw new SessionException("data.busy", "Đang nạp một tệp khác.");
            }

            readers.WaitForWriters(ReaderWait);
        }
    }

    /// <summary>Số lần chờ lần ghi lớn khi mở kết nối đọc (mỗi lần tối đa <see cref="ReaderWait"/>).</summary>
    private const int ReaderWaitAttempts = 20;

    private static readonly TimeSpan ReaderWait = TimeSpan.FromSeconds(30);

    /// <summary>Khóa nhóm gỡ trùng (HMAC bằng khóa con sinh từ DEK) của một khóa gộp; chỉ dùng được khi phiên mở.</summary>
    public string DedupGroupKey(string mergeKey)
    {
        lock (gate)
        {
            return DedupDecisionStore.GroupKey((dedupKey ?? throw new SessionException("locked", "Phiên đang khóa.")).Span, mergeKey);
        }
    }

    /// <summary>
    /// Dữ liệu phân tích đang giữ trong bộ nhớ (bản ghi chuẩn hóa, tổng hợp…). Bị bỏ khi khóa phiên; chỉ đặt được khi phiên mở.
    /// </summary>
    public object? Workspace
    {
        get
        {
            lock (gate)
            {
                return workspace;
            }
        }

        set
        {
            lock (gate)
            {
                if (database is null)
                {
                    throw new SessionException("locked", "Phiên đang khóa.");
                }

                workspace = value;
            }
        }
    }

    /// <summary>
    /// Khởi tạo lần đầu: kiểm tra mật khẩu, tạo DEK, CSDL, phong bì mật khẩu và (nếu chọn) phong bì mã khôi phục, rồi mở
    /// phiên. Trả về mã khôi phục đã định dạng để hiển thị một lần, hoặc null.
    /// </summary>
    public string? CreateAccount(string userName, string password, bool withRecovery)
    {
        if (string.IsNullOrWhiteSpace(userName))
        {
            throw new SessionException("name.empty", "Chưa nhập tên hiển thị.");
        }

        if (PasswordPolicy.Check(password, userName) is var problem and not PasswordProblem.None)
        {
            throw new SessionException("password." + problem.ToString().ToLowerInvariant(), PasswordMessage(problem));
        }

        lock (gate)
        {
            if (File.Exists(KeystorePath))
            {
                throw new SessionException("account.exists", "Máy này đã có tài khoản.");
            }

            EnsureDirectory();

            // CSDL còn sót mà không có keystore thì không mở được nữa (mất khóa): xóa trước khi tạo mới.
            DeleteDatabaseFiles();
            var now = clock.GetUtcNow();
            var (document, key) = KeyVault.Create(userName, password, kdf, now);
            string? recovery = null;
            try
            {
                if (withRecovery)
                {
                    recovery = RecoveryCode.Generate();
                    document = KeyVault.SetRecovery(document, key, recovery, kdf);
                }

                OpenDatabase(key, now);
                database!.Audit.Append(AuditKinds.AccountCreated, Detail(("recovery", withRecovery)), now);
                KeystoreFile.Save(KeystorePath, document);
                dataKey = key;
                StartIdleTimer();
                return recovery;
            }
            catch
            {
                CloseInternal();
                key.Dispose();
                throw;
            }
        }
    }

    /// <summary>Mở khóa bằng mật khẩu.</summary>
    public UnlockResult Unlock(string password) => UnlockWith(password, EnvelopeKinds.Password);

    /// <summary>Mở khóa bằng mã khôi phục; sau đó bắt buộc đặt mật khẩu mới.</summary>
    public UnlockResult UnlockWithRecovery(string code) => UnlockWith(code, EnvelopeKinds.Recovery);

    private UnlockResult UnlockWith(string secret, string kind)
    {
        lock (gate)
        {
            if (database is not null)
            {
                return new UnlockResult(UnlockOutcome.AlreadyUnlocked, TimeSpan.Zero, 0);
            }

            var document = KeystoreFile.TryLoad(KeystorePath);
            if (document is null)
            {
                return new UnlockResult(UnlockOutcome.NoAccount, TimeSpan.Zero, 0);
            }

            var now = clock.GetUtcNow();
            if (LockoutPolicy.IsLocked(document.Lockout, now))
            {
                return new UnlockResult(UnlockOutcome.LockedOut, LockoutPolicy.RemainingDelay(document.Lockout, now), document.Lockout.FailedCount);
            }

            if (document.FindEnvelope(kind) is null)
            {
                return new UnlockResult(UnlockOutcome.NoRecovery, TimeSpan.Zero, document.Lockout.FailedCount);
            }

            var key = KeyVault.TryUnlock(document, secret, kind);
            now = clock.GetUtcNow();
            if (key is null)
            {
                var lockout = LockoutPolicy.RegisterFailure(document.Lockout, now);
                KeystoreFile.Save(KeystorePath, document with { Lockout = lockout });
                return new UnlockResult(
                    LockoutPolicy.IsLocked(lockout, now) ? UnlockOutcome.LockedOut : UnlockOutcome.WrongSecret,
                    LockoutPolicy.RemainingDelay(lockout, now),
                    lockout.FailedCount);
            }

            try
            {
                OpenDatabase(key, now);
                var failedBefore = document.Lockout.FailedCount;
                if (failedBefore != 0)
                {
                    KeystoreFile.Save(KeystorePath, document with { Lockout = LockoutPolicy.RegisterSuccess() });
                }

                // Lần sai không ghi được vào CSDL khi còn khóa; ghi số lần sai trước đó cùng sự kiện đăng nhập.
                database!.Audit.Append(
                    kind == EnvelopeKinds.Recovery ? AuditKinds.RecoveryLogin : AuditKinds.Login,
                    Detail(("failedBefore", failedBefore)),
                    now);
                if (Archive?.TakeLog() is { } archived)
                {
                    database.Audit.Append(AuditKinds.VersionArchived, archived, now);
                }

                // Lần thay khóa của bản lưu trước đó bị ngắt thì làm nốt.
                Archive?.UpdateKeys(document, key);
                dataKey = key;
                PasswordChangeRequired = kind == EnvelopeKinds.Recovery;
                LoadIdleTimeout();
                StartIdleTimer();
                return new UnlockResult(UnlockOutcome.Success, TimeSpan.Zero, 0);
            }
            catch
            {
                CloseInternal();
                key.Dispose();
                throw;
            }
        }
    }

    /// <summary>Đặt mật khẩu mới sau khi mở bằng mã khôi phục (không cần mật khẩu cũ).</summary>
    public void SetNewPassword(string newPassword)
    {
        lock (gate)
        {
            RequireUnlocked();
            if (!PasswordChangeRequired)
            {
                throw new SessionException("password.oldRequired", "Cần nhập mật khẩu hiện tại để đổi mật khẩu.");
            }

            ReplacePassword(newPassword);
            PasswordChangeRequired = false;
        }
    }

    /// <summary>Đổi mật khẩu: kiểm tra mật khẩu hiện tại, đóng lại phong bì bằng mật khẩu mới. CSDL không đổi.</summary>
    public void ChangePassword(string currentPassword, string newPassword)
    {
        lock (gate)
        {
            RequireUnlocked();
            var document = KeystoreFile.TryLoad(KeystorePath)!;
            using (var check = KeyVault.TryUnlock(document, currentPassword))
            {
                if (check is null)
                {
                    throw new SessionException("password.wrong", "Mật khẩu hiện tại không đúng.");
                }
            }

            ReplacePassword(newPassword);
            PasswordChangeRequired = false;
        }
    }

    private void ReplacePassword(string newPassword)
    {
        var document = KeystoreFile.TryLoad(KeystorePath)!;
        if (PasswordPolicy.Check(newPassword, document.User.Name) is var problem and not PasswordProblem.None)
        {
            throw new SessionException("password." + problem.ToString().ToLowerInvariant(), PasswordMessage(problem));
        }

        KeystoreFile.Save(KeystorePath, KeyVault.ChangePassword(document, dataKey!, newPassword, kdf) with { Lockout = LockoutState.None });
        UpdateArchiveKeys();
        database!.Audit.Append(AuditKinds.PasswordChanged, null, clock.GetUtcNow());
    }

    /// <summary>Tạo (hoặc thay) mã khôi phục; mã cũ hết hiệu lực. Trả về mã mới đã định dạng.</summary>
    public string RegenerateRecovery()
    {
        lock (gate)
        {
            RequireUnlocked();
            var code = RecoveryCode.Generate();
            KeystoreFile.Save(KeystorePath, KeyVault.SetRecovery(KeystoreFile.TryLoad(KeystorePath)!, dataKey!, code, kdf));
            UpdateArchiveKeys();
            database!.Audit.Append(AuditKinds.RecoveryChanged, Detail(("recovery", true)), clock.GetUtcNow());
            return code;
        }
    }

    /// <summary>Bỏ mã khôi phục.</summary>
    public void RemoveRecovery()
    {
        lock (gate)
        {
            RequireUnlocked();
            KeystoreFile.Save(KeystorePath, KeyVault.RemoveRecovery(KeystoreFile.TryLoad(KeystorePath)!));
            UpdateArchiveKeys();
            database!.Audit.Append(AuditKinds.RecoveryChanged, Detail(("recovery", false)), clock.GetUtcNow());
        }
    }

    /// <summary>Đặt thời gian tự khóa (5–60 phút) và lưu vào cài đặt.</summary>
    public void SetIdleTimeout(int minutes)
    {
        if (minutes is < MinIdleMinutes or > MaxIdleMinutes)
        {
            throw new SessionException("idle.range", $"Thời gian tự khóa phải từ {MinIdleMinutes} đến {MaxIdleMinutes} phút.");
        }

        lock (gate)
        {
            RequireUnlocked();
            database!.Settings.Set(IdleSettingKey, minutes.ToString(CultureInfo.InvariantCulture), clock.GetUtcNow());
            IdleTimeout = TimeSpan.FromMinutes(minutes);
            idleTimer?.Change(IdleTimeout, Timeout.InfiniteTimeSpan);
        }
    }

    /// <summary>Người dùng vừa thao tác: tính lại thời gian tự khóa.</summary>
    public void Touch()
    {
        lock (gate)
        {
            if (database is not null)
            {
                idleTimer?.Change(IdleTimeout, Timeout.InfiniteTimeSpan);
            }
        }
    }

    /// <summary>
    /// Khóa phiên: bỏ dữ liệu phân tích trong bộ nhớ, ghi sự kiện, đóng mọi kết nối CSDL, ghi đè DEK và khóa con bằng
    /// số 0. Phiên đã khóa thì không làm gì. Trả về true khi phiên vừa được khóa.
    /// </summary>
    public bool Lock(LockReason reason)
    {
        lock (gate)
        {
            if (database is null)
            {
                return false;
            }

            var start = System.Diagnostics.Stopwatch.GetTimestamp();
            var closing = database;
            try
            {
                database.Audit.Append(AuditKinds.Locked, Detail(("reason", reason.ToString())), clock.GetUtcNow());
            }
            catch (Exception)
            {
                // Khóa phiên vẫn phải hoàn tất dù không ghi được nhật ký.
            }

            var audit = System.Diagnostics.Stopwatch.GetElapsedTime(start);
            LastLockReason = reason;
            LastLockedAt = clock.GetUtcNow();
            CloseInternal();
            var (readers, mainClose) = closing.CloseTimings ?? (default, TimeSpan.Zero);
            LastLockTimings = new LockTimings(audit, readers, mainClose, System.Diagnostics.Stopwatch.GetElapsedTime(start));
        }

        Locked?.Invoke(reason);
        return true;
    }

    /// <summary>
    /// Đặt lại ứng dụng (quên mật khẩu): sau khi người dùng gõ đúng <see cref="ResetPhrase"/>, khóa phiên rồi xóa
    /// <c>head.db</c>, tệp WAL, <c>backup/</c>, <c>keystore.json</c>. Không xóa nhật ký kỹ thuật.
    /// </summary>
    public void Reset(string confirmation)
    {
        if (!string.Equals(
                (confirmation ?? "").Trim().Normalize(NormalizationForm.FormC),
                ResetPhrase,
                StringComparison.InvariantCultureIgnoreCase))
        {
            throw new SessionException("reset.phrase", "Cụm xác nhận không đúng.");
        }

        Lock(LockReason.Reset);
        lock (gate)
        {
            DeleteDatabaseFiles();
            var backup = Path.Combine(directory, HeadDatabase.BackupFolder);
            if (Directory.Exists(backup))
            {
                Directory.Delete(backup, recursive: true);
            }

            File.Delete(KeystorePath);
            Archive?.Forget();
            PasswordChangeRequired = false;
        }
    }

    /// <summary>
    /// Ghi một sự kiện vào nhật ký nếu phiên đang mở (CSDL chỉ ghi được khi mở khóa); phiên khóa thì bỏ qua và trả về false.
    /// </summary>
    public bool TryAudit(string kind, string? detailJson)
    {
        lock (gate)
        {
            if (database is null)
            {
                return false;
            }

            database.Audit.Append(kind, detailJson, clock.GetUtcNow());
            return true;
        }
    }

    public void Dispose() => Lock(LockReason.WindowClosing);

    private void RequireUnlocked()
    {
        if (database is null)
        {
            throw new SessionException("locked", "Phiên đang khóa.");
        }
    }

    private void OpenDatabase(SecretKey key, DateTimeOffset now)
    {
        Archive?.MarkOpen();
        try
        {
            database = HeadDatabase.Open(directory, key.Span, appVersion, now);
        }
        catch
        {
            Archive?.MarkClosed();
            throw;
        }

        dedupKey = SubkeyDerivation.Derive(key, SubkeyDerivation.DedupGroupKey);
    }

    private void UpdateArchiveKeys() => Archive?.UpdateKeys(KeystoreFile.TryLoad(KeystorePath)!, dataKey!);

    private void CloseInternal()
    {
        idleTimer?.Dispose();
        idleTimer = null;
        workspace = null;
        if (database is not null)
        {
            database.Dispose();
            database = null;
            Archive?.MarkClosed();
        }

        dedupKey?.Dispose();
        dedupKey = null;
        dataKey?.Dispose();
        dataKey = null;
        PasswordChangeRequired = false;
    }

    private void LoadIdleTimeout()
    {
        var stored = database!.Settings.Get(IdleSettingKey);
        IdleTimeout = TimeSpan.FromMinutes(
            stored is not null && int.TryParse(stored, NumberStyles.Integer, CultureInfo.InvariantCulture, out var m) && m is >= MinIdleMinutes and <= MaxIdleMinutes
                ? m
                : DefaultIdleMinutes);
    }

    private void StartIdleTimer()
    {
        idleTimer?.Dispose();
        idleTimer = clock.CreateTimer(_ => Lock(LockReason.Idle), null, IdleTimeout, Timeout.InfiniteTimeSpan);
    }

    private void EnsureDirectory()
    {
        if (OperatingSystem.IsWindows())
        {
            Directory.CreateDirectory(directory);
        }
        else
        {
            // Ubuntu, macOS: chỉ người dùng hiện tại đọc được thư mục dữ liệu (thiết kế mục 10.1).
            Directory.CreateDirectory(directory, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
        }
    }

    private void DeleteDatabaseFiles()
    {
        foreach (var suffix in new[] { "", "-wal", "-shm" })
        {
            var path = Path.Combine(directory, HeadDatabase.FileName + suffix);
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
    }

    private static string Detail(params (string Name, object Value)[] fields)
    {
        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            foreach (var (name, value) in fields)
            {
                switch (value)
                {
                    case bool b:
                        w.WriteBoolean(name, b);
                        break;
                    case int i:
                        w.WriteNumber(name, i);
                        break;
                    default:
                        w.WriteString(name, Convert.ToString(value, CultureInfo.InvariantCulture));
                        break;
                }
            }

            w.WriteEndObject();
        }

        return Encoding.UTF8.GetString(buffer.ToArray());
    }

    private static string PasswordMessage(PasswordProblem problem) => problem switch
    {
        PasswordProblem.TooShort => $"Mật khẩu phải có ít nhất {PasswordPolicy.MinLength} ký tự.",
        PasswordProblem.TooCommon => "Mật khẩu này quá phổ biến, hãy chọn mật khẩu khác.",
        PasswordProblem.ContainsUserName => "Mật khẩu không được chứa tên hiển thị.",
        _ => "Mật khẩu không hợp lệ.",
    };
}

/// <summary>
/// Số đo của một lần khóa phiên (<see cref="SessionManager.Lock"/>): ghi nhật ký khóa, thu hồi và chờ các kết nối đọc đóng
/// (chờ lần đọc dừng sau <c>sqlite3_interrupt</c>, rồi <c>Close</c> của chúng), đóng kết nối chính (checkpoint WAL, giải phóng tệp),
/// và cả lần khóa (gồm ghi đè khóa bằng số 0).
/// </summary>
public sealed record LockTimings(TimeSpan Audit, ReaderRevokeTimings Readers, TimeSpan MainClose, TimeSpan Total)
{
    public override string ToString()
    {
        static string Ms(TimeSpan t) => t.TotalMilliseconds.ToString("0.0", CultureInfo.InvariantCulture);
        return $"tổng {Ms(Total)} ms: ghi nhật ký {Ms(Audit)}, chờ lần đọc dừng {Ms(Readers.InterruptWait)}, "
            + $"đóng {Readers.Readers} kết nối đọc {Ms(Readers.Close)}, đóng kết nối chính {Ms(MainClose)}";
    }
}
