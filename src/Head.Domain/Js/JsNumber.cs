using System.Globalization;
using System.Numerics;

namespace Head.Domain.Js;

/// <summary>
/// Các phép đổi số thành chuỗi và làm tròn của JavaScript (ECMAScript 2024, mục 21.1.3 và 6.1.6.1.20), tính đúng trên
/// giá trị nhị phân thật của số thực bằng số nguyên lớn, để kết quả trùng từng ký tự với V8.
/// </summary>
public static class JsNumber
{
    /// <summary><c>Number::toString(x)</c>, tức <c>String(x)</c> và <c>"" + x</c>.</summary>
    public static string ToString(double x)
    {
        if (double.IsNaN(x))
        {
            return "NaN";
        }

        if (x == 0)
        {
            return "0";
        }

        if (double.IsInfinity(x))
        {
            return x > 0 ? "Infinity" : "-Infinity";
        }

        if (x < 0)
        {
            return "-" + ToString(-x);
        }

        // Số nguyên dương nhỏ hơn 10^15 (chính xác trong double): JS in đúng dãy chữ số thập phân.
        if (x < 1e15 && x == Math.Floor(x))
        {
            return ((long)x).ToString(CultureInfo.InvariantCulture);
        }

        // Chữ số ngắn nhất đọc lại đúng giá trị (.NET Core 3.0 trở lên dùng cùng tiêu chí với V8).
        var (digits, n) = ShortestDigits(x);
        var k = digits.Length;
        if (k <= n && n <= 21)
        {
            return digits + new string('0', n - k);
        }

        if (0 < n && n <= 21)
        {
            return digits[..n] + "." + digits[n..];
        }

        if (-6 < n && n <= 0)
        {
            return "0." + new string('0', -n) + digits;
        }

        var e = n - 1;
        var exp = (e < 0 ? "-" : "+") + Math.Abs(e).ToString(CultureInfo.InvariantCulture);
        return k == 1 ? digits + "e" + exp : digits[0] + "." + digits[1..] + "e" + exp;
    }

