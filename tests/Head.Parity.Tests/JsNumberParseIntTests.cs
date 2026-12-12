using System.Numerics;
using System.Text;
using Head.Domain.Js;

namespace Head.Parity.Tests;

/// <summary>
/// Đường nhanh bằng long của <see cref="JsNumber.ParseInt"/> phải cho đúng kết quả của cách cộng dồn bằng BigInteger
/// trước đây, nhất là quanh 2^53, nơi long và double bắt đầu khác nhau.
/// </summary>
public sealed class JsNumberParseIntTests
{
    [Fact]
    public void LongFastPathMatchesBigIntegerParse()
    {
        var samples = new List<string>
        {
            "", " ", "-", "+", "0", "-0", "+0", "00012", "9007199254740991", "9007199254740992", "9007199254740993",
            "9007199254740994", "9007199254740995", "18014398509481985", "123456789012345678901234567890", "-9007199254740993",
            "1fffffffffffff", "20000000000001", "0x1F", "12abc", " \t42", " 7", "99999999999999999999",
        };
        var random = new Random(20261212);
        const string Alphabet = "0123456789abcdefxXzZ -+.";
        for (var i = 0; i < 50_000; i++)
        {
            var b = new StringBuilder();
            if (random.Next(4) == 0)
            {
                b.Append(random.Next(2) == 0 ? '-' : '+');
            }

            var digits = random.Next(0, 4) == 0 ? random.Next(14, 40) : random.Next(0, 18);
            for (var k = 0; k < digits; k++)
            {
                b.Append(random.Next(6) == 0 ? Alphabet[random.Next(Alphabet.Length)] : (char)('0' + random.Next(10)));
            }

            samples.Add(b.ToString());
        }

        // Số quanh 2^53 ở cả hệ 10 và 16.
        for (long d = -40; d <= 40; d++)
        {
            var n = new BigInteger(1L << 53) + d;
            samples.Add(n.ToString());
            samples.Add((n * 10).ToString());
            samples.Add(n.ToString("x").TrimStart('0'));
        }

        foreach (var s in samples)
        {
            foreach (var radix in new[] { 10, 16, 2, 36 })
            {
                var expected = Reference(s, radix);
                var actual = JsNumber.ParseInt(s, radix);
                Assert.True(BitConverter.DoubleToInt64Bits(expected) == BitConverter.DoubleToInt64Bits(actual) || (double.IsNaN(expected) && double.IsNaN(actual)),
                    $"parseInt(\"{s}\", {radix}): {expected} khác {actual}");
            }
        }
    }

    // Cách cũ: cộng dồn toàn bộ bằng BigInteger rồi đổi sang double.
    private static double Reference(string s, int radix)
    {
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

        var value = BigInteger.Zero;
        var start = i;
        for (; i < s.Length; i++)
        {
            var c = s[i];
            var d = c is >= '0' and <= '9' ? c - '0' : c is >= 'a' and <= 'z' ? c - 'a' + 10 : c is >= 'A' and <= 'Z' ? c - 'A' + 10 : 99;
            if (d >= radix)
            {
                break;
            }

            value = (value * radix) + d;
        }

        if (i == start)
        {
            return double.NaN;
        }

        var result = (double)value;
        return negative ? -result : result;
    }
}
