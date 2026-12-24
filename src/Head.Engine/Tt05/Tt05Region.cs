using Head.Domain.Js;
using Head.Engine.Epi;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Tiers;

namespace Head.Engine.Tt05;

/// <summary>Một tỉnh của báo cáo Viện hoặc Trung ương.</summary>
/// <param name="Name">Tên in trong báo cáo, cũng là tên tra tệp TT05.</param>
/// <param name="Official">Tên và mã ghi trong danh mục tuyến, để lọc danh sách ca giống tuyến Tỉnh.</param>
public sealed record Tt05RegionProvince(string Name, string Official, string Code);

/// <summary>Một Viện trong báo cáo Trung ương.</summary>
public sealed record Tt05RegionGroup(string Name, IReadOnlyList<string> Provinces);

/// <summary>
/// Đầu vào của báo cáo Viện và Trung ương (4a): địa bàn, kỳ, ba nguồn độc lập. Nguồn nào chưa có thì null hoặc rỗng.
/// </summary>
public sealed record Tt05RegionInput
{
    /// <summary>Các tỉnh theo thứ tự danh mục. Thứ tự này cũng dùng để xếp hai tỉnh có tỷ lệ bằng nhau.</summary>
    public required IReadOnlyList<Tt05RegionProvince> Provinces { get; init; }

    /// <summary>Các Viện, chỉ có ở báo cáo Trung ương.</summary>
    public IReadOnlyList<Tt05RegionGroup> Groups { get; init; } = [];

    public required Tt05Span Now { get; init; }

    /// <summary>Ngày chốt HIV INFO.</summary>
    public required DateOnly Cut { get; init; }

    public required Tt05Analytics Quarterly { get; init; }

    /// <summary>Danh sách ca của cả địa bàn, đã gộp trùng; null khi chưa có HIV INFO dùng được cho kỳ này.</summary>
    public (EpiAggregator Aggregator, IReadOnlyList<CaseRecord> People)? Hiv { get; init; }

    /// <summary>Số người nhiễm ước tính đã lưu của từng tỉnh.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<PlhivEstimate>> Plhiv { get; init; } = new Dictionary<string, IReadOnlyList<PlhivEstimate>>();

    public Tt05Flags? Flags { get; init; }

    /// <summary>Quy tắc người dùng đã tắt hiển thị: không đếm.</summary>
    public IReadOnlySet<string> Hidden { get; init; } = new HashSet<string>();

    /// <summary>Bộ quy tắc đã dùng để có <see cref="Flags"/>; báo cáo nêu các ngưỡng khác mặc định (QĐ-T82).</summary>
    public Tt05RuleSet Rules { get; init; } = Tt05RuleSet.Default;

    /// <summary>Ngưỡng đã lưu trên máy bị hỏng nên đang dùng mặc định; không có thì rỗng.</summary>
    public IReadOnlyList<string> RuleProblems { get; init; } = [];

    /// <summary>
    /// Đầu vào của báo cáo một tỉnh, để Excel và PowerPoint tuyến Tỉnh dùng đúng phép tính của Viện và Trung ương trên một tỉnh.
    /// </summary>
    public static Tt05RegionInput Of(Tt05ProvinceInput p, string official, string code) => new()
    {
        Provinces = [new(p.Key, official, code)], Now = p.Now, Cut = p.Cut, Quarterly = p.Quarterly, Hiv = p.Hiv is { } h ? (h.Aggregator, h.People) : null,
        Plhiv = new Dictionary<string, IReadOnlyList<PlhivEstimate>>(StringComparer.Ordinal) { [p.Key] = p.Plhiv },
    };
}

/// <summary>Các số của báo cáo Viện và Trung ương.</summary>
public enum Tt05RegionMetric
{
    /// <summary>Người mới phát hiện HIV (HIV INFO).</summary>
    NewCases,
    Tests,
    Methadone,
    PrepEver,
    ArvStart,
    Arv,

    /// <summary>95 thứ nhất: người còn sống / số người nhiễm ước tính.</summary>
    Known,

    /// <summary>95 thứ hai: đang điều trị ARV / người còn sống.</summary>
    OnArv,

