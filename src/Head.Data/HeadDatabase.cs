using System.Globalization;
using Microsoft.Data.Sqlite;

namespace Head.Data;

/// <summary>
/// CSDL ứng dụng <c>head.db</c> (thiết kế mục 10.4): mở bằng DEK, chạy migration đánh số tuần tự trong transaction,
/// sao lưu tệp vào <c>backup/</c> trước khi nâng lược đồ của một CSDL đã có dữ liệu.
/// </summary>
public sealed class HeadDatabase : IDisposable
{
    public const string FileName = "head.db";
    public const string BackupFolder = "backup";

    /// <summary>Các bước migration; bước thứ i đưa lược đồ từ phiên bản i lên i + 1.</summary>
    private static readonly string[] Migrations =
    [
        """
        CREATE TABLE meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
        CREATE TABLE settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE datasets (
            id INTEGER PRIMARY KEY,
            kind TEXT NOT NULL,
            file_name TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            sheet TEXT,
            export_date TEXT,
            imported_at TEXT NOT NULL,
            row_count INTEGER NOT NULL,
            columns TEXT NOT NULL,
            column_map TEXT,
            active INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX datasets_kind_active ON datasets (kind, active);
        CREATE TABLE source_rows (
            dataset_id INTEGER NOT NULL REFERENCES datasets (id) ON DELETE CASCADE,
            sheet TEXT NOT NULL,
            row_no INTEGER NOT NULL,
            cells TEXT NOT NULL,
            PRIMARY KEY (dataset_id, sheet, row_no)
        ) WITHOUT ROWID;
        CREATE TABLE dedup_decisions (
            group_key TEXT PRIMARY KEY,
            choice TEXT NOT NULL,
            decided_at TEXT NOT NULL
        );
        CREATE TABLE analysis_runs (
            id INTEGER PRIMARY KEY,
            dataset_id INTEGER REFERENCES datasets (id) ON DELETE SET NULL,
            tier TEXT,
            filters TEXT,
            cutoff TEXT,
            ruleset_version TEXT,
            kpi TEXT,
            created_at TEXT NOT NULL
        );
        CREATE TABLE audit_log (
            id INTEGER PRIMARY KEY,
            at TEXT NOT NULL,
            kind TEXT NOT NULL,
            detail TEXT
        );
        """,
    ];

    /// <summary>Phiên bản lược đồ mới nhất.</summary>
    public static int LatestVersion => Migrations.Length;

    internal static string[] CurrentMigrations => Migrations;

    private HeadDatabase(SqliteConnection connection, string path)
    {
        Connection = connection;
        Readers = new DatabaseReaders(path);
    }

    /// <summary>
    /// Kết nối đang mở. Mọi kho dữ liệu dùng chung kết nối này, chỉ trên một luồng (luồng giao diện): <c>SqliteConnection</c>
    /// không an toàn khi nhiều luồng dùng chung. Luồng nền đọc qua kết nối riêng của <see cref="Readers"/>.
    /// </summary>
    public SqliteConnection Connection { get; private set; }

    /// <summary>Các kết nối chỉ đọc riêng cho luồng nền (D01).</summary>
    public DatabaseReaders Readers { get; }

    /// <summary>Số đo của lần đóng (<see cref="Dispose"/>): thu hồi kết nối đọc, rồi đóng kết nối chính. Chưa đóng thì null.</summary>
    public (ReaderRevokeTimings Readers, TimeSpan MainClose)? CloseTimings { get; private set; }

    public SettingsStore Settings => new(Connection);

    public AuditLog Audit => new(Connection);

    public DatasetStore Datasets => new(Connection, Readers);

    public DedupDecisionStore DedupDecisions => new(Connection);

    /// <summary>
    /// Mở (hoặc tạo) <c>head.db</c> trong <paramref name="directory"/> bằng DEK và đưa lược đồ lên bản mới nhất.
    /// Ném <see cref="WrongKeyException"/> khi khóa không mở được tệp.
    /// </summary>
    /// <param name="appVersion">Phiên bản ứng dụng, ghi vào <c>meta</c> khi tạo CSDL.</param>
    public static HeadDatabase Open(string directory, ReadOnlySpan<byte> key, string appVersion, DateTimeOffset now) =>
        Open(directory, key, appVersion, now, Migrations);

