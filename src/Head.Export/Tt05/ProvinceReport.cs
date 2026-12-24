using System.Globalization;
using Head.Engine.Tt05;
using Head.Export.Nd30;

namespace Head.Export.Tt05;

/// <summary>
/// Báo cáo Word công tác phòng, chống HIV/AIDS tuyến Tỉnh (G15). Mọi số lấy từ <see cref="Tt05ProvinceFigures"/>. Mỗi mục chỉ phụ thuộc
/// nguồn nó dùng: thiếu nguồn thì ô để trống và ghi cần tệp nào.
/// </summary>
public sealed partial class ProvinceReport
{
    private const string NeedHiv = "HIV INFO đến ngày chốt", NeedQuarterly = "tệp TT05 quý", NeedPlhiv = "số người nhiễm ước tính";
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private readonly Tt05ProvinceInput input;
    private readonly Tt05ProvinceFigures f;
    private readonly ProvinceWord d = new();
    private readonly string Province, Place, Period, Hiv, Tt, AnnualSource;
    private readonly int Year;
    private readonly DateOnly Cut;
    private readonly Tt05Span Now;

    /// <summary>Các năm của biểu đồ theo năm, tối đa 5; năm không có số thì không vẽ.</summary>
    private readonly Tt05Span[] Years;
    private readonly bool hiv, quarterly;

    /// <summary>Chưa nhập số người nhiễm ước tính. Có các số khác nhau thì không phải thiếu, ghi lý do riêng.</summary>
    private readonly bool lacksPlhiv;

    public ProvinceReport(Tt05ProvinceInput input) : this(input, new(input)) { }

    public ProvinceReport(Tt05ProvinceInput input, Tt05ProvinceFigures figures)
    {
        (this.input, f) = (input, figures);
        (Province, Place, Now, Cut, Year) = (input.Province, input.City ? "thành phố" : "tỉnh", input.Now, input.Cut, input.Now.Year);
        (hiv, quarterly) = (f.Epi is not null, f.HasQuarterly);
        lacksPlhiv = f.Plhiv is null && f.PlhivConflict.Length == 0;
        Period = PeriodName(Now);
        Hiv = $"Nguồn HIV INFO · chốt {Cut:dd/MM/yyyy}.";
        Tt = $"Nguồn TT05 quý · {Period}, đến {QuarterEnd(Now)}.{Lack(f.MissingQuarters)}";
        AnnualSource = $"Nguồn báo cáo năm TT05 · {f.AnnualYear}.";
        Years = [.. Enumerable.Range(1, 4).Reverse().Select(i => Tt05Span.FromStart(Year - i, 4)), Now];
    }

    /// <summary>"9 tháng/2026"; đủ bốn quý thì "năm 2026".</summary>
    public static string PeriodName(Tt05Span span) => span.IsYear ? $"năm {span.Year}" : $"{3 * span.To} tháng/{span.Year}";

    private string Opening => Now.IsYear ? $"năm {Year}" : $"{3 * Now.To} tháng đầu năm {Year}";
    private static string QuarterEnd(Tt05Span span) => $"14/{3 * span.To:00}/{span.Year}";
    private static string N(double? n) => n?.ToString("N0", Vi) ?? "";
    private static string Share(double? num, double? den) => den is > 0 and < 20 && num is not null ? $"{N(num)}/{N(den)}" : ProvinceWord.Percent(num, den);
    private static string Rate(Tt05Result r) => r.Value is null ? "" : Share(r.Num, r.Den);
    private static string Label(Tt05Period p) => $"Q{p.Quarter}/{p.Year}";
    private static string Label(Tt05Span span) => span.Single ? Label(span.End) : span.IsYear ? $"{span.Year}" : $"{3 * span.To}T/{span.Year}";
    private static string Names(IEnumerable<Tt05Period> quarters) => string.Join(", ", quarters.Distinct().Order().Select(Label));
    private Tt05Span Quarter => f.Last(1)[0];
    private Tt05Result M(string column, Tt05Span span) => f.Count(column, span);
    private Tt05Result I(string id, Tt05Span span, string? variant = null) => f.Rate(id, span, variant);
    private static ChartSeries S(string name, IEnumerable<double?> values, string? color = null) =>
        new(name, color, [.. values.Select(v => v ?? double.NaN)]);

    private static string Need(params string?[] what) => "Chưa có số liệu: cần " + string.Join("; ", what.OfType<string>()) + ".";

    /// <summary>Quý trong kỳ không có số: số cộng vẫn hiện, luôn kèm câu này.</summary>
    private static string Lack(IEnumerable<Tt05Period> quarters) => Names(quarters) is { Length: > 0 } names ? $" Thiếu {names}, số cộng chỉ gồm các quý đã có." : "";

    private static string Lack(params Tt05Result[] results) => Lack(results.Where(r => r.Value is not null).SelectMany(r => r.MissingQuarters));

    /// <summary>"9 tháng/2026", thêm "(thiếu Q2/2026)" khi số của câu chưa đủ quý.</summary>
    private string When(params Tt05Result[] results) => Names(results.Where(r => r.Value is not null).SelectMany(r => r.MissingQuarters)) is { Length: > 0 } names ? $"{Period} (thiếu {names})" : Period;

    /// <summary>Câu nhận xét chỉ viết khi có đủ mọi số nêu trong câu.</summary>
    private void Say(string text, params double?[] numbers)
    {
        if (numbers.All(n => n is not null)) d.Comment(text);
        else d.Space();
    }

    /// <summary>Tệp TT05 có quý trước nhưng thiếu quý cuối kỳ.</summary>
    private bool LacksEnd => quarterly && !f.HasQuarter(Now.End);

    private bool Late(params Tt05Result[] results) => results.Any(r => r.Value is null && (r.Reason == Tt05ProvinceFigures.NoEnd || LacksEnd));

    /// <summary>Vì sao số cuối kỳ để trống.</summary>
    private static string Without(string what, Tt05Period end) => $"Chưa có số {what} vì thiếu số {Label(end)}.";

    /// <summary>Câu nhận xét từ số TT05. Để trống vì thiếu quý cuối thì ghi rõ, không chỉ chừa dòng trống.</summary>
    private void Say(string what, string text, params Tt05Result[] results) => Say(what, text, Late(results), results);

    private void Say(string what, string text, bool late, params Tt05Result[] results)
    {
        if (late) d.Note(Without(what, Now.End));
        Say(text, [.. results.Select(r => r.Value)]);
    }

    private void Empty(string title, string reason, string[] names, params string[] columns) =>
        d.Grid(title, Need(reason) + " Kỳ báo cáo " + Period + ".", [48, .. columns.Select(_ => 18)], ["Nội dung", .. columns],
            names.Select(n => columns.Select(_ => "").Prepend(n).ToArray()));

    public byte[] Render(double createdUtcMs)
    {
        d.Header(Place, Province, Period);
        if (input.Banner is { } banner) d.Note(banner);
        Epidemic();
        Activities();
        Goals();
        return d.Build($"Báo cáo {Province} · {Period}", createdUtcMs);
    }
}
