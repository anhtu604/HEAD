using System.Collections.Concurrent;
using System.Globalization;
using System.Text.Json;

namespace Head.Engine.Tt05;

/// <summary>Lời giải thích chỉ số, cùng kiểu trình bày với <see cref="Tt05Explanation"/> của quy tắc kiểm tra.</summary>
public sealed record Tt05IndicatorExplanation(string Name, string About, string Formula, string Source, string Example, string Note);

/// <summary>Một nhóm của chỉ số. Mục "4.65" là cột mẫu; "ext:…" là số ngoài tệp quý (ước tính, HIV INFO, dân số).</summary>
public sealed record Tt05Variant(string Id, string Label, IReadOnlyList<string> Num, IReadOnlyList<string> Den);

/// <param name="WordOnly">Chỉ dùng trong báo cáo Word tuyến Tỉnh, không đưa lên màn hình (QĐ-T61).</param>
/// <param name="Window">Số quý liên tiếp phải đủ ở tử số (CS-07); 0 là theo kỳ đang chọn.</param>
/// <param name="Capped">Giới hạn tử số theo mẫu số ở từng tỉnh, từng quý trước khi cộng (QĐ-T57).</param>
public sealed record Tt05Indicator(
    string Id, string Code, string Topic, bool Percent, double? Target, bool YearOnly, bool ProvinceOnly, bool WordOnly, bool Capped, int Window,
    Tt05IndicatorExplanation Explanation, double ExampleNum, double ExampleDen, string Over100, IReadOnlyList<Tt05Variant> Variants)
{
    /// <summary>Trên 100% là số sai, không phải tình huống có thể xảy ra (tử số là một phần của mẫu số).</summary>
    public bool Over100Error { get; init; }

    public Tt05Variant Variant(string? id) => Variants.First(v => v.Id == (id ?? "all"));
}

public sealed class Tt05IndicatorSet
{
    private static readonly Lazy<Tt05IndicatorSet> Embedded = new(Load);

    private Tt05IndicatorSet(string version, IReadOnlyList<Tt05Indicator> indicators) => (Version, Indicators) = (version, indicators);

    public static Tt05IndicatorSet Default => Embedded.Value;

    public string Version { get; }

    public IReadOnlyList<Tt05Indicator> Indicators { get; }

    public IEnumerable<Tt05Indicator> OnScreen => Indicators.Where(i => !i.WordOnly);

    public Tt05Indicator this[string id] => Indicators.First(i => i.Id == id);

    private static Tt05IndicatorSet Load()
    {
        using var stream = Tt05Catalog.Resource("tt05-indicators.json");
        using var doc = JsonDocument.Parse(stream);
        static bool Flag(JsonElement e, string name) => e.TryGetProperty(name, out var v) && v.GetBoolean();
        static List<string> Strings(JsonElement e) => e.EnumerateArray().Select(x => x.GetString()!).ToList();
        return new(doc.RootElement.GetProperty("version").GetString()!, doc.RootElement.GetProperty("indicators").EnumerateArray().Select(i =>
        {
            string Get(string name) => i.GetProperty(name).GetString()!;
            string Explain(string name) => i.GetProperty("explain").GetProperty(name).GetString()!;
            return new Tt05Indicator(Get("id"), Get("code"), Get("topic"), Get("unit") == "percent",
                i.TryGetProperty("target", out var t) ? t.GetDouble() : null, Flag(i, "yearOnly"), Flag(i, "provinceOnly"), Flag(i, "wordOnly"),
                Flag(i, "capped"), i.TryGetProperty("window", out var w) ? w.GetInt32() : 0,
                new(Explain("name"), Explain("about"), Explain("formula"), Explain("source"), Explain("example"), Explain("note")),
                i.GetProperty("exampleNumbers")[0].GetDouble(), i.GetProperty("exampleNumbers")[1].GetDouble(), Get("over100"),
                i.GetProperty("variants").EnumerateArray().Select(v => new Tt05Variant(
                    v.GetProperty("id").GetString()!, v.GetProperty("label").GetString()!, Strings(v.GetProperty("num")), Strings(v.GetProperty("den")))).ToList())
            { Over100Error = Flag(i, "over100Error") };
        }).ToList());
    }
}

