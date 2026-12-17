using System.Text.Json;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Import;
using Head.Import.Csv;
using Head.Import.Ssf;
using Head.Import.Xlsx;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp lớp đọc tệp với SheetJS 0.18.5 của HEAD 1.0 (oracle/import-probes.cjs → import.oracle.json): định dạng số
/// kiểu JS, bộ định dạng SSF, đọc tệp xlsx thành dòng như sheet_to_json.
/// </summary>
public sealed class ImportParityTests
{
    private static JsonElement Root => Oracle.Load("import.oracle.json");

    private static bool IsError(JsonElement e) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty("$error", out _);

    private static string Expect(JsonElement e) => IsError(e) ? "<lỗi " + e.GetProperty("$error").GetString() + ">" : e.GetString()!;

    private static string Run(Func<string> f)
    {
        try
        {
            return f();
        }
        catch (Exception ex)
        {
            return "<lỗi " + ex.GetType().Name + ">";
        }
    }

    private static bool Same(string got, JsonElement want) =>
        IsError(want) ? got.StartsWith("<lỗi ", StringComparison.Ordinal) : got == want.GetString();

    /// <summary>Giá trị ô theo quy ước oracle: số, chuỗi, boolean.</summary>
    internal static object? Value(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.String => e.GetString(),
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        JsonValueKind.Null => null,
        _ => Oracle.Number(e),
    };

    [Fact]
    public void NumberToString()
    {
        var miss = new Mismatches("jsNumber.toString");
        foreach (var (input, expected) in Oracle.Pairs(Root.GetProperty("jsNumber"), "toString"))
        {
            var v = Oracle.Number(input);
            var got = Run(() => JsNumber.ToString(v));
            miss.Check(Same(got, expected), () => $"  {v:R} → C# {got}, JS {Expect(expected)}");
        }

        miss.AssertNone();
    }

    private static void Digits(string name, Func<double, int, string> port)
    {
        var miss = new Mismatches("jsNumber." + name);
        foreach (var (input, expected) in Oracle.Pairs(Root.GetProperty("jsNumber"), name))
        {
            var v = Oracle.Number(input[0]);
            var d = input[1].GetInt32();
            var got = Run(() => port(v, d));
            miss.Check(Same(got, expected), () => $"  ({v:R}).{name}({d}) → C# {got}, JS {Expect(expected)}");
        }

        miss.AssertNone();
    }

    [Fact] public void NumberToFixed() => Digits("toFixed", JsNumber.ToFixed);

    [Fact] public void NumberToPrecision() => Digits("toPrecision", JsNumber.ToPrecision);

    [Fact] public void NumberToExponential() => Digits("toExponential", JsNumber.ToExponential);

    [Fact]
    public void SsfFormat()
    {
        var miss = new Mismatches("ssf");
        foreach (var (input, expected) in Oracle.Pairs(Root, "ssf"))
        {
            var fmt = input[0];
            var v = Value(input[1]);
            var date1904 = input[2].GetBoolean();
            var got = Run(() => fmt.ValueKind == JsonValueKind.Number
                ? Ssf.Format(fmt.GetInt32(), v, date1904, Ssf.BuiltIn)
                : Ssf.Format(fmt.GetString()!, v, date1904));
            miss.Check(Same(got, expected), () =>
                $"  [{fmt.GetRawText()}] {input[1].GetRawText()}{(date1904 ? " (1904)" : "")} → C# {Oracle.Show(got)}, JS {Oracle.Show(Expect(expected))}");
        }

        miss.AssertNone();
    }

    /// <summary>Dòng theo dạng oracle: [[khóa, giá trị]...] theo thứ tự Object.keys, chỉ các khóa có mặt.</summary>
    private static string Show(ImportedTable t)
    {
        var rows = t.Rows.Select(r => t.Columns
            .Select((k, i) => (k, i))
            .Where(x => r.Missing is null || !r.Missing[x.i])
            .Select(x => new object?[] { x.k, r.Values[x.i] })
            .ToArray());
        return JsonSerializer.Serialize(new { sheet = t.SheetName, rows });
    }

    private static string Show(JsonElement expected) => JsonSerializer.Serialize(new
    {
        sheet = expected.TryGetProperty("sheet", out var s) ? s.GetString() : null,
        rows = expected.GetProperty("rows"),
    });

    // LECH-21: 8 ca probe SheetJS cấp thấp trong import.oracle.json cố ý kiểm chữ m/d/yy (mã 14, 22, 27..78, 173).
    // Mọi tệp khác (46/54, gồm hivinfo-synth-600-7.xlsx) khớp 100% với SpreadsheetImport.Read mặc định.
    private static readonly HashSet<string> MonthFirstProbeFiles = new(StringComparer.Ordinal)
    {
        "numfmt-builtin",
        "numfmt-custom",
        "date1904",
        "styles-s-odd",
        "dates-d-type",
        "dates-numeric",
        "header-special-cells",
        "header-numbers",
    };

