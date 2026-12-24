using Head.Engine.Geo;

namespace Head.Engine.Tt05;

/// <summary>Kỳ tính số: từ quý <see cref="From"/> đến quý <see cref="To"/> của một năm.</summary>
public readonly record struct Tt05Span(int Year, int From, int To)
{
    public static Tt05Span OfQuarter(int year, int quarter) => new(year, quarter, quarter);

    /// <summary>Kỳ cộng dồn từ đầu năm: 2 (6 tháng), 3 (9 tháng) hoặc 4 quý (cả năm).</summary>
    public static Tt05Span FromStart(int year, int quarters) => new(year, 1, quarters);

    /// <summary>Kỳ theo mã của bộ chọn: "1"–"4" là quý; "6", "9", "12" là số tháng từ đầu năm.</summary>
    public static Tt05Span? Parse(int year, string? code) => code switch
    {
        "1" or "2" or "3" or "4" => OfQuarter(year, code[0] - '0'),
        "6" => FromStart(year, 2),
        "9" => FromStart(year, 3),
        "12" => FromStart(year, 4),
        _ => null,
    };

    public bool Single => From == To;

    public Tt05Span LastYear => this with { Year = Year - 1 };

    public bool IsYear => From == 1 && To == 4;

    /// <summary>Bản tự sinh in cả <see cref="LastYear"/> nên gọi mãi không dừng.</summary>
    public override string ToString() => $"{Year} Q{From}-Q{To}";

    public Tt05Period End => new(Year, To);

    public IEnumerable<Tt05Period> Quarters
    {
        get
        {
            for (var q = From; q <= To; q++) yield return new(Year, q);
        }
    }

    public string Label => (From, To) switch
    {
        (1, 2) => $"6 tháng đầu năm {Year}",
        (1, 3) => $"9 tháng năm {Year}",
        (1, 4) => $"Cả năm {Year}",
        _ => string.Join(", ", Quarters.Select(p => $"Quý {p.Quarter}")) + $" năm {Year}",
    };
}

/// <summary>
/// Số liệu quý của mọi tệp, tra theo đơn vị hiện nay (G05). Tỉnh luôn lấy dòng tỉnh, không cộng cơ sở. Kỳ chỉ có số của các tỉnh
/// trước sáp nhập thì lấy đủ các tỉnh đó; có dòng tỉnh hiện nay thì chỉ dùng dòng này. Cùng đơn vị, cùng kỳ ở nhiều tệp thì dùng tệp
/// nạp sau (CH-T7).
/// </summary>
public sealed class Tt05Series
{
    private readonly List<Tt05Index> newest;
    private readonly Dictionary<(string Sheet, Tt05Period Period, Tt05UnitKey Unit), Lookup> cache = [];
    private readonly Lock gate = new();

    public Tt05Series(IReadOnlyList<Tt05Source> sources)
    {
        newest = sources.OrderByDescending(s => s.Id).Select(s => new Tt05Index(s, read: true)).ToList();
        Periods = sources.SelectMany(s => s.Workbook.Sheets).SelectMany(s => s.Blocks).Select(b => b.Period).OfType<Tt05Period>().Distinct().Order().ToList();
    }

    public IReadOnlyList<Tt05Period> Periods { get; }

    /// <summary>Các dòng tạo nên số của đơn vị (nhiều dòng khi cộng các tỉnh cũ); null kèm lý do khi không lấy được.</summary>
    internal sealed record Lookup(IReadOnlyList<Tt05Row>? Rows, string? Reason = null, bool BoundaryUnclear = false);

    /// <summary>Cơ sở của một tỉnh hiện nay có trong các tệp liệt kê, gồm cơ sở ghi dưới tên tỉnh cũ.</summary>
    public IReadOnlyList<Tt05UnitKey> Facilities(string province)
    {
        var keys = ProvinceKeys(province);
        return newest.AsEnumerable().Reverse().SelectMany(i => i.Units()).Where(u => u.Facility is not null && keys.Contains(u.Province))
            .Select(u => u.Facility!).Distinct(StringComparer.Ordinal).Select(f => new Tt05UnitKey(province, f)).ToList();
    }

    /// <summary>Đơn vị có dòng số liệu của một biểu ở một quý.</summary>
    public bool Has(Tt05UnitKey unit, Tt05Period period, string sheet) => Lines(unit, period, sheet).Rows is not null;