/// <summary>Đơn vị không được đưa vào phép tính và lý do.</summary>
public enum Tt05Exclusion
{
    /// <summary>Không có số nào.</summary>
    NoData,

    /// <summary>Chỉ có tử số.</summary>
    OnlyNumerator,

    /// <summary>Chỉ có mẫu số.</summary>
    OnlyDenominator,

    /// <summary>Có số ở quý khác nhưng thiếu quý phải dùng.</summary>
    MissingQuarter,
}

/// <summary>
/// Kết quả một phép tính, đủ để giải thích con số: kỳ, quý đã dùng, tử số, mẫu số, đơn vị có số và đơn vị bị bỏ ra.
/// Số lượng thì <see cref="Den"/> là null và <see cref="Value"/> bằng <see cref="Num"/>.
/// </summary>
public sealed record Tt05Result
{
    public double? Value { get; init; }
    public double? Num { get; init; }
    public double? Den { get; init; }

    /// <summary>Các quý đã cộng, hoặc quý được lấy số.</summary>
    public IReadOnlyList<Tt05Period> Quarters { get; init; } = [];

    /// <summary>Quý cần cho kỳ này nhưng không đơn vị nào có số.</summary>
    public IReadOnlyList<Tt05Period> MissingQuarters { get; init; } = [];

    /// <summary>Đơn vị được tính nhưng thiếu một số quý.</summary>
    public IReadOnlyDictionary<Tt05UnitKey, IReadOnlyList<Tt05Period>> PartialUnits { get; init; } = new Dictionary<Tt05UnitKey, IReadOnlyList<Tt05Period>>();

    /// <summary>Vì sao thiếu số ngoài tệp quý, theo đơn vị bị bỏ ra.</summary>
    public IReadOnlyDictionary<Tt05UnitKey, string> OutsideReasons { get; init; } = new Dictionary<Tt05UnitKey, string>();

    public IReadOnlyDictionary<Tt05UnitKey, Tt05Exclusion> Excluded { get; init; } = new Dictionary<Tt05UnitKey, Tt05Exclusion>();
    public int UnitsUsed { get; init; }
    public int UnitsTotal { get; init; }

    /// <summary>Tên kỳ hiển thị. Chỉ ghi "6 tháng", "9 tháng", "Cả năm" khi đủ quý ở mọi đơn vị được tính.</summary>
    public string PeriodLabel { get; init; } = "";

    public bool Complete { get; init; }

    /// <summary>Vì sao không có <see cref="Value"/>.</summary>
    public string? Reason { get; init; }

    public IReadOnlyList<string> Notes { get; init; } = [];

    /// <summary>Có dùng số ước tính nhập tay: ngày nhập và nguồn, hoặc số tỉnh khi cộng nhiều tỉnh (QĐ-T63).</summary>
    public string? Typed { get; init; }

    /// <summary>Tỷ lệ có mẫu số dưới 20 (QĐ-T55).</summary>
    public bool SmallDenominator => Den is < 20;

    public int OneSided => Excluded.Values.Count(e => e is Tt05Exclusion.OnlyNumerator or Tt05Exclusion.OnlyDenominator);
}

/// <summary>Chênh lệch với kỳ khác. Tỷ lệ phần trăm: <see cref="Change"/> là hiệu hai tỷ lệ (nhân 100 thành điểm phần trăm).</summary>
public sealed record Tt05Change(double? Change, double? Relative, string? Reason, Tt05Result Other);

/// <summary>Số ngoài tệp quý theo khóa, đơn vị và quý lấy số; không có thì kèm lý do.</summary>
public delegate Tt05Figure Tt05External(string key, Tt05UnitKey unit, Tt05Period period);

