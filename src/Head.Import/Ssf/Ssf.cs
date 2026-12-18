using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using static Head.Domain.Js.JsString;

namespace Head.Import.Ssf;

/// <summary>Lỗi định dạng mà SSF ném ra (chuỗi định dạng không hỗ trợ, khối "[" không đóng...).</summary>
internal sealed class SsfException(string message) : Exception(message);

/// <summary>
/// Bản chuyển bộ định dạng số SSF của SheetJS 0.18.5 (legacy/src/vendor/xlsx.js), dùng để tạo chữ hiển thị của ô
/// Excel đúng như HEAD 1.0 đọc bằng <c>sheet_to_json(..., {raw: false})</c>. Tên hàm trong chú thích là tên của bản
/// nén 0.18.5 và tên gốc tương ứng. Giá trị là <see cref="double"/>, <see cref="string"/>, <see cref="bool"/> hoặc null.
/// </summary>
internal static class Ssf
{
    private static readonly Regex DollarBlock = JsRegex.Create(@"\$([^-\[\]]*)");
    private static readonly Regex SubSeconds = JsRegex.Create(@"\.0+$");
    private static readonly Regex HasH = JsRegex.Create("[Hh]");
    private static readonly Regex HasM = JsRegex.Create("[Mm]");
    private static readonly Regex HasS = JsRegex.Create("[Ss]");
    private const double Log10E = 0.4342944819032518;

    /// <summary>X: bảng định dạng dựng sẵn (SSF_init_table).</summary>
    public static readonly IReadOnlyDictionary<int, string> BuiltIn;

    /// <summary>Ge: định dạng nạp vào bảng khi ô tham chiếu một mã chưa có (SSFImplicit).</summary>
    public static readonly IReadOnlyDictionary<int, string> Implicit;

    private static readonly Dictionary<int, int> DefaultMap; // Y
    private static readonly Dictionary<int, string> DefaultStr; // K

    private static readonly string[][] Days =
    [
        ["Sun", "Sunday"], ["Mon", "Monday"], ["Tue", "Tuesday"], ["Wed", "Wednesday"], ["Thu", "Thursday"], ["Fri", "Friday"],
        ["Sat", "Saturday"],
    ];

    private static readonly string[][] Months =
    [
        ["J", "Jan", "January"], ["F", "Feb", "February"], ["M", "Mar", "March"], ["A", "Apr", "April"], ["M", "May", "May"],
        ["J", "Jun", "June"], ["J", "Jul", "July"], ["A", "Aug", "August"], ["S", "Sep", "September"], ["O", "Oct", "October"],
        ["N", "Nov", "November"], ["D", "Dec", "December"],
    ];

    static Ssf()
    {
        using var stream = typeof(Ssf).Assembly.GetManifestResourceStream("Head.Import.Ssf.ssf-tables.json")
            ?? throw new InvalidOperationException("Thiếu Head.Import.Ssf.ssf-tables.json");
        using var doc = JsonDocument.Parse(stream);
        Dictionary<int, string> Strings(string name) =>
            doc.RootElement.GetProperty(name).EnumerateObject().ToDictionary(p => int.Parse(p.Name, CultureInfo.InvariantCulture), p => p.Value.GetString()!);
        BuiltIn = Strings("X");
        Implicit = Strings("Ge");
        DefaultStr = Strings("K");
        DefaultMap = doc.RootElement.GetProperty("Y").EnumerateObject()
            .ToDictionary(p => int.Parse(p.Name, CultureInfo.InvariantCulture), p => p.Value.GetInt32());
    }

    // ---------------------------------------------------------------- tiện ích chuỗi kiểu JS

    private static string Str(object? v) => v switch
    {
        null => "null",
        string s => s,
        double d => JsNumber.ToString(d),
        bool b => b ? "true" : "false",
        _ => throw new ArgumentException("Giá trị không hỗ trợ: " + v.GetType()),
    };

    private static double Num(object? v) => v switch
    {
        null => 0,
        double d => d,
        bool b => b ? 1 : 0,
        string s => JsString.ToNumber(s),
        _ => double.NaN,
    };

    // wr (fill)
    private static string Fill(string c, double n)
    {
        var sb = new StringBuilder();
        while (sb.Length < n)
        {
            sb.Append(c);
        }

        return sb.ToString();
    }

    private static string PadLeft(string t, double d, string c) => t.Length >= d ? t : Fill(c, d - t.Length) + t;

    private static string Pad0(object v, double d) => PadLeft(Str(v), d, "0"); // P

    private static string PadSpace(object v, double d) => PadLeft(Str(v), d, " "); // L

    private static string RPadSpace(object v, double d) // M
    {
        var t = Str(v);
        return t.Length >= d ? t : t + Fill(" ", d - t.Length);
    }

    private static string Pad0R(double v, double d) // H (pad0r)
    {
        if (v > 4294967296.0 || v < -4294967296.0)
        {
            return Pad0(JsNumber.Round(v), d); // U (pad0r1)
        }

        return Pad0(JsNumber.Round(v), d); // B (pad0r2)
    }

    // z (SSF_isgeneral)
    internal static bool IsGeneral(string s, int i = 0) =>
        s.Length >= 7 + i && (s[i] | 32) == 'g' && (s[i + 1] | 32) == 'e' && (s[i + 2] | 32) == 'n' && (s[i + 3] | 32) == 'e'
        && (s[i + 4] | 32) == 'r' && (s[i + 5] | 32) == 'a' && (s[i + 6] | 32) == 'l';

    private static string Reverse(string s) // F (_strrev)
    {
        var a = s.ToCharArray();
        Array.Reverse(a);
        return new string(a);
    }

    private static string Hashq(string str) // Te
    {
        var sb = new StringBuilder(str.Length);
        foreach (var c in str)
        {
            switch (c)
            {
                case '#':
                    break;
                case '?':
                    sb.Append(' ');
                    break;
                case '0':
                    sb.Append('0');
                    break;
                default:
                    sb.Append(c);
                    break;
            }
        }

        return sb.ToString();
    }

    private static string Commaify(string s) // ce
    {
        const int w = 3;
        if (s.Length <= w)
        {
            return s;
        }

        var j = s.Length % w;
        var o = Substr(s, 0, j);
        for (; j != s.Length; j += w)
        {
            o += (o.Length > 0 ? "," : "") + Substr(s, j, w);
        }

        return o;
    }

    private static string Rnd(double val, int d) // Ae
    {
        var dd = Math.Pow(10, d);
        return JsNumber.ToString(JsNumber.Round(val * dd) / dd);
    }

    private static double Dec(double val, int d) // Ee
    {
        var frac = val - Math.Floor(val);
        var dd = Math.Pow(10, d);
        if (d < JsNumber.ToString(JsNumber.Round(frac * dd)).Length)
        {
            return 0;
        }

        return JsNumber.Round(frac * dd);
    }

    private static double Carry(double val, int d) => // Ce
        d < JsNumber.ToString(JsNumber.Round((val - Math.Floor(val)) * Math.Pow(10, d))).Length ? 1 : 0;

    private static string Flr(double val) // ye
    {
        if (val < 2147483647 && val > -2147483648)
        {
            return JsNumber.ToString(val >= 0 ? JsNumber.ToInt32(val) : JsNumber.ToInt32(val - 1));
        }

        return JsNumber.ToString(Math.Floor(val));
    }

    private static string FirstReplace(Regex re, string input, string replacement) => re.Replace(input, replacement, 1);

    private static string FirstReplace(Regex re, string input, MatchEvaluator ev) => re.Replace(input, ev, 1);

    // ---------------------------------------------------------------- ngày

    /// <summary>Kết quả SSF_parse_date_code (q).</summary>
    internal sealed class DateCode
    {
        public double D;
        public double T;
        public double U;
        public double Y;
        public double Mo;
        public double Da;
        public double H;
        public double M;
        public double S;
        public int Q;
    }

