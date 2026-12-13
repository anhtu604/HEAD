using System.Globalization;
using System.Numerics;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Export.Xlsx;

namespace Head.Export.Nd30;

/// <summary>
/// Các hàm định dạng của lõi báo cáo NĐ30 (legacy/src/modules/report/nd30-core.js) và của <c>window.HEADDateVi</c>
/// (legacy/src/app.js) mà lõi gọi: số nguyên, số thập phân, ngày dd/mm/yyyy, quý, ô ngày của Excel, tên trang.
/// </summary>
public static class Nd30Format
{
    private static readonly NumberFormatInfo ViGroups = new() { NumberGroupSeparator = ".", NumberGroupSizes = [3], NegativeSign = "-" };

    /// <summary><c>fmtInt</c>: làm tròn kiểu <c>Math.round</c> rồi <c>toLocaleString("vi-VN")</c>; số không hữu hạn là "0".</summary>
    public static string Int(double v)
    {
        if (!double.IsFinite(v))
        {
            return "0";
        }

        var r = JsNumber.Round(v);
        if (r == 0)
        {
            return double.IsNegative(r) ? "-0" : "0";
        }

        return new BigInteger(r).ToString("#,0", ViGroups);
    }

    /// <summary><c>fmtInt(x)</c> với x lấy từ số liệu JSON (<c>Number(x)</c>).</summary>
    public static string Int(JsonNode? n) => Int(JsNode.Number(n));

    /// <summary><c>fmtDec</c>: <c>toFixed(digits)</c> với dấu phẩy thập phân; số không hữu hạn là "–".</summary>
    public static string Dec(double v, int digits = 2) =>
        double.IsFinite(v) ? ReplaceFirst(JsNumber.ToFixed(v, digits), ".", ",") : "–";

    public static string Dec(JsonNode? n, int digits = 2) => Dec(JsNode.Number(n), digits);

    /// <summary><c>x.toFixed(digits).replace(".", ",")</c> (không đổi số không hữu hạn).</summary>
    public static string FixedComma(double v, int digits) => ReplaceFirst(JsNumber.ToFixed(v, digits), ".", ",");

