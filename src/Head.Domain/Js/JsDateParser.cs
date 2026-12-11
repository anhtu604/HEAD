namespace Head.Domain.Js;

/// <summary>
/// <c>Date.parse(s)</c> / <c>new Date(s)</c> của V8 (src/date/dateparser-inl.h): thử dạng ISO của ES5 trước, phần còn
/// lại đọc bằng bộ đọc kiểu cũ (tháng/ngày/năm, tên tháng tiếng Anh, giờ có AM/PM, múi giờ GMT±hhmm…). Giờ không có múi
/// được hiểu theo giờ địa phương <see cref="JsLocalTime"/>.
/// </summary>
public static class JsDateParser
{
    private const int None = int.MaxValue;
    private const int MaxSignificantDigits = 9;

    /// <summary>Số mili giây UTC, NaN nếu V8 không đọc được.</summary>
    public static double Parse(string s)
    {
        var o = new double[8];
        if (!TryParse(s, o))
        {
            return double.NaN;
        }

        var day = JsLocalTime.MakeDay(o[0], o[1], o[2]);
        var time = JsLocalTime.MakeTime(o[3], o[4], o[5], o[6]);
        var date = (day * JsLocalTime.MsPerDay) + time;
        if (double.IsNaN(o[7]))
        {
            // DateCache::kMaxTimeBeforeUTCInMs = kMaxTimeInMs + 10 ngày.
            if (!(date >= -8.64e15 - 864e6 && date <= 8.64e15 + 864e6))
            {
                return double.NaN;
            }

            date = JsLocalTime.LocalToUtc(date);
        }
        else
        {
            date -= o[7] * 1000.0;
            if (!(date >= -8.64e15 && date <= 8.64e15))
            {
                return double.NaN;
            }
        }

        return JsLocalTime.TimeClip(date);
    }

    // ------------------------------------------------------------------ đọc ký tự

    private sealed class Reader(string s)
    {
        private int index;
        public int Ch;
        public int Position => index;

        public void Next()
        {
            Ch = index < s.Length ? s[index] : 0;
            index++;
        }

        public bool IsEnd => Ch == 0;
        public bool IsDigit => Ch is >= '0' and <= '9';

        public int ReadUnsignedNumeral()
        {
            var n = 0;
            var i = 0;
            while (Ch == '0')
            {
                Next();
            }

            while (IsDigit)
            {
                if (i < MaxSignificantDigits)
                {
                    n = (n * 10) + Ch - '0';
                }

                i++;
                Next();
            }

            return n;
        }

        public int ReadWord(int[] prefix)
        {
            int len;
            for (len = 0; Ch >= 'A' && !IsWhiteSpace(Ch); Next(), len++)
            {
                if (len < prefix.Length)
                {
                    prefix[len] = Ch | 0x20;
                }
            }

            for (var i = len; i < prefix.Length; i++)
            {
                prefix[i] = 0;
            }

            return len;
        }

        public bool Skip(int c)
        {
            if (Ch == c)
            {
                Next();
                return true;
            }

            return false;
        }

        public bool SkipWhiteSpace()
        {
            if (IsWhiteSpace(Ch) || Ch is 0x0A or 0x0D or 0x2028 or 0x2029)
            {
                Next();
                return true;
            }

            return false;
        }

        public bool SkipParentheses()
        {
            if (Ch != '(')
            {
                return false;
            }

            var balance = 0;
            do
            {
                if (Ch == ')')
                {
                    --balance;
                }
                else if (Ch == '(')
                {
                    ++balance;
                }

                Next();
            }
            while (balance > 0 && Ch != 0);

            return true;
        }

        // WhiteSpace của ECMAScript (không gồm ký tự xuống dòng).
        private static bool IsWhiteSpace(int c) =>
            c is 0x09 or 0x0B or 0x0C or 0x20 or 0xA0 or 0x1680 or 0x202F or 0x205F or 0x3000 or 0xFEFF or (>= 0x2000 and <= 0x200A);
    }

    // ------------------------------------------------------------------ token

    private enum Tag
    {
        Invalid,
        Unknown,
        WhiteSpace,
        Number,
        Symbol,
        End,
        Keyword,
    }

    private enum KeywordType
    {
        None,
        MonthName,
        TimeZoneName,
        TimeSeparator,
        AmPm,
    }