    /// <summary>Tên các tệp có số của những quý này, theo thứ tự nạp.</summary>
    public IReadOnlyList<string> Files(IEnumerable<Tt05Period> periods) => newest.AsEnumerable().Reverse()
        .Where(i => periods.Any(i.Has)).Select(i => i.Source.FileName).Distinct(StringComparer.Ordinal).ToList();

    /// <summary>Tệp nạp sau cùng có dòng này, tức tệp đang được dùng số.</summary>
    internal long? Holder(string sheet, Tt05Period period, Tt05UnitKey unit) =>
        newest.FirstOrDefault(i => i.Get(sheet, period)?.Rows.ContainsKey(unit) == true)?.Source.Id;

    /// <summary>Giá trị một cột ở một quý; ô trống, thiếu dòng hoặc ô không phải số thì null.</summary>
    public double? Value(Tt05UnitKey unit, Tt05Period period, string column) => Sum(Rows(unit, period, column).Rows, Col(column));

    internal static int Col(string column) => Tt05Catalog.Default.Column(column).Col;

    internal static double? Sum(IReadOnlyList<Tt05Row>? rows, int col)
    {
        if (rows is null) return null;
        double sum = 0;
        foreach (var row in rows)
        {
            if (row.Numbers[col] is not { } n) return null;
            sum += n;
        }

        return sum;
    }

    internal Lookup Rows(Tt05UnitKey unit, Tt05Period period, string column) => Lines(unit, period, Tt05Catalog.Default.Column(column).Sheet);

    private Lookup Lines(Tt05UnitKey unit, Tt05Period period, string sheet)
    {
        var key = (sheet, period, unit);
        lock (gate)
        {
            return cache.TryGetValue(key, out var found) ? found : cache[key] = Find(newest, sheet, period, unit);
        }
    }

    internal static Lookup Find(IReadOnlyList<Tt05Index> newest, string sheet, Tt05Period period, Tt05UnitKey unit)
    {
        var slices = newest.Select(i => i.Get(sheet, period)).OfType<Tt05Index.Slice>().ToList();
        var parts = Tt05Index.Components(unit.Province);
        if (unit.Facility is { } facility)
        {
            foreach (var slice in slices)
            {
                var hits = ProvinceKeys(unit.Province).Select(p => new Tt05UnitKey(p, facility)).Where(slice.Rows.ContainsKey).ToList();
                if (hits.Count > 0) return hits.Count == 1 && slice.Rows[hits[0]] is { } row ? new([row]) : new(null, Tt05Index.Duplicate);
            }

            return new(null);
        }

        var whole = new Tt05UnitKey(Tt05Index.Province(unit.Province), null);
        foreach (var slice in slices)
        {
            if (!slice.Areas.TryGetValue(whole, out var area) || (parts.Length > 1 && area == Tt05Index.Geography.Former)) continue;
            return slice.Rows[whole] is { } row
                ? new([row], BoundaryUnclear: parts.Length > 1 && area == Tt05Index.Geography.Unknown)
                : new(null, Tt05Index.Duplicate);
        }

        if (parts.Length < 2) return new(null);
        var rows = new List<Tt05Row>();
        var missing = 0;
        foreach (var part in parts)
        {
            var component = new Tt05UnitKey(part, null);
            if (slices.FirstOrDefault(s => s.Areas.GetValueOrDefault(component) == Tt05Index.Geography.Former) is not { } holder) missing++;
            else if (holder.Rows[component] is { } row) rows.Add(row);
            else return new(null, Tt05Index.Duplicate);
        }

        return missing == 0 ? new(rows) : new(null, missing == parts.Length ? null : $"thiếu số của {missing} trong {parts.Length} tỉnh trước sáp nhập");
    }

    private static HashSet<string> ProvinceKeys(string province) => [Tt05Index.Province(province), .. Tt05Index.Components(province)];

    /// <summary>Các tỉnh hiện nay, theo danh mục hành chính.</summary>
    public static IReadOnlyList<Tt05UnitKey> AllProvinces { get; } =
        AreaCatalog.Default.Provinces.Select(p => new Tt05UnitKey(Head.Engine.Text.TextNormalizer.StripProvincePrefix(p.Name), null)).ToList();
}
