using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Head.Data;
using Head.Security;
using Microsoft.Data.Sqlite;

namespace Head.Session;

/// <summary>Một tệp trong bản lưu: đường dẫn tương đối (dấu <c>/</c>), kích thước, SHA-256.</summary>
public sealed record ArchivedFile(string Name, long Size, string Sha256);

/// <summary>Mô tả một bản lưu (<c>ban-luu.json</c>).</summary>
/// <param name="From">Phiên bản HEAD dùng dữ liệu trước đó; null là không rõ (2.0.3 không ghi phiên bản).</param>
/// <param name="Reason"><see cref="VersionArchive.NewVersion"/> hoặc <see cref="VersionArchive.ChangedOutside"/>.</param>
/// <param name="OpenedByNewVersion">Lưu lại sau khi bản mới đã mở dữ liệu (lần lưu đầu không được).</param>
/// <param name="Program">Tên tệp chạy (hoặc gói .app) của bản cũ trong bản lưu; không có thì null.</param>
public sealed record ArchiveManifest(
    int Format, string CreatedBy, string? From, string To, string At, string Reason, bool OpenedByNewVersion, string? Program, ArchivedFile[] Files);

/// <summary>Kết quả cần báo cho người dùng, còn đó đến khi giao diện báo đã hiện.</summary>
/// <param name="Path">Thư mục bản lưu; null là chưa lưu được.</param>
/// <param name="Error">Mã lý do khi chưa lưu được: <c>disk</c>, <c>access</c>, <c>verify</c>, <c>io</c>.</param>
public sealed record ArchiveNotice(string Reason, string? From, string To, string? Path, string? Error);

/// <summary>Bản lưu chưa làm được, thử lại ở lần mở sau.</summary>
internal sealed record PendingArchive(string? From, string Reason, bool Program, bool Touched);

/// <summary>
/// Dấu của lần dùng gần nhất (<c>phien-ban.json</c>). <see cref="Open"/> là CSDL đang mở; khi đóng thì ghi lại kích thước, giờ sửa của
/// <c>head.db</c> để lần sau biết có bản HEAD khác đã ghi vào hay không.
/// </summary>
internal sealed record VersionMark(
    int Format, string Version, bool Open, long Size, long Modified, long Wal, PendingArchive? Pending = null, ArchiveNotice? Notice = null);

/// <summary>Tệp chạy của bản trước còn nằm cạnh bản đang chạy.</summary>
/// <param name="Version">Phiên bản theo trạng thái của bộ cập nhật; null là không rõ.</param>
public sealed record PreviousProgram(string Path, string? Version);

/// <summary>
/// Giữ lại bản cũ khi cập nhật (QĐ-T93): lần đầu một phiên bản HEAD mở thư mục dữ liệu mà phiên bản khác đã dùng, chép
/// <c>head.db</c> (kèm WAL), <c>keystore.json</c> và tệp chạy cũ vào <c>backup/ban-cu/&lt;phiên bản&gt;-&lt;thời điểm&gt;/</c>. Chạy ngay
/// sau khi lấy khóa thư mục dữ liệu, trước mọi lần ghi của bản mới. Dữ liệu chép nguyên dạng mã hóa.
/// </summary>
public sealed class VersionArchive(string dataDirectory, string version, TimeProvider? clock = null)
{
    public const string FolderName = "ban-cu";
    public const string MarkName = "phien-ban.json";
    public const string ManifestName = "ban-luu.json";
    public const string GuideName = "HUONG_DAN.txt";
    public const string DataFolder = "du-lieu";

    /// <summary>Phiên bản khác đã dùng dữ liệu.</summary>
    public const string NewVersion = "version";

    /// <summary>Cùng phiên bản nhưng <c>head.db</c> bị đổi trong lúc HEAD đóng (đã mở bằng bản khác, hoặc chép từ nơi khác).</summary>
    public const string ChangedOutside = "outside";

    private const string Creator = "HEAD ban-cu";
    private const string Unfinished = ".dang-luu-";
    private const string Removing = ".dang-xoa-";
    private const int Keep = 2;
    private const long Spare = 50L << 20;

