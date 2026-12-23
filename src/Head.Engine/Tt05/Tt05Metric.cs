using System.Globalization;

namespace Head.Engine.Tt05;

public enum Tt05Unit { Count, Percent, Ratio }

/// <summary>
/// Một số liệu của màn hình và báo cáo: một cột của biểu ("4.65") hoặc một chỉ số ("CS-06", "CS-03:NCMT.BKT"). Mọi nơi dùng số này đều
/// gọi <see cref="Of"/>, nên cùng ra một kết quả.
/// </summary>
public sealed record Tt05Metric(string Id, string Label, string Topic, bool Compared = true)
{
    public Tt05Indicator? Indicator { get; } = Id.Contains('.') && char.IsDigit(Id[0]) ? null : Tt05IndicatorSet.Default[Id.Split(':')[0]];

    private string? Variant => Id.Split(':') is [_, var v] ? v : null;

    public Tt05Unit Unit => Indicator is null ? Tt05Unit.Count : Indicator.Percent ? Tt05Unit.Percent : Tt05Unit.Ratio;

    /// <summary>Số cuối quý, không phải số cộng trong kỳ.</summary>
    public bool AtEnd => Indicator is null && Tt05Catalog.Default.Column(Id).Accumulation == Tt05Accumulation.Latest;

    public Tt05Result Of(Tt05Analytics analytics, Tt05Span span, IReadOnlyList<Tt05UnitKey> units) =>
        Indicator is null ? analytics.Measure(Id, span, units) : analytics.Indicator(Indicator.Id, span, units, Variant);

    /// <summary>Các cột tạo nên số, để tìm phát hiện "Cần sửa".</summary>
    public IEnumerable<string> Columns => Indicator is null ? [Id]
        : Indicator.Variant(Variant) is var v ? v.Num.Concat(v.Den).Where(c => !c.StartsWith("ext:", StringComparison.Ordinal)) : [];

    public Tt05IndicatorExplanation Explanation
    {
        get
        {
            if (Indicator is not null) return Indicator.Explanation;
            var column = Tt05Catalog.Default.Column(Id);
            var number = Id.Split('.');
            return new(Label, column.Path.Replace(" > ", " · ", StringComparison.Ordinal), column.Accumulation switch
            {
                _ when Id.StartsWith("1.", StringComparison.Ordinal) => "Bảng 1 ghi số cộng dồn từ đầu năm. Kỳ nhiều quý lấy quý mới nhất.",
                Tt05Accumulation.Latest => "Kỳ nhiều quý lấy số của quý mới nhất.",
                Tt05Accumulation.First => "Kỳ nhiều quý lấy số của quý đầu tiên.",
                _ => "Kỳ nhiều quý cộng số của các quý.",
            }, $"Bảng {number[0]}, cột {number[1]}.", "", "");
        }
    }

