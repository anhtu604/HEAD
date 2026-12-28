using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Head.Domain.Tables;
using Microsoft.Data.Sqlite;

namespace Head.Data;

/// <summary>Bảng <c>settings</c>: khóa và giá trị JSON (tuyến, địa bàn, tham số PHCR, số nhập tay, thời gian tự khóa…).</summary>
public sealed class SettingsStore(SqliteConnection connection)
{
    /// <summary>Giá trị JSON của khóa; chưa đặt thì null.</summary>
    public string? Get(string key)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT value FROM settings WHERE key = $key;";
        command.Parameters.AddWithValue("$key", key);
        return command.ExecuteScalar() as string;
    }

    /// <summary>Ghi giá trị JSON (phải là JSON hợp lệ).</summary>
    public void Set(string key, string json, DateTimeOffset now)
    {
        using (JsonDocument.Parse(json))
        {
        }

        using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO settings (key, value, updated_at) VALUES ($key, $value, $at)
            ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;
            """;
        command.Parameters.AddWithValue("$key", key);
        command.Parameters.AddWithValue("$value", json);
        command.Parameters.AddWithValue("$at", HeadDatabase.Stamp(now));
        command.ExecuteNonQuery();
    }

    /// <summary>Nhiều lần ghi cùng thành công hoặc cùng bỏ.</summary>
    public void InTransaction(Action write)
    {
        using var transaction = connection.BeginTransaction();
        write();
        transaction.Commit();
    }

    public IReadOnlyList<(string Key, string Value)> ListPrefix(string prefix)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT key, value FROM settings WHERE substr(key, 1, length($prefix)) = $prefix ORDER BY updated_at, key;";
        command.Parameters.AddWithValue("$prefix", prefix);
        using var reader = command.ExecuteReader();
        var values = new List<(string, string)>();
        while (reader.Read())
        {
            values.Add((reader.GetString(0), reader.GetString(1)));
        }

        return values;
    }

    public void Remove(string key)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM settings WHERE key = $key;";
        command.Parameters.AddWithValue("$key", key);
        command.ExecuteNonQuery();
    }
}

/// <summary>Một sự kiện của nhật ký.</summary>
/// <param name="Detail">Chi tiết dạng JSON, không chứa định danh người nhiễm (chỉ tên tệp, loại, số đếm).</param>
public sealed record AuditEntry(long Id, string At, string Kind, string? Detail);

/// <summary>Loại sự kiện của nhật ký (thiết kế mục 10.4).</summary>
public static class AuditKinds
{
    public const string AccountCreated = "account.created";
    public const string Login = "session.login";
    public const string RecoveryLogin = "session.recoveryLogin";
    public const string Locked = "session.locked";
    public const string PasswordChanged = "account.passwordChanged";
    public const string RecoveryChanged = "account.recoveryChanged";
    public const string DatasetImported = "dataset.imported";
    public const string DatasetRemoved = "dataset.removed";
    public const string Export = "export";
    public const string IdentifiedExport = "export.identified";
    public const string NetworkBlocked = "network.blocked";
    public const string VersionArchived = "version.archived";
}

/// <summary>Bảng <c>audit_log</c>: chỉ ghi được khi phiên đang mở (CSDL mã hóa).</summary>
public sealed class AuditLog(SqliteConnection connection)
{
    public void Append(string kind, string? detailJson, DateTimeOffset now)
    {
        if (detailJson is not null)
        {
            using (JsonDocument.Parse(detailJson))
            {
            }
        }

        using var command = connection.CreateCommand();
        command.CommandText = "INSERT INTO audit_log (at, kind, detail) VALUES ($at, $kind, $detail);";
        command.Parameters.AddWithValue("$at", HeadDatabase.Stamp(now));
        command.Parameters.AddWithValue("$kind", kind);
        command.Parameters.AddWithValue("$detail", (object?)detailJson ?? DBNull.Value);
        command.ExecuteNonQuery();
    }

    /// <summary>Các sự kiện mới nhất trước.</summary>
    public IReadOnlyList<AuditEntry> Recent(int limit = 200)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT id, at, kind, detail FROM audit_log ORDER BY id DESC LIMIT $limit;";
        command.Parameters.AddWithValue("$limit", limit);
        using var reader = command.ExecuteReader();
        var list = new List<AuditEntry>();
        while (reader.Read())
        {
            list.Add(new AuditEntry(reader.GetInt64(0), reader.GetString(1), reader.GetString(2), reader.IsDBNull(3) ? null : reader.GetString(3)));
        }

        return list;
    }

    /// <summary>Các sự kiện thuộc đúng một loại <paramref name="kind"/>, mới nhất trước.</summary>
    public IReadOnlyList<AuditEntry> RecentByKind(string kind, int limit = 200)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT id, at, kind, detail FROM audit_log WHERE kind = $kind ORDER BY id DESC LIMIT $limit;";
        command.Parameters.AddWithValue("$kind", kind);
        command.Parameters.AddWithValue("$limit", limit);
        using var reader = command.ExecuteReader();
        var list = new List<AuditEntry>();
        while (reader.Read())
        {
            list.Add(new AuditEntry(reader.GetInt64(0), reader.GetString(1), reader.GetString(2), reader.IsDBNull(3) ? null : reader.GetString(3)));
        }

        return list;
    }
}

/// <summary>Thông tin một lần nạp tệp (không lưu đường dẫn, chỉ tên tệp).</summary>
/// <param name="Kind">Loại nguồn: <see cref="DatasetKinds"/>.</param>
/// <param name="Sha256">Băm SHA-256 của nội dung tệp (hex chữ thường).</param>
/// <param name="ExportDate">Ngày xuất tệp (yyyy-mm-dd) nếu biết.</param>
/// <param name="ColumnMap">Kết quả nhận diện cột dạng JSON (do Engine dựng), để hiển thị nhanh; khi mở lại vẫn nhận diện lại.</param>
public sealed record DatasetInfo(
    long Id, string Kind, string FileName, string Sha256, string? Sheet, string? ExportDate, string ImportedAt, int RowCount,
    IReadOnlyList<string> Columns, string? ColumnMap, bool Active);

/// <summary>Một tài liệu JSON lưu thay cho dòng gốc (HMED lưu kết quả đọc tệp: thông tin tệp và từng bệnh nhân).</summary>
public sealed record StoredDocument(string Sheet, string Json);

/// <summary>
/// Một tệp lưu dưới dạng tài liệu JSON. <paramref name="Summary"/> (JSON) nằm ở cột <c>column_map</c>, chỉ chứa thông tin
/// tệp (kích thước, cơ sở, tỉnh, ngày khám mới nhất), không chứa định danh người nhiễm, nên còn giữ sau khi gỡ.
/// </summary>
public sealed record DocumentSet(
    string FileName, string Sha256, string? ExportDate, int RowCount, string? Summary, IReadOnlyList<StoredDocument> Documents);

public static class DatasetKinds
{
    public const string HivInfo = "hivinfo";
    public const string Hmed = "hmed";
    public const string A6 = "a6";
    public const string Tt05 = "tt05";

    /// <summary>Tệp Thông tư 05 của một xã, từ 2.1.0. Loại riêng để số của xã không lẫn vào tuyến Tỉnh, Viện, Trung ương khi đổi tuyến.</summary>
    public const string Tt05Commune = "tt05xa";

    /// <summary>Báo cáo năm Thông tư 05 (Phụ lục 5), từ 2.1.0.</summary>
    public const string Tt05Annual = "tt05year";
}

/// <summary>
/// Bảng <c>datasets</c> và <c>source_rows</c>: dòng gốc của tệp đã nạp, giữ đúng giá trị ô (kể cả ô JS null và khóa
/// không có) để mở lại phân tích mà không cần tệp gốc.
/// </summary>
public sealed class DatasetStore(SqliteConnection connection, DatabaseReaders? readers = null)
{
    public bool SetColumnMap(long id, string json)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "UPDATE datasets SET column_map = $map WHERE id = $id AND kind = 'hivinfo' AND active = 1;";
        command.Parameters.AddWithValue("$id", id);
        command.Parameters.AddWithValue("$map", json);
        return command.ExecuteNonQuery() == 1;
    }

    /// <summary>Băm SHA-256 (hex chữ thường) của nội dung tệp.</summary>
    public static string Hash(ReadOnlySpan<byte> content) => Convert.ToHexStringLower(SHA256.HashData(content));

    /// <summary>
    /// Lưu bảng đã đọc thành một bộ dữ liệu mới và đặt làm bộ đang dùng của loại nguồn đó (bộ cũ cùng loại thôi dùng).
    /// </summary>
    /// <param name="dropPrevious">
    /// Xóa luôn dòng gốc của các bộ cũ cùng loại, chỉ giữ thông tin tệp (màn Nguồn dữ liệu, "Lần nạp trước"); làm trong cùng
    /// transaction với lần lưu.
    /// </param>
    public long Save(
        string kind, string fileName, string sha256, string? exportDate, ImportedTable table, string? columnMapJson, DateTimeOffset now,
        bool dropPrevious = false)
    {
        using var exclusive = readers?.Exclusive();
        using var bulk = EncryptedDatabase.BulkWrite(connection);
        using var transaction = connection.BeginTransaction();
        if (dropPrevious)
        {
            using var drop = connection.CreateCommand();
            drop.Transaction = transaction;
            drop.CommandText = "DELETE FROM source_rows WHERE dataset_id IN (SELECT id FROM datasets WHERE kind = $kind);";
            drop.Parameters.AddWithValue("$kind", kind);
            drop.ExecuteNonQuery();
        }

        using (var off = connection.CreateCommand())
        {
            off.Transaction = transaction;
            off.CommandText = "UPDATE datasets SET active = 0 WHERE kind = $kind;";
            off.Parameters.AddWithValue("$kind", kind);
            off.ExecuteNonQuery();
        }

        long id;
        using (var insert = connection.CreateCommand())
        {
            insert.Transaction = transaction;
            insert.CommandText = """
                INSERT INTO datasets (kind, file_name, sha256, sheet, export_date, imported_at, row_count, columns, column_map, active)
                VALUES ($kind, $file, $sha, $sheet, $export, $at, $rows, $columns, $map, 1)
                RETURNING id;
                """;
            insert.Parameters.AddWithValue("$kind", kind);
            insert.Parameters.AddWithValue("$file", FileNameOnly(fileName));
            insert.Parameters.AddWithValue("$sha", sha256);
            insert.Parameters.AddWithValue("$sheet", (object?)table.SheetName ?? DBNull.Value);
            insert.Parameters.AddWithValue("$export", (object?)exportDate ?? DBNull.Value);
            insert.Parameters.AddWithValue("$at", HeadDatabase.Stamp(now));
            insert.Parameters.AddWithValue("$rows", table.Rows.Count);
            insert.Parameters.AddWithValue("$columns", JsonSerializer.Serialize(table.Columns, StoreJson.Default.IReadOnlyListString));
            insert.Parameters.AddWithValue("$map", (object?)columnMapJson ?? DBNull.Value);
            id = (long)insert.ExecuteScalar()!;
        }

        using (var row = connection.CreateCommand())
        {
            row.Transaction = transaction;
            row.CommandText = "INSERT INTO source_rows (dataset_id, sheet, row_no, cells) VALUES ($id, $sheet, $no, $cells);";
            row.Parameters.AddWithValue("$id", id);
            row.Parameters.AddWithValue("$sheet", table.SheetName ?? "");
            var no = row.Parameters.Add("$no", SqliteType.Integer);
            var cells = row.Parameters.Add("$cells", SqliteType.Text);
            row.Prepare();

            // Mã hóa JSON từng khối dòng song song (mỗi dòng độc lập), rồi chèn tuần tự theo đúng thứ tự dòng.
            const int block = 4096;
            var encoded = new string[block];
            for (var from = 0; from < table.Rows.Count; from += block)
            {
                var count = Math.Min(block, table.Rows.Count - from);
                var start = from;
                Unwrapped(() => Parallel.For(0, count, k => encoded[k] = EncodeRow(table.Rows[start + k])));
                for (var k = 0; k < count; k++)
                {
                    no.Value = from + k;
                    cells.Value = encoded[k];
                    row.ExecuteNonQuery();
                }
            }
        }

        transaction.Commit();
        return id;
    }

    /// <summary>
    /// Lưu nhiều tệp cùng loại, mỗi tệp một bộ dữ liệu đang dùng, trong một transaction. Khác <see cref="Save"/>: các bộ đang
    /// dùng khác của loại này vẫn dùng (HMED gồm nhiều tệp, mỗi tệp theo một tài khoản), trừ khi <paramref name="replace"/>:
    /// khi đó các bộ cũ thôi dùng và dòng của chúng bị xóa, chỉ giữ thông tin tệp. Trả về id theo thứ tự <paramref name="sets"/>.
    /// </summary>
    /// <param name="only">Khi thay: chỉ gỡ các bộ này. Không có thì gỡ mọi bộ của loại nguồn.</param>
    public IReadOnlyList<long> SaveDocuments(string kind, IReadOnlyList<DocumentSet> sets, bool replace, DateTimeOffset now, IReadOnlyCollection<long>? only = null)
    {
        using var exclusive = readers?.Exclusive();
        using var bulk = EncryptedDatabase.BulkWrite(connection);
        using var transaction = connection.BeginTransaction();
        if (replace)
        {
            RetireKind(kind, transaction, only);
        }

        var ids = new List<long>(sets.Count);
        foreach (var set in sets)
        {
            long id;
            using (var insert = connection.CreateCommand())
            {
                insert.Transaction = transaction;
                insert.CommandText = """
                    INSERT INTO datasets (kind, file_name, sha256, sheet, export_date, imported_at, row_count, columns, column_map, active)
                    VALUES ($kind, $file, $sha, NULL, $export, $at, $rows, '[]', $map, 1)
                    RETURNING id;
                    """;
                insert.Parameters.AddWithValue("$kind", kind);
                insert.Parameters.AddWithValue("$file", FileNameOnly(set.FileName));
                insert.Parameters.AddWithValue("$sha", set.Sha256);
                insert.Parameters.AddWithValue("$export", (object?)set.ExportDate ?? DBNull.Value);
                insert.Parameters.AddWithValue("$at", HeadDatabase.Stamp(now));
                insert.Parameters.AddWithValue("$rows", set.RowCount);
                insert.Parameters.AddWithValue("$map", (object?)set.Summary ?? DBNull.Value);
                id = (long)insert.ExecuteScalar()!;
            }

            using (var row = connection.CreateCommand())
            {
                row.Transaction = transaction;
                row.CommandText = "INSERT INTO source_rows (dataset_id, sheet, row_no, cells) VALUES ($id, $sheet, $no, $cells);";
                row.Parameters.AddWithValue("$id", id);
                var sheet = row.Parameters.Add("$sheet", SqliteType.Text);
                var no = row.Parameters.Add("$no", SqliteType.Integer);
                var cells = row.Parameters.Add("$cells", SqliteType.Text);
                row.Prepare();
                var counters = new Dictionary<string, int>(StringComparer.Ordinal);
                foreach (var doc in set.Documents)
                {
                    var n = counters.GetValueOrDefault(doc.Sheet);
                    counters[doc.Sheet] = n + 1;
                    sheet.Value = doc.Sheet;
                    no.Value = n;
                    cells.Value = doc.Json;
                    row.ExecuteNonQuery();
                }
            }

            ids.Add(id);
        }

        transaction.Commit();
        return ids;
    }

    /// <summary>Các tài liệu JSON của một bộ dữ liệu lưu bằng <see cref="SaveDocuments"/>, theo tên nhóm rồi thứ tự lưu.</summary>
    public IReadOnlyList<StoredDocument> LoadDocuments(long id) => ReadDocuments(id, CancellationToken.None);

    /// <summary>Như <see cref="LoadDocuments"/>, dừng được giữa chừng (kết nối đọc của luồng nền bị thu hồi, D01).</summary>
    /// <param name="cancel">Ném <see cref="OperationCanceledException"/> khi bị hủy.</param>
    public IReadOnlyList<StoredDocument> ReadDocuments(long id, CancellationToken cancel)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT sheet, cells FROM source_rows WHERE dataset_id = $id ORDER BY sheet, row_no;";
        command.Parameters.AddWithValue("$id", id);
        cancel.ThrowIfCancellationRequested();
        using var reader = command.ExecuteReader();
        var list = new List<StoredDocument>();
        while (reader.Read())
        {
            if ((list.Count & CancelCheckMask) == 0)
            {
                cancel.ThrowIfCancellationRequested();
            }

            list.Add(new StoredDocument(reader.GetString(0), reader.GetString(1)));
        }

        cancel.ThrowIfCancellationRequested();
        return list;
    }

    /// <summary>Kiểm tra lệnh dừng sau mỗi 256 dòng đọc.</summary>
    private const int CancelCheckMask = 255;

    /// <summary>Gỡ mọi bộ đang dùng của một loại nguồn (như <see cref="Retire"/> cho từng bộ). Trả về các bộ đã gỡ.</summary>
    /// <param name="only">Chỉ gỡ các bộ này. Không có thì gỡ mọi bộ của loại nguồn.</param>
    public IReadOnlyList<DatasetInfo> RetireKind(string kind, IReadOnlyCollection<long>? only = null)
    {
        var active = List(kind).Where(d => d.Active && only?.Contains(d.Id) != false).ToList();
        using var transaction = connection.BeginTransaction();
        RetireKind(kind, transaction, only);
        transaction.Commit();
        return active;
    }

    private void RetireKind(string kind, SqliteTransaction transaction, IReadOnlyCollection<long>? only)
    {
        const string chosen = "($only IS NULL OR id IN (SELECT value FROM json_each($only)))";
        var ids = only is null ? (object)DBNull.Value : $"[{string.Join(',', only)}]";
        using (var drop = connection.CreateCommand())
        {
            drop.Transaction = transaction;
            drop.CommandText = $"DELETE FROM source_rows WHERE dataset_id IN (SELECT id FROM datasets WHERE kind = $kind AND {chosen});";
            drop.Parameters.AddWithValue("$kind", kind);
            drop.Parameters.AddWithValue("$only", ids);
            drop.ExecuteNonQuery();
        }

        using var off = connection.CreateCommand();
        off.Transaction = transaction;
        off.CommandText = $"UPDATE datasets SET active = 0 WHERE kind = $kind AND {chosen};";
        off.Parameters.AddWithValue("$kind", kind);
        off.Parameters.AddWithValue("$only", ids);
        off.ExecuteNonQuery();
    }

    /// <summary>
    /// Tên tệp không kèm thư mục (thiết kế 10.4: không lưu đường dẫn). Cắt theo cả "/" và "\" trên mọi hệ điều hành:
    /// <see cref="Path.GetFileName(string)"/> trên macOS, Ubuntu không coi "\" là dấu phân cách.
    /// </summary>
    public static string FileNameOnly(string path)
    {
        var cut = path.LastIndexOfAny(['/', '\\']);
        return cut < 0 ? path : path[(cut + 1)..];
    }

    /// <summary>Các bộ dữ liệu, mới nhất trước.</summary>
    public IReadOnlyList<DatasetInfo> List(string? kind = null)
    {
        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT id, kind, file_name, sha256, sheet, export_date, imported_at, row_count, columns, column_map, active
            FROM datasets WHERE $kind IS NULL OR kind = $kind ORDER BY id DESC;
            """;
        command.Parameters.AddWithValue("$kind", (object?)kind ?? DBNull.Value);
        using var reader = command.ExecuteReader();
        var list = new List<DatasetInfo>();
        while (reader.Read())
        {
            list.Add(new DatasetInfo(
                reader.GetInt64(0),
                reader.GetString(1),
                reader.GetString(2),
                reader.GetString(3),
                reader.IsDBNull(4) ? null : reader.GetString(4),
                reader.IsDBNull(5) ? null : reader.GetString(5),
                reader.GetString(6),
                reader.GetInt32(7),
                JsonSerializer.Deserialize(reader.GetString(8), StoreJson.Default.IReadOnlyListString) ?? [],
                reader.IsDBNull(9) ? null : reader.GetString(9),
                reader.GetInt64(10) != 0));
        }

        return list;
    }

    /// <summary>Bộ đang dùng của một loại nguồn; chưa có thì null.</summary>
    public DatasetInfo? Active(string kind) => List(kind).FirstOrDefault(d => d.Active);

    /// <summary>Đọc lại bảng của một bộ dữ liệu, đúng thứ tự dòng khi nạp.</summary>
    public ImportedTable Load(DatasetInfo info) => ReadTable(info, CancellationToken.None);

    /// <summary>
    /// Như <see cref="Load"/>, dừng được giữa chừng (kết nối đọc của luồng nền bị thu hồi, D01). Đọc theo khối
    /// <see cref="DecodeBlock"/> dòng: lấy thẳng byte UTF-8 của ô rồi giải mã song song cả khối trước khi đọc khối sau, để bản
    /// JSON của mỗi dòng bị bỏ ngay (không giữ cả bộ JSON lẫn bảng đã giải mã cùng lúc; ít dữ liệu sống qua GC hơn, nên các
    /// lần GC dừng mọi luồng, kể cả luồng giao diện, ngắn hơn).
    /// </summary>
    /// <param name="cancel">Ném <see cref="OperationCanceledException"/> khi bị hủy (kiểm tra sau mỗi 256 dòng, và cả trong lúc giải mã một khối).</param>
    public ImportedTable ReadTable(DatasetInfo info, CancellationToken cancel)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT cells FROM source_rows WHERE dataset_id = $id ORDER BY sheet, row_no;";
        command.Parameters.AddWithValue("$id", info.Id);
        cancel.ThrowIfCancellationRequested();
        using var reader = command.ExecuteReader();
        var rows = new List<ImportedRow>(info.RowCount);
        var block = new byte[DecodeBlock][];
        var decoded = new ImportedRow[DecodeBlock];
        var columns = info.Columns.Count;
        var pools = new CellPool[columns];
        for (var c = 0; c < columns; c++)
        {
            pools[c] = new CellPool();
        }

        // Bước giải mã một khối cũng dừng được (D01): kết nối bị thu hồi giữa khối thì không giải mã nốt 4.096 dòng.
        var parallel = new ParallelOptions { CancellationToken = cancel };
        var count = 0;
        void Flush()
        {
            var n = count;
            Unwrapped(() => Parallel.For(0, n, parallel, k => decoded[k] = DecodeRow(block[k], columns)));

            // Giá trị lặp lại trong cùng cột (tỉnh, trạng thái, dân tộc…) dùng chung một chuỗi: ít đối tượng sống hơn, GC ngắn hơn.
            // Mỗi cột một bộ, chạy song song theo cột nên không cần khóa.
            Unwrapped(() => Parallel.For(0, columns, parallel, c =>
            {
                var pool = pools[c];
                for (var k = 0; k < n; k++)
                {
                    var values = decoded[k].Values;
                    if (c < values.Length && values[c] is { } v)
                    {
                        values[c] = pool.Get(v);
                    }
                }
            }));

            for (var k = 0; k < n; k++)
            {
                rows.Add(decoded[k]);
                block[k] = null!;
                decoded[k] = null!;
            }

            count = 0;
        }

        while (reader.Read())
        {
            if ((count & CancelCheckMask) == 0)
            {
                cancel.ThrowIfCancellationRequested();
            }

            // Ô kiểu TEXT: sqlite3_column_blob trả đúng byte UTF-8 đã lưu, không qua chuỗi UTF-16.
            block[count++] = reader.GetFieldValue<byte[]>(0);
            if (count == DecodeBlock)
            {
                Flush();
            }
        }

        Flush();
        cancel.ThrowIfCancellationRequested();
        return new ImportedTable(info.Sheet, info.Columns, rows);
    }

    /// <summary>Số dòng mỗi khối giải mã của <see cref="ReadTable"/>.</summary>
    private const int DecodeBlock = 4096;

    /// <summary>
    /// Bộ chuỗi dùng chung của một cột khi đọc (<see cref="ReadTable"/>). Chỉ giữ tối đa <see cref="Limit"/> giá trị khác nhau, mỗi
    /// giá trị tối đa <see cref="MaxLength"/> ký tự: cột nhiều giá trị riêng (họ tên, số giấy tờ) đầy bộ rất nhanh rồi thôi thêm,
    /// cột ít giá trị (tỉnh, giới, trạng thái) dùng chung hoàn toàn. Chuỗi bất biến nên dùng chung không đổi kết quả.
    /// </summary>
    private sealed class CellPool
    {
        private const int Limit = 2048;
        private const int MaxLength = 64;
        private readonly Dictionary<string, string> values = new(StringComparer.Ordinal);

        public string Get(string value)
        {
            if (value.Length > MaxLength)
            {
                return value;
            }

            if (values.TryGetValue(value, out var shared))
            {
                return shared;
            }

            if (values.Count < Limit)
            {
                values[value] = value;
            }

            return value;
        }
    }

    /// <summary>
    /// Gỡ một bộ dữ liệu: xóa các dòng gốc, thôi dùng, giữ thông tin tệp (tên, ngày xuất, số dòng) để hiện trong lịch sử nạp.
    /// Trả về false khi không có bộ đó.
    /// </summary>
    public bool Retire(long id)
    {
        using var transaction = connection.BeginTransaction();
        using (var drop = connection.CreateCommand())
        {
            drop.Transaction = transaction;
            drop.CommandText = "DELETE FROM source_rows WHERE dataset_id = $id;";
            drop.Parameters.AddWithValue("$id", id);
            drop.ExecuteNonQuery();
        }

        int changed;
        using (var off = connection.CreateCommand())
        {
            off.Transaction = transaction;
            off.CommandText = "UPDATE datasets SET active = 0 WHERE id = $id;";
            off.Parameters.AddWithValue("$id", id);
            changed = off.ExecuteNonQuery();
        }

        transaction.Commit();
        return changed > 0;
    }

    /// <summary>Xóa một bộ dữ liệu và các dòng gốc của nó.</summary>
    public void Delete(long id)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM datasets WHERE id = $id;";
        command.Parameters.AddWithValue("$id", id);
        command.ExecuteNonQuery();
    }

    /// <summary>
    /// Dòng dạng JSON: <c>{"v":[…]}</c>, thêm <c>"m":[chỉ số…]</c> cho các cột không có khóa trong đối tượng JS.
    /// </summary>
    // Lỗi trong Parallel.For bị bọc trong AggregateException; ném lại lỗi gốc để nơi gọi nhận đúng loại lỗi như khi chạy tuần tự.
    private static void Unwrapped(Action work)
    {
        try
        {
            work();
        }
        catch (AggregateException ex)
        {
            System.Runtime.ExceptionServices.ExceptionDispatchInfo.Capture(ex.InnerExceptions[0]).Throw();
        }
    }

    internal static string EncodeRow(ImportedRow row)
    {
        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            w.WriteStartArray("v");
            foreach (var value in row.Values)
            {
                if (value is null)
                {
                    w.WriteNullValue();
                }
                else
                {
                    w.WriteStringValue(value);
                }
            }

            w.WriteEndArray();
            if (row.Missing is { } missing)
            {
                w.WriteStartArray("m");
                for (var i = 0; i < missing.Length; i++)
                {
                    if (missing[i])
                    {
                        w.WriteNumberValue(i);
                    }
                }

                w.WriteEndArray();
            }

            w.WriteEndObject();
        }

        return Encoding.UTF8.GetString(buffer.ToArray());
    }

    internal static ImportedRow DecodeRow(string json, int columnCount) => DecodeRow(Encoding.UTF8.GetBytes(json), columnCount);

    internal static ImportedRow DecodeRow(ReadOnlyMemory<byte> json, int columnCount)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var values = root.GetProperty("v").EnumerateArray().Select(e => e.ValueKind == JsonValueKind.Null ? null : e.GetString()).ToArray();
        bool[]? missing = null;
        if (root.TryGetProperty("m", out var m))
        {
            missing = new bool[Math.Max(columnCount, values.Length)];
            foreach (var i in m.EnumerateArray())
            {
                missing[i.GetInt32()] = true;
            }
        }

        return new ImportedRow(values, missing);
    }
}

