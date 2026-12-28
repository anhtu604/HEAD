using System.Globalization;
using Head.Engine.Geo;

namespace Head.Engine.Tt05;

public sealed record Tt05Finding(string Code, Tt05Level Level, string Sheet, string? Period, string? Unit, IReadOnlyList<string> Cells)
{
    public Tt05Period? SourcePeriod { get; init; }
    public int? AnnualYear { get; init; }
    public bool IsFacility { get; init; }

    /// <summary>Tên riêng khi một quy tắc tách thành nhiều phép xét (B4-08 xét riêng hai mốc, QĐ-T91); thường là null.</summary>
    public string? Part { get; init; }

    /// <summary>Tên sheet trong tệp gốc (tệp xã đánh số khác mẫu); mọi biểu thì "*".</summary>
    public string Shown { get; init; } = Sheet;
    public List<string> Details { get; } = [];

    /// <summary>Các phép so không đạt, theo thứ tự của <see cref="Details"/>. Rỗng khi quy tắc không so hai số (thiếu biểu, trùng tên...).</summary>
    public List<Tt05Pair> Pairs { get; } = [];
    public HashSet<string> Sources { get; } = [];
}

public sealed class Tt05Coverage
{
    public int Ran { get; internal set; }
    public Dictionary<string, int> Reasons { get; } = [];
    public HashSet<string> MissingComparisons { get; } = [];
    public int Skipped => Reasons.Values.Sum();
    internal void Skip(string reason) => Reasons[reason] = Reasons.GetValueOrDefault(reason) + 1;
}

public sealed record Tt05Report(IReadOnlyList<Tt05Finding> Findings, Dictionary<string, Tt05Coverage> Coverage,
    IReadOnlyList<string> Notices, int? ComparedRows)
{
    /// <summary>Ghi chú người dùng phải thấy ngay trên đầu màn: ngưỡng đã lưu bị hỏng, quý chưa chọn tệp. Cũng nằm trong <see cref="Notices"/>.</summary>
    public IReadOnlyList<string> Alerts { get; init; } = [];
}

/// <summary>Lập chỉ mục một lần cho toàn bộ tệp đang dùng, rồi kiểm từng tệp trên cùng ảnh chụp dữ liệu.</summary>
public sealed class Tt05Checks(IEnumerable<Tt05Source> sources, Tt05External? external = null)
{
    private readonly Tt05Index[] files = sources.OrderByDescending(s => s.Id).Select(s => new Tt05Index(s)).ToArray();

    public Tt05Report Run(long id, bool national = false, long? compareId = null, Tt05RuleSet? rules = null)
    {
        var current = files.Single(i => i.Source.Id == id);
        var compare = compareId.HasValue ? files.Single(i => i.Source.Id == compareId) : null;
        return Tt05Checker.Run(current, files.Where(i => i != current).ToArray(), rules ?? Tt05RuleSet.Default, national, compare, external ?? Tt05Outside.DefaultPopulation);
    }
}

public static partial class Tt05Checker
{
    private const double Epsilon = 1e-9;
    private const string Blank = "ô trống", NotQuarter = "không nhận ra quý", Small = "dưới mẫu số tối thiểu";
    private static string Off(double gap) => $"Lệch {Tt05Pair.Number(Math.Abs(gap))}.";
    private static string More(double gap) => $"Nhiều hơn {Tt05Pair.Number(gap)}.";

    /// <summary>Ô của một dòng, tìm dòng đó trong tệp đang kiểm trước rồi tới các tệp khác. Cột là cột mẫu, địa chỉ là cột trong tệp gốc.</summary>
    private static Tt05Cell CellOf(IEnumerable<Tt05Index> others, Tt05Index current, Tt05Row row, int col, int sign = 1)
    {
        foreach (var index in others.Prepend(current))
        {
            if (index.Place(row) is not { } at) continue;
            return new(at.Sheet.Shown, at.Sheet.Address(col, row.Row), at.Block.Period?.Label ?? at.Block.Label ?? "", Tt05ColumnNames.Of(at.Sheet.Name, col), row.Name, row.Numbers[col], sign)
            {
                File = index == current ? null : index.Source.FileName, Text = row.Text(col),
            };
        }

        throw new InvalidOperationException("Dòng không thuộc tệp nào đang kiểm.");
    }

    /// <summary>Số nguyên lớn nhất mà Excel và máy tính còn giữ đúng từng đơn vị.</summary>
    private const double MaxExact = 9007199254740991;

    /// <summary>Lời báo cho ô không phải số: ô lỗi Excel, công thức chưa có kết quả, số gõ dạng chữ, hoặc chữ.</summary>
    private static string Strange(string text) =>
        text == Head.Domain.Tables.RawSheet.NoResult ? text
        : text.StartsWith('#') ? "Ô lỗi Excel " + text
        : NumberText().IsMatch(text) ? "Số đang lưu dạng chữ" : "Ô chứa chữ";

