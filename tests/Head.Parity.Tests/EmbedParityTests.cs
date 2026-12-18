using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Tiers;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp số liệu trang HTML nhúng (<c>fa</c>) và phần kiểm tra định danh (<c>ya</c>) với HEAD 1.0 trên các lượt có trường
/// <c>embed</c> của epi.oracle.json. Khóa của đối tượng so theo thứ tự chữ (mã chạy của trang đọc theo khóa); mảng so theo
/// thứ tự. Dòng nguồn so phần trước "Tạo lúc" (giờ tạo khác nhau).
/// </summary>
public sealed partial class IntakeParityTests
{
    private static void CompareEmbed(
        Mismatches miss,
        string at,
        JsonElement run,
        FilteredRecords records,
        IReadOnlyList<CaseRecord> raw,
        EpiAggregator epi,
        QualityAggregator quality,
        DuplicateState state,
        QualityContext context,
        ColumnMap map,
        Tier? tier,
        bool vien,
        KvpnComparison kvpn,
        DateOnly today)
    {
        if (!run.TryGetProperty("embed", out var want) || want.ValueKind != JsonValueKind.Object)
        {
            return;
        }

        var selection = run.GetProperty("selection").EnumerateObject()
            .ToDictionary(p => p.Name, p => (IReadOnlySet<string>)Names(p.Value).ToHashSet(StringComparer.Ordinal), StringComparer.Ordinal);
        var expected = JsonNode.Parse(want.GetProperty("data").GetRawText())!.AsObject();
        var filters = expected["fixedAll"]!.AsArray().Select(f => (f![0]!.GetValue<string>(), f[1]!.GetValue<string>())).ToList();
        var opt = want.GetProperty("opt");
        var inputs = new EmbedInputs(
            records, raw, epi, quality, state, context, map, tier, vien, kvpn, filters, selection,
            run.GetProperty("popOverride").EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetDouble(), StringComparer.Ordinal),
            run.GetProperty("unmerged").GetInt32(), "__VERSION__", run.GetProperty("meta").GetProperty("fullLabel").GetString()!, today,
            1797304830456);
        var title = want.GetProperty("title").GetString()!;
        var got = EmbedData.Build(
            inputs, title,
            new EmbedOptions(opt.GetProperty("kpi").GetBoolean(), opt.GetProperty("map").GetBoolean(), opt.GetProperty("charts").GetBoolean(),
                opt.GetProperty("quality").GetBoolean()),
            CommuneShapes.Default, CommuneLookup.Default, head10Map: true);

        var keys = expected.Select(p => p.Key).Union(got.Select(p => p.Key)).ToList();
        foreach (var key in keys)
        {
            if (key == "units")
            {
                var g = got["units"]!.AsArray();
                var w = expected["units"]!.AsArray();
                Check(miss, at, "nhúng: số ô", g.Count.ToString(System.Globalization.CultureInfo.InvariantCulture),
                    w.Count.ToString(System.Globalization.CultureInfo.InvariantCulture));
                for (var i = 0; i < Math.Min(g.Count, w.Count); i++)
                {
                    Check(miss, at, "nhúng: ô " + i, Text(Canon(g[i])), Text(Canon(w[i])));
                }

                continue;
            }

            var gv = got[key];
            var wv = expected[key];
            if (key == "foot")
            {
                gv = Created().Replace(gv!.GetValue<string>(), "Tạo lúc …");
                wv = Created().Replace(wv!.GetValue<string>(), "Tạo lúc …");
            }

            Check(miss, at, "nhúng: " + key, Text(Canon(gv)), Text(Canon(wv)));
        }

