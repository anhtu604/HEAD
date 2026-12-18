using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Import.Xlsx;

namespace Head.Import.Csv;

/// <summary>
/// Đọc tệp CSV như HEAD 1.0: nhận BOM (UTF-16LE, UTF-16BE, UTF-8) rồi giải mã như TextDecoder, bỏ BOM đầu chuỗi, rồi
/// <c>XLSX.read(text, {type: "string", cellDates: true})</c> của SheetJS 0.18.5 (bộ đọc DSV: tự đoán dấu phân cách, ô số
/// giữ chữ gốc, ô ngày viết lại theo m/d/yy) và <c>sheet_to_json</c> như tệp xlsx. Mặc định bật LECH-38 chuẩn hóa ô
/// ngày sang dd/mm/yyyy theo thứ tự ngày/tháng/năm kiểu Việt Nam.
/// </summary>
internal static class CsvReader
{
    public static ImportedTable Read(byte[] data, bool normalizeDates = true)
    {
        var text = Decode(data);
        CheckDispatch(text);
        return SheetJson.Convert(ParseDsv(text, normalizeDates), "Sheet1");
    }

    /// <summary>Giải mã như ki() của HEAD 1.0: TextDecoder bỏ thêm một BOM cùng bảng mã, rồi bỏ một U+FEFF ở đầu.</summary>
    internal static string Decode(byte[] a)
    {
        Encoding encoding = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: false);
        var o = 0;
        if (a.Length >= 2 && a[0] == 255 && a[1] == 254)
        {
            encoding = new UnicodeEncoding(bigEndian: false, byteOrderMark: false, throwOnInvalidBytes: false);
            o = 2;
        }
        else if (a.Length >= 2 && a[0] == 254 && a[1] == 255)
        {
            encoding = new UnicodeEncoding(bigEndian: true, byteOrderMark: false, throwOnInvalidBytes: false);
            o = 2;
        }
        else if (a.Length >= 3 && a[0] == 239 && a[1] == 187 && a[2] == 191)
        {
            o = 3;
        }

        var text = encoding.GetString(a, o, a.Length - o);
        for (var i = 0; i < 2 && text.Length > 0 && text[0] == (char)0xFEFF; i++)
        {
            text = text[1..];
        }