    [System.Text.RegularExpressions.GeneratedRegex(@"^[+-]?\d[\d.,\s]*(?:e[+-]?\d+)?$", System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant)]
    private static partial System.Text.RegularExpressions.Regex NumberText();

    private static string N(double n) => n.ToString("0.####", CultureInfo.InvariantCulture);
    private static string Diff(double a, double b) => $"{N(a)} so với {N(b)}, lệch {N(a - b)}";

    public static IReadOnlyList<Tt05Finding> Check(Tt05Workbook workbook) => Check(workbook, Tt05RuleSet.Default);
    public static IReadOnlyList<Tt05Finding> Check(Tt05Workbook workbook, Tt05RuleSet rules, bool national = false) =>
        new Tt05Checks([new(1, "", workbook)]).Run(1, national, rules: rules).Findings;

    public static IReadOnlyList<Tt05Finding> CrossCheck(Tt05Workbook a, Tt05Workbook b) => CrossCheck(a, b, Tt05RuleSet.Default);
    public static IReadOnlyList<Tt05Finding> CrossCheck(Tt05Workbook a, Tt05Workbook b, Tt05RuleSet rules)
    {
        var output = new Collector(rules, a);
        Cross(new(new(1, "", a)), new(new(2, "", b)), output);
        return output.List();
    }

    internal static Tt05Report Run(Tt05Index current, IReadOnlyList<Tt05Index> others, Tt05RuleSet rules, bool national, Tt05Index? compare, Tt05External external)
    {
        var workbook = current.Source.Workbook;
        rules = rules.For(workbook);
        var output = new Collector(rules, workbook);
        var units = new Dictionary<(Tt05Period, Tt05UnitKey), List<(string Sheet, Tt05Row Row)>>();
        var notices = new List<string>();
        var checks = rules.Rules.Where(r => r.Enabled).SelectMany(r => r.Comparisons.Select(c => (Rule: r, Check: c)))
            .ToLookup(x => x.Check.Sheet);
        foreach (var sheet in workbook.Sheets)
        {
            var name = sheet.Name;
            output.Ran("S-01");
            if (Tt05Communes.Absent(workbook, sheet))
            {
                notices.Add(Tt05Communes.NoEarlyDiagnosis);
                continue;
            }
            if (sheet.Status != Tt05SheetStatus.Ok)
            {
                output.Add("S-01", name, null, null, null, "Biểu thiếu hoặc sai tiêu đề");
                foreach (var item in checks[name]) output.Skip(item.Rule.Code, "thiếu biểu hoặc sai tiêu đề");
                continue;
            }
            var cells = sheet.Blocks.SelectMany(b => b.Rows).SelectMany(r => r.Numbers).OfType<double>().ToArray();
            if (cells.Length == 0) notices.Add(sheet.Shown + " · Không có số liệu");
            else if (cells.All(n => n == 0)) notices.Add($"{sheet.Shown} · {cells.Length} ô có số, tất cả bằng 0");
            foreach (var row in sheet.Loose ?? [])
            {
                output.Ran("S-02");
                output.Add("S-02", name, null, null, $"B{row.Row}", "Dòng nằm trước nhãn quý đầu tiên nên HEAD chưa dùng số ở dòng này");
            }
            foreach (var block in sheet.Blocks)
            {
                var label = block.Period?.Label ?? block.Label;
                output.Ran("S-02");
                output.Ran("S-09");
                if (block.Period is null) output.Add("S-02", "*", label, null, null, NotQuarter);
                if (block.LabelFromFileName) output.Add("S-09", "*", label, null, null, "Kỳ lấy từ tên tệp");
                foreach (var row in block.Rows)
                {
                    output.Ran("S-10");
                    if (Tt05Units.Invalid(row.Name))
                    {
                        output.Add("S-10", name, label, null, $"B{row.Row}", "Không nhận ra tên đơn vị");
                        foreach (var item in checks[name]) output.Skip(item.Rule.Code, "thiếu đơn vị");
                    }
                }
                var seen = new HashSet<Tt05UnitKey>();
                foreach (var (key, row) in Tt05Units.Entries(block))
                {
                    var normalized = Tt05Index.Normalize(key);
                    output.Ran("S-03");
                    if (!seen.Add(normalized) || block.Period is { } p0 && current.Get(name, p0)!.Rows[normalized] is null)
                    {
                        output.Add("S-03", "*", label, key, null, sheet.Shown + " · trùng tên");
                        if (key.Facility is not null && block.Period is not null) output.Skip("S-05", Tt05Index.Duplicate);
                    }
                    if (block.Period is { } period)
                    {
                        if (!units.TryGetValue((period, key), out var rows)) units[(period, key)] = rows = [];
                        rows.Add((name, row));
                    }
                    for (var c = Tt05Catalog.FirstValueCol; c < row.Numbers.Length; c++)
                    {
                        if (row.IsBlank(c)) { output.Skip("S-06", Blank); continue; }
                        output.Ran("S-06");
                        if (row.Text(c) is not null || row.Numbers[c] is { } n && (n < 0 || Math.Abs(n - Math.Round(n)) > Epsilon || n > MaxExact))
                            output.Add("S-06", name, label, key, sheet.Address(c, row.Row),
                                row.Numbers[c] is { } number ? (number > MaxExact ? number.ToString("F0", CultureInfo.InvariantCulture) + ", quá lớn nên không còn chính xác" : N(number)) : Strange(row.Text(c)!));
                    }
                    var at = new Position(current, others, sheet, block, key, row, output);
                    foreach (var (rule, cmp) in checks[name]) at.Compare(rule, cmp);
                }
                if (block.Commune is null) Totals(current, sheet, block, output);
                else Commune(current, sheet, block, output);
                if (name == "Bảng 4") National(current, block, sheet, national, rules, output);
                if (block.Period is null)
                {
                    output.Skip("S-05", NotQuarter);
                    output.Skip("S-07", NotQuarter);
                }
            }
        }
        foreach (var pair in Tt05Units.SuggestMergePairs(workbook, () => output.Ran("S-05")))
        {
            if (Tt05Period.Parse(pair.Label) is not null)
                output.Add("S-05", "*", pair.Label, new(pair.Province, $"{pair.First} | {pair.Second}"), null, "Trùng số liệu ở các biểu");
        }
        foreach (var ((period, key), rows) in units)
        {
            if (rows.GroupBy(x => x.Sheet).Any(g => g.Count() > 1))
            {
                output.Skip("S-07", Tt05Index.Duplicate);
                continue;
            }
            if (rows.Any(x => !x.Row.AllBlank)) { output.Ran("S-07"); continue; }
            var files = new HashSet<string>();
            string? reason = null;
            var filled = false;
            foreach (var (sheet, _) in rows)
            {
                var previous = Tt05Index.Lookup(current, others, sheet, period, key, sheet, 1, files, out var skip);
                if (skip is not null) { reason = skip; continue; }
                if (previous.Any(r => !r.AllBlank)) { filled = true; break; }
            }
            if (!filled && reason is not null) output.Skip("S-07", reason, period);
            else output.Ran("S-07");
            if (filled) output.Add("S-07", "*", period.Label, key, null, "Quý trước có số, quý này trống", files);
        }
        if (output.Coverage.ContainsKey("B4-06b") && workbook.Sheet("Bảng 4") is { Status: Tt05SheetStatus.Ok } arv)
            AnnualArv(current, others, arv, output);
        ProvinceChecks(current, others, output, external);
        int? compared = compare is null ? null : Cross(current, compare, output);
        if (compare is null) output.Skip("C-01", "chưa chọn tệp đối chiếu");
        if (compared == 0) notices.Add("Hai tệp không có biểu, kỳ và đơn vị chung");
        return new(output.List(), output.Coverage, notices, compared);
    }

