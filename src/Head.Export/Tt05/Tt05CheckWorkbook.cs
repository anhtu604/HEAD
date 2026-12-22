using Head.Engine.Tt05;
using Head.Export.Xlsx;

namespace Head.Export.Tt05;

/// <summary>
/// Tệp Excel kết quả kiểm tra một tệp TT05: trang "Kết quả kiểm tra" liệt kê các phát hiện, rồi 9 biểu dựng lại theo mẫu với
/// số liệu của tệp, các ô có phát hiện tô theo mức. Mỗi dòng giữ đúng số dòng của tệp gốc, nên địa chỉ ô trong danh sách trỏ đúng
/// ô trong biểu (tệp gốc đổi chỗ cột thì biểu dựng lại theo thứ tự cột của mẫu, danh sách vẫn ghi địa chỉ của tệp gốc).
/// </summary>
public static class Tt05CheckWorkbook
{
    public const string SummarySheet = "Kết quả kiểm tra";

    public static byte[] Build(Tt05Workbook workbook, IReadOnlyList<Tt05Finding> findings, string fileName) =>
        Build(workbook, findings, fileName, Tt05Catalog.Default, Tt05RuleSet.Default);

    public static byte[] Build(
        Tt05Workbook workbook, IReadOnlyList<Tt05Finding> findings, string fileName, Tt05Catalog catalog, Tt05RuleSet rules, Tt05Report? report = null, Tt05SourceReport? sources = null)
    {
        var sheets = new List<XlsxSheet> { Summary(findings, fileName, rules, report) };
        foreach (var spec in catalog.Sheets)
        {
            var sheet = workbook.Sheet(spec.Name);
            sheets.Add(sheet is { Status: Tt05SheetStatus.Ok }
                ? Form(spec, sheet, findings.Where(f => f.Sheet == spec.Name).ToList())
                : Unreadable(spec, sheet));
        }

        if (sources is not null) sheets.Add(Tt05SourceWorkbook.Summary(sources));
        return XlsxWriter.Write(sheets);
    }

    private static XlsxSheet Summary(IReadOnlyList<Tt05Finding> findings, string fileName, Tt05RuleSet rules, Tt05Report? report)
    {
        var rows = new List<IReadOnlyList<XlsxCell?>>
        {
            new XlsxCell?[] { "Kết quả kiểm tra số liệu TT05: " + fileName },
            new XlsxCell?[] { $"Bộ quy tắc {rules.Version}. L = lỗi logic, R = cần rà soát, T = thông tin. Ô theo tệp gốc. Bảng quy tắc ở dưới danh sách." },
            new XlsxCell?[] { "Mã", "Mức", "Biểu", "Kỳ", "Đơn vị", "Ô", "Quy tắc", "Giá trị và chênh lệch", "Tệp đối chiếu", "Điều kiện" },
        };
        var order = findings
            .OrderBy(f => f.Level)
            .ThenBy(f => f.Code, StringComparer.Ordinal)
            .ThenBy(f => f.Sheet, StringComparer.Ordinal)
            .ThenBy(f => Tt05Period.Parse(f.Period) is { } p ? (p.Year * 10) + p.Quarter : 0)
            .ThenBy(f => f.Unit ?? "", StringComparer.Ordinal);
        foreach (var f in order)
        {
            rows.Add(new XlsxCell?[]
            {
                f.Code,
                f.Level.ToString(),
                f.Sheet == "*" ? "Mọi biểu" : f.Sheet,
                f.Period ?? "",
                f.Unit ?? "",
                string.Join(", ", f.Cells.Take(20)) + (f.Cells.Count > 20 ? $" (và {f.Cells.Count - 20} ô khác)" : ""),
                rules.Rule(f.Code)?.Title ?? "",
                string.Join(" | ", f.Details.Take(20)), string.Join(", ", f.Sources), rules.Rule(f.Code)?.Condition ?? "",
            });
            foreach (var part in f.Details.Skip(20).Chunk(20))
                rows.Add([f.Code, f.Level.ToString(), f.Sheet, f.Period ?? "", f.Unit ?? "", "Tiếp", "", string.Join(" | ", part)]);
        }

        if (findings.Count == 0)
        {
            rows.Add(new XlsxCell?[] { report?.Notices.FirstOrDefault() ?? "Không có phát hiện nào." });
        }

        // Giới hạn vùng lọc để khi lọc phát hiện vẫn xem được ngưỡng và ghi góp ý.
        var lastFinding = rows.Count;
        rows.Add([]);
        rows.Add(["Bộ quy tắc " + rules.Version + " – Ngưỡng đã dùng và góp ý"]);
        rows.Add(["Mã", "Mức", "Áp dụng", "Ngưỡng", "Mẫu số tối thiểu", "So với mặc định", "Nội dung kiểm tra", "Góp ý", "Đã chạy", "Bỏ qua", "Lý do và số lần", "Cần đối chiếu"]);
        foreach (var rule in rules.Rules)
        {
            var stat = report?.Coverage.GetValueOrDefault(rule.Code);
            rows.Add([
                rule.Code, rule.Level.ToString(), rule.Enabled ? "Bật" : "Tắt",
                rule.Threshold is double t ? (XlsxCell?)XlsxCell.Num(t, "0.##%") : null,
                rule.Threshold.HasValue ? (XlsxCell?)XlsxCell.Num(rule.MinDenominator) : null,
                rule.ThresholdChanged ? "đã chỉnh, khác mặc định" : rule.Threshold.HasValue ? "Mặc định" : "",
                rule.Condition, "",
                stat is null ? null : (XlsxCell?)XlsxCell.Num(stat.Ran),
                stat is null ? null : (XlsxCell?)XlsxCell.Num(stat.Skipped),
                stat is null ? "" : string.Join(" · ", stat.Reasons.Select(k => $"{k.Key} ({k.Value})")), rule.Advice,
            ]);
        }

        if (report is not null)
        {
            var notes = string.Join(" · ", report.Notices);
            var cross = report.ComparedRows is int count ? $"C-01 đã so {count} dòng. " : "";
            rows[1] = [ $"Bộ quy tắc {rules.Version}. L đỏ, R vàng, T xanh. {cross}Đã chạy {report.Coverage.Values.Sum(c => c.Ran)}, bỏ qua {report.Coverage.Values.Sum(c => c.Skipped)}. Xem lý do và góp ý dưới danh sách. {notes}" ];
        }
        return new XlsxSheet(SummarySheet, rows, [12, 8, 14, 22, 32, 30, 90, 85, 38, 65, 95, 85])
        {
            AutoFilter = $"A3:J{lastFinding}", Freeze = (0, 3),
        };
    }

