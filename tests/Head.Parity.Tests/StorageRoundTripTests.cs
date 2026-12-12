using Head.Data;
using Head.Domain.Tables;
using Head.Import;
using Head.Import.Xlsx;
using Microsoft.Data.Sqlite;

namespace Head.Parity.Tests;

/// <summary>
/// Bảng đã nạp được lưu vào CSDL mã hóa (datasets, source_rows) và đọc lại khi mở phiên: mọi bảng của các tệp giả trong
/// oracle/out phải trở về y nguyên (tên sheet, thứ tự cột, giá trị ô, ô JS null, khóa không có), để phân tích sau khi mở lại
/// cho cùng kết quả như lúc nạp.
/// </summary>
public sealed class StorageRoundTripTests : IDisposable
{
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-store-");

    public void Dispose()
    {
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    [Fact]
    public void Every_synthetic_table_round_trips_through_the_encrypted_store()
    {
        var key = EncryptedDatabase.RandomKey();
        var now = DateTimeOffset.UtcNow;
        var saved = new List<(long Id, string File, ImportedTable Table)>();
        using (var db = HeadDatabase.Open(dir.FullName, key, "test", now))
        {
            foreach (var path in Directory.EnumerateFiles(Oracle.OutDirectory(), "*.*", SearchOption.AllDirectories)
                         .Where(p => p.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase) || p.EndsWith(".csv", StringComparison.OrdinalIgnoreCase))
                         .Order(StringComparer.Ordinal))
            {
                var bytes = File.ReadAllBytes(path);
                ImportedTable table;
                try
                {
                    table = SpreadsheetImport.Read(bytes, Path.GetFileName(path));
                }
                catch (SpreadsheetReadException)
                {
                    continue;
                }

                var id = db.Datasets.Save(DatasetKinds.HivInfo, path, DatasetStore.Hash(bytes), null, table, null, now);
                saved.Add((id, Path.GetFileName(path), table));
            }
        }

        Assert.True(saved.Count >= 80, $"Chỉ có {saved.Count} bảng.");
        Assert.Contains(saved, s => s.Table.Rows.Any(r => r.Missing is not null));
        Assert.Contains(saved, s => s.Table.Rows.Any(r => r.Values.Any(v => v is null)));

        using var reopened = HeadDatabase.Open(dir.FullName, key, "test", now);
        var infos = reopened.Datasets.List().ToDictionary(d => d.Id);
        var miss = new Mismatches("source_rows");
        foreach (var (id, file, table) in saved)
        {
            var back = reopened.Datasets.Load(infos[id]);
            var (want, got) = (Show(table), Show(back));
            miss.Check(want == got, () => $"{file}: lưu {want.Length} ký tự, đọc lại khác");
        }

        miss.AssertNone();
    }

    private static string Show(ImportedTable t) =>
        System.Text.Json.JsonSerializer.Serialize(new
        {
            sheet = t.SheetName,
            columns = t.Columns,
            rows = t.Rows.Select(r => new { v = r.Values, m = r.Missing }),
        });
}
