using Head.Domain.Js;

namespace Head.Import.Xlsx;

/// <summary>
/// Bộ quét viết tay thay cho các regex chạy trên từng dòng, từng ô của sheet (khoảng 30 ô mỗi dòng, hàng triệu lần mỗi
/// tệp). Mỗi hàm cho đúng kết quả của regex mà nó thay (cùng vị trí, cùng nhóm); <c>XmlScanParityTests</c> so hai cách
/// trên chuỗi ngẫu nhiên. <c>\w</c> là <c>[A-Za-z0-9_]</c>, <c>\s</c> là khoảng trắng của JS như <see cref="JsRegex"/>.
/// </summary>
internal static class XmlScan
{
    private static bool IsWord(char c) => c is (>= 'A' and <= 'Z') or (>= 'a' and <= 'z') or (>= '0' and <= '9') or '_';

    // Phần "(?:\w+:)?" rồi literal ngay sau "<" hoặc "</": thử có tiền tố trước (lượng từ ? tham lam), không được thì bỏ.
    // \w+ chỉ có thể dừng trước ":" khi lấy hết dãy chữ, nên không cần lùi.
    // limit: chỉ xét s[..limit] (đoạn đang tách là một khúc của chuỗi lớn hơn).
    private static int AfterOptionalPrefix(string s, int j, int limit, ReadOnlySpan<char> literal, ReadOnlySpan<char> next)
    {
        var k = j;
        while (k < limit && IsWord(s[k]))
        {
            k++;
        }

        if (k > j && k < limit && s[k] == ':')
        {
            var end = LiteralAt(s, k + 1, limit, literal, next);
            if (end >= 0)
            {
                return end;
            }
        }

        return LiteralAt(s, j, limit, literal, next);
    }

    // literal rồi (nếu next không rỗng) một ký tự thuộc next; trả vị trí kết thúc hoặc -1.
    private static int LiteralAt(string s, int j, int limit, ReadOnlySpan<char> literal, ReadOnlySpan<char> next)
    {
        if (j > limit || !s.AsSpan(j, limit - j).StartsWith(literal, StringComparison.Ordinal))
        {
            return -1;
        }

        var end = j + literal.Length;
        if (next.IsEmpty)
        {
            return end;
        }

        return end < limit && next.Contains(s[end]) ? end + 1 : -1;
    }

    /// <summary><c>/&lt;\/(?:\w+:)?row&gt;/</c> khớp tại i: vị trí kết thúc, hoặc -1.</summary>
    internal static int RowCloseAt(string s, int i) => RowCloseAt(s, i, s.Length);

    private static int RowCloseAt(string s, int i, int limit) =>
        i + 1 < limit && s[i] == '<' && s[i + 1] == '/' ? AfterOptionalPrefix(s, i + 2, limit, "row>", default) : -1;

    /// <summary>
    /// <c>Regex.Split</c> của <c>/&lt;\/(?:\w+:)?row&gt;/</c> trên khúc s[start..end], trả dần từng phần (không chép cả khúc
    /// và không giữ mọi dòng cùng lúc).
    /// </summary>
    internal static IEnumerable<string> SplitRows(string s, int start, int end)
    {
        var last = start;
        var i = s.IndexOf('<', start, end - start);
        while (i >= 0)
        {
            var stop = RowCloseAt(s, i, end);
            if (stop < 0)
            {
                i = i + 1 < end ? s.IndexOf('<', i + 1, end - i - 1) : -1;
                continue;
            }

            yield return s[last..i];
            last = stop;
            i = stop < end ? s.IndexOf('<', stop, end - stop) : -1;
        }

        yield return s[last..end];
    }

    /// <summary><c>/&lt;(?:\w+:)?c[ \/&gt;]/</c> khớp tại i: vị trí kết thúc, hoặc -1.</summary>
    internal static int CellOpenAt(string s, int i) =>
        i < s.Length && s[i] == '<' ? AfterOptionalPrefix(s, i + 1, s.Length, "c", " />") : -1;

    /// <summary><c>/&lt;\/(?:\w+:)?v&gt;/</c> khớp tại i: vị trí kết thúc, hoặc -1.</summary>
    internal static int ValueCloseAt(string s, int i) =>
        i + 1 < s.Length && s[i] == '<' && s[i + 1] == '/' ? AfterOptionalPrefix(s, i + 2, s.Length, "v>", default) : -1;

