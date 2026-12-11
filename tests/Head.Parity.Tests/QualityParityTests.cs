using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Columns;
using Head.Engine.Filters;
using Head.Engine.Quality;
using Head.Engine.Records;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp ngày chốt mặc định, ngữ cảnh ngày chốt và kỳ báo cáo (<c>Ee</c>) và tổng hợp chất lượng dữ liệu (<c>Re</c>) với
/// HEAD 1.0. Mỗi lượt nạp tệp, mỗi bảng nhỏ và mỗi bảng ngẫu nhiên được tổng hợp với 7 ngữ cảnh (oracle/pipeline-probes.cjs,
/// <c>qualityContexts</c>).
/// </summary>
public sealed partial class IntakeParityTests
{
    /// <summary>Ngày hiện tại oracle đã dùng cho ngữ cảnh không có ngày chốt.</summary>
    private static DateOnly Today => Oracle.Date(Root.GetProperty("today"))!.Value;

    /// <summary>Trạng thái trùng lặp giả lập của bảng ngẫu nhiên (Re chỉ đọc các tập này).</summary>
    private static DuplicateState State(JsonElement e) => new(
        e.GetProperty("dupStep").EnumerateArray().ToDictionary(x => x[0].GetInt32(), x => x[1].GetString()!),
        e.GetProperty("cccdSame").EnumerateArray().Select(x => x.GetInt32()).ToHashSet(),
        e.GetProperty("suspectGroups").EnumerateArray().ToDictionary(x => x[0].GetInt32(), x => x[1].GetInt32()));

    private static ReportPeriod Period(JsonElement e)
    {
        int Get(string name, int fallback) => e.TryGetProperty(name, out var v) ? v.GetInt32() : fallback;
        return new ReportPeriod(Get("y1", 0), Get("y2", 0), Get("m1", 1), Get("m2", 12));
    }

    private static JsonObject ShowContext(string name, QualityContext c) => new()
    {
        ["name"] = name,
        ["cutoff"] = Day(c.Cutoff),
        ["lifeCutoff"] = Day(c.LifeCutoff),
        ["cy"] = c.Year,
        ["dlStart"] = Day(c.TransferStart),
        ["dlEnd"] = Day(c.TransferEnd),
    };

    /// <summary>Kết quả <c>Re</c> viết cùng dạng với đối tượng JS (khóa nơi lấy máu là "nơi\u0001năm").</summary>
    private static JsonObject ShowSummary(QualitySummary s)
    {
        var sites = new JsonObject();
        foreach (var site in s.Sites)
        {
            sites[site.Site + (char)1 + site.Year] = site.Count;
        }

        var cq = new JsonObject();
        foreach (var c in s.Communes)
        {
            cq[c.CommuneKey] = Ints([c.Alive, c.NoIdNumber, c.RouteIssue, c.ResidenceUnknown, c.AnyIssue]);
        }

        return new JsonObject
        {
            ["n"] = s.Records,
            ["al"] = s.Alive,
            ["dup"] = Ints(s.Dedup),
            ["conf"] = s.CccdConflict,
            ["suspHtnsg"] = s.SuspectHtnsg,
            ["suspHtnsgGroups"] = s.SuspectHtnsgGroups,
            ["susp"] = s.SuspectFlag,
            ["anyF"] = s.AnyIssue,
            ["alAnyF"] = s.AliveAnyIssue,
            ["miss"] = Ints(s.Missing),
            ["cin"] = s.CccdInvalid,
            ["cpres"] = s.CccdPresent,
            ["lg"] = Ints(s.Logic),
            ["lgT"] = Ints(s.LogicTotal),
            ["lgAny"] = s.LogicAny,
            ["tb"] = s.TbOrAids,
            ["tbc"] = s.TbOrAidsConsent,
            ["sites"] = sites,
            ["dl"] = Ints(s.TransferDelay),
            ["dln"] = s.TransferBase,
            ["cq"] = cq,
        };
    }

    private static void CompareQuality(
        Mismatches miss,
        string where,
        IReadOnlyList<string> columns,
        ColumnMap map,
        IReadOnlyList<CaseRecord> records,
        DuplicateState state,
        JsonElement want)
    {
        var options = Options();
        var aggregator = new QualityAggregator(columns, map, new LogicFlags(columns, map, options.ExportDate, options.CurrentYear));
        foreach (var run in want.EnumerateArray())
        {
            var wantContext = run.GetProperty("context");
            var name = wantContext.GetProperty("name").GetString()!;
            var context = QualityContext.Create(Oracle.Date(wantContext.GetProperty("cutoff")), Period(wantContext.GetProperty("period")), Today);
            var expectedContext = DatesToDays(JsonNode.Parse(wantContext.GetRawText()))!.AsObject();
            expectedContext.Remove("period");
            Check(miss, where + " · " + name, "Ee", Text(ShowContext(name, context)), Text(expectedContext));
            Check(miss, where + " · " + name, "Re",
                Text(ShowSummary(aggregator.Compute(records, context, state))), Text(run.GetProperty("summary")));
        }
    }

    [Fact]
    public void ReportLifeCutoffEdges()
    {
        // Kỳ kết thúc tháng 2 năm nhuận và năm thường; ngày chốt trước cuối kỳ giữ nguyên.
        Assert.Equal(new DateOnly(2024, 2, 29), QualityContext.ReportLifeCutoff(new DateOnly(2024, 6, 1), new ReportPeriod(Y2: 2024, M2: 2)));
        Assert.Equal(new DateOnly(2023, 2, 28), QualityContext.ReportLifeCutoff(new DateOnly(2024, 6, 1), new ReportPeriod(Y2: 2023, M2: 2)));
        Assert.Equal(new DateOnly(2024, 1, 15), QualityContext.ReportLifeCutoff(new DateOnly(2024, 1, 15), new ReportPeriod(Y2: 2024, M2: 12)));
        Assert.Null(QualityContext.ReportLifeCutoff(null, new ReportPeriod(Y2: 2024, M2: 2)));

        // 29/02 lùi một năm thành 28/02, cộng 1 ngày là 01/03.
        Assert.Equal(new DateOnly(2023, 3, 1), QualityContext.PriorYearDate(new DateOnly(2024, 2, 29), 1));
    }
}
