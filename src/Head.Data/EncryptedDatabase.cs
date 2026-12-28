using System.Security.Cryptography;
using Microsoft.Data.Sqlite;

namespace Head.Data;

/// <summary>
/// Mở CSDL SQLite mã hóa bằng SQLite3 Multiple Ciphers, lược đồ tương thích SQLCipher 4
/// (AES-256-CBC từng trang 4 KB, HMAC-SHA512 từng trang). Thiết kế mục 10.2.
/// </summary>
public static class EncryptedDatabase
{
    public const int KeySize = 32;

    private static readonly Lock InitLock = new();
    private static bool _initialized;

    /// <summary>Nạp thư viện sqlite3mc gốc. Gọi một lần trước mọi kết nối.</summary>
    public static void EnsureInitialized()
    {
        lock (InitLock)
        {
            if (_initialized)
            {
                return;
            }

            SQLitePCL.Batteries_V2.Init();
            _initialized = true;
        }
    }

    /// <summary>
    /// Mở (hoặc tạo) CSDL mã hóa bằng khóa thô 256 bit.
    /// Ném <see cref="WrongKeyException"/> khi khóa không mở được tệp đã có.
    /// </summary>
    public static SqliteConnection Open(string path, ReadOnlySpan<byte> key)
    {
        if (key.Length != KeySize)
        {
            throw new ArgumentException($"Khóa CSDL phải dài đúng {KeySize} byte.", nameof(key));
        }

        EnsureInitialized();
        var connection = new SqliteConnection(ConnectionString(path));
        try
        {
            connection.Open();
            // Chuỗi hex của khóa đi qua một string .NET (không ghi đè được); chỉ tồn tại trong thời gian rất ngắn.
            var hex = Convert.ToHexString(key);
            Execute(connection, "PRAGMA cipher = 'sqlcipher';");
            Execute(connection, "PRAGMA legacy = 4;");
            Execute(connection, $"PRAGMA key = \"x'{hex}'\";");
            VerifyReadable(connection);
            ApplyPragmas(connection);
            return connection;
        }
        catch
        {
            connection.Dispose();
            throw;
        }
    }

    /// <summary>
    /// Mở kết nối chỉ đọc thứ hai tới CSDL đã có (D01): cùng khóa, cùng tệp (tệp đã ở chế độ WAL nên kết nối này đọc qua WAL,
    /// không đổi chế độ nhật ký), <c>PRAGMA query_only</c>. Mở ở chế độ đọc ghi của SQLite chứ không phải
    /// <c>SQLITE_OPEN_READONLY</c>, để khi nó là kết nối đóng cuối cùng SQLite vẫn checkpoint và xóa được tệp WAL.
    /// </summary>
    public static SqliteConnection OpenReader(string path, ReadOnlySpan<byte> key)
    {
        if (key.Length != KeySize)
        {
            throw new ArgumentException($"Khóa CSDL phải dài đúng {KeySize} byte.", nameof(key));
        }

        if (!File.Exists(path))
        {
            throw new FileNotFoundException("Chưa có CSDL.", path);
        }

        EnsureInitialized();
        var connection = new SqliteConnection(ConnectionString(path));
        try
        {
            connection.Open();
            var hex = Convert.ToHexString(key);
            Execute(connection, "PRAGMA cipher = 'sqlcipher';");
            Execute(connection, "PRAGMA legacy = 4;");
            Execute(connection, $"PRAGMA key = \"x'{hex}'\";");
            VerifyReadable(connection);
            Execute(connection, "PRAGMA query_only = ON;");
            Execute(connection, "PRAGMA temp_store = MEMORY;");
            return connection;
        }
        catch
        {
            connection.Dispose();
            throw;
        }
    }

    /// <summary>
    /// Khóa có mở được tệp này không, không ghi gì vào tệp hay cạnh tệp (chế độ <c>immutable</c>: không tạo <c>-wal</c>, <c>-shm</c>, không
    /// dồn WAL). Dùng cho bản lưu đã có SHA-256.
    /// </summary>
    public static bool OpensWith(string path, ReadOnlySpan<byte> key)
    {
        if (key.Length != KeySize || !File.Exists(path) || new FileInfo(path).Length == 0)
        {
            return false;
        }

        EnsureInitialized();
        var source = FileUri(Path.GetFullPath(path)) + "?immutable=1";
        using var connection = new SqliteConnection(new SqliteConnectionStringBuilder { DataSource = source, Mode = SqliteOpenMode.ReadOnly, Pooling = false }.ToString());
        connection.Open();
        Execute(connection, "PRAGMA cipher = 'sqlcipher';");
        Execute(connection, "PRAGMA legacy = 4;");
        Execute(connection, $"PRAGMA key = \"x'{Convert.ToHexString(key)}'\";");
        try
        {
            VerifyReadable(connection);
            return true;
        }
        catch (WrongKeyException)
        {
            return false;
        }
    }

    /// <summary>
    /// Đường dẫn dạng <c>file:</c> của SQLite. Tự mã hóa từng phần vì <see cref="Uri"/> giải mã sẵn chuỗi như <c>%41</c> có thật trong tên
    /// thư mục, và để tên máy của ổ mạng ở phần SQLite không nhận.
    /// </summary>
    private static string FileUri(string path)
    {
        var parts = (OperatingSystem.IsWindows() ? path.Replace('\\', '/') : path).Split('/').Select(Uri.EscapeDataString);
        var encoded = string.Join('/', parts).Replace("%3A", ":", StringComparison.Ordinal);
        return "file://" + (encoded.StartsWith('/') ? "" : "/") + encoded;
    }

