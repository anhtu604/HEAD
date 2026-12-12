using System.Text;
using System.Text.RegularExpressions;

namespace Head.Domain.Js;

/// <summary>
/// Dựng <see cref="Regex"/> .NET từ mẫu viết theo cú pháp JS, giữ nghĩa của JS: \s gồm cả NBSP, khoảng trắng Unicode,
/// U+FEFF, U+2028/2029; \d và \w chỉ là ASCII; \b theo \w ASCII; dấu chấm không khớp \n, \r, U+2028, U+2029; $ chỉ
/// khớp cuối chuỗi (không khớp trước \n cuối như .NET). [\s\S] giữ nguyên (mọi ký tự).
/// </summary>
public static class JsRegex
{
    private static readonly string WsChars = "\\t\\n\\v\\f\\r\\p{Zs}\\p{Zl}\\p{Zp}" + (char)0xFEFF;
    private static readonly string LineTerminators = "\\n\\r\\p{Zl}\\p{Zp}";
    private const string WordChars = "A-Za-z0-9_";

    public static Regex Create(string js, bool ignoreCase = false)
    {
        var options = RegexOptions.CultureInvariant | RegexOptions.Compiled;
        if (ignoreCase)
        {
            options |= RegexOptions.IgnoreCase;
        }

        return new Regex(Translate(js), options);
    }

    public static string Translate(string js)
    {
        var sb = new StringBuilder(js.Length + 16);
        var inClass = false;
        for (var i = 0; i < js.Length; i++)
        {
            var c = js[i];
            if (c == '\\' && i + 1 < js.Length)
            {
                var n = js[++i];
                if (inClass)
                {
                    switch (n)
                    {
                        case 's':
                            sb.Append(WsChars);
                            break;
                        case 'd':
                            sb.Append("0-9");
                            break;
                        case 'w':
                            sb.Append(WordChars);
                            break;
                        case 'S' or 'D' or 'W':
                            throw new NotSupportedException("Lớp phủ định trong [...] chưa hỗ trợ: " + js);
                        default:
                            sb.Append('\\').Append(n);
                            break;
                    }
                }
                else
                {
                    switch (n)
                    {
                        case 's':
                            sb.Append('[').Append(WsChars).Append(']');
                            break;
                        case 'S':
                            sb.Append("[^").Append(WsChars).Append(']');
                            break;
                        case 'd':
                            sb.Append("[0-9]");
                            break;
                        case 'D':
                            sb.Append("[^0-9]");
                            break;
                        case 'w':
                            sb.Append('[').Append(WordChars).Append(']');
                            break;
                        case 'W':
                            sb.Append("[^").Append(WordChars).Append(']');
                            break;
                        case 'b':
                            sb.Append("(?:(?<=[").Append(WordChars).Append("])(?![").Append(WordChars).Append("])|(?<![")
                                .Append(WordChars).Append("])(?=[").Append(WordChars).Append("]))");
                            break;
                        default:
                            sb.Append('\\').Append(n);
                            break;
                    }
                }

                continue;
            }

            if (inClass)
            {
                if (c == ']')
                {
                    inClass = false;
                }

                sb.Append(c);
                continue;
            }

            switch (c)
            {
                case '[':
                    // [\s\S] và [\S\s]: mọi ký tự.
                    if (string.CompareOrdinal(js, i, "[\\s\\S]", 0, 6) == 0 || string.CompareOrdinal(js, i, "[\\S\\s]", 0, 6) == 0)
                    {
                        sb.Append("[\\s\\S]");
                        i += 5;
                        break;
                    }

                    inClass = true;
                    sb.Append('[');
                    if (i + 1 < js.Length && js[i + 1] == '^')
                    {
                        sb.Append('^');
                        i++;
                    }

                    // "]" đứng đầu lớp là ký tự thường trong .NET nhưng là lớp rỗng trong JS; mẫu của SheetJS không dùng.
                    break;
                case '.':
                    sb.Append("[^").Append(LineTerminators).Append(']');
                    break;
                case '$':
                    sb.Append("\\z");
                    break;
                default:
                    sb.Append(c);
                    break;
            }
        }

        return sb.ToString();
    }
}
