using System.Globalization;
using Head.Domain.Js;
using Head.Engine.Epi;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Tt05;
using Head.Export.Nd30;

namespace Head.Export.Tt05;

/// <summary>Số liệu và tên gọi của một báo cáo Word tuyến Tỉnh.</summary>
public sealed record ProvinceReportInput
{
    /// <summary>Tên tỉnh in trong báo cáo.</summary>
    public required string Province { get; init; }

    /// <summary>Tên tỉnh dùng tra số liệu TT05.</summary>
    public required string Key { get; init; }

    public required Tt05Span Now { get; init; }
    public required DateOnly Cut { get; init; }
    public required bool Full { get; init; }
    public required Tt05Analytics Data { get; init; }
    public required Tt05AnnualSeries Annual { get; init; }
    public required Tt05Estimates Estimates { get; init; }
    public required IReadOnlyDictionary<int, int[]> Targets { get; init; }
    public required EpiAggregator Aggregator { get; init; }
    public required IReadOnlyList<CaseRecord> People { get; init; }
    public int? Plhiv { get; init; }
    public double Population { get; init; }
    public required string[] Areas { get; init; }
    public required Func<CaseRecord, string> Area { get; init; }
    public required string Banner { get; init; }
    public required string PlhivSource { get; init; }
    public required string PlhivNote { get; init; }
    public required string TargetSource { get; init; }
    public required string TargetNote { get; init; }
}

/// <summary>Báo cáo Word công tác phòng, chống HIV/AIDS tuyến Tỉnh (QĐ-T07, G15).</summary>
public sealed partial class ProvinceReport
{
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private readonly ProvinceReportInput input;
    private readonly string Province, Key, Period, Hiv, Tt, Both, AnnualSource;
    private readonly int Year, Quarter, AnnualYear;
    private readonly DateOnly Cut;
    private readonly Tt05Span Now;
    private readonly Tt05Span[] Years;
    private readonly Tt05UnitKey Unit;
    private readonly ProvinceWord d = new();
    private readonly bool full;
    private readonly Tt05Analytics data;
    private readonly Tt05AnnualSeries annual;
    private readonly Tt05Estimates estimates;
    private readonly IReadOnlyDictionary<int, int[]> targets;
    private readonly EpiAggregate? epi;
    private readonly int? plhiv;
    private readonly double population;
    private readonly IReadOnlyList<CaseRecord> people;
    private readonly EpiAggregator aggregator;
    private readonly QualityContext context;
    private readonly string[] Areas;
    private readonly int[] years;

    public ProvinceReport(ProvinceReportInput input)
    {
        this.input = input;
        (Province, Key, Now, Cut, full) = (input.Province, input.Key, input.Now, input.Cut, input.Full);
        (Year, Quarter) = (Now.Year, Now.To);
        AnnualYear = Year - 1;
        Period = $"{Quarter * 3} tháng/{Year}";
        Hiv = $"Nguồn HIV INFO · chốt {Cut:dd/MM/yyyy}.";
        Tt = $"Nguồn TT05 quý · {Period}, đến 14/{Quarter * 3:00}/{Year}.";
        Both = $"{Tt} HIV INFO chốt {Cut:dd/MM/yyyy}.";
        AnnualSource = $"Nguồn báo cáo năm TT05 · {AnnualYear}.";
        Years = [new(Year - 2, 1, 4), new(Year - 1, 1, 4), Now];
        years = [.. Enumerable.Range(Year - 4, 5)];
        Unit = new(Key, null);
        (data, annual, estimates, targets, aggregator, people) = (input.Data, input.Annual, input.Estimates, input.Targets, input.Aggregator, input.People);
        (plhiv, population, Areas) = (input.Plhiv, input.Population, input.Areas);
        context = QualityContext.Create(Cut, new(Year - 4, Year, 1, Cut.Month), Cut);
        if (full) epi = aggregator.Compute(people, context);
    }

    private string Area(CaseRecord r) => input.Area(r);
    private bool Alive(CaseRecord r) => CaseLife.AtCutoff(r, Cut) == LifeState.Alive;
    private bool New(CaseRecord r) => r.DxDate?.Year == Year && r.DxDate <= Cut;
    private int? NewCount => epi?.NewCases.Get($"{Year}");
    private static string N(double? n) => n?.ToString("N0", Vi) ?? "";
    private static string Pct(double? ratio) => ProvinceWord.Percent(ratio);
    private static string Rate(Tt05Result r) => r.SmallDenominator && r.Den > 0 ? $"{N(r.Num)}/{N(r.Den)}" : Pct(r.Value);
    private static string Label(Tt05Span span) => span.Single ? $"Q{span.To}/{span.Year}" : span.IsYear ? $"{span.Year}" : $"{3 * span.To}T/{span.Year}";
    private Tt05Span[] Last(int count) => [.. Enumerable.Range(0, count).Reverse().Select(i => Now.End.Back(i)).Select(p => Tt05Span.OfQuarter(p.Year, p.Quarter))];
    private double? M(string col, Tt05Span span) => data.Measure(col, span, [Unit]).Value;
    private Tt05Result I(string id, Tt05Span span, string? variant = null) => data.Indicator(id, span, [Unit], variant);
    private double? Annual(string key) => annual.Value(AnnualYear, Key, key).Value;
    private static ChartSeries S(string name, IEnumerable<double?> values, string? color = null) =>
        new(name, color, [.. values.Select(v => v ?? double.NaN)]);
    private static string Need(string what) => "Chưa có số liệu: cần " + what + ".";
    private void Empty(string title, string reason, string[] names, params string[] columns) =>
        d.Grid(title, Need(reason) + " Kỳ báo cáo " + Period + ".", [48, .. columns.Select(_ => 18)], ["Nội dung", .. columns],
            names.Select(n => columns.Select(_ => "").Prepend(n).ToArray()));

    public byte[] Render(double createdUtcMs)
    {
        d.Header(Province, Period);
        d.Note(input.Banner);
        Epidemic();
        Activities();
        Goals();
        return d.Build($"Báo cáo {Province} · {Period}", createdUtcMs);
    }
}
