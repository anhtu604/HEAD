using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Domain.Js;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp tổng hợp dịch tễ và KPI với HEAD 1.0 (oracle/epi-probes.cjs → epi.oracle.json): <c>mn</c>, <c>Kn</c> trên dữ
/// liệu phân tích, dữ liệu so sánh, theo tháng và đến cùng ngày, <c>kn</c>, <c>reportKpiNotes</c>. Thứ tự khóa của các
/// mục theo năm, xã… được so như đối tượng JS.
/// </summary>
public sealed partial class IntakeParityTests
{
    private static JsonElement EpiRoot => Oracle.Load("epi.oracle.json");

    private static JsonObject ShowCounts(JsObject<int> counts)
    {
        var o = new JsonObject();
        foreach (var (k, v) in counts)
        {
            o[k] = v;
        }

        return o;
    }

    private static JsonObject ShowNested(JsObject<JsObject<int>> counts)
    {
        var o = new JsonObject();
        foreach (var (k, v) in counts)
        {
            o[k] = ShowCounts(v);
        }

        return o;
    }

    private static JsonObject ShowArrays(JsObject<int[]> counts)
    {
        var o = new JsonObject();
        foreach (var (k, v) in counts)
        {
            o[k] = Ints(v);
        }

        return o;
    }

    /// <summary>Kết quả <c>Kn</c> cùng dạng với đối tượng JS.</summary>
    private static JsonObject ShowEpi(EpiAggregate a)
    {
        var o = new JsonObject
        {
            ["t"] = a.Total,
            ["a"] = a.Alive,
            ["d"] = a.Dead,
            ["unknown"] = a.UnknownDeath,
            ["missingDx"] = a.MissingDx,
            ["artUnknown"] = a.ArtUnknown,
            ["missingArvStart"] = a.MissingArvStart,
            ["connected"] = a.Connected,
            ["unm"] = a.Unmapped,
            ["C"] = ShowArrays(a.Communes),
            ["R"] = ShowArrays(a.Regions),
            ["P"] = ShowArrays(a.Provinces),
            ["ny"] = ShowCounts(a.NewCases),
            ["dy"] = ShowCounts(a.Deaths),
            ["nyC"] = ShowNested(a.NewByCommune),
            ["nyP"] = ShowNested(a.NewByProvince),
            ["sx"] = ShowNested(a.NewBySex),
            ["ag"] = ShowNested(a.NewByAge),
            ["rt"] = ShowNested(a.NewByRoute),
            ["rk"] = ShowNested(a.NewByRisk),
            ["het"] = ShowCounts(a.NewHeterosexual),
            ["msm"] = ShowCounts(a.NewMsm),
            ["da"] = ShowNested(a.DeathsByAge),
            ["py"] = ShowCounts(a.AlivePyramid),
            ["eth"] = ShowCounts(a.AliveEthnicity),
            ["ar"] = ShowCounts(a.AliveRisk),
            ["dr"] = ShowCounts(a.DeadRisk),
            ["dc"] = ShowCounts(a.DeathCauses),
            ["art"] = a.OnArt,
            ["cas"] = Ints(a.Cascade),
            ["casY"] = ShowArrays(a.CascadeByYear),
            ["xn"] = Ints(a.RecentTesting),
        };
        if (a.Dedup is not null)
        {
            o["dup"] = Ints(a.Dedup);
            o["raw"] = a.Raw;
            o["sec"] = a.Secondary;
            o["secTotal"] = a.SecondaryTotal;
        }

        return o;
    }

    private static JsonObject ShowKpi(Kpi k) => new()
    {
        ["total"] = k.Total,
        ["alive"] = k.Alive,
        ["dead"] = k.Dead,
        ["unknown"] = k.UnknownDeath,
        ["missingDx"] = k.MissingDx,
        ["artUnknown"] = k.ArtUnknown,
        ["ratio"] = k.Ratio,
        ["ncomm"] = k.Communes,
        ["unmapped"] = k.Unmapped,
        ["dup"] = new JsonObject { ["t"] = k.Dedup.Total, ["CCCD"] = k.Dedup.Cccd, ["CMND"] = k.Dedup.Cmnd, ["XNKD"] = k.Dedup.Xnkd },
        ["raw"] = k.Raw,
        ["artN"] = k.OnArt,
        ["connected"] = k.Connected,
        ["missingArvStart"] = k.MissingArvStart,
        ["artPct"] = k.ArtPercent,
    };

