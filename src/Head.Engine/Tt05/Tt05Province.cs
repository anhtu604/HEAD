using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Epi;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Reports;

namespace Head.Engine.Tt05;

/// <summary>Danh sách ca HIV INFO của tỉnh, đã gộp trùng.</summary>
/// <param name="Population">Dân số dùng tính số còn sống trên 100.000 dân; 0 khi chưa có.</param>
/// <param name="PopulationNote">Nguồn của số dân, ghi dưới bảng tổng quan.</param>
public sealed record Tt05ProvinceHiv(EpiAggregator Aggregator, IReadOnlyList<CaseRecord> People, double Population, string PopulationNote);

/// <summary>
/// Đầu vào của báo cáo Word tuyến Tỉnh (G15), gồm năm nguồn độc lập: HIV INFO, TT05 quý, báo cáo năm, chỉ tiêu năm và số ước tính.
/// Nguồn nào chưa có thì để null hoặc rỗng, các mục khác vẫn tính được.
/// </summary>
public sealed record Tt05ProvinceInput
{
    /// <summary>Tên tỉnh in trong báo cáo, không kèm "tỉnh" hay "thành phố".</summary>
    public required string Province { get; init; }

    /// <summary>Tên tỉnh trong tệp TT05.</summary>
    public required string Key { get; init; }

    public bool City { get; init; }

    /// <summary>Kỳ báo cáo tính từ đầu năm: 3, 6, 9 hoặc 12 tháng.</summary>
    public required Tt05Span Now { get; init; }

    /// <summary>Ngày chốt HIV INFO.</summary>
    public required DateOnly Cut { get; init; }

    public Tt05ProvinceHiv? Hiv { get; init; }

    /// <summary>Số ngoài tệp quý phải nối qua <see cref="Tt05Outside"/>, để độ bao phủ dùng đúng số ước tính.</summary>
    public required Tt05Analytics Quarterly { get; init; }

    public required Tt05AnnualSeries Annual { get; init; }
    public required Tt05Estimates Estimates { get; init; }

    /// <summary>Chỉ tiêu theo năm, đủ 11 ô theo thứ tự <see cref="Tt05Goals.Names"/>.</summary>
    public IReadOnlyDictionary<int, double?[]> Targets { get; init; } = new Dictionary<int, double?[]>();

    public IReadOnlyList<PlhivEstimate> Plhiv { get; init; } = [];

    /// <summary>Các tỉnh trước sáp nhập; rỗng khi tỉnh không sáp nhập, báo cáo không có phần theo khu vực.</summary>
    public IReadOnlyList<string> Regions { get; init; } = [];

    public Func<CaseRecord, string> Region { get; init; } = r => r.Region.StartsWith("KV ", StringComparison.Ordinal) ? r.Region[3..] : Tt05ProvinceFigures.NoRegion;

    /// <summary>Dòng ghi chú đầu báo cáo, dùng cho bản thử.</summary>
    public string? Banner { get; init; }
}

/// <summary>Mười một chỉ tiêu được giao trong năm, đúng thứ tự của mẫu báo cáo tỉnh.</summary>
public static class Tt05Goals
{
    public static IReadOnlyList<string> Names { get; } =
    [
        "NCMT nhận bơm kim tiêm", "PNBD nhận bao cao su", "MSM nhận bao cao su", "Đang điều trị Methadone", "Dùng PrEP ít nhất một lần",
        "Phát hiện mới HIV", "Lượt xét nghiệm HIV", "Đang điều trị ARV", "Có kết quả tải lượng định kỳ", "Tải lượng dưới ngưỡng",
        "Người điều trị ARV có thẻ BHYT",
    ];

    public const int Prep = 4, NewCases = 5, Insurance = 10;
}

/// <param name="ValueYear">Năm của kết quả; khác năm chỉ tiêu thì không tính tiến độ.</param>
/// <param name="Missing">Quý không có số trong kỳ. Còn thiếu quý thì không tính tiến độ.</param>
public sealed record Tt05GoalRow(int Number, string Name, double? Target, double? Value, int ValueYear, bool HasProgress, IReadOnlyList<Tt05Period> Missing)
{
    /// <summary>Để trống vì thiếu số quý cuối kỳ, dù quý trước có số.</summary>
    public bool Late { get; init; }
}