    // q (SSF_parse_date_code)
    internal static DateCode? ParseDateCode(double e, bool date1904, bool b2 = false)
    {
        if (e > 2958465 || e < 0)
        {
            return null;
        }

        double a = JsNumber.ToInt32(e);
        var n = Math.Floor(86400 * (e - a));
        var i = 0;
        var f = new DateCode { D = a, T = n, U = (86400 * (e - a)) - n };
        if (Math.Abs(f.U) < 1e-6)
        {
            f.U = 0;
        }

        if (date1904)
        {
            a += 1462;
        }

        if (f.U > .9999)
        {
            f.U = 0;
            if (++n == 86400)
            {
                f.T = n = 0;
                ++a;
                ++f.D;
            }
        }

        double y, m, d;
        if (a == 60)
        {
            (y, m, d) = b2 ? (1317, 10, 29) : (1900, 2, 29);
            i = 3;
        }
        else if (a == 0)
        {
            (y, m, d) = b2 ? (1317, 8, 29) : (1900, 1, 0);
            i = 6;
        }
        else
        {
            if (a > 60)
            {
                --a;
            }

            // new Date(1900, 0, 1) rồi setDate(getDate() + a - 1): phép cộng ngày theo lịch.
            var days = -25567L + (long)a - 1; // số ngày từ 1970-01-01
            (y, m, d) = CivilFromDays(days);
            i = (int)(((days % 7) + 11) % 7); // 1970-01-01 là thứ Năm (4)
            if (a < 60)
            {
                i = (i + 6) % 7;
            }

            if (b2)
            {
                // oe: so sánh đối tượng Date với 60 (mili giây), tức là ngày địa phương không muộn hơn 1970-01-01.
                y -= 581;
                i = (int)(((days % 7) + 11) % 7);
                if (days <= 0)
                {
                    i = (i + 6) % 7;
                }
            }
        }

        f.Y = y;
        f.Mo = m;
        f.Da = d;
        f.S = n % 60;
        n = Math.Floor(n / 60);
        f.M = n % 60;
        n = Math.Floor(n / 60);
        f.H = n;
        f.Q = i;
        return f;
    }

    // Lịch Gregory đón trước cho mọi năm (thuật toán days_from_civil ngược của H. Hinnant).
    internal static (double Y, double M, double D) CivilFromDays(long z)
    {
        z += 719468;
        var era = (z >= 0 ? z : z - 146096) / 146097;
        var doe = z - (era * 146097);
        var yoe = (doe - (doe / 1460) + (doe / 36524) - (doe / 146096)) / 365;
        var y = yoe + (era * 400);
        var doy = doe - ((365 * yoe) + (yoe / 4) - (yoe / 100));
        var mp = ((5 * doy) + 2) / 153;
        var d = doy - (((153 * mp) + 2) / 5) + 1;
        var m = mp < 10 ? mp + 3 : mp - 9;
        return (m <= 2 ? y + 1 : y, m, d);
    }

    // le (SSF_write_date)
    private static string WriteDate(char type, string fmt, DateCode val, int ss0)
    {
        double o = 0;
        var l = 0;
        var f = val.Y;
        switch (type)
        {
            case 'b':
            case 'y':
                if (type == 'b')
                {
                    f = val.Y + 543;
                }

                switch (fmt.Length)
                {
                    case 1:
                    case 2:
                        o = f % 100;
                        l = 2;
                        break;
                    default:
                        o = f % 1e4;
                        l = 4;
                        break;
                }

                break;
            case 'm':
                switch (fmt.Length)
                {
                    case 1:
                    case 2:
                        o = val.Mo;
                        l = fmt.Length;
                        break;
                    case 3:
                        return Months[(int)val.Mo - 1][1];
                    case 5:
                        return Months[(int)val.Mo - 1][0];
                    default:
                        return Months[(int)val.Mo - 1][2];
                }

                break;
            case 'd':
                switch (fmt.Length)
                {
                    case 1:
                    case 2:
                        o = val.Da;
                        l = fmt.Length;
                        break;
                    case 3:
                        return Days[val.Q][0];
                    default:
                        return Days[val.Q][1];
                }

                break;
            case 'h':
                if (fmt.Length > 2)
                {
                    throw new SsfException("bad hour format: " + fmt);
                }

                o = 1 + ((val.H + 11) % 12);
                l = fmt.Length;
                break;
            case 'H':
                if (fmt.Length > 2)
                {
                    throw new SsfException("bad hour format: " + fmt);
                }

                o = val.H;
                l = fmt.Length;
                break;
            case 'M':
                if (fmt.Length > 2)
                {
                    throw new SsfException("bad minute format: " + fmt);
                }

                o = val.M;
                l = fmt.Length;
                break;
            case 's':
                {
                    if (fmt != "s" && fmt != "ss" && fmt != ".0" && fmt != ".00" && fmt != ".000")
                    {
                        throw new SsfException("bad second format: " + fmt);
                    }

                    if (val.U == 0 && (fmt == "s" || fmt == "ss"))
                    {
                        return Pad0(val.S, fmt.Length);
                    }

                    double tt = ss0 >= 2 ? (ss0 == 3 ? 1e3 : 100) : (ss0 == 1 ? 10 : 1);
                    var ss = JsNumber.Round(tt * (val.S + val.U));
                    if (ss >= 60 * tt)
                    {
                        ss = 0;
                    }

                    if (fmt == "s")
                    {
                        return ss == 0 ? "0" : JsNumber.ToString(ss / tt);
                    }

                    var n = Pad0(ss, 2 + ss0);
                    if (fmt == "ss")
                    {
                        return Substr(n, 0, 2);
                    }

                    return "." + Substr(n, 2, fmt.Length - 1);
                }

            case 'Z':
                o = fmt switch
                {
                    "[h]" or "[hh]" => (val.D * 24) + val.H,
                    "[m]" or "[mm]" => (((val.D * 24) + val.H) * 60) + val.M,
                    "[s]" or "[ss]" => (((((val.D * 24) + val.H) * 60) + val.M) * 60) + JsNumber.Round(val.S + val.U),
                    _ => throw new SsfException("bad abstime format: " + fmt),
                };
                l = fmt.Length == 3 ? 1 : 2;
                break;
            case 'e':
                o = f;
                l = 1;
                break;
        }

        return l > 0 ? Pad0(o, l) : "";
    }

    // J (SSF_frac)
    private static (double W, double N, double D) Frac(double x, double d, bool mixed)
    {
        var sgn = x < 0 ? -1 : 1;
        var b = x * sgn;
        double p2 = 0, p1 = 1, p = 0;
        double q2 = 1, q1 = 0, q = 0;
        var a = Math.Floor(b);
        while (q1 < d)
        {
            a = Math.Floor(b);
            p = (a * p1) + p2;
            q = (a * q1) + q2;
            if (b - a < 5e-8)
            {
                break;
            }

            b = 1 / (b - a);
            p2 = p1;
            p1 = p;
            q2 = q1;
            q1 = q;
        }

        if (q > d)
        {
            if (q1 > d)
            {
                q = q2;
                p = p2;
            }
            else
            {
                q = q1;
                p = p1;
            }
        }

        if (!mixed)
        {
            return (0, sgn * p, q);
        }

        var w = Math.Floor(sgn * p / q);
        return (w, (sgn * p) - (w * q), q);
    }

    // ---------------------------------------------------------------- số