    /// <summary>Bảng báo cáo cùng dạng với đối tượng JS <c>{ title, headers, rows }</c>.</summary>
    private static JsonArray ShowReports(IEnumerable<ReportTable> tables) =>
    [
        .. tables.Select(t => (JsonNode)new JsonObject
        {
            ["title"] = t.Title,
            ["headers"] = Strings(t.Headers),
            ["rows"] = new JsonArray([.. t.Rows.Select(r => (JsonNode)new JsonArray([.. r.Select(c => c.Number is { } n
                ? (n == Math.Floor(n) && Math.Abs(n) < 1e15 ? JsonValue.Create((long)n) : JsonValue.Create(n))
                : (JsonNode?)JsonValue.Create(c.Text))]))]),
        }),
    ];

    private static JsonObject ShowPopulation(PopulationEstimate p) => new()
    {
        ["ps"] = Strings(p.Provinces),
        ["k"] = p.Key,
        ["def"] = (long)p.Default,
        ["miss"] = Strings(p.Missing),
        ["ov"] = p.Overridden,
        ["val"] = (long)p.Value,
    };

    private static void CompareEpi(
        Mismatches miss,
        string where,
        IReadOnlyList<string> columns,
        ColumnMap map,
        IReadOnlyList<CaseRecord> deduped,
        IReadOnlyList<CaseRecord> raw,
        IReadOnlyList<CaseRecord> secondary,
        DuplicateState state,
        JsonElement want,
        DuplicateDetails? details = null)
    {
        details ??= new DuplicateDetails(new Dictionary<int, int>(), new Dictionary<int, CccdConflict>(), new Dictionary<int, SuspectGroup>());
        var today = Oracle.Date(EpiRoot.GetProperty("today"))!.Value;
        var exportDate = Oracle.Date(EpiRoot.GetProperty("exportDate"))!.Value;
        var flags = new LogicFlags(columns, map, exportDate, today.Year);
        var quality = new QualityAggregator(columns, map, flags);
        var k = 0;
        foreach (var run in want.EnumerateArray())
        {
            var at = where + " · lượt " + k++;
            // Tuyến: bản dựng theo tuyến, phạm vi tuyến và phạm vi so sánh áp vào bộ lọc (Hn).
            var tier = TierOf(run.GetProperty("tier"));
            var vien = TierScope.InstituteVariant(tier, run.GetProperty("vien").GetBoolean());
            var epi = new EpiAggregator(columns, map, vien);
            var cutoff = Oracle.Date(run.GetProperty("cutoff"));
            var records = tier is null
                ? new FilteredRecords(deduped, raw, secondary, FilterOf(run.GetProperty("selection")), PeriodOf(run.GetProperty("period")), cutoff)
                : new FilteredRecords(deduped, raw, secondary, FilterOf(run.GetProperty("selection")), PeriodOf(run.GetProperty("period")), cutoff,
                    r => TierScope.InScope(r, tier), r => TierScope.InBenchScope(r, tier));
            var summary = AnalysisSummary.Compute(records, epi, quality, state, secondary.Count, today, withBench: true);
            Check(miss, at, "A", Text(ShowEpi(summary.Epi)), Text(run.GetProperty("A")));
            Check(miss, at, "kpi", Text(ShowKpi(summary.Kpi)), Text(run.GetProperty("kpi")));
            Check(miss, at, "ghi chú", summary.Kpi.Notes(), run.GetProperty("notes").GetString()!);
            Check(miss, at, "so sánh", Text(ShowEpi(summary.Bench!)), Text(run.GetProperty("bench")));
            Check(miss, at, "theo tháng", Text(ShowEpi(epi.Compute(records.Analysis, summary.Context, monthly: true))), Text(run.GetProperty("monthly")));
            var same = cutoff is null ? null : ShowEpi(epi.Compute(records.Analysis, summary.Context, monthly: true, exportSameDay: true));
            Check(miss, at, "đến cùng ngày", Text(same), Text(run.GetProperty("same")));

            // Dân số (zzPopVal) và 19 bảng báo cáo (ci, pi).
            var selection = run.GetProperty("selection");
            IReadOnlySet<string>? provinces = selection.TryGetProperty(FilterKeys.Province, out var sel) && sel.ValueKind == JsonValueKind.Array
                ? Names(sel).ToHashSet(StringComparer.Ordinal)
                : null;
            var overrides = run.GetProperty("popOverride").EnumerateObject().ToDictionary(p => p.Name, p => p.Value.GetDouble());
            var population = Population.Estimate(
                Population.Provinces(provinces, tier is null ? deduped : [.. deduped.Where(r => TierScope.InScope(r, tier))]), overrides);
            Check(miss, at, "dân số", Text(ShowPopulation(population)), Text(run.GetProperty("population")));
            var instituteRows = CompareTier(miss, at, run, tier, vien, deduped, records.LifeCutoff, summary);
            var context = EpiReportContext.Create(PeriodOf(run.GetProperty("period")), cutoff, vien, map, population.Value, instituteRows);
            var reportState = new ReportTables.QualityReportState(run.GetProperty("secKeep").GetBoolean(), run.GetProperty("unmerged").GetInt32());
            var reports = run.GetProperty("reports");
            Check(miss, at, "bảng 1–12", Text(ShowReports(ReportTables.Epidemic(summary.Epi, context))), Text(reports.GetProperty("epi")));
            Check(miss, at, "bảng 13–19", Text(ShowReports(ReportTables.Quality(summary, map, ReportTables.RegionsByCommune(raw), reportState))),
                Text(reports.GetProperty("q")));
            CompareMap(miss, at, run, records, deduped, quality, state, today);
            // LECH-22: epi.oracle.json ghi mã băm bảng HEAD 1.0 (TW không có cột Mã BN); so khớp oracle bằng cờ legacy và kiểm riêng LECH-22 ở dưới.
            var legacyIdentified = tier?.Id != TierIds.Central && (tier?.Config?.AllowIdentified ?? true);
            CompareLists(miss, at, run, records, quality, summary.Context, state, details, legacyIdentified);
            CompareIssues(miss, at, run, records, summary.Quality, quality, state, tier?.Config?.Thresholds);

            // Số liệu báo cáo NĐ30 (sau tab Vấn đề, như oracle).
            var (kvpn, _) = Kvpn.Build(TierScope.Compare(tier, vien), records.LifeCutoff, KvpnInputsOf(run), summary.Bench);
            CompareNd30(miss, at, run, new Nd30Inputs(
                records, summary, quality, state, tier, map, context, population, kvpn, ReportTables.RegionsByCommune(raw), reportState,
                PhcrOf(run.GetProperty("phcrState")), Nd30Sources[(k - 1) % Nd30Sources.Length], [], today));

            // Biểu đồ xuất Excel và slide biểu đồ của trình chiếu.
            CompareCharts(miss, at, run, new ChartInputs(
                summary.Epi, summary.Bench, records, tier, vien, TierScope.Compare(tier, vien), kvpn, context, map));

            // Số liệu trang HTML nhúng và phần kiểm tra định danh (các lượt có trường embed).
            CompareEmbed(miss, at, run, records, raw, epi, quality, state, summary.Context, map, tier, vien, kvpn, today);
        }
    }

