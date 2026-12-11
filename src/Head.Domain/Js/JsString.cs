using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Head.Domain.Js;

/// <summary>
/// Tái hiện các phép xử lý chuỗi của JavaScript mà HEAD 1.0 dùng, ở những chỗ .NET khác JS
/// (thiết kế mục 8.2): tập khoảng trắng của <c>trim()</c> và <c>\s</c>, <c>toLowerCase()</c>, <c>Number()</c>.
/// </summary>
public static partial class JsString
{
    /// <summary>
    /// Các ký tự JS coi là khoảng trắng (WhiteSpace và LineTerminator của ECMAScript), viết để đặt trong một lớp ký tự
    /// của biểu thức chính quy .NET. Khác .NET: JS tính cả U+FEFF, không tính U+0085 và U+180E.
    /// </summary>
    public const string WhitespaceChars = @"\t\n\v\f\r \u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff";

    /// <summary>Tương đương <c>\s</c> của JS.</summary>
    public const string Ws = "[" + WhitespaceChars + "]";

    /// <summary>Tương đương <c>.</c> của JS (không khớp ký tự xuống dòng).</summary>
    public const string AnyButNewline = @"[^\n\r\u2028\u2029]";

    public static bool IsWhitespace(char c) =>
        c is '\t' or '\n' or '\v' or '\f' or '\r' or ' ' or '\u00a0' or '\u1680' or '\u2028' or '\u2029'
            or '\u202f' or '\u205f' or '\u3000' or '\ufeff' || (c >= '\u2000' && c <= '\u200a');

    /// <summary><c>String.prototype.trim()</c>.</summary>
    public static string Trim(string s)
    {
        var start = 0;
        var end = s.Length;
        while (start < end && IsWhitespace(s[start]))
        {
            start++;
        }

        while (end > start && IsWhitespace(s[end - 1]))
        {
            end--;
        }

        return start == 0 && end == s.Length ? s : s[start..end];
    }

    /// <summary>
    /// <c>String.prototype.toLowerCase()</c>: ánh xạ chữ thường đầy đủ của Unicode, không theo ngôn ngữ. Khác
    /// <c>ToLowerInvariant</c> ở hai chỗ: chữ İ (U+0130) thành hai ký tự i + U+0307, và Σ ở cuối từ thành ς (Final_Sigma).
    /// </summary>
    public static string ToLower(string s)
    {
        var lower = s.ToLowerInvariant();
        if (!s.Contains('İ') && !s.Contains('Σ'))
        {
            return lower;
        }

        var sb = new StringBuilder(lower.Length + 4);
        for (var i = 0; i < s.Length; i++)
        {
            sb.Append(s[i] switch
            {
                'İ' => "i̇",
                'Σ' when IsFinalSigma(s, i) => "ς",
                _ => lower[i].ToString(),
            });
        }

        return sb.ToString();
    }

    // Final_Sigma (Unicode, mục 3.13): trước Σ có chữ cái, sau Σ không có chữ cái, bỏ qua các ký tự "case-ignorable".
    private static bool IsFinalSigma(string s, int i)
    {
        var before = i - 1;
        while (before >= 0 && IsCaseIgnorable(s[before]))
        {
            before--;
        }

        if (before < 0 || !char.IsLetter(s[before]))
        {
            return false;
        }

        var after = i + 1;
        while (after < s.Length && IsCaseIgnorable(s[after]))
        {
            after++;
        }

        return after >= s.Length || !char.IsLetter(s[after]);
    }

    private static bool IsCaseIgnorable(char c) =>
        CharUnicodeInfo.GetUnicodeCategory(c) is UnicodeCategory.NonSpacingMark or UnicodeCategory.EnclosingMark
            or UnicodeCategory.Format or UnicodeCategory.ModifierLetter or UnicodeCategory.ModifierSymbol
        || c is '\'' or '.' or ':' or '·' or '’';

    /// <summary><c>String.prototype.substr(start, length)</c>.</summary>
    public static string Substr(string s, int start, int length = int.MaxValue)
    {
        if (start < 0)
        {
            start = Math.Max(s.Length + start, 0);
        }

        if (start >= s.Length || length <= 0)
        {
            return "";
        }

        return s.Substring(start, (int)Math.Min((long)length, s.Length - start));
    }

    /// <summary><c>String.prototype.slice(start, end)</c>.</summary>
    public static string Slice(string s, int start, int? end = null)
    {
        var from = start < 0 ? Math.Max(s.Length + start, 0) : Math.Min(start, s.Length);
        var e = end ?? s.Length;
        var to = e < 0 ? Math.Max(s.Length + e, 0) : Math.Min(e, s.Length);
        return to > from ? s[from..to] : "";
    }

    /// <summary><c>String.prototype.charAt(i)</c>: chuỗi rỗng khi ngoài phạm vi.</summary>
    public static string CharAt(string s, int i) => i >= 0 && i < s.Length ? s[i].ToString() : "";

    /// <summary>Mã ký tự tại i, hoặc -1 khi ngoài phạm vi (JS trả NaN, mọi phép so sánh đều sai).</summary>
    public static int CodeAt(string s, int i) => i >= 0 && i < s.Length ? s[i] : -1;

    /// <summary><c>String.prototype.toUpperCase()</c> cho chữ Việt (đủ dùng cho dữ liệu HIV INFO).</summary>
    public static string ToUpper(string s) => s.ToUpperInvariant();

    [GeneratedRegex(@"^[+-]?(?:[0-9]+\.?[0-9]*(?:[eE][+-]?[0-9]+)?|\.[0-9]+(?:[eE][+-]?[0-9]+)?)\z", RegexOptions.CultureInvariant)]
    private static partial Regex DecimalLiteral();

    /// <summary><c>Number(chuỗi)</c>: chuỗi rỗng là 0, chuỗi không phải số là NaN.</summary>
    public static double ToNumber(string s)
    {
        var t = Trim(s);
        if (t.Length == 0)
        {
            return 0;
        }

        switch (t)
        {
            case "Infinity" or "+Infinity":
                return double.PositiveInfinity;
            case "-Infinity":
                return double.NegativeInfinity;
        }

        if (t.Length > 2 && t[0] == '0' && (t[1] | 0x20) is 'x' or 'o' or 'b')
        {
            var radix = (t[1] | 0x20) switch { 'x' => 16, 'o' => 8, _ => 2 };
            double v = 0;
            foreach (var ch in t.AsSpan(2))
            {
                var digit = ch switch
                {
                    >= '0' and <= '9' => ch - '0',
                    >= 'a' and <= 'z' => ch - 'a' + 10,
                    >= 'A' and <= 'Z' => ch - 'A' + 10,
                    _ => 99,
                };
                if (digit >= radix)
                {
                    return double.NaN;
                }

                v = (v * radix) + digit;
            }

            return v;
        }

        return DecimalLiteral().IsMatch(t)
            ? double.Parse(t, NumberStyles.Float, CultureInfo.InvariantCulture)
            : double.NaN;
    }
}
