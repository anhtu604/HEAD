using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Head.Engine.Js;

namespace Head.Engine.Dates;

/// <summary>Loại lỗi định dạng ngày (<c>detectDateFormatIssue</c>).</summary>
public enum DateFormatIssue
{
    /// <summary>Có dạng tháng/ngày (phần đầu ≤ 12, phần sau 13–31).</summary>
    MonthDay,

    /// <summary>Có dạng ngày nhưng không tồn tại trên lịch.</summary>
    InvalidCalendar,

    /// <summary>Không nhận ra dạng ngày.</summary>
    Unrecognized,
}

/// <summary>
/// Đọc ngày kiểu Việt Nam của HEAD 1.0 (legacy/src/app.js, khối <c>@date-parser</c>: <c>parseViDate</c>,
/// <c>detectDateFormatIssue</c>, <c>isSecondaryCaseValue</c>). Kết quả là ngày lịch (<see cref="DateOnly"/>), tương ứng
/// với <c>new Date(y, m - 1, d)</c> theo giờ địa phương của HEAD 1.0.
/// </summary>
public static partial class ViDateParser
{
    private const string Rest = "(?:[T" + JsString.WhitespaceChars + "]+(" + JsString.AnyButNewline + "+))?";

    [GeneratedRegex("^[0-9]{5,7}(?:\\.[0-9]+)?\\z", RegexOptions.CultureInvariant)]
    private static partial Regex SerialText();

    [GeneratedRegex("^([0-9]{4})[/\\-.]([0-9]{1,2})[/\\-.]([0-9]{1,2})" + Rest + "\\z", RegexOptions.CultureInvariant)]
    private static partial Regex IsoLike();

    [GeneratedRegex("^([0-9]{1,2})[/\\-.]([0-9]{1,2})[/\\-.]([0-9]{4})" + Rest + "\\z", RegexOptions.CultureInvariant)]
    private static partial Regex DayMonthYear4();

    [GeneratedRegex("^([0-9]{1,2})[/\\-.]([0-9]{1,2})[/\\-.]([0-9]{2})" + Rest + "\\z", RegexOptions.CultureInvariant)]
    private static partial Regex DayMonthYear2();

