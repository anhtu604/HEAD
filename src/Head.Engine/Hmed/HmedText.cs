using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Domain.Tables;

namespace Head.Engine.Hmed;

/// <summary>
/// Các hàm chuẩn hóa của phần ghép nối, HMED trong HEAD 1.0 (<c>legacy/src/modules/linkage/engine.js</c>): <c>clean</c>,
/// <c>fold</c>, <c>key</c>, <c>unknown</c>, <c>normalizeId</c>, <c>normalizeDate</c>, <c>normalizeBirthYear</c>,
/// <c>normalizeAddress</c>, <c>countrySex</c>, <c>validateIdOpc</c>. Giá trị ô là <see cref="string"/>, <see cref="double"/>,
/// <see cref="bool"/>, <see cref="JsNull"/> hoặc null (undefined).
/// </summary>
public static partial class HmedText
{
    public const string Unknown = "Không rõ";

    public const string CmndFlag = "Ca bệnh đang dùng CMND 9 số - Cần thu thập và cập nhật đổi sang số CCCD 12 số mới";

    public static readonly string[] IdFlags =
    [
        "Mã tỉnh không tồn tại trên CCCD",
        "Mâu thuẫn giới tính hoặc thế kỷ sinh trên CCCD",
        "Mâu thuẫn năm sinh trên CCCD",
        "Định dạng CMND/CCCD không hợp lệ",
    ];

    private static readonly HashSet<string> ProvinceCodes =
    [
        .. "001 002 004 006 008 010 011 012 014 015 017 019 020 022 024 025 026 027 030 031 033 034 035 036 037 038 040 042 044 045 046 048 049 051 052 054 056 058 060 062 064 066 067 068 070 072 074 075 077 079 080 082 083 084 086 087 089 091 092 093 094 095 096".Split(' '),
    ];

    /// <summary><c>String(value ?? "")</c>.</summary>
    public static string Str(object? value) => value switch
    {
        null => "",
        string s => s,
        double d => JsNumber.ToString(d),
        int i => JsNumber.ToString(i),
        bool b => b ? "true" : "false",
        JsNull => "",
        _ => value.ToString() ?? "",
    };

    /// <summary>Giá trị đúng theo JS (truthy): chuỗi khác rỗng, số khác 0 và NaN, true.</summary>
    public static bool Truthy(object? value) => value switch
    {
        null or JsNull => false,
        string s => s.Length > 0,
        double d => d != 0 && !double.IsNaN(d),
        int i => i != 0,
        bool b => b,
        _ => true,
    };

    /// <summary><c>first(...values)</c>: giá trị đầu tiên khác null, undefined và chuỗi rỗng; không có thì "".</summary>
    public static object First(params object?[] values)
    {
        foreach (var v in values)
        {
            if (v is not null and not JsNull && !(v is string s && s.Length == 0))
            {
                return v;
            }
        }

        return "";
    }

    [GeneratedRegex("[﻿​-‍]")]
    private static partial Regex ZeroWidth();

    [GeneratedRegex(JsString.Ws + "+")]
    private static partial Regex Spaces();

    /// <summary><c>clean</c>: bỏ ký tự không độ rộng, cắt khoảng trắng hai đầu, gộp khoảng trắng.</summary>
    public static string Clean(object? value)
    {
        var s = Str(value);
        if (s.Length == 0)
        {
            return s;
        }

        return Spaces().Replace(JsString.Trim(ZeroWidth().Replace(s, "")), " ");
    }

    [GeneratedRegex("[̀-ͯ]")]
    private static partial Regex CombiningMarks();

    /// <summary><c>fold</c>: <c>clean</c>, chữ thường, bỏ dấu (NFD, bỏ U+0300–U+036F), đ thành d.</summary>
    public static string Fold(object? value)
    {
        var lower = JsString.ToLower(Clean(value));
        if (lower.Length == 0)
        {
            return lower;
        }

        return CombiningMarks().Replace(lower.Normalize(NormalizationForm.FormD), "").Replace('đ', 'd');
    }

    [GeneratedRegex("[^a-z0-9]")]
    private static partial Regex NotAlnum();

    /// <summary><c>key</c>: <c>fold</c> chỉ giữ a–z, 0–9.</summary>
    public static string Key(object? value) => NotAlnum().Replace(Fold(value), "");

    [GeneratedRegex(@"^(?:|0+|khong ro|chua ro|chua co|khong co|khong xac dinh|na|n\/a|nan|null|none|[-–—]+)$")]
    private static partial Regex UnknownText();

    /// <summary><c>unknown</c>: trống hoặc các cách ghi "không rõ".</summary>
    public static bool IsUnknown(object? value) => UnknownText().IsMatch(Fold(value));

    /// <summary><c>valueOrBlank</c>.</summary>
    public static string ValueOrBlank(object? value) => IsUnknown(value) ? "" : Clean(value);

    /// <summary><c>countrySex</c>: "Nam", "Nữ" hoặc "".</summary>
    public static string CountrySex(object? value) => Fold(value) switch
    {
        "nam" or "male" or "m" => "Nam",
        "nu" or "female" or "f" => "Nữ",
        _ => "",
    };