        return text;
    }

    // iw (XLSX.read) nhận dạng nội dung theo 8 byte UTF-8 đầu. Các dạng ngoài DSV (HTML, DIF, dBASE, BIFF, RTF,
    // Lotus, SocialCalc) không được chép: báo lỗi rõ thay vì đọc như HEAD 1.0 (thường ra bảng rỗng hoặc lỗi).
    private static readonly int[] DbaseVersions = [2, 3, 48, 49, 131, 139, 140, 245];

    private static void CheckDispatch(string text)
    {
        var bytes = Encoding.UTF8.GetBytes(text.Length > 8 ? text[..8] : text);
        int N(int i) => i < bytes.Length ? bytes[i] : -1;
        var unsupported = false;
        switch (N(0))
        {
            case 9:
                unsupported = N(1) is >= 0 and <= 8;
                break;
            case 60:
                unsupported = true;
                break;
            case 73:
                if (N(1) == 73 && N(2) == 42 && N(3) == 0)
                {
                    throw new SpreadsheetReadException("TIFF Image File is not a spreadsheet");
                }

                // N(1) == 68 ("ID"): SheetJS thử SYLK, lỗi thì quay về DSV; tệp CSV thật luôn rơi vào DSV.
                break;
            case 84:
                unsupported = N(1) == 65 && N(2) == 66 && N(3) == 76;
                break;
            case 80:
                unsupported = N(1) == 75 && N(2) is >= 0 and < 9 && N(3) is >= 0 and < 9;
                break;
            case 239:
                unsupported = N(3) == 60;
                break;
            case 0:
                unsupported = N(1) == 0 && ((N(2) >= 2 && N(3) == 0) || (N(2) == 0 && N(3) is 8 or 9));
                break;
            case 3:
                unsupported = true;
                break;
            case 123:
                unsupported = N(1) == 92 && N(2) == 114 && N(3) == 116;
                break;
            case 10:
            case 13:
            case 32:
                var t = 0;
                while (t < text.Length && text[t] is '\n' or '\r' or ' ')
                {
                    t++;
                }

                unsupported = t < text.Length && text[t] == '<';
                break;
        }

        if (!unsupported && DbaseVersions.Contains(N(0)) && N(2) is >= 0 and <= 12 && N(3) is >= 0 and <= 31)
        {
            unsupported = true;
        }

        if (unsupported || text.StartsWith("socialcalc:version:", StringComparison.Ordinal))
        {
            throw new SpreadsheetReadException("Nội dung tệp CSV không phải dạng dữ liệu phân cách (HTML, DIF, dBASE…), chưa được hỗ trợ");
        }
    }

    private static readonly int[] Separators = [9, 44, 59, 124];

    private static int Priority(int c) => c switch
    {
        44 => 3,
        9 => 2,
        59 => 1,
        _ => 0,
    };

    // guess_sep: đếm , \t ; | ngoài dấu nháy trong 1024 ký tự đầu; nhiều nhất thắng, hòa thì , > \t > ; > |.
    private static char GuessSeparator(string e)
    {
        var counts = new Dictionary<int, int>();
        var quoted = false;
        foreach (var ch in e)
        {
            if (ch == 34)
            {
                quoted = !quoted;
            }
            else if (!quoted && Separators.Contains(ch))
            {
                counts[ch] = counts.GetValueOrDefault(ch) + 1;
            }
        }

        var list = Separators.Where(counts.ContainsKey).Select(c => (Count: counts[c], Char: c)).ToList();
        if (list.Count == 0)
        {
            list = Separators.Select(c => (Count: Priority(c), Char: c)).ToList();
        }

        var best = list.OrderBy(x => x.Count).ThenBy(x => Priority(x.Char)).Last();
        return (char)best.Char;
    }

    private static readonly Regex CrLf = JsRegex.Create(@"\r\n");
    private static readonly Regex DoubleQuote = JsRegex.Create(@"""""");

    // dsv_to_sheet_str
    internal static XSheet ParseDsv(string e, bool normalizeDates = true)
    {
        var sheet = new XSheet { Formats = Ssf.Ssf.BuiltIn.ToDictionary(p => JsNumber.ToString(p.Key), p => p.Value, StringComparer.Ordinal) };
        char sep;
        if (JsString.Slice(e, 0, 4) == "sep=")
        {
            if (JsString.CodeAt(e, 5) == 13 && JsString.CodeAt(e, 6) == 10)
            {
                sep = e[4];
                e = JsString.Slice(e, 7);
            }
            else if (JsString.CodeAt(e, 5) is 13 or 10)
            {
                sep = e[4];
                e = JsString.Slice(e, 6);
            }
            else
            {
                sep = GuessSeparator(JsString.Slice(e, 0, 1024));
            }
        }
        else
        {
            sep = GuessSeparator(JsString.Slice(e, 0, 1024));
        }

        double row = 0, col = 0, maxRow = 0, maxCol = 0;
        int c = 0, h = 0, v = 0;
        int u = sep;
        var inQuote = false;
        var p = JsString.CodeAt(e, 0);
        e = CrLf.Replace(e, "\n");

        // Kiểu và giá trị của ô chỉ phụ thuộc chuỗi của ô; các giá trị lặp lại nhiều (giới tính, tỉnh, xã, ngày) nên giữ
        // kết quả theo chuỗi trong lần đọc này. Mỗi ô vẫn có XCell riêng.
        var memo = new Dictionary<string, (string T, object? V, string? W)>(StringComparer.Ordinal);
        var columns = new List<string>();
        double textRow = -1;
        var rowText = "";

        XCell Classify(string r)
        {
            if (r.Length > 64)
            {
                return ClassifyCell(r, normalizeDates);
            }

            if (!memo.TryGetValue(r, out var known))
            {
                var made = ClassifyCell(r, normalizeDates);
                known = (made.T!, made.V, made.W);
                if (memo.Count < 200_000)
                {
                    memo[r] = known;
                }
            }

            return new XCell { T = known.T, V = known.V, W = known.W };
        }

        void Field()
        {
            var r = e[c..h];
            if (r.Length > 0 && r[0] == '"' && r[^1] == '"')
            {
                r = DoubleQuote.Replace(JsString.Slice(r, 1, r.Length - 1), "\"");
            }

            // Ô rỗng: không lưu, nhưng vẫn tính vào vùng !ref.
            var cell = r.Length == 0 ? null : Classify(r);

            if (cell is not null)
            {
                // EncodeCell(row, col), với chữ cột và số dòng tính một lần.
                if (row != textRow)
                {
                    textRow = row;
                    rowText = JsNumber.ToString(row + 1);
                }

                while (columns.Count <= col)
                {
                    columns.Add(Address.CellColumn(columns.Count));
                }

                sheet.Set(columns[(int)col] + rowText, cell);
            }

            c = h + 1;
            p = JsString.CodeAt(e, c);
            maxCol = Math.Max(maxCol, col);
            maxRow = Math.Max(maxRow, row);
            if (v == u)
            {
                ++col;
            }
            else
            {
                col = 0;
                ++row;
            }
        }

        for (; h < e.Length; ++h)
        {
            v = e[h];
            if (v == 34)
            {
                if (p == 34)
                {
                    inQuote = !inQuote;
                }
            }
            else if (v == u || v == 10 || v == 13)
            {
                if (!inQuote)
                {
                    Field();
                }
            }
        }

        if (h - c > 0)
        {
            Field();
        }

        sheet.Ref = Address.EncodeRange(new CellRange { SR = 0, SC = 0, ER = maxRow, EC = maxCol });
        return sheet;
    }

    private static readonly char[] DateNoiseChars = ['\ufeff', '\u200b', '\u200c', '\u200d', '\u00a0'];
    private static readonly Regex DayMonthYear = JsRegex.Create(@"^([0-9]{1,2})[/\-.]([0-9]{1,2})[/\-.]([0-9]{4}|[0-9]{2})(?:[T\s]+(.+))?$");
    private static readonly Regex TimeSuffix = JsRegex.Create(
        @"^([0-9]{1,2}):([0-9]{2})(?::([0-9]{2})(?:\.[0-9]{1,6})?)?(?:\s*(AM|PM))?(?:\s*(?:Z|[+-][0-9]{2}:?[0-9]{2}))?$",
        ignoreCase: true);

    private static string CleanDateText(string s)
    {
        if (s.IndexOfAny(DateNoiseChars) < 0)
        {
            return JsString.Trim(s);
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

    private static bool IsValidTimeSuffix(string raw)
    {
        var s = CleanDateText(raw);
        if (s.Length == 0)
        {
            return true;
        }

        var m = TimeSuffix.Match(s);
        if (!m.Success)
        {
            return false;
        }

        var hh = int.Parse(m.Groups[1].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
        var mm = int.Parse(m.Groups[2].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
        var ss = m.Groups[3].Success ? int.Parse(m.Groups[3].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture) : 0;
        if (mm > 59 || ss > 59)
        {
            return false;
        }

        return m.Groups[4].Success ? hh is >= 1 and <= 12 : hh is >= 0 and <= 23;
    }

    private static XCell? TryParseVietnameseDate(string r)
    {
        var cleaned = CleanDateText(r);
        var m = DayMonthYear.Match(cleaned);
        if (!m.Success)
        {
            return null;
        }

        var d = int.Parse(m.Groups[1].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
        var mo = int.Parse(m.Groups[2].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
        var rawYear = int.Parse(m.Groups[3].ValueSpan, NumberStyles.None, CultureInfo.InvariantCulture);
        var y = m.Groups[3].Length == 2 ? (rawYear <= 49 ? 2000 + rawYear : 1900 + rawYear) : rawYear;
        var timeOk = !m.Groups[4].Success || IsValidTimeSuffix(m.Groups[4].Value);
        if (timeOk && y is >= 1900 and <= 9999 && mo is >= 1 and <= 12 && d >= 1 && d <= DateTime.DaysInMonth(y, mo))
        {
            // LECH-38: giữ thứ tự ngày/tháng/năm kiểu Việt Nam và định dạng dd/mm/yyyy thay vì để V8 xoay sang m/d/yy.
            return new XCell
            {
                T = "d",
                V = new JsDate(JsLocalTime.FromLocal(y, mo - 1, d)),
                W = string.Create(CultureInfo.InvariantCulture, $"{d:00}/{mo:00}/{y:0000}"),
            };
        }

        // Chuỗi có dạng d/m/y nhưng sai lịch Việt Nam (ví dụ 01/15/2013 hoặc 31/02/2024): giữ nguyên chuỗi để DateColumnCheck báo cảnh báo.
        return new XCell { T = "s", V = r };
    }

    // Kiểu, giá trị và chữ hiển thị của một ô khác rỗng (phần giữa của Field trong dsv_to_sheet_str của SheetJS).
    private static XCell ClassifyCell(string r, bool normalizeDates)
    {
        if (JsString.Trim(r).Length == 0)
        {
            return new XCell { T = "s", V = r };
        }
        else if (r[0] == '=')
        {
            if (JsString.CodeAt(r, 1) == 34 && r[^1] == '"')
            {
                return new XCell { T = "s", V = DoubleQuote.Replace(JsString.Slice(r, 2, r.Length - 1), "\"") };
            }
            else if (r.Length != 1)
            {
                return new XCell { T = "n" }; // công thức: không có giá trị
            }
            else
            {
                return new XCell { T = "s", V = r };
            }
        }
        else if (r == "TRUE")
        {
            return new XCell { T = "b", V = true };
        }
        else if (r == "FALSE")
        {
            return new XCell { T = "b", V = false };
        }
        else if (FuzzyNumber(r) is var number && !double.IsNaN(number))
        {
            return new XCell { T = "n", V = number, W = r };
        }
        else if (normalizeDates && TryParseVietnameseDate(r) is { } viCell)
        {
            return viCell;
        }
        else if (FuzzyDate(r) is var ms && !double.IsNaN(ms))
        {
            // FuzzyDate trả đúng JsDateParser.Parse(r) khi không phải NaN.
            var cell = new XCell { T = "d", V = new JsDate(ms) };
            try
            {
                var serial = XlsxReader.DateToNumber(ms);
                cell.W = normalizeDates
                    // LECH-38: các dạng ngày còn lại (ISO yyyy-mm-dd, tên tháng tiếng Anh…) chuẩn hóa sang dd/mm/yyyy.
                    ? Ssf.Ssf.FormatDdMmYyyy(serial, date1904: false) ?? Ssf.Ssf.Format("m/d/yy", serial, date1904: false)
                    : Ssf.Ssf.Format("m/d/yy", serial, date1904: false);
            }
            catch (Exception ex) when (ex is not SpreadsheetReadException)
            {
                throw new SpreadsheetReadException(ex.Message);
            }

            return cell;
        }
        else
        {
            return new XCell { T = "s", V = r };
        }
    }

    private static readonly Regex HasDigit = JsRegex.Create(@"\d");
    private static readonly Regex DigitComma = JsRegex.Create(@"([\d]),([\d])");
    private static readonly Regex Dollar = JsRegex.Create(@"[$]");
    private static readonly Regex Percent = JsRegex.Create(@"[%]");
    private static readonly Regex Parens = JsRegex.Create(@"[(](.*)[)]");

    /// <summary>fuzzynum (kr) của SheetJS: số có dấu phẩy nghìn, $, %, (âm); NaN nếu không phải số.</summary>
    internal static double FuzzyNumber(string e)
    {
        var r = JsString.ToNumber(e);
        if (!double.IsNaN(r))
        {
            return double.IsFinite(r) ? r : double.NaN;
        }

        if (!HasDigit.IsMatch(e))
        {
            return r;
        }

        double t = 1;
        var a = DigitComma.Replace(e, "$1$2");
        a = Dollar.Replace(a, "");
        a = Percent.Replace(a, _ =>
        {
            t *= 100;
            return "";
        });
        if (!double.IsNaN(r = JsString.ToNumber(a)))
        {
            return r / t;
        }

        a = Parens.Replace(a, m =>
        {
            t = -t;
            return m.Groups[1].Value;
        }, 1);
        if (!double.IsNaN(r = JsString.ToNumber(a)))
        {
            return r / t;
        }

        return r;
    }

    private static readonly Regex MonthAbbrev = JsRegex.Create("jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec");
    private static readonly Regex NonLetter = JsRegex.Create("[^a-z]");
    private static readonly Regex AmPm = JsRegex.Create("([^a-z]|^)[ap]m?([^a-z]|$)");
    private static readonly Regex AnyLetter = JsRegex.Create("[a-z]");
    private static readonly Regex NotDateChar = JsRegex.Create(@"[^-0-9:,\/\\]");

    private static readonly string[] MonthNames =
        ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

    /// <summary>fuzzydate (Ar) của SheetJS: mili giây UTC của <c>new Date(e)</c> nếu được coi là ngày, không thì NaN.</summary>
    internal static double FuzzyDate(string e)
    {
        var r = JsDateParser.Parse(e);
        if (double.IsNaN(r))
        {
            return double.NaN;
        }

        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(r));
        var a = f.Year - 1900;
        var n = f.Month;
        var i = f.Day;
        var s = JsString.ToLower(e);
        if (MonthAbbrev.IsMatch(s))
        {
            s = NonLetter.Replace(s, "");
            s = AmPm.Replace(s, "", 1);
            if (s.Length > 3 && !MonthNames.Contains(s))
            {
                return double.NaN;
            }
        }
        else if (AnyLetter.IsMatch(s))
        {
            return double.NaN;
        }

        if (a < 0 || a > 8099)
        {
            return double.NaN;
        }

        if ((n > 0 || i > 1) && a != 101)
        {
            return r;
        }

        return NotDateChar.IsMatch(e) ? double.NaN : r;
    }
}
