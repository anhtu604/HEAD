using System.Globalization;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Text;

namespace Head.Engine.Intake;

/// <summary>
/// Che định danh trong khung rà soát gộp trùng, chép <c>maskName</c>, <c>maskIdNumber</c>, <c>maskPatientCode</c>,
/// <c>formatPatientCode</c>, <c>formatGroupKey</c> của <c>HEADDedup</c> (legacy/src/app.js).
/// </summary>
public static class DedupMask
{
    private static readonly Regex Spaces = JsRegex.Create(@"\s+");
    private static readonly CultureInfo Vietnamese = CultureInfo.GetCultureInfo("vi-VN");

    /// <summary><c>maskName</c>: chữ cái đầu viết hoa của mỗi từ kèm dấu chấm ("N. V. H."); trống là "—".</summary>
    public static string Name(string? name)
    {
        var s = TextNormalizer.Clean(name);
        if (s.Length == 0)
        {
            return "—";
        }

        return string.Join(" ", Spaces.Split(s).Where(w => w.Length > 0).Select(w =>
        {
            var first = char.IsSurrogatePair(w, 0) ? w[..2] : w[..1];
            return first.ToUpper(Vietnamese) + ".";
        }));
    }

    /// <summary><c>maskIdNumber</c>: bỏ khoảng trắng, chỉ giữ 4 ký tự cuối; trống là "—".</summary>
    public static string IdNumber(string? value)
    {
        var s = Spaces.Replace(TextNormalizer.Clean(value), "");
        if (s.Length == 0)
        {
            return "—";
        }

        return s.Length <= 4 ? new string('*', s.Length) : new string('*', s.Length - 4) + s[^4..];
    }

    /// <summary><c>maskPatientCode</c>: giữ 1, 2 hoặc 3 ký tự hai đầu tùy độ dài (đếm theo ký tự Unicode).</summary>
    public static string PatientCode(string? code)
    {
        var s = TextNormalizer.Clean(code);
        if (s.Length == 0)
        {
            return "—";
        }

        var chars = CodePoints(s);
        var n = chars.Count;
        if (n <= 3)
        {
            return new string('*', n);
        }

        if (n <= 6)
        {
            return chars[0] + new string('*', n - 2) + chars[^1];
        }

        var keep = n <= 8 ? 2 : 3;
        var mid = Math.Max(3, n - (keep * 2));
        return string.Concat(chars.Take(keep)) + new string('*', mid) + string.Concat(chars.Skip(n - keep));
    }

    /// <summary><c>formatPatientCode</c>: mã đủ khi tuyến được xem định danh, ngược lại mã che; trống là "—".</summary>
    public static string FormatPatientCode(string? code, bool allowIdentified)
    {
        var s = TextNormalizer.Clean(code);
        return s.Length == 0 ? "—" : allowIdentified ? s : PatientCode(s);
    }

    /// <summary><c>formatGroupKey</c>: họ tên | giới | năm sinh | giá trị bước; không hiện định danh thì che họ tên, số giấy tờ.</summary>
    public static string GroupKey(DedupGroup group, bool reveal)
    {
        ArgumentNullException.ThrowIfNull(group);
        if (reveal)
        {
            return DedupList.FullKey(group);
        }

        static string Or(string s) => s.Length > 0 ? s : "—";
        var kp = group.KeyParts;
        var step = group.Step == Deduplicator.StepDx ? Or(kp.StepValue) : IdNumber(kp.StepValue);
        return $"{Name(kp.Name)} | {Or(kp.Sex)} | {Or(kp.Birth)} | {step}";
    }

    private static List<string> CodePoints(string s)
    {
        var list = new List<string>(s.Length);
        for (var i = 0; i < s.Length;)
        {
            var len = char.IsSurrogatePair(s, i) ? 2 : 1;
            list.Add(s.Substring(i, len));
            i += len;
        }

        return list;
    }
}
