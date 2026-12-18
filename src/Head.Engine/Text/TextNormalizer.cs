using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;

namespace Head.Engine.Text;

/// <summary>Chuẩn hóa văn bản của HEAD 1.0 (legacy/src/app.js: <c>H</c>, <c>G</c>, <c>at</c>, <c>ne</c>, <c>ee</c>, <c>xe</c>, <c>P</c>, <c>Rt</c>).</summary>
public static partial class TextNormalizer
{
    /// <summary><c>H</c>: bỏ BOM, ký tự rộng 0; đổi khoảng trắng không ngắt thành khoảng trắng; cắt hai đầu.</summary>
    private static readonly System.Buffers.SearchValues<char> CleanChars = System.Buffers.SearchValues.Create("\ufeff\u200b\u200c\u200d\u00a0");

    public static string Clean(string? s)
    {
        if (string.IsNullOrEmpty(s))
        {
            return "";
        }

        // Không có ký tự cần bỏ hoặc đổi: chỉ còn cắt khoảng trắng hai đầu.
        if (s.AsSpan().IndexOfAny(CleanChars) < 0)
        {
            return JsString.Trim(s);
        }

        var sb = new StringBuilder(s.Length);
        foreach (var c in s)
        {
            if (c is '\ufeff' or '\u200b' or '\u200c' or '\u200d')
            {
                continue;
            }

            sb.Append(c == '\u00a0' ? ' ' : c);
        }

        return JsString.Trim(sb.ToString());
    }

    /// <summary>Bỏ dấu: chữ thường, tách dấu (NFD), bỏ dấu kết hợp U+0300–U+036F, đ thành d.</summary>
    private static string Fold(string cleaned)
    {
        var nfd = JsString.ToLower(cleaned).Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(nfd.Length);
        foreach (var c in nfd)
        {
            if (c is >= '̀' and <= 'ͯ')
            {
                continue;
            }

            sb.Append(c == 'đ' ? 'd' : c);
        }

        return sb.ToString();
    }

    [GeneratedRegex("^thanh pho" + JsString.Ws + "+", RegexOptions.CultureInvariant)]
    private static partial Regex ThanhPhoPrefix();

    [GeneratedRegex("^tp\\.?" + JsString.Ws + "*", RegexOptions.CultureInvariant)]
    private static partial Regex TpPrefix();

    [GeneratedRegex("^tinh" + JsString.Ws + "+", RegexOptions.CultureInvariant)]
    private static partial Regex TinhPrefix();

    [GeneratedRegex(JsString.Ws + "+", RegexOptions.CultureInvariant)]
    private static partial Regex WhitespaceRun();

    /// <summary><c>G</c>: khóa tên tỉnh, bỏ dấu, bỏ tiền tố "thành phố", "tp", "tỉnh", gộp khoảng trắng.</summary>
    public static string ProvinceKey(string? s)
    {
        var t = Fold(Clean(s));
        t = ThanhPhoPrefix().Replace(t, "", 1);
        t = TpPrefix().Replace(t, "", 1);
        t = TinhPrefix().Replace(t, "", 1);
        return WhitespaceRun().Replace(t, " ");
    }

    /// <summary><c>at</c>: khóa so khớp chỉ gồm a–z, 0–9.</summary>
    public static string AlnumKey(string? s) => KeepAlnum(Fold(Clean(s)));

    private static string KeepAlnum(string s)
    {
        var sb = new StringBuilder(s.Length);
        foreach (var c in s)
        {
            if (c is (>= 'a' and <= 'z') or (>= '0' and <= '9'))
            {
                sb.Append(c);
            }
        }

        return sb.ToString();
    }

    /// <summary>
    /// <c>ne</c>: chữ thường, mỗi từ chuyển dấu thanh (huyền, sắc, ngã, hỏi, nặng) ra cuối từ rồi ghép lại (NFC), để
    /// "hoà" và "hòa" cho cùng một khóa.
    /// </summary>
    public static string ToneLast(string? s)
    {
        var nfd = JsString.ToLower(Clean(s)).Normalize(NormalizationForm.FormD);
        var words = WhitespaceRun().Split(nfd);
        var parts = new List<string>(words.Length);
        foreach (var word in words)
        {
            if (word.Length == 0)
            {
                continue;
            }

            var sb = new StringBuilder(word.Length);
            char? tone = null;
            foreach (var c in word)
            {
                if (c is '̀' or '́' or '̃' or '̉' or '̣')
                {
                    tone = c;
                }
                else
                {
                    sb.Append(c);
                }
            }

            if (tone is { } t)
            {
                sb.Append(t);
            }

            parts.Add(sb.ToString().Normalize(NormalizationForm.FormC));
        }

        return string.Join(' ', parts);
    }

    [GeneratedRegex("^(xã|xa|phường|phuong|thị trấn|thi tran|đặc khu|dac khu)" + JsString.Ws + "+", RegexOptions.CultureInvariant)]
    private static partial Regex CommunePrefix();

    /// <summary><c>ee</c>: ba mức khóa tên xã: nguyên tên, bỏ tiền tố hành chính, bỏ tiền tố và bỏ dấu.</summary>
    public static string[] CommuneKeys(string? s)
    {
        var e = JsString.ToLower(Clean(s)).Normalize(NormalizationForm.FormC);
        var n = CommunePrefix().Replace(e, "", 1);
        return [ToneLast(e), ToneLast(n), ProvinceKey(n)];
    }

    /// <summary>Khóa lưu cách ghép theo bộ tiêu đề. Giữ dấu câu và tiền tố trong tiêu đề.</summary>
    public static string HeaderSignatureKey(string? text) => WhitespaceRun().Replace(Fold(Clean(text)), " ");

    /// <summary><c>xe</c>: khóa tiêu đề cột.</summary>
    public static string HeaderKey(string? s) => KeepAlnum(ProvinceKey(s));

    /// <summary><c>P</c>: tìm cột đầu tiên trong <paramref name="headers"/> khớp một tên chấp nhận, theo thứ tự tên.</summary>
    public static string FindColumn(IReadOnlyList<string> headers, IEnumerable<string> acceptedNames)
    {
        foreach (var name in acceptedNames)
        {
            var key = HeaderKey(name);
            foreach (var h in headers)
            {
                if (HeaderKey(h) == key)
                {
                    return h;
                }
            }
        }

        return "";
    }

    [GeneratedRegex("^(Tỉnh|Thành phố|TP\\.?)" + JsString.Ws + "+", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ProvincePrefixDisplay();

    /// <summary><c>Rt</c>: bỏ tiền tố "Tỉnh", "Thành phố", "TP." khi hiển thị.</summary>
    public static string StripProvincePrefix(string? s) => ProvincePrefixDisplay().Replace(s ?? "", "", 1);
}