/// <summary>
/// Tính số liệu và chỉ số TT05 (G05, G07). Màn hình, Word, Excel và PowerPoint cùng dùng kết quả của lớp này. Mỗi đơn vị chỉ dùng
/// các quý có đủ mọi số của phép tính. Cộng tử số, cộng mẫu số rồi mới chia.
/// </summary>
public sealed class Tt05Analytics(Tt05Series series, Tt05External? external = null)
{
    private const string External = "ext:";
    public const string NoValue = "Chưa có số";

    // Bảng 5 quý và xu hướng 6 quý của các kỳ gần nhau chồng lên nhau, nên nhớ kết quả của vùng nhiều đơn vị. Nguồn không đổi trong đời
    // đối tượng này: nạp tệp, đổi dân số hay khóa phiên đều dựng đối tượng mới.
    private readonly ConcurrentDictionary<(string Id, string? Variant, Tt05Span Span, string Units), Tt05Result> known = new();

    private Tt05Result Remember(string id, string? variant, Tt05Span span, IReadOnlyList<Tt05UnitKey> units, Func<Tt05Result> run) =>
        units.Count < 2 ? run() : known.GetOrAdd((id, variant, span, string.Join('\n', units.Select(u => u.Province + "\t" + u.Facility))), _ => run());

    public Tt05Series Series => series;

    /// <summary>Số của một cột ở một kỳ, cho một hay nhiều đơn vị.</summary>
    public Tt05Result Measure(string column, Tt05Span span, IReadOnlyList<Tt05UnitKey> units) =>
        Remember(column, null, span, units, () => Run([Term(column)], [], span, units, capped: false, window: 0));

    public Tt05Result Indicator(string id, Tt05Span span, IReadOnlyList<Tt05UnitKey> units, string? variant = null) =>
        Remember(id, variant, span, units, () => Evaluate(id, span, units, variant));

    /// <summary>
    /// Chỉ số trên các quý liên tiếp gần nhất, kể cả qua năm: cộng tử số, cộng mẫu số của mọi quý rồi mới chia. Đơn vị phải có đủ các quý.
    /// Chỉ dùng cho chỉ số cộng dồn theo quý.
    /// </summary>
    public Tt05Result LastQuarters(string id, Tt05Period end, int count, IReadOnlyList<Tt05UnitKey> units, string? variant = null)
    {
        var v = Tt05IndicatorSet.Default[id].Variant(variant);
        List<TermInfo> num = [.. v.Num.Select(Term)], den = [.. v.Den.Select(Term)];
        return num.Concat(den).Any(t => t.Outside || t.Kind != Tt05Accumulation.Sum)
            ? throw new ArgumentException($"{id} không cộng được qua các quý.", nameof(id))
            : Run(num, den, Tt05Span.OfQuarter(end.Year, end.Quarter), units, capped: false, count);
    }

    private Tt05Result Evaluate(string id, Tt05Span span, IReadOnlyList<Tt05UnitKey> units, string? variant)
    {
        var indicator = Tt05IndicatorSet.Default[id];
        var v = indicator.Variant(variant);
        string? refused = indicator.YearOnly && !span.IsYear ? "Chỉ tính theo năm"
            : indicator.ProvinceOnly && units.Any(u => u.Facility is not null) ? "Chỉ tính theo tỉnh" : null;
        if (refused is not null) return new() { Reason = refused, PeriodLabel = span.Label, UnitsTotal = units.Count };
        var result = Run(v.Num.Select(Term).ToList(), v.Den.Select(Term).ToList(), span, units, indicator.Capped, indicator.Window, indicator.YearOnly);
        return result.Value > 1 && indicator.Percent && indicator.Over100.Length > 0
            ? result with { Notes = [.. result.Notes, "Trên 100%. " + indicator.Over100] }
            : result;
    }

