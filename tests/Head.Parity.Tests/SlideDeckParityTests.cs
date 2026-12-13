using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Export.Pptx;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp tệp trình chiếu Trinh_chieu_HIV với phần dựng slide của <c>ua()</c> và <c>writeChartPptx</c> của HEAD 1.0 chạy bằng
/// PptxGenJS 4.0.1 (oracle/pptx-probes.cjs → pptx.oracle.json): cùng danh sách phần theo thứ tự trong tệp zip và cùng nội
/// dung từng phần đã giải nén, kể cả từng phần của tệp Excel nhúng trong mỗi biểu đồ.
/// Khác biệt có chủ ý: màu điểm đánh dấu của biểu đồ đường. PptxGenJS lấy màu theo chỉ số dãy của cả biểu đồ (lệch màu khi
/// biểu đồ có nhiều nhóm, chọn ngẫu nhiên khi hết màu); HEAD 2.0 dùng màu của chính dãy, nên phép so bỏ qua màu đó.
/// </summary>
public sealed partial class SlideDeckParityTests
{
    private static JsonElement Root => Oracle.Load("pptx.oracle.json");

    public static TheoryData<string> Cases()
    {
        var data = new TheoryData<string>();
        foreach (var c in Root.GetProperty("cases").EnumerateArray())
        {
            data.Add(c.GetProperty("name").GetString()!);
        }

        return data;
    }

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

    internal static DeckInput Input(JsonElement input)
    {
        var meta = input.GetProperty("meta");
        var kpi = input.GetProperty("kpi");
        var map = input.GetProperty("map");
        return new DeckInput(
            meta.GetProperty("fullLabel").GetString()!,
            meta.GetProperty("shortLabel").GetString()!,
            [.. input.GetProperty("filters").EnumerateArray().Select(f => (f[0].GetString()!, f[1].GetString()!))],
            input.GetProperty("lifeCutoff").GetString()!,
            input.GetProperty("cutoff").GetString()!,
            input.GetProperty("version").GetString()!,
            input.GetProperty("today").GetString()!,
            new DeckKpi(
                kpi.GetProperty("total").GetDouble(),
                kpi.GetProperty("alive").GetDouble(),
                kpi.GetProperty("dead").GetDouble(),
                kpi.GetProperty("ratio").GetString()!,
                kpi.GetProperty("artPct").GetString()!,
                kpi.GetProperty("rate").GetString()!,
                kpi.GetProperty("ncomm").GetDouble(),
                kpi.GetProperty("dup").GetDouble()),
            input.GetProperty("kpiNotes").GetString()!,
            map.ValueKind == JsonValueKind.Null
                ? null
                : new DeckMap(map.GetProperty("metric").GetString()!, Convert.FromBase64String(map.GetProperty("png").GetString()!), map.GetProperty("ratio").GetDouble()),
            [.. input.GetProperty("slides").EnumerateArray().Select(s => new DeckSlide(
                s.GetProperty("title").GetString()!,
                s.GetProperty("warn").ValueKind == JsonValueKind.String ? s.GetProperty("warn").GetString() : null,
                Decode(JsonNode.Parse(s.GetProperty("spec").GetRawText()))!.AsObject()))]);
    }

    /// <summary>Phần của oracle: đường dẫn và nội dung (ảnh là "base64:…"), tệp Excel nhúng là danh sách phần con.</summary>
    private sealed record Expected(string Path, string? Content, IReadOnlyList<Expected>? Parts);

    private static Expected Read(JsonElement p) => new(
        p.GetProperty("path").GetString()!,
        p.TryGetProperty("base64", out var b) ? "base64:" + b.GetString() : p.TryGetProperty("content", out var c) ? c.GetString() : null,
        p.TryGetProperty("parts", out var parts) ? [.. parts.EnumerateArray().Select(Read)] : null);

    [Theory]
    [MemberData(nameof(Cases))]
    public void PartsMatch(string name)
    {
        var c = Root.GetProperty("cases").EnumerateArray().First(x => x.GetProperty("name").GetString() == name);
        var now = Root.GetProperty("now").GetDouble();
        var mine = SlideDeck.Parts(Input(c.GetProperty("input")), now);
        var theirs = c.GetProperty("parts").EnumerateArray().Select(Read).ToList();
        Assert.Equal(theirs.Select(p => p.Path), mine.Select(p => p.Path));
        foreach (var (part, expected) in mine.Zip(theirs))
        {
            if (expected.Parts is not null)
            {
                Assert.NotNull(part.Workbook);
                Assert.Equal(expected.Parts.Select(p => p.Path), part.Workbook.Select(p => p.Path));
                foreach (var ((path, data), inner) in part.Workbook.Zip(expected.Parts))
                {
                    Same(name, part.Path + "/" + path, Encoding.UTF8.GetString(data), inner.Content!);
                }

                // Tệp nhúng đọc được và mang đúng các phần đó.
                using var zip = new ZipArchive(new MemoryStream(part.Data), ZipArchiveMode.Read);
                Assert.Equal(expected.Parts.Select(p => p.Path), zip.Entries.Select(e => e.FullName));
                continue;
            }

            var content = expected.Content!.StartsWith("base64:", StringComparison.Ordinal)
                ? "base64:" + Convert.ToBase64String(part.Data)
                : Encoding.UTF8.GetString(part.Data);
            Same(name, part.Path, content, expected.Content);
        }
    }

    private static void Same(string name, string path, string content, string expected)
    {
        if (path.StartsWith("ppt/charts/chart", StringComparison.Ordinal))
        {
            content = Marker().Replace(content, "$1…$2");
            expected = Marker().Replace(expected, "$1…$2");
        }

        if (content == expected)
        {
            return;
        }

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

    [Fact]
    public void WholeFileOpens()
    {
        var c = Root.GetProperty("cases").EnumerateArray().Last();
        var bytes = SlideDeck.Write(Input(c.GetProperty("input")), Root.GetProperty("now").GetDouble());
        using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
        Assert.Contains(zip.Entries, e => e.FullName == "ppt/presentation.xml");
        Assert.Contains(zip.Entries, e => e.FullName == "ppt/embeddings/Microsoft_Excel_Worksheet1.xlsx");
    }

    [Fact]
    public void FileNameFollowsHead10()
    {
        // 17:30 UTC ngày 12/12 là 00:30 ngày 13/12 giờ Việt Nam.
        var utc = new DateTimeOffset(2026, 12, 12, 17, 30, 5, TimeSpan.Zero).ToUnixTimeMilliseconds();
        Assert.Equal("Trinh_chieu_HIV_20261213.pptx", SlideDeck.FileName(utc));
    }

    // Màu nền của điểm đánh dấu (phần tử đầu trong spPr của c:marker).
    [GeneratedRegex("(<c:marker>  <c:symbol val=\"circle\"/><c:size val=\"6\"/>  <c:spPr>    <a:solidFill>)<a:srgbClr val=\"[0-9A-F]{6}\"/>(</a:solidFill>)")]
    private static partial Regex Marker();
}