    private readonly record struct Token(Tag Tag, int Value, int Length, KeywordType Keyword = KeywordType.None)
    {
        public bool IsNumber => Tag == Tag.Number;
        public bool IsEnd => Tag == Tag.End;
        public bool IsSymbol(char c) => Tag == Tag.Symbol && Value == c;
        public bool IsAsciiSign => Tag == Tag.Symbol && Value is '-' or '+';
        public int AsciiSign => 44 - Value;
        public bool IsFixedLengthNumber(int length) => Tag == Tag.Number && Length == length;
        public bool IsKeywordZ => Tag == Tag.Keyword && Keyword == KeywordType.TimeZoneName && Length == 1 && Value == 0;
    }

    private static readonly (string Prefix, KeywordType Type, int Value)[] Keywords =
    [
        ("jan", KeywordType.MonthName, 1), ("feb", KeywordType.MonthName, 2), ("mar", KeywordType.MonthName, 3),
        ("apr", KeywordType.MonthName, 4), ("may", KeywordType.MonthName, 5), ("jun", KeywordType.MonthName, 6),
        ("jul", KeywordType.MonthName, 7), ("aug", KeywordType.MonthName, 8), ("sep", KeywordType.MonthName, 9),
        ("oct", KeywordType.MonthName, 10), ("nov", KeywordType.MonthName, 11), ("dec", KeywordType.MonthName, 12),
        ("am\0", KeywordType.AmPm, 0), ("pm\0", KeywordType.AmPm, 12),
        ("ut\0", KeywordType.TimeZoneName, 0), ("utc", KeywordType.TimeZoneName, 0), ("z\0\0", KeywordType.TimeZoneName, 0),
        ("gmt", KeywordType.TimeZoneName, 0), ("cdt", KeywordType.TimeZoneName, -5), ("cst", KeywordType.TimeZoneName, -6),
        ("edt", KeywordType.TimeZoneName, -4), ("est", KeywordType.TimeZoneName, -5), ("mdt", KeywordType.TimeZoneName, -6),
        ("mst", KeywordType.TimeZoneName, -7), ("pdt", KeywordType.TimeZoneName, -7), ("pst", KeywordType.TimeZoneName, -8),
        ("t\0\0", KeywordType.TimeSeparator, 0),
    ];

    private sealed class Tokenizer
    {
        private readonly Reader input;
        private Token next;

        public Tokenizer(Reader input)
        {
            this.input = input;
            next = Scan();
        }

        public Token Next()
        {
            var result = next;
            next = Scan();
            return result;
        }

        public Token Peek() => next;

        public bool SkipSymbol(char c)
        {
            if (next.IsSymbol(c))
            {
                next = Scan();
                return true;
            }

            return false;
        }

        private Token Scan()
        {
            var pre = input.Position;
            if (input.IsEnd)
            {
                return new Token(Tag.End, 0, 0);
            }

            if (input.IsDigit)
            {
                var n = input.ReadUnsignedNumeral();
                return new Token(Tag.Number, n, input.Position - pre);
            }

            foreach (var c in ":-+.)")
            {
                if (input.Skip(c))
                {
                    return new Token(Tag.Symbol, c, 1);
                }
            }

            if (input.Ch >= 'A' && !IsWhiteSpaceChar(input.Ch))
            {
                var buffer = new int[3];
                var length = input.ReadWord(buffer);
                foreach (var (prefix, type, value) in Keywords)
                {
                    if (buffer[0] == prefix[0] && buffer[1] == prefix[1] && buffer[2] == prefix[2]
                        && (length <= 3 || type == KeywordType.MonthName))
                    {
                        return new Token(Tag.Keyword, value, length, type);
                    }
                }

                return new Token(Tag.Keyword, 0, length, KeywordType.None);
            }

            if (input.SkipWhiteSpace())
            {
                return new Token(Tag.WhiteSpace, 0, input.Position - pre);
            }

            if (input.SkipParentheses())
            {
                return new Token(Tag.Unknown, -1, 0);
            }

            input.Next();
            return new Token(Tag.Unknown, -1, 0);
        }

        private static bool IsWhiteSpaceChar(int c) =>
            c is 0x09 or 0x0B or 0x0C or 0x20 or 0xA0 or 0x1680 or 0x202F or 0x205F or 0x3000 or 0xFEFF or (>= 0x2000 and <= 0x200A);
    }

    // ------------------------------------------------------------------ ghép ngày, giờ, múi

    private static bool Between(int x, int lo, int hi) => (uint)(x - lo) <= (uint)(hi - lo);

    private sealed class DayComposer
    {
        private readonly int[] comp = new int[3];
        private int index;
        private int namedMonth = None;
        private bool isIso;

        public bool IsEmpty => index == 0;

        public bool Add(int n)
        {
            if (index == 3)
            {
                return false;
            }

            comp[index++] = n;
            return true;
        }