/// <summary>Một mục tiêu 95: tử số, mẫu số, số cần đạt (95% mẫu số, làm tròn lên) và số còn thiếu.</summary>
public sealed record Tt05Goal95(double? Num, double? Den)
{
    public bool Has => Num is not null && Den is > 0;
    public decimal? Points => Has ? Tt05Round.Points(Num, Den, 95, 100) : null;
    public double? Need => Has ? (double)Math.Ceiling(0.95m * (decimal)Den!.Value) : null;
    public double? Lacking => Need is { } n ? Math.Max(0, n - Num!.Value) : null;
}

/// <summary>Kết quả điều trị ARV của một cơ sở trong kỳ.</summary>
/// <param name="Facility">Tên cơ sở; dòng của cả tỉnh thì null.</param>
/// <param name="LowViral">Tải lượng dưới 1.000 bản sao/ml (CS-06).</param>
public sealed record Tt05SiteRow(string? Facility, Tt05Result Arv, Tt05Result Started, Tt05Result LowViral)
{
    public bool Has => Arv.Value is not null || Started.Value is not null || LowViral.Num is not null;
}

/// <summary>Số ước tính của một nhóm nguy cơ, năm gần nhất không sau năm báo cáo.</summary>
public sealed record Tt05GroupEstimate(string Name, double? Value, int? Year, string Source);

/// <summary>Số người theo một cách chia, ví dụ theo giới.</summary>
public sealed record Tt05Shares(int Total, IReadOnlyList<(string Name, int Count)> Groups)
{
    public (string Name, int Count) Most => Groups.MaxBy(g => g.Count);
}

/// <summary>
/// Mọi số của báo cáo Word tuyến Tỉnh. Lớp trình bày không tính lại. Báo cáo luôn lấy toàn tỉnh: không nhận bộ lọc nào của màn hình.
/// </summary>
public sealed class Tt05ProvinceFigures
{
    public const string NoRegion = "Chưa rõ khu vực";

    /// <summary><see cref="Tt05Result.Reason"/> của số để trống vì thiếu quý cuối, dù quý trước cùng năm có số.</summary>
    public const string NoEnd = "Thiếu số quý cuối kỳ";
    private readonly Tt05ProvinceInput input;
    private readonly Tt05UnitKey unit;
    private readonly QualityContext context;
    private readonly List<(string Column, Tt05Period Period, Tt05UnitKey Unit)> used = [];

    public Tt05ProvinceFigures(Tt05ProvinceInput input)
    {
        if (input.Now.From != 1) throw new ArgumentException("Kỳ báo cáo phải tính từ đầu năm.", nameof(input));
        this.input = input;
        unit = new(input.Key, null);
        Years = [.. Enumerable.Range(input.Now.Year - 4, 5)];
        context = QualityContext.Create(input.Cut, new(input.Now.Year - 4, input.Now.Year, 1, input.Cut.Month), input.Cut);
        if (input.Hiv is { } hiv)
        {
            Epi = hiv.Aggregator.Compute(hiv.People, context, exportSameDay: true);
            var regions = input.Regions.ToList();
            if (regions.Count > 0 && hiv.People.Any(r => input.Region(r) == NoRegion)) regions.Add(NoRegion);
            ByRegion = [.. regions.Select(name => (name, hiv.Aggregator.Compute(hiv.People.Where(r => input.Region(r) == name), context, exportSameDay: true)))];
        }

        var choice = PlhivEstimate.For(input.Plhiv, input.Now.Year);
        (Plhiv, PlhivConflict) = (choice.Number, choice.Reason);
        AnnualYear = input.Annual.Years.Where(y => y <= input.Now.Year && AnnualKeys.Any(k => input.Annual.Value(y, input.Key, k).Value is not null)).DefaultIfEmpty(0).Max();
        HasAnnual = AnnualYear > 0;
        if (!HasAnnual) AnnualYear = input.Now.IsYear ? input.Now.Year : input.Now.Year - 1;
        CoverageYear = Tt05Span.FromStart(input.Now.IsYear ? input.Now.Year : input.Now.Year - 1, 4);
    }

    private static readonly string[] AnnualKeys = ["hcv.all", "hcvTreated.all", "site.opc", "site.vct", "site.mmt", "fund.local.treat", "bhyt100.all"];