    private static readonly Regex Pct = JsRegex.Create("%");
    private static readonly Regex Frac1 = JsRegex.Create(@"# (\?+)( ?)/( ?)([0-9]+)");
    private static readonly Regex Dec1 = JsRegex.Create(@"^#*0*\.([0#]+)");
    private static readonly Regex CloseParen = JsRegex.Create(@"\).*[0#]");
    private static readonly Regex Phone = JsRegex.Create(@"\(###\) ###\\?-####");
    private static readonly Regex AllZeros = JsRegex.Create("^00+$");
    private static readonly Regex HashQ = JsRegex.Create(@"^[#?]+$");
    private static readonly Regex HashZero = JsRegex.Create("^#+0+$");
    private static readonly Regex LeadingHash = JsRegex.Create(@"^#+([0.])");
    private static readonly Regex ZeroDotHash = JsRegex.Create(@"^(0*)\.(#*)$");
    private static readonly Regex Thousands = JsRegex.Create(@"^#{1,3},##0(\.?)$");
    private static readonly Regex ThousandsDec = JsRegex.Create(@"^#,##0\.([#0]*0)$");
    private static readonly Regex HashCommaHash = JsRegex.Create("^#,#*,#0");
    private static readonly Regex HashCommaPrefix = JsRegex.Create("^#,#*,");
    private static readonly Regex Dashes = JsRegex.Create(@"^([0#]+)(\\?-([0#]+))+$");
    private static readonly Regex DashChars = JsRegex.Create(@"[\\-]");
    private static readonly Regex Backslashes = JsRegex.Create(@"\\");
    private static readonly Regex ZeroOrHash = JsRegex.Create("[0#]");
    private static readonly Regex FracSimple = JsRegex.Create(@"^([#0?]+)( ?)/( ?)([#0?]+)");
    private static readonly Regex FracMixed = JsRegex.Create(@"^# ([#0?]+)( ?)/( ?)([#0?]+)");
    private static readonly Regex DigitsOnly = JsRegex.Create("^[#0?]+$");
    private static readonly Regex DigitsDotFlt = JsRegex.Create(@"^([#0?]+)\.([#0]+)$");
    private static readonly Regex DigitsDotInt = JsRegex.Create(@"^([#0]+)\.([#0]+)$");
    private static readonly Regex ZeroComma = JsRegex.Create(@"^00,000\.([#0]*0)$");
    private static readonly Regex TrailingZerosAfterNonZero = JsRegex.Create("([^0])0+$");
    private static readonly Regex NoDot = JsRegex.Create(@"^([^\.]+)$");
    private static readonly Regex EndsWithDot = JsRegex.Create(@"\.$");
    private static readonly Regex DotDigitsEnd = JsRegex.Create(@"\.([0-9]*)$");
    private static readonly Regex LeadingZeroDot = JsRegex.Create(@"^0\.");
    private static readonly Regex DotSignificant = JsRegex.Create(@"\.([0-9]*[1-9])0*$");
    private static readonly Regex IntegerOnly = JsRegex.Create(@"^(-?[0-9]*)$");
    private static readonly Regex OneCommaThree = JsRegex.Create("^[0-9],[0-9]{3}$");
    private static readonly Regex DigitsOnlyNum = JsRegex.Create("^[0-9]*$");
    private static readonly Regex OpenParenSpaces = JsRegex.Create(@"\( *");
    private static readonly Regex SpaceCloseParen = JsRegex.Create(@" \)");
    private static readonly Regex CloseParenChar = JsRegex.Create(@"\)");
    private static readonly Regex ExpFixed = JsRegex.Create(@"^#+0.0E\+0$");
    private static readonly Regex ExpMantissa = JsRegex.Create(@"^([+-]?)([0-9]*)\.([0-9]*)[Ee]");
    private static readonly Regex PlusMinus = JsRegex.Create(@"\+-");
    private static readonly Regex LeadingZerosDigit = JsRegex.Create("^0+([1-9])");
    private static readonly Regex LeadingZerosDot = JsRegex.Create(@"^0+\.");
    private static readonly Regex FmtExp00 = JsRegex.Create(@"E\+00$");
    private static readonly Regex OneDigitExp = JsRegex.Create("e[+-][0-9]$");
    private static readonly Regex FmtExpMinus = JsRegex.Create(@"E\-");
    private static readonly Regex EPlus = JsRegex.Create(@"e\+");
    private static readonly Regex AnyE = JsRegex.Create("[Ee]");
    private static readonly Regex DotTail = JsRegex.Create(@"\.[0#?]*$");

    // ToIntegerOrInfinity rồi kẹp vào int: NaN thành 0 như đối số của substr.
    private static int JsInt(double d) => double.IsNaN(d) ? 0 : d >= int.MaxValue ? int.MaxValue : d <= int.MinValue ? int.MinValue : (int)Math.Truncate(d);

    // Number#toPrecision với độ chính xác kiểu double: số không hữu hạn trả về trước khi kiểm tra miền độ chính xác.
    private static string ToPrecisionJs(double x, double p)
    {
        if (!double.IsFinite(x))
        {
            return JsNumber.ToString(x);
        }

        var digits = JsInt(p);
        CheckDigits(digits, 1, 100);
        return JsNumber.ToPrecision(x, digits);
    }

    private static void CheckDigits(int digits, int min, int max)
    {
        if (digits < min || digits > max)
        {
            throw new SsfException("RangeError: số chữ số " + digits);
        }
    }

    // ue / xe (write_num_pct)
    private static string WriteNumPct(string type, string fmt, double val)
    {
        var sfmt = Pct.Replace(fmt, "");
        var mul = fmt.Length - sfmt.Length;
        return WriteNum(type, sfmt, val * Math.Pow(10, 2 * mul)) + Fill("%", mul);
    }

    // de / _e (write_num_cm)
    private static string WriteNumCm(string type, string fmt, double val)
    {
        var idx = fmt.Length - 1;
        while (CodeAt(fmt, idx - 1) == ',')
        {
            --idx;
        }

        return WriteNum(type, Substr(fmt, 0, idx), val / Math.Pow(10, 3 * (fmt.Length - idx)));
    }

    // ve (write_num_exp, bản cho số thực) và Oe (bản cho số nguyên)
    private static string WriteNumExp(string fmt, double val, bool integer)
    {
        string o;
        var idx = fmt.IndexOf('E') - fmt.IndexOf('.') - 1;
        if (ExpFixed.IsMatch(fmt))
        {
            if (val == 0)
            {
                return "0.0E+0";
            }

            if (val < 0)
            {
                return "-" + WriteNumExp(fmt, -val, integer);
            }

            var period = fmt.IndexOf('.');
            if (period == -1)
            {
                period = fmt.IndexOf('E');
            }

            // Giữ kiểu double như JS: với Infinity, ee là NaN và kết quả là "N.aNE+NaN".
            var ee = Math.Floor(Math.Log(val) * Log10E) % period;
            if (ee < 0)
            {
                ee += period;
            }

            o = ToPrecisionJs(val / Math.Pow(10, ee), idx + 1 + ((period + ee) % period));
            var noExp = integer ? !AnyE.IsMatch(o) : !o.Contains('e');
            if (noExp)
            {
                var fakee = Math.Floor(Math.Log(val) * Log10E);
                if (!o.Contains('.'))
                {
                    o = CharAt(o, 0) + "." + Substr(o, 1) + "E+" + JsNumber.ToString(fakee - o.Length + ee);
                }
                else
                {
                    o += "E+" + JsNumber.ToString(fakee - ee);
                }

                if (!integer)
                {
                    while (Substr(o, 0, 2) == "0.")
                    {
                        o = CharAt(o, 0) + Substr(o, 2, period) + "." + Substr(o, 2 + period);
                        o = FirstReplace(LeadingZerosDigit, o, "$1");
                        o = FirstReplace(LeadingZerosDot, o, "0.");
                    }
                }

                o = FirstReplace(PlusMinus, o, "-");
            }

            var head = JsInt((period + ee) % period);
            var tail = JsInt(ee);
            o = FirstReplace(ExpMantissa, o, m =>
                m.Groups[1].Value + m.Groups[2].Value + Substr(m.Groups[3].Value, 0, head) + "." + Substr(m.Groups[3].Value, tail) + "E");
        }
        else
        {
            CheckDigits(idx, 0, 100);
            o = JsNumber.ToExponential(val, idx);
        }

        if (FmtExp00.IsMatch(fmt) && OneDigitExp.IsMatch(o))
        {
            o = Substr(o, 0, o.Length - 1) + "0" + CharAt(o, o.Length - 1);
        }

        if (FmtExpMinus.IsMatch(fmt) && EPlus.IsMatch(o))
        {
            o = FirstReplace(EPlus, o, "e");
        }

        var e = o.IndexOf('e');
        return e < 0 ? o : o[..e] + "E" + o[(e + 1)..];
    }

    // ge (write_num_f1)
    private static string WriteNumF1(Match r, double aval, string sign)
    {
        var den = double.Parse(r.Groups[4].Value, CultureInfo.InvariantCulture);
        var rr = JsNumber.Round(aval * den);
        var b = Math.Floor(rr / den);
        var myn = rr - (b * den);
        var myd = den;
        return sign + (b == 0 ? "" : JsNumber.ToString(b)) + " "
            + (myn == 0
                ? Fill(" ", r.Groups[1].Length + 1 + r.Groups[4].Length)
                : PadSpace(myn, r.Groups[1].Length) + r.Groups[2].Value + "/" + r.Groups[3].Value + Pad0(myd, r.Groups[4].Length));
    }

    // me (write_num_f2)
    private static string WriteNumF2(Match r, double aval, string sign) =>
        sign + (aval == 0 ? "" : JsNumber.ToString(aval)) + Fill(" ", r.Groups[1].Length + 2 + r.Groups[4].Length);

    private static string ParenStrip(string fmt) =>
        FirstReplace(CloseParenChar, FirstReplace(SpaceCloseParen, FirstReplace(OpenParenSpaces, fmt, ""), ""), "");