        public void SetNamedMonth(int n) => namedMonth = n;

        public void SetIsoDate() => isIso = true;

        public static bool IsMonth(int x) => Between(x, 1, 12);

        public static bool IsDay(int x) => Between(x, 1, 31);

        public bool Write(double[] o)
        {
            if (index < 1)
            {
                return false;
            }

            while (index < 3)
            {
                comp[index++] = 1;
            }

            var year = 0;
            int month, day;
            if (namedMonth == None)
            {
                if (isIso || (index == 3 && !IsDay(comp[0])))
                {
                    year = comp[0];
                    month = comp[1];
                    day = comp[2];
                }
                else
                {
                    month = comp[0];
                    day = comp[1];
                    if (index == 3)
                    {
                        year = comp[2];
                    }
                }
            }
            else
            {
                month = namedMonth;
                if (index == 1)
                {
                    day = comp[0];
                }
                else if (!IsDay(comp[0]))
                {
                    year = comp[0];
                    day = comp[1];
                }
                else
                {
                    day = comp[0];
                    year = comp[1];
                }
            }

            if (!isIso)
            {
                if (Between(year, 0, 49))
                {
                    year += 2000;
                }
                else if (Between(year, 50, 99))
                {
                    year += 1900;
                }
            }

            // Smi::IsValid với Smi 31 bit.
            if (year < -(1 << 30) || year > (1 << 30) - 1 || !IsMonth(month) || !IsDay(day))
            {
                return false;
            }

            o[0] = year;
            o[1] = month - 1;
            o[2] = day;
            return true;
        }
    }

    private sealed class TimeComposer
    {
        private readonly int[] comp = new int[4];
        private int index;
        private int hourOffset = None;

        public bool IsEmpty => index == 0;

        public bool IsExpecting(int n) =>
            (index == 1 && IsMinute(n)) || (index == 2 && IsSecond(n)) || (index == 3 && IsMillisecond(n));

        public bool Add(int n)
        {
            if (index >= 4)
            {
                return false;
            }

            comp[index++] = n;
            return true;
        }

        public bool AddFinal(int n)
        {
            if (!Add(n))
            {
                return false;
            }

            while (index < 4)
            {
                comp[index++] = 0;
            }

            return true;
        }

        public void SetHourOffset(int n) => hourOffset = n;

        public static bool IsMinute(int x) => Between(x, 0, 59);

        public static bool IsHour(int x) => Between(x, 0, 23);

        public static bool IsSecond(int x) => Between(x, 0, 59);

        private static bool IsHour12(int x) => Between(x, 0, 12);

        private static bool IsMillisecond(int x) => Between(x, 0, 999);

        public bool Write(double[] o)
        {
            while (index < 4)
            {
                comp[index++] = 0;
            }

            int hour = comp[0], minute = comp[1], second = comp[2], ms = comp[3];
            if (hourOffset != None)
            {
                if (!IsHour12(hour))
                {
                    return false;
                }

                hour %= 12;
                hour += hourOffset;
            }

            if (!IsHour(hour) || !IsMinute(minute) || !IsSecond(second) || !IsMillisecond(ms))
            {
                if (hour != 24 || minute != 0 || second != 0 || ms != 0)
                {
                    return false;
                }
            }

            o[3] = hour;
            o[4] = minute;
            o[5] = second;
            o[6] = ms;
            return true;
        }
    }

    private sealed class TimeZoneComposer
    {
        private int sign = None;
        private int hour = None;
        private int minute = None;

        public void Set(int offsetInHours)
        {
            sign = offsetInHours < 0 ? -1 : 1;
            hour = offsetInHours * sign;
            minute = 0;
        }

        public void SetSign(int s) => sign = s < 0 ? -1 : 1;

        public void SetAbsoluteHour(int h) => hour = h;

        public void SetAbsoluteMinute(int m) => minute = m;

        public bool IsExpecting(int n) => hour != None && minute == None && TimeComposer.IsMinute(n);

        public bool IsUtc => hour == 0 && minute == 0;

        public bool IsEmpty => hour == None;

        public bool Write(double[] o)
        {
            if (sign != None)
            {
                if (hour == None)
                {
                    hour = 0;
                }

                if (minute == None)
                {
                    minute = 0;
                }

                var total = ((uint)hour * 3600U) + ((uint)minute * 60U);
                if (total > (1U << 30) - 1)
                {
                    return false;
                }

                var seconds = (int)total;
                o[7] = sign < 0 ? -seconds : seconds;
            }
            else
            {
                o[7] = double.NaN;
            }

            return true;
        }
    }