    /// <summary>CS-14: kết quả so với chỉ tiêu năm.</summary>
    public static Tt05Result Progress(Tt05Result result, double? target) => result with
    {
        Num = result.Value,
        Den = target,
        Value = result.Value is { } v && target is > 0 ? v / target : null,
        Reason = result.Value is null ? result.Reason ?? NoValue : target is null ? "Chưa có chỉ tiêu" : target <= 0 ? "Chỉ tiêu bằng 0" : null,
    };

    /// <summary>So hai kết quả cùng loại. Chỉ so khi cùng số quý và cùng danh sách đơn vị.</summary>
    public static Tt05Change Compare(Tt05Result now, Tt05Result before)
    {
        string? reason = now.Value is null || before.Value is null ? NoValue
            : !now.Complete || !before.Complete ? "Một trong hai kỳ chưa đủ quý"
            : now.UnitsUsed != before.UnitsUsed || !now.Excluded.Keys.ToHashSet().SetEquals(before.Excluded.Keys) ? "Hai kỳ không cùng danh sách đơn vị có số"
            : null;
        if (reason is not null) return new(null, null, reason, before);
        var change = now.Value!.Value - before.Value!.Value;
        return new(change, before.Value > 0 ? change / before.Value : null, null, before);
    }

    private readonly record struct TermInfo(string Key, Tt05Accumulation Kind, int Col, bool Outside);

    private static TermInfo Term(string key)
    {
        if (key.StartsWith(External, StringComparison.Ordinal)) return new(key[External.Length..], Tt05Accumulation.None, 0, true);
        var column = Tt05Catalog.Default.Column(key);
        return column.Accumulation == Tt05Accumulation.None
            ? throw new ArgumentException($"Cột {key} là tiêu đề nhóm, không phải số liệu (QĐ-T24).", nameof(key))
            : new(key, column.Accumulation, column.Col, false);
    }

    private double? Cell(IReadOnlyList<TermInfo> terms, Tt05UnitKey unit, Tt05Period period)
    {
        double sum = 0;
        foreach (var t in terms)
        {
            var value = t.Outside ? external?.Invoke(t.Key, unit, period).Value : Tt05Series.Sum(series.Rows(unit, period, t.Key).Rows, t.Col);
            if (value is not { } n) return null;
            sum += n;
        }

        return sum;
    }

    /// <summary>Giới hạn ở từng dòng tỉnh như trong báo cáo, kể cả tỉnh trước sáp nhập.</summary>
    private double? CappedCell(TermInfo num, TermInfo den, Tt05UnitKey unit, Tt05Period period)
    {
        var rows = series.Rows(unit, period, num.Key).Rows;
        if (rows is null) return null;
        double sum = 0;
        foreach (var row in rows)
        {
            if (row.Numbers[num.Col] is not { } a || row.Numbers[den.Col] is not { } b) return null;
            sum += Math.Min(a, b);
        }

        return sum;
    }