    [GeneratedRegex(@"^(co|yes|true|1|x)$")]
    private static partial Regex YesText();

    /// <summary><c>yes</c>.</summary>
    public static bool Yes(object? value) => YesText().IsMatch(Fold(value));

    /// <summary><c>uuidKey</c>: <c>clean</c> rồi chữ thường.</summary>
    public static string UuidKey(object? value) => JsString.ToLower(Clean(value));

    [GeneratedRegex(@"\.0+$")]
    private static partial Regex TrailingZeros();

    [GeneratedRegex("[" + JsString.WhitespaceChars + ".-]")]
    private static partial Regex IdSeparators();

    [GeneratedRegex("^0*$")]
    private static partial Regex AllZeros();

    /// <summary><c>normalizeId</c>: bỏ ".0" cuối, khoảng trắng, dấu chấm, gạch; chữ hoa; toàn số 0 là rỗng.</summary>
    public static string NormalizeId(object? value)
    {
        if (IsUnknown(value))
        {
            return "";
        }

        var id = JsString.ToUpper(IdSeparators().Replace(TrailingZeros().Replace(Clean(value), "", 1), ""));
        return AllZeros().IsMatch(id) ? "" : id;
    }

    /// <summary><c>formatDate</c>: "yyyy-mm-dd" khi là ngày có thật trong 1900–9999, không thì "".</summary>
    public static string FormatDate(double year, double month, double day)
    {
        if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31)
        {
            return "";
        }

        var y = (int)year;
        var m = (int)month;
        var d = (int)day;
        if (y != year || m != month || d != day || d > DateTime.DaysInMonth(y, m))
        {
            // Date.UTC với số không nguyên hoặc ngày tràn tháng: không khớp lại tháng, ngày.
            return "";
        }

