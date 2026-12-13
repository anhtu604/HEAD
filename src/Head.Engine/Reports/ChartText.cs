using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Tiers;

namespace Head.Engine.Reports;

/// <summary>
/// Chữ của biểu đồ khi xuất Excel, trình chiếu (legacy/src/app.js: <c>chartExportText</c>, <c>chartExportPeriodText</c>,
/// <c>chartExportYears</c>, <c>chartExportMonths</c>, <c>chartExportXml</c>): bỏ ký tự XML không cho phép, đổi ngày kiểu
/// "2026-12-01", "Dec 1, 2026" sang dd/mm/yyyy và "tháng 1–6 các năm" sang "T1/2022–2026–T6/2022–2026".
/// </summary>
public static class ChartText
{
    private static readonly string[] MonthNames =
        ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

    private static readonly string MonthPattern =
        string.Join("|", MonthNames.Select(m => m.Length > 3 ? m[..3] + "(?:" + m[3..] + ")?" : m));

    private static readonly Regex IsoDate = JsRegex.Create(@"\b(\d{4})-(\d{2})-(\d{2})(?!\d)");
    private static readonly Regex MonthDayYear = JsRegex.Create(@"\b(" + MonthPattern + @")\.?\s+(\d{1,2}),?\s+(\d{4})\b", ignoreCase: true);
    private static readonly Regex DayMonthYear = JsRegex.Create(@"\b(\d{1,2})\s+(" + MonthPattern + @")\.?\s+(\d{4})\b", ignoreCase: true);
    private static readonly Regex MonthYear = JsRegex.Create(@"\b(" + MonthPattern + @")\.?[ /-]+(\d{4})\b", ignoreCase: true);
    private static readonly Regex YearsMonths = JsRegex.Create(@"\b(\d{4}(?:–\d{4})?), tháng ((?:\d{1,2}(?:–\d{1,2})?)(?: và \d{1,2}(?:–\d{1,2})?)*)");
    private static readonly Regex SlashDate = JsRegex.Create(@"\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b");
    private static readonly Regex MonthsOfYears = JsRegex.Create(@"tháng ((?:\d{1,2}(?:–\d{1,2})?)(?: và \d{1,2}(?:–\d{1,2})?)*) các năm");
    private static readonly Regex DayMonth = JsRegex.Create(@"ngày \d{1,2}\/\d{1,2}(?![\d/])");

    /// <summary>Bỏ ký tự ngoài tập XML 1.0 cho phép (ký tự điều khiển, nửa cặp thay thế lẻ, U+FFFE, U+FFFF).</summary>
    public static string XmlSafe(string? value)
    {
        var s = value ?? "";
        StringBuilder? sb = null;
        for (var i = 0; i < s.Length; i++)
        {
            var c = s[i];
            bool keep;
            var pair = false;
            if (char.IsHighSurrogate(c) && i + 1 < s.Length && char.IsLowSurrogate(s[i + 1]))
            {
                keep = true;
                pair = true;
            }
            else
            {
                keep = c is '\t' or '\n' or '\r' || (c >= 0x20 && c <= 0xD7FF) || (c >= 0xE000 && c <= 0xFFFD);
            }

            if (!keep && sb is null)
            {
                sb = new StringBuilder(s.Length);
                sb.Append(s, 0, i);
            }

            if (keep && sb is not null)
            {
                sb.Append(c);
                if (pair)
                {
                    sb.Append(s[i + 1]);
                }
            }

            if (pair)
            {
                i++;
            }
        }

        return sb?.ToString() ?? s;
    }

    /// <summary><c>chartExportXml</c>: <see cref="XmlSafe"/> rồi thoát &amp; &lt; &gt; " '.</summary>
    public static string Xml(string? value)
    {
        var s = XmlSafe(value);
        var sb = new StringBuilder(s.Length + 8);
        foreach (var c in s)
        {
            sb.Append(c switch
            {
                '&' => "&amp;",
                '<' => "&lt;",
                '>' => "&gt;",
                '"' => "&quot;",
                '\'' => "&apos;",
                _ => c.ToString(),
            });
        }

        return sb.ToString();
    }

    private static int MonthNumber(string name)
    {
        var head = name[..3].ToLowerInvariant();
        return Array.FindIndex(MonthNames, m => m.ToLowerInvariant().StartsWith(head, StringComparison.Ordinal)) + 1;
    }

    private static string Pad(string part) => part.PadLeft(2, '0');

    private static string Pad(int part) => Pad(JsNumber.Int(part));

    private static string Day(string d, string m, string y) => Pad(d) + "/" + Pad(m) + "/" + y;

    /// <summary><c>chartExportYears</c>: "2022–2026", một năm thì năm đó, không có năm thì rỗng.</summary>
    public static string Years(IReadOnlyList<string> years) =>
        years.Count > 1 ? years[0] + "–" + years[^1] : years.Count == 1 ? years[0] : "";

    /// <summary><c>chartExportMonths</c>: "1–6 và 9" với năm "2022–2026" thành "T1/2022–2026–T6/2022–2026 và T9/2022–2026".</summary>
    public static string Months(string ranges, string years) =>
        string.Join(" và ", ranges.Split(" và ").Select(range => string.Join("–", range.Split('–').Select(month => "T" + month + "/" + years))));

    /// <summary><c>chartExportText</c>.</summary>
    public static string Text(string? value)
    {
        var s = XmlSafe(value);
        s = IsoDate.Replace(s, m => Day(m.Groups[3].Value, m.Groups[2].Value, m.Groups[1].Value));
        s = MonthDayYear.Replace(s, m => Day(m.Groups[2].Value, Pad(MonthNumber(m.Groups[1].Value)), m.Groups[3].Value));
        s = DayMonthYear.Replace(s, m => Day(m.Groups[1].Value, Pad(MonthNumber(m.Groups[2].Value)), m.Groups[3].Value));
        s = MonthYear.Replace(s, m => "T" + JsNumber.Int(MonthNumber(m.Groups[1].Value)) + "/" + m.Groups[2].Value);
        s = YearsMonths.Replace(s, m => Months(m.Groups[2].Value, m.Groups[1].Value));
        return SlashDate.Replace(s, m => Day(m.Groups[1].Value, m.Groups[2].Value, m.Groups[3].Value));
    }

    /// <summary><c>chartExportPeriodText</c>: như <see cref="Text"/>, tháng của các năm ghi kèm năm, ngày trong năm ghi đủ ngày chốt.</summary>
    public static string PeriodText(string? value, IReadOnlyList<string> years, DateOnly? cutoff)
    {
        var text = Text(value);
        var span = Years(years);
        if (span.Length == 0)
        {
            return text;
        }

        var local = MonthsOfYears.Replace(text, m => Months(m.Groups[1].Value, span));
        return cutoff is { } z ? DayMonth.Replace(local, "ngày " + Kvpn.DateLabel(z)) : local;
    }
}