    /// <summary><c>fmtDateStamp</c>: yyyyMMdd theo giờ Việt Nam của thời điểm xuất (mili giây UTC).</summary>
    public static string DateStamp(double exportUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(exportUtcMs));
        return JsNumber.ToString(f.Year) + (f.Month + 1).ToString("00", CultureInfo.InvariantCulture)
            + f.Day.ToString("00", CultureInfo.InvariantCulture);
    }

    /// <summary><c>formatNd30DateBlank</c>: "<địa danh>, ngày ... tháng ... năm 20...".</summary>
    public static string DateBlank(string? place)
    {
        var loc = JsString.Trim(place ?? "");
        return (loc.Length > 0 ? loc : "......") + ", ngày ... tháng ... năm 20...";
    }

    /// <summary><c>formatCutoffDdMmYyyy(cutoffDate, cutoffIso)</c>.</summary>
    public static string Cutoff(JsonNode? cutoffDate, JsonNode? cutoffIso)
    {
        var fromIso = JsNode.Truthy(cutoffIso) ? DateVi(cutoffIso, "") : "";
        if (fromIso.Length > 0)
        {
            return fromIso;
        }

        var fromDate = JsNode.Truthy(cutoffDate) ? DateVi(cutoffDate, "") : "";
        if (fromDate.Length > 0)
        {
            return fromDate;
        }

        var iso = IsoDay.Match(JsString.Trim(JsNode.StrOr(cutoffIso, "")));
        if (iso.Success)
        {
            return $"{iso.Groups[3].Value}/{iso.Groups[2].Value}/{iso.Groups[1].Value}";
        }

        var vi = ViDay.Match(JsString.Trim(JsNode.StrOr(cutoffDate, "")));
        if (vi.Success)
        {
            return $"{vi.Groups[1].Value.PadLeft(2, '0')}/{vi.Groups[2].Value.PadLeft(2, '0')}/{vi.Groups[3].Value}";
        }

        return JsNode.StrOr(cutoffDate, "—");
    }

    public static string Cutoff(string? cutoffDate, string? cutoffIso) =>
        Cutoff(cutoffDate is null ? null : JsonValue.Create(cutoffDate), cutoffIso is null ? null : JsonValue.Create(cutoffIso));

    /// <summary><c>formatQuarterVi(x)</c> với x lấy từ số liệu JSON: giá trị sai là "", giá trị không phải chuỗi giữ nguyên.</summary>
    public static string Quarter(JsonNode? n) => !JsNode.Truthy(n) ? "" : JsNode.IsString(n) ? Quarter(JsNode.Str(n)) : JsNode.Str(n);

    /// <summary><c>formatQuarterVi</c> (qua <c>HEADDateVi.fmtQuarterVi</c>): "2026Q3", "Q3/2026", ngày → "Quý 3/2026".</summary>
    public static string Quarter(string value)
    {
        if (value.Length == 0)
        {
            return "";
        }

        var s = JsString.Trim(value);
        var m = QuarterCompact.Match(s);
        if (m.Success)
        {
            return $"Quý {m.Groups[2].Value}/{int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture)}";
        }

        m = QuarterSlash.Match(s);
        if (m.Success)
        {
            return $"Quý {m.Groups[1].Value}/{int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture)}";
        }

        if (DayPrefix.IsMatch(s) && LocalDate(s) is { } t)
        {
            var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(t));
            return $"Quý {(f.Month / 3) + 1}/{JsNumber.ToString(f.Year)}";
        }

        return value;
    }

    /// <summary><c>normalizeDisplayDatesVi</c>: ngày yyyy-mm-dd thành dd/mm/yyyy, "Q3/2026" thành "Quý 3/2026".</summary>
    public static string DisplayDates(string? text) =>
        text is null ? "" : QuarterWord.Replace(IsoWord.Replace(text, "$3/$2/$1"), "Quý $1/$2");

    /// <summary>
    /// <c>excelDateCell</c> (qua <c>HEADDateVi.excelDateCell</c>): ô ngày 0 giờ theo giờ Việt Nam, định dạng dd/mm/yyyy;
    /// null khi chuỗi không phải ngày (JS trả chuỗi rỗng).
    /// </summary>
    public static XlsxCell? ExcelDate(string? value)
    {
        if (value is null || LocalDate(value) is not { } t)
        {
            return null;
        }

        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(t));
        return XlsxCell.Date(JsLocalTime.FromLocal(f.Year, f.Month, f.Day), "dd/mm/yyyy");
    }

    /// <summary><c>sanitizeSheetName(raw, fallback, usedSet)</c>: bỏ ký tự cấm, gọn khoảng trắng, 31 ký tự, thêm "_2"… khi trùng.</summary>
    public static string SheetName(string? raw, string? fallback, ISet<string>? used)
    {
        var fb = string.IsNullOrEmpty(fallback) ? "Sheet" : fallback;
        var source = !string.IsNullOrEmpty(raw) ? raw : fb;
        var b = JsString.Slice(JsString.Trim(Spaces.Replace(Forbidden.Replace(source, " "), " ")), 0, 31);
        if (b.Length == 0)
        {
            b = fb;
        }

        var name = b;
        var idx = 2;
        while (used is not null && used.Contains(name))
        {
            var suffix = "_" + idx++;
            name = JsString.Slice(b, 0, 31 - suffix.Length) + suffix;
        }

        used?.Add(name);
        return name;
    }

    /// <summary><c>HEADDateVi.fmtDateVi(x, fallback)</c> cho số liệu JSON: chỉ chuỗi ngày mới đọc được.</summary>
    public static string DateVi(JsonNode? n, string fallback) =>
        JsNode.IsString(n) && LocalDate(JsNode.Str(n)) is { } t ? DayText(t) : fallback;

    private static string DayText(double utcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(utcMs));
        return $"{f.Day:00}/{f.Month + 1:00}/{JsNumber.ToString(f.Year)}";
    }

    /// <summary>
    /// <c>_toLocalDateVi</c> của app.js cho chuỗi: thời điểm ISO có múi giờ, "yyyy-m-d[ h:m[:s]]", "d/m/yyyy[ h:m[:s]]"
    /// (ngày phải có thật). Trả mili giây UTC của đối tượng Date, null khi không đọc được.
    /// </summary>
    public static double? LocalDate(string input)
    {
        var s = JsString.Trim(input);
        if (s.Length == 0)
        {
            return null;
        }

        if (IsoZoned.IsMatch(s))
        {
            var t = JsDateParser.Parse(s);
            return double.IsNaN(t) ? null : t;
        }

        var m = YearFirst.Match(s);
        if (m.Success)
        {
            return Checked(Num(m, 1), Num(m, 2), Num(m, 3), Num(m, 4), Num(m, 5), Num(m, 6));
        }

        m = DayFirst.Match(s);
        return m.Success ? Checked(Num(m, 3), Num(m, 2), Num(m, 1), Num(m, 4), Num(m, 5), Num(m, 6)) : null;
    }

    private static double Num(Match m, int group) =>
        m.Groups[group].Success ? double.Parse(m.Groups[group].Value, CultureInfo.InvariantCulture) : 0;

    private static double? Checked(double y, double mo, double d, double h, double mi, double se)
    {
        var t = JsLocalTime.FromLocal(y, mo - 1, d, h, mi, se);
        if (double.IsNaN(t))
        {
            return null;
        }

        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(t));
        return f.Year == y && f.Month == mo - 1 && f.Day == d ? t : null;
    }

    private static string ReplaceFirst(string s, string a, string b)
    {
        var i = s.IndexOf(a, StringComparison.Ordinal);
        return i < 0 ? s : s[..i] + b + s[(i + a.Length)..];
    }

    private static readonly Regex IsoDay = JsRegex.Create(@"^(\d{4})-(\d{2})-(\d{2})$");
    private static readonly Regex ViDay = JsRegex.Create(@"^(\d{1,2})\/(\d{1,2})\/(\d{4})$");
    private static readonly Regex QuarterCompact = JsRegex.Create(@"^(\d{4})-?Q?([1-4])$", ignoreCase: true);
    private static readonly Regex QuarterSlash = JsRegex.Create(@"^(?:Q|Quý\s*)([1-4])[\/-](\d{4})$", ignoreCase: true);
    private static readonly Regex DayPrefix = JsRegex.Create(@"^(\d{4})-(\d{1,2})-(\d{1,2})");
    private static readonly Regex IsoWord = JsRegex.Create(@"\b(\d{4})-(\d{2})-(\d{2})\b");
    private static readonly Regex QuarterWord = JsRegex.Create(@"\bQ([1-4])\/(\d{4})\b");
    private static readonly Regex IsoZoned = JsRegex.Create(@"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$", ignoreCase: true);
    private static readonly Regex YearFirst = JsRegex.Create(@"^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$");
    private static readonly Regex DayFirst = JsRegex.Create(@"^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$");
    private static readonly Regex Forbidden = JsRegex.Create(@"[\\/?*[\]:]");
    private static readonly Regex Spaces = JsRegex.Create(@"\s+");
}