    private Tt05Result Run(IReadOnlyList<TermInfo> num, IReadOnlyList<TermInfo> den, Tt05Span span, IReadOnlyList<Tt05UnitKey> units, bool capped, int window, bool endOnly = false)
    {
        var ratio = den.Count > 0;
        var quarters = window > 0 ? Enumerable.Range(0, window).Select(i => span.End.Back(window - 1 - i)).ToList() : span.Quarters.ToList();
        var kinds = num.Concat(den).Where(t => !t.Outside).Select(t => t.Kind).ToHashSet();

        // Tử số, mẫu số của từng đơn vị ở từng quý.
        var table = units.Select(u => (Unit: u, Cells: quarters.Select(q => (Num: Cell(num, u, q), Den: ratio ? Cell(den, u, q) : 0)).ToArray())).ToList();
        if (capped)
        {
            table = table.Select(t => (t.Unit, t.Cells.Select((c, i) => (c.Num is null || c.Den is null ? c.Num : CappedCell(num[0], den[0], t.Unit, quarters[i]), c.Den)).ToArray())).ToList();
        }

        // Cửa sổ 4 quý: mẫu số lấy ở quý cuối thì các quý trước không cần có. Mẫu số cộng dồn thì cần đủ.
        var denLast = window > 0 && ratio && den[0].Kind == Tt05Accumulation.Latest;
        bool Full((double? Num, double? Den)[] cells, int i) => cells[i].Num is not null && (cells[i].Den is not null || (denLast && i < quarters.Count - 1));
        var any = Enumerable.Range(0, quarters.Count).Where(i => table.Any(t => Full(t.Cells, i))).ToList();
        var last = window > 0 || endOnly ? quarters.Count - 1 : any.Count > 0 ? any[^1] : -1;
        var first = any.Count > 0 ? any[0] : -1;
        var needLast = kinds.Contains(Tt05Accumulation.Latest);
        var needFirst = kinds.Contains(Tt05Accumulation.First);
        var summed = kinds.Contains(Tt05Accumulation.Sum);

        // Quý phải có số: mọi quý nếu có số cộng dồn; nếu không thì quý đầu hoặc quý cuối của kỳ.
        var needed = Enumerable.Range(0, quarters.Count).Where(i => summed || (needLast && i == quarters.Count - 1) || (needFirst && i == 0)).ToList();

        double a = 0, b = 0;
        var used = new SortedSet<int>();
        var outside = num.Concat(den).Where(t => t.Outside).ToList();
        var outsideReasons = new Dictionary<Tt05UnitKey, string>();
        var outsideNotes = new List<string>();
        var typed = new List<string>();
        var excluded = new Dictionary<Tt05UnitKey, Tt05Exclusion>();
        var partial = new Dictionary<Tt05UnitKey, IReadOnlyList<Tt05Period>>();
        foreach (var (unit, cells) in table)
        {
            var have = Enumerable.Range(0, quarters.Count).Where(i => Full(cells, i)).ToList();
            if (have.Count == 0 || (needLast && !have.Contains(last)) || (needFirst && !have.Contains(first)) || (window > 0 && have.Count < quarters.Count))
            {
                var hasNum = cells.Any(c => c.Num is not null);
                var hasDen = ratio && cells.Any(c => c.Den is not null);
                excluded[unit] = have.Count > 0 || (hasNum && (hasDen || !ratio)) ? Tt05Exclusion.MissingQuarter
                    : hasNum ? Tt05Exclusion.OnlyNumerator
                    : hasDen ? Tt05Exclusion.OnlyDenominator : Tt05Exclusion.NoData;
                if (outside.Select(t => external?.Invoke(t.Key, unit, quarters[last >= 0 ? last : quarters.Count - 1]).Reason).FirstOrDefault(r => r is not null) is { } why) outsideReasons[unit] = why;
                continue;
            }

            a += Total(num, i => cells[i].Num!.Value);
            if (ratio) b += Total(den, i => cells[i].Den!.Value);
            var lacking = needed.Where(i => any.Contains(i) && !have.Contains(i)).Select(i => quarters[i]).ToList();
            if (lacking.Count > 0) partial[unit] = lacking;
            foreach (var i in summed ? have : have.Where(i => (needLast && i == last) || (needFirst && i == first))) used.Add(i);

            var figures = outside.Select(t => external?.Invoke(t.Key, unit, quarters[have[^1]]) ?? default).ToList();
            outsideNotes.AddRange(figures.Where(f => !f.Typed).Select(f => f.Note).OfType<string>());
            if (figures.Find(f => f.Typed).Note is { } own) typed.Add(own);

            // Các mục cùng một vế có cùng cách cộng dồn (kiểm thử giữ điều này).
            double Total(IReadOnlyList<TermInfo> side, Func<int, double> at) => side[0] switch
            {
                { Outside: true } => at(have[^1]),
                { Kind: Tt05Accumulation.Latest } => at(last),
                { Kind: Tt05Accumulation.First } => at(first),
                _ => have.Sum(at),
            };
        }

        var count = units.Count - excluded.Count;
        var missing = needed.Where(i => !any.Contains(i)).Select(i => quarters[i]).ToList();
        var complete = count > 0 && missing.Count == 0 && partial.Count == 0;
        string? reason = count == 0 ? (missing.Count > 0 && excluded.Values.Contains(Tt05Exclusion.MissingQuarter)
                ? "Chưa đủ quý để tính" : excluded.Values.Any(e => e is Tt05Exclusion.OnlyNumerator)
                    ? outsideReasons.Values.Distinct().ToList() is [var only] ? only : "Chưa có mẫu số"
                : excluded.Values.Contains(Tt05Exclusion.MissingQuarter) ? "Chưa đủ quý để tính" : NoValue)
            : ratio && b <= 0 ? "Mẫu số bằng 0" : null;
        var notes = missing.Select(p => $"Thiếu kỳ báo cáo Quý {p.Quarter} năm {p.Year}").ToList();
        if (partial.Count > 0) notes.Add(units.Count == 1 ? "" : $"{partial.Count} đơn vị thiếu một số quý");
        var oneSided = excluded.Values.Count(e => e is Tt05Exclusion.OnlyNumerator or Tt05Exclusion.OnlyDenominator);
        if (oneSided > 0 && units.Count > 1) notes.Add($"{oneSided} đơn vị chỉ có tử số hoặc mẫu số, không đưa vào tỷ lệ");
        if (count > 0) notes.AddRange(outsideReasons.Where(r => excluded[r.Key] == Tt05Exclusion.OnlyNumerator).Select(r => r.Value).Distinct().Order(StringComparer.Ordinal));
        notes.AddRange(outsideNotes.Distinct());
        var byHand = typed.Count == 0 ? null : units.Count == 1 ? typed[0] : $"Có {typed.Count} tỉnh dùng số nhập tay";
        if (byHand is not null) notes.Add(byHand);
        notes.AddRange(Geography(num.Concat(den).Where(t => !t.Outside).ToList(), units, quarters));
        return new()
        {
            Num = count > 0 ? a : null,
            Den = ratio && count > 0 ? b : null,
            Value = reason is not null ? null : ratio ? a / b : a,
            Quarters = used.Select(i => quarters[i]).ToList(),
            MissingQuarters = missing,
            PartialUnits = partial,
            Excluded = excluded,
            OutsideReasons = outsideReasons,
            UnitsUsed = count,
            UnitsTotal = units.Count,
            Complete = complete,
            PeriodLabel = window > 0 ? $"{window} quý đến {Name(span.End)}" : complete || count == 0 ? span.Label : Names(used.Select(i => quarters[i])),
            Reason = reason,
            Notes = notes.Where(n => n.Length > 0).ToList(),
            Typed = byHand,
        };
    }

