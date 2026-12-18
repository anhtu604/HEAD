using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Columns;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Intake;
using Head.Engine.Records;
using Head.Engine.Text;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp bộ lọc và kỳ báo cáo với HEAD 1.0 (oracle/filter-probes.cjs → filters.oracle.json): thứ tự so sánh chuỗi
/// tiếng Việt, danh sách lựa chọn, kỳ mặc định, nhãn kỳ, điều kiện thuộc kỳ và các tập bản ghi sau lọc.
/// </summary>
public sealed partial class IntakeParityTests
{
    private static JsonElement FiltersRoot => Oracle.Load("filters.oracle.json");

    private static int FiltersYear => Oracle.Date(FiltersRoot.GetProperty("today"))!.Value.Year;

    [Fact]
    public void Collation()
    {
        var miss = new Mismatches("rt");
        var collation = FiltersRoot.GetProperty("collation");
        var pool = Names(collation.GetProperty("pool"));
        var sorted = pool.Order(ViCollation.Instance).ToArray();
        Check(miss, "sắp xếp", "thứ tự", Text(Strings(sorted)), Text(collation.GetProperty("sorted")));
        var signs = collation.GetProperty("signs").EnumerateArray().Select(r => r.EnumerateArray().Select(x => x.GetInt32()).ToArray()).ToArray();
        for (var a = 0; a < pool.Length; a++)
        {
            for (var b = 0; b < pool.Length; b++)
            {
                var got = Math.Sign(ViCollation.Instance.Compare(pool[a], pool[b]));
                if (got != signs[a][b])
                {
                    Check(miss, $"\"{pool[a]}\" ~ \"{pool[b]}\"", "dấu", got.ToString(), signs[a][b].ToString());
                }
            }
        }

        miss.AssertNone();
    }

    private static ReportPeriod PeriodOf(JsonElement e)
    {
        int Get(string name, int fallback) => e.TryGetProperty(name, out var v) ? v.GetInt32() : fallback;
        var full = e.TryGetProperty("comparison", out var c) && c.GetString() == "full";
        return new ReportPeriod(Get("y1", 0), Get("y2", 0), Get("m1", 1), Get("m2", 12), full ? PeriodComparison.Full : PeriodComparison.Same);
    }

    private static JsonObject ShowPeriod(ReportPeriod p) => new()
    {
        ["y1"] = p.Y1,
        ["y2"] = p.Y2,
        ["m1"] = p.M1,
        ["m2"] = p.M2,
        ["comparison"] = p.Comparison == PeriodComparison.Full ? "full" : "same",
    };

    [Fact]
    public void PeriodMatcher()
    {
        var miss = new Mismatches("periodMatcher");
        var k = 0;
        foreach (var c in FiltersRoot.GetProperty("matcher").EnumerateArray())
        {
            var month = c.GetProperty("month");
            var match = ReportPeriods.Matcher(PeriodOf(c.GetProperty("period")), Oracle.Date(c.GetProperty("cutoff")), c.GetProperty("annual").GetBoolean())(
                c.GetProperty("year").GetString()!,
                month.ValueKind == JsonValueKind.Null ? null : month.GetInt32(),
                Oracle.Date(c.GetProperty("date")));
            Check(miss, "ca " + k++ + " " + c.GetRawText(), "khớp", match ? "true" : "false", c.GetProperty("match").GetBoolean() ? "true" : "false");
        }

        Assert.True(k >= 4000, $"filters.oracle.json chỉ có {k} ca kỳ báo cáo");
        miss.AssertNone();
    }

    private static IReadOnlySet<string>? SetOf(JsonElement e) =>
        e.ValueKind == JsonValueKind.Null ? null : Names(e).ToHashSet(StringComparer.Ordinal);

    private static JsonObject ShowOptions(IReadOnlyList<CaseRecord> deduped, IReadOnlyList<CaseRecord> raw, ColumnMap map, JsonElement want)
    {
        var o = new JsonObject
        {
            ["province"] = Strings(FilterOptions.Provinces(deduped)),
            ["sex"] = Strings(FilterOptions.Sexes(deduped)),
            ["residence"] = Strings(FilterOptions.Residences(deduped)),
            ["age"] = Strings(FilterOptions.Ages(deduped)),
            ["risk"] = Strings(FilterOptions.Risks(deduped)),
        };
        var cascade = new JsonArray();
        foreach (var c in want.GetProperty("cascade").EnumerateArray())
        {
            var provinces = SetOf(c.GetProperty("provinceSel"));
            var regions = SetOf(c.GetProperty("regionSel"));
            cascade.Add(new JsonObject
            {
                ["provinceSel"] = JsonNode.Parse(c.GetProperty("provinceSel").GetRawText()),
                ["regionSel"] = JsonNode.Parse(c.GetProperty("regionSel").GetRawText()),
                ["regions"] = Strings(FilterOptions.Regions(deduped, provinces)),
                ["communes"] = new JsonArray([.. FilterOptions.Communes(deduped, provinces, regions)
                    .Select(x => (JsonNode?)Strings([x.Key, x.Name, x.Province]))]),
            });
        }

        o["cascade"] = cascade;
        var advanced = new JsonObject();
        foreach (var (key, value) in FilterOptions.Advanced(deduped, raw, map, includeScreening: false))
        {
            advanced[key] = new JsonObject { ["available"] = value.Available, ["values"] = Strings(value.Values) };
        }

        o["advanced"] = advanced;
        return o;
    }