    // QĐ-T88. Gắn kết quả năm vào tệp giữ quý IV của dòng. Nếu thiếu IV, ghi lý do ở quý cuối có dòng.
    private static void AnnualArv(Tt05Index current, IReadOnlyList<Tt05Index> others, Tt05Sheet sheet, Collector output)
    {
        const string code = "B4-06b";
        var files = others.Prepend(current).OrderByDescending(f => f.Source.Id).ToArray();
        var seen = new HashSet<(int, Tt05UnitKey)>();
        foreach (var block in sheet.Blocks.OrderByDescending(b => b.Period))
        {
            if (block.Period is not { } end) { output.Skip(code, NotQuarter); continue; }
            foreach (var (key, row) in Tt05Units.Entries(block))
            {
                var unit = Tt05Index.Normalize(key);
                if (!seen.Add((end.Year, unit))) continue;
                var year = Tt05Span.FromStart(end.Year, 4);
                Tt05Index? Holder(Tt05Period p) => files.FirstOrDefault(f => f.Get(sheet.Name, p)?.Rows.ContainsKey(unit) == true);
                if (Holder(end) != current || year.Quarters.Any(p => p.Quarter > end.Quarter && Holder(p) is not null)) continue;
                var missing = new List<string>();
                var sources = new HashSet<string>(StringComparer.Ordinal);
                var parts = new List<(int Col, Tt05Row Row)>();
                double tests = 0, limit = 0;
                foreach (var at in year.Quarters)
                {
                    var q = Tt05RegionFigures.Quarters([at]);
                    if (at.Quarter > end.Quarter) { missing.Add($"thiếu {q}"); continue; }
                    var rows = Tt05Index.Lookup(current, others, sheet.Name, end, key, sheet.Name,
                        end.Quarter - at.Quarter, sources, out var reason, ordered: files);
                    if (reason is not null) { missing.Add($"{q}: {reason}"); continue; }
                    foreach (var part in rows)
                    {
                        foreach (var col in new[] { 9, 23, 30, 37, 86 })
                        {
                            if (col == 9 && at.Quarter != 1) continue;
                            if (part.Numbers[col] is not { } n) missing.Add($"{q}: thiếu số cột {col}");
                            else
                            {
                                parts.Add((col, part));
                                if (col == 86) tests += n;
                                else limit += n;
                            }
                        }
                    }
                }
                if (missing.Count > 0) { output.Skip(code, string.Join("; ", missing.Distinct())); continue; }
                output.Ran(code);
                if (tests > limit)
                    output.Add(code, sheet.Name, $"Năm {end.Year}", key, sheet.Address(86, row.Row),
                        $"Cả năm có {N(tests)} kết quả, giới hạn {N(limit)} người", sources, end.Year,
                        pair: words => new Tt05Pair(">", tests, limit, words.Must, () => (
                            [.. parts.Where(p => p.Col == 86).Select(p => CellOf(files, current, p.Row, p.Col))],
                            [.. parts.Where(p => p.Col != 86).Select(p => CellOf(files, current, p.Row, p.Col))])) { Say = More(tests - limit) });
            }
        }
    }