    /// <summary>
    /// Như <see cref="Open(string, ReadOnlySpan{byte}, string, DateTimeOffset)"/> với danh sách migration cho trước (kiểm thử).
    /// Một bước migration lỗi: đóng CSDL, chép bản sao lưu vừa tạo đè lên <c>head.db</c> (bỏ WAL), ném
    /// <see cref="MigrationFailedException"/> (thiết kế 15.1, bước 6: bản mới không mở được dữ liệu thì quay về bản cũ).
    /// </summary>
    internal static HeadDatabase Open(string directory, ReadOnlySpan<byte> key, string appVersion, DateTimeOffset now, string[] migrations)
    {
        Directory.CreateDirectory(directory);
        var path = Path.Combine(directory, FileName);
        var connection = EncryptedDatabase.Open(path, key);
        string? backup = null;
        var from = 0;
        try
        {
            from = SchemaVersion(connection);
            Migrate(connection, directory, appVersion, now, migrations, out backup);
            return new HeadDatabase(connection, path);
        }
        catch (Exception ex) when (backup is not null && ex is SqliteException or IOException)
        {
            EncryptedDatabase.Close(connection);
            foreach (var suffix in new[] { "-wal", "-shm" })
            {
                File.Delete(path + suffix);
            }

            File.Copy(backup, path, overwrite: true);
            throw new MigrationFailedException(from, migrations.Length, ex);
        }
        catch
        {
            EncryptedDatabase.Close(connection);
            throw;
        }
    }

    /// <summary>Phiên bản lược đồ hiện tại (<c>PRAGMA user_version</c>).</summary>
    public static int SchemaVersion(SqliteConnection connection)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "PRAGMA user_version;";
        return Convert.ToInt32(command.ExecuteScalar(), CultureInfo.InvariantCulture);
    }

    private static void Migrate(
        SqliteConnection connection, string directory, string appVersion, DateTimeOffset now, string[] migrations, out string? backup)
    {
        backup = null;
        var version = SchemaVersion(connection);
        if (version > migrations.Length)
        {
            throw new InvalidOperationException($"CSDL có lược đồ {version}, mới hơn phiên bản ứng dụng này hỗ trợ ({migrations.Length}).");
        }

        if (version == migrations.Length)
        {
            return;
        }

        if (version > 0)
        {
            backup = Backup(connection, directory, version, now);
        }

        for (var v = version; v < migrations.Length; v++)
        {
            using var transaction = connection.BeginTransaction();
            using (var command = connection.CreateCommand())
            {
                command.Transaction = transaction;
                command.CommandText = migrations[v] + $"\nPRAGMA user_version = {v + 1};";
                command.ExecuteNonQuery();
            }

            if (v == 0)
            {
                using var meta = connection.CreateCommand();
                meta.Transaction = transaction;
                meta.CommandText = "INSERT INTO meta (key, value) VALUES ('created_by', $app), ('created_at', $at);";
                meta.Parameters.AddWithValue("$app", appVersion);
                meta.Parameters.AddWithValue("$at", Stamp(now));
                meta.ExecuteNonQuery();
            }

            transaction.Commit();
        }
    }

    /// <summary>
    /// Sao lưu <c>head.db</c> trước khi nâng lược đồ: dồn WAL vào tệp chính rồi chép tệp (các trang vẫn được mã hóa).
    /// </summary>
    private static string Backup(SqliteConnection connection, string directory, int version, DateTimeOffset now)
    {
        using (var command = connection.CreateCommand())
        {
            command.CommandText = "PRAGMA wal_checkpoint(TRUNCATE);";
            command.ExecuteNonQuery();
        }

        var backupDir = Path.Combine(directory, BackupFolder);
        Directory.CreateDirectory(backupDir);
        var name = $"head-v{version}-{now.UtcDateTime:yyyyMMdd'T'HHmmss'Z'}.db";
        var backup = Path.Combine(backupDir, name);
        File.Copy(Path.Combine(directory, FileName), backup, overwrite: true);
        return backup;
    }

    /// <summary>Thời điểm dạng ISO 8601 UTC, như mọi cột thời gian của CSDL.</summary>
    public static string Stamp(DateTimeOffset at) => at.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);

    /// <summary>Đóng mọi kết nối của phiên, không giữ lại trong pool.</summary>
    public void Dispose()
    {
        if (Connection is { } c)
        {
            // Kết nối đọc đóng trước: kết nối chính là kết nối cuối cùng, SQLite checkpoint và xóa tệp WAL.
            var readers = Readers.Close();
            var start = System.Diagnostics.Stopwatch.GetTimestamp();
            EncryptedDatabase.Close(c);
            CloseTimings = (readers, System.Diagnostics.Stopwatch.GetElapsedTime(start));
            Connection = null!;
        }
    }
}

/// <summary>
/// Nâng lược đồ CSDL lỗi; <c>head.db</c> đã được trả về bản sao lưu trước khi nâng (lược đồ <see cref="FromVersion"/>).
/// </summary>
public sealed class MigrationFailedException(int fromVersion, int toVersion, Exception inner)
    : Exception($"Không nâng được lược đồ CSDL từ {fromVersion} lên {toVersion}; đã khôi phục bản sao lưu.", inner)
{
    public int FromVersion { get; } = fromVersion;

    public int ToVersion { get; } = toVersion;
}