    private static void Files(string section, string extension, int minimum, Func<byte[], string, ImportedTable>? reader = null)
    {
        var dir = Path.Combine(Oracle.OutDirectory(), "import");
        var miss = new Mismatches(section);
        var count = 0;
        var read = reader ?? SpreadsheetImport.Read;
        foreach (var file in Root.GetProperty(section).EnumerateArray())
        {
            var name = file[0].GetString()!;
            var expected = file[1];
            count++;
            var data = File.ReadAllBytes(Path.Combine(dir, name + extension));
            string got;
            try
            {
                got = Show(read(data, name + extension));
            }
            catch (SpreadsheetReadException ex)
            {
                got = "<lỗi " + ex.Message + ">";
            }

            if (expected.TryGetProperty("lech", out var lech))
            {
                // Điểm lệch đã ghi nhận: C# báo lỗi rõ thay vì đọc như HEAD 1.0.
                miss.Check(got.StartsWith("<lỗi ", StringComparison.Ordinal), () => $"  {name} ({lech.GetString()}): C# {got}");
            }
            else if (expected.TryGetProperty("error", out var error))
            {
                miss.Check(got.StartsWith("<lỗi ", StringComparison.Ordinal), () => $"  {name}: C# {got}, JS lỗi {error.GetString()}");
            }
            else
            {
                var want = Show(expected);
                miss.Check(got == want, () => $"  {name}:\n    C#  {got}\n    JS  {want}");
            }
        }

        miss.AssertNone();
        Assert.True(count >= minimum, $"Chỉ có {count} tệp {extension} trong oracle");
    }

    [Fact]
    public void XlsxFiles()
    {
        // LECH-21: giữ kiểm khớp 100% cả 54/54 tệp với import.oracle.json ở chế độ SheetJS nền (normalizeMonthFirstDates: false).
        Files("files", ".xlsx", 50, (data, _) => SheetJson.Read(data, normalizeMonthFirstDates: false));

        // Đồng thời kiểm đường mặc định SpreadsheetImport.Read (LECH-21 bật): khớp 100% trên 46 tệp không chứa MDY
        // (gồm hivinfo-synth-600-7.xlsx) và đổi đúng sang dd/mm/yyyy trên 8 ca probe MDY của SheetJS.
        var dir = Path.Combine(Oracle.OutDirectory(), "import");
        var miss = new Mismatches("files.lech21");
        var mdyChecked = 0;
        foreach (var file in Root.GetProperty("files").EnumerateArray())
        {
            var name = file[0].GetString()!;
            var expected = file[1];
            var data = File.ReadAllBytes(Path.Combine(dir, name + ".xlsx"));
            if (!MonthFirstProbeFiles.Contains(name))
            {
                string got;
                try
                {
                    got = Show(SpreadsheetImport.Read(data, name + ".xlsx"));
                }
                catch (SpreadsheetReadException ex)
                {
                    got = "<lỗi " + ex.Message + ">";
                }

                if (expected.TryGetProperty("lech", out var lech))
                {
                    miss.Check(got.StartsWith("<lỗi ", StringComparison.Ordinal), () => $"  {name} ({lech.GetString()}): C# {got}");
                }
                else if (expected.TryGetProperty("error", out var error))
                {
                    miss.Check(got.StartsWith("<lỗi ", StringComparison.Ordinal), () => $"  {name}: C# {got}, JS lỗi {error.GetString()}");
                }
                else
                {
                    var want = Show(expected);
                    miss.Check(got == want, () => $"  {name}:\n    C#  {got}\n    JS  {want}");
                }

                continue;
            }

            mdyChecked++;
            var table = SpreadsheetImport.Read(data, name + ".xlsx");
            AssertMonthFirstProbe(name, table);
        }

        miss.AssertNone();
        Assert.Equal(MonthFirstProbeFiles.Count, mdyChecked);
    }