    /// <summary>Năm năm gần nhất của số phát hiện mới và tử vong.</summary>
    public IReadOnlyList<int> Years { get; }

    public EpiAggregate? Epi { get; }
    public IReadOnlyList<(string Name, EpiAggregate Stats)> ByRegion { get; } = [];
    public PlhivEstimate? Plhiv { get; }

    /// <summary>Lý do để trống số ước tính khi cùng năm có các số khác nhau; không vướng thì rỗng.</summary>
    public string PlhivConflict { get; }

    /// <summary>Báo cáo năm mới nhất có số của tỉnh; chưa có thì là năm cần nạp.</summary>
    public int AnnualYear { get; }
    public bool HasAnnual { get; }

    /// <summary>Độ bao phủ giảm hại chỉ tính cho năm đã đủ bốn quý (QĐ-T34).</summary>
    public Tt05Span CoverageYear { get; }

    /// <summary>Số TT05 mà báo cáo đã dùng, để đếm phát hiện "Cần sửa".</summary>
    public IReadOnlyList<(string Column, Tt05Period Period, Tt05UnitKey Unit)> Used => used;

    // ---- TT05 quý

    /// <summary>Các quý gần nhất đến hết kỳ báo cáo.</summary>
    public Tt05Span[] Last(int count) => [.. Enumerable.Range(0, count).Reverse().Select(i => input.Now.End.Back(i)).Select(p => Tt05Span.OfQuarter(p.Year, p.Quarter))];

    public Tt05Result Count(string column, Tt05Span span, Tt05UnitKey? at = null)
    {
        var u = at ?? unit;
        // Số cộng dồn và số cuối kỳ nằm ở quý cuối. Thiếu quý đó thì chưa có số, không lấy số quý trước thay vào (QĐ-T85).
        var latest = Tt05Catalog.Default.Column(column).Accumulation == Tt05Accumulation.Latest;
        var r = input.Quarterly.Measure(column, latest ? Tt05Span.OfQuarter(span.Year, span.To) : span, [u]);
        if (latest && r.Value is null && Enumerable.Range(1, span.To - 1).Any(q => input.Quarterly.Series.Value(u, new(span.Year, q), column) is not null)) r = r with { Reason = NoEnd };
        Use([column], r, at);
        return r;
    }

    public Tt05Result Rate(string id, Tt05Span span, string? variant = null, Tt05UnitKey? at = null)
    {
        var r = input.Quarterly.Indicator(id, span, [at ?? unit], variant);
        Use(id, variant, r, at);
        return r;
    }

    /// <summary>Bốn quý liên tiếp gần nhất, cộng lượt rồi mới chia.</summary>
    public Tt05Result FourQuarters(string id, string? variant = null)
    {
        var r = input.Quarterly.LastQuarters(id, input.Now.End, 4, [unit], variant);
        Use(id, variant, r, null);
        return r;
    }

    /// <summary>Bỏ trị và tử vong; thiếu một trong hai thì chưa có số.</summary>
    public Tt05Result Lost(Tt05Span span)
    {
        var (a, b) = (Count("4.51", span), Count("4.58", span));
        return a with { Value = a.Value + b.Value, Num = a.Num + b.Num, Complete = a.Complete && b.Complete, MissingQuarters = [.. a.MissingQuarters.Union(b.MissingQuarters).Order()] };
    }

    public IReadOnlyList<Tt05UnitKey> Facilities => input.Quarterly.Series.Facilities(input.Key);

    /// <summary>Các cơ sở có số trong kỳ. Dòng cả tỉnh lấy từ dòng tỉnh của tệp, không cộng lại các cơ sở.</summary>
    public (IReadOnlyList<Tt05SiteRow> Rows, Tt05SiteRow Whole) Sites()
    {
        Tt05SiteRow Row(Tt05UnitKey? u) => new(u?.Facility, Count("4.65", Last(1)[0], u), Count("4.23", input.Now, u), Rate("CS-06", input.Now, at: u));
        return ([.. Facilities.Select(u => Row(u)).Where(r => r.Has)], Row(null));
    }

    /// <summary>Quý có ít nhất một biểu của tỉnh.</summary>
    public bool HasQuarter(Tt05Period p) => Enumerable.Range(1, 9).Any(t => input.Quarterly.Series.Has(unit, p, $"Bảng {t}"));