    // Se (write_num_flt)
    private static string WriteNumFlt(string type, string fmt, double val)
    {
        if (CodeAt(type, 0) == '(' && !CloseParen.IsMatch(fmt))
        {
            var ffmt = ParenStrip(fmt);
            if (val >= 0)
            {
                return WriteNumFlt("n", ffmt, val);
            }

            return "(" + WriteNumFlt("n", ffmt, -val) + ")";
        }

        if (CodeAt(fmt, fmt.Length - 1) == ',')
        {
            return WriteNumCm(type, fmt, val);
        }

        if (fmt.Contains('%'))
        {
            return WriteNumPct(type, fmt, val);
        }

        if (fmt.Contains('E'))
        {
            return WriteNumExp(fmt, val, integer: false);
        }

        if (CodeAt(fmt, 0) == '$')
        {
            return "$" + WriteNumFlt(type, Substr(fmt, CharAt(fmt, 1) == " " ? 2 : 1), val);
        }

        string o;
        Match r;
        var aval = Math.Abs(val);
        var sign = val < 0 ? "-" : "";
        if (AllZeros.IsMatch(fmt))
        {
            return sign + Pad0R(aval, fmt.Length);
        }

        if (HashQ.IsMatch(fmt))
        {
            o = Pad0R(val, 0);
            if (o == "0")
            {
                o = "";
            }

            return o.Length > fmt.Length ? o : Hashq(Substr(fmt, 0, fmt.Length - o.Length)) + o;
        }

        if ((r = Frac1.Match(fmt)).Success)
        {
            return WriteNumF1(r, aval, sign);
        }

        if (HashZero.IsMatch(fmt))
        {
            return sign + Pad0R(aval, fmt.Length - fmt.IndexOf('0'));
        }

        if ((r = Dec1.Match(fmt)).Success)
        {
            var h = Hashq(r.Groups[1].Value);
            o = Rnd(val, r.Groups[1].Length);
            o = FirstReplace(NoDot, o, "$1." + h.Replace("$", "$$"));
            o = FirstReplace(EndsWithDot, o, "." + h.Replace("$", "$$"));
            o = FirstReplace(DotDigitsEnd, o, m => "." + m.Groups[1].Value + Fill("0", h.Length - m.Groups[1].Length));
            return fmt.Contains("0.", StringComparison.Ordinal) ? o : FirstReplace(LeadingZeroDot, o, ".");
        }

        fmt = FirstReplace(LeadingHash, fmt, "$1");
        if ((r = ZeroDotHash.Match(fmt)).Success)
        {
            o = Rnd(aval, r.Groups[2].Length);
            o = FirstReplace(DotSignificant, o, ".$1");
            o = FirstReplace(IntegerOnly, o, "$1.");
            o = FirstReplace(LeadingZeroDot, o, r.Groups[1].Length > 0 ? "0." : ".");
            return sign + o;
        }

        if (Thousands.IsMatch(fmt))
        {
            return sign + Commaify(Pad0R(aval, 0));
        }

        if ((r = ThousandsDec.Match(fmt)).Success)
        {
            if (val < 0)
            {
                return "-" + WriteNumFlt(type, fmt, -val);
            }

            var n = r.Groups[1].Length;
            return Commaify(JsNumber.ToString(Math.Floor(val) + Carry(val, n))) + "." + Pad0(Dec(val, n), n);
        }

        if (HashCommaHash.IsMatch(fmt))
        {
            return WriteNumFlt(type, FirstReplace(HashCommaPrefix, fmt, ""), val);
        }

        if (Dashes.IsMatch(fmt))
        {
            o = Reverse(WriteNumFlt(type, DashChars.Replace(fmt, ""), val));
            var ri = 0;
            var oo = o;
            return Reverse(ZeroOrHash.Replace(Reverse(Backslashes.Replace(fmt, "")), m =>
                ri < oo.Length ? oo[ri++].ToString() : m.Value == "0" ? "0" : ""));
        }

        if (Phone.IsMatch(fmt))
        {
            o = WriteNumFlt(type, "##########", val);
            return "(" + Substr(o, 0, 3) + ") " + Substr(o, 3, 3) + "-" + Substr(o, 6);
        }

        return WriteNumFraction(type, fmt, val, aval, sign, integer: false);
    }

    private static string WriteNumFraction(string type, string fmt, double val, double aval, string sign, bool integer)
    {
        Match r;
        string o;
        if ((r = FracSimple.Match(fmt)).Success)
        {
            var ri = Math.Min(r.Groups[4].Length, 7);
            var ff = Frac(aval, Math.Pow(10, ri) - 1, false);
            o = sign;
            var oa = WriteNum("n", r.Groups[1].Value, ff.N);
            if (CharAt(oa, oa.Length - 1) == " ")
            {
                oa = Substr(oa, 0, oa.Length - 1) + "0";
            }

            o += oa + r.Groups[2].Value + "/" + r.Groups[3].Value;
            oa = RPadSpace(ff.D, ri);
            if (oa.Length < r.Groups[4].Length)
            {
                oa = Hashq(Substr(r.Groups[4].Value, r.Groups[4].Length - oa.Length)) + oa;
            }

            return o + oa;
        }

        if ((r = FracMixed.Match(fmt)).Success)
        {
            var ri = Math.Min(Math.Max(r.Groups[1].Length, r.Groups[4].Length), 7);
            var ff = Frac(aval, Math.Pow(10, ri) - 1, true);
            var whole = ff.W != 0 && !double.IsNaN(ff.W) ? JsNumber.ToString(ff.W) : (ff.N != 0 && !double.IsNaN(ff.N) ? "" : "0");
            return sign + whole + " "
                + (ff.N != 0 && !double.IsNaN(ff.N)
                    ? PadSpace(ff.N, ri) + r.Groups[2].Value + "/" + r.Groups[3].Value + RPadSpace(ff.D, ri)
                    : Fill(" ", (2 * ri) + 1 + r.Groups[2].Length + r.Groups[3].Length));
        }

        if (DigitsOnly.IsMatch(fmt))
        {
            o = integer ? JsNumber.ToString(val) : Pad0R(val, 0);
            if (fmt.Length <= o.Length)
            {
                return o;
            }

            return Hashq(Substr(fmt, 0, fmt.Length - o.Length)) + o;
        }

        if ((r = (integer ? DigitsDotInt : DigitsDotFlt).Match(fmt)).Success)
        {
            var digits = Math.Min(r.Groups[2].Length, 10);
            o = FirstReplace(TrailingZerosAfterNonZero, JsNumber.ToFixed(val, digits), "$1");
            var ri = o.IndexOf('.');
            var lres = fmt.IndexOf('.') - ri;
            var rres = fmt.Length - o.Length - lres;
            return Hashq(Substr(fmt, 0, lres) + o + Substr(fmt, fmt.Length - rres));
        }

        if ((r = ZeroComma.Match(fmt)).Success)
        {
            if (val < 0)
            {
                return "-" + (integer ? WriteNumInt(type, fmt, -val) : WriteNumFlt(type, fmt, -val));
            }

            var n = r.Groups[1].Length;
            var ri = integer ? 0 : Dec(val, n);
            var body = Commaify(integer ? JsNumber.ToString(val) : Flr(val));
            body = FirstReplace(OneCommaThree, body, "0$&");
            body = FirstReplace(DigitsOnlyNum, body, m => "00," + (m.Value.Length < 3 ? Pad0(0.0, 3 - m.Value.Length) : "") + m.Value);
            return body + "." + Pad0(ri, n);
        }

        switch (fmt)
        {
            case "###,##0.00" when !integer:
                return WriteNumFlt(type, "#,##0.00", val);
            case "###,###":
            case "##,###":
            case "#,###":
                {
                    var x = Commaify(integer ? JsNumber.ToString(aval) : Pad0R(aval, 0));
                    return x != "0" ? sign + x : "";
                }

            case "###,###.00" when !integer:
                return FirstReplace(LeadingZeroDot, WriteNumFlt(type, "###,##0.00", val), ".");
            case "#,###.00" when !integer:
                return FirstReplace(LeadingZeroDot, WriteNumFlt(type, "#,##0.00", val), ".");
        }

        if (integer && DotTail.IsMatch(fmt))
        {
            var last = fmt.LastIndexOf('.');
            return WriteNumInt(type, Slice(fmt, 0, last), val) + Hashq(Slice(fmt, last));
        }

        throw new SsfException("unsupported format |" + fmt + "|");
    }

