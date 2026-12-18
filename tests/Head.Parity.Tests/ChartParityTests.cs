using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Reports;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp số liệu biểu đồ với HEAD 1.0 (trường <c>charts</c> của mỗi lượt trong epi.oracle.json): các biểu đồ xuất Excel
/// (<c>chartExcelSpecs</c>, không gồm bản đồ) và slide biểu đồ của trình chiếu (<c>ua</c>), từng biểu đồ một.
/// </summary>
public sealed partial class IntakeParityTests
{
    /// <summary>-0 ghi theo quy ước của oracle: {"$number": "-0"}.</summary>
    private static JsonNode? NegativeZero(JsonNode? n) => n switch
    {
        JsonObject o => new JsonObject(o.Select(p => KeyValuePair.Create(p.Key, NegativeZero(p.Value)))),
        JsonArray a => new JsonArray([.. a.Select(NegativeZero)]),
        JsonValue v when v.TryGetValue<double>(out var d) && d == 0 && double.IsNegative(d) => new JsonObject { ["$number"] = "-0" },
        null => null,
        _ => n.DeepClone(),
    };

    private static void CompareCharts(Mismatches miss, string at, JsonElement run, ChartInputs input)
    {
        var want = run.GetProperty("charts");
        void Each(string what, IReadOnlyList<JsonNode> got, JsonArray expected, Func<JsonNode?, string> name)
        {
            Check(miss, at, what + " (số)", got.Count.ToString(System.Globalization.CultureInfo.InvariantCulture),
                expected.Count.ToString(System.Globalization.CultureInfo.InvariantCulture));
            for (var i = 0; i < Math.Min(got.Count, expected.Count); i++)
            {
                Check(miss, at, what + " " + name(expected[i]), Text(Canon(NegativeZero(got[i]))), Text(Canon(expected[i])));
            }
        }

        var expectedExcel = JsonNode.Parse(want.GetProperty("excel").GetRawText())!.AsArray();
        Each("biểu đồ Excel", [.. EpiCharts.ExcelSpecs(input)], expectedExcel,
            x => x?["id"]?.GetValue<string>() ?? "");

        // C09: kiểm tra lọc only cho đủ 22 mã biểu đồ (khớp từng phần tử epi.oracle.json) và trả rỗng cho mapSvg/qmapSvg/mã lạ.
        if (at.EndsWith("lượt 1", StringComparison.Ordinal))
        {
            Check(miss, at, "số mã biểu đồ only", EpiCharts.ValidChartIds.Count.ToString(System.Globalization.CultureInfo.InvariantCulture), "22");
            Check(miss, at, "số mã export only", EpiCharts.ValidExportIds.Count.ToString(System.Globalization.CultureInfo.InvariantCulture), "24");
            foreach (var item in expectedExcel)
            {
                var id = item?["id"]?.GetValue<string>() ?? "";
                var single = EpiCharts.ExcelSpecs(input, id);
                Check(miss, at, $"biểu đồ Excel only={id} (số)", single.Count.ToString(System.Globalization.CultureInfo.InvariantCulture), "1");
                if (single.Count == 1)
                {
                    Check(miss, at, $"biểu đồ Excel only={id}", Text(Canon(NegativeZero(single[0]))), Text(Canon(item)));
                }
            }

            foreach (var emptyOnly in new[] { EpiCharts.EpiMapId, EpiCharts.QualityMapId, "khong-ton-tai" })
            {
                Check(miss, at, $"biểu đồ Excel only={emptyOnly} (số)",
                    EpiCharts.ExcelSpecs(input, emptyOnly).Count.ToString(System.Globalization.CultureInfo.InvariantCulture), "0");
            }
        }

        Each(
            "slide biểu đồ",
            [.. EpiCharts.Slides(input).Select(x => (JsonNode)new JsonObject { ["title"] = x.Title, ["warn"] = x.Warn, ["spec"] = x.Spec })],
            JsonNode.Parse(want.GetProperty("slides").GetRawText())!.AsArray(),
            x => x?["spec"]?["id"]?.GetValue<string>() ?? "");
    }
}
