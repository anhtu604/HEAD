using Head.Data;
using Head.Domain.Tables;
using Microsoft.Data.Sqlite;

namespace Head.Data.Tests;

/// <summary>Nạp tệp mới thay tệp cũ, gỡ bộ dữ liệu: chỉ giữ thông tin tệp, không giữ dòng gốc.</summary>
public sealed class DatasetHistoryTests : IDisposable
{
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-datasets-");
    private readonly DateTimeOffset now = new(2026, 12, 12, 8, 0, 0, TimeSpan.Zero);

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private static ImportedTable Table(int rows) => new(
        "DATA", ["A", "B"], Enumerable.Range(0, rows).Select(i => new ImportedRow([$"a{i}", null], null)).ToArray());

    private static long RowsOf(HeadDatabase db, long id)
    {
        using var command = db.Connection.CreateCommand();
        command.CommandText = "SELECT count(*) FROM source_rows WHERE dataset_id = $id;";
        command.Parameters.AddWithValue("$id", id);
        return (long)command.ExecuteScalar()!;
    }

    [Fact]
    public void Replacing_drops_old_rows_of_the_same_kind_only()
    {
        using var db = HeadDatabase.Open(dir.FullName, EncryptedDatabase.RandomKey(), "2.0.0", now);
        var first = db.Datasets.Save(DatasetKinds.HivInfo, "cu.xlsx", "aa", "2026-11-30", Table(3), null, now);
        var hmed = db.Datasets.Save(DatasetKinds.Hmed, "hmed.xlsx", "bb", null, Table(2), null, now);
        var second = db.Datasets.Save(DatasetKinds.HivInfo, "moi.xlsx", "cc", "2026-12-01", Table(4), null, now, dropPrevious: true);

        Assert.Equal(0, RowsOf(db, first));
        Assert.Equal(2, RowsOf(db, hmed));
        Assert.Equal(4, RowsOf(db, second));
        var list = db.Datasets.List(DatasetKinds.HivInfo);
        Assert.Equal([second, first], list.Select(d => d.Id));
        Assert.Equal(3, list.Single(d => d.Id == first).RowCount);
        Assert.False(list.Single(d => d.Id == first).Active);
        Assert.Equal(second, db.Datasets.Active(DatasetKinds.HivInfo)?.Id);
    }

    [Fact]
    public void Retire_keeps_file_info_without_rows()
    {
        using var db = HeadDatabase.Open(dir.FullName, EncryptedDatabase.RandomKey(), "2.0.0", now);
        var id = db.Datasets.Save(DatasetKinds.HivInfo, "tep.xlsx", "aa", null, Table(5), null, now);

        Assert.True(db.Datasets.Retire(id));
        Assert.False(db.Datasets.Retire(id + 100));

        Assert.Equal(0, RowsOf(db, id));
        Assert.Null(db.Datasets.Active(DatasetKinds.HivInfo));
        var info = Assert.Single(db.Datasets.List());
        Assert.Equal(("tep.xlsx", 5, false), (info.FileName, info.RowCount, info.Active));
    }
}