    private IEnumerable<string> Geography(IReadOnlyList<TermInfo> terms, IReadOnlyList<Tt05UnitKey> units, IReadOnlyList<Tt05Period> quarters)
    {
        var sheets = terms.DistinctBy(t => t.Key.Split('.')[0]).ToList();
        var lookups = (from u in units from q in quarters from t in sheets select series.Rows(u, q, t.Key)).ToList();
        if (lookups.Any(l => l.Rows is { Count: > 1 })) yield return "Có quý cộng từ số của các tỉnh trước sáp nhập";
        if (lookups.Any(l => l.BoundaryUnclear)) yield return "Chưa rõ số của một số quý theo địa giới trước hay sau sáp nhập";
        foreach (var r in lookups.Select(l => l.Reason).OfType<string>().Distinct().Order(StringComparer.Ordinal))
            yield return "Có quý không dùng được: " + r;
    }

    private static string Name(Tt05Period p) => $"Quý {p.Quarter} năm {p.Year.ToString(CultureInfo.InvariantCulture)}";

    private static string Names(IEnumerable<Tt05Period> quarters) =>
        string.Join(", ", quarters.GroupBy(q => q.Year).Select(g => string.Join(", ", g.Select(q => $"Quý {q.Quarter}")) + $" năm {g.Key}"));
}
