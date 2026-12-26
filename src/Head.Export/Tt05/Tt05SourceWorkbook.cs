using Head.Engine.Tt05;
using Head.Export.Xlsx;

namespace Head.Export.Tt05;

public static class Tt05SourceWorkbook
{
    public static XlsxSheet Summary(Tt05SourceReport report, IReadOnlySet<string> hidden)
    {
        var notice = Tt05CheckWorkbook.Visibility(Tt05Sources.Rules.Select(r => r.Code), hidden, report.Rows.Select(r => r.Rule.Code));
        var unknown = report.Rows.Where(r => r.Rule.Scope == "diagnosis").DistinctBy(r => r.Period).Sum(r => r.Unknown);
        var colors = new Dictionary<(int, int), int>();
        var rows = new List<IReadOnlyList<XlsxCell?>>
        {
            new XlsxCell?[] { "Đối chiếu nguồn", "Ngày sửa tệp HIV INFO", report.ExportDate ?? "—", "Chẩn đoán mới nhất", report.LastDiagnosis ?? "—", notice, null, null, null, null, report.HasHiv && unknown > 0 ? $"{unknown} ca không rõ tỉnh chẩn đoán trong cả tệp HIV INFO (các quý đối chiếu)" : "" },
            new XlsxCell?[] { "Mã", "Kỳ", "Tỉnh", "Cơ sở", "Nguồn", "TT05", "Đếm lại", "TT05 − nguồn", "Tỷ lệ lệch", "Trạng thái", "Lý do", "Đã ghép", "Đủ kỳ", "Tổng cơ sở", "Chưa rõ", "Ghi chú", "Nhóm", "Tên quy tắc", "Trường hợp vẫn đúng", "Cần làm", "Kết luận", "Giải thích của đơn vị" },
        };
        foreach (var r in report.Rows.Where(r => !hidden.Contains(r.Rule.Code)).OrderBy(r => r.Rule.Explanation.Order))
        {
            var e = r.Rule.Explanation;
            colors[(rows.Count, 16)] = e.Order;
            rows.Add([r.Rule.Code, r.Period.Label, r.Unit.Province, r.Unit.Facility ?? "", r.Rule.Source, r.Reported, r.Count,
                r.Difference, r.Rate is { } d ? XlsxCell.Num(d, "0.00%") : (XlsxCell?)null,
                r.Status == "Cần rà soát" ? "Nên xem lại" : r.Status, r.Reason, r.Matched,
                r.Covered, r.Total, r.Rule.Scope == "diagnosis" ? (XlsxCell?)null : r.Unknown, r.Rule.Note,
                e.Label, e.Name, e.MayBeValid == "Không có." ? "" : e.MayBeValid, e.Action, null, null]);
        }
        var last = rows.Count;
        rows.Add([]);
        rows.Add(["Chưa rõ", "HMED chưa xác định ARV tại ngày chốt. C-03 và X-05 thiếu tỉnh chẩn đoán trong kỳ."]);
        rows.Add(["Mã", "Chỉ tiêu", "Nguồn", "Mức", "Ngưỡng", "Mẫu số tối thiểu", "Đã chạy", "Bỏ qua", "Lý do và số lần"]);
        foreach (var rule in Tt05Sources.Rules)
        {
            var c = report.Coverage[rule.Code];
            rows.Add([rule.Code, rule.Title, rule.Source, rule.Level, rule.Limit is { } t ? XlsxCell.Num(t, "0.##%") : (XlsxCell?)null,
                rule.Limit is null ? (XlsxCell?)null : XlsxCell.Num(rule.Min), c.Ran, c.Skipped, string.Join(", ", c.Reasons.Select(k => $"{k.Key} ({k.Value})"))]);
        }
        return new("Đối chiếu nguồn", rows, [18, 40, 25, 32, 18, 18, 14, 18, 20, 24, 46, 14, 14, 15, 15, 85, 18, 68, 75, 72, 24, 54])
        {
            Merges = [(0, 5, 0, 9), (0, 10, 0, 15)],
            Highlights = colors.Keys.ToHashSet(), HighlightLevels = colors, Freeze = (1, 2),
            ListValidation = last == 2 ? null : ($"U3:U{last}", Tt05CheckWorkbook.Conclusions),
        };
    }

    public static byte[] Cases(IReadOnlyList<string> codes)
    {
        var rows = new List<IReadOnlyList<XlsxCell?>> { new XlsxCell?[] { "Mã ca" } };
        rows.AddRange(codes.Select(c => new XlsxCell?[] { XlsxCell.Str(c) }));
        return XlsxWriter.Write([new XlsxSheet("Ca đã đếm", rows, [35])]);
    }
}