    [GeneratedRegex(
        "^([0-9]{1,2}):([0-9]{2})(?::([0-9]{2})(?:\\.[0-9]{1,6})?)?(?:" + JsString.Ws + "*(AM|PM))?(?:" + JsString.Ws + "*(?:Z|[+-][0-9]{2}:?[0-9]{2}))?\\z",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex TimeSuffix();

    [GeneratedRegex(
        "^(không rõ|chưa rõ|không xác định|chưa xác định|không có thông tin|không có|chưa có|na|n/a|null|none|[-–—]+)\\z",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex UnknownWord();

    [GeneratedRegex("^[0-9]{4,6}(?:\\.[0-9]+)?\\z", RegexOptions.CultureInvariant)]
    private static partial Regex ShortNumber();

    [GeneratedRegex(
        "^([0-9]{1,2})[/\\-.]([0-9]{1,2})[/\\-.]([0-9]{2}|[0-9]{4})(?:[T" + JsString.WhitespaceChars + "]+" + JsString.AnyButNewline + "+)?\\z",
        RegexOptions.CultureInvariant)]
    private static partial Regex DateShape();

    /// <summary><c>cleanDateText</c>: bỏ BOM, ký tự rộng 0, đổi khoảng trắng không ngắt, cắt hai đầu.</summary>
    public static string CleanText(string? s)
    {
        if (string.IsNullOrEmpty(s))
        {
            return "";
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

    /// <summary><c>parseViDate</c> với đầu vào là chuỗi (mọi ô do bộ đọc tệp trả về đều là chuỗi).</summary>
    public static DateOnly? Parse(string? text, bool date1904 = false)
    {
        if (string.IsNullOrEmpty(text))
        {
            return null;
        }

        var e = CleanText(text);
        if (e.Length == 0)
        {
            return null;
        }

        if (SerialText().IsMatch(e))
        {
            return ParseSerial(double.Parse(e, NumberStyles.Float, CultureInfo.InvariantCulture), date1904);
        }

        var m = IsoLike().Match(e);
        if (m.Success)
        {
            return m.Groups[4].Success && !IsValidTimeSuffix(m.Groups[4].Value)
                ? null
                : MakeDate(Int(m.Groups[1]), Int(m.Groups[2]), Int(m.Groups[3]));
        }

        m = DayMonthYear4().Match(e);
        if (m.Success)
        {
            return m.Groups[4].Success && !IsValidTimeSuffix(m.Groups[4].Value)
                ? null
                : MakeDate(Int(m.Groups[3]), Int(m.Groups[2]), Int(m.Groups[1]));
        }

        m = DayMonthYear2().Match(e);
        if (m.Success)
        {
            if (m.Groups[4].Success && !IsValidTimeSuffix(m.Groups[4].Value))
            {
                return null;
            }

            var yy = Int(m.Groups[3]);
            return MakeDate(yy <= 49 ? 2000 + yy : 1900 + yy, Int(m.Groups[2]), Int(m.Groups[1]));
        }

        return null;
    }

    /// <summary><c>parseViDate</c> với đầu vào là số serial Excel (hệ 1900 có ngày 29/02/1900 không tồn tại, hoặc hệ 1904).</summary>
    public static DateOnly? ParseSerial(double value, bool date1904 = false)
    {
        if (!double.IsFinite(value))
        {
            return null;
        }

        var serial = Math.Floor(value);
        if (serial < (date1904 ? 0 : 1) || serial > 2958465 || (!date1904 && serial == 60))
        {
            return null;
        }

        var epoch = date1904 ? new DateOnly(1904, 1, 1) : new DateOnly(1899, 12, serial < 60 ? 31 : 30);
        if (epoch.DayNumber + serial > DateOnly.MaxValue.DayNumber)
        {
            return null; // sau năm 9999, như makeValidLocalDate
        }

        var d = epoch.AddDays((int)serial);
        return MakeDate(d.Year, d.Month, d.Day);
    }

    /// <summary><c>makeValidLocalDate</c>: ngày phải tồn tại trên lịch, năm 1900–9999.</summary>
    private static DateOnly? MakeDate(int y, int m, int d)
    {
        if (y < 1900 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31)
        {
            return null;
        }

        return d > DateTime.DaysInMonth(y, m) ? null : new DateOnly(y, m, d);
    }

    // Các nhóm số dài tối đa 4 chữ số nên không tràn int.
    private static int Int(Group g) => int.Parse(g.ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);

    private static bool IsValidTimeSuffix(string raw)
    {
        var s = CleanText(raw);
        if (s.Length == 0)
        {
            return true;
        }

        var m = TimeSuffix().Match(s);
        if (!m.Success)
        {
            return false;
        }

        var hh = Int(m.Groups[1]);
        var mm = Int(m.Groups[2]);
        var ss = m.Groups[3].Success ? Int(m.Groups[3]) : 0;
        if (mm > 59 || ss > 59)
        {
            return false;
        }

        return m.Groups[4].Success ? hh is >= 1 and <= 12 : hh is >= 0 and <= 23;
    }

    /// <summary><c>detectDateFormatIssue</c> cho một ô chuỗi; null là không có lỗi (kể cả ô trống, giá trị "không rõ").</summary>
    public static DateFormatIssue? DetectFormatIssue(string? value)
    {
        if (string.IsNullOrEmpty(value))
        {
            return null;
        }

        var e = CleanText(value);
        if (e.Length == 0 || UnknownWord().IsMatch(e) || Parse(e) is not null || ShortNumber().IsMatch(e))
        {
            return null;
        }

        var m = DateShape().Match(e);
        if (!m.Success)
        {
            return DateFormatIssue.Unrecognized;
        }

        var p1 = Int(m.Groups[1]);
        var p2 = Int(m.Groups[2]);
        return p1 is >= 1 and <= 12 && p2 is >= 13 and <= 31 ? DateFormatIssue.MonthDay : DateFormatIssue.InvalidCalendar;
    }

    /// <summary><c>isSecondaryCaseValue</c>: giá trị cột Phân loại ca là "Ca phụ" (không phân biệt hoa thường, dấu, khoảng trắng).</summary>
    public static bool IsSecondaryCase(string? value)
    {
        var e = CleanText(value);
        if (e.Length == 0)
        {
            return false;
        }

        var sb = new StringBuilder(e.Length);
        foreach (var c in e.Normalize(NormalizationForm.FormD))
        {
            if (c is >= '̀' and <= 'ͯ')
            {
                continue;
            }

            sb.Append(c is 'đ' or 'Đ' ? 'd' : c);
        }

        var lower = JsString.ToLower(sb.ToString());
        var key = new StringBuilder(lower.Length);
        foreach (var c in lower)
        {
            if (c is (>= 'a' and <= 'z') or (>= '0' and <= '9'))
            {
                key.Append(c);
            }
        }

        return key.ToString() == "caphu";
    }
}
