using Head.Engine.Tt05;
using Head.Export.Xlsx;

namespace Head.Export.Tt05;

/// <summary>
/// Tệp Excel kết quả kiểm tra một tệp TT05: trang "Kết quả kiểm tra" liệt kê các phát hiện, rồi 9 biểu dựng lại theo mẫu với
/// số liệu của tệp, các ô có phát hiện tô theo nhóm hiển thị. Mỗi dòng giữ đúng số dòng của tệp gốc, nên địa chỉ ô trong danh sách trỏ đúng
/// ô trong biểu (tệp gốc đổi chỗ cột thì biểu dựng lại theo thứ tự cột của mẫu, danh sách vẫn ghi địa chỉ của tệp gốc).
/// </summary>
public static class Tt05CheckWorkbook
{
    internal const string Conclusions = "Đúng là lỗi,Không phải lỗi,Chưa rõ";

    internal static string Visibility(IEnumerable<string> codes, IReadOnlySet<string> hidden, IEnumerable<string> rows)
    {
        var counts = rows.CountBy(c => c).ToDictionary();
        var off = codes.Where(hidden.Contains).ToList();
        return off.Count == 0 ? "" : $"Đang tắt {off.Count} quy tắc, {off.Sum(c => counts.GetValueOrDefault(c))} dòng. " +
            string.Join(", ", off.Select(c => $"{c} ({counts.GetValueOrDefault(c)} dòng)"));
    }

    public const string SummarySheet = "Kết quả kiểm tra";

    public static byte[] Build(Tt05Workbook workbook, IReadOnlyList<Tt05Finding> findings, string fileName) =>
        Build(workbook, findings, fileName, Tt05Catalog.Default, Tt05RuleSet.Default);

    public static byte[] Build(
        Tt05Workbook workbook, IReadOnlyList<Tt05Finding> findings, string fileName, Tt05Catalog catalog, Tt05RuleSet rules, Tt05Report? report = null, Tt05SourceReport? sources = null,
        IReadOnlySet<string>? hidden = null)
    {
        hidden ??= new HashSet<string>();
        rules = rules.For(workbook);
        var note = Visibility(rules.Rules.Select(r => r.Code), hidden, findings.Select(f => f.Code));
        findings = findings.Where(f => !hidden.Contains(f.Code)).OrderBy(f => rules.Rule(f.Code)?.Explanation.Order).ToArray();
        var sheets = new List<XlsxSheet> { Summary(findings, fileName, rules, report, note) };
        foreach (var spec in catalog.Sheets)
        {
            var sheet = workbook.Sheet(spec.Name);
            // Tệp xã không có biểu chẩn đoán sớm; dòng ghi chú ở trang đầu đã nói. Biểu còn lại mang đúng tên sheet của tệp gốc.
            if (sheet is not null && Tt05Communes.Absent(workbook, sheet)) continue;
            sheets.Add(sheet is { Status: Tt05SheetStatus.Ok }
                ? Form(spec, sheet, rules, findings.Where(f => f.Sheet == spec.Name).ToList())
                : Unreadable(spec, sheet));
        }

        if (sources is not null) sheets.Add(Tt05SourceWorkbook.Summary(sources, hidden));
        return XlsxWriter.Write(sheets);
    }