    // Trả về chữ số (không có số 0 thừa ở cuối) và số mũ n sao cho x = 0.d1d2... × 10^n.
    private static (string Digits, int N) ShortestDigits(double x)
    {
        var shortest = x.ToString("R", CultureInfo.InvariantCulture);
        var mantissa = shortest;
        var exponent = 0;
        var ePos = shortest.IndexOfAny(['E', 'e']);
        if (ePos >= 0)
        {
            mantissa = shortest[..ePos];
            exponent = int.Parse(shortest[(ePos + 1)..], NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
        }

        var dot = mantissa.IndexOf('.');
        var intPart = dot >= 0 ? mantissa[..dot] : mantissa;
        var fracPart = dot >= 0 ? mantissa[(dot + 1)..] : "";
        var all = intPart + fracPart;
        var leading = 0;
        while (leading < all.Length - 1 && all[leading] == '0')
        {
            leading++;
        }

        var n = intPart.Length - leading + exponent;
        var digits = all[leading..].TrimEnd('0');
        return (digits.Length == 0 ? "0" : digits, n);
    }

    /// <summary><c>Number.prototype.toFixed(f)</c>.</summary>
    public static string ToFixed(double x, int f)
    {
        if (double.IsNaN(x))
        {
            return "NaN";
        }

        if (Math.Abs(x) >= 1e21 || double.IsInfinity(x))
        {
            return ToString(x);
        }

        var sign = "";
        if (x < 0)
        {
            sign = "-";
            x = -x;
        }

        // n là số nguyên gần x × 10^f nhất; hai số cách đều thì lấy số lớn hơn.
        var n = RoundHalfUp(Exact.Of(x).Times(BigInteger.Pow(10, f)));
        var m = n.IsZero ? "0" : n.ToString(CultureInfo.InvariantCulture);
        if (f != 0)
        {
            if (m.Length <= f)
            {
                m = new string('0', f + 1 - m.Length) + m;
            }

            m = m[..^f] + "." + m[^f..];
        }

        return sign + m;
    }

    /// <summary><c>Number.prototype.toExponential(f)</c> với f cho trước.</summary>
    public static string ToExponential(double x, int f)
    {
        if (!double.IsFinite(x))
        {
            return ToString(x);
        }

        var sign = "";
        if (x < 0)
        {
            sign = "-";
            x = -x;
        }

        string m;
        int e;
        if (x == 0)
        {
            m = new string('0', f + 1);
            e = 0;
        }
        else
        {
            (m, e) = SignificantDigits(x, f + 1);
        }

        if (f != 0)
        {
            m = m[0] + "." + m[1..];
        }

        return sign + m + "e" + (e < 0 ? "-" : "+") + Math.Abs(e).ToString(CultureInfo.InvariantCulture);
    }

    /// <summary><c>Number.prototype.toPrecision(p)</c>.</summary>
    public static string ToPrecision(double x, int p)
    {
        if (!double.IsFinite(x))
        {
            return ToString(x);
        }

        var sign = "";
        if (x < 0)
        {
            sign = "-";
            x = -x;
        }

        string m;
        int e;
        if (x == 0)
        {
            m = new string('0', p);
            e = 0;
        }
        else
        {
            (m, e) = SignificantDigits(x, p);
            if (e < -6 || e >= p)
            {
                if (p != 1)
                {
                    m = m[0] + "." + m[1..];
                }

                return sign + m + "e" + (e < 0 ? "-" : "+") + Math.Abs(e).ToString(CultureInfo.InvariantCulture);
            }
        }

        if (e == p - 1)
        {
            return sign + m;
        }

        if (e >= 0)
        {
            return sign + m[..(e + 1)] + "." + m[(e + 1)..];
        }

        return sign + "0." + new string('0', -(e + 1)) + m;
    }

    // p chữ số có nghĩa và số mũ e sao cho n × 10^(e − p + 1) gần x nhất (cách đều thì lấy n lớn hơn); x > 0.
    // Số mũ phải lấy từ giá trị chính xác của x: Math.Log10(9.99…95e-7) làm tròn thành −6, còn đúng là −7.
    private static (string Digits, int E) SignificantDigits(double x, int p)
    {
        var exact = Exact.Of(x);
        var e = (int)Math.Floor(Math.Log10(x));
        while (exact.CompareToPow10(e) < 0)
        {
            e--;
        }

        while (exact.CompareToPow10(e + 1) >= 0)
        {
            e++;
        }

        var n = RoundHalfUp(exact.TimesPow10(p - 1 - e));
        if (n >= BigInteger.Pow(10, p))
        {
            n /= 10;
            e++;
        }

        return (n.ToString(CultureInfo.InvariantCulture), e);
    }

    private static BigInteger RoundHalfUp(Exact v)
    {
        // floor(num / den + 1/2) = floor((2·num + den) / (2·den)), num ≥ 0.
        return BigInteger.Divide((2 * v.Numerator) + v.Denominator, 2 * v.Denominator);
    }

    /// <summary><c>Math.round(x)</c>: làm tròn về số nguyên gần nhất, cách đều thì về phía +∞.</summary>
    public static double Round(double x)
    {
        if (!double.IsFinite(x) || x == Math.Floor(x))
        {
            return x;
        }

        var f = Math.Floor(x);
        var r = x - f >= 0.5 ? f + 1 : f;
        return r == 0 && x < 0 ? -0.0 : r;
    }

    /// <summary><c>x | 0</c> (ToInt32).</summary>
    public static int ToInt32(double x)
    {
        if (!double.IsFinite(x) || x == 0)
        {
            return 0;
        }

        var t = Math.Truncate(x);
        var m = t % 4294967296.0;
        if (m < 0)
        {
            m += 4294967296.0;
        }

        return unchecked((int)(uint)m);
    }

    /// <summary><c>(x | 0) === x</c>: x là số nguyên trong miền int32.</summary>
    public static bool IsInt32(double x) => ToInt32(x) == x;

    /// <summary><c>parseInt(s, radix)</c> với radix 10 hoặc 16 (16 chấp nhận tiền tố 0x). null là undefined.</summary>
    public static double ParseInt(string? s, int radix = 10)
    {
        s ??= "undefined";
        var i = 0;
        while (i < s.Length && JsString.IsWhitespace(s[i]))
        {
            i++;
        }

        var negative = false;
        if (i < s.Length && (s[i] == '+' || s[i] == '-'))
        {
            negative = s[i] == '-';
            i++;
        }

        if (radix == 16 && i + 1 < s.Length && s[i] == '0' && (s[i + 1] == 'x' || s[i + 1] == 'X'))
        {
            i += 2;
        }

        // Giá trị còn dưới 2^53 thì cộng dồn bằng long (đúng tuyệt đối, đổi sang double không làm tròn); lớn hơn mới
        // chuyển sang BigInteger như trước.
        const long Exact = 1L << 53;
        long small = 0;
        BigInteger? value = null;
        var start = i;
        for (; i < s.Length; i++)
        {
            var c = s[i];
            var d = c is >= '0' and <= '9' ? c - '0' : c is >= 'a' and <= 'z' ? c - 'a' + 10 : c is >= 'A' and <= 'Z' ? c - 'A' + 10 : 99;
            if (d >= radix)
            {
                break;
            }

            if (value is { } big)
            {
                value = (big * radix) + d;
            }
            else if (small <= (Exact - d) / radix)
            {
                small = (small * radix) + d;
            }
            else
            {
                value = (new BigInteger(small) * radix) + d;
            }
        }

        if (i == start)
        {
            return double.NaN;
        }

        var result = value is { } large ? (double)large : small;
        return negative ? -result : result;
    }

    /// <summary><c>String.fromCharCode(n)</c> với một đối số: ToUint16.</summary>
    public static char FromCharCode(double n)
    {
        if (!double.IsFinite(n))
        {
            return '\0';
        }

        var m = Math.Truncate(n) % 65536;
        if (m < 0)
        {
            m += 65536;
        }

        return (char)(int)m;
    }

    /// <summary><c>parseFloat(s)</c>.</summary>
    public static double ParseFloat(string s)
    {
        var i = 0;
        while (i < s.Length && JsString.IsWhitespace(s[i]))
        {
            i++;
        }

        var start = i;
        if (i < s.Length && (s[i] == '+' || s[i] == '-'))
        {
            i++;
        }

        if (string.CompareOrdinal(s, i, "Infinity", 0, 8) == 0)
        {
            return s[start] == '-' ? double.NegativeInfinity : double.PositiveInfinity;
        }

        var digitsStart = i;
        while (i < s.Length && s[i] is >= '0' and <= '9')
        {
            i++;
        }

        var intDigits = i - digitsStart;
        var fracDigits = 0;
        if (i < s.Length && s[i] == '.')
        {
            var j = i + 1;
            while (j < s.Length && s[j] is >= '0' and <= '9')
            {
                j++;
            }

            fracDigits = j - i - 1;
            if (intDigits > 0 || fracDigits > 0)
            {
                i = j;
            }
        }

        if (intDigits == 0 && fracDigits == 0)
        {
            return double.NaN;
        }

        if (i < s.Length && (s[i] == 'e' || s[i] == 'E'))
        {
            var j = i + 1;
            if (j < s.Length && (s[j] == '+' || s[j] == '-'))
            {
                j++;
            }

            var expStart = j;
            while (j < s.Length && s[j] is >= '0' and <= '9')
            {
                j++;
            }

            if (j > expStart)
            {
                i = j;
            }
        }

        return double.Parse(s.AsSpan(start, i - start), NumberStyles.Float, CultureInfo.InvariantCulture);
    }

    /// <summary>Giá trị đúng của một số thực hữu hạn không âm dưới dạng phân số num/den.</summary>
    private readonly record struct Exact(BigInteger Numerator, BigInteger Denominator)
    {
        public static Exact Of(double x)
        {
            var bits = BitConverter.DoubleToInt64Bits(x);
            var exponent = (int)((bits >> 52) & 0x7FF);
            var mantissa = bits & 0xFFFFFFFFFFFFFL;
            if (exponent == 0)
            {
                exponent = 1;
            }
            else
            {
                mantissa |= 1L << 52;
            }

            exponent -= 1075;
            return exponent >= 0
                ? new Exact(new BigInteger(mantissa) << exponent, BigInteger.One)
                : new Exact(new BigInteger(mantissa), BigInteger.One << -exponent);
        }

        public Exact Times(BigInteger k) => new(Numerator * k, Denominator);

        /// <summary>So sánh giá trị với 10^k.</summary>
        public int CompareToPow10(int k) =>
            k >= 0 ? Numerator.CompareTo(Denominator * BigInteger.Pow(10, k)) : (Numerator * BigInteger.Pow(10, -k)).CompareTo(Denominator);

        public Exact TimesPow10(int k) =>
            k >= 0 ? new Exact(Numerator * BigInteger.Pow(10, k), Denominator) : new Exact(Numerator, Denominator * BigInteger.Pow(10, -k));
    }

    /// <summary>Viết số nguyên dương nhỏ theo kiểu JS (dùng cho đệm chuỗi).</summary>
    public static string Int(long v) => v.ToString(CultureInfo.InvariantCulture);
}