    // ------------------------------------------------------------------ đọc

    private static int ReadMilliseconds(Token token)
    {
        var number = token.Value;
        var length = token.Length;
        if (length < 3)
        {
            if (length == 1)
            {
                number *= 100;
            }
            else if (length == 2)
            {
                number *= 10;
            }
        }
        else if (length > 3)
        {
            if (length > MaxSignificantDigits)
            {
                length = MaxSignificantDigits;
            }

            var factor = 1;
            do
            {
                factor *= 10;
                length--;
            }
            while (length > 3);

            number /= factor;
        }

        return number;
    }

    private static Token ParseEs5(Tokenizer scanner, DayComposer day, TimeComposer time, TimeZoneComposer tz)
    {
        if (scanner.Peek().IsAsciiSign)
        {
            var signToken = scanner.Next();
            if (!scanner.Peek().IsFixedLengthNumber(6))
            {
                return signToken;
            }

            var sign = signToken.AsciiSign;
            var year = scanner.Next().Value;
            if (sign < 0 && year == 0)
            {
                return signToken;
            }

            day.Add(sign * year);
        }
        else if (scanner.Peek().IsFixedLengthNumber(4))
        {
            day.Add(scanner.Next().Value);
        }
        else
        {
            return scanner.Next();
        }

        if (scanner.SkipSymbol('-'))
        {
            if (!scanner.Peek().IsFixedLengthNumber(2) || !DayComposer.IsMonth(scanner.Peek().Value))
            {
                return scanner.Next();
            }

            day.Add(scanner.Next().Value);
            if (scanner.SkipSymbol('-'))
            {
                if (!scanner.Peek().IsFixedLengthNumber(2) || !DayComposer.IsDay(scanner.Peek().Value))
                {
                    return scanner.Next();
                }

                day.Add(scanner.Next().Value);
            }
        }

        var peek = scanner.Peek();
        if (!(peek.Tag == Tag.Keyword && peek.Keyword == KeywordType.TimeSeparator))
        {
            if (!scanner.Peek().IsEnd)
            {
                return scanner.Next();
            }
        }
        else
        {
            scanner.Next();
            if (!scanner.Peek().IsFixedLengthNumber(2) || !Between(scanner.Peek().Value, 0, 24))
            {
                return new Token(Tag.Invalid, 0, 0);
            }

            var hourIs24 = scanner.Peek().Value == 24;
            time.Add(scanner.Next().Value);
            if (!scanner.SkipSymbol(':'))
            {
                return new Token(Tag.Invalid, 0, 0);
            }

            if (!scanner.Peek().IsFixedLengthNumber(2) || !TimeComposer.IsMinute(scanner.Peek().Value)
                || (hourIs24 && scanner.Peek().Value > 0))
            {
                return new Token(Tag.Invalid, 0, 0);
            }

            time.Add(scanner.Next().Value);
            if (scanner.SkipSymbol(':'))
            {
                if (!scanner.Peek().IsFixedLengthNumber(2) || !TimeComposer.IsSecond(scanner.Peek().Value)
                    || (hourIs24 && scanner.Peek().Value > 0))
                {
                    return new Token(Tag.Invalid, 0, 0);
                }

                time.Add(scanner.Next().Value);
                if (scanner.SkipSymbol('.'))
                {
                    if (!scanner.Peek().IsNumber || (hourIs24 && scanner.Peek().Value > 0))
                    {
                        return new Token(Tag.Invalid, 0, 0);
                    }

                    time.Add(ReadMilliseconds(scanner.Next()));
                }
            }

            if (scanner.Peek().IsKeywordZ)
            {
                scanner.Next();
                tz.Set(0);
            }
            else if (scanner.Peek().IsSymbol('+') || scanner.Peek().IsSymbol('-'))
            {
                tz.SetSign(scanner.Next().Value == '+' ? 1 : -1);
                if (scanner.Peek().IsFixedLengthNumber(4))
                {
                    var hourmin = scanner.Next().Value;
                    var hour = hourmin / 100;
                    var min = hourmin % 100;
                    if (!TimeComposer.IsHour(hour) || !TimeComposer.IsMinute(min))
                    {
                        return new Token(Tag.Invalid, 0, 0);
                    }

                    tz.SetAbsoluteHour(hour);
                    tz.SetAbsoluteMinute(min);
                }
                else
                {
                    if (!scanner.Peek().IsFixedLengthNumber(2) || !TimeComposer.IsHour(scanner.Peek().Value))
                    {
                        return new Token(Tag.Invalid, 0, 0);
                    }

                    tz.SetAbsoluteHour(scanner.Next().Value);
                    if (!scanner.SkipSymbol(':'))
                    {
                        return new Token(Tag.Invalid, 0, 0);
                    }

                    if (!scanner.Peek().IsFixedLengthNumber(2) || !TimeComposer.IsMinute(scanner.Peek().Value))
                    {
                        return new Token(Tag.Invalid, 0, 0);
                    }

                    tz.SetAbsoluteMinute(scanner.Next().Value);
                }
            }

            if (!scanner.Peek().IsEnd)
            {
                return new Token(Tag.Invalid, 0, 0);
            }
        }

        if (tz.IsEmpty && time.IsEmpty)
        {
            tz.Set(0);
        }

        day.SetIsoDate();
        return new Token(Tag.End, 0, 0);
    }