    private static CaseFilter FilterOf(JsonElement selection) =>
        new(selection.EnumerateObject().ToDictionary(p => p.Name, p => (IReadOnlySet<string>)Names(p.Value).ToHashSet(StringComparer.Ordinal)));

    private static void CompareFilters(
        Mismatches miss,
        string where,
        IReadOnlyList<CaseRecord> deduped,
        IReadOnlyList<CaseRecord> raw,
        IReadOnlyList<CaseRecord> secondary,
        ColumnMap map,
        JsonElement want)
    {
        Check(miss, where, "lựa chọn", Text(ShowOptions(deduped, raw, map, want.GetProperty("options"))), Text(want.GetProperty("options")));
        var years = ReportPeriods.DataYears(deduped);
        Check(miss, where, "năm", Text(Ints(years)), Text(want.GetProperty("years")));
        foreach (var d in want.GetProperty("defaults").EnumerateArray())
        {
            var cutoff = Oracle.Date(d.GetProperty("cutoff"));
            Check(miss, where + " · ngày chốt " + Day(cutoff), "kỳ mặc định",
                Text(ShowPeriod(ReportPeriods.Default(years, cutoff, FiltersYear))), Text(d.GetProperty("period")));
        }

        var k = 0;
        foreach (var run in want.GetProperty("runs").EnumerateArray())
        {
            var at = where + " · lượt " + k++;
            var period = PeriodOf(run.GetProperty("period"));
            var cutoff = Oracle.Date(run.GetProperty("cutoff"));
            var labels = new JsonObject
            {
                ["years"] = Strings(ReportPeriods.Years(period, cutoff)),
                ["label"] = ReportPeriods.PeriodLabel(period, cutoff),
                ["months"] = Ints(ReportPeriods.Months(period)),
                ["monthsLabel"] = ReportPeriods.MonthLabel(ReportPeriods.Months(period)),
                ["comparison"] = ReportPeriods.ComparisonLabel(period, cutoff),
                ["partialYear"] = ReportPeriods.PartialCutoffYear(cutoff),
            };
            Check(miss, at, "nhãn kỳ", Text(labels), Text(run.GetProperty("labels")));
            var sets = new FilteredRecords(deduped, raw, secondary, FilterOf(run.GetProperty("selection")), period, cutoff);
            var got = new JsonObject
            {
                ["analysis"] = Ints(sets.Analysis.Select(r => r.Src)),
                ["raw"] = Ints(sets.Raw.Select(r => r.Src)),
                ["bench"] = Ints(sets.Bench.Select(r => r.Src)),
                ["secondary"] = Ints(sets.Secondary.Select(r => r.Src)),
                ["periodNew"] = Ints(sets.PeriodNew.Select(r => r.Src)),
                ["periodDeaths"] = Ints(sets.PeriodDeaths.Select(r => r.Src)),
            };
            Check(miss, at + " " + run.GetProperty("selection").GetRawText(), "tập sau lọc", Text(got), Text(run.GetProperty("sets")));
        }
    }

    [Fact]
    public void FiltersOnFiles()
    {
        var miss = new Mismatches("bộ lọc (tệp giả)");
        var count = 0;
        foreach (var pair in FiltersRoot.GetProperty("files").EnumerateArray())
        {
            var file = pair[0].GetProperty("file").GetString()!;
            var table = SpreadsheetImport.Read(File.ReadAllBytes(Path.Combine(Oracle.OutDirectory(), "filters", file)), file);
            var intake = CaseIntake.Prepare(table, Options());
            CompareFilters(miss, file, intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords, intake.Map, pair[1]);
            count++;
        }

        Assert.True(count >= 2, $"filters.oracle.json chỉ có {count} tệp");
        miss.AssertNone();
    }

    [Fact]
    public void FiltersOnTables()
    {
        var miss = new Mismatches("bộ lọc (bảng ngẫu nhiên)");
        var communes = CommuneLookup.LoadDefault();
        var n = 0;
        foreach (var pair in FiltersRoot.GetProperty("tables").EnumerateArray())
        {
            var input = pair[0];
            var columns = Names(input.GetProperty("columns"));
            var table = Table(columns, input.GetProperty("rows"));
            var srcs = input.GetProperty("srcs").EnumerateArray().Select(x => x.GetInt32()).ToArray();
            var map = ColumnMap.Detect(columns);
            var records = new RecordNormalizer(columns, map, communes).NormalizeAll(table.Rows, srcs);
            var bySrc = records.ToDictionary(r => r.Src);
            IReadOnlyList<CaseRecord> Part(string name) => [.. input.GetProperty(name).EnumerateArray().Select(x => bySrc[x.GetInt32()])];
            CompareFilters(miss, "bảng " + n++, Part("dedupedSrcs"), Part("rawSrcs"), Part("secondarySrcs"), map, pair[1]);
        }

        Assert.True(n >= 20, $"filters.oracle.json chỉ có {n} bảng");
        miss.AssertNone();
    }
}
