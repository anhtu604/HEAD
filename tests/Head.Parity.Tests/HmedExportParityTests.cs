using System.Globalization;
using System.Text;
using System.Text.Json;
using Head.Engine.Hmed;
using Head.Export.Hmed;
using Head.Export.Reports;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp hai tệp xuất của tab Phân tích HMED với HEAD 1.0 (oracle/hmed-export-probes.cjs → hmed-export.oracle.json):
/// Tong_hop_HMED (<c>exportExcel</c>: SheetJS 0.18.5 rồi JSZip 3.10.1 thêm ảnh) và Trinh_chieu_HMED (<c>exportPpt</c>:
/// PptxGenJS 4.0.1). Báo cáo, thông tin gộp lấy từ hmed.oracle.json (đã so khớp ở <see cref="HmedParityTests"/>); so danh
/// sách phần theo thứ tự trong tệp zip và nội dung từng phần đã giải nén.
/// </summary>
public sealed class HmedExportParityTests
{
    private static JsonElement Root => Oracle.Load("hmed-export.oracle.json");

    private static JsonElement Reports => Oracle.Load("hmed.oracle.json");

    public static TheoryData<string> Cases()
    {
        var data = new TheoryData<string>();
        foreach (var c in Root.GetProperty("cases").EnumerateArray())
        {
            data.Add(c.GetProperty("name").GetString()!);
        }

        return data;
    }

    private static JsonElement Case(string name) =>
        Root.GetProperty("cases").EnumerateArray().First(x => x.GetProperty("name").GetString() == name);

    /// <summary>Đầu vào của một ca: báo cáo và thông tin gộp từ hmed.oracle.json, phần còn lại từ ca.</summary>
    internal static HmedExportInfo Info(JsonElement input)
    {
        var scenario = Reports.GetProperty("scenarios")[input.GetProperty("scenarioIndex").GetInt32()];
        var run = scenario.GetProperty("runs")[input.GetProperty("runIndex").GetInt32()];
        var entry = run.GetProperty("reports")[input.GetProperty("reportIndex").GetInt32()];
        var report = JsonSerializer.Deserialize(entry.GetProperty("report").GetRawText(), HmedJson.Default.HmedReport)!;
        var meta = JsonSerializer.Deserialize(scenario.GetProperty("merged").GetProperty("meta").GetRawText(), HmedJson.Default.HmedMergedMeta)!;
        var filters = input.GetProperty("filterRows").EnumerateArray()
            .Select(r => (r[0].GetString()!, r[1].GetString()!)).ToList();
        var images = input.GetProperty("images").EnumerateObject().ToDictionary(
            p => p.Name,
            p => new ChartImage(Convert.FromBase64String(p.Value.GetProperty("png").GetString()!), p.Value.GetProperty("ratio").GetDouble()));
        var variant = input.GetProperty("variant").GetString()!;
        var tier = input.GetProperty("tierMeta");
        return new HmedExportInfo(
            report,
            meta,
            filters,
            input.GetProperty("version").GetString()!,
            variant,
            tier.ValueKind == JsonValueKind.Object ? tier.GetProperty("fullLabel").GetString()! : variant,
            input.GetProperty("now").GetDouble(),
            images)
        {
            TrendMode = input.GetProperty("trendMode").GetString()!,
            MapStatus = input.GetProperty("mapStatus").GetString()!,
        };
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void Workbook_parts_match(string name)
    {
        var c = Case(name);
        Compare(name, HmedWorkbook.Parts(Info(c.GetProperty("input"))), c.GetProperty("xlsx"));
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void Deck_parts_match(string name)
    {
        var c = Case(name);
        var info = Info(c.GetProperty("input"));
        Compare(name, [.. HmedDeck.Parts(info).Select(p => (p.Path, p.Data))], c.GetProperty("pptx"));
        Assert.Equal(c.GetProperty("slideCount").GetInt32(), HmedDeck.SlideCount(info));
    }

    [Fact]
    public void File_names_follow_head10()
    {
        Assert.Equal("Tong_hop_HMED_20261128.xlsx", HmedWorkbook.FileName("2026-11-28"));
        Assert.Equal("Tong_hop_HMED_HMED.xlsx", HmedWorkbook.FileName(""));
        Assert.Equal("Trinh_chieu_HMED_20261128.pptx", HmedDeck.FileName("2026-11-28"));
        Assert.Equal("Trinh_chieu_HMED_HMED.pptx", HmedDeck.FileName(null));
    }

    internal static void Compare(string name, IReadOnlyList<(string Path, byte[] Data)> mine, JsonElement parts)
    {
        var theirs = parts.EnumerateArray().Select(p => (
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
}
