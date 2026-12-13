using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Export.Nd30;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp tệp Word và Excel của báo cáo NĐ30 với HEAD 1.0 (oracle/nd30-probes.cjs → nd30.oracle.json): tên tệp, mã băm
/// của cả tệp Excel (zip không nén nên trùng từng byte), danh sách phần theo thứ tự trong zip và nội dung từng phần. Sổ Excel
/// nhúng trong tệp Word do SheetJS nén: so các phần sau khi giải nén.
/// </summary>
public sealed class Nd30RenderParityTests
{
    private static JsonElement Root => Oracle.Load("nd30.oracle.json");

    [Fact]
    public void OracleMatchesThisWriter()
    {
        Assert.Equal(1, Root.GetProperty("format").GetInt32());
        Assert.Equal("0.18.5", Root.GetProperty("xlsx").GetString());
        Assert.Equal("Asia/Ho_Chi_Minh", Root.GetProperty("timezone").GetString());
    }

    public static TheoryData<string> Cases()
    {
        var data = new TheoryData<string>();
        foreach (var c in Root.GetProperty("cases").EnumerateArray())
        {
            data.Add(c.GetProperty("name").GetString()!);
        }

        return data;
    }

    private static (byte[] Docx, byte[] Xlsx, string DocxName, string XlsxName) Render(string kind, JsonNode? payload, double exportUtcMs) =>
        kind == "xa"
            ? (Nd30Xa.Docx(payload, exportUtcMs), Nd30Xa.Xlsx(payload), Nd30Xa.FileName(exportUtcMs, "docx"), Nd30Xa.FileName(exportUtcMs, "xlsx"))
            : (Nd30Tier.Docx(payload, exportUtcMs), Nd30Tier.Xlsx(payload), Nd30Tier.FileName(payload, exportUtcMs, "docx"), Nd30Tier.FileName(payload, exportUtcMs, "xlsx"));

    [Theory]
    [MemberData(nameof(Cases))]
    public void FilesMatch(string name)
    {
        var c = Root.GetProperty("cases").EnumerateArray().First(x => x.GetProperty("name").GetString() == name);
        var payload = JsonNode.Parse(c.GetProperty("payload").GetRawText());
        var (docx, xlsx, docxName, xlsxName) = Render(c.GetProperty("kind").GetString()!, payload, c.GetProperty("exportUtcMs").GetDouble());
        var files = c.GetProperty("files");

        var expectedXlsx = files.GetProperty("xlsx");
        Assert.Equal(expectedXlsx.GetProperty("fileName").GetString(), xlsxName);
        ComparePartList($"{name}.xlsx", Unzip(xlsx), expectedXlsx.GetProperty("parts"));
        Assert.Equal(expectedXlsx.GetProperty("sha256").GetString(), Convert.ToHexStringLower(SHA256.HashData(xlsx)));

        var expectedDocx = files.GetProperty("docx");
        Assert.Equal(expectedDocx.GetProperty("fileName").GetString(), docxName);
        ComparePartList($"{name}.docx", Unzip(docx), expectedDocx.GetProperty("parts"));
    }

    private static List<(string Path, byte[] Data)> Unzip(byte[] bytes)
    {
        using var zip = new ZipArchive(new MemoryStream(bytes));
        return
        [
            .. zip.Entries.Select(e =>
            {
                using var s = e.Open();
                using var ms = new MemoryStream();
                s.CopyTo(ms);
                return (e.FullName, ms.ToArray());
            }),
        ];
    }

    private static void ComparePartList(string label, List<(string Path, byte[] Data)> mine, JsonElement expected)
    {
        var theirs = expected.EnumerateArray().ToList();
        Assert.Equal(theirs.Select(p => p.GetProperty("path").GetString()), mine.Select(p => p.Path));
        foreach (var ((path, data), e) in mine.Zip(theirs))
        {
            if (e.TryGetProperty("parts", out var nested))
            {
                ComparePartList($"{label} · {path}", Unzip(data), nested);
            }
            else if (e.TryGetProperty("content", out var content))
            {
                CompareText($"{label} · {path}", Encoding.UTF8.GetString(data), content.GetString()!);
            }
            else
            {
                Assert.True(
                    e.GetProperty("sha256").GetString() == Convert.ToHexStringLower(SHA256.HashData(data)),
                    $"{label} · {path}: khác mã băm ({data.Length} byte, HEAD 1.0 {e.GetProperty("length").GetInt32()} byte)");
            }
        }
    }

