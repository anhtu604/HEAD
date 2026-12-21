namespace Head.Engine.Tt05;

/// <summary>
/// Một phát hiện của bộ kiểm tra: quy tắc, mức, biểu ("*" khi xét mọi biểu), nhãn kỳ, đơn vị và các ô liên quan trong tệp gốc.
/// Một phát hiện gom mọi ô vi phạm cùng quy tắc của cùng đơn vị, cùng kỳ, cùng biểu.
/// </summary>
public sealed record Tt05Finding(string Code, Tt05Level Level, string Sheet, string? Period, string? Unit, IReadOnlyList<string> Cells);

/// <summary>
/// Chạy bộ quy tắc TT05 trên một tệp đã đọc. Ô trống không bao giờ được coi là 0: phép so nào có ô trống thì bỏ qua. Biểu
/// không đọc được (thiếu, sai tiêu đề) chỉ có phát hiện S-01 và không được kiểm thêm. Phép so với biểu khác hoặc kỳ trước lấy
/// dòng cùng tên đơn vị trong chính tệp này; không có (biểu không đọc được, tệp không có kỳ đó) thì bỏ qua.
/// </summary>
public static class Tt05Checker
{
    private const double Epsilon = 1e-9;

    public static IReadOnlyList<Tt05Finding> Check(Tt05Workbook workbook) => Check(workbook, Tt05RuleSet.Default);

    /// <param name="national">
    /// Tệp gồm mọi tỉnh của cả nước (tuyến TW): xét thêm các quy tắc chỉ có nghĩa ở số toàn quốc (B4-10, QĐ-T28).
    /// </param>
    public static IReadOnlyList<Tt05Finding> Check(Tt05Workbook workbook, Tt05RuleSet rules, bool national = false)
    {
        var out_ = new Collector(rules);
        var index = new RowIndex(workbook);
        foreach (var sheet in workbook.Sheets)
        {
            if (sheet.Status != Tt05SheetStatus.Ok)
            {
                out_.Add("S-01", sheet.Name, null, null, null);
                continue;
            }

            var cellRules = rules.Rules
                .Where(r => r.Enabled && r.Kind == "cells")
                .Select(r => (Rule: r, Comparisons: r.Comparisons.Where(c => c.Sheet == sheet.Name).ToList()))
                .Where(x => x.Comparisons.Count > 0)
                .ToList();
            foreach (var block in sheet.Blocks)
            {
                if (block.Period is null)
                {
                    out_.Add("S-02", "*", block.Label, null, null);
                }

                if (block.LabelFromFileName)
                {
                    out_.Add("S-09", "*", block.Label, null, null);
                }

                foreach (var row in block.Rows)
                {
                    for (var c = Tt05Catalog.FirstValueCol; c < row.Numbers.Length; c++)
                    {
                        if (row.Text(c) is not null || row.Numbers[c] is { } n && (n < 0 || Math.Abs(n - Math.Round(n)) > Epsilon))
                        {
                            out_.Add("S-06", sheet.Name, block.Label, row.Name, sheet.Address(c, row.Row));
                        }
                    }

                    var at = new Position(index, sheet.Name, block.Period, row);
                    foreach (var (rule, comparisons) in cellRules)
                    {
                        foreach (var cmp in comparisons)
                        {
                            if (Violates(at, cmp, rule) is { } col)
                            {
                                out_.Add(rule.Code, sheet.Name, block.Label, row.Name, sheet.Address(col, row.Row));
                            }
                        }
                    }
                }

                TotalsCheck(sheet, block, out_);
            }
        }

        UnitChecks(workbook, out_);
        if (national)
        {
            NationalChecks(workbook, rules, out_);
        }

        return out_.List();
    }

