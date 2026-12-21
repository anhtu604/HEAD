using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tt05;

namespace Head.App;

/// <summary>
/// Nạp tệp TT05 "Xuất theo biểu" (kế hoạch 2.1.0, G03): chọn một hay nhiều tệp, thay hoặc thêm như HMED. Bỏ qua tệp trùng tên và
/// kích thước hoặc trùng nội dung; từ chối tệp không phải "Xuất theo biểu" (kể cả "Xuất tổng hợp", QĐ-T01). Mỗi tệp lưu thành một
/// bộ dữ liệu đang dùng: mỗi biểu một tài liệu JSON (<see cref="Tt05Sheet"/>), kèm thông tin tệp không định danh. Cùng đơn vị,
/// cùng kỳ ở nhiều tệp thì số của tệp nạp sau được dùng (<see cref="Tt05Combined"/>).
/// </summary>
internal sealed partial class WorkBridge
{
    /// <summary>Tuyến dùng TT05: Tỉnh, Viện, Trung ương.</summary>
    public string EnsureTt05Tier()
    {
        var id = CurrentTier()?.Id;
        if (id is not ("TINH" or "VIEN" or "TW"))
        {
            throw new BridgeException("data.forbidden", "Số liệu Thông tư 05 dùng ở tuyến Tỉnh, Viện và Trung ương.");
        }

        return id;
    }

    /// <summary>Đọc các tệp TT05 đã chọn; không ghi gì.</summary>
    public HmedImportPlan PrepareTt05Import(IReadOnlyList<string> paths, bool replace, IReadOnlyList<HmedKnownFile> known, bool national) =>
        PrepareFiles(
            paths,
            replace,
            known,
            "Tệp lớn hơn 300 MB, không phải tệp TT05.",
            "Không đọc được tệp. Cần tệp .xlsx \"Xuất theo biểu\" của báo cáo Thông tư 05.",
            (workbook, name, _) =>
            {
                try
                {
                    var parsed = Tt05Parser.Parse(workbook, name);
                    return (size, hash, exportDate) => Tt05Documents(parsed, name, size, hash, exportDate, national);
                }
                catch (Tt05ParseException ex)
                {
                    throw new FileRejectedException(ex.Message);
                }
            }) with { Kind = DatasetKinds.Tt05 };

    /// <summary>Kết quả đọc một tệp thành tài liệu JSON (một biểu một tài liệu) và thông tin tệp.</summary>
    internal static DocumentSet Tt05Documents(Tt05Workbook parsed, string name, long size, string sha256, string? exportDate, bool national)
    {
        var docs = parsed.Sheets.Select(s => new StoredDocument(s.Name, JsonSerializer.Serialize(s, Tt05Json.Default.Tt05Sheet))).ToList();
        var findings = Tt05Checker.Check(parsed, Tt05RuleSet.Default, national);
        var periods = parsed.Labels().Select(Tt05Period.Parse).Where(p => p is not null).Select(p => p!.Value).Order().ToList();
        var units = parsed.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok).SelectMany(s => s.Blocks)
            .SelectMany(Tt05Units.Group).Select(g => g.Province.Name).Distinct(StringComparer.Ordinal).ToList();
        var summary = new JsonObject
        {
            ["size"] = size,
            ["periods"] = Strings(periods.Select(p => p.Label)),
            ["units"] = units.Count,
            ["firstUnit"] = units.FirstOrDefault() ?? "",
            ["facilities"] = Tt05Units.HasFacilities(parsed),
            ["readableSheets"] = parsed.ReadableSheets,
            ["findings"] = new JsonObject
            {
                ["L"] = findings.Count(f => f.Level == Tt05Level.L),
                ["R"] = findings.Count(f => f.Level == Tt05Level.R),
                ["T"] = findings.Count(f => f.Level == Tt05Level.T),
            },
        };
        var rows = parsed.Sheets.Sum(s => s.Blocks.Sum(b => b.Rows.Count));
        return new DocumentSet(name, sha256, exportDate, rows, summary.ToJsonString(), docs);
    }

    /// <summary>Tệp TT05 đã lưu (mỗi biểu một tài liệu), dựng lại theo thứ tự biểu của mẫu.</summary>
    internal static Tt05Workbook Tt05WorkbookOf(IReadOnlyList<StoredDocument> docs)
    {
        var byName = docs.ToDictionary(d => d.Sheet, d => d.Json, StringComparer.Ordinal);
        var sheets = Tt05Catalog.Default.Sheets.Select(spec => byName.TryGetValue(spec.Name, out var json)
            ? JsonSerializer.Deserialize(json, Tt05Json.Default.Tt05Sheet)!
            : new Tt05Sheet(spec.Name, Tt05SheetStatus.Missing, [], [], []));
        return new Tt05Workbook([.. sheets]);
    }
}