    private static void CompareText(string label, string mine, string expected)
    {
        if (mine == expected)
        {
            return;
        }

        var i = 0;
        while (i < mine.Length && i < expected.Length && mine[i] == expected[i])
        {
            i++;
        }

        var from = Math.Max(0, i - 160);
        Assert.Fail($"{label} khác từ ký tự {i}:\n  HEAD 2.0: …{Cut(mine, from)}\n  HEAD 1.0: …{Cut(expected, from)}");
    }

    private static string Cut(string s, int from) => from >= s.Length ? "" : s.Substring(from, Math.Min(320, s.Length - from));

    private static JsonElement Units => Root.GetProperty("units");

    private static double Num(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.Number => e.GetDouble(),
        JsonValueKind.Object => double.Parse(e.GetProperty("$number").GetString()!, System.Globalization.CultureInfo.InvariantCulture),
        _ => double.NaN,
    };

    private static JsonNode? Node(JsonElement e) =>
        e.ValueKind == JsonValueKind.Object ? JsonValue.Create(Num(e)) : JsonNode.Parse(e.GetRawText());

    [Fact]
    public void IntegersMatch()
    {
        foreach (var pair in Units.GetProperty("fmtInt").EnumerateArray())
        {
            var input = pair[0];
            var actual = input.ValueKind == JsonValueKind.Object ? Nd30Format.Int(Num(input)) : Nd30Format.Int(Node(input));
            Assert.True(pair[1].GetString() == actual, $"fmtInt({input.GetRawText()}): {actual} ≠ {pair[1].GetString()}");
        }
    }

    [Fact]
    public void DecimalsMatch()
    {
        foreach (var pair in Units.GetProperty("fmtDec").EnumerateArray())
        {
            var input = pair[0];
            // null của JSON là null của JS (Number(null) là 0); JsNode hiểu null là undefined (NaN) nên truyền số 0.
            var actual = input.ValueKind switch
            {
                JsonValueKind.Object => Nd30Format.Dec(Num(input)),
                JsonValueKind.Null => Nd30Format.Dec(0.0),
                _ => Nd30Format.Dec(Node(input)),
            };
            Assert.True(pair[1].GetString() == actual, $"fmtDec({input.GetRawText()}): {actual} ≠ {pair[1].GetString()}");
        }
    }

    [Fact]
    public void CutoffDatesMatch()
    {
        foreach (var t in Units.GetProperty("cutoff").EnumerateArray())
        {
            var actual = Nd30Format.Cutoff(Node(t[0]), Node(t[1]));
            Assert.True(t[2].GetString() == actual, $"cutoff({t[0].GetRawText()}, {t[1].GetRawText()}): {actual} ≠ {t[2].GetString()}");
        }
    }

    [Fact]
    public void QuartersMatch()
    {
        foreach (var pair in Units.GetProperty("quarter").EnumerateArray())
        {
            var actual = Nd30Format.Quarter(Node(pair[0]));
            Assert.True(pair[1].GetString() == actual, $"quarter({pair[0].GetRawText()}): {actual} ≠ {pair[1].GetString()}");
        }
    }

    [Fact]
    public void DisplayDatesMatch()
    {
        foreach (var pair in Units.GetProperty("dates").EnumerateArray())
        {
            var actual = Nd30Format.DisplayDates(pair[0].ValueKind == JsonValueKind.Null ? null : pair[0].GetString());
            Assert.Equal(pair[1].GetString(), actual);
        }
    }

    [Fact]
    public void SheetNamesMatch()
    {
        var used = new HashSet<string>(StringComparer.Ordinal);
        foreach (var pair in Units.GetProperty("sheetNames").EnumerateArray())
        {
            Assert.Equal(pair[1].GetString(), Nd30Format.SheetName(pair[0].GetString(), "Bang", used));
        }
    }
}