    // Re (write_num_int)
    private static string WriteNumInt(string type, string fmt, double val)
    {
        if (CodeAt(type, 0) == '(' && !CloseParen.IsMatch(fmt))
        {
            var ffmt = ParenStrip(fmt);
            if (val >= 0)
            {
                return WriteNumInt("n", ffmt, val);
            }

            return "(" + WriteNumInt("n", ffmt, -val) + ")";
        }

        if (CodeAt(fmt, fmt.Length - 1) == ',')
        {
            return WriteNumCm(type, fmt, val);
        }

        if (fmt.Contains('%'))
        {
            return WriteNumPct(type, fmt, val);
        }

        if (fmt.Contains('E'))
        {
            return WriteNumExp(fmt, val, integer: true);
        }

        if (CodeAt(fmt, 0) == '$')
        {
            return "$" + WriteNumInt(type, Substr(fmt, CharAt(fmt, 1) == " " ? 2 : 1), val);
        }

        string o;
        Match r;
        var aval = Math.Abs(val);
        var sign = val < 0 ? "-" : "";
        if (AllZeros.IsMatch(fmt))
        {
            return sign + Pad0(aval, fmt.Length);
        }

        if (HashQ.IsMatch(fmt))
        {
            o = JsNumber.ToString(val);
            if (val == 0)
            {
                o = "";
            }

            return o.Length > fmt.Length ? o : Hashq(Substr(fmt, 0, fmt.Length - o.Length)) + o;
        }

        if ((r = Frac1.Match(fmt)).Success)
        {
            return WriteNumF2(r, aval, sign);
        }

        if (HashZero.IsMatch(fmt))
        {
            return sign + Pad0(aval, fmt.Length - fmt.IndexOf('0'));
        }

        if ((r = Dec1.Match(fmt)).Success)
        {
            var h = Hashq(r.Groups[1].Value);
            o = JsNumber.ToString(val);
            o = FirstReplace(NoDot, o, "$1." + h.Replace("$", "$$"));
            o = FirstReplace(EndsWithDot, o, "." + h.Replace("$", "$$"));
            o = FirstReplace(DotDigitsEnd, o, m => "." + m.Groups[1].Value + Fill("0", h.Length - m.Groups[1].Length));
            return fmt.Contains("0.", StringComparison.Ordinal) ? o : FirstReplace(LeadingZeroDot, o, ".");
        }

        fmt = FirstReplace(LeadingHash, fmt, "$1");
        if ((r = ZeroDotHash.Match(fmt)).Success)
        {
            o = JsNumber.ToString(aval);
            o = FirstReplace(DotSignificant, o, ".$1");
            o = FirstReplace(IntegerOnly, o, "$1.");
            o = FirstReplace(LeadingZeroDot, o, r.Groups[1].Length > 0 ? "0." : ".");
            return sign + o;
        }

        if (Thousands.IsMatch(fmt))
        {
            return sign + Commaify(JsNumber.ToString(aval));
        }

        if ((r = ThousandsDec.Match(fmt)).Success)
        {
            return val < 0 ? "-" + WriteNumInt(type, fmt, -val) : Commaify(JsNumber.ToString(val)) + "." + Fill("0", r.Groups[1].Length);
        }

        if (HashCommaHash.IsMatch(fmt))
        {
            return WriteNumInt(type, FirstReplace(HashCommaPrefix, fmt, ""), val);
        }

        if (Dashes.IsMatch(fmt))
        {
            o = Reverse(WriteNumInt(type, DashChars.Replace(fmt, ""), val));
            var ri = 0;
            var oo = o;
            return Reverse(ZeroOrHash.Replace(Reverse(Backslashes.Replace(fmt, "")), m =>
                ri < oo.Length ? oo[ri++].ToString() : m.Value == "0" ? "0" : ""));
        }

        if (Phone.IsMatch(fmt))
        {
            o = WriteNumInt(type, "##########", val);
            return "(" + Substr(o, 0, 3) + ") " + Substr(o, 3, 3) + "-" + Substr(o, 6);
        }

        return WriteNumFraction(type, fmt, val, aval, sign, integer: true);
    }

    // Ie (write_num)
    private static string WriteNum(string type, string fmt, double val) =>
        JsNumber.IsInt32(val) ? WriteNumInt(type, fmt, val) : WriteNumFlt(type, fmt, val);

    // ---------------------------------------------------------------- chọn mục và dàn chữ

    // Ne (SSF_split_fmt)
    private static List<string> SplitFmt(string fmt)
    {
        var o = new List<string>();
        var inStr = false;
        var j = 0;
        for (var i = 0; i < fmt.Length; ++i)
        {
            switch (fmt[i])
            {
                case '"':
                    inStr = !inStr;
                    break;
                case '_':
                case '*':
                case '\\':
                    ++i;
                    break;
                case ';':
                    o.Add(Substr(fmt, j, i - j));
                    j = i + 1;
                    break;
            }
        }

        o.Add(Substr(fmt, j));
        if (inStr)
        {
            throw new SsfException("Format |" + fmt + "| unterminated string ");
        }

        return o;
    }

    private static readonly Regex AbsTime = new("\\[[HhMmSs\u0E0A\u0E19\u0E17]*\\]", RegexOptions.CultureInvariant);

    // Fe (fmt_is_date)
    internal static bool IsDate(string fmt)
    {
        var i = 0;
        while (i < fmt.Length)
        {
            var c = fmt[i];
            switch (c)
            {
                case 'G':
                    if (IsGeneral(fmt, i))
                    {
                        i += 6;
                    }

                    i++;
                    break;
                case '"':
                    for (; CodeAt(fmt, ++i) != '"' && i < fmt.Length;)
                    {
                    }

                    ++i;
                    break;
                case '\\':
                case '_':
                    i += 2;
                    break;
                case '@':
                    ++i;
                    break;
                case 'B':
                case 'b':
                    if (CharAt(fmt, i + 1) is "1" or "2")
                    {
                        return true;
                    }

                    return true;
                case 'M' or 'D' or 'Y' or 'H' or 'S' or 'E' or 'm' or 'd' or 'y' or 'h' or 's' or 'e' or 'g':
                    return true;
                case 'A' or 'a' or '上':
                    if (Substr(fmt, i, 3).ToUpperInvariant() == "A/P" || Substr(fmt, i, 5).ToUpperInvariant() == "AM/PM"
                        || Substr(fmt, i, 5).ToUpperInvariant() == "上午/下午")
                    {
                        return true;
                    }

                    ++i;
                    break;
                case '[':
                    {
                        var o = c.ToString();
                        while (CharAt(fmt, i++) != "]" && i < fmt.Length)
                        {
                            o += CharAt(fmt, i);
                        }

                        if (AbsTime.IsMatch(o))
                        {
                            return true;
                        }

                        break;
                    }

                case '.' or '0' or '#':
                    {
                        string cc;
                        while (i < fmt.Length && ("0#?.,E+-%".Contains(cc = CharAt(fmt, ++i), StringComparison.Ordinal)
                            || (cc == "\\" && CharAt(fmt, i + 1) == "-" && "0#".Contains(CharAt(fmt, i + 2), StringComparison.Ordinal))))
                        {
                        }

                        break;
                    }

                case '?':
                    while (CodeAt(fmt, ++i) == c)
                    {
                    }

                    break;
                case '*':
                    ++i;
                    if (CharAt(fmt, i) is " " or "*")
                    {
                        ++i;
                    }

                    break;
                case '(' or ')' or ' ':
                    ++i;
                    break;
                case >= '1' and <= '9':
                    while (i < fmt.Length && "0123456789".Contains(CharAt(fmt, ++i), StringComparison.Ordinal))
                    {
                    }

                    break;
                default:
                    ++i;
                    break;
            }
        }

        return false;
    }

    // LECH-21: chọn phân đoạn định dạng theo giá trị serial (giống ChooseFmt trong FormatResolved).
    internal static string? ResolveSection(string fmt, double serial)
    {
        if (string.IsNullOrEmpty(fmt) || IsGeneral(fmt, 0))
        {
            return null;
        }

        try
        {
            var (_, section) = ChooseFmt(fmt, serial);
            return string.IsNullOrEmpty(section) || IsGeneral(section) ? null : section;
        }
        catch (SsfException)
        {
            return null;
        }
    }

    // LECH-21: nhận biết định dạng ngày đặt tháng trước ngày (14, m/d/yy, mm-dd-yy, m/d/yyyy h:mm, mmm d yyyy…)
    // bằng máy trạng thái 2 lượt khớp EvalFmt; loại trừ định dạng chỉ giờ, chỉ tháng-năm, ngày-trước-tháng và ISO yyyy-mm-dd.
    internal static bool IsMonthFirstDate(string fmt, double serial) =>
        ResolveSection(fmt, serial) is { } section && IsMonthFirstDateSection(section);