    /// <summary>Mở CSDL không mã hóa. Chỉ dùng cho đo so sánh tốc độ.</summary>
    public static SqliteConnection OpenUnencrypted(string path)
    {
        EnsureInitialized();
        var connection = new SqliteConnection(ConnectionString(path));
        connection.Open();
        ApplyPragmas(connection);
        return connection;
    }

    /// <summary>Đổi khóa CSDL (PRAGMA rekey), dùng khi cần thay DEK.</summary>
    public static void Rekey(SqliteConnection connection, ReadOnlySpan<byte> newKey)
    {
        if (newKey.Length != KeySize)
        {
            throw new ArgumentException($"Khóa CSDL phải dài đúng {KeySize} byte.", nameof(newKey));
        }

        Execute(connection, "PRAGMA wal_checkpoint(TRUNCATE);");
        Execute(connection, "PRAGMA journal_mode = DELETE;");
        Execute(connection, $"PRAGMA rekey = \"x'{Convert.ToHexString(newKey)}'\";");
        Execute(connection, "PRAGMA journal_mode = WAL;");
    }

    /// <summary>Đóng đồng bộ kết nối chính. SQLite checkpoint và giải phóng tệp trước khi trả về.</summary>
    public static void Close(SqliteConnection connection)
    {
        // ConnectionString luôn đặt Pooling=false. Dispose đóng hẳn kết nối gốc, kể cả khi có lỗi.
        // Không duyệt và xóa pool của các CSDL khác trên luồng khóa phiên.
        connection.Dispose();
    }

    /// <summary>Kiểm tra phần đầu tệp có phải SQLite chưa mã hóa hay không.</summary>
    public static bool LooksUnencrypted(string path)
    {
        if (!File.Exists(path))
        {
            return false;
        }

        Span<byte> header = stackalloc byte[16];
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        var read = stream.Read(header);
        return read == 16 && header.SequenceEqual("SQLite format 3\0"u8);
    }

    private static string ConnectionString(string path) =>
        new SqliteConnectionStringBuilder
        {
            DataSource = path,
            Mode = SqliteOpenMode.ReadWriteCreate,
            Pooling = false,
        }.ToString();

    private static void VerifyReadable(SqliteConnection connection)
    {
        try
        {
            using var command = connection.CreateCommand();
            command.CommandText = "SELECT count(*) FROM sqlite_schema;";
            command.ExecuteScalar();
        }
        catch (SqliteException ex) when (ex.SqliteErrorCode == 26)
        {
            // SQLITE_NOTADB: khóa sai hoặc tệp không phải CSDL.
            throw new WrongKeyException(ex);
        }
    }

    /// <summary>
    /// Chế độ ghi lớn khi nhập (phụ lục D.3): nhật ký DELETE với bộ đệm 256 MB thay cho WAL, để mỗi trang mã hóa và ghi
    /// một lần thay vì ghi vào WAL rồi checkpoint. Trong lúc đó synchronous = FULL (nhật ký DELETE với NORMAL có rủi ro nhỏ
    /// hỏng tệp khi mất điện). Dispose trả lại WAL, NORMAL và bộ đệm cũ. Gọi ngoài transaction, sau khi đã thu hồi các kết nối đọc (<see cref="DatabaseReaders.Exclusive"/>): một kết nối khác đang mở thì không đổi được chế độ nhật ký.
    /// </summary>
    public static IDisposable BulkWrite(SqliteConnection connection)
    {
        long cacheSize;
        using (var read = connection.CreateCommand())
        {
            read.CommandText = "PRAGMA cache_size;";
            cacheSize = Convert.ToInt64(read.ExecuteScalar(), System.Globalization.CultureInfo.InvariantCulture);
        }

        Execute(connection, "PRAGMA wal_checkpoint(TRUNCATE);");
        Execute(connection, "PRAGMA journal_mode = DELETE;");
        Execute(connection, "PRAGMA synchronous = FULL;");
        Execute(connection, "PRAGMA cache_size = -262144;");
        return new BulkScope(connection, cacheSize);
    }

    private sealed class BulkScope(SqliteConnection connection, long cacheSize) : IDisposable
    {
        private bool disposed;

        public void Dispose()
        {
            if (disposed)
            {
                return;
            }

            disposed = true;
            Execute(connection, $"PRAGMA cache_size = {cacheSize.ToString(System.Globalization.CultureInfo.InvariantCulture)};");
            Execute(connection, "PRAGMA journal_mode = WAL;");
            Execute(connection, "PRAGMA synchronous = NORMAL;");
        }
    }

    private static void ApplyPragmas(SqliteConnection connection)
    {
        Execute(connection, "PRAGMA journal_mode = WAL;");
        Execute(connection, "PRAGMA synchronous = NORMAL;");
        Execute(connection, "PRAGMA temp_store = MEMORY;");
        Execute(connection, "PRAGMA foreign_keys = ON;");
    }

    private static void Execute(SqliteConnection connection, string sql)
    {
        using var command = connection.CreateCommand();
        command.CommandText = sql;
        command.ExecuteNonQuery();
    }

    /// <summary>Sinh khóa ngẫu nhiên cho kiểm thử và đo tốc độ.</summary>
    public static byte[] RandomKey() => RandomNumberGenerator.GetBytes(KeySize);
}

public sealed class WrongKeyException(Exception inner)
    : Exception("Không mở được CSDL: khóa không đúng hoặc tệp đã hỏng.", inner);