    private sealed class Position(Tt05Index current, IReadOnlyList<Tt05Index> others, Tt05Sheet sheet,
        Tt05Block block, Tt05UnitKey unit, Tt05Row row, Collector output)
    {
        private readonly Dictionary<(string, int), (IReadOnlyList<Tt05Row> Rows, string? Reason, HashSet<string> Files)> cache = [];
        private readonly HashSet<string> files = [];
        private string? reason;
        private readonly Tt05Period? period = block.Period;

        private double Value(Tt05Term term)
        {
            if (term.Local) return Read(row, term.Col);

            var target = term.Sheet ?? sheet.Name;
            if (period is null)
            {
                // Chỉ phép L cùng kỳ tới đây. Nhãn năm phải rõ và giống hệt ở hai biểu.
                if (string.IsNullOrWhiteSpace(block.Label)) { reason = NotQuarter; return 0; }
                Tt05Row[] Matches(string name) => current.Source.Workbook.Sheets
                    .Where(s => s.Status == Tt05SheetStatus.Ok && s.Name == name)
                    .SelectMany(s => s.Blocks).Where(b => b.Label == block.Label)
                    .SelectMany(Tt05Units.Entries).Where(e => e.Key == unit).Select(e => e.Row).Take(2).ToArray();
                var matched = Matches(target);
                if (Matches(sheet.Name).Length > 1 || matched.Length > 1) reason = Tt05Index.Duplicate;
                else if (matched.Length == 0) reason = Tt05Index.Missing;
                else return Read(matched[0], term.Col);
                return 0;
            }
            var k = (target, term.Lag);
            if (!cache.TryGetValue(k, out var entry))
            {
                var sources = new HashSet<string>();
                var values = Tt05Index.Lookup(current, others, sheet.Name, period.Value, unit, target, term.Lag, sources, out var error);
                entry = cache[k] = (values, error, sources);
            }
            if (entry.Reason is not null) reason = entry.Reason;
            files.UnionWith(entry.Files);
            double value = 0;
            foreach (var r in entry.Rows) value += Read(r, term.Col);
            return value;
        }

        private double Read(Tt05Row r, int col)
        {
            if (r.Numbers[col] is { } n) return n;
            reason ??= r.Text(col) is null ? Blank : "ô không phải số";
            return 0;
        }

        /// <summary>Các dòng mà một mục của vế đã đọc. Chỉ gọi khi phép so đã đọc đủ số.</summary>
        private IReadOnlyList<Tt05Row> RowsOf(Tt05Term term)
        {
            if (term.Local) return [row];
            var target = term.Sheet ?? sheet.Name;
            return period is null
                ? [current.Source.Workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok && s.Name == target).SelectMany(s => s.Blocks)
                    .Where(b => b.Label == block.Label).SelectMany(Tt05Units.Entries).First(e => e.Key == unit).Row]
                : cache[(target, term.Lag)].Rows;
        }

        private Func<IReadOnlyList<Tt05Cell>> Cells(IEnumerable<Tt05Term> terms)
        {
            var read = terms.SelectMany(t => RowsOf(t).Select(r => (Term: t, Row: r))).ToArray();
            return () => [.. read.Select(x => CellOf(others, current, x.Row, x.Term.Col, x.Term.Sign))];
        }

        private double Sum(IReadOnlyList<Tt05Term> terms)
        {
            double sum = 0;
            foreach (var t in terms) sum += t.Sign * Value(t);
            return sum;
        }