    // LECH-21: quét token 2 lượt trên một phân đoạn định dạng đã tách ';' và chọn theo serial.
    internal static bool IsMonthFirstDateSection(string section)
    {
        if (string.IsNullOrEmpty(section) || IsGeneral(section, 0))
        {
            return false;
        }

        var tokens = new List<(char Kind, int Len)>(8);
        var s = 0;
        var lst = 't';
        var hasDate = false;
        while (s < section.Length)
        {
            var c = section[s];
            switch (c)
            {
                case 'G':
                    if (!IsGeneral(section, s))
                    {
                        return false;
                    }

                    s += 7;
                    break;
                case '"':
                    ++s;
                    while (s < section.Length && section[s] != '"')
                    {
                        ++s;
                    }

                    if (s >= section.Length)
                    {
                        return false;
                    }

                    ++s;
                    break;
                case '\\':
                case '_':
                case '*':
                    s += 2;
                    break;
                case '@':
                    ++s;
                    break;
                case 'B' or 'b' when s + 1 < section.Length && section[s + 1] is '1' or '2':
                    hasDate = true;
                    lst = 'b';
                    s += 2;
                    break;
                case 'B' or 'b' or 'M' or 'D' or 'Y' or 'H' or 'S' or 'E' or 'm' or 'd' or 'y' or 'h' or 's' or 'e' or 'g':
                    {
                        var kind = char.ToLowerInvariant(c);
                        var start = s;
                        while (++s < section.Length && char.ToLowerInvariant(section[s]) == kind)
                        {
                        }

                        var len = s - start;
                        hasDate = true;
                        if (kind == 'm' && lst == 'h')
                        {
                            kind = 'M';
                        }

                        tokens.Add((kind, len));
                        lst = kind;
                        break;
                    }

                case 'A' or 'a' or '上':
                    if (Substr(section, s, 5).Equals("AM/PM", StringComparison.OrdinalIgnoreCase)
                        || Substr(section, s, 5) == "上午/下午")
                    {
                        hasDate = true;
                        s += 5;
                    }
                    else if (Substr(section, s, 3).Equals("A/P", StringComparison.OrdinalIgnoreCase))
                    {
                        hasDate = true;
                        s += 3;
                    }
                    else
                    {
                        ++s;
                    }

                    lst = 'a';
                    break;
                case '[':
                    {
                        var close = section.IndexOf(']', s + 1);
                        if (close < 0)
                        {
                            return false;
                        }

                        var block = section[s..(close + 1)];
                        if (block.Length > 2 && AbsTime.IsMatch(block))
                        {
                            hasDate = true;
                            tokens.Add(('Z', block.Length - 2));
                            lst = char.ToLowerInvariant(block[1]);
                        }

                        s = close + 1;
                        break;
                    }

                case '.' when hasDate && s + 1 < section.Length && section[s + 1] == '0':
                    {
                        var start = s;
                        while (++s < section.Length && section[s] == '0')
                        {
                        }

                        tokens.Add(('s', s - start));
                        break;
                    }

                case '.' or '0' or '#':
                    while (++s < section.Length && "0#?.,E+-%".Contains(section[s]))
                    {
                    }

                    break;
                case '?':
                    while (++s < section.Length && section[s] == '?')
                    {
                    }

                    lst = '?';
                    break;
                case >= '1' and <= '9':
                    while (++s < section.Length && section[s] is >= '0' and <= '9')
                    {
                    }

                    break;
                default:
                    ++s;
                    break;
            }
        }

        // Lượt ngược (phải → trái, khớp EvalFmt): 'm' đứng ngay trước 's' là phút (ví dụ mm:ss).
        var backLst = 't';
        for (var i = tokens.Count - 1; i >= 0; --i)
        {
            var (kind, len) = tokens[i];
            switch (kind)
            {
                case 'h' or 's' or 'd' or 'y' or 'b' or 'M' or 'e':
                    backLst = kind;
                    break;
                case 'm':
                    if (backLst == 's')
                    {
                        tokens[i] = ('M', len);
                    }

                    break;
            }
        }

        var firstMonth = -1;
        var firstDay = -1;
        var firstYear4 = -1;
        for (var i = 0; i < tokens.Count; i++)
        {
            var (kind, len) = tokens[i];
            if (firstMonth < 0 && kind == 'm')
            {
                firstMonth = i;
            }

            if (firstDay < 0 && kind == 'd' && len is 1 or 2)
            {
                firstDay = i;
            }

            if (firstYear4 < 0 && (kind == 'e' || (kind is 'y' or 'b' && len >= 3)))
            {
                firstYear4 = i;
            }
        }

        if (firstMonth < 0 || firstDay < 0 || firstMonth > firstDay)
        {
            return false;
        }

        // Thứ tự Năm(4 số)–Tháng–Ngày (yyyy-mm-dd, e-mm-dd): ViDateParser.IsoLike đã đọc đúng, giữ nguyên chữ gốc.
        return firstYear4 < 0 || firstYear4 > firstMonth;
    }

    // LECH-21: chuyển số serial ngày Excel thành chuỗi dd/MM/yyyy (bỏ phần giờ), thuần số học lịch qua ParseDateCode.
    internal static string? FormatDdMmYyyy(double serial, bool date1904)
    {
        if (!double.IsFinite(serial))
        {
            return null;
        }

        var dc = ParseDateCode(serial, date1904);
        if (dc is null || dc.Da < 1 || dc.Mo is < 1 or > 12 || dc.Y is < 1900 or > 9999)
        {
            return null;
        }

        return string.Create(CultureInfo.InvariantCulture, $"{(int)dc.Da:00}/{(int)dc.Mo:00}/{(int)dc.Y:0000}");
    }


    private sealed class Tok(string t, string v, bool rawNumber = false)
    {
        public string T = t;
        public string V = v;
        public bool RawNumber = rawNumber;
    }