    public bool HasQuarterly => input.Now.Quarters.Any(HasQuarter);

    /// <summary>Quý thiếu trong kỳ báo cáo.</summary>
    public IReadOnlyList<Tt05Period> MissingQuarters => [.. input.Now.Quarters.Where(q => !HasQuarter(q))];

    private void Use(string id, string? variant, Tt05Result r, Tt05UnitKey? at)
    {
        var v = Tt05IndicatorSet.Default[id].Variant(variant);
        Use(v.Num.Concat(v.Den).Where(c => !c.StartsWith("ext:", StringComparison.Ordinal)), r, at);
    }

    private void Use(IEnumerable<string> columns, Tt05Result r, Tt05UnitKey? at)
    {
        if (r.Value is not null) used.AddRange(from c in columns from q in r.Quarters select (c, q, at ?? unit));
    }

    // ---- Báo cáo năm, chỉ tiêu, số ước tính

    public double? Annual(string key) => HasAnnual ? input.Annual.Value(AnnualYear, input.Key, key).Value : null;

    /// <summary>Kinh phí theo nguồn: cộng năm khoản của Bảng 5, thiếu một khoản thì chưa có số.</summary>
    public double? Fund(string source) => Sum(new[] { "prevent", "treat", "test", "me", "train" }.Select(k => Annual($"fund.{source}.{k}")));

    /// <summary>Người có thẻ BHYT: tổng ba mức chi trả 100%, 95% và 80%.</summary>
    public double? Insured => Sum(new[] { "bhyt100.all", "bhyt95.all", "bhyt80.all" }.Select(Annual));

    /// <summary>Số có thẻ BHYT cao hơn số đang điều trị ARV cuối cùng năm đó.</summary>
    public bool InsuredTooHigh => Insured > Count("4.65", Tt05Span.OfQuarter(AnnualYear, 4)).Value;

    private static double? Sum(IEnumerable<double?> parts) => parts.Aggregate((double?)0, (total, v) => total + v);

    public double? Target(int year, int goal) => input.Targets.GetValueOrDefault(year)?[goal];

    public bool HasTargets => input.Targets.GetValueOrDefault(input.Now.Year)?.Any(v => v is not null) == true;

    /// <summary>Số ước tính đúng năm, dùng cạnh số người nhận dịch vụ và làm mẫu số độ bao phủ.</summary>
    public double? Estimate(int year, string group) => input.Estimates.Value(year, input.Key, "estimate." + group).Value;

    /// <summary>Bảng ước tính ở Phần I: năm báo cáo chưa có thì lấy năm gần nhất trước đó.</summary>
    public IReadOnlyList<Tt05GroupEstimate> GroupEstimates => [.. Tt05Estimates.Groups.Select(g =>
    {
        foreach (var y in input.Estimates.Years.Where(y => y <= input.Now.Year).OrderDescending())
        {
            if (input.Estimates.Typed(y, input.Key, g.Id) is { } own) return new Tt05GroupEstimate(g.Name, own.Value, y, own.Source.Length > 0 ? own.Source : "Nhập tay, chưa ghi nguồn");
            if (Estimate(y, g.Id) is { } value) return new Tt05GroupEstimate(g.Name, value, y, $"Báo cáo năm TT05 {y}, Bảng 3");
        }

        return new Tt05GroupEstimate(g.Name, null, null, "");
    })];

    // ---- Chỉ tiêu và mục tiêu 95

    public int? NewCases => Epi is { } e ? e.NewCases.Get($"{input.Now.Year}") : null;

    public IReadOnlyList<Tt05GoalRow> Goals()
    {
        var last = Last(1)[0];
        var now = input.Now;
        Tt05GoalRow Row(int i, double? value, int year, IReadOnlyList<Tt05Period>? missing = null)
        {
            var target = Target(now.Year, i);
            return new(i + 1, Tt05Goals.Names[i], target, value, year, value is not null && target > 0 && year == now.Year && missing is not { Count: > 0 }, value is null ? [] : missing ?? []);
        }

        Tt05GoalRow Tt(int i, string column, Tt05Span span) => Count(column, span) is var r ? Row(i, r.Value, now.Year, r.MissingQuarters) with { Late = r.Reason == NoEnd } : throw new InvalidOperationException();
        return
        [
            Tt(0, "1.3", last), Tt(1, "1.7", last), Tt(2, "1.10", last), Tt(3, "3.3", last), Tt(4, "8.9", now), Row(5, NewCases, now.Year),
            Tt(6, "2.171", now), Tt(7, "4.65", last), Tt(8, "4.86", now), Tt(9, "4.93", now), Row(10, Insured, AnnualYear),
        ];
    }

