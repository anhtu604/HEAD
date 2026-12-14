using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Linkage;

namespace Head.App;

/// <summary>
/// Nạp Sổ A6 (sổ tử vong của trạm y tế xã) cho tab Tử vong A6, chỉ ở tuyến xã: một hay nhiều tệp từ nhiều trạm và tháng,
/// thay hoặc thêm như HMED. HEAD 1.0 chỉ đọc tệp khi bấm ghép nối và báo lỗi cả lần ghép khi một tệp không có tiêu đề; HEAD
/// 2.0 đọc khi nạp (<c>parseA6</c>), từ chối tệp đó kèm lý do và lưu các dòng đã đọc (JSON) thay cho dòng gốc. Khi ghép, các
/// tệp đang dùng được gộp (<c>mergeA6</c>) theo thứ tự nạp.
/// </summary>
internal sealed partial class WorkBridge
{
    /// <summary>Nhóm tài liệu của một dòng Sổ A6.</summary>
    internal const string A6RowSheet = "a6";

    /// <summary>Chỉ tuyến xã dùng Sổ A6 (<c>tiers.json</c>: tab <c>a6</c> chỉ có ở tuyến XA).</summary>
    public void EnsureA6Tier()
    {
        if (CurrentTier()?.Id != "XA")
        {
            throw new BridgeException("data.forbidden", "Sổ A6 chỉ dùng ở tuyến xã.");
        }
    }

    /// <summary>Đọc các tệp Sổ A6 đã chọn; không ghi gì.</summary>
    public HmedImportPlan PrepareA6Import(IReadOnlyList<string> paths, bool replace, IReadOnlyList<HmedKnownFile> known) =>
        PrepareFiles(
            paths,
            replace,
            known,
            "Tệp lớn hơn 300 MB, không phải Sổ A6.",
            "Không đọc được tệp. Cần tệp .xlsx của Sổ A6.",
            (workbook, name, year) =>
            {
                try
                {
                    var rows = A6Register.Parse(workbook, year);
                    return (size, hash, exportDate) => A6Documents(rows, name, size, hash, exportDate);
                }
                catch (A6ParseException ex)
                {
                    throw new FileRejectedException(ex.Message);
                }
            }) with { Kind = DatasetKinds.A6 };

    /// <summary>Các dòng đã đọc của một tệp thành tài liệu JSON để lưu, kèm thông tin tệp không định danh.</summary>
    internal static DocumentSet A6Documents(IReadOnlyList<A6Row> rows, string name, long size, string sha256, string? exportDate)
    {
        var docs = new StoredDocument[rows.Count];
        Parallel.For(0, rows.Count, i => docs[i] = new StoredDocument(A6RowSheet, JsonSerializer.Serialize(rows[i], LinkJson.Default.A6Row)));
        var dates = rows.Select(r => r.DeathDate).Where(d => d.Length > 0).Order(StringComparer.Ordinal).ToList();
        var communes = rows.Select(r => r.CurCommune).Where(c => c.Length > 0).GroupBy(c => c, StringComparer.Ordinal)
            .OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Take(3).Select(g => (JsonNode?)g.Key).ToArray();
        var summary = new JsonObject
        {
            ["size"] = size,
            ["rows"] = rows.Count,
            ["minDeathDate"] = dates.FirstOrDefault() ?? "",
            ["maxDeathDate"] = dates.LastOrDefault() ?? "",
            ["communes"] = new JsonArray(communes),
        };
        return new DocumentSet(name, sha256, exportDate, rows.Count, summary.ToJsonString(), docs);
    }

    /// <summary>Các dòng đã lưu của một tệp Sổ A6, theo thứ tự đọc.</summary>
    internal static List<A6Row> A6RowsOf(IReadOnlyList<StoredDocument> docs)
    {
        var stored = docs.Where(d => d.Sheet == A6RowSheet).ToList();
        var rows = new A6Row[stored.Count];
        Parallel.For(0, stored.Count, i => rows[i] = JsonSerializer.Deserialize(stored[i].Json, LinkJson.Default.A6Row)!);
        return [.. rows];
    }
}
