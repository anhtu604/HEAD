using System.Diagnostics;
using Head.Domain.Tables;
using Microsoft.Data.Sqlite;

namespace Head.Data.Tests;

/// <summary>D01: kết nối chỉ đọc riêng cho luồng nền (<see cref="DatabaseReaders"/>).</summary>
public sealed class DatabaseReaderTests : IDisposable
{
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-reader-");
    private readonly DateTimeOffset now = new(2026, 12, 18, 8, 0, 0, TimeSpan.Zero);
    private readonly byte[] key = EncryptedDatabase.RandomKey();

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private static ImportedTable Table(int rows) => new(
        "Sheet1",
        ["Mã", "Tên", "Năm"],
        [.. Enumerable.Range(0, rows).Select(i => new ImportedRow([$"MA{i:D6}", $"Người giả {i}", (1950 + (i % 60)).ToString(System.Globalization.CultureInfo.InvariantCulture)], null))]);

    private DatasetInfo SaveSample(HeadDatabase db, int rows)
    {
        var id = db.Datasets.Save("hivinfo", "gia.csv", "x", null, Table(rows), null, now);
        return db.Datasets.List("hivinfo").First(d => d.Id == id);
    }

    [Fact]
    public void Reader_reads_the_same_rows_with_the_same_key_and_cannot_write()
    {
        using var db = HeadDatabase.Open(dir.FullName, key, "2.0.3", now);
        var info = SaveSample(db, 1000);
        using var reader = db.Readers.TryOpen(key)!;
        Assert.Equal(db.Datasets.Load(info), reader.Datasets.ReadTable(info, reader.Revoked), new TableComparer());

        using var mode = new SqliteCommand("PRAGMA journal_mode;", GetConnection(reader));
        Assert.Equal("wal", mode.ExecuteScalar());
        using var write = new SqliteCommand("DELETE FROM source_rows;", GetConnection(reader));
        Assert.Throws<SqliteException>(() => write.ExecuteNonQuery());
    }

    [Fact]
    public void Reader_does_not_open_with_a_wrong_key()
    {
        using var db = HeadDatabase.Open(dir.FullName, key, "2.0.3", now);
        Assert.Throws<WrongKeyException>(() => db.Readers.TryOpen(EncryptedDatabase.RandomKey()));
        Assert.Equal(0, db.Readers.ActiveCount);
    }

    [Fact]
    public async Task Bulk_write_revokes_an_open_reader_instead_of_waiting_for_the_busy_timeout()
    {
        using var db = HeadDatabase.Open(dir.FullName, key, "2.0.3", now);
        var info = SaveSample(db, 10);
        var reader = db.Readers.TryOpen(key)!;
        using var entered = new ManualResetEventSlim(false);
        var worker = Task.Run(
            () =>
            {
                entered.Set();
                reader.Revoked.WaitHandle.WaitOne(TimeSpan.FromSeconds(10));
                try
                {
                    return reader.Datasets.ReadTable(info, reader.Revoked).Rows.Count;
                }
                finally
                {
                    reader.Dispose();
                }
            },
            TestContext.Current.CancellationToken);
        Assert.True(entered.Wait(TimeSpan.FromSeconds(10), TestContext.Current.CancellationToken));

        var sw = Stopwatch.StartNew();
        SaveSample(db, 10);
        Assert.True(sw.Elapsed < TimeSpan.FromSeconds(5), $"Lần ghi lớn chờ {sw.Elapsed.TotalMilliseconds:N0} ms.");
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => worker);
        Assert.Equal(0, db.Readers.ActiveCount);

        // Sau lần ghi, mở lại được kết nối đọc.
        using var again = db.Readers.TryOpen(key);
        Assert.NotNull(again);
    }

    [Fact]
    public void No_reader_opens_during_a_bulk_write()
    {
        using var db = HeadDatabase.Open(dir.FullName, key, "2.0.3", now);
        using (db.Readers.Exclusive())
        {
            Assert.Null(db.Readers.TryOpen(key));
        }

        using var reader = db.Readers.TryOpen(key);
        Assert.NotNull(reader);
    }

    [Fact]
    public async Task Long_read_stops_promptly_when_revoked()
    {
        using var db = HeadDatabase.Open(dir.FullName, key, "2.0.3", now);
        var info = SaveSample(db, 200_000);
        var reader = db.Readers.TryOpen(key)!;
        var rows = 0;
        var worker = Task.Run(
            () =>
            {
                try
                {
                    // Đọc lặp để chắc chắn lệnh thu hồi đến lúc đang đọc.
                    while (true)
                    {
                        rows += reader.Datasets.ReadTable(info, reader.Revoked).Rows.Count;
                    }
                }
                finally
                {
                    reader.Dispose();
                }
            },
            TestContext.Current.CancellationToken);
        SpinWait.SpinUntil(() => Volatile.Read(ref rows) > 0 || worker.IsCompleted, TimeSpan.FromSeconds(30));

        var sw = Stopwatch.StartNew();
        using (db.Readers.Exclusive())
        {
            Assert.True(sw.Elapsed < TimeSpan.FromMilliseconds(500), $"Thu hồi kết nối đọc mất {sw.Elapsed.TotalMilliseconds:N0} ms.");
        }

        var ex = await Assert.ThrowsAnyAsync<Exception>(() => worker);
        Assert.True(ex is OperationCanceledException or SqliteException { SqliteErrorCode: 9 }, ex.GetType().Name);
    }

    [Fact]
    public async Task Closing_the_database_closes_readers_first_so_the_wal_file_is_removed()
    {
        var db = HeadDatabase.Open(dir.FullName, key, "2.0.3", now);
        var info = SaveSample(db, 100);
        var reader = db.Readers.TryOpen(key)!;
        Assert.Equal(100, reader.Datasets.ReadTable(info, reader.Revoked).Rows.Count);
        var worker = Task.Run(
            () =>
            {
                reader.Revoked.WaitHandle.WaitOne(TimeSpan.FromSeconds(10));
                reader.Dispose();
            },
            TestContext.Current.CancellationToken);

        db.Dispose();
        await worker;
        Assert.Equal(0, db.Readers.ActiveCount);
        Assert.Throws<ObjectDisposedException>(() => db.Readers.TryOpen(key));
        Assert.False(File.Exists(Path.Combine(dir.FullName, HeadDatabase.FileName + "-wal")));
    }

    private static SqliteConnection GetConnection(DatabaseReader reader) =>
        (SqliteConnection)typeof(DatabaseReader).GetField("connection", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!
            .GetValue(reader)!;

    private sealed class TableComparer : IEqualityComparer<ImportedTable>
    {
        public bool Equals(ImportedTable? x, ImportedTable? y) =>
            x is not null && y is not null && x.Columns.SequenceEqual(y.Columns) && x.Rows.Count == y.Rows.Count
            && x.Rows.Zip(y.Rows).All(p => p.First.Values.SequenceEqual(p.Second.Values));

        public int GetHashCode(ImportedTable obj) => obj.Rows.Count;
    }
}
