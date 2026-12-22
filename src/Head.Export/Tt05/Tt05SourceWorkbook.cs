using Head.Engine.Tt05;
using Head.Export.Xlsx;

namespace Head.Export.Tt05;

public static class Tt05SourceWorkbook
{
    public static XlsxSheet Summary(Tt05SourceReport report)
    {
        var rows = new List<IReadOnlyList<XlsxCell?>>
        {
            new XlsxCell?[] { "Đối chiếu nguồn", "Ngày sửa tệp HIV INFO", report.ExportDate ?? "—", "Chẩn đoán mới nhất", report.LastDiagnosis ?? "—" },
            new XlsxCell?[] { "Mã", "Kỳ", "Tỉnh", "Cơ sở", "Nguồn", "TT05", "Đếm lại", "TT05 − nguồn", "Tỷ lệ lệch", "Trạng thái", "Lý do", "Đã ghép", "Đủ kỳ", "Tổng cơ sở", "Chưa rõ", "Ghi chú" },
        };
        foreach (var r in report.Rows)
            rows.Add([r.Rule.Code, r.Period.Label, r.Unit.Province, r.Unit.Facility ?? "", r.Rule.Source, r.Reported, r.Count,
                r.Difference, r.Rate is { } d ? XlsxCell.Num(d, "0.00%") : (XlsxCell?)null, r.Status, r.Reason, r.Matched,
                r.Covered, r.Total, r.Unknown, r.Rule.Note]);
        rows.Add([]);
        rows.Add(["Chưa rõ", "HMED chưa xác định ARV tại ngày chốt. C-03 và X-05 thiếu tỉnh chẩn đoán trong kỳ."]);
        rows.Add(["Mã", "Chỉ tiêu", "Nguồn", "Mức", "Ngưỡng", "Mẫu số tối thiểu", "Đã chạy", "Bỏ qua", "Lý do và số lần"]);
        foreach (var rule in Tt05Sources.Rules)
        {
            var c = report.Coverage[rule.Code];
            rows.Add([rule.Code, rule.Title, rule.Source, rule.Level, rule.Limit is { } t ? XlsxCell.Num(t, "0.##%") : (XlsxCell?)null,
                rule.Limit is null ? (XlsxCell?)null : XlsxCell.Num(rule.Min), c.Ran, c.Skipped, string.Join(", ", c.Reasons.Select(k => $"{k.Key} ({k.Value})"))]);
        }
        return new("Đối chiếu nguồn", rows, [18, 40, 25, 32, 18, 18, 14, 18, 20, 24, 46, 14, 14, 15, 15, 85]) { Freeze = (1, 2) };
    }

    public static byte[] Cases(IReadOnlyList<string> codes)
    {
        var rows = new List<IReadOnlyList<XlsxCell?>> { new XlsxCell?[] { "Mã ca" } };
        rows.AddRange(codes.Select(c => new XlsxCell?[] { XlsxCell.Str(c) }));
        return XlsxWriter.Write([new XlsxSheet("Ca đã đếm", rows, [35])]);
    }
}
