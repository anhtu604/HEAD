using System.Text;
using Head.Data;
using Microsoft.Data.Sqlite;

namespace Head.Data.Tests;

public sealed class EncryptedDatabaseTests : IDisposable
{
    private const string Marker = "NGUYEN-VAN-MAU-079123456789";
    private readonly DirectoryInfo _dir = Directory.CreateTempSubdirectory("head-db-");

    private string DbPath => Path.Combine(_dir.FullName, "head.db");

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        _dir.Delete(recursive: true);
    }

    /// <summary>Kiểm khóa của bản lưu (QĐ-T93) đi qua đường dẫn dạng <c>file:</c>: ký tự nào của tên thư mục cũng phải tới đúng tệp.</summary>
    [Theory]
    [InlineData("%41")]
    [InlineData("100% dữ liệu")]
    [InlineData("Dữ liệu của tôi")]
    [InlineData("a#b;c&d=e+f")]
    public void OpensWith_finds_the_file_whatever_the_folder_name(string folder)
    {
        var root = Directory.CreateTempSubdirectory("head-khoa-");
        try
        {
            var directory = root.CreateSubdirectory(folder).FullName;
            var path = Path.Combine(directory, "head.db");
            var key = Enumerable.Range(1, EncryptedDatabase.KeySize).Select(i => (byte)i).ToArray();
            using (var connection = EncryptedDatabase.Open(path, key))
            using (var command = connection.CreateCommand())
            {
                command.CommandText = "CREATE TABLE t (x INTEGER);";
                command.ExecuteNonQuery();
            }

            var before = File.ReadAllBytes(path);
            Assert.True(EncryptedDatabase.OpensWith(path, key));
            key[0]++;
            Assert.False(EncryptedDatabase.OpensWith(path, key));
            Assert.Equal(before, File.ReadAllBytes(path));
            Assert.Equal([path], Directory.GetFiles(directory));
        }
        finally
        {
            root.Delete(recursive: true);
        }
    }

    [Fact]
    public void Encrypted_file_has_no_plaintext_header_and_reopens_with_same_key()
    {
        var key = EncryptedDatabase.RandomKey();
        using (var db = EncryptedDatabase.Open(DbPath, key))
        {
            Exec(db, "CREATE TABLE t(v TEXT);");
            Exec(db, $"INSERT INTO t VALUES ('{Marker}');");
        }

        Assert.False(EncryptedDatabase.LooksUnencrypted(DbPath));

        using var reopened = EncryptedDatabase.Open(DbPath, key);
        Assert.Equal(Marker, Scalar(reopened, "SELECT v FROM t;"));
    }

    [Fact]
    public void E03_SessionConnectionsNeverPoolAndCloseReleasesWalAndFile()
    {
        var key = EncryptedDatabase.RandomKey();
        using var main = EncryptedDatabase.Open(DbPath, key);
        Assert.False(new SqliteConnectionStringBuilder(main.ConnectionString).Pooling);
        Exec(main, "CREATE TABLE t(v INTEGER); INSERT INTO t VALUES (7);");
        using (var reader = EncryptedDatabase.OpenReader(DbPath, key))
        {
            Assert.False(new SqliteConnectionStringBuilder(reader.ConnectionString).Pooling);
            Assert.Equal(7L, Scalar(reader, "SELECT v FROM t;"));
        }

        EncryptedDatabase.Close(main);
        Assert.Equal(System.Data.ConnectionState.Closed, main.State);
        Assert.False(File.Exists(DbPath + "-wal"));
        Assert.False(File.Exists(DbPath + "-shm"));
        using (File.Open(DbPath, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { }
        using var reopened = EncryptedDatabase.Open(DbPath, key);
        Assert.Equal(7L, Scalar(reopened, "SELECT v FROM t;"));
    }

    [Fact]
    public void Wrong_key_is_rejected()
    {
        using (var db = EncryptedDatabase.Open(DbPath, EncryptedDatabase.RandomKey()))
        {
            Exec(db, "CREATE TABLE t(v TEXT);");
        }

        Assert.Throws<WrongKeyException>(() => EncryptedDatabase.Open(DbPath, EncryptedDatabase.RandomKey()));
    }

    [Fact]
    public void Plaintext_never_appears_in_database_or_wal_files()
    {
        var key = EncryptedDatabase.RandomKey();
        using var db = EncryptedDatabase.Open(DbPath, key);
        Exec(db, "CREATE TABLE t(v TEXT);");
        for (var i = 0; i < 200; i++)
        {
            Exec(db, $"INSERT INTO t VALUES ('{Marker}-{i}');");
        }

        // Kết nối còn mở: dữ liệu mới nằm trong tệp WAL, chưa checkpoint.
        var marker = Encoding.UTF8.GetBytes(Marker);
        foreach (var file in _dir.GetFiles("head.db*"))
        {
            var bytes = ReadShared(file.FullName);
            Assert.True(bytes.AsSpan().IndexOf(marker) < 0, $"Tìm thấy dữ liệu rõ trong {file.Name}");
        }

        Assert.True(File.Exists(DbPath + "-wal"));
    }

    [Fact]
    public void Unencrypted_database_is_detected_as_plaintext()
    {
        using (var db = EncryptedDatabase.OpenUnencrypted(DbPath))
        {
            Exec(db, "CREATE TABLE t(v TEXT);");
        }

        Assert.True(EncryptedDatabase.LooksUnencrypted(DbPath));
    }

    [Fact]
    public void Rekey_switches_to_the_new_key()
    {
        var oldKey = EncryptedDatabase.RandomKey();
        var newKey = EncryptedDatabase.RandomKey();
        using (var db = EncryptedDatabase.Open(DbPath, oldKey))
        {
            Exec(db, "CREATE TABLE t(v TEXT);");
            Exec(db, $"INSERT INTO t VALUES ('{Marker}');");
            EncryptedDatabase.Rekey(db, newKey);
        }

        Assert.Throws<WrongKeyException>(() => EncryptedDatabase.Open(DbPath, oldKey));
        using var reopened = EncryptedDatabase.Open(DbPath, newKey);
        Assert.Equal(Marker, Scalar(reopened, "SELECT v FROM t;"));
    }

    private static void Exec(SqliteConnection db, string sql)
    {
        using var cmd = db.CreateCommand();
        cmd.CommandText = sql;
        cmd.ExecuteNonQuery();
    }

    private static object? Scalar(SqliteConnection db, string sql)
    {
        using var cmd = db.CreateCommand();
        cmd.CommandText = sql;
        return cmd.ExecuteScalar();
    }

    private static byte[] ReadShared(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var memory = new MemoryStream();
        stream.CopyTo(memory);
        return memory.ToArray();
    }
}
