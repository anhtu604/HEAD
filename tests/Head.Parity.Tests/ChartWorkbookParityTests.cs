using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Export.Reports;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp tệp Excel biểu đồ HEAD_BieuDo với <c>buildChartXlsx</c> của HEAD 1.0 chạy bằng SheetJS 0.18.5 và JSZip 3.10.1
/// (oracle/chart-probes.cjs → chart.oracle.json): cùng danh sách phần theo thứ tự trong tệp zip (kể cả mục thư mục JSZip
/// thêm) và cùng nội dung từng phần đã giải nén. JSZip nén lại và ghi giờ hiện tại, nên không so từng byte của tệp.
/// </summary>
public sealed class ChartWorkbookParityTests
{
    private static JsonElement Root => Oracle.Load("chart.oracle.json");

    public static TheoryData<string> Cases()
    {
        var data = new TheoryData<string>();
        foreach (var c in Root.GetProperty("cases").EnumerateArray())
        {
            data.Add(c.GetProperty("name").GetString()!);
        }

        return data;
    }

    /// <summary>Số đặc biệt của oracle ({ "$number": "-0" | "NaN" | … }) trở lại thành số.</summary>
    private static JsonNode? Decode(JsonNode? n) => n switch
    {
        JsonObject o when o.Count == 1 && o["$number"] is JsonValue v => JsonValue.Create(v.GetValue<string>() switch
        {
            "NaN" => double.NaN,
            "Infinity" => double.PositiveInfinity,
            "-0" => -0.0,
            _ => double.NegativeInfinity,
        }),
        JsonObject o => new JsonObject(o.Select(p => KeyValuePair.Create(p.Key, Decode(p.Value)))),
        JsonArray a => new JsonArray([.. a.Select(Decode)]),
        null => null,
        _ => n.DeepClone(),
    };

    [Theory]
    [MemberData(nameof(Cases))]
    public void PartsMatch(string name)
    {
        var c = Root.GetProperty("cases").EnumerateArray().First(x => x.GetProperty("name").GetString() == name);
        var input = c.GetProperty("input");
        var charts = input.GetProperty("charts").EnumerateArray().Select(e =>
        {
            var spec = Decode(JsonNode.Parse(e.GetRawText()))!.AsObject();
            var image = spec["png"] is JsonValue png
                ? new ChartImage(Convert.FromBase64String(png.GetValue<string>()), spec["ratio"]!.GetValue<double>())
                : null;
            return new ChartSheet(spec, image);
        }).ToList();
        var filters = input.GetProperty("filters").EnumerateArray()
            .Select(r => (IReadOnlyList<string>)[.. r.EnumerateArray().Select(x => x.GetString()!)]).ToList();
        var mine = ChartWorkbook.Parts(charts, filters, input.GetProperty("cutoff").GetString()!, input.GetProperty("exportedAt").GetString()!);
        var theirs = c.GetProperty("parts").EnumerateArray().Select(p => (
            Path: p.GetProperty("path").GetString()!,
            Content: p.TryGetProperty("base64", out var b) ? "base64:" + b.GetString() : p.GetProperty("content").GetString()!)).ToList();

        Assert.Equal(theirs.Select(p => p.Path), mine.Select(p => p.Path));
        foreach (var ((path, data), (_, expected)) in mine.Zip(theirs))
        {
            var content = expected.StartsWith("base64:", StringComparison.Ordinal) ? "base64:" + Convert.ToBase64String(data) : Encoding.UTF8.GetString(data);
            if (content != expected)
            {
                var i = 0;
                while (i < content.Length && i < expected.Length && content[i] == expected[i])
                {
                    i++;
                }

                var from = Math.Max(0, i - 200);
                Assert.Fail(string.Create(
                    CultureInfo.InvariantCulture,
                    $"{name} · {path} lệch tại ký tự {i}\nC#: {content[from..Math.Min(content.Length, i + 200)]}\nJS: {expected[from..Math.Min(expected.Length, i + 200)]}"));
            }
        }
    }

    [Fact]
    public void FileNameFollowsHead10()
    {
        // 17:30 UTC ngày 12/12 là 00:30 ngày 13/12 giờ Việt Nam.
        var utc = new DateTimeOffset(2026, 12, 12, 17, 30, 5, TimeSpan.Zero).ToUnixTimeMilliseconds();
        Assert.Equal("HEAD_BieuDo_TINH_20261213.xlsx", ChartWorkbook.FileName("TINH", utc));
        Assert.Equal("00:30:05 13/12/2026", ChartWorkbook.ExportedAt(utc));
        Assert.Equal("09:03:07 5/1/2026", ChartWorkbook.ExportedAt(new DateTimeOffset(2026, 1, 5, 2, 3, 7, TimeSpan.Zero).ToUnixTimeMilliseconds()));
    }
}
