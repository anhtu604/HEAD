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

    [Fact]
    public void OnlySingleChartAndMapPartsMatchOracle()
    {
        // Đối chiếu từng biểu đồ đơn lẻ và từng bản đồ (thường, PHCR 12 cột, chất lượng) tách từ chart.oracle.json:
        // Mục lục còn đúng 1 dòng (STT = 1), sheet2/drawing1/chart1 hoặc image1 khớp chính xác từng byte với phần tương ứng trong oracle.
        var testedChartIds = new HashSet<string>(StringComparer.Ordinal);
        var testedNormalEpiMap = false;
        var testedPhcrEpiMap = false;
        var testedQualityMap = false;

        foreach (var c in Root.GetProperty("cases").EnumerateArray())
        {
            if (c.GetProperty("name").GetString() == "naming")
            {
                continue;
            }

            var input = c.GetProperty("input");
            var chartSpecs = input.GetProperty("charts").EnumerateArray().ToList();
            var filters = input.GetProperty("filters").EnumerateArray()
                .Select(r => (IReadOnlyList<string>)[.. r.EnumerateArray().Select(x => x.GetString()!)]).ToList();
            var cutoff = input.GetProperty("cutoff").GetString()!;
            var exportedAt = input.GetProperty("exportedAt").GetString()!;
            var oracleParts = c.GetProperty("parts").EnumerateArray().ToDictionary(
                p => p.GetProperty("path").GetString()!,
                p => p.TryGetProperty("base64", out var b) ? "base64:" + b.GetString() : p.GetProperty("content").GetString()!,
                StringComparer.Ordinal);
            var fullWorkbookXml = oracleParts["xl/workbook.xml"];

            for (var idx = 0; idx < chartSpecs.Count; idx++)
            {
                var spec = Decode(JsonNode.Parse(chartSpecs[idx].GetRawText()))!.AsObject();
                var id = spec["id"]?.GetValue<string>();
                var title = spec["title"]?.GetValue<string>() ?? "";
                var isMap = spec["png"] is JsonValue;
                var isPhcrMap = isMap && title.Contains("Cảnh báo dịch", StringComparison.Ordinal);
                var isQualityMap = isMap && title.Contains("chất lượng dữ liệu", StringComparison.Ordinal);

                var pick = false;
                if (!isMap && id is not null && !testedChartIds.Contains(id))
                {
                    pick = true;
                }
                else if (isPhcrMap && !testedPhcrEpiMap)
                {
                    pick = true;
                }
                else if (isQualityMap && !testedQualityMap)
                {
                    pick = true;
                }
                else if (isMap && !isPhcrMap && !isQualityMap && !testedNormalEpiMap)
                {
                    pick = true;
                }

                if (!pick)
                {
                    continue;
                }

                var image = spec["png"] is JsonValue png
                    ? new ChartImage(Convert.FromBase64String(png.GetValue<string>()), spec["ratio"]!.GetValue<double>())
                    : null;
                var single = ChartWorkbook.Parts([new ChartSheet(spec, image)], filters, cutoff, exportedAt)
                    .ToDictionary(p => p.Path, p => p.Data, StringComparer.Ordinal);

                // Luôn có đúng 2 sheet (Mục lục + 1 trang đích).
                var wbXml = Encoding.UTF8.GetString(single["xl/workbook.xml"]);
                Assert.Equal(2, System.Text.RegularExpressions.Regex.Matches(wbXml, "<sheet ").Count);
                Assert.Contains("name=\"Mục lục\"", wbXml);

                // Trang Mục lục có đúng 1 dòng STT = 1 và không có dòng STT = 2.
                var indexXml = Encoding.UTF8.GetString(single["xl/worksheets/sheet1.xml"]);
                var fullIndexXml = oracleParts["xl/worksheets/sheet1.xml"];
                Assert.Contains("<v>1</v>", indexXml);
                Assert.Single(System.Text.RegularExpressions.Regex.Matches(indexXml, "<hyperlink "));
                Assert.True(fullIndexXml.Length >= indexXml.Length);

                // Nội dung sheet2 và drawing1 khớp đúng sheet/drawing tương ứng trong chart.oracle.json.
                var targetNum = idx + 1;
                var targetSheetKey = $"xl/worksheets/sheet{targetNum + 1}.xml";
                var targetDrawingKey = $"xl/drawings/drawing{targetNum}.xml";
                Assert.Equal(oracleParts[targetSheetKey], Encoding.UTF8.GetString(single["xl/worksheets/sheet2.xml"]));
                Assert.Equal(oracleParts[targetDrawingKey], Encoding.UTF8.GetString(single["xl/drawings/drawing1.xml"]));

                var typesXml = Encoding.UTF8.GetString(single["[Content_Types].xml"]);
                if (isMap)
                {
                    var targetImageKey = $"xl/media/image{targetNum}.png";
                    Assert.Equal(oracleParts[targetImageKey], "base64:" + Convert.ToBase64String(single["xl/media/image1.png"]));
                    Assert.Contains("Extension=\"png\"", typesXml);
                    Assert.DoesNotContain("drawingml.chart", typesXml);
                    if (isPhcrMap)
                    {
                        testedPhcrEpiMap = true;
                        Assert.Contains("Tiêu chí đạt", Encoding.UTF8.GetString(single["xl/worksheets/sheet2.xml"]));
                    }
                    else if (isQualityMap)
                    {
                        testedQualityMap = true;
                    }
                    else
                    {
                        testedNormalEpiMap = true;
                    }
                }
                else
                {
                    var targetChartKey = $"xl/charts/chart{targetNum}.xml";
                    var singleChartXml = Encoding.UTF8.GetString(single["xl/charts/chart1.xml"]);
                    var oracleChartXml = oracleParts[targetChartKey];
                    // Nếu trong sổ đầy đủ tên sheet không bị trùng hậu tố _2 thì chart XML khớp nguyên vẹn từng byte.
                    var singleName = System.Text.RegularExpressions.Regex.Matches(wbXml, "name=\"([^\"]+)\"")[1].Groups[1].Value;
                    var fullName = System.Text.RegularExpressions.Regex.Matches(fullWorkbookXml, "name=\"([^\"]+)\"")[targetNum].Groups[1].Value;
                    if (singleName == fullName)
                    {
                        Assert.Equal(oracleChartXml, singleChartXml);
                    }
                    else
                    {
                        Assert.Equal(
                            oracleChartXml.Replace($"&apos;{fullName}&apos;!", $"&apos;{singleName}&apos;!", StringComparison.Ordinal),
                            singleChartXml);
                    }

                    Assert.Contains("drawingml.chart", typesXml);
                    Assert.False(single.ContainsKey("xl/media/image1.png"));
                    testedChartIds.Add(id!);
                }
            }
        }

        Assert.Equal(22, testedChartIds.Count);
        Assert.True(testedNormalEpiMap, "Cần kiểm chứng xuất đơn lẻ bản đồ dịch tễ thường từ chart.oracle.json.");
        Assert.True(testedPhcrEpiMap, "Cần kiểm chứng xuất đơn lẻ bản đồ PHCR 12 cột từ chart.oracle.json.");
        Assert.True(testedQualityMap, "Cần kiểm chứng xuất đơn lẻ bản đồ chất lượng từ chart.oracle.json.");
    }
}