/// <summary>
/// Bảng <c>dedup_decisions</c>: quyết định gỡ trùng theo nhóm. Khóa nhóm là HMAC-SHA256 của khóa gộp bằng khóa con sinh từ
/// DEK, nên bảng (và tệp xuất cấu hình) không chứa họ tên hay số giấy tờ.
/// </summary>
public sealed class DedupDecisionStore(SqliteConnection connection)
{
    /// <summary>Khóa nhóm: HMAC-SHA256 (hex chữ thường) của khóa gộp dạng UTF-8.</summary>
    public static string GroupKey(ReadOnlySpan<byte> hmacKey, string mergeKey) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(hmacKey, Encoding.UTF8.GetBytes(mergeKey)));

    public void Set(string groupKey, string choiceJson, DateTimeOffset now) => Set(groupKey, choiceJson, now, null);

    private void Set(string groupKey, string choiceJson, DateTimeOffset now, SqliteTransaction? transaction)
    {
        using (JsonDocument.Parse(choiceJson))
        {
        }

        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        command.CommandText = """
            INSERT INTO dedup_decisions (group_key, choice, decided_at) VALUES ($key, $choice, $at)
            ON CONFLICT (group_key) DO UPDATE SET choice = excluded.choice, decided_at = excluded.decided_at;
            """;
        command.Parameters.AddWithValue("$key", groupKey);
        command.Parameters.AddWithValue("$choice", choiceJson);
        command.Parameters.AddWithValue("$at", HeadDatabase.Stamp(now));
        command.ExecuteNonQuery();
    }

    public string? Get(string groupKey)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT choice FROM dedup_decisions WHERE group_key = $key;";
        command.Parameters.AddWithValue("$key", groupKey);
        return command.ExecuteScalar() as string;
    }

    public void Remove(string groupKey)
    {
        using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM dedup_decisions WHERE group_key = $key;";
        command.Parameters.AddWithValue("$key", groupKey);
        command.ExecuteNonQuery();
    }

    /// <summary>Ghi nhiều quyết định trong một transaction.</summary>
    public void SetMany(IEnumerable<KeyValuePair<string, string>> decisions, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(decisions);
        using var tx = connection.BeginTransaction();
        foreach (var (key, choice) in decisions)
        {
            Set(key, choice, now, tx);
        }

        tx.Commit();
    }

    /// <summary>Xóa mọi quyết định ("Hoàn tác tất cả").</summary>
    public int Clear()
    {
        using var command = connection.CreateCommand();
        command.CommandText = "DELETE FROM dedup_decisions;";
        return command.ExecuteNonQuery();
    }

    /// <summary>Mọi quyết định: khóa nhóm → lựa chọn JSON.</summary>
    public IReadOnlyDictionary<string, string> All()
    {
        using var command = connection.CreateCommand();
        command.CommandText = "SELECT group_key, choice FROM dedup_decisions;";
        using var reader = command.ExecuteReader();
        var all = new Dictionary<string, string>(StringComparer.Ordinal);
        while (reader.Read())
        {
            all[reader.GetString(0)] = reader.GetString(1);
        }

        return all;
    }
}

[System.Text.Json.Serialization.JsonSerializable(typeof(IReadOnlyList<string>))]
internal sealed partial class StoreJson : System.Text.Json.Serialization.JsonSerializerContext;