    // Pe (eval_fmt)
    private static string EvalFmt(string fmt, object v, bool date1904, int flen)
    {
        var o = new List<Tok>();
        var s = 0;
        var lst = "t";
        DateCode? dt = null;
        var hr = "H";
        var num = v as double? ?? Num(v);
        while (s < fmt.Length)
        {
            var c = fmt[s].ToString();
            switch (fmt[s])
            {
                case 'G':
                    if (!IsGeneral(fmt, s))
                    {
                        throw new SsfException("unrecognized character " + c + " in " + fmt);
                    }

                    o.Add(new Tok("G", "General"));
                    s += 7;
                    break;
                case '"':
                    {
                        var sb = new StringBuilder();
                        int h;
                        while ((h = CodeAt(fmt, ++s)) != '"' && s < fmt.Length)
                        {
                            sb.Append(h < 0 ? '\0' : (char)h);
                        }

                        o.Add(new Tok("t", sb.ToString()));
                        ++s;
                        break;
                    }

                case '\\':
                    {
                        var w = CharAt(fmt, ++s);
                        o.Add(new Tok(w is "(" or ")" ? w : "t", w));
                        ++s;
                        break;
                    }

                case '_':
                    o.Add(new Tok("t", " "));
                    s += 2;
                    break;
                case '@':
                    o.Add(new Tok("T", Str(v), v is double));
                    ++s;
                    break;
                case 'B' or 'b' when CharAt(fmt, s + 1) is "1" or "2":
                    if (dt == null)
                    {
                        dt = ParseDateCode(num, date1904, CharAt(fmt, s + 1) == "2");
                        if (dt == null)
                        {
                            return "";
                        }
                    }

                    o.Add(new Tok("X", Substr(fmt, s, 2)));
                    lst = c;
                    s += 2;
                    break;
                case 'B' or 'b' or 'M' or 'D' or 'Y' or 'H' or 'S' or 'E' or 'm' or 'd' or 'y' or 'h' or 's' or 'e' or 'g':
                    {
                        var f = c.ToLowerInvariant();
                        if (num < 0)
                        {
                            return "";
                        }

                        if (dt == null)
                        {
                            dt = ParseDateCode(num, date1904);
                            if (dt == null)
                            {
                                return "";
                            }
                        }

                        var tok = f;
                        while (++s < fmt.Length && CharAt(fmt, s).ToLowerInvariant() == f)
                        {
                            tok += f;
                        }

                        if (f == "m" && lst.ToLowerInvariant() == "h")
                        {
                            f = "M";
                        }

                        if (f == "h")
                        {
                            f = hr;
                        }

                        o.Add(new Tok(f, tok));
                        lst = f;
                        break;
                    }

                case 'A' or 'a' or '上':
                    {
                        var q = new Tok(c, c);
                        dt ??= ParseDateCode(num, date1904);
                        if (Substr(fmt, s, 3).ToUpperInvariant() == "A/P")
                        {
                            if (dt != null)
                            {
                                q.V = dt.H >= 12 ? "P" : "A";
                            }

                            q.T = "T";
                            hr = "h";
                            s += 3;
                        }
                        else if (Substr(fmt, s, 5).ToUpperInvariant() == "AM/PM")
                        {
                            if (dt != null)
                            {
                                q.V = dt.H >= 12 ? "PM" : "AM";
                            }

                            q.T = "T";
                            s += 5;
                            hr = "h";
                        }
                        else if (Substr(fmt, s, 5).ToUpperInvariant() == "上午/下午")
                        {
                            if (dt != null)
                            {
                                q.V = dt.H >= 12 ? "下午" : "上午";
                            }

                            q.T = "T";
                            s += 5;
                            hr = "h";
                        }
                        else
                        {
                            q.T = "t";
                            ++s;
                        }

                        if (dt == null && q.T == "T")
                        {
                            return "";
                        }

                        o.Add(q);
                        lst = c;
                        break;
                    }

                case '[':
                    {
                        var block = c;
                        while (true)
                        {
                            var ch = CharAt(fmt, s);
                            s++;
                            if (!(ch != "]" && s < fmt.Length))
                            {
                                break;
                            }

                            block += CharAt(fmt, s);
                        }

                        if (Slice(block, -1) != "]")
                        {
                            throw new SsfException("unterminated \"[\" block: |" + block + "|");
                        }

                        if (AbsTime.IsMatch(block))
                        {
                            if (dt == null)
                            {
                                dt = ParseDateCode(num, date1904);
                                if (dt == null)
                                {
                                    return "";
                                }
                            }

                            o.Add(new Tok("Z", block.ToLowerInvariant()));
                            lst = CharAt(block, 1);
                        }
                        else if (block.Contains('$'))
                        {
                            var m = DollarBlock.Match(block);
                            var cur = m.Success && m.Groups[1].Value.Length > 0 ? m.Groups[1].Value : "$";
                            if (!IsDate(fmt))
                            {
                                o.Add(new Tok("t", cur));
                            }
                        }

                        break;
                    }

                case '.' when dt != null:
                    {
                        var tok = c;
                        while (++s < fmt.Length && fmt[s] == '0')
                        {
                            tok += "0";
                        }

                        o.Add(new Tok("s", tok));
                        break;
                    }

                case '.' or '0' or '#':
                    {
                        var tok = c;
                        while (++s < fmt.Length && "0#?.,E+-%".Contains(fmt[s]))
                        {
                            tok += fmt[s];
                        }

                        o.Add(new Tok("n", tok));
                        break;
                    }

                case '?':
                    {
                        var tok = c;
                        while (CharAt(fmt, ++s) == c)
                        {
                            tok += c;
                        }

                        o.Add(new Tok(c, tok));
                        lst = c;
                        break;
                    }

                case '*':
                    ++s;
                    if (CharAt(fmt, s) is " " or "*")
                    {
                        ++s;
                    }

                    break;
                case '(' or ')':
                    o.Add(new Tok(flen == 1 ? "t" : c, c));
                    ++s;
                    break;
                case >= '1' and <= '9':
                    {
                        var tok = c;
                        while (s < fmt.Length && "0123456789".Contains(CharAt(fmt, ++s), StringComparison.Ordinal))
                        {
                            tok += CharAt(fmt, s);
                        }

                        o.Add(new Tok("D", tok));
                        break;
                    }

                case ' ':
                    o.Add(new Tok(c, c));
                    ++s;
                    break;
                case '$':
                    o.Add(new Tok("t", "$"));
                    ++s;
                    break;
                default:
                    if (!",$-+/():!^&'~{}<>=€acfijklopqrtuvwxzP".Contains(fmt[s]))
                    {
                        throw new SsfException("unrecognized character " + c + " in " + fmt);
                    }

                    o.Add(new Tok("t", c));
                    ++s;
                    break;
            }
        }

        // Quét các phần ngày giờ từ phải sang trái.
        var bt = 0;
        var ss0 = 0;
        lst = "t";
        for (var i = o.Count - 1; i >= 0; --i)
        {
            switch (o[i].T)
            {
                case "h":
                case "H":
                    o[i].T = hr;
                    lst = "h";
                    if (bt < 1)
                    {
                        bt = 1;
                    }

                    break;
                case "s":
                    {
                        var ssm = SubSeconds.Match(o[i].V);
                        if (ssm.Success)
                        {
                            ss0 = Math.Max(ss0, ssm.Value.Length - 1);
                        }

                        if (bt < 3)
                        {
                            bt = 3;
                        }

                        lst = o[i].T;
                        break;
                    }

                case "d":
                case "y":
                case "M":
                case "e":
                    lst = o[i].T;
                    break;
                case "m":
                    if (lst == "s")
                    {
                        o[i].T = "M";
                        if (bt < 2)
                        {
                            bt = 2;
                        }
                    }

                    break;
                case "Z":
                    if (bt < 1 && HasH.IsMatch(o[i].V))
                    {
                        bt = 1;
                    }

                    if (bt < 2 && HasM.IsMatch(o[i].V))
                    {
                        bt = 2;
                    }

                    if (bt < 3 && HasS.IsMatch(o[i].V))
                    {
                        bt = 3;
                    }

                    break;
            }
        }

        switch (bt)
        {
            case 1:
                if (dt!.U >= .5)
                {
                    dt.U = 0;
                    ++dt.S;
                }

                if (dt.S >= 60)
                {
                    dt.S = 0;
                    ++dt.M;
                }

                if (dt.M >= 60)
                {
                    dt.M = 0;
                    ++dt.H;
                }

                break;
            case 2:
                if (dt!.U >= .5)
                {
                    dt.U = 0;
                    ++dt.S;
                }

                if (dt.S >= 60)
                {
                    dt.S = 0;
                    ++dt.M;
                }

                break;
        }

        // Thay các trường.
        var nstr = "";
        for (var i = 0; i < o.Count; ++i)
        {
            switch (o[i].T)
            {
                case "t" or "T" or " " or "D":
                    break;
                case "X":
                    o[i].V = "";
                    o[i].T = ";";
                    break;
                case "d" or "m" or "y" or "h" or "H" or "M" or "s" or "e" or "b" or "Z":
                    o[i].V = WriteDate(o[i].T[0], o[i].V, dt!, ss0);
                    o[i].T = "t";
                    break;
                case "n" or "?":
                    {
                        var jj = i + 1;
                        while (jj < o.Count && Merges(o, i, jj))
                        {
                            o[i].V += o[jj].V;
                            o[jj] = new Tok(";", "");
                            ++jj;
                        }

                        nstr += o[i].V;
                        i = jj - 1;
                        break;
                    }

                case "G":
                    o[i].T = "t";
                    o[i].V = General(v, date1904);
                    break;
            }
        }

        if (nstr.Length > 0)
        {
            string ostr;
            double myv;
            if (nstr[0] == '(')
            {
                myv = num;
                ostr = WriteNum("n", nstr, myv);
            }
            else
            {
                myv = num < 0 && flen > 1 ? -num : num;
                ostr = WriteNum("n", nstr, myv);
                if (myv < 0 && o.Count > 0 && o[0].T == "t")
                {
                    ostr = Substr(ostr, 1);
                    o[0].V = "-" + o[0].V;
                }
            }

            var jj = ostr.Length - 1;
            var decpt = o.Count;
            for (var i = 0; i < o.Count; ++i)
            {
                if (o[i].T != "t")
                {
                    if (o[i].RawNumber)
                    {
                        throw new SsfException("TypeError: v.indexOf is not a function");
                    }

                    if (o[i].V.Contains('.'))
                    {
                        decpt = i;
                        break;
                    }
                }
            }

            var lasti = o.Count;
            if (decpt == o.Count && !ostr.Contains('E'))
            {
                for (var i = o.Count - 1; i >= 0; --i)
                {
                    if (o[i].T is not ("n" or "?"))
                    {
                        continue;
                    }

                    if (jj >= o[i].V.Length - 1)
                    {
                        jj -= o[i].V.Length;
                        o[i].V = Substr(ostr, jj + 1, o[i].V.Length);
                    }
                    else if (jj < 0)
                    {
                        o[i].V = "";
                    }
                    else
                    {
                        o[i].V = Substr(ostr, 0, jj + 1);
                        jj = -1;
                    }

                    o[i].T = "t";
                    lasti = i;
                }

                if (jj >= 0 && lasti < o.Count)
                {
                    o[lasti].V = Substr(ostr, 0, jj + 1) + o[lasti].V;
                }
            }
            else if (decpt != o.Count && !ostr.Contains('E'))
            {
                jj = ostr.IndexOf('.') - 1;
                for (var i = decpt; i >= 0; --i)
                {
                    if (o[i].T is not ("n" or "?"))
                    {
                        continue;
                    }

                    var j = o[i].V.Contains('.') && i == decpt ? o[i].V.IndexOf('.') - 1 : o[i].V.Length - 1;
                    var vv = Substr(o[i].V, j + 1);
                    for (; j >= 0; --j)
                    {
                        if (jj >= 0 && (o[i].V[j] == '0' || o[i].V[j] == '#'))
                        {
                            vv = CharAt(ostr, jj--) + vv;
                        }
                    }

                    o[i].V = vv;
                    o[i].T = "t";
                    lasti = i;
                }

                if (jj >= 0 && lasti < o.Count)
                {
                    o[lasti].V = Substr(ostr, 0, jj + 1) + o[lasti].V;
                }

                jj = ostr.IndexOf('.') + 1;
                for (var i = decpt; i < o.Count; ++i)
                {
                    if (o[i].T is not ("n" or "?" or "(") && i != decpt)
                    {
                        continue;
                    }

                    var j = o[i].V.Contains('.') && i == decpt ? o[i].V.IndexOf('.') + 1 : 0;
                    var vv = Substr(o[i].V, 0, j);
                    for (; j < o[i].V.Length; ++j)
                    {
                        if (jj < ostr.Length)
                        {
                            vv += CharAt(ostr, jj++);
                        }
                    }

                    o[i].V = vv;
                    o[i].T = "t";
                    lasti = i;
                }
            }
        }

        for (var i = 0; i < o.Count; ++i)
        {
            if (o[i].T is "n" or "?")
            {
                var myv = flen > 1 && num < 0 && i > 0 && o[i - 1].V == "-" ? -num : num;
                o[i].V = WriteNum(o[i].T, o[i].V, myv);
                o[i].T = "t";
            }
        }

        var retval = new StringBuilder();
        foreach (var t in o)
        {
            retval.Append(t.V);
        }

        return retval.ToString();
    }

