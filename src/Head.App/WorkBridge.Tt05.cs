using System.Globalization;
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
                    if (parsed.Commune is { } commune)
                    {
                        throw new FileRejectedException($"Đây là tệp của {commune}. Tuyến này cần tệp xuất từ tài khoản tỉnh trở lên. Muốn xem số của xã thì chuyển sang tuyến xã ở Tuyến và địa bàn.");
                    }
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

    /// <summary>Đọc các tệp báo cáo năm Thông tư 05 đã chọn (G05a); không ghi gì.</summary>
    public HmedImportPlan PrepareTt05AnnualImport(IReadOnlyList<string> paths, bool replace, IReadOnlyList<HmedKnownFile> known) =>
        PrepareFiles(
            paths,
            replace,
            known,
            "Tệp lớn hơn 300 MB, không phải báo cáo năm Thông tư 05.",
            "Không đọc được tệp. Cần tệp .xlsx báo cáo năm Thông tư 05.",
            (workbook, name, _) =>
            {
                try
                {
                    var report = Tt05AnnualParser.Parse(workbook);
                    return (size, hash, exportDate) => Tt05AnnualDocuments(report, name, size, hash, exportDate);
                }
                catch (Tt05ParseException ex)
                {
                    throw new FileRejectedException(ex.Message);
                }
            }) with { Kind = DatasetKinds.Tt05Annual };

    /// <summary>Mỗi biểu của báo cáo năm một tài liệu JSON, như tệp quý.</summary>
    internal static DocumentSet Tt05AnnualDocuments(Tt05AnnualReport report, string name, long size, string sha256, string? exportDate)
    {
        var docs = report.Sheets.Select(s => new StoredDocument(
            s.Number.ToString(CultureInfo.InvariantCulture), JsonSerializer.Serialize(s, Tt05Json.Default.Tt05AnnualSheet))).ToList();
        var summary = new JsonObject
        {
            ["size"] = size,
            ["years"] = new JsonArray(report.Years().Select(y => (JsonNode?)y).ToArray()),
            ["readableSheets"] = report.Sheets.Count(s => s.Status == Tt05SheetStatus.Ok),
        };
        return new DocumentSet(name, sha256, exportDate, report.Sheets.Sum(s => s.Blocks.Sum(b => b.Rows.Count)), summary.ToJsonString(), docs);
    }

    internal static Tt05AnnualReport Tt05AnnualOf(IReadOnlyList<StoredDocument> docs) =>
        new([.. docs.Select(d => JsonSerializer.Deserialize(d.Json, Tt05Json.Default.Tt05AnnualSheet)!).OrderBy(s => s.Number)]);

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