    /// <summary>Tải lượng dưới 1.000 bản sao/ml (CS-06), cũng là 95 thứ ba.</summary>
    LowViral,

    /// <summary>Độ phủ tải lượng (CS-07).</summary>
    ViralCoverage,

    /// <summary>Mới ARV được điều trị lao tiềm ẩn (CS-08).</summary>
    LatentTb,

    /// <summary>Trẻ được dự phòng ARV (CS-09a).</summary>
    Babies,

    /// <summary>Còn dùng PrEP cuối kỳ (CS-10).</summary>
    PrepKept,
}

/// <summary>Số của một tỉnh.</summary>
/// <param name="Den">Mẫu số; số lượng thì null.</param>
/// <param name="Missing">Quý trong kỳ không có số cho phép tính này.</param>
public sealed record Tt05RegionCell(double? Num, double? Den, IReadOnlyList<Tt05Period> Missing)
{
    public bool Has => Num is not null;

    /// <summary>Có số nhưng mới cộng một phần các quý trong kỳ: ghi kèm dấu (*).</summary>
    public bool Partial => Has && Missing.Count > 0;

    /// <summary>Đủ số theo cách tính của chỉ số này.</summary>
    public bool Full => Has && Missing.Count == 0;

    public double? Ratio => Tt05RegionFigures.Ratio(Num, Den);
}

/// <summary>Số gộp của nhiều tỉnh: tổng tử số và tổng mẫu số của các tỉnh đã có.</summary>
/// <param name="Used">Số tỉnh đã cộng.</param>
/// <param name="Full">Số tỉnh có đủ số.</param>
/// <param name="Count">Số tỉnh của địa bàn.</param>
public sealed record Tt05RegionTotal(double? Num, double? Den, int Used, int Full, int Count)
{
    public bool Has => Num is not null;
    public bool Partial => Has && Full < Count;
    public double? Ratio => Tt05RegionFigures.Ratio(Num, Den);
}

/// <summary>Năm quý đến hết kỳ báo cáo của một hoặc vài số, trên cùng một nhóm tỉnh.</summary>
/// <param name="Provinces">Số tỉnh đã cộng; 0 thì không có số.</param>
public sealed record Tt05FiveQuarters(IReadOnlyList<Tt05Period> Quarters, IReadOnlyList<double[]> Series, int Provinces)
{
    /// <summary>Quý cuối so với cùng quý năm trước: 1 là tăng, −1 là giảm, 0 là không đổi; chưa có số thì null.</summary>
    public int? Trend(int series) => Provinces == 0 ? null : Math.Sign(Series[series][^1] - Series[series][0]);
}

/// <summary>So cùng kỳ năm trước, chỉ trên các tỉnh đủ số ở cả hai kỳ.</summary>
/// <param name="Percent">Tăng (dương) hoặc giảm (âm) bao nhiêu phần trăm; kỳ trước bằng 0 hoặc không có tỉnh nào thì null.</param>
public sealed record Tt05RegionChange(double? Now, double? Before, int Provinces, decimal? Percent)
{
    /// <summary>Phần tăng giảm chưa làm tròn, để ghi vào Excel.</summary>
    public double? Ratio => Percent is null ? null : (Now - Before) / Before;
}

public sealed record Tt05RankRow(int Order, string Province, double Num, double Den)
{
    public double Ratio => Num / Den;
}

/// <summary>Một dòng số theo quý: một số đếm của biểu, hoặc tổng vài cột.</summary>
public sealed record Tt05QuarterSeries(string Name, IReadOnlyList<string> Columns);

/// <param name="Reason">Vì sao không xếp, ví dụ "thiếu quý II/2026".</param>
public sealed record Tt05RankSkip(string Province, Tt05RegionCell Cell, string Reason);

/// <summary>Thứ tự các tỉnh theo một tỷ lệ, từ cao xuống thấp.</summary>
/// <param name="Goal">Mục tiêu theo phần trăm; không có mục tiêu thì null.</param>
public sealed record Tt05RegionRanking(Tt05RegionMetric Metric, int? Goal, IReadOnlyList<Tt05RankRow> Rows, IReadOnlyList<Tt05RankSkip> Skipped)
{
    private const int Shown = 5;

