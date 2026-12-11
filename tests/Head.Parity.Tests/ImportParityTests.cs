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

    private static void Files(string section, string extension, int minimum)
    {
        var dir = Path.Combine(Oracle.OutDirectory(), "import");
        var miss = new Mismatches(section);
        var count = 0;
        foreach (var file in Root.GetProperty(section).EnumerateArray())
        {
            var name = file[0].GetString()!;
            var expected = file[1];
            count++;
            var data = File.ReadAllBytes(Path.Combine(dir, name + extension));
            string got;
            try
            {
                got = Show(SpreadsheetImport.Read(data, name + extension));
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

    [Fact] public void XlsxFiles() => Files("files", ".xlsx", 50);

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
