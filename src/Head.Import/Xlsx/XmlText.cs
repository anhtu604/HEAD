using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;

namespace Head.Import.Xlsx;

/// <summary>
/// Các hàm xử lý chuỗi XML của SheetJS 0.18.5. Nội dung tệp trong zip được đọc thành "chuỗi nhị phân" (mỗi byte một
/// ký tự) như SheetJS, và chỉ giải mã UTF-8 ở đúng những chỗ SheetJS gọi utf8read.
/// </summary>
internal static class XmlText
{
    /// <summary>Hr (tagregex): mọi thẻ XML.</summary>
    public static readonly Regex Tag = JsRegex.Create(
        @"<[\/\?]?[a-zA-Z0-9:_-]+(?:\s+[^""\s?>\/]+\s*=\s*(?:""[^""]*""|'[^']*'|[^'"">\s=]+))*\s*[\/\?]?>");

    internal static readonly Regex AttrRegex = JsRegex.Create(
        @"([^""\s?>\/]+)\s*=\s*((?:"")([^""]*)(?:"")|(?:')([^']*)(?:')|([^'"">\s]+))");

    private static readonly Regex NsPrefix = JsRegex.Create(@"<(\/?)\w+:");
    private static readonly Regex Entity = JsRegex.Create(@"&(?:quot|apos|gt|lt|amp|#x?([\da-fA-F]+));", ignoreCase: true);
    private static readonly Regex HexEscape = JsRegex.Create(@"_x([\da-fA-F]{4})_", ignoreCase: true);

    /// <summary>Byte → chuỗi nhị phân (mỗi byte một ký tự 0–255).</summary>
    public static string Binary(ReadOnlySpan<byte> bytes) => Encoding.Latin1.GetString(bytes);

    /// <summary>
    /// utf8read của SheetJS khi chạy trong Worker (không có Buffer): đọc chuỗi nhị phân như UTF-8, không kiểm tra byte
    /// tiếp nối. null là undefined, ném lỗi như JS.
    /// </summary>
    public static string Utf8Read(string? e)
    {
        if (e is null)
        {
            throw new InvalidOperationException("TypeError: Cannot read properties of undefined (reading 'length')");
        }

        // Chuỗi toàn ký tự dưới 128 đọc ra chính nó.
        if (!e.AsSpan().ContainsAnyExceptInRange('\0', '\u007f'))
        {
            return e;
        }

        var sb = new StringBuilder(e.Length);
        var t = 0;
        while (t < e.Length)
        {
            int a = e[t++];
            if (a < 128)
            {
                sb.Append((char)a);
                continue;
            }

            var n = t < e.Length ? e[t] : 0;
            t++;
            if (a > 191 && a < 224)
            {
                var s2 = ((a & 31) << 6) | (n & 63);
                sb.Append((char)s2);
                continue;
            }

            var i = t < e.Length ? e[t] : 0;
            t++;
            if (a < 240)
            {
                sb.Append((char)(((a & 15) << 12) | ((n & 63) << 6) | (i & 63)));
                continue;
            }

            var s = t < e.Length ? e[t] : 0;
            t++;
            var f = (((a & 7) << 18) | ((n & 63) << 12) | ((i & 63) << 6) | (s & 63)) - 65536;
            sb.Append((char)(55296 + ((int)((uint)f >> 10) & 1023)));
            sb.Append((char)(56320 + (f & 1023)));
        }

        return sb.ToString();
    }

    /// <summary>Yr (unescapexml): thực thể XML (không phân biệt hoa thường), _xHHHH_, đoạn CDATA giữ nguyên.</summary>
    public static string Unescape(string n)
    {
        // Không có "&", "_" (thực thể, _xHHHH_) và "<" (CDATA): không có gì để thay.
        if (n.AsSpan().IndexOfAny('&', '_', '<') < 0)
        {
            return n;
        }

        var i = n.IndexOf("<![CDATA[", StringComparison.Ordinal);
        if (i == -1)
        {
            var decoded = Entity.Replace(n, m =>
            {
                switch (m.Value)
                {
                    case "&quot;":
                        return "\"";
                    case "&apos;":
                        return "'";
                    case "&gt;":
                        return ">";
                    case "&lt;":
                        return "<";
                    case "&amp;":
                        return "&";
                }

                var digits = m.Groups[1].Success ? m.Groups[1].Value : null;
                var radix = m.Value.Contains('x', StringComparison.Ordinal) ? 16 : 10;
                return JsNumber.FromCharCode(JsNumber.ParseInt(digits, radix)).ToString();
            });
            return HexEscape.Replace(decoded, m => JsNumber.FromCharCode(JsNumber.ParseInt(m.Groups[1].Value, 16)).ToString());
        }

        var s = n.IndexOf("]]>", StringComparison.Ordinal);
        return Unescape(JsString.Slice(n, 0, i)) + JsString.Slice(n, i + 9, s) + Unescape(JsString.Slice(n, s + 3));
    }