    /// <summary>
    /// Các tỉnh cao nhất, tối đa 5. Từ 10 tỉnh trở lên là 5 và 5. Ít hơn thì chia đôi danh sách, lẻ một tỉnh thì tỉnh giữa ở bảng cao
    /// nhất, nên không tỉnh nào ở cả hai bảng.
    /// </summary>
    public IReadOnlyList<Tt05RankRow> Highest => High(Shown);

    /// <summary>Các tỉnh thấp nhất, tối đa 5, vẫn theo thứ tự từ cao xuống thấp.</summary>
    public IReadOnlyList<Tt05RankRow> Lowest => Low(Shown);

    /// <summary>Như <see cref="Highest"/> và <see cref="Lowest"/> với số tỉnh mỗi bảng do nơi trình bày chọn.</summary>
    public IReadOnlyList<Tt05RankRow> High(int most) => [.. Rows.Take(Math.Min(most, (Rows.Count + 1) / 2))];

    public IReadOnlyList<Tt05RankRow> Low(int most) => [.. Rows.TakeLast(Math.Min(most, Rows.Count / 2))];

    /// <summary>Các tỉnh bằng nhau nằm hai bên chỗ cắt của bảng cao nhất hoặc thấp nhất, theo thứ tự đã xếp.</summary>
    public IReadOnlyList<IReadOnlyList<Tt05RankRow>> TiesAtCut => Ties(Shown);

    public IReadOnlyList<IReadOnlyList<Tt05RankRow>> Ties(int most)
    {
        var cuts = new[] { High(most).Count, Rows.Count - Low(most).Count }.Distinct().Where(i => i > 0 && i < Rows.Count && Same(Rows[i - 1], Rows[i]));
        return [.. cuts.Select(i => (IReadOnlyList<Tt05RankRow>)[.. Rows.Where(r => Same(r, Rows[i]))]).DistinctBy(t => t[0].Order)];
    }

    private static bool Same(Tt05RankRow a, Tt05RankRow b) => Tt05Round.Compare(a.Num, a.Den, b.Num, b.Den) == 0;
}

/// <summary>Quý thiếu của một tỉnh.</summary>
/// <param name="Cells">Các quý đã nạp tệp nhưng ô cần dùng để trống hoặc không phải số.</param>
public sealed record Tt05RegionGap(string Province, IReadOnlyList<Tt05Period> Quarters, IReadOnlyList<Tt05Period> Cells);

/// <summary>Phát hiện của bộ kiểm tra trên số của cả tỉnh.</summary>
public sealed record Tt05RegionIssues(string Province, int Fix, int Review, IReadOnlyList<Tt05Issue> Main);

/// <summary>
/// Mọi số của báo cáo Viện và Trung ương, tính một lần cho Word, Excel và PowerPoint. Lớp trình bày không tính lại.
/// Số của khu vực hoặc cả nước là tổng các tỉnh đã có; tỷ lệ gộp là tổng tử số chia tổng mẫu số, không phải trung bình các tỉnh.
/// </summary>
public sealed class Tt05RegionFigures
{
    /// <summary>Mẫu số nhỏ hơn số này thì ghi tử số/mẫu số và không xếp thứ tự (QĐ-T55).</summary>
    public const int MinDenominator = 20;

    public static IReadOnlyList<Tt05RegionMetric> Counts { get; } =
        [Tt05RegionMetric.NewCases, Tt05RegionMetric.Tests, Tt05RegionMetric.Methadone, Tt05RegionMetric.PrepEver, Tt05RegionMetric.ArvStart, Tt05RegionMetric.Arv];

    public static IReadOnlyList<Tt05RegionMetric> Goals { get; } = [Tt05RegionMetric.Known, Tt05RegionMetric.OnArv, Tt05RegionMetric.LowViral];

    /// <summary>Sáu tỷ lệ của bảng theo tỉnh.</summary>
    public static IReadOnlyList<Tt05RegionMetric> Rates { get; } =
        [Tt05RegionMetric.OnArv, Tt05RegionMetric.LowViral, Tt05RegionMetric.ViralCoverage, Tt05RegionMetric.LatentTb, Tt05RegionMetric.Babies, Tt05RegionMetric.PrepKept];