    /// <summary>Danh sách số liệu trên màn hình, theo thứ tự chủ đề. CS-01, CS-02, CS-05 chỉ dùng trong Word (QĐ-T61).</summary>
    public static IReadOnlyList<Tt05Metric> All { get; } =
    [
        new("1.21", "Người nhận bơm kim tiêm", "harm"),
        new("1.22", "Người nhận bao cao su", "harm"),
        new("1.23", "Người nhận chất bôi trơn", "harm"),
        .. Tt05IndicatorSet.Default["CS-03"].Variants.Select(v => new Tt05Metric("CS-03:" + v.Id, "Độ bao phủ · " + v.Label, "harm")),
        new("2.171", "Lượt xét nghiệm HIV", "test"),
        new("2.174", "Lượt dương tính", "test"),
        new("3.3", "Đang điều trị Methadone", "mmt"),
        new("3.9", "Điều trị Methadone trên 12 tháng", "mmt", Compared: false),
        new("CS-11a", "Tỷ lệ điều trị trên 12 tháng", "mmt"),
        new("3.12", "Bệnh nhân Methadone nhiễm HIV", "mmt", Compared: false),
        new("CS-11b", "Tỷ lệ nhiễm HIV", "mmt"),
        new("3.24", "Bỏ điều trị Methadone", "mmt"),
        new("CS-11c", "Tỷ lệ bỏ điều trị", "mmt"),
        new("4.65", "Đang điều trị ARV", "arv"),
        new("4.23", "Mới điều trị ARV", "arv"),
        new("4.51", "Bỏ trị", "arv"),
        new("4.30", "Điều trị lại", "arv", Compared: false),
        new("QD-T43", "Tỷ số điều trị lại / bỏ trị", "arv"),
        new("4.58", "Tử vong", "arv"),
        new("CS-06", "Tỷ lệ ức chế vi rút", "arv"),
        new("CS-07", "Độ phủ xét nghiệm tải lượng, 4 quý", "arv"),
        new("CS-12b", "95 thứ hai", "arv"),
        new("5.9", "Được điều trị lao tiềm ẩn", "tb"),
        new("CS-08", "Tỷ lệ điều trị lao tiềm ẩn", "tb"),
        new("QD-T57", "Tỷ lệ được điều trị lao", "tb"),
        new("6.4", "Phụ nữ điều trị ARV trước khi có thai", "mtct", Compared: false),
        new("6.5", "Bắt đầu ARV trong thời kỳ mang thai", "mtct", Compared: false),
        new("6.6", "Bắt đầu ARV khi chuyển dạ, đẻ", "mtct", Compared: false),
        new("6.7", "Trẻ đẻ sống", "mtct"),
        new("6.8", "Trẻ được dự phòng ARV", "mtct"),
        new("CS-09a", "Tỷ lệ trẻ được dự phòng ARV", "mtct"),
        new("7.3", "Trẻ được làm PCR lần 1", "mtct"),
        new("7.5", "PCR lần 1 dương tính", "mtct"),
        new("CS-09b", "Tỷ lệ PCR lần 1 dương tính", "mtct"),
        new("8.9", "Dùng PrEP ít nhất 1 lần", "prep"),
        new("8.15", "Đang dùng PrEP", "prep"),
        new("CS-10", "Tỷ lệ còn đang dùng PrEP", "prep"),
        .. Tt05IndicatorSet.Default["CS-10"].Variants.Select(v => new Tt05Metric("CS-10:" + v.Id, "Còn đang dùng PrEP · " + v.Label, "prep", Compared: false)),
        new("8.3", "Khách hàng PrEP mới", "prep"),
        new("9.3", "Lượt truyền thông", "media"),
        new("9.4", "Lượt người được truyền thông", "media"),
        new("CS-13", "Lượt người được truyền thông so với dân số", "media"),
    ];

    private static readonly Dictionary<string, Tt05Metric> ById = All.ToDictionary(m => m.Id, StringComparer.Ordinal);

    public static Tt05Metric? Find(string? id) => id is null ? null : ById.GetValueOrDefault(id);

    public static Tt05Metric Get(string id) => ById[id];
}

/// <summary>Số kiểu Việt cho câu nhận xét và nhãn: "1.234", "12,3%".</summary>
public static class Tt05Text
{
    public static string Number(double value, int digits = 0) =>
        value.ToString("N" + digits, CultureInfo.InvariantCulture).Replace(',', '_').Replace('.', ',').Replace('_', '.');

    /// <summary>Số đã tính viết như màn hình: tỷ lệ làm tròn từ tử số và mẫu số (QĐ-T68).</summary>
    public static string Of(Tt05Result r, Tt05Unit unit) => r.Value is not { } v ? Tt05Analytics.NoValue : unit switch
    {
        Tt05Unit.Percent => Number((double)Tt05Round.Percent(r.Num, r.Den)!.Value, 1) + "%",
        Tt05Unit.Ratio => Number((double)Tt05Round.Ratio(r.Num, r.Den)!.Value, 1),
        _ => Number(v),
    };

    public static string Period(Tt05Period p) => $"Quý {p.Quarter}/{p.Year}";

    public static string Short(Tt05Period p) => $"Q{p.Quarter}/{p.Year}";

    /// <summary>"Quý 3/2026", "9 tháng năm 2026", "Cả năm 2026".</summary>
    public static string Period(Tt05Span span) => span.Single ? Period(span.End) : span.Label;

    /// <param name="change">Chênh lệch đã làm tròn (<see cref="Tt05Round.Change"/>).</param>
    public static string Change(decimal change, Tt05Unit unit)
    {
        var size = (double)Math.Abs(change);
        if (size < (unit == Tt05Unit.Count ? 0.5 : 0.05)) return "Không đổi";
        return (change > 0 ? "Tăng " : "Giảm ") + (unit switch { Tt05Unit.Percent => Number(size, 1) + " điểm %", Tt05Unit.Ratio => Number(size, 1), _ => Number(size) });
    }
}