    [Fact]
    public void Lech22_CentralTierQualityTablesIncludePatientCode()
    {
        // LECH-22: bảng xuất chất lượng ở tuyến Trung ương (TW) có cột "Mã BN", trong khi tuyến Viện (VIEN) không có.
        var table = new Head.Domain.Tables.ImportedTable(
            "Sheet1",
            ["Mã bệnh nhân", "Họ và tên", "Năm sinh", "Giới tính", "Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ", "Số CCCD"],
            [
                new Head.Domain.Tables.ImportedRow(["BN001", "Nguyễn Văn Một", "1990", "Nam", "Thành phố Hồ Chí Minh", "Phường Sài Gòn", "05/03/2024", "123"], null),
                new Head.Domain.Tables.ImportedRow(["BN002", "Trần Thị Hai", "1992", "Nữ", "Thành phố Hồ Chí Minh", "Phường Sài Gòn", "10/06/2024", "079192000002"], null),
                new Head.Domain.Tables.ImportedRow(["BN003", "Trần Thị Hai", "1992", "Nữ", "Thành phố Hồ Chí Minh", "Phường Sài Gòn", "10/06/2024", "079192000002"], null),
            ]);
        var exportDate = new DateOnly(2026, 12, 17);
        var intake = CaseIntake.Prepare(table, new IntakeOptions(exportDate, 2026));
        var state = DuplicateState.From(intake);
        var details = DuplicateDetails.From(intake);
        var flags = new LogicFlags(intake.Columns, intake.Map, exportDate, 2026);
        var quality = new QualityAggregator(intake.Columns, intake.Map, flags);
        var period = new ReportPeriod(2024, 2026, 1, 12, PeriodComparison.Full);
        var records = new FilteredRecords(
            intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords,
            new CaseFilter(new Dictionary<string, IReadOnlySet<string>>()), period, exportDate);
        var ctx = QualityContext.Create(records.Cutoff, records.Period, exportDate);
        var dupItem = quality.ListItems(ctx, state).First(i => i.Id == "dup");
        var dupRows = QualityAggregator.Select(dupItem, records, ctx, state);
        Assert.NotEmpty(dupRows);

        var tw = new Tier(TierIds.Central, new TierArea());
        var vien = new Tier(TierIds.Institute, new TierArea(Institute: "IPHCM"));
        var twTable = quality.Table(dupItem, dupRows, state, details, identified: tw.Config!.AllowIdentified);
        var vienTable = quality.Table(dupItem, dupRows, state, details, identified: vien.Config!.AllowIdentified);

        Assert.True(twTable.PatientCode);
        Assert.Contains("Mã BN", twTable.Headers);
        Assert.False(vienTable.PatientCode);
        Assert.DoesNotContain("Mã BN", vienTable.Headers);
    }