    /// <summary>Bốn tỷ lệ xếp thứ tự (QĐ-T77) và mục tiêu của từng tỷ lệ.</summary>
    public static IReadOnlyList<(Tt05RegionMetric Metric, int? Goal)> Ranked { get; } =
        [(Tt05RegionMetric.OnArv, 95), (Tt05RegionMetric.LowViral, 95), (Tt05RegionMetric.LatentTb, 90), (Tt05RegionMetric.PrepKept, null)];

    /// <summary>Bảy số ghi theo từng quý. Hai số tải lượng dùng đúng cột tử số, mẫu số của CS-06.</summary>
    public static IReadOnlyList<Tt05QuarterSeries> QuarterSeries { get; } = Quarterly();

    private static IReadOnlyList<Tt05QuarterSeries> Quarterly()
    {
        var viral = Tt05IndicatorSet.Default["CS-06"].Variant(null);
        return
        [
            new("Lượt xét nghiệm HIV", ["2.171"]), new("Đang điều trị Methadone", ["3.3"]), new("Đang dùng PrEP", ["8.15"]), new("Bắt đầu điều trị ARV", ["4.23"]),
            new("Đang điều trị ARV", ["4.65"]), new("Tải lượng: có kết quả", viral.Den), new("Tải lượng: dưới 1.000 bản sao/ml", viral.Num),
        ];
    }

    /// <summary>Tử số chia mẫu số, chưa làm tròn. Mẫu số dưới <see cref="MinDenominator"/> thì null: chỉ ghi tử số và mẫu số.</summary>
    public static double? Ratio(double? num, double? den) => den >= MinDenominator ? num / den : null;

    private readonly Tt05RegionInput input;
    private readonly List<(string Column, Tt05Period Period, Tt05UnitKey Unit)> used = [];
    private readonly Dictionary<string, int> places;
    private readonly Dictionary<string, (int Alive, int Now, int Before)> living = new(StringComparer.Ordinal);
    private readonly Dictionary<(string Province, Tt05RegionMetric Metric), Tt05RegionCell> now = [], before = [];

    public Tt05RegionFigures(Tt05RegionInput input)
    {
        if (input.Now.From != 1) throw new ArgumentException("Kỳ báo cáo phải tính từ đầu năm.", nameof(input));
        this.input = input;
        Names = [.. input.Provinces.Select(p => p.Name)];
        places = Names.Select((p, i) => (p, i)).ToDictionary(x => x.p, x => x.i, StringComparer.Ordinal);
        if (input.Hiv is { } hiv) Living(hiv.Aggregator, hiv.People);
        Estimates = input.Provinces.ToDictionary(p => p.Name, p => PlhivEstimate.For(input.Plhiv.GetValueOrDefault(p.Name) ?? [], input.Now.Year), StringComparer.Ordinal);
        foreach (var p in Names)
        foreach (var m in Enum.GetValues<Tt05RegionMetric>())
        {
            now[(p, m)] = Cell(p, m, input.Now, true);
            if (Counts.Contains(m)) before[(p, m)] = Cell(p, m, input.Now with { Year = input.Now.Year - 1 }, false);
        }

        Rankings = [.. Ranked.Select(r => Rank(r.Metric, r.Goal))];
        Issues = [.. Names.Select(ReadIssues)];
    }

    public IReadOnlyList<string> Names { get; }

    /// <summary>Số ước tính đang dùng của từng tỉnh, hoặc các số khác nhau chưa chọn.</summary>
    public IReadOnlyDictionary<string, PlhivChoice> Estimates { get; }

    public IReadOnlyList<Tt05RegionRanking> Rankings { get; }

    /// <summary>Phát hiện của từng tỉnh, theo thứ tự danh mục.</summary>
    public IReadOnlyList<Tt05RegionIssues> Issues { get; }

    /// <summary>Số TT05 mà báo cáo đã dùng, để đếm phát hiện "Cần sửa".</summary>
    public IReadOnlyList<(string Column, Tt05Period Period, Tt05UnitKey Unit)> Used => used;