        return y.ToString("0000", CultureInfo.InvariantCulture) + "-" + m.ToString("00", CultureInfo.InvariantCulture) + "-" +
            d.ToString("00", CultureInfo.InvariantCulture);
    }

    [GeneratedRegex(@"^([0-9]{4})[-/.]([0-9]{1,2})[-/.]([0-9]{1,2})(?=$|[ T])")]
    private static partial Regex YearFirst();

    [GeneratedRegex(@"^([0-9]{1,2})[-/.]([0-9]{1,2})[-/.]([0-9]{4})(?=$|[ T])")]
    private static partial Regex DayFirst();

    [GeneratedRegex(@"^[0-9]{5,7}(?:\.[0-9]+)?$")]
    private static partial Regex SerialText();

    private static readonly DateOnly Epoch1900Before60 = new(1899, 12, 31);
    private static readonly DateOnly Epoch1900 = new(1899, 12, 30);
    private static readonly DateOnly Epoch1904 = new(1904, 1, 1);

    /// <summary><c>normalizeDate</c>: "yyyy-mm-dd" từ chuỗi năm trước, ngày trước, hoặc số ngày Excel; không được thì "".</summary>
    public static string NormalizeDate(object? value, bool date1904 = false)
    {
        var raw = Clean(value);
        var ymd = YearFirst().Match(raw);
        if (ymd.Success)
        {
            return FormatDate(Num(ymd.Groups[1].Value), Num(ymd.Groups[2].Value), Num(ymd.Groups[3].Value));
        }

        var dmy = DayFirst().Match(raw);
        if (dmy.Success)
        {
            return FormatDate(Num(dmy.Groups[3].Value), Num(dmy.Groups[2].Value), Num(dmy.Groups[1].Value));
        }

        if (value is not double && !SerialText().IsMatch(raw))
        {
            return "";
        }

        var number = value switch
        {
            double d => d,
            string s => JsString.ToNumber(s),
            _ => double.NaN,
        };
        var serial = Math.Floor(number);
        if (!double.IsFinite(serial) || serial < (date1904 ? 0 : 1) || serial > 2958465 || (!date1904 && serial == 60))
        {
            return "";
        }

        var epoch = date1904 ? Epoch1904 : serial < 60 ? Epoch1900Before60 : Epoch1900;
        if (epoch.DayNumber + serial > DateOnly.MaxValue.DayNumber)
        {
            return ""; // năm sau 9999: formatDate trả rỗng
        }

        var date = epoch.AddDays((int)serial);
        return FormatDate(date.Year, date.Month, date.Day);
    }

    private static double Num(string digits) => double.Parse(digits, CultureInfo.InvariantCulture);

    [GeneratedRegex(@"^[0-9]{4}(?:\.0+)?$")]
    private static partial Regex YearText();

    /// <summary><c>validYear</c>: năm 4 chữ số trong 1900 tới năm hiện tại (<paramref name="currentYear"/>).</summary>
    public static int? ValidYear(object? value, int currentYear)
    {
        var raw = Clean(value);
        if (!YearText().IsMatch(raw))
        {
            return null;
        }

        var year = JsString.ToNumber(raw);
        return year >= 1900 && year <= currentYear ? (int)year : null;
    }

    /// <summary><c>normalizeBirthYear</c>: năm sinh ghi rõ, không có thì lấy từ ngày sinh.</summary>
    public static int? NormalizeBirthYear(object? year, object? birthDate, int currentYear, bool date1904 = false)
    {
        var explicitYear = ValidYear(year, currentYear);
        if (explicitYear is not null)
        {
            return explicitYear;
        }

        if (YearText().IsMatch(Clean(birthDate)))
        {
            return ValidYear(birthDate, currentYear);
        }

        var date = NormalizeDate(birthDate, date1904);
        return ValidYear(JsString.Slice(date, 0, 4), currentYear);
    }

    [GeneratedRegex(@"^(?:thanh pho|thi tran|thi xa|khu pho|tinh|huyen|quan|phuong|xa|ap|thon|tp|tx|tt|q|p|x)(?:[" + JsString.WhitespaceChars + @".:,-]+|(?=[0-9]))")]
    private static partial Regex AddressPrefix();

    [GeneratedRegex("[.,:]+")]
    private static partial Regex AddressPunctuation();

    /// <summary><c>normalizeAddress</c>: bỏ tiền tố đơn vị hành chính, dấu câu.</summary>
    public static string NormalizeAddress(object? value)
    {
        if (IsUnknown(value))
        {
            return "";
        }

        var address = Fold(value);
        while (AddressPrefix().IsMatch(address))
        {
            address = AddressPrefix().Replace(address, "", 1);
        }

        return JsString.Trim(Spaces().Replace(AddressPunctuation().Replace(address, " "), " "));
    }

    [GeneratedRegex("^[0-9]{9}$")]
    private static partial Regex Nine();

    [GeneratedRegex("^[0-9]{12}$")]
    private static partial Regex Twelve();

    /// <summary><c>validateIdOpc</c>: loại số giấy tờ (EMPTY, CMND9, INVALID, CCCD12) và các cờ kiểm tra CCCD.</summary>
    public static HmedIdCheck ValidateIdOpc(object? value, object? sex, object? birthYear, int currentYear)
    {
        var id = NormalizeId(value);
        if (id.Length == 0)
        {
            return new HmedIdCheck("EMPTY", []);
        }

        if (Nine().IsMatch(id))
        {
            return new HmedIdCheck("CMND9", [CmndFlag]);
        }

        if (!Twelve().IsMatch(id))
        {
            return new HmedIdCheck("INVALID", [IdFlags[3]]);
        }

        var flags = new List<string>();
        if (!ProvinceCodes.Contains(id[..3]))
        {
            flags.Add(IdFlags[0]);
        }

        var year = ValidYear(birthYear, currentYear);
        var digit = id[3] - '0';
        var gender = CountrySex(sex);
        if (digit > 3 || (gender.Length > 0 && digit % 2 != (gender == "Nữ" ? 1 : 0)) ||
            (year is { } y1 && y1 != 0 && digit / 2 != (y1 / 100) - 19))
        {
            flags.Add(IdFlags[1]);
        }

        if (year is { } y2 && y2 != 0 && id.Substring(4, 2) != JsString.Slice(y2.ToString(CultureInfo.InvariantCulture), 2))
        {
            flags.Add(IdFlags[2]);
        }

        return new HmedIdCheck("CCCD12", flags);
    }

    /// <summary><c>isoMin</c>: chuỗi nhỏ nhất (theo đơn vị UTF-16) trong các chuỗi khác rỗng; không có thì "".</summary>
    public static string IsoMin(IEnumerable<string?> dates)
    {
        string? best = null;
        foreach (var d in dates)
        {
            if (!string.IsNullOrEmpty(d) && (best is null || string.CompareOrdinal(d, best) < 0))
            {
                best = d;
            }
        }

        return best ?? "";
    }

    /// <summary><c>isoMax</c>: chuỗi lớn nhất trong các chuỗi khác rỗng; không có thì "".</summary>
    public static string IsoMax(IEnumerable<string?> dates)
    {
        string? best = null;
        foreach (var d in dates)
        {
            if (!string.IsNullOrEmpty(d) && (best is null || string.CompareOrdinal(d, best) >= 0))
            {
                best = d;
            }
        }

        return best ?? "";
    }

    /// <summary><c>daysBetween</c>: số ngày từ <paramref name="from"/> tới <paramref name="to"/> (yyyy-mm-dd); null khi thiếu một mốc.</summary>
    public static double? DaysBetween(string? from, string? to)
    {
        if (string.IsNullOrEmpty(from) || string.IsNullOrEmpty(to))
        {
            return null;
        }

        return ParseIso(to) - ParseIso(from);
    }

    // Date.parse("yyyy-mm-ddT00:00:00Z") / DAY; ngày không hợp lệ là NaN.
    private static double ParseIso(string date) =>
        DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.DayNumber
            : double.NaN;

    /// <summary>So sánh JS <c>a &gt; b</c> với a có thể là null (null đổi thành 0).</summary>
    public static double OrZero(double? x) => x ?? 0;
}

/// <summary>Kết quả <c>validateIdOpc</c>: <c>{kind, flags}</c>.</summary>
public sealed record HmedIdCheck(string Kind, IReadOnlyList<string> Flags);