    private static XlsxSheet Summary(IReadOnlyList<Tt05Finding> findings, string fileName, Tt05RuleSet rules, Tt05Report? report, string note)
    {
        var rows = new List<IReadOnlyList<XlsxCell?>>
        {
            new XlsxCell?[] { "Kết quả kiểm tra số liệu TT05: " + fileName },
            Array.Empty<XlsxCell?>(),
            new XlsxCell?[] { "Mã", "Mức", "Biểu", "Kỳ", "Đơn vị", "Ô", "Tên quy tắc", "Giá trị và chênh lệch", "Tệp đối chiếu", "HEAD kiểm gì", "Nhóm", "Trường hợp vẫn đúng", "Cần làm", "Kết luận", "Giải thích của đơn vị", "Các ô liên quan" },
        };
        var order = findings
            .OrderBy(f => rules.Rule(f.Code)?.Explanation.Order)
            .ThenBy(f => f.Code, StringComparer.Ordinal)
            .ThenBy(f => f.Sheet, StringComparer.Ordinal)
            .ThenBy(f => Tt05Period.Parse(f.Period) is { } p ? (p.Year * 10) + p.Quarter : 0)
            .ThenBy(f => f.Unit ?? "", StringComparer.Ordinal);
        var colors = new Dictionary<(int, int), int>();
        foreach (var f in order)
        {
            var e = rules.Rule(f.Code)!.Explanation;
            colors[(rows.Count, 10)] = e.Order;
            rows.Add(new XlsxCell?[]
            {
                f.Code,
                f.Level.ToString(),
                f.Sheet == "*" ? "Mọi biểu" : f.Shown,
                f.Period ?? "",
                f.Unit ?? "",
                string.Join(", ", f.Cells),
                f.Part ?? e.Name, string.Join(" | ", f.Details), string.Join(", ", f.Sources), e.Checks,
                e.Label, e.MayBeValid == "Không có." ? "" : e.MayBeValid, e.Action, null, null, Related(f),
            });
        }

        if (findings.Count == 0)
        {
            rows.Add(new XlsxCell?[] { note.Length > 0 ? "Không có phát hiện đang hiển thị." : report?.Notices.FirstOrDefault() ?? "Không có phát hiện nào." });
        }

        // Giới hạn vùng lọc để khi lọc phát hiện vẫn xem được ngưỡng và ghi góp ý.
        var lastFinding = rows.Count;
        rows.Add([]);
        rows.Add(["Bộ quy tắc " + rules.Version + " – Ngưỡng đã dùng và góp ý"]);
        rows.Add(["Mã", "Mức", "Chạy kiểm tra", "Ngưỡng", "Mẫu số tối thiểu", "So với mặc định", "Nội dung kiểm tra", "Góp ý", "Đã chạy", "Bỏ qua", "Lý do và số lần", "Cần đối chiếu"]);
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

        var cross = report?.ComparedRows is int count ? $"C-01 đã so {count} dòng. " : "";
        var counts = findings.CountBy(f => rules.Rule(f.Code)!.Explanation.Label).ToDictionary();
        var summary = $"Cần sửa {counts.GetValueOrDefault("Cần sửa")} · Nên xem lại {counts.GetValueOrDefault("Nên xem lại")} · Chỉ để biết {counts.GetValueOrDefault("Chỉ để biết")}";
        var notes = report is null ? "" : string.Join(" · ", report.Notices);
        rows[1] = [$"Bộ quy tắc {rules.Version}. {summary}. {note} {cross}{notes}".Trim()];
        return new XlsxSheet(SummarySheet, rows, [16, 9, 16, 22, 32, 30, 72, 85, 38, 65, 24, 75, 72, 24, 54, 80])
        {
            Highlights = colors.Keys.ToHashSet(), HighlightLevels = colors,
            ListValidation = findings.Count == 0 ? null : ($"N4:N{lastFinding}", Conclusions),
            AutoFilter = $"A3:P{lastFinding}", Freeze = (0, 3),
        };
    }

    /// <summary>Các ô của hai vế từng phép so. Một ô Excel chứa tối đa 32.767 ký tự nên phần quá dài dừng ở phép so trọn vẹn cuối cùng.</summary>
    private static string Related(Tt05Finding finding)
    {
        const int most = 30_000;
        var text = new System.Text.StringBuilder();
        for (var i = 0; i < finding.Pairs.Count; i++)
        {
            var next = finding.Pairs[i].Formula(finding.Shown, finding.Period);
            if (text.Length + next.Length > most) return text.Append($"{(i == 0 ? "" : " | ")}Còn {finding.Pairs.Count - i} chỗ, xem trong HEAD").ToString();
            text.Append(i == 0 ? "" : " | ").Append(next);
        }

        return text.ToString();
    }

    private static XlsxSheet Form(Tt05SheetSpec spec, Tt05Sheet sheet, Tt05RuleSet rules, IReadOnlyList<Tt05Finding> findings)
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
        foreach (var f in findings)
        foreach (var cell in f.Cells)
        {
            var (r, fc, _, _) = Tt05Catalog.DecodeRange(cell);
            highlights.TryAdd((r - 1, toLayout.GetValueOrDefault(fc, fc) - 1), rules.Rule(f.Code)!.Explanation.Order);
        }

        var last = grid.Count == 0 ? 0 : grid.Keys.Max();
        var rows = new List<IReadOnlyList<XlsxCell?>>();
        for (var r = 1; r <= last; r++)
        {
            rows.Add(grid.TryGetValue(r, out var line) ? line : []);
        }

        var widths = new List<double> { 6, 32 };
        widths.AddRange(Enumerable.Repeat(12.0, spec.Cols - 2));
        return new XlsxSheet(sheet.Shown, rows, widths)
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