    /// <summary>Quý cuối của kỳ báo cáo.</summary>
    public Tt05Span Last => Tt05Span.OfQuarter(input.Now.Year, input.Now.To);

    public bool HasHiv => living.Count > 0;
    public bool HasQuarterly => Names.Any(p => input.Now.Quarters.Any(q => HasQuarter(p, q)));

    /// <summary>Tỉnh không có ca nào trong tệp HIV INFO đang dùng.</summary>
    public IReadOnlyList<string> WithoutHiv => HasHiv ? [.. Names.Where(p => !living.ContainsKey(p))] : Names;

    // ---- Từng tỉnh

    /// <summary>
    /// Đếm người còn sống và người mới phát hiện bằng đúng phép tính của báo cáo tuyến Tỉnh, trên đúng cách nhận ca của tuyến Tỉnh.
    /// </summary>
    private void Living(EpiAggregator aggregator, IReadOnlyList<CaseRecord> people)
    {
        var context = QualityContext.Create(input.Cut, new(input.Now.Year - 4, input.Now.Year, 1, input.Cut.Month), input.Cut);
        var homes = new Dictionary<(string?, string?), string?>();
        string? Home(CaseRecord r)
        {
            var key = (r.Province, r.ProvinceCode);
            if (!homes.TryGetValue(key, out var home))
                homes[key] = home = input.Provinces.FirstOrDefault(p => TierScope.MatchProvince(r.Province, r.ProvinceCode, p.Official, p.Code))?.Name;
            return home;
        }

        foreach (var g in people.Select(r => (Record: r, Home: Home(r))).Where(x => x.Home is not null).GroupBy(x => x.Home!, x => x.Record))
        {
            var stats = aggregator.Compute(g, context, exportSameDay: true);
            living[g.Key] = (stats.Alive, stats.NewCases.Get($"{input.Now.Year}"), stats.NewCases.Get($"{input.Now.Year - 1}"));
        }
    }

    private Tt05RegionCell Cell(string province, Tt05RegionMetric metric, Tt05Span span, bool counted)
    {
        var last = Tt05Span.OfQuarter(span.Year, span.To);
        (int Alive, int Now, int Before)? people = living.TryGetValue(province, out var l) ? l : null;
        switch (metric)
        {
            case Tt05RegionMetric.NewCases: return new(counted ? people?.Now : people?.Before, null, []);
            case Tt05RegionMetric.Tests: return Count("2.171", span);
            case Tt05RegionMetric.Methadone: return Count("3.3", last);
            // Số PrEP cộng dồn từ đầu năm nằm ở quý cuối: thiếu quý cuối thì chưa có số, không lấy số quý trước thay vào.
            case Tt05RegionMetric.PrepEver: return Count("8.9", last);
            case Tt05RegionMetric.ArvStart: return Count("4.23", span);
            case Tt05RegionMetric.Arv: return Count("4.65", last);
            case Tt05RegionMetric.Known: return people is { } known && Estimates[province].Number is { } e ? new(known.Alive, e.Value, []) : new(null, null, []);
            case Tt05RegionMetric.OnArv:
                var arv = Count("4.65", last);
                return arv.Has && people is { } home ? arv with { Den = home.Alive } : new(null, null, arv.Missing);
            case Tt05RegionMetric.LowViral: return Rate("CS-06", span);
            case Tt05RegionMetric.ViralCoverage: return Rate("CS-07", last);
            case Tt05RegionMetric.LatentTb: return Rate("CS-08", span);
            case Tt05RegionMetric.Babies: return Rate("CS-09a", span);
            default: return Rate("CS-10", last);
        }

        Tt05UnitKey Unit() => new(province, null);
        Tt05RegionCell Count(string column, Tt05Span at) => Read(input.Quarterly.Measure(column, at, [Unit()]), [column], at);
        Tt05RegionCell Rate(string id, Tt05Span at)
        {
            var v = Tt05IndicatorSet.Default[id].Variant(null);
            return Read(input.Quarterly.Indicator(id, at, [Unit()]), v.Num.Concat(v.Den), at);
        }

        Tt05RegionCell Read(Tt05Result r, IEnumerable<string> columns, Tt05Span at)
        {
            if (r.Num is null) return new(null, null, [.. r.MissingQuarters.Count > 0 ? r.MissingQuarters : at.Quarters]);
            if (counted) used.AddRange(from c in columns from q in r.Quarters select (c, q, Unit()));
            return new(r.Num, r.Den, r.MissingQuarters);
        }
    }