    [Fact]
    public void KpiNumberFormat()
    {
        foreach (var pair in EpiRoot.GetProperty("numbers").EnumerateArray())
        {
            Assert.Equal(pair[1].GetString(), Kpi.Number(pair[0].GetInt64()));
        }
    }

    [Fact]
    public void EpiOnFiles()
    {
        var miss = new Mismatches("Kn, kn (tệp giả)");
        var today = Oracle.Date(EpiRoot.GetProperty("today"))!.Value;
        var exportDate = Oracle.Date(EpiRoot.GetProperty("exportDate"))!.Value;
        var count = 0;
        foreach (var pair in EpiRoot.GetProperty("files").EnumerateArray())
        {
            var file = pair[0].GetProperty("file").GetString()!;
            var table = SpreadsheetImport.Read(File.ReadAllBytes(Path.Combine(Oracle.OutDirectory(), "epi", file)), file);
            var intake = CaseIntake.Prepare(table, new IntakeOptions(exportDate, today.Year));
            CompareEpi(miss, file, table.Columns, intake.Map, intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords,
                DuplicateState.From(intake), pair[1], DuplicateDetails.From(intake));
            CompareIssueRuns(miss, file, table.Columns, intake.Map, intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords,
                DuplicateState.From(intake), pair[2]);
            count++;
        }

        Assert.True(count >= 2, $"epi.oracle.json chỉ có {count} tệp");
        miss.AssertNone();
    }

    [Fact]
    public void EpiOnTables()
    {
        var miss = new Mismatches("Kn, kn (bảng ngẫu nhiên)");
        var today = Oracle.Date(EpiRoot.GetProperty("today"))!.Value;
        var exportDate = Oracle.Date(EpiRoot.GetProperty("exportDate"))!.Value;
        var communes = CommuneLookup.LoadDefault();
        var n = 0;
        foreach (var pair in EpiRoot.GetProperty("tables").EnumerateArray())
        {
            var input = pair[0];
            var columns = Names(input.GetProperty("columns"));
            var table = Table(columns, input.GetProperty("rows"));
            var srcs = input.GetProperty("srcs").EnumerateArray().Select(x => x.GetInt32()).ToArray();
            var map = ColumnMap.Detect(columns);
            var records = new RecordNormalizer(columns, map, communes).NormalizeAll(table.Rows, srcs);
            var flags = new LogicFlags(columns, map, exportDate, today.Year);
            foreach (var r in records)
            {
                r.Flags = flags.Evaluate(r);
            }

            var bySrc = records.ToDictionary(r => r.Src);
            IReadOnlyList<CaseRecord> Part(string name) => [.. input.GetProperty(name).EnumerateArray().Select(x => bySrc[x.GetInt32()])];
            CompareEpi(miss, "bảng " + n++, columns, map, Part("dedupedSrcs"), Part("rawSrcs"), Part("secondarySrcs"),
                State(input.GetProperty("state")), pair[1]);
            CompareIssueRuns(miss, "bảng " + (n - 1), columns, map, Part("dedupedSrcs"), Part("rawSrcs"), Part("secondarySrcs"),
                State(input.GetProperty("state")), pair[2]);
        }

        Assert.True(n >= 20, $"epi.oracle.json chỉ có {n} bảng");
        miss.AssertNone();
    }
}