    private static bool TryParse(string s, double[] o)
    {
        var input = new Reader(s);
        input.Next();
        var scanner = new Tokenizer(input);
        var tz = new TimeZoneComposer();
        var time = new TimeComposer();
        var day = new DayComposer();

        var token = ParseEs5(scanner, day, time, tz);
        if (token.Tag == Tag.Invalid)
        {
            return false;
        }

        var hasReadNumber = !day.IsEmpty;
        for (; !token.IsEnd; token = scanner.Next())
        {
            if (token.IsNumber)
            {
                hasReadNumber = true;
                var n = token.Value;
                if (scanner.SkipSymbol(':'))
                {
                    if (scanner.SkipSymbol(':'))
                    {
                        if (!time.IsEmpty)
                        {
                            return false;
                        }

                        time.Add(n);
                        time.Add(0);
                    }
                    else
                    {
                        if (!time.Add(n))
                        {
                            return false;
                        }

                        if (scanner.Peek().IsSymbol('.'))
                        {
                            scanner.Next();
                        }
                    }
                }
                else if (scanner.SkipSymbol('.') && time.IsExpecting(n))
                {
                    time.Add(n);
                    if (!scanner.Peek().IsNumber)
                    {
                        return false;
                    }

                    var value = ReadMilliseconds(scanner.Next());
                    if (value < 0)
                    {
                        return false;
                    }

                    time.AddFinal(value);
                }
                else if (tz.IsExpecting(n))
                {
                    tz.SetAbsoluteMinute(n);
                }
                else if (time.IsExpecting(n))
                {
                    time.AddFinal(n);
                    var peek = scanner.Peek();
                    if (!peek.IsEnd && peek.Tag != Tag.WhiteSpace && !peek.IsKeywordZ && !peek.IsAsciiSign)
                    {
                        return false;
                    }
                }
                else
                {
                    if (!day.Add(n))
                    {
                        return false;
                    }

                    scanner.SkipSymbol('-');
                }
            }
            else if (token.Tag == Tag.Keyword)
            {
                if (token.Keyword == KeywordType.AmPm && !time.IsEmpty)
                {
                    time.SetHourOffset(token.Value);
                }
                else if (token.Keyword == KeywordType.MonthName)
                {
                    day.SetNamedMonth(token.Value);
                    scanner.SkipSymbol('-');
                }
                else if (token.Keyword == KeywordType.TimeZoneName && hasReadNumber)
                {
                    tz.Set(token.Value);
                }
                else
                {
                    if (hasReadNumber)
                    {
                        return false;
                    }

                    if (scanner.Peek().IsNumber)
                    {
                        return false;
                    }
                }
            }
            else if (token.IsAsciiSign && (tz.IsUtc || !time.IsEmpty))
            {
                tz.SetSign(token.AsciiSign);
                var n = 0;
                var length = 0;
                if (scanner.Peek().IsNumber)
                {
                    var next = scanner.Next();
                    length = next.Length;
                    n = next.Value;
                }

                hasReadNumber = true;
                if (scanner.Peek().IsSymbol(':'))
                {
                    tz.SetAbsoluteHour(n);
                    tz.SetAbsoluteMinute(None);
                }
                else if (length is 1 or 2)
                {
                    tz.SetAbsoluteHour(n);
                    tz.SetAbsoluteMinute(0);
                }
                else if (length is 3 or 4)
                {
                    tz.SetAbsoluteHour(n / 100);
                    tz.SetAbsoluteMinute(n % 100);
                }
                else
                {
                    return false;
                }
            }
            else if ((token.IsAsciiSign || token.IsSymbol(')')) && hasReadNumber)
            {
                return false;
            }
        }

        return day.Write(o) && time.Write(o) && tz.Write(o);
    }
}