    /// <summary>Số của một tỉnh trong kỳ báo cáo.</summary>
    public Tt05RegionCell At(string province, Tt05RegionMetric metric) => now[(province, metric)];

    /// <summary>Các quý từ đầu năm trước đến quý cuối của kỳ báo cáo.</summary>
    public IReadOnlyList<Tt05Period> SinceLastYear => [.. Enumerable.Range(0, 4 + input.Now.To).Reverse().Select(input.Now.End.Back)];

    /// <summary>Số của một quý; thiếu một trong các cột thì chưa có số.</summary>
    public double? InQuarter(string province, Tt05QuarterSeries series, Tt05Period quarter) =>
        series.Columns.Aggregate((double?)0, (sum, c) => sum + input.Quarterly.Measure(c, Tt05Span.OfQuarter(quarter.Year, quarter.Quarter), [new(province, null)]).Value);

    public bool HasQuarter(string province, Tt05Period quarter) =>
        Enumerable.Range(1, 9).Any(t => input.Quarterly.Series.Has(new(province, null), quarter, $"Bảng {t}"));

    // ---- Số gộp

    /// <param name="among">Các tỉnh của một Viện; null là cả địa bàn.</param>
    public Tt05RegionTotal Total(Tt05RegionMetric metric, IReadOnlyList<string>? among = null)
    {
        var names = among ?? Names;
        var cells = names.Select(p => At(p, metric)).Where(c => c.Has).ToList();
        var full = cells.Count(c => c.Full);
        // 95 thứ nhất: thiếu số ước tính của một tỉnh thì để trống, vì tổng ước tính sẽ thấp hơn thực tế.
        if (cells.Count == 0 || metric == Tt05RegionMetric.Known && WithoutEstimate(names).Count > 0) return new(null, null, 0, full, names.Count);
        return new(cells.Sum(c => c.Num!.Value), cells[0].Den is null ? null : cells.Sum(c => c.Den!.Value), cells.Count, full, names.Count);
    }

    /// <summary>Tỉnh chưa có số ước tính hoặc đang có hai số chưa chọn.</summary>
    public IReadOnlyList<(string Province, bool Conflict)> WithoutEstimate(IReadOnlyList<string>? among = null) =>
        [.. (among ?? Names).Where(p => Estimates[p].Number is null).Select(p => (p, Estimates[p].Conflict.Count > 0))];

    public Tt05RegionChange Change(Tt05RegionMetric metric)
    {
        var both = Names.Where(p => At(p, metric).Full && before[(p, metric)].Full).ToList();
        if (both.Count == 0) return new(null, null, 0, null);
        double a = both.Sum(p => At(p, metric).Num!.Value), b = both.Sum(p => before[(p, metric)].Num!.Value);
        return new(a, b, both.Count, Tt05Round.Percent(a - b, b));
    }

    /// <summary>Năm quý đến hết kỳ báo cáo, chỉ cộng tỉnh có đủ cả năm quý ở mọi cột, để các quý so được với nhau.</summary>
    public Tt05FiveQuarters FiveQuarters(params string[] columns)
    {
        List<Tt05Period> quarters = [.. Enumerable.Range(0, 5).Reverse().Select(input.Now.End.Back)];
        var rows = Names.Select(p => columns.Select(c => quarters.Select(q => input.Quarterly.Measure(c, Tt05Span.OfQuarter(q.Year, q.Quarter), [new(p, null)]).Value).ToArray()).ToArray())
            .Where(r => r.All(c => c.All(v => v is not null))).ToList();
        return new(quarters, rows.Count == 0 ? [] : [.. columns.Select((_, i) => quarters.Select((_, q) => rows.Sum(r => r[i][q]!.Value)).ToArray())], rows.Count);
    }