        var blocked = EmbedData.IdentityScan(got, title, raw, quality);
        Check(miss, at, "nhúng: kiểm tra định danh", string.Join(",", blocked),
            string.Join(",", want.GetProperty("blocked").EnumerateArray().Select(x => x.GetString())));
    }

    [Fact]
    public void EmbedRuntimeIsHead10Verbatim()
    {
        var runtime = EpiRoot.GetProperty("embedRuntime");
        Assert.Equal(runtime.GetProperty("pa").GetString(), Head.Export.Embed.EmbedPage.Head10RuntimeScript);
        Assert.Equal(runtime.GetProperty("ma").GetString(), Head.Export.Embed.EmbedPage.Head10StyleSheet);
    }

    // Phần vá bản đồ (15/12/2026): mã chạy, kiểu đã vá chỉ khác bản HEAD 1.0 ở chỗ vẽ bản đồ.
    [Fact]
    public void EmbedRuntimeDiffersFromHead10OnlyInMapDrawing()
    {
        var runtime = Head.Export.Embed.EmbedPage.RuntimeScript;
        var head10 = Head.Export.Embed.EmbedPage.Head10RuntimeScript;
        Assert.NotEqual(head10, runtime);
        Assert.Contains("hx-border", runtime, StringComparison.Ordinal);
        Assert.Contains("m.labels", runtime, StringComparison.Ordinal);
        Assert.DoesNotContain("Côn Đảo*", runtime, StringComparison.Ordinal);
        Assert.Contains(".hivx .hx-border{", Head.Export.Embed.EmbedPage.StyleSheet, StringComparison.Ordinal);
        Assert.DoesNotContain(".hivx .hx-unit{stroke:#fff", Head.Export.Embed.EmbedPage.StyleSheet, StringComparison.Ordinal);

        // Bỏ phần vẽ bản đồ ở hai bên thì còn lại giống nhau.
        static string Strip(string s, string a, string b)
        {
            var i = s.IndexOf(a, StringComparison.Ordinal);
            var j = s.IndexOf(b, i, StringComparison.Ordinal);
            return s[..i] + s[j..];
        }

        Assert.Equal(
            Strip(Strip(head10, "n.map.units.map((T,F)=>", ");const N="), "T.setAttribute(\"fill\",D.inF", ",T.querySelector(\"title\")"),
            Strip(Strip(runtime, "(m=>{const u=m.units", ");const N="), "(c=>{T.setAttribute(\"fill\"", ",T.querySelector(\"title\")"));
    }

    [Fact]
    public void LECH27_EmbeddedPopulationPolicyIsSeparateFromLegacySnippet()
    {
        var data = new JsonObject { ["pop"] = new JsonObject { ["scopeValue"] = 12000 } };
        const string areaGuard = "if(o.rg.active()||o.k.active())return 0;";
        Assert.DoesNotContain(areaGuard, Head.Export.Embed.EmbedPage.Snippet(data), StringComparison.Ordinal);
        var scoped = Head.Export.Embed.EmbedPage.Snippet(data, enforcePopulationScope: true);
        Assert.Contains(areaGuard, scoped, StringComparison.Ordinal);
        Assert.Contains("if(n.pop.scopeValue!=null)return o.p.active()?0:n.pop.scopeValue;", scoped, StringComparison.Ordinal);
    }

    [Fact]
    public void EmbedPageWrapsPackedDataLikeHead10()
    {
        var data = new JsonObject { ["title"] = "Tình hình <HIV>", ["units"] = new JsonArray(1, 2.5, "Xã Ả"), ["map"] = null };
        var snippet = Head.Export.Embed.EmbedPage.Snippet(data);
        var packed = Head.Export.Embed.EmbedPage.Pack(data);
        Assert.Equal(
            "<div class=\"hivx\" data-hivx><style>" + Head.Export.Embed.EmbedPage.StyleSheet + "</style><div class=\"hx-body\"></div>"
            + "<script type=\"application/octet-stream\" class=\"hivx-gz\">" + packed + "</script><script>"
            + Head.Export.Embed.EmbedPage.RuntimeScript + "</script></div>",
            snippet);
        Assert.Equal(data.ToJsonString(), Head.Export.Embed.EmbedPage.Unpack(packed).ToJsonString());
        var html = Head.Export.Embed.EmbedPage.Html("Báo cáo <A> & \"B\" 'c'", snippet);
        Assert.StartsWith(
            "<!doctype html><html lang=\"vi\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<title>Báo cáo &lt;A&gt; &amp; &quot;B&quot; &#39;c&#39;</title><style>body{margin:0;padding:20px 16px;background:#f6f8fa}</style></head><body>\n",
            html);
        Assert.EndsWith(snippet + "\n</body></html>", html);
        // 17:30 UTC ngày 12/12 là 00:30 ngày 13/12 giờ Việt Nam.
        Assert.Equal("HIV_Dashboard_Nhung_Web_20261213.html",
            Head.Export.Embed.EmbedPage.FileName(new DateTimeOffset(2026, 12, 12, 17, 30, 0, TimeSpan.Zero).ToUnixTimeMilliseconds()));
    }

    [GeneratedRegex(@"Tạo lúc \d{2}/\d{2}/\d{4} \d{2}:\d{2}")]
    private static partial Regex Created();
}