    /// <summary><c>Regex.Split</c> của .NET (giữ cả phần rỗng ở đầu, cuối) với một mẫu luôn bắt đầu bằng "&lt;".</summary>
    internal static string[] SplitAt(string s, Func<string, int, int> matchAt)
    {
        List<string>? parts = null;
        var last = 0;
        var i = s.IndexOf('<');
        while (i >= 0)
        {
            var end = matchAt(s, i);
            if (end < 0)
            {
                i = s.IndexOf('<', i + 1);
                continue;
            }

            (parts ??= []).Add(s[last..i]);
            last = end;
            i = end < s.Length ? s.IndexOf('<', end) : -1;
        }

        if (parts is null)
        {
            return [s];
        }

        parts.Add(s[last..]);
        return [.. parts];
    }

    /// <summary>
    /// <c>/r=["']([^"']*)["']/</c>: lần khớp đầu tiên; value là nhóm 1.
    /// </summary>
    internal static bool FindRAttr(string s, out string value)
    {
        var i = s.IndexOf("r=", StringComparison.Ordinal);
        while (i >= 0)
        {
            var q = i + 2;
            if (q < s.Length && s[q] is '"' or '\'')
            {
                var k = q + 1;
                while (k < s.Length && s[k] is not ('"' or '\''))
                {
                    k++;
                }

                if (k < s.Length)
                {
                    value = s[(q + 1)..k];
                    return true;
                }
            }

            i = s.IndexOf("r=", i + 1, StringComparison.Ordinal);
        }

        value = "";
        return false;
    }

    /// <summary>
    /// Phần nhanh của <c>/&lt;(?:\w+:)?v(?: xml:space="preserve")?(?:[^&gt;]*)&gt;([\s\S]*?)&lt;\/(?:\w+:)?v&gt;/</c> khi chuỗi
    /// mở đầu bằng "&lt;v&gt;" (cách Excel ghi): khi đó lần khớp đầu tiên bắt đầu ở 0 và nhóm 1 chạy tới thẻ đóng gần nhất.
    /// Trả false khi không dùng được đường nhanh (cần chạy regex).
    /// </summary>
    internal static bool TryPlainValue(string body, out string value)
    {
        value = "";
        if (!body.StartsWith("<v>", StringComparison.Ordinal))
        {
            return false;
        }

        var i = body.IndexOf('<', 3);
        while (i >= 0)
        {
            if (ValueCloseAt(body, i) >= 0)
            {
                value = body[3..i];
                return true;
            }

            i = body.IndexOf('<', i + 1);
        }

        return false;
    }

    /// <summary>
    /// Chuỗi chắc chắn không khớp <c>/&lt;(?:\w+:)?f…/</c> và <c>/&lt;f[^&gt;]*\/&gt;/</c>: không có "&lt;f" và không có ":f".
    /// </summary>
    internal static bool HasNoFormula(ReadOnlySpan<char> body) =>
        !body.Contains("<f", StringComparison.Ordinal) && !body.Contains(":f", StringComparison.Ordinal);

    private static bool IsNameChar(char c) => c is not ('"' or '?' or '>' or '/') && !JsString.IsWhitespace(c);

    /// <summary>
    /// Lần khớp kế tiếp từ <paramref name="from"/> của
    /// <c>/([^"\s?&gt;\/]+)\s*=\s*((?:")([^"]*)(?:")|(?:')([^']*)(?:')|([^'"&gt;\s]+))/g</c>. Trả false khi hết.
    /// Tên tham lam rồi lùi dần; \s* trước và sau "=" không cần lùi vì sau đó không ký tự trắng nào khớp được.
    /// </summary>
    internal static bool NextAttribute(string e, int from, out int start, out int end)
    {
        for (var p = from; p < e.Length; p++)
        {
            if (!IsNameChar(e[p]))
            {
                continue;
            }

            var max = p;
            while (max < e.Length && IsNameChar(e[max]))
            {
                max++;
            }

            for (var nameEnd = max; nameEnd > p; nameEnd--)
            {
                var k = nameEnd;
                while (k < e.Length && JsString.IsWhitespace(e[k]))
                {
                    k++;
                }

                if (k >= e.Length || e[k] != '=')
                {
                    continue;
                }

                k++;
                while (k < e.Length && JsString.IsWhitespace(e[k]))
                {
                    k++;
                }

                if (k >= e.Length)
                {
                    continue;
                }

                var c = e[k];
                if (c is '"' or '\'')
                {
                    var close = e.IndexOf(c, k + 1);
                    if (close < 0)
                    {
                        continue;
                    }

                    start = p;
                    end = close + 1;
                    return true;
                }

                if (c == '>')
                {
                    continue;
                }

                var v = k;
                while (v < e.Length && e[v] is not ('\'' or '"' or '>') && !JsString.IsWhitespace(e[v]))
                {
                    v++;
                }

                start = p;
                end = v;
                return true;
            }
        }

        start = end = -1;
        return false;
    }
}