    // ---- Xếp thứ tự

    private Tt05RegionRanking Rank(Tt05RegionMetric metric, int? goal)
    {
        var rows = new List<(string Province, double Num, double Den)>();
        var skipped = new List<Tt05RankSkip>();
        foreach (var p in Names)
        {
            var cell = At(p, metric);
            var why = Reason(p, metric, cell);
            if (why.Length > 0) skipped.Add(new(p, cell, why));
            else rows.Add((p, cell.Num!.Value, cell.Den!.Value));
        }

        // So bằng tử số và mẫu số, không so số đã làm tròn. OrderBy giữ thứ tự danh mục khi hai tỷ lệ bằng nhau.
        var ordered = rows.OrderBy(r => r, Comparer<(string, double Num, double Den)>.Create((a, b) => Tt05Round.Compare(b.Num, b.Den, a.Num, a.Den)));
        return new(metric, goal, [.. ordered.Select((r, i) => new Tt05RankRow(i + 1, r.Province, r.Num, r.Den))], skipped);
    }

    /// <summary>
    /// Vì sao số này thiếu quý, để trống, không tính tỷ lệ hoặc không xếp thứ tự; số dùng được bình thường thì rỗng. Ví dụ "thiếu quý
    /// II/2026", "mẫu số dưới 20", "vượt 100%".
    /// </summary>
    public string Why(string province, Tt05RegionMetric metric)
    {
        var cell = At(province, metric);
        if (metric is Tt05RegionMetric.NewCases or Tt05RegionMetric.Known && !living.ContainsKey(province))
            return HasHiv ? "HIV INFO chưa có ca của tỉnh" : "chưa có HIV INFO";
        if (metric == Tt05RegionMetric.Known && !cell.Has)
            return Estimates[province].Conflict.Count > 0 ? "có hai số ước tính khác nhau, chưa chọn" : "chưa có số người nhiễm ước tính";
        if (metric == Tt05RegionMetric.OnArv && !HasHiv) return "chưa có HIV INFO";
        return Counts.Contains(metric) && cell.Full ? "" : Reason(province, metric, cell);
    }

    private string Reason(string province, Tt05RegionMetric metric, Tt05RegionCell cell)
    {
        if (cell.Missing.Count > 0)
        {
            var empty = cell.Missing.Where(q => HasQuarter(province, q)).ToList();
            var absent = cell.Missing.Except(empty).ToList();
            return string.Join(", ", new[] { absent.Count > 0 ? "thiếu " + Quarters(absent) : "", empty.Count > 0 ? "có ô trống ở " + Quarters(empty) : "" }.Where(t => t.Length > 0));
        }

        return !cell.Has ? metric == Tt05RegionMetric.OnArv ? "HIV INFO chưa có ca của tỉnh" : "chưa có số"
            : cell.Den is not > 0 ? "mẫu số bằng 0"
            : cell.Den < MinDenominator ? $"mẫu số dưới {MinDenominator}"
            : cell.Num > cell.Den ? "vượt 100%" : "";
    }

    /// <summary>"quý I, II/2026"; khác năm thì ghi từng năm.</summary>
    public static string Quarters(IEnumerable<Tt05Period> quarters) =>
        string.Join(", ", quarters.Distinct().Order().GroupBy(q => q.Year).Select(g => $"quý {string.Join(", ", g.Select(q => Roman(q.Quarter)))}/{g.Key}"));

    public static string Roman(int quarter) => quarter switch { 1 => "I", 2 => "II", 3 => "III", _ => "IV" };

    // ---- Thiếu số và phát hiện

    /// <summary>Tỉnh thiếu số TT05 trong kỳ cho các chỉ số này, tách quý chưa nạp với quý có ô trống.</summary>
    public IReadOnlyList<Tt05RegionGap> Gaps(params Tt05RegionMetric[] metrics)
    {
        var result = new List<Tt05RegionGap>();
        foreach (var p in Names)
        {
            var lacking = metrics.SelectMany(m => At(p, m).Missing).Where(q => input.Now.Quarters.Contains(q)).Distinct().Order().ToList();
            var cells = lacking.Where(q => HasQuarter(p, q)).ToList();
            if (lacking.Count > 0) result.Add(new(p, [.. lacking.Except(cells)], cells));
        }

        return result;
    }

