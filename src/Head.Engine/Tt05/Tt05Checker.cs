namespace Head.Engine.Tt05;

/// <summary>
/// Một phát hiện của bộ kiểm tra: quy tắc, mức, biểu ("*" khi xét mọi biểu), nhãn kỳ, đơn vị và các ô liên quan trong tệp gốc.
/// Một phát hiện gom mọi ô vi phạm cùng quy tắc của cùng đơn vị, cùng kỳ, cùng biểu.
/// </summary>
public sealed record Tt05Finding(string Code, Tt05Level Level, string Sheet, string? Period, string? Unit, IReadOnlyList<string> Cells);

/// <summary>
/// Chạy bộ quy tắc TT05 trên một tệp đã đọc. Ô trống không bao giờ được coi là 0: phép so nào có ô trống thì bỏ qua. Biểu
/// không đọc được (thiếu, sai tiêu đề) chỉ có phát hiện S-01 và không được kiểm thêm.
/// </summary>
public static class Tt05Checker
{
    private const double Epsilon = 1e-9;

    public static IReadOnlyList<Tt05Finding> Check(Tt05Workbook workbook) => Check(workbook, Tt05RuleSet.Default);

    public static IReadOnlyList<Tt05Finding> Check(Tt05Workbook workbook, Tt05RuleSet rules)
    {
        var out_ = new Collector(rules);
        foreach (var sheet in workbook.Sheets)
        {
            if (sheet.Status != Tt05SheetStatus.Ok)
            {
                out_.Add("S-01", sheet.Name, null, null, null);
                continue;
            }

            var cellRules = rules.Rules.Where(r => r.Enabled && r.Kind == "cells" && r.Sheet == sheet.Name).ToList();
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

                    foreach (var rule in cellRules)
                    {
                        foreach (var cmp in rule.Comparisons)
                        {
                            if (Violates(row, cmp) is { } col)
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

    /// <summary>Cột (vế trái) vi phạm phép so; không vi phạm hoặc có ô trống, ô chữ thì null.</summary>
    private static int? Violates(Tt05Row row, Tt05Comparison cmp)
    {
        if (cmp.Op == Tt05Op.Zero)
        {
            foreach (var (col, _) in cmp.Lhs)
            {
                if (row.Numbers[col] is { } n && Math.Abs(n) > Epsilon)
                {
                    return col;
                }
            }

            return null;
        }

        if (Sum(row, cmp.Lhs) is not { } a || Sum(row, cmp.Rhs) is not { } b)
        {
            return null;
        }

        var bad = cmp.Op == Tt05Op.Eq ? Math.Abs(a - b) > Epsilon : a > b + Epsilon;
        return bad ? cmp.Lhs[0].Col : null;
    }

    private static double? Sum(Tt05Row row, IReadOnlyList<(int Col, int Sign)> terms)
    {
        var s = 0.0;
        foreach (var (col, sign) in terms)
        {
            if (row.Numbers[col] is not { } n)
            {
                return null;
            }

            s += sign * n;
        }

        return s;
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
