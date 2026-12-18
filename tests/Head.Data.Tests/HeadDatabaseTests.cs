using Head.Data;
using Microsoft.Data.Sqlite;

namespace Head.Data.Tests;

public sealed class HeadDatabaseTests : IDisposable
{
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-schema-");
    private readonly DateTimeOffset now = new(2026, 12, 12, 8, 0, 0, TimeSpan.Zero);

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    [Fact]
    public void New_database_gets_latest_schema_and_meta()
    {
        var key = EncryptedDatabase.RandomKey();
        using (var db = HeadDatabase.Open(dir.FullName, key, "2.0.0", now))
        {
            Assert.Equal(HeadDatabase.LatestVersion, HeadDatabase.SchemaVersion(db.Connection));
            using var cmd = db.Connection.CreateCommand();
            cmd.CommandText = "SELECT value FROM meta WHERE key = 'created_by';";
            Assert.Equal("2.0.0", cmd.ExecuteScalar());
        }

        // Mở lại không chạy lại migration, không sao lưu.
        using (HeadDatabase.Open(dir.FullName, key, "2.0.1", now))
        {
        }

        Assert.False(Directory.Exists(Path.Combine(dir.FullName, HeadDatabase.BackupFolder)));
    }

    [Fact]
    public void Wrong_key_is_rejected()
    {
        using (HeadDatabase.Open(dir.FullName, EncryptedDatabase.RandomKey(), "2.0.0", now))
        {
        }

        Assert.Throws<WrongKeyException>(() => HeadDatabase.Open(dir.FullName, EncryptedDatabase.RandomKey(), "2.0.0", now));
    }

    [Fact]
    public void Newer_schema_is_refused()
    {
        var key = EncryptedDatabase.RandomKey();
        using (var db = HeadDatabase.Open(dir.FullName, key, "2.0.0", now))
        {
            using var cmd = db.Connection.CreateCommand();
            cmd.CommandText = $"PRAGMA user_version = {HeadDatabase.LatestVersion + 1};";
            cmd.ExecuteNonQuery();
        }

        Assert.Throws<InvalidOperationException>(() => HeadDatabase.Open(dir.FullName, key, "2.0.0", now));
    }

    [Fact]
    public void Failed_migration_restores_the_backup()
    {
        var key = EncryptedDatabase.RandomKey();
        using (var db = HeadDatabase.Open(dir.FullName, key, "2.0.0", now))
        {
            db.Settings.Set("ui.theme", "\"dark\"", now);
        }

        // Bước 2 chạy xong (đã ghi), bước 3 lỗi: phải quay về đúng tệp trước khi nâng, không còn bảng của bước 2.
        string[] migrations = [.. HeadDatabase.CurrentMigrations, "CREATE TABLE extra (x INTEGER);", "SELECT * FROM no_such_table;"];
        var ex = Assert.Throws<MigrationFailedException>(() => HeadDatabase.Open(dir.FullName, key, "2.0.1", now, migrations));
        Assert.Equal((HeadDatabase.LatestVersion, migrations.Length), (ex.FromVersion, ex.ToVersion));
        Assert.Single(Directory.GetFiles(Path.Combine(dir.FullName, HeadDatabase.BackupFolder)));

        using (var db = HeadDatabase.Open(dir.FullName, key, "2.0.0", now))
        {
            Assert.Equal(HeadDatabase.LatestVersion, HeadDatabase.SchemaVersion(db.Connection));
            Assert.Equal("\"dark\"", db.Settings.Get("ui.theme"));
            using var cmd = db.Connection.CreateCommand();
            cmd.CommandText = "SELECT count(*) FROM sqlite_master WHERE name = 'extra';";
            Assert.Equal(0L, cmd.ExecuteScalar());
        }
    }

    [Fact]
    public void AuditLog_RecentByKind_filters_identified_exports_newest_first()
    {
        var key = EncryptedDatabase.RandomKey();
        using var db = HeadDatabase.Open(dir.FullName, key, "2.0.2", now);
        db.Audit.Append(AuditKinds.Export, """{"type":"report19","rows":10}""", now);
        db.Audit.Append(AuditKinds.IdentifiedExport, """{"tier":"TW","tierLabel":"Tuyến Trung ương","account":"A","type":"qualityList","rows":5}""", now.AddMinutes(1));
        db.Audit.Append(AuditKinds.Login, """{"failedBefore":0}""", now.AddMinutes(2));
        db.Audit.Append(AuditKinds.IdentifiedExport, """{"tier":"TINH","tierLabel":"Tuyến tỉnh","account":"A","type":"dedupList","rows":2}""", now.AddMinutes(3));

        var identified = db.Audit.RecentByKind(AuditKinds.IdentifiedExport);
        Assert.Equal(2, identified.Count);
        Assert.All(identified, e => Assert.Equal(AuditKinds.IdentifiedExport, e.Kind));
        Assert.Contains("\"type\":\"dedupList\"", identified[0].Detail);
        Assert.Contains("\"type\":\"qualityList\"", identified[1].Detail);
        Assert.Single(db.Audit.RecentByKind(AuditKinds.IdentifiedExport, limit: 1));
    }
}