    private Tt05RegionIssues ReadIssues(string province) => Gather(province, input.Flags?.Issues(province, facilities: false, input.Now.Quarters, input.Hidden) ?? []);

    private static Tt05RegionIssues Gather(string place, IReadOnlyList<Tt05Issue> all)
    {
        // Phát hiện chính: Cần sửa trước, rồi quy tắc có nhiều phát hiện hơn, rồi theo mã. Mỗi quy tắc nêu quý gần nhất.
        var main = all.GroupBy(i => i.Code).OrderBy(g => g.First().Fix ? 0 : 1).ThenByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => g.OrderByDescending(i => i.Span.End).First());
        return new(place, all.Count(i => i.Fix), all.Count(i => !i.Fix), [.. main]);
    }

    /// <summary>Các tỉnh có nhiều phát hiện nhất: theo số Cần sửa, rồi Nên xem lại, rồi thứ tự danh mục.</summary>
    public IReadOnlyList<Tt05RegionIssues> MostIssues(int count) =>
        [.. Issues.Where(i => i.Fix + i.Review > 0).OrderByDescending(i => i.Fix).ThenByDescending(i => i.Review).Take(count)];

    /// <summary>Tỉnh đã nạp tệp liệt kê cơ sở.</summary>
    public IReadOnlyList<string> WithFacilities => [.. Names.Where(p => input.Quarterly.Series.Facilities(p).Count > 0)];

    /// <summary>Phát hiện ở từng cơ sở, Cần sửa trước, rồi theo thứ tự tỉnh.</summary>
    public IReadOnlyList<(string Province, Tt05Issue Issue)> FacilityIssues =>
        [.. Names.SelectMany(p => (input.Flags?.Issues(p, facilities: true, input.Now.Quarters, input.Hidden) ?? []).Select(i => (p, i))).OrderBy(x => x.i.Fix ? 0 : 1)];

    /// <summary>Số phát hiện của từng cơ sở có phát hiện: theo số Cần sửa, rồi Nên xem lại.</summary>
    public IReadOnlyList<Tt05RegionIssues> MostSiteIssues() =>
        [.. FacilityIssues.GroupBy(x => x.Issue.Unit!).Select(g => Gather(g.Key, [.. g.Select(x => x.Issue)])).OrderByDescending(i => i.Fix).ThenByDescending(i => i.Review)];

    /// <summary>Mọi phát hiện trong kỳ: Cần sửa trước, rồi theo thứ tự tỉnh, số cả tỉnh trước số cơ sở, quý gần nhất trước.</summary>
    /// <param name="facilities">Kèm phát hiện ở từng cơ sở; Trung ương chỉ xem đến tỉnh nên không kèm.</param>
    public IReadOnlyList<(string Province, Tt05Issue Issue)> AllIssues(bool facilities) =>
        [.. Names.SelectMany(p => new[] { false, true }.Where(at => facilities || !at)
                .SelectMany(at => input.Flags?.Issues(p, at, input.Now.Quarters, input.Hidden) ?? []).Select(i => (Province: p, Issue: i)))
            .OrderBy(x => x.Issue.Fix ? 0 : 1).ThenBy(x => places[x.Province]).ThenBy(x => x.Issue.Unit, StringComparer.Ordinal)
            .ThenByDescending(x => x.Issue.Span.End).ThenBy(x => x.Issue.Code, StringComparer.Ordinal).ThenBy(x => x.Issue.Sheet, StringComparer.Ordinal)];

    /// <summary>Tỉnh có ít nhất một quý trong kỳ đã được kiểm tra; tỉnh khác thì chưa có số phát hiện, không phải 0.</summary>
    public bool Checked(string province) => input.Flags is not null && input.Now.Quarters.Any(q => HasQuarter(province, q));

    /// <summary>Tỉnh còn thiếu báo cáo quý trong kỳ.</summary>
    public IReadOnlyList<string> Incomplete => [.. Names.Where(p => input.Now.Quarters.Any(q => !HasQuarter(p, q)))];
}