    /// <summary>jr (strip_ns trong tên thẻ): bỏ tiền tố namespace đầu tiên.</summary>
    public static string StripNs(string tag) => NsPrefix.Replace(tag, "<$1", 1);

    /// <summary>
    /// Ba thuộc tính r, t, s của thẻ ô như <c>Attributes(e, skipTag: true)</c> cho, không tạo bảng. Chỉ nhận dạng thường gặp:
    /// mọi thuộc tính có tên toàn chữ thường a–z và giá trị trong ngoặc kép ngay sau dấu "="; khi đó mỗi thuộc tính chỉ ghi
    /// đúng một khóa (tên không có namespace, "_", chữ hoa), thuộc tính sau đè thuộc tính trước. Gặp dạng khác thì trả về
    /// false để dùng <see cref="Attributes"/>.
    /// </summary>
    public static bool TryCellAttributes(string e, out string? r, out string? t, out string? s)
    {
        r = t = s = null;
        var hasSpace = false;
        foreach (var ch in e)
        {
            if (ch is ' ' or '\n' or '\r')
            {
                hasSpace = true;
                break;
            }
        }

        if (!hasSpace)
        {
            return true;
        }

        for (var from = 0; XmlScan.NextAttribute(e, from, out var start, out var stop); from = stop)
        {
            var eq = start;
            while (eq < stop && e[eq] is >= 'a' and <= 'z')
            {
                eq++;
            }

            if (eq == start || eq + 1 >= stop || e[eq] != '=' || e[eq + 1] != '"')
            {
                return false;
            }

            var length = eq - start;
            if (length == 1 && e[start] is 'r' or 't' or 's')
            {
                var value = e[(eq + 2)..(stop - 1)];
                switch (e[start])
                {
                    case 'r':
                        r = value;
                        break;
                    case 't':
                        t = value;
                        break;
                    default:
                        s = value;
                        break;
                }
            }
        }

        return true;
    }

    /// <summary>
    /// Gr (parsexmltag): thuộc tính của một thẻ. Khóa "0" là tên thẻ (trừ khi skipTag); tiền tố namespace bị bỏ; tên
    /// không có namespace mà chứa "_" bị cắt ở "_"; mỗi khóa có thêm bản chữ thường (trừ khi noLower). Giá trị giữ nguyên.
    /// </summary>
    public static Dictionary<string, string> Attributes(string e, bool skipTag = false, bool noLower = false)
    {
        var a = new Dictionary<string, string>(StringComparer.Ordinal);
        var n = 0;
        for (; n < e.Length; ++n)
        {
            int c0 = e[n];
            if (c0 is 32 or 10 or 13)
            {
                break;
            }
        }

        if (!skipTag)
        {
            a["0"] = e[..n];
        }

        if (n == e.Length)
        {
            return a;
        }

        for (var from = 0; XmlScan.NextAttribute(e, from, out var start, out var stop); from = stop)
        {
            var h = e[start..stop];
            var i = 0;
            for (; i != h.Length; ++i)
            {
                if (h[i] == '=')
                {
                    break;
                }
            }

            var c = JsString.Trim(h[..i]);
            while (JsString.CodeAt(h, i + 1) == 32)
            {
                ++i;
            }

            var q = JsString.CodeAt(h, i + 1);
            var u = q is 34 or 39 ? 1 : 0;
            var o = JsString.Slice(h, i + 1 + u, h.Length - u);
            var f = c.IndexOf(':');
            if (f < 0)
            {
                var us = c.IndexOf('_');
                if (us > 0)
                {
                    c = c[..us];
                }

                a[c] = o;
                if (!noLower)
                {
                    a[JsString.ToLower(c)] = o;
                }
            }
            else
            {
                var d = (f == 5 && c[..5] == "xmlns" ? "xmlns" : "") + c[(f + 1)..];
                if (a.TryGetValue(d, out var existing) && existing.Length > 0 && JsString.Slice(c, f - 3, f) == "ext")
                {
                    continue;
                }

                a[d] = o;
                if (!noLower)
                {
                    a[JsString.ToLower(d)] = o;
                }
            }
        }

        return a;
    }

    /// <summary>nt (parsexmlbool).</summary>
    public static bool ParseBool(string? v) => v is "1" or "true" or "TRUE";

    /// <summary>Lr (resolve_path).</summary>
    public static string ResolvePath(string path, string basePath)
    {
        if (path.Length > 0 && path[0] == '/')
        {
            return path[1..];
        }

        var result = basePath.Split('/').ToList();
        if (!basePath.EndsWith('/'))
        {
            result.RemoveAt(result.Count - 1);
        }

        var segments = new Queue<string>(path.Split('/'));
        while (segments.Count != 0)
        {
            var seg = segments.Dequeue();
            if (seg == "..")
            {
                if (result.Count > 0)
                {
                    result.RemoveAt(result.Count - 1);
                }
            }
            else if (seg != ".")
            {
                result.Add(seg);
            }
        }

        return string.Join('/', result);
    }
}