    // LECH-21: kiểm cụ thể kết quả dd/mm/yyyy trên 8 ca probe SheetJS chứa định dạng tháng-trước-ngày.
    private static void AssertMonthFirstProbe(string name, ImportedTable table)
    {
        string? Cell(int rowIndex, string column)
        {
            var colIndex = table.Columns.ToList().IndexOf(column);
            Assert.True(colIndex >= 0, $"{name}: thiếu cột {column}");
            return table.Rows[rowIndex].Values[colIndex];
        }

        switch (name)
        {
            case "numfmt-builtin":
                // Mã 14 (dòng 10) và 22 (dòng 18): đổi sang dd/mm/yyyy; mã 15/17/20 giữ nguyên; ô serial=0 giữ 1/0/00.
                Assert.Equal("14", Cell(10, "Mã"));
                Assert.Equal("01/01/2024", Cell(10, "Giá trị 1"));
                Assert.Equal("18/05/1903", Cell(10, "Giá trị 2"));
                Assert.Equal("1/0/00", Cell(10, "Giá trị 5"));
                Assert.Equal("29/02/1900", Cell(10, "Giá trị 8"));
                Assert.Equal("01/01/1900", Cell(10, "Giá trị 9"));
                Assert.Equal("1-Jan-24", Cell(11, "Giá trị 1"));
                Assert.Equal("Jan-24", Cell(13, "Giá trị 1"));
                Assert.Equal("14:30", Cell(16, "Giá trị 1"));
                Assert.Equal("01/01/2024", Cell(18, "Giá trị 1"));
                break;
            case "numfmt-custom":
                // xf11 (mã 173 mm/dd/yyyy "x") đổi các giá trị ngày hợp lệ sang dd/mm/yyyy; xf5 (yyyy-mm-dd) giữ nguyên.
                Assert.Equal("2024-01-01", Cell(5, "V1"));
                Assert.Equal("01/01/2024", Cell(11, "V1"));
                Assert.Equal("15/02/5280", Cell(11, "V4"));
                Assert.Equal("1087008:00", Cell(12, "V1"));
                break;
            case "date1904":
                Assert.Equal("01/01/2024", Cell(0, "Ngày"));
                Assert.Equal("01/01/2024", Cell(0, "Ngày giờ"));
                Assert.Equal("01/01/1904", Cell(1, "Ngày"));
                Assert.Equal("01/01/1908", Cell(1, "Ngày giờ"));
                Assert.Equal("1/1/00 0:00", Cell(2, "Ngày giờ")); // năm 10000 giữ nguyên
                break;
            case "styles-s-odd":
                Assert.Equal("01/01/2024", Cell(0, "s1"));
                Assert.Equal("45292", Cell(0, "s01"));
                break;
            case "dates-d-type":
                Assert.Equal("14/03/1945", Cell(1, "d0"));
                Assert.Equal("13/06/1975", Cell(1, "d1"));
                Assert.Equal("1/0/00", Cell(1, "d8")); // NaN từ 2026-13-01 không biến thành 00/01/1900
                Assert.Equal("03/04/2026", Cell(1, "d10"));
                Assert.Equal("03/04/2026", Cell(3, "d10"));
                Assert.Equal("14/03/1945 14:00:30", Cell(2, "d0")); // dd/mm/yyyy hh:mm:ss giữ nguyên
                break;
            case "dates-numeric":
                Assert.Equal("01/01/1900", Cell(0, "n0"));
                Assert.Equal("1/0/00", Cell(0, "n1"));
                Assert.Equal("15/03/1945", Cell(0, "n4"));
                Assert.Equal("29/02/1900", Cell(0, "n10"));
                Assert.Equal("31/12/9999", Cell(0, "n12"));
                Assert.Equal("01/01/2024", Cell(2, "n16"));
                break;
            case "header-special-cells":
                Assert.Contains("03/01/1900", table.Columns);
                Assert.Equal("4", Cell(0, "03/01/1900"));
                break;
            case "header-numbers":
                Assert.Contains("01/01/2024", table.Columns);
                Assert.Equal("3", Cell(0, "01/01/2024"));
                break;
            default:
                Assert.Fail($"Ca probe MDY chưa khai báo: {name}");
                break;
        }
    }

    [Fact] public void CsvFiles() => Files("csv", ".csv", 30);

    private static void Dates(string name, Func<string, double> port)
    {
        var miss = new Mismatches("dates." + name);
        foreach (var (input, expected) in Oracle.Pairs(Root.GetProperty("dates"), name))
        {
            var s = input.GetString()!;
            var want = Oracle.Number(expected);
            var got = port(s);
            miss.Check(got.Equals(want), () => $"  {Oracle.Show(s)} → C# {got:R}, JS {want:R}");
        }

        miss.AssertNone();
    }

    [Fact] public void DateParse() => Dates("parse", JsDateParser.Parse);

    [Fact] public void FuzzyDate() => Dates("fuzzyDate", CsvReader.FuzzyDate);

    [Fact] public void FuzzyNumber() => Dates("fuzzyNum", CsvReader.FuzzyNumber);

    /// <summary>QĐ-09: tệp .xls (chữ ký OLE) bị từ chối kèm hướng dẫn lưu lại dạng .xlsx.</summary>
    [Fact]
    public void XlsIsRejectedWithHint()
    {
        byte[] data = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0, 0, 0, 0];
        var ex = Assert.Throws<SpreadsheetReadException>(() => SpreadsheetImport.Read(data, "du-lieu.xls"));
        Assert.Contains(".xlsx", ex.Message, StringComparison.Ordinal);
    }
}
