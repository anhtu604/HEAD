using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Domain.Js;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Issues;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Tiers;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp tab Vấn đề với HEAD 1.0 (oracle/epi-probes.cjs → epi.oracle.json): mục <c>issues</c> (hàm <c>sa</c>: mã, mức,
/// nhóm, trọng số, lời mô tả, hồ sơ liên quan, kiểm tra, khoanh vùng) và <c>phcr</c> (<c>evaluatePhcrAll</c> từng xã) của
/// mỗi lượt thường và mỗi lượt riêng của tab Vấn đề (ngưỡng ngẫu nhiên), cùng các hàm đơn vị PHCR (<c>phcrUnits</c>).
/// </summary>
public sealed partial class IntakeParityTests
{
    private static string Js(double x) => JsNumber.ToString(x);

    private static string Js(JsonElement e) => e.ValueKind == JsonValueKind.Null ? "null" : JsNumber.ToString(Oracle.Number(e));

    private static string Js(double? x) => x is { } v ? JsNumber.ToString(v) : "null";

    private static PhcrSettings PhcrOf(JsonElement s)
    {
        var overrides = new Dictionary<string, double?>(StringComparer.Ordinal);
        foreach (var p in s.GetProperty("minMonthlyByProvince").EnumerateObject())
        {
            overrides[p.Name] = p.Value.ValueKind == JsonValueKind.Number ? p.Value.GetDouble() : null;
        }

        return new PhcrSettings(
            s.GetProperty("minExcess").GetDouble(), s.GetProperty("sdMode").GetString() == "population",
            Phcr.ParseYearMonth(s.GetProperty("evalMonth").GetString()), overrides);
    }

    private static void CompareIssues(
        Mismatches miss, string at, JsonElement run, FilteredRecords records, QualitySummary summary, QualityAggregator quality,
        DuplicateState state, JsonObject? thresholds)
    {
        var result = IssueFinder.Find(new IssueInputs(records, summary, quality, state, thresholds, PhcrOf(run.GetProperty("phcrState")),
            Oracle.Date(EpiRoot.GetProperty("today"))!.Value));
        static string Line(string code, string level, string group, int weight, string problem, string subset, string check, string where) =>
            $"{code} · {level} · {group} · {weight}\n  {problem}\n  {subset}\n  {check}\n  {where}";
        var got = result.Issues.Select(i =>
        {
            var srcs = i.Subset.Select(r => r.Src).ToList();
            return Line(i.Code, i.Level, i.Kind.Group, i.Kind.Weight, i.Problem, $"{srcs.Count} {SrcHash(srcs)}", i.Check, IssueFinder.Where(i.Subset));
        });
        var want = run.GetProperty("issues").EnumerateArray().Select(w => Line(
            w.GetProperty("code").GetString()!, w.GetProperty("level").GetString()!, w.GetProperty("group").GetString()!,
            w.GetProperty("weight").GetInt32(), w.GetProperty("problem").GetString()!,
            $"{w.GetProperty("n").GetInt32()} {w.GetProperty("hash").GetString()}", w.GetProperty("check").GetString()!,
            w.GetProperty("where").GetString()!));
        Check(miss, at, "vấn đề (sa)", string.Join("\n", got), string.Join("\n", want));

        var p = result.Phcr;
        var wp = run.GetProperty("phcr");
        static string Head(string? ym, string sd, string k, bool baseline, string msg, int red, int yellow, string windows) =>
            $"T {ym} · {sd} · k {k} · nền {baseline} · {msg} · đỏ {red} · vàng {yellow} · {windows}";
        var w = p.Windows;
        Check(miss, at, "PHCR",
            Head(w.T.Ym, p.SdLabel, Js(p.ExcessOverMean), p.HasSufficientBaseline, p.InsufficientBaselineMessage, p.Red, p.Yellow,
                $"X {w.XStart.Ym}–{w.XEnd.Ym} A {w.AStart.Ym}–{w.AEnd.Ym} B {w.BStart.Ym}–{w.BEnd.Ym} C {w.CStart.Ym}–{w.CEnd.Ym}"),
            Head(wp.GetProperty("evalMonth").GetString(), wp.GetProperty("sdLabel").GetString()!, Js(wp.GetProperty("excessOverMean")),
                wp.GetProperty("hasSufficientBaseline").GetBoolean(), wp.GetProperty("insufficientBaselineMessage").GetString()!,
                wp.GetProperty("redCount").GetInt32(), wp.GetProperty("yellowCount").GetInt32(),
                wp.GetProperty("windows").ValueKind == JsonValueKind.Null ? "null" : string.Join(" ", new[] { "X", "A", "B", "C" }.Select(k =>
                {
                    var x = wp.GetProperty("windows").GetProperty(k);
                    return $"{k} {x[0].GetString()}–{x[1].GetString()}";
                }))));
        static string Commune(string key, string prov, string comm, int total, string counts, string stats, string level, string crit, int nx, int nt) =>
            $"{key} · {prov} · {comm} · {total} · {counts} · {stats} · {level} · {crit} · {nx}/{nt}";
        Check(miss, at, "PHCR theo xã",
            string.Join("\n", p.Communes.Select(c =>
            {
                var k = c.Counts;
                return Commune(c.CommuneKey, c.Province, c.Commune, c.TotalCases, $"{k.A}/{k.B}/{k.C}/{k.X}/{k.MonthT}",
                    $"{Js(k.Mean)} {Js(k.Sd)} {Js(k.Threshold)} {Js(k.MeanPlusK)} {Js(k.Excess)} {Js(k.MinMonthly)}",
                    k.Level ?? "null", k.CriteriaStatus, c.RowsX.Count, c.RowsT.Count);
            })),
            string.Join("\n", wp.GetProperty("communes").EnumerateArray().Select(c => Commune(
                c.GetProperty("key").GetString()!, c.GetProperty("province").GetString()!, c.GetProperty("commune").GetString()!,
                c.GetProperty("total").GetInt32(),
                $"{c.GetProperty("A").GetInt32()}/{c.GetProperty("B").GetInt32()}/{c.GetProperty("C").GetInt32()}/{c.GetProperty("X").GetInt32()}/{c.GetProperty("monthT").GetInt32()}",
                $"{Js(c.GetProperty("mean"))} {Js(c.GetProperty("sd"))} {Js(c.GetProperty("threshold"))} {Js(c.GetProperty("meanPlusK"))} {Js(c.GetProperty("excess"))} {Js(c.GetProperty("minMonthly"))}",
                c.GetProperty("level").ValueKind == JsonValueKind.Null ? "null" : c.GetProperty("level").GetString()!,
                c.GetProperty("criteria").GetString()!, c.GetProperty("nX").GetInt32(), c.GetProperty("nT").GetInt32()))));
        Check(miss, at, "PHCR xã cảnh báo",
            string.Join(",", p.Alerted.Select(c => c.CommuneKey)),
            string.Join(",", wp.GetProperty("alerted").EnumerateArray().Select(x => x.GetString())));
        Check(miss, at, "PHCR theo tỉnh",
            string.Join("\n", p.Provinces.Select(r => $"{r.Province} {r.CommunesWithCases} {r.Red} {r.Yellow} {r.Alerted} {Js(r.MinMonthly)} {Js(r.PercentAlerted)}")),
            string.Join("\n", wp.GetProperty("provinces").EnumerateArray().Select(r =>
                $"{r.GetProperty("province").GetString()} {r.GetProperty("totalCommunesWithCases").GetInt32()} {r.GetProperty("redCount").GetInt32()} "
                + $"{r.GetProperty("yellowCount").GetInt32()} {r.GetProperty("alertCount").GetInt32()} {Js(r.GetProperty("minMonthly"))} {Js(r.GetProperty("pctAlerted"))}")));
    }

    /// <summary>Lượt riêng của tab Vấn đề: tuyến với ngưỡng ngẫu nhiên ("registry": ngưỡng của tiers.json; null: chưa chọn tuyến).</summary>
    private static void CompareIssueRuns(
        Mismatches miss, string where, IReadOnlyList<string> columns, ColumnMap map, IReadOnlyList<CaseRecord> deduped,
        IReadOnlyList<CaseRecord> raw, IReadOnlyList<CaseRecord> secondary, DuplicateState state, JsonElement runs)
    {
        var today = Oracle.Date(EpiRoot.GetProperty("today"))!.Value;
        var exportDate = Oracle.Date(EpiRoot.GetProperty("exportDate"))!.Value;
        var quality = new QualityAggregator(columns, map, new LogicFlags(columns, map, exportDate, today.Year));
        var k = 0;
        foreach (var run in runs.EnumerateArray())
        {
            var at = where + " · lượt Vấn đề " + k++;
            var tier = TierOf(run.GetProperty("tier"));
            var cutoff = Oracle.Date(run.GetProperty("cutoff"));
            var records = tier is null
                ? new FilteredRecords(deduped, raw, secondary, FilterOf(run.GetProperty("selection")), PeriodOf(run.GetProperty("period")), cutoff)
                : new FilteredRecords(deduped, raw, secondary, FilterOf(run.GetProperty("selection")), PeriodOf(run.GetProperty("period")), cutoff,
                    r => TierScope.InScope(r, tier), r => TierScope.InBenchScope(r, tier));
            var epi = new EpiAggregator(columns, map, TierScope.InstituteVariant(tier, false));
            var summary = AnalysisSummary.Compute(records, epi, quality, state, secondary.Count, today, withBench: false);
            var th = run.GetProperty("thresholds");
            var thresholds = th.ValueKind switch
            {
                JsonValueKind.Object => JsonNode.Parse(th.GetRawText()) as JsonObject,
                JsonValueKind.String => tier?.Config?.Thresholds,
                _ => null,
            };
            CompareIssues(miss, at, run, records, summary.Quality, quality, state, thresholds);
        }
    }

    [Fact]
    public void PhcrUnits()
    {
        var u = EpiRoot.GetProperty("phcrUnits");
        var names = new List<string>();
        foreach (var e in u.GetProperty("provinceKeys").EnumerateArray())
        {
            var name = e[0].GetString()!;
            names.Add(name);
            Assert.Equal(e[1].GetString(), Phcr.ProvinceKey(name));
            Assert.Equal(Js(e[2]), Js(Phcr.SuggestedFor(name)));
        }

        var overrides = new Dictionary<string, double?>
        {
            ["ho chi minh"] = null, ["nghe an"] = 5, ["ha noi"] = 4, ["can tho"] = 0, ["lao cai"] = 2.6, ["da nang"] = null,
        };
        Assert.Equal(
            string.Join(",", u.GetProperty("effective").EnumerateArray().Select(x => Js(x))),
            string.Join(",", names.Select(n => Js(Phcr.EffectiveMinMonthly(n, overrides)))));
        foreach (var e in u.GetProperty("yms").EnumerateArray())
        {
            Assert.Equal(e[1].ValueKind == JsonValueKind.Null ? null : e[1].GetString(), Phcr.ParseYearMonth(e[0].GetString())?.Ym);
        }

        foreach (var e in u.GetProperty("dates").EnumerateArray())
        {
            Assert.Equal(e[1].GetString(), Phcr.DefaultEvalMonth(Oracle.Date(e[0])!.Value).Ym);
        }

        var miss = new Mismatches("evaluatePhcrCounts, formatPhcrMessage");
        var i = 0;
        foreach (var e in u.GetProperty("counts").EnumerateArray())
        {
            var c = e.GetProperty("counts");
            var o = e.GetProperty("opts");
            double? excess = o.TryGetProperty("excessOverMean", out var ex) ? ex.ValueKind switch
            {
                JsonValueKind.Number => ex.GetDouble(),
                JsonValueKind.String when ex.GetString() == "" => null,
                JsonValueKind.String => JsString.ToNumber(ex.GetString()!),
                _ => null,
            } : null;
            double? minMonthly;
            if (o.TryGetProperty("minMonthly", out var mm))
            {
                double? n = mm.ValueKind switch
                {
                    JsonValueKind.Number => mm.GetDouble(),
                    JsonValueKind.String when mm.GetString() != "" => JsString.ToNumber(mm.GetString()!),
                    _ => null,
                };
                minMonthly = n is { } v && double.IsFinite(v) && v > 0 ? v : null;
            }
            else
            {
                minMonthly = Phcr.EffectiveMinMonthly(o.GetProperty("provinceName").GetString(), overrides);
            }

            var r = Phcr.EvaluateCounts(
                c.GetProperty("A").GetInt32(), c.GetProperty("B").GetInt32(), c.GetProperty("C").GetInt32(), c.GetProperty("X").GetInt32(),
                c.GetProperty("monthT").GetInt32(), c.GetProperty("hasSufficientBaseline").GetBoolean(), c.GetProperty("requiredFromVi").GetString()!,
                Phcr.Excess(excess), o.GetProperty("sdMode").GetString() == "population", minMonthly);
            var item = e.GetProperty("item");
            var message = Phcr.Message(item.GetProperty("commune").GetString(), item.GetProperty("province").GetString(), r,
                PhcrWindows.For(Phcr.ParseYearMonth(item.GetProperty("ym").GetString())!.Value), i++ % 2 == 0);
            Check(miss, "lượt " + i, "số đếm",
                $"{Js(r.Mean)} {Js(r.Sd)} {Js(r.Threshold)} {Js(r.MeanPlusK)} {Js(r.Excess)} {Js(r.MinMonthly)} {r.Level ?? "null"} {r.CriteriaStatus} {r.InsufficientBaselineMessage}\n{message}",
                $"{Js(e.GetProperty("mean"))} {Js(e.GetProperty("sd"))} {Js(e.GetProperty("threshold"))} {Js(e.GetProperty("meanPlusK"))} {Js(e.GetProperty("excess"))} "
                + $"{Js(e.GetProperty("minMonthly"))} {(e.GetProperty("level").ValueKind == JsonValueKind.Null ? "null" : e.GetProperty("level").GetString())} "
                + $"{e.GetProperty("criteria").GetString()} {e.GetProperty("insufficient").GetString()}\n{e.GetProperty("message").GetString()}");
        }

        Assert.True(i >= 400, $"phcrUnits chỉ có {i} bộ số");
        miss.AssertNone();
    }
}