    private static XlsxSheet Form(Tt05SheetSpec spec, Tt05Sheet sheet, IReadOnlyList<Tt05Finding> findings)
    {
        var grid = new Dictionary<int, XlsxCell?[]>();
        XlsxCell?[] Line(int row) => grid.TryGetValue(row, out var line) ? line : grid[row] = new XlsxCell?[spec.Cols];

        foreach (var (r, c, text) in spec.HeaderCells)
        {
            Line(r)[c - 1] = text;
        }

        foreach (var block in sheet.Blocks)
        {
            var head = Line(block.Row);
            head[1] = block.Label;
            for (var c = Tt05Catalog.FirstValueCol; c <= spec.Cols; c++)
            {
                head[c - 1] = block.Header[c] is { } h ? XlsxCell.Num(h) : (XlsxCell?)null;
            }

            foreach (var row in block.Rows)
            {
                var line = Line(row.Row);
                line[0] = row.Stt is { } stt ? XlsxCell.Num(stt) : (XlsxCell?)null;
                line[1] = row.Name;
                for (var c = Tt05Catalog.FirstValueCol; c <= spec.Cols; c++)
                {
                    line[c - 1] = row.Text(c) is { } t ? XlsxCell.Str(t) : row.Numbers[c] is { } n ? XlsxCell.Num(n) : (XlsxCell?)null;
                }
            }
        }

        // Cột tệp → cột mẫu, để tô đúng ô khi tệp gốc đổi chỗ cột.
        var toLayout = new Dictionary<int, int>();
        for (var c = Tt05Catalog.FirstValueCol; c < sheet.FileColumns.Length; c++)
        {
            toLayout[sheet.FileColumns[c]] = c;
        }

        var highlights = new Dictionary<(int, int), int>();
        foreach (var f in findings.OrderBy(x => x.Level))
        foreach (var cell in f.Cells)
        {
            var (r, fc, _, _) = Tt05Catalog.DecodeRange(cell);
            highlights.TryAdd((r - 1, toLayout.GetValueOrDefault(fc, fc) - 1), (int)f.Level);
        }

        var last = grid.Count == 0 ? 0 : grid.Keys.Max();
        var rows = new List<IReadOnlyList<XlsxCell?>>();
        for (var r = 1; r <= last; r++)
        {
            rows.Add(grid.TryGetValue(r, out var line) ? line : []);
        }

        var widths = new List<double> { 6, 32 };
        widths.AddRange(Enumerable.Repeat(12.0, spec.Cols - 2));
        return new XlsxSheet(spec.Name, rows, widths)
        {
            Merges = spec.HeaderMerges.Select(m => (m.R1 - 1, m.C1 - 1, m.R2 - 1, m.C2 - 1)).ToList(),
            Highlights = highlights.Keys.ToHashSet(),
            HighlightLevels = highlights,
            Freeze = (2, Tt05Catalog.LastHeaderRow),
        };
    }

    private static XlsxSheet Unreadable(Tt05SheetSpec spec, Tt05Sheet? sheet)
    {
        var rows = new List<IReadOnlyList<XlsxCell?>>
        {
            new XlsxCell?[]
            {
                sheet is null or { Status: Tt05SheetStatus.Missing }
                    ? "Tệp không có biểu này."
                    : "Tiêu đề cột khác mẫu, biểu không được kiểm. Cột của mẫu không tìm thấy:",
            },
        };
        foreach (var path in sheet?.MissingColumns ?? [])
        {
            rows.Add(new XlsxCell?[] { path });
        }

        return new XlsxSheet(spec.Name, rows, [120]);
    }

    /// <summary>Tên tệp kết quả: tên tệp gốc bỏ đuôi, thêm "_kiem_tra".</summary>
    public static string SuggestedName(string fileName)
    {
        var dot = fileName.LastIndexOf('.');
        var stem = dot > 0 ? fileName[..dot] : fileName;
        return stem + "_kiem_tra.xlsx";
    }
}