        public void Compare(Tt05Rule rule, Tt05Comparison cmp)
        {
            var code = rule.Code;
            if (period is null && (rule.Level != Tt05Level.L || cmp.Lag > 0 || cmp.Lhs.Concat(cmp.Rhs).Any(t => t.Lag > 0)))
            {
                output.Skip(code, NotQuarter);
                return;
            }
            if (cmp.SameYear && period is { } p && cmp.Lhs.Concat(cmp.Rhs).Any(t => p.Back(t.Lag).Year != p.Year))
            {
                output.Skip(code, "khác năm lũy tích");
                return;
            }
            files.Clear();
            reason = null;
            void Report(int col, string detail, string op, double left, double right, string say, IReadOnlyList<Tt05Term> lhs, IReadOnlyList<Tt05Term> rhs,
                bool percent = false, string? leftName = null, string? rightName = null)
            {
                var (l, r) = (Cells(lhs), Cells(rhs));
                output.Add(code, sheet.Name, period?.Label ?? block.Label, unit, sheet.Address(col, row.Row), detail, files, part: cmp.Name,
                    pair: words => new Tt05Pair(op, left, right, cmp.Must is { } own ? rule.Format(own) : words.Must, () => (l(), r()))
                    {
                        Percent = percent, Say = say, LeftName = leftName, RightName = rightName,
                        Short = cmp.Short is { } brief ? rule.Format(brief).Replace("{change}", left < right ? "giảm" : "tăng", StringComparison.Ordinal) : null,
                    });
            }
            if (cmp.Op == Tt05Op.Zero)
            {
                foreach (var t in cmp.Lhs)
                {
                    reason = null;
                    var n = Value(t);
                    if (reason is not null) { output.Skip(code, reason, period); continue; }
                    output.Ran(code);
                    if (Math.Abs(n) > Epsilon) Report(t.Col, Diff(n, 0), n > 0 ? ">" : "<", n, 0, "", [t], [], rightName: rule.Explanation.Group == "info" ? "Thường không có" : "Phải bằng 0");
                }
                return;
            }
            var a = Sum(cmp.Lhs);
            var b = cmp.Op == Tt05Op.Change ? Value(cmp.Lhs[0] with { Lag = cmp.Lag }) : Sum(cmp.Rhs);
            if (reason is not null) { output.Skip(code, reason, period); return; }
            if (cmp.Op is Tt05Op.Ratio or Tt05Op.Change or Tt05Op.Relative)
            {
                if (b <= 0 || b < rule.MinDenominator) { output.Skip(code, Small); return; }
                output.Ran(code);
                var ratio = cmp.Op == Tt05Op.Ratio ? a / b : (a - b) / b;
                var measure = cmp.Op == Tt05Op.Relative || cmp.Op == Tt05Op.Change && cmp.Above ? Math.Abs(ratio)
                    : cmp.Op == Tt05Op.Change ? -ratio : ratio;
                var limit = rule.Threshold!.Value;
                if (cmp.Op == Tt05Op.Ratio && !cmp.Above ? measure < limit - Epsilon : measure > limit + Epsilon)
                {
                    var detail = $"{Diff(a, b)}, tỷ lệ {N(100 * measure)}%, ngưỡng {rule.Limit}";
                    if (cmp.Op == Tt05Op.Ratio)
                        Report(cmp.ReportCol, detail, cmp.Above ? ">" : "<", 100 * ratio, Math.Round(100 * limit, 6),
                            (cmp.Say ?? "{a} " + (a <= b ? "trong" : "so với") + " {b}.").Replace("{a}", Tt05Pair.Number(a), StringComparison.Ordinal).Replace("{b}", Tt05Pair.Number(b), StringComparison.Ordinal),
                            cmp.Lhs, cmp.Rhs, percent: true, leftName: cmp.Above ? "Tỷ lệ trong tệp" : "Đạt được", rightName: "Mức theo dõi");
                    else
                        Report(cmp.ReportCol, detail, a > b ? ">" : "<", a, b, cmp.Op == Tt05Op.Change
                            ? $"{(a > b ? "Tăng" : "Giảm")} {Tt05Pair.Number(100 * Math.Abs(ratio))}% {(cmp.Lag == 4 ? "so với cùng quý năm trước" : "sau một quý")}."
                            : $"Lệch {Tt05Pair.Number(Math.Abs(a - b))}, tức {Tt05Pair.Number(100 * Math.Abs(ratio))}%.",
                            cmp.Lhs, cmp.Op == Tt05Op.Change ? [cmp.Lhs[0] with { Lag = cmp.Lag }] : cmp.Rhs);
                }
                return;
            }
            output.Ran(code);
            if (cmp.Op == Tt05Op.Eq ? Math.Abs(a - b) > Epsilon : a > b + Epsilon)
            {
                var detail = code switch
                {
                    "B4-03" => $"Đầu kỳ {N(a)}, cuối kỳ quý trước {N(b)}, lệch {N(a - b)}",
                    "B6-05" => $"Dương tính {N(a)} {(a < b ? "ít hơn" : "nhiều hơn")} bắt đầu ARV {N(b)}, lệch {N(a - b)}",
                    _ => Diff(a, b),
                };
                // Phép so có ô đang xét ở vế phải (số cộng dồn không được giảm) thì đặt số quý này bên trái cho dễ đọc.
                if (cmp.Op == Tt05Op.Le && (cmp.ReportRhs || !cmp.Lhs.Any(t => t.Local)))
                    Report(cmp.ReportCol, detail, "<", b, a, $"{(cmp.Lhs.Count == 1 ? "Giảm" : "Ít hơn")} {Tt05Pair.Number(a - b)}.", cmp.Rhs, cmp.Lhs);
                else
                    Report(cmp.ReportCol, detail, cmp.Op == Tt05Op.Eq ? "≠" : ">", a, b, cmp.Op == Tt05Op.Eq ? Off(a - b) : More(a - b), cmp.Lhs, cmp.Rhs);
            }
        }
    }

    private static void National(Tt05Index current, Tt05Block block, Tt05Sheet sheet, bool national, Tt05RuleSet rules, Collector output)
    {
        const string code = "B4-10";
        if (!national) { output.Skip(code, "chỉ áp dụng tuyến TW"); return; }
        if (block.Period is null) { output.Skip(code, NotQuarter); return; }
        var provinces = Tt05Units.Group(block).Select(g => g.Province).ToList();
        var names = provinces.Select(p => Tt05Index.Province(p.Name)).ToHashSet();
        var catalog = AreaCatalog.Default;
        if (names.Count != provinces.Count ||
            !(names.SetEquals(catalog.Provinces.Select(p => Tt05Index.Province(p.Name))) ||
              names.SetEquals(catalog.FormerProvinces.Keys.Select(Tt05Index.Province))))
        {
            output.Skip(code, $"Chưa đủ toàn quốc ({provinces.Where(p => Tt05Units.IsProvince(p.Name)).Select(p => Tt05Index.Province(p.Name)).Distinct().Count()} tỉnh)");
            return;
        }
        if (provinces.Any(p => p.Numbers[37] is null || p.Numbers[44] is null)) { output.Skip(code, Blank); return; }
        var a = provinces.Sum(p => p.Numbers[37]!.Value);
        var b = provinces.Sum(p => p.Numbers[44]!.Value);
        var den = Math.Max(a, b);
        if (rules.Rule(code) is not { Enabled: true } rule) return;
        if (den <= 0 || den < rule.MinDenominator) { output.Skip(code, Small); return; }
        output.Ran(code);
        var ratio = Math.Abs(a - b) / den;
        if (ratio > rule.Threshold + Epsilon)
            output.Add(code, sheet.Name, block.Period.Value.Label, null, sheet.Address(37, block.Row),
                $"{Diff(a, b)}, tỷ lệ {N(100 * ratio)}%, ngưỡng {rule.Limit}",
                pair: words => new Tt05Pair(a > b ? ">" : "<", a, b, words.Must, () => (
                    [.. provinces.Select(p => CellOf([], current, p, 37))], [.. provinces.Select(p => CellOf([], current, p, 44))]))
                {
                    Say = $"Lệch {Tt05Pair.Number(Math.Abs(a - b))}, tức {Tt05Pair.Number(100 * ratio)}%.", LeftName = "Chuyển đến, cả nước", RightName = "Chuyển đi, cả nước",
                });
    }

    private static void Totals(Tt05Index current, Tt05Sheet sheet, Tt05Block block, Collector output)
    {
        var groups = Tt05Units.Group(block);
        var label = block.Period?.Label ?? block.Label;
        var uncertain = new HashSet<int>();
        int parent = -1;
        foreach (var row in block.Rows)
        {
            if (Tt05Units.Invalid(row.Name)) uncertain.Add(parent);
            else if (Tt05Units.IsProvince(row.Name)) parent = row.Row;
        }
        void Compare(string code, Tt05Row? province, IReadOnlyList<Tt05Row> children)
        {
            var values = province?.Numbers ?? block.Header;
            for (var c = 3; c < values.Length; c++)
            {
                if (province is null ? uncertain.Count > 0 : uncertain.Contains(province.Row))
                {
                    output.Skip(code, "có dòng không rõ đơn vị");
                    continue;
                }
                if (province is null && block.Period is null) { output.Skip(code, NotQuarter); continue; }
                if (values[c] is not { } total || !children.Any(r => r.Numbers[c].HasValue))
                {
                    output.Skip(code, Blank);
                    continue;
                }
                var sum = children.Sum(r => r.Numbers[c] ?? 0);
                output.Ran(code);
                if (Math.Abs(total - sum) > Epsilon)
                {
                    var col = c;
                    output.Add(code, sheet.Name, label, province is null ? null : new(province.Name, null),
                        sheet.Address(c, province?.Row ?? block.Row), Diff(total, sum),
                        pair: words => new Tt05Pair("≠", total, sum, words.Must, () => (
                            [province is null ? new(sheet.Shown, sheet.Address(col, block.Row), label, Tt05ColumnNames.Of(sheet.Name, col), "Dòng tổng", total) : CellOf([], current, province, col)],
                            [.. children.Where(r => !r.IsBlank(col)).Select(r => CellOf([], current, r, col))]))
                        { Say = Off(total - sum), RightName = province is null ? "Cộng các tỉnh" : "Cộng các cơ sở" });
                }
            }
        }
        Compare("S-04", null, groups.Select(g => g.Province).ToList());
        foreach (var g in groups.Where(g => g.Facilities.Count > 0 || uncertain.Contains(g.Province.Row))) Compare("S-08", g.Province, g.Facilities);
    }

    /// <summary>Riêng tệp xã: dòng xã so với tổng các đơn vị, và các dòng trùng tên xã phía sau dòng đầu tiên.</summary>
    private static void Commune(Tt05Index current, Tt05Sheet sheet, Tt05Block block, Collector output)
    {
        const string sum = "XA-01", second = "XA-02";
        // Bảng 2 của xã lệch thường ra nhiều ô, nên ghi tên cột để đọc được mà không phải mở tệp.
        string Column(int c) => Tt05Catalog.Default.Column($"{sheet.Name.Split(' ')[^1]}.{c}").Path.Replace(" > ", " · ", StringComparison.Ordinal);
        if (block.Rows.Count == 0) return;
        var label = block.Period?.Label ?? block.Label;
        var unit = new Tt05UnitKey(block.Commune!, null);
        var extras = Tt05Communes.Extras(block);
        output.Ran("S-03");
        output.Ran(second);
        if (extras.Count > 1) output.Add("S-03", "*", label, unit, null, $"{sheet.Shown} · tên xã có {extras.Count + 1} dòng");
        foreach (var (at, row) in extras.Index())
        for (var c = Tt05Catalog.FirstValueCol; c < row.Numbers.Length; c++)
        {
            var value = row.Text(c) is { } text ? $"\"{text}\"" : row.Numbers[c] is { } n && n != 0 ? N(n) : null;
            if (value is not null) output.Add(second, sheet.Name, label, unit, sheet.Address(c, row.Row), $"{Column(c)}: Dòng thứ {(at == 0 ? "hai" : at + 2)} trùng tên xã ghi {value}. HEAD chưa dùng số này");
        }

        var group = Tt05Communes.Group(block)[0];
        if (group.Facilities.Count == 0) { output.Skip(sum, "tệp chỉ có dòng xã"); return; }
        if (block.Rows.Any(r => Tt05Units.Invalid(r.Name))) { output.Skip(sum, "có dòng không rõ đơn vị"); return; }
        for (var c = Tt05Catalog.FirstValueCol; c < group.Province.Numbers.Length; c++)
        {
            if (group.Facilities.Prepend(group.Province).Any(r => r.Text(c) is not null)) { output.Skip(sum, "ô không phải số"); continue; }
            var own = group.Province.Numbers[c];
            double? units = group.Facilities.Any(r => r.Numbers[c].HasValue) ? group.Facilities.Sum(r => r.Numbers[c] ?? 0) : null;
            if (own is null && units is null) { output.Skip(sum, Blank); continue; }
            output.Ran(sum);
            // Một bên trống, bên kia bằng 0: chưa có gì để so.
            if (Math.Abs((own ?? 0) - (units ?? 0)) <= Epsilon) continue;
            var parts = string.Join("; ", group.Facilities.Select(r => $"{r.Name} {(r.Numbers[c] is { } n ? N(n) : "chưa có số")}"));
            var detail = (own is { } x ? $"Xã {N(x)}" : "Xã chưa có số") +
                (units is { } y ? $", các đơn vị cộng {N(y)}" : ", đơn vị chưa có số") + $" ({parts})" +
                (own is { } a && units is { } b ? $", chênh {N(Math.Abs(a - b))}" : "") + ". HEAD dùng số của dòng xã";
            output.Add(sum, sheet.Name, label, unit, sheet.Address(c, group.Province.Row), $"{Column(c)}: {detail}",
                pair: words =>
                {
                    var col = c;
                    return new Tt05Pair("≠", own, units, words.Must, () => (
                        [CellOf([], current, group.Province, col)], [.. group.Facilities.Select(r => CellOf([], current, r, col))]))
                    { Say = own is { } p && units is { } q ? Off(p - q) : "", RightName = "Cộng các đơn vị" };
                });
        }
    }

    private static int Cross(Tt05Index a, Tt05Index b, Collector output)
    {
        var compared = 0;
        foreach (var sheet in a.Source.Workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
        foreach (var block in sheet.Blocks)
        {
            if (block.Period is not { } period) { output.Skip("C-01", NotQuarter); continue; }
            foreach (var (unit, row) in Tt05Units.Entries(block))
            {
                var others = Tt05Index.Lookup(a, [b], sheet.Name, period, unit, sheet.Name, 0, new HashSet<string>(), out var reason, cross: true);
                if (reason is not null) { output.Skip("C-01", reason); continue; }
                compared++;
                output.Ran("C-01");
                for (var c = 3; c < row.Numbers.Length; c++)
                {
                    if (others.Count > 1 && others.Any(r => r.Numbers[c] is null))
                    {
                        if (!row.IsBlank(c) || others.Any(r => !r.IsBlank(c))) output.Skip("C-01", Blank);
                        continue;
                    }
                    var other = others[0];
                    var value = others.Count == 1 ? other.Numbers[c] : others.Sum(r => r.Numbers[c]);
                    if (row.Numbers[c] == value && row.Text(c) == other.Text(c)) continue;
                    string Cell(Tt05Row r) => r.Numbers[c] is { } value ? N(value) : r.IsBlank(c) ? "trống" : "chữ";
                    output.Add("C-01", sheet.Name, period.Label, unit, sheet.Address(c, row.Row),
                        $"Tệp chính {Cell(row)}, tệp đối chiếu {(value is { } n ? N(n) : Cell(other))}", [b.Source.FileName],
                        pair: words =>
                        {
                            var col = c;
                            return new Tt05Pair("≠", row.Numbers[c], value, words.Must, () => ([CellOf([], a, row, col)], [.. others.Select(r => CellOf([b], a, r, col))]))
                            {
                                Say = row.Numbers[c] is { } p && value is { } q ? Off(p - q) : "", LeftName = "Tệp đang kiểm", RightName = "Tệp đối chiếu",
                            };
                        });
                }
            }
        }
        return compared;
    }

    private sealed class Collector(Tt05RuleSet rules, Tt05Workbook workbook)
    {
        private readonly Dictionary<(string, string?, string, string?, Tt05UnitKey?), Tt05Finding> map = [];
        private readonly Dictionary<string, Tt05Explanation> words = rules.Rules.ToDictionary(r => r.Code, r => r.Explanation);
        public Dictionary<string, Tt05Coverage> Coverage { get; } = rules.Rules.Where(r => r.Enabled).ToDictionary(r => r.Code, _ => new Tt05Coverage());
        public void Ran(string code)
        {
            if (Coverage.TryGetValue(code, out var stat)) stat.Ran++;
        }
        public void Skip(string code, string reason, Tt05Period? period = null)
        {
            if (!Coverage.TryGetValue(code, out var stat)) return;
            stat.Skip(reason);
            if (period is { } own)
            {
                foreach (var lag in new[] { 1, 2, 4 })
                {
                    if (reason != Tt05Index.CommuneBoundary(own.Back(lag))) continue;
                    stat.MissingComparisons.Add(lag == 4 ? $"Không so với năm {own.Back(4).Year} vì địa giới xã đã đổi"
                        : $"Không so với Quý {own.Back(lag).Quarter}/{own.Back(lag).Year} vì địa giới xã đã đổi");
                }
            }
            if (period is not { } current || !reason.StartsWith("Thiếu kỳ báo cáo", StringComparison.Ordinal)) return;
            foreach (var lag in new[] { 1, 2, 4 })
            {
                var when = current.Back(lag);
                if (reason != $"Thiếu kỳ báo cáo Quý {when.Quarter} năm {when.Year}") continue;
                var compare = lag switch { 1 => "quý trước", 2 => "hai quý trước", _ => "cùng quý năm trước" };
                stat.MissingComparisons.Add($"Chưa so được với {compare} vì chưa nạp Quý {when.Quarter}/{when.Year}");
            }
        }
        public void Add(string code, string sheet, string? period, Tt05UnitKey? unit, string? cell,
            string detail, IEnumerable<string>? files = null, int? annualYear = null, Tt05Period? sourcePeriod = null, string? part = null,
            Func<Tt05Explanation, Tt05Pair>? pair = null)
        {
            if (!Coverage.ContainsKey(code)) return;
            var k = (code, part, sheet, period, unit);
            if (!map.TryGetValue(k, out var entry))
                map[k] = entry = new(code, rules.Rule(code)!.Level, sheet, period, unit?.Display, new List<string>()) { Part = part, AnnualYear = annualYear, SourcePeriod = sourcePeriod, IsFacility = unit?.Facility is not null, Shown = workbook.Sheet(sheet)?.Shown ?? sheet };
            if (cell is not null && !entry.Cells.Contains(cell)) ((List<string>)entry.Cells).Add(cell);
            entry.Details.Add(cell is null ? detail : cell + " · " + detail);
            if (pair is not null) entry.Pairs.Add(pair(words[code]));
            if (files is not null) entry.Sources.UnionWith(files);
        }
        public IReadOnlyList<Tt05Finding> List() => map.Values.ToList();
    }
}