    /// <summary>
    /// C-01: cùng đơn vị, cùng kỳ ở hai tệp (tệp tỉnh và tệp Viện hoặc TW) phải cùng số, kể cả cùng trống. Phát hiện ghi theo
    /// tệp <paramref name="a"/>.
    /// </summary>
    public static IReadOnlyList<Tt05Finding> CrossCheck(Tt05Workbook a, Tt05Workbook b) => CrossCheck(a, b, Tt05RuleSet.Default);

    public static IReadOnlyList<Tt05Finding> CrossCheck(Tt05Workbook a, Tt05Workbook b, Tt05RuleSet rules)
    {
        var out_ = new Collector(rules);
        foreach (var sa in a.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
        {
            if (b.Sheet(sa.Name) is not { Status: Tt05SheetStatus.Ok } sb)
            {
                continue;
            }

            var index = new Dictionary<(string, string), Tt05Row>();
            foreach (var block in sb.Blocks)
            {
                foreach (var row in block.Rows)
                {
                    index.TryAdd((block.Label, row.Name), row);
                }
            }

            foreach (var block in sa.Blocks)
            {
                foreach (var row in block.Rows)
                {
                    if (!index.TryGetValue((block.Label, row.Name), out var other))
                    {
                        continue;
                    }

                    for (var c = Tt05Catalog.FirstValueCol; c < row.Numbers.Length; c++)
                    {
                        if (row.Numbers[c] != other.Numbers[c] || row.Text(c) != other.Text(c))
                        {
                            out_.Add("C-01", sa.Name, block.Label, row.Name, sa.Address(c, row.Row));
                        }
                    }
                }
            }
        }

        return out_.List();
    }

    /// <summary>
    /// Cột vi phạm phép so (<see cref="Tt05Comparison.ReportCol"/>; phép so bằng 0 và biến động: chính cột vi phạm); không vi
    /// phạm, có ô trống, ô chữ hoặc thiếu dòng so sánh thì null.
    /// </summary>
    private static int? Violates(Position at, Tt05Comparison cmp, Tt05Rule rule)
    {
        if (cmp.SameYear && at.Period is { } p && cmp.Lhs.Concat(cmp.Rhs).Any(t => p.Back(t.Lag).Year != p.Year))
        {
            return null;
        }

        var cell = cmp.ReportCol;
        switch (cmp.Op)
        {
            case Tt05Op.Zero:
                foreach (var term in cmp.Lhs)
                {
                    if (at.Value(term) is { } n && Math.Abs(n) > Epsilon)
                    {
                        return term.Col;
                    }
                }

                return null;
            case Tt05Op.Ratio:
            {
                if (Sum(at, cmp.Lhs) is not { } num || Sum(at, cmp.Rhs) is not { } den || den < rule.MinDenominator || den <= 0)
                {
                    return null;
                }

                var ratio = num / den;
                var limit = rule.Threshold!.Value;
                return (cmp.Above ? ratio > limit + Epsilon : ratio < limit - Epsilon) ? cell : null;
            }

            case Tt05Op.Change:
            {
                var term = cmp.Lhs[0];
                if (at.Value(term) is not { } now || at.Value(term with { Lag = cmp.Lag }) is not { } before
                    || before < rule.MinDenominator || before <= 0)
                {
                    return null;
                }

                var change = (now - before) / before;
                var limit = rule.Threshold!.Value;
                return (cmp.Above ? Math.Abs(change) > limit + Epsilon : -change > limit + Epsilon) ? term.Col : null;
            }

            default:
            {
                if (Sum(at, cmp.Lhs) is not { } a || Sum(at, cmp.Rhs) is not { } b)
                {
                    return null;
                }

                var bad = cmp.Op == Tt05Op.Eq ? Math.Abs(a - b) > Epsilon : a > b + Epsilon;
                return bad ? cell : null;
            }
        }
    }

    private static double? Sum(Position at, IReadOnlyList<Tt05Term> terms)
    {
        var s = 0.0;
        foreach (var term in terms)
        {
            if (at.Value(term) is not { } n)
            {
                return null;
            }

            s += term.Sign * n;
        }

        return s;
    }

    /// <summary>
    /// B4-10 (QĐ-T28): ở số toàn quốc của từng kỳ (cộng mọi đơn vị cấp trên cùng), tổng chuyển đến và tổng chuyển đi chênh nhau
    /// quá ngưỡng (tính trên số lớn hơn). Bỏ qua khi số lớn hơn dưới mẫu số tối thiểu.
    /// </summary>
    private static void NationalChecks(Tt05Workbook workbook, Tt05RuleSet rules, Collector out_)
    {
        if (rules.Rule("B4-10") is not { Enabled: true, Threshold: { } limit } rule
            || workbook.Sheet("Bảng 4") is not { Status: Tt05SheetStatus.Ok } sheet)
        {
            return;
        }

        foreach (var block in sheet.Blocks)
        {
            double inn = 0, outs = 0;
            foreach (var g in Tt05Units.Group(block))
            {
                inn += g.Province.Numbers[B4TransferIn] ?? 0;
                outs += g.Province.Numbers[B4TransferOut] ?? 0;
            }

            var big = Math.Max(inn, outs);
            if (big > 0 && big >= rule.MinDenominator && Math.Abs(inn - outs) / big > limit + Epsilon)
            {
                out_.Add("B4-10", sheet.Name, block.Label, null, sheet.Address(B4TransferIn, block.Row));
            }
        }
    }

    /// <summary>Cột Tổng của "chuyển đến" và "chuyển đi" ở Bảng 4.</summary>
    private const int B4TransferIn = 37;

    private const int B4TransferOut = 44;

    /// <summary>Dòng đơn vị theo (biểu, kỳ, tên); trùng tên (S-03) lấy dòng đầu tiên.</summary>
    private sealed class RowIndex
    {
        private readonly Dictionary<(string Sheet, Tt05Period Period, string Name), Tt05Row> rows = [];

        public RowIndex(Tt05Workbook workbook)
        {
            foreach (var sheet in workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
            {
                foreach (var block in sheet.Blocks)
                {
                    if (block.Period is not { } p)
                    {
                        continue;
                    }

                    foreach (var row in block.Rows)
                    {
                        rows.TryAdd((sheet.Name, p, row.Name), row);
                    }
                }
            }
        }

        public Tt05Row? Find(string sheet, Tt05Period period, string name) => rows.GetValueOrDefault((sheet, period, name));
    }

    /// <summary>Dòng đang xét và cách lấy giá trị của một mục (ở biểu khác, kỳ trước).</summary>
    private readonly record struct Position(RowIndex Index, string Sheet, Tt05Period? Period, Tt05Row Row)
    {
        public double? Value(Tt05Term term)
        {
            if (term.Local)
            {
                return Row.Numbers[term.Col];
            }

            if (Period is not { } p)
            {
                return null;
            }

            var other = Index.Find(term.Sheet ?? Sheet, p.Back(term.Lag), Row.Name);
            return other is not null && term.Col < other.Numbers.Length ? other.Numbers[term.Col] : null;
        }
    }

    /// <summary>
    /// S-04: dòng nhãn kỳ (giá trị lưu sẵn) = tổng các đơn vị cấp trên cùng (tệp liệt kê: chỉ dòng tỉnh). S-08: số của tỉnh =
    /// tổng các cơ sở liệt kê sau nó (ô trống của cơ sở không cộng; ô của tỉnh trống thì bỏ qua).
    /// </summary>
    private static void TotalsCheck(Tt05Sheet sheet, Tt05Block block, Collector out_)
    {
        var groups = Tt05Units.Group(block);
        for (var c = Tt05Catalog.FirstValueCol; c < block.Header.Length; c++)
        {
            if (block.Header[c] is not { } h)
            {
                continue;
            }

            var s = 0.0;
            foreach (var g in groups)
            {
                s += g.Province.Numbers[c] ?? 0;
            }

            if (Math.Abs(h - s) > Epsilon)
            {
                out_.Add("S-04", sheet.Name, block.Label, null, sheet.Address(c, block.Row));
            }
        }

        foreach (var g in groups.Where(g => g.Facilities.Count > 0))
        {
            for (var c = Tt05Catalog.FirstValueCol; c < g.Province.Numbers.Length; c++)
            {
                if (g.Province.Numbers[c] is not { } p)
                {
                    continue;
                }

                var s = 0.0;
                foreach (var f in g.Facilities)
                {
                    s += f.Numbers[c] ?? 0;
                }

                if (Math.Abs(p - s) > Epsilon)
                {
                    out_.Add("S-08", sheet.Name, block.Label, g.Province.Name, sheet.Address(c, g.Province.Row));
                }
            }
        }
    }

    /// <summary>S-03 trùng tên, S-05 hai cơ sở cùng số liệu, S-07 có số kỳ trước mà kỳ này trống toàn bộ (xét mọi biểu).</summary>
    private static void UnitChecks(Tt05Workbook workbook, Collector out_)
    {
        var readable = workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok).ToList();
        if (readable.Count == 0)
        {
            return;
        }

        // Theo nhãn kỳ: tên đơn vị theo thứ tự dòng của biểu đọc được đầu tiên, và đơn vị nào có ít nhất một ô không trống.
        var names = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        var filled = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        var present = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        foreach (var sheet in readable)
        {
            foreach (var block in sheet.Blocks)
            {
                if (!names.ContainsKey(block.Label))
                {
                    names[block.Label] = block.Rows.Select(r => r.Name).ToList();
                    filled[block.Label] = new HashSet<string>(StringComparer.Ordinal);
                    present[block.Label] = new HashSet<string>(StringComparer.Ordinal);
                }

                foreach (var row in block.Rows)
                {
                    present[block.Label].Add(row.Name);
                    if (!row.AllBlank)
                    {
                        filled[block.Label].Add(row.Name);
                    }
                }
            }
        }

        foreach (var (label, list) in names)
        {
            foreach (var dup in list.GroupBy(n => n, StringComparer.Ordinal).Where(g => g.Count() > 1))
            {
                out_.Add("S-03", "*", label, dup.Key, null);
            }
        }

        foreach (var merge in Tt05Units.SuggestMergePairs(workbook))
        {
            out_.Add("S-05", "*", merge.Label, $"{merge.First} | {merge.Second}", null);
        }

        var chrono = names.Keys.Select(l => (Label: l, Period: Tt05Period.Parse(l)))
            .Where(p => p.Period is not null)
            .OrderBy(p => p.Period!.Value)
            .ToList();
        for (var k = 1; k < chrono.Count; k++)
        {
            var before = filled[chrono[k - 1].Label];
            var label = chrono[k].Label;
            foreach (var name in present[label].Where(n => !filled[label].Contains(n) && before.Contains(n)).Order(StringComparer.Ordinal))
            {
                out_.Add("S-07", "*", label, name, null);
            }
        }
    }

    private sealed class Collector(Tt05RuleSet rules)
    {
        private readonly Dictionary<(string, string, string?, string?), (Tt05Level Level, List<string> Cells)> map = [];
        private readonly List<(string, string, string?, string?)> order = [];

        public void Add(string code, string sheet, string? period, string? unit, string? cell)
        {
            if (rules.Rule(code) is not { Enabled: true } rule)
            {
                return;
            }

            var key = (code, sheet, period, unit);
            if (!map.TryGetValue(key, out var entry))
            {
                entry = (rule.Level, []);
                map[key] = entry;
                order.Add(key);
            }

            if (cell is not null && !entry.Cells.Contains(cell))
            {
                entry.Cells.Add(cell);
            }
        }

        public IReadOnlyList<Tt05Finding> List() =>
            order.Select(k => new Tt05Finding(k.Item1, map[k].Level, k.Item2, k.Item3, k.Item4, map[k].Cells)).ToList();
    }
}