    private static bool Merges(List<Tok> o, int i, int k)
    {
        var c = o[k].T;
        var next = k + 1 < o.Count ? o[k + 1] : null;
        return c == "?" || c == "D"
            || ((c == " " || c == "t") && next != null && (next.T == "?" || (next.T == "t" && next.V == "/")))
            || (o[i].T == "(" && (c == " " || c == "n" || c == ")"))
            || (c == "t" && (o[k].V == "/" || (o[k].V == " " && next != null && next.T == "?")));
    }

    private static readonly Regex CondRegex = JsRegex.Create(@"\[(=|>[=]?|<[>=]?)(-?[0-9]+(?:\.[0-9]*)?)\]");
    private static readonly Regex CondPresent = JsRegex.Create(@"\[[=<>]");

    // Me (chkcond)
    private static bool CheckCond(double v, Match? rr)
    {
        if (rr == null || !rr.Success)
        {
            return false;
        }

        var thresh = JsNumber.ParseFloat(rr.Groups[2].Value);
        return rr.Groups[1].Value switch
        {
            "=" => v == thresh,
            ">" => v > thresh,
            "<" => v < thresh,
            "<>" => v != thresh,
            ">=" => v >= thresh,
            "<=" => v <= thresh,
            _ => false,
        };
    }

    // Ue (choose_fmt)
    private static (int L, string F) ChooseFmt(string f, object v)
    {
        var fmt = SplitFmt(f);
        var l = fmt.Count;
        var lat = fmt[l - 1].IndexOf('@');
        if (l < 4 && lat > -1)
        {
            --l;
        }

        if (fmt.Count > 4)
        {
            throw new SsfException("cannot find right format for |" + string.Join("|", fmt) + "|");
        }

        if (v is not double d)
        {
            return (4, fmt.Count == 4 || lat > -1 ? fmt[^1] : "@");
        }

        string[] full = fmt.Count switch
        {
            1 => lat > -1 ? ["General", "General", "General", fmt[0]] : [fmt[0], fmt[0], fmt[0], "@"],
            2 => lat > -1 ? [fmt[0], fmt[0], fmt[0], fmt[1]] : [fmt[0], fmt[1], fmt[0], "@"],
            3 => lat > -1 ? [fmt[0], fmt[1], fmt[0], fmt[2]] : [fmt[0], fmt[1], fmt[2], "@"],
            _ => [.. fmt],
        };
        var ff = d > 0 ? full[0] : d < 0 ? full[1] : full[2];
        if (!full[0].Contains('[') && !full[1].Contains('['))
        {
            return (l, ff);
        }

        if (CondPresent.IsMatch(full[0]) || CondPresent.IsMatch(full[1]))
        {
            var m1 = CondRegex.Match(full[0]);
            var m2 = CondRegex.Match(full[1]);
            return CheckCond(d, m1) ? (l, full[0])
                : CheckCond(d, m2) ? (l, full[1])
                : (l, full[m1.Success && m2.Success ? 2 : 1]);
        }

        return (l, ff);
    }

    // ---------------------------------------------------------------- General

    private static readonly Regex StripDecimalRe = JsRegex.Create(@"(?:\.0*|(\.[0-9]*[1-9])0+)$");
    private static readonly Regex NormalizeExpRe1 = JsRegex.Create(@"(?:\.0*|(\.[0-9]*[1-9])0+)[Ee]");
    private static readonly Regex NormalizeExpRe2 = JsRegex.Create("(E[+-])([0-9])$");

    private static string StripDecimal(string o) => !o.Contains('.') ? o : FirstReplace(StripDecimalRe, o, "$1"); // te

    private static string NormalizeExp(string o) // ae
    {
        if (!o.Contains('E'))
        {
            return o;
        }

        return FirstReplace(NormalizeExpRe2, FirstReplace(NormalizeExpRe1, o, "$1E"), "${1}0$2");
    }

    private static string SmallExp(double v) // ne
    {
        var w = v < 0 ? 12 : 11;
        var o = StripDecimal(JsNumber.ToFixed(v, 12));
        if (o.Length <= w)
        {
            return o;
        }

        o = JsNumber.ToPrecision(v, 10);
        if (o.Length <= w)
        {
            return o;
        }

        return JsNumber.ToExponential(v, 5);
    }

    private static string LargeExp(double v) // ie
    {
        var o = StripDecimal(JsNumber.ToFixed(v, 11));
        return o.Length > (v < 0 ? 12 : 11) || o == "0" || o == "-0" ? JsNumber.ToPrecision(v, 6) : o;
    }

    /// <summary>se (SSF_general_num).</summary>
    internal static string GeneralNum(double v)
    {
        var big = Math.Floor(Math.Log(Math.Abs(v)) * Log10E);
        string o;
        if (big >= -4 && big <= -1)
        {
            o = JsNumber.ToPrecision(v, 10 + (int)big);
        }
        else if (Math.Abs(big) <= 9)
        {
            o = SmallExp(v);
        }
        else if (big == 10)
        {
            o = Substr(JsNumber.ToFixed(v, 10), 0, 12);
        }
        else
        {
            o = LargeExp(v);
        }

        return StripDecimal(NormalizeExp(o.ToUpperInvariant()));
    }

    /// <summary>fe (SSF_general).</summary>
    internal static string General(object? v, bool date1904) => v switch
    {
        string s => s,
        bool b => b ? "TRUE" : "FALSE",
        double d => JsNumber.IsInt32(d) ? JsNumber.ToString(d) : GeneralNum(d),
        null => "",
        _ => throw new SsfException("unsupported value in General format"),
    };

    // ---------------------------------------------------------------- SSF_format

    /// <summary>Be (SSF_format) với chuỗi định dạng.</summary>
    internal static string Format(string fmt, object? v, bool date1904) => FormatResolved(fmt, v, date1904);

    /// <summary>Y: mã định dạng thay thế cho mã chưa có trong bảng.</summary>
    internal static int? DefaultMapOf(int id) => DefaultMap.TryGetValue(id, out var alt) ? alt : null;

    /// <summary>K: chuỗi định dạng dự phòng theo mã.</summary>
    internal static string? DefaultStringOf(int id) => DefaultStr.GetValueOrDefault(id);

    /// <summary>Be (SSF_format) với mã định dạng, tra trong bảng của sổ tính (đã nạp định dạng tùy chỉnh).</summary>
    internal static string Format(int id, object? v, bool date1904, IReadOnlyDictionary<int, string> table)
    {
        if (!table.TryGetValue(id, out var a))
        {
            a = DefaultMap.TryGetValue(id, out var alt) && table.TryGetValue(alt, out var viaMap) ? viaMap : null;
        }

        a ??= DefaultStr.GetValueOrDefault(id) ?? "General";
        return FormatResolved(a, v, date1904);
    }

    private static string FormatResolved(string a, object? v, bool date1904)
    {
        if (IsGeneral(a, 0))
        {
            return General(v, date1904);
        }

        var (l, f) = ChooseFmt(a, v ?? "");
        if (IsGeneral(f))
        {
            return General(v, date1904);
        }

        object value;
        switch (v)
        {
            case true:
                value = "TRUE";
                break;
            case false:
                value = "FALSE";
                break;
            case "" or null:
                return "";
            default:
                value = v;
                break;
        }

        return EvalFmt(f, value, date1904, l);
    }
}