    /// <summary>95 thứ nhất: còn sống / ước tính. Thứ hai: đang ARV / còn sống. Thứ ba: dưới 1.000 bản sao/ml / được xét nghiệm (CS-06).</summary>
    public IReadOnlyList<Tt05Goal95> Cascade()
    {
        var third = Rate("CS-06", input.Now);
        return [new(Epi?.Alive, Plhiv?.Value), new(Count("4.65", Last(1)[0]).Value, Epi?.Alive), new(third.Num, third.Den)];
    }

    // ---- HIV INFO

    private bool Alive(CaseRecord r) => CaseLife.AtCutoff(r, input.Cut) == LifeState.Alive;

    private bool New(CaseRecord r, int year) => r.DxDate is { } d && d.Year == year && d <= SameDay(year);

    private DateOnly SameDay(int year) => new(year, input.Cut.Month, Math.Min(input.Cut.Day, DateTime.DaysInMonth(year, input.Cut.Month)));

    /// <summary>QĐ-T67: người còn sống tính tuổi theo ngày chốt, người mới phát hiện theo ngày phát hiện.</summary>
    private string Age(CaseRecord r, bool living) => HivClassifier.ReportAgeGroup(r.BirthYear, living ? input.Cut : r.DxDate);

    private IEnumerable<CaseRecord> Set(bool living) => input.Hiv?.People.Where(r => living ? Alive(r) : New(r, input.Now.Year)) ?? [];

    /// <param name="by">0 khu vực, 1 giới tính, 2 đường lây, 3 nhóm đối tượng, 4 nhóm tuổi.</param>
    public Tt05Shares Shares(bool living, int by)
    {
        var set = Set(living).ToList();
        var groups = set.GroupBy(r => by switch { 0 => input.Region(r), 1 => r.Sex, 2 => r.Route, 3 => r.Risk, _ => Age(r, living) })
            .OrderByDescending(g => g.Count()).Select(g => (g.Key, Count: g.Count())).ToList();
        // Nhóm tuổi xếp theo tuổi và đủ 5 nhóm của mẫu; "Không rõ" chỉ hiện khi có.
        if (by == 4)
            groups = [.. HivClassifier.ReportAgeGroups.Append(HivClassifier.Unknown).Select(k => (k, groups.Find(g => g.Key == k).Count))
                .Where(g => g.k != HivClassifier.Unknown || g.Count > 0)];
        return new(set.Count, groups);
    }

    /// <summary>Mười xã/phường có nhiều người nhất, kèm số người chưa rõ xã/phường.</summary>
    public (IReadOnlyList<(string Name, int Count)> Top, int Unknown) Communes(bool living)
    {
        var groups = Set(living).GroupBy(r => r.Commune).Select(g => (g.Key, Count: g.Count())).ToList();
        return ([.. groups.Where(g => g.Key != RecordNormalizer.UnknownPlace).OrderByDescending(g => g.Count).ThenBy(g => g.Key, StringComparer.Ordinal).Take(10)],
            groups.Find(g => g.Key == RecordNormalizer.UnknownPlace).Count);
    }

    /// <summary>Nhóm có nhiều ca phát hiện nhất kỳ này và số của nhóm đó cùng kỳ năm trước (1 giới, 2 đường lây, 4 tuổi).</summary>
    public (string Name, int Now, int Before)? Leading(int by)
    {
        Func<CaseRecord, string> key = by switch { 1 => r => r.Sex, 2 => r => r.Route, _ => r => Age(r, false) };
        if (Set(false).GroupBy(key).MaxBy(g => g.Count()) is not { } g) return null;
        return (g.Key, g.Count(), input.Hiv!.People.Count(r => New(r, input.Now.Year - 1) && key(r) == g.Key));
    }

    public string AlivePer100k => Epi is { } e && input.Hiv!.Population > 0 ? Population.RatePer100k(e.Alive, input.Hiv.Population) : "";
}
