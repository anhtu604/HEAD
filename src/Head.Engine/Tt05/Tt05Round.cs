using System.Numerics;

namespace Head.Engine.Tt05;

/// <summary>
/// Làm tròn tỷ lệ TT05 (QĐ-T68): một lần, một chữ số thập phân, đúng nửa thì ra xa số 0, theo giá trị thật của tử số/mẫu số. Phép tính
/// dùng số nguyên, vì 23/80 lưu dạng số thực hơi nhỏ hơn 0,2875. Giao diện có bản cùng quy tắc ở <c>work/tt05View.ts</c>.
/// </summary>
public static class Tt05Round
{
    /// <summary>Tỷ lệ phần trăm của <paramref name="num"/>/<paramref name="den"/>, ví dụ 28,8; mẫu số không dương thì null.</summary>
    public static decimal? Percent(double? num, double? den) => Share(num, den, 100);

    /// <summary>Tỷ số một chữ số thập phân, ví dụ 0,8.</summary>
    public static decimal? Ratio(double? num, double? den) => Share(num, den, 1);

    /// <summary>Chênh lệch a/b − c/d theo điểm phần trăm.</summary>
    public static decimal? Points(double? a, double? b, double? c, double? d) => Gap(a, b, c, d, 100);

    /// <summary>Chênh lệch hai kết quả cùng loại theo cách hiện trên màn hình; số lượng thì giữ nguyên.</summary>
    public static decimal? Change(Tt05Result now, Tt05Result before, Tt05Unit unit) => unit == Tt05Unit.Count
        ? now.Value is { } x && before.Value is { } y ? (decimal)(x - y) : null
        : Gap(now.Num, now.Den, before.Num, before.Den, unit == Tt05Unit.Percent ? 100 : 1);

    /// <summary>So hai tỷ lệ a/b và c/d theo giá trị thật, không theo số đã làm tròn. Hai mẫu số phải dương.</summary>
    public static int Compare(double a, double b, double c, double d) => (Exact(a) * Exact(d)).CompareTo(Exact(c) * Exact(b));

    private static decimal? Share(double? num, double? den, int scale) => Usable(num, den) ? Tenths(Exact(num!.Value) * scale, Exact(den!.Value)) : null;

    private static decimal? Gap(double? a, double? b, double? c, double? d, int scale) => Usable(a, b) && Usable(c, d)
        ? Tenths(((Exact(a!.Value) * Exact(d!.Value)) - (Exact(c!.Value) * Exact(b!.Value))) * scale, Exact(b.Value) * Exact(d.Value)) : null;

    private static bool Usable(double? num, double? den) => num is { } a && double.IsFinite(a) && den is { } b && double.IsFinite(b) && b > 0;

    /// <summary>Số của tệp là số đếm; số lẻ (hiếm) giữ đến sáu chữ số thập phân. Hai vế cùng nhân một triệu nên thương không đổi.</summary>
    private static BigInteger Exact(double v) => (new BigInteger(Math.Truncate(v)) * 1_000_000) + new BigInteger(Math.Round((v - Math.Truncate(v)) * 1_000_000));

    private static decimal Tenths(BigInteger num, BigInteger den)
    {
        var tenths = ((BigInteger.Abs(num) * 20) + den) / (den * 2);
        return (decimal)(num.Sign < 0 ? -tenths : tenths) / 10;
    }
}