    // -journal chỉ có khi HEAD bị tắt giữa lúc nạp tệp lớn (EncryptedDatabase.BulkWrite); thiếu nó thì bản chép có thể hỏng.
    private static readonly string[] DataFiles =
        [HeadDatabase.FileName, HeadDatabase.FileName + "-wal", HeadDatabase.FileName + "-shm", HeadDatabase.FileName + "-journal", KeystoreFile.FileName];

    private readonly TimeProvider clock = clock ?? TimeProvider.System;
    private readonly Lock gate = new();
    private string? log;
    private VersionMark? unsaved;
    private string? savedProgram;
    private bool ran;

    /// <summary>Chỗ trống của ổ đĩa chứa thư mục (kiểm thử thay được).</summary>
    internal Func<string, long?> FreeSpace { get; set; } = DriveSpace;

    /// <summary>Gọi sau mỗi bước lưu, để kiểm thử ngắt giữa chừng hoặc làm hỏng bản chép.</summary>
    internal Action<string, string>? Step { get; set; }

    /// <summary>Số bản lưu chưa thay được khóa ở lần thử gần nhất.</summary>
    public int KeysFailed { get; private set; }

    public string Folder { get; } = Path.Combine(dataDirectory, HeadDatabase.BackupFolder, FolderName);

    public string DataDirectory => dataDirectory;

    public ArchiveNotice? Notice => ReadMark()?.Notice;

    private string DatabasePath => Path.Combine(dataDirectory, HeadDatabase.FileName);

    private string MarkPath => Path.Combine(dataDirectory, MarkName);

