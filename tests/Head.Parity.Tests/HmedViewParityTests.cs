using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Geo;
using Head.Engine.Hmed;
using Head.Export.Hmed;
using static Head.Parity.Tests.HmedParityTests;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp phần giao diện của tab Phân tích HMED với HEAD 1.0 (<c>oracle/hmed-view-probes.cjs</c>, bước H6): lựa chọn của sáu
/// bộ lọc (<see cref="HmedView.Options"/>), dòng bộ lọc của tệp xuất (<see cref="HmedExportText.FilterRows"/>), bản đồ xã
/// (<see cref="HmedView.Map"/>: tỉnh được vẽ, ghép tên xã vào địa giới, thang, 10 xã nhiều nhất) và dòng trạng thái bản đồ
/// (<see cref="HmedExportText.MapStatus"/>), ở mọi lượt của <c>hmed.oracle.json</c>: 18 bộ lọc, bốn cách chọn thêm (đủ mọi tỉnh và
/// cơ sở, không chọn mục nào, một tỉnh một xã, bốn đối tượng), bản đồ tỉnh mặc định, từng tỉnh và khóa tỉnh không có.
/// </summary>
public sealed class HmedViewParityTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void LECH32_HmedExportLabelsEmptySelection(bool hasChoices)
    {
        var options = new HmedFilterOptions();
        if (hasChoices)
        {
            options.Sexes.Add(new HmedOption("Nam", "Nam"));
        }

        var filters = new HmedFilters(Sexes: new HashSet<string>());
        Assert.Equal(("Giới tính", "0 mục"), Assert.Single(HmedExportText.FilterRows(options, filters, emptyMeansNone: true)));
    }

    private static JsonElement Root => Oracle.Load("hmed-view.oracle.json");

    private static readonly (string Key, Func<HmedFilterOptions, List<HmedOption>> Get)[] Controls =
    [
        ("facilities", o => o.Facilities),
        ("provinces", o => o.Provinces),
        ("communes", o => o.Communes),
        ("sexes", o => o.Sexes),
        ("ages", o => o.Ages),
        ("risks", o => o.Risks),
    ];

    private static JsonNode Options(HmedFilterOptions options) => new JsonObject(Controls.Select(c => KeyValuePair.Create(
        c.Key,
        (JsonNode?)new JsonArray([.. c.Get(options).Select(o => (JsonNode?)new JsonArray(o.Value, o.Label, o.Hint))]))));

    private static JsonNode Rows(IReadOnlyList<(string Label, string Value)> rows) =>
        new JsonArray([.. rows.Select(r => (JsonNode?)new JsonArray(r.Label, r.Value))]);

    private static JsonNode Map(string request, HmedMapView? view, HmedReport report)
    {
        var map = new JsonObject
        {
            ["request"] = request,
            ["province"] = view?.Province ?? request,
            ["status"] = HmedExportText.MapStatus(view, report.Kpi.Managed),
            ["geo"] = view is null || view.ProvinceName.Length == 0
                ? null
                : new JsonObject
                {
                    ["name"] = view.ProvinceName,
                    ["code"] = view.ShapeKey,
                    ["total"] = view.TotalCommunes,
                    ["counts"] = new JsonObject(view.Counts.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))),
                    ["matched"] = view.Matched,
                    ["unmatched"] = view.Unmatched,
                    ["withPatients"] = view.CommunesWithPatients,
                    ["legend"] = new JsonArray([.. view.Legend.Select(l => (JsonNode?)l)]),
                    ["top"] = new JsonArray([.. view.Top.Select(t => (JsonNode?)new JsonArray(t.Name, t.Count))]),
                },
        };
        return map;
    }

    [Fact]
    public void Options_filter_rows_and_map_match_head10()
    {
        var mismatches = new Mismatches("bộ lọc và bản đồ HMED");
        var expectedRuns = Root.GetProperty("runs").EnumerateArray().ToList();
        var runs = Runs().ToList();
        Assert.Equal(expectedRuns.Count, runs.Count);
        var maps = 0;
        foreach (var ((name, merged, run), expected) in runs.Zip(expectedRuns))
        {
            Assert.Equal(run.GetProperty("cutoff").GetString(), expected.GetProperty("cutoff").GetString());
            var prepared = HmedReporter.Prepare(merged.Patients, run.GetProperty("cutoff").GetString(), OracleToday);
            void Check(JsonElement set, JsonElement want, string label)
            {
                var filters = Filters(set);
                var options = HmedView.Options(prepared, filters.Provinces);
                var o = Diff(Node(want.GetProperty("options")), Canon(Options(options)));
                mismatches.Check(o is null, () => $"{name} [{label}] lựa chọn: {o}");
                var r = Diff(Node(want.GetProperty("filterRows")), Canon(Rows(HmedExportText.FilterRows(options, filters))));
                mismatches.Check(r is null, () => $"{name} [{label}] dòng bộ lọc: {r}");
            }

            var reports = run.GetProperty("reports").EnumerateArray().ToList();
            var cases = expected.GetProperty("cases").EnumerateArray().ToList();
            Assert.Equal(reports.Count, cases.Count);
            foreach (var (entry, want) in reports.Zip(cases))
            {
                var set = entry.GetProperty("filter");
                var label = set.GetProperty("name").GetString()!;
                Check(set, want, label);
                var report = HmedReporter.Compute(prepared, Filters(set));
                foreach (var map in want.GetProperty("maps").EnumerateArray())
                {
                    var request = map.GetProperty("request").GetString()!;
                    var actual = Map(request, HmedView.Map(report, request.Length > 0 ? request : null, CommuneShapes.Default), report);
                    var d = Diff(Node(map), Canon(actual));
                    mismatches.Check(d is null, () => $"{name} [{label}] bản đồ '{request}': {d}");
                    maps++;
                }
            }

            foreach (var extra in expected.GetProperty("extra").EnumerateArray())
            {
                var set = extra.GetProperty("filter");
                Check(set, extra, set.GetProperty("name").GetString()!);
            }
        }

        mismatches.AssertNone();
        Assert.True(maps > 500);
    }
}