    /// <summary>
    /// Lưu bản cũ nếu cần. Không ném lỗi: không lưu được thì ghi lại để báo người dùng và để lần mở sau thử tiếp.
    /// </summary>
    public void Run(PreviousProgram? previous)
    {
        lock (gate)
        {
            RemoveUnfinished();
            ran = true;
            var mark = ReadMark();
            if (!File.Exists(DatabasePath) || !File.Exists(Path.Combine(dataDirectory, KeystoreFile.FileName)))
            {
                // Dữ liệu mới, hoặc CSDL không còn khóa để mở: không có gì để quay về.
                WriteMark(Closed(null, null));
                return;
            }

            if (Needed(mark, previous) is not { } need)
            {
                Prune();
                return;
            }

            var start = Stopwatch.GetTimestamp();
            try
            {
                var program = previous is not null && (previous.Version is not null || need.Program) ? previous.Path : null;
                var (path, bytes) = Save(need, program);
                WriteMark(Closed(null, new ArchiveNotice(need.Reason, need.From, version, path, null)));
                Log(need, bytes, null, start);
                Prune();
            }
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                var error = ex switch
                {
                    ArchiveException a => a.Code,
                    UnauthorizedAccessException => "access",
                    IOException io when (io.HResult & 0xFFFF) is 0x70 or 0x27 or 28 => "disk",
                    _ => "io",
                };
                RemoveUnfinished();
                WriteMark(Closed(
                    need with { Program = need.Program || previous?.Version is not null }, new ArchiveNotice(need.Reason, need.From, version, null, error)));
                Log(need, 0, error, start);
            }
        }
    }

    /// <summary>Sắp mở CSDL: từ đây <c>head.db</c> đổi là do chính bản này. Chưa gọi <see cref="Run"/> thì ném lỗi, không cho ghi trước khi lưu.</summary>
    public void MarkOpen()
    {
        lock (gate)
        {
            if (!ran)
            {
                throw new InvalidOperationException("Phải giữ lại bản cũ trước khi mở CSDL.");
            }
        }

        Update(m => (m ?? Closed(null, null)) with { Open = true, Pending = m?.Pending is { } p ? p with { Touched = true } : null });
    }

    /// <summary>Đã đóng CSDL: ghi lại kích thước, giờ sửa.</summary>
    public void MarkClosed() => Update(m => Closed(m?.Pending, m?.Notice));

    /// <summary>Giao diện đã hiện thông báo. Chưa lưu được thì lần mở sau báo lại.</summary>
    public void Acknowledge() => Update(m => m?.Notice is null ? null : m with { Notice = null });

    /// <summary>Đặt lại ứng dụng: bỏ dấu. Các bản lưu bị xóa cùng <c>backup/</c>.</summary>
    public void Forget()
    {
        lock (gate)
        {
            File.Delete(MarkPath);
            unsaved = null;
            savedProgram = null;
            KeysFailed = 0;
        }
    }

    /// <summary>Dòng nhật ký của lần lưu vừa rồi, trả về một lần. Chỉ có phiên bản, kích thước, thời gian và mã lỗi.</summary>
    public string? TakeLog() => Interlocked.Exchange(ref log, null);

    /// <summary>Các bản lưu đã hoàn tất, mới nhất trước.</summary>
    public IReadOnlyList<(string Path, ArchiveManifest Manifest)> List()
    {
        if (!Directory.Exists(Folder))
        {
            return [];
        }

        return [.. Directory.EnumerateDirectories(Folder)
            .Where(d => !Path.GetFileName(d).StartsWith('.'))
            .Select(d => (Path: d, Manifest: ReadManifest(d)))
            .Where(x => x.Manifest is not null)
            .Select(x => (x.Path, x.Manifest!))
            .OrderByDescending(x => x.Item2.At, StringComparer.Ordinal)
            .ThenByDescending(x => x.Path, StringComparer.Ordinal)];
    }

    /// <summary>Tệp chạy này đã nằm trong một bản lưu còn nguyên hay chưa.</summary>
    public bool HasProgram(string path)
    {
        if (savedProgram == path)
        {
            // Vừa chép và so băm trong lần chạy này: không đọc lại cả tệp trên luồng giao diện.
            return true;
        }

        try
        {
            var wanted = ProgramFiles(path).Select(f => (f.Relative, Hash(f.Full))).ToList();
            return wanted.Count > 0 && List().Any(a => a.Manifest.Program is { } program && wanted.All(w =>
            {
                var name = w.Relative.Length == 0 ? program : program + "/" + w.Relative;
                return a.Manifest.Files.Any(f => f.Name == name && f.Sha256 == w.Item2) && File.Exists(Local(a.Path, name)) && Hash(Local(a.Path, name)) == w.Item2;
            }));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    /// <summary>
    /// Đổi mật khẩu chỉ gói lại khóa dữ liệu, nên <c>keystore.json</c> cũ trong bản lưu cùng mật khẩu cũ vẫn mở được dữ liệu hiện tại.
    /// Thay nó bằng bản đang dùng ở mọi bản lưu, sau khi kiểm khóa mở được <c>head.db</c> của bản lưu đó. Gọi sau mỗi lần đổi mật khẩu,
    /// mã khôi phục và mỗi lần mở khóa, để lần thay bị ngắt được làm tiếp. Trả về số bản chưa thay được.
    /// </summary>
    public int UpdateKeys(KeystoreDocument current, SecretKey key)
    {
        lock (gate)
        {
            IReadOnlyList<(string, ArchiveManifest)> archives;
            try
            {
                archives = List();
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // Không đọc được thư mục bản lưu: vẫn mở khóa và đổi mật khẩu được, báo là chưa đổi khóa.
                return KeysFailed = 1;
            }

            var failed = 0;
            foreach (var (path, manifest) in archives)
            {
                try
                {
                    if (!UpdateKey(path, manifest, current with { Lockout = LockoutState.None }, key))
                    {
                        failed++;
                    }
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or SqliteException or WrongKeyException)
                {
                    failed++;
                }
            }

            return KeysFailed = failed;
        }
    }

    private static bool UpdateKey(string archive, ArchiveManifest manifest, KeystoreDocument current, SecretKey key)
    {
        var name = DataFolder + "/" + KeystoreFile.FileName;
        var target = Local(archive, name);
        KeystoreDocument? old = null;
        try
        {
            old = KeystoreFile.TryLoad(target);
        }
        catch (Exception ex) when (ex is JsonException or KeystoreFormatException)
        {
            // Tệp hỏng: thay bằng bản đang dùng nếu khóa đúng.
        }

        var same = old is not null && old.Envelopes.SequenceEqual(current.Envelopes);
        if (same && manifest.Files.Any(f => f.Name == name && f.Sha256 == Hash(target)))
        {
            return true;
        }

        if (!same)
        {
            if (!EncryptedDatabase.OpensWith(Local(archive, DataFolder + "/" + HeadDatabase.FileName), key.Span))
            {
                return false;
            }

            KeystoreFile.Save(target, current);
        }

        // Thay khóa trước, sửa mô tả sau: ngắt ở giữa thì mật khẩu cũ đã hết tác dụng, lần mở khóa sau sửa nốt mô tả.
        var entry = new ArchivedFile(name, new FileInfo(target).Length, Hash(target));
        WriteJson(Path.Combine(archive, ManifestName), manifest with { Files = [.. manifest.Files.Where(f => f.Name != name), entry] }, ArchiveJson.Default.ArchiveManifest);
        return true;
    }

    private PendingArchive? Needed(VersionMark? mark, PreviousProgram? previous)
    {
        if (mark is null)
        {
            return new PendingArchive(previous?.Version, NewVersion, false, false);
        }

        if (mark.Version != version)
        {
            // Lần trước chưa lưu được và cũng chưa mở dữ liệu: dữ liệu vẫn là của bản trước nữa.
            return mark.Pending is { Touched: false } p ? p with { Reason = NewVersion } : new PendingArchive(mark.Version, NewVersion, false, false);
        }

        if (mark.Pending is { } pending)
        {
            return pending;
        }

        if (mark.Open || Signature() == (mark.Size, mark.Modified, mark.Wal))
        {
            return null;
        }

        return new PendingArchive(previous?.Version, previous?.Version is null ? ChangedOutside : NewVersion, false, false);
    }

    private (string Path, long Bytes) Save(PendingArchive need, string? program)
    {
        var now = clock.GetUtcNow().UtcDateTime;
        var name = (need.From is { } from ? Safe(from) : "khong-ro-phien-ban") + "-" + now.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var sources = DataFiles
            .Select(f => (Full: Path.Combine(dataDirectory, f), Name: DataFolder + "/" + f))
            .Where(f => File.Exists(f.Full))
            .ToList();
        string? programName = null;
        if (program is not null && (File.Exists(program) || Directory.Exists(program)))
        {
            programName = "HEAD-cu" + Path.GetExtension(program);
            sources.AddRange(ProgramFiles(program).Select(f => (f.Full, f.Relative.Length == 0 ? programName : programName + "/" + f.Relative)));
        }

        var bytes = sources.Sum(f => new FileInfo(f.Full).Length);
        if (FreeSpace(dataDirectory) is { } free && free < bytes + Spare)
        {
            throw new ArchiveException("disk");
        }

        Directory.CreateDirectory(Folder);
        var temp = Path.Combine(Folder, Unfinished + name);
        var files = new List<ArchivedFile>();
        foreach (var (full, relative) in sources)
        {
            var target = Local(temp, relative);
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            var hash = Hash(full);
            File.Copy(full, target, overwrite: true);
            Flush(target);
            Step?.Invoke("copied", target);
            var info = new FileInfo(target);
            if (info.Length != new FileInfo(full).Length || Hash(target) != hash)
            {
                throw new ArchiveException("verify");
            }

            files.Add(new ArchivedFile(relative, info.Length, hash));
        }

        var manifest = new ArchiveManifest(
            1, Creator, need.From, version, now.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture), need.Reason, need.Touched, programName, [.. files]);
        WriteJson(Path.Combine(temp, ManifestName), manifest, ArchiveJson.Default.ArchiveManifest);
        File.WriteAllText(Path.Combine(temp, GuideName), Guide(manifest), new UTF8Encoding(encoderShouldEmitUTF8Identifier: true));
        Step?.Invoke("finishing", temp);
        var final = Path.Combine(Folder, name);
        for (var i = 2; Directory.Exists(final) || File.Exists(final); i++)
        {
            final = Path.Combine(Folder, $"{name}-{i}");
        }

        Directory.Move(temp, final);
        savedProgram = programName is null ? savedProgram : program;
        return (final, bytes);
    }

    /// <summary>
    /// Giữ hai bản mới nhất, và luôn giữ bản gần nhất do một phiên bản khác để lại (giờ sửa tệp lệch có thể sinh bản lưu thừa). Chỉ xóa
    /// thư mục có mô tả do chính chức năng này ghi.
    /// </summary>
    private void Prune()
    {
        try
        {
            var all = List();
            var other = all.FirstOrDefault(a => a.Manifest.Reason == NewVersion && a.Manifest.From != version).Path;
            foreach (var (path, _) in all.Skip(Keep).Where(a => a.Path != other))
            {
                // Đổi tên trước: xóa bị ngắt thì lần sau nhận ra để xóa nốt.
                var removing = Path.Combine(Folder, Removing + Path.GetFileName(path));
                Directory.Move(path, removing);
                Directory.Delete(removing, recursive: true);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Tệp đang bị giữ: lần mở sau xóa tiếp.
        }
    }

    private void RemoveUnfinished()
    {
        try
        {
            if (!Directory.Exists(Folder))
            {
                return;
            }

            foreach (var path in Directory.GetDirectories(Folder).Where(d => Path.GetFileName(d) is var n && (n.StartsWith(Unfinished, StringComparison.Ordinal) || n.StartsWith(Removing, StringComparison.Ordinal))))
            {
                Directory.Delete(path, recursive: true);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }

    private (long Size, long Modified, long Wal) Signature()
    {
        var db = new FileInfo(DatabasePath);
        var wal = new FileInfo(DatabasePath + "-wal");
        return db.Exists ? (db.Length, db.LastWriteTimeUtc.Ticks, wal.Exists ? wal.Length : 0) : (0, 0, 0);
    }

    private VersionMark Closed(PendingArchive? pending, ArchiveNotice? notice)
    {
        var (size, modified, wal) = Signature();
        return new VersionMark(1, version, false, size, modified, wal, pending, notice);
    }

    private VersionMark? ReadMark()
    {
        if (unsaved is not null)
        {
            return unsaved;
        }

        try
        {
            return File.Exists(MarkPath) && JsonSerializer.Deserialize(File.ReadAllBytes(MarkPath), ArchiveJson.Default.VersionMark) is { Format: 1 } m ? m : null;
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private void Update(Func<VersionMark?, VersionMark?> change)
    {
        lock (gate)
        {
            if (change(ReadMark()) is { } next)
            {
                WriteMark(next);
            }
        }
    }

    /// <summary>Không ghi được dấu thì vẫn làm việc: lần mở sau sẽ lưu thừa một bản, không mất gì.</summary>
    private void WriteMark(VersionMark mark)
    {
        try
        {
            WriteJson(MarkPath, mark, ArchiveJson.Default.VersionMark);
            unsaved = null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Thư mục không ghi được: giữ trong bộ nhớ để phiên này vẫn báo cho người dùng.
            unsaved = mark;
            Console.Error.WriteLine($"[archive] mark: {ex.GetType().Name}");
        }
    }

    private void Log(PendingArchive need, long bytes, string? error, long start)
    {
        var line = JsonSerializer.Serialize(
            new ArchiveLog(need.From, version, need.Reason, bytes, error is null, error, (long)Stopwatch.GetElapsedTime(start).TotalMilliseconds), ArchiveJson.Default.ArchiveLog);
        log = line;
        Console.Error.WriteLine("[archive] " + line);
    }

    private static ArchiveManifest? ReadManifest(string directory)
    {
        try
        {
            var path = Path.Combine(directory, ManifestName);
            return File.Exists(path) && JsonSerializer.Deserialize(File.ReadAllBytes(path), ArchiveJson.Default.ArchiveManifest) is { Format: 1, CreatedBy: Creator, Files: not null } m ? m : null;
        }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private static void WriteJson<T>(string path, T value, System.Text.Json.Serialization.Metadata.JsonTypeInfo<T> type)
    {
        var temp = path + ".tmp";
        using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            JsonSerializer.Serialize(stream, value, type);
            stream.Flush(flushToDisk: true);
        }

        File.Move(temp, path, overwrite: true);
    }

    /// <summary>Tệp chạy một tệp: chính nó (đường dẫn tương đối rỗng). Gói .app: mọi tệp bên trong.</summary>
    private static IEnumerable<(string Full, string Relative)> ProgramFiles(string path) => Directory.Exists(path)
        ? Directory.EnumerateFiles(path, "*", SearchOption.AllDirectories).Order(StringComparer.Ordinal).Select(f => (f, Path.GetRelativePath(path, f).Replace('\\', '/')))
        : File.Exists(path) ? [(path, "")] : [];

    private static string Local(string root, string relative) => Path.Combine(root, relative.Replace('/', Path.DirectorySeparatorChar));

    private static string Safe(string text) => string.Concat(text.Select(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '-' ? c : '_')).TrimStart('.');

    private static string Hash(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20, FileOptions.SequentialScan);
        return Convert.ToHexStringLower(SHA256.HashData(stream));
    }

    private static void Flush(string path)
    {
        if (OperatingSystem.IsWindows())
        {
            File.SetAttributes(path, FileAttributes.Normal);
        }

        using var stream = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
        stream.Flush(flushToDisk: true);
    }

    private static long? DriveSpace(string directory)
    {
        try
        {
            var root = OperatingSystem.IsWindows() ? Path.GetPathRoot(Path.GetFullPath(directory))! : Path.GetFullPath(directory);
            return new DriveInfo(root).AvailableFreeSpace;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            // Ổ mạng không hỏi được chỗ trống: cứ chép, hết chỗ thì lỗi ở bước chép.
            return null;
        }
    }

    private string Guide(ArchiveManifest m)
    {
        var from = m.From is { } v ? "HEAD " + v : "bản HEAD cũ (không rõ số phiên bản)";
        var program = m.Program is { } p
            ? $"Tệp chạy của bản cũ là {p} trong thư mục này. Chép nó ra nơi khác, ví dụ màn hình nền, rồi mở từ đó."
            : "Bản lưu này không có tệp chạy của bản cũ. Tải lại bản HEAD cũ từ nơi phát hành.";
        string[] lines =
        [
            "BẢN LƯU TRƯỚC KHI CẬP NHẬT HEAD",
            "",
            $"Dữ liệu trong thư mục này là của {from}, được giữ lại khi HEAD {m.To} mở lần đầu.",
            $"Thời điểm lưu (giờ UTC): {m.At}",
            .. m.OpenedByNewVersion ? (string[])[$"Lưu ý: lần lưu đầu không được, nên HEAD {m.To} đã mở dữ liệu trước khi có bản lưu này."] : [],
            "",
            "MẬT KHẨU",
            "Mở bằng mật khẩu đang dùng. Nếu đã đổi mật khẩu hoặc mã khôi phục sau khi cập nhật thì dùng mật khẩu, mã mới; HEAD đổi khóa của bản lưu theo.",
            "Nếu bạn tự chép bản lưu này ra nơi khác, bản chép đó giữ mật khẩu lúc chép.",
            "",
            "CÁCH QUAY VỀ BẢN CŨ",
            "Số liệu nhập sau khi cập nhật không có trong bản lưu.",
            "1. Đóng HEAD. Không mở HEAD cho đến khi xong bước 4.",
            $"2. Mở thư mục dữ liệu: {dataDirectory}",
            "   Tạo một thư mục mới ở nơi khác, rồi chuyển vào đó các tệp head.db, head.db-wal, head.db-shm, head.db-journal (nếu có) và sau cùng là keystore.json.",
            $"3. Chép các tệp trong thư mục {DataFolder} ở đây vào thư mục dữ liệu, tệp keystore.json chép sau cùng.",
            "4. Kiểm lại: thư mục dữ liệu phải có đủ head.db và keystore.json. Thiếu keystore.json mà mở HEAD thì HEAD sẽ mời tạo tài khoản mới và xóa head.db.",
            $"5. {program}",
            "",
            "Không dùng bản cũ để mở dữ liệu đang dùng với bản mới. Hãy quay về bằng bản lưu này.",
        ];
        return string.Join("\r\n", lines) + "\r\n";
    }

    private sealed class ArchiveException(string code) : Exception(code)
    {
        public string Code { get; } = code;
    }
}

internal sealed record ArchiveLog(string? From, string To, string Reason, long Bytes, bool Saved, string? Error, long Milliseconds);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, WriteIndented = false)]
[JsonSerializable(typeof(VersionMark))]
[JsonSerializable(typeof(ArchiveManifest))]
[JsonSerializable(typeof(ArchiveLog))]
internal sealed partial class ArchiveJson : JsonSerializerContext;
