using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Tt05;
using Head.Import;
using Head.Security;
using Head.Session;

namespace Head.App.Tests;

/// <summary>G11: màn số liệu Thông tư 05 qua cầu nối: quyền từng tuyến, chưa nạp tệp, báo cáo năm, khóa phiên khi đang tính.</summary>
public sealed partial class Tt05BridgeTests
{
    private void UseTier(string id, string area = "")
    {
        var p = new JsonObject { ["id"] = id };
        if (id == "TINH") p["area"] = new JsonObject { ["provinceCode"] = Tt05Units.CurrentProvince(area)!.Code };
        if (id == "VIEN") p["area"] = new JsonObject { ["institute"] = area };
        work.Invoke("tier.set", p);
    }

    private void ImportAnnual(bool replace, params string[] files)
    {
        work.EnsureCanImport(DatasetKinds.Tt05Annual);
        work.CommitHmedImport(work.PrepareTt05AnnualImport(files.Select(f => Copy("indicators/" + f)).ToList(), replace, work.KnownFiles(DatasetKinds.Tt05Annual)));
    }

    private string Refused(string method, JsonObject p) => Assert.Throws<BridgeException>(() => Run(method, p)).Code;

    private static JsonNode CardOf(JsonNode view, string id) => view["cards"]!.AsArray().Single(c => c!["id"]!.GetValue<string>() == id)!;

    private static JsonObject Q(int year, string period, string? province = null) => new() { ["year"] = year, ["period"] = period, ["province"] = province ?? "" };

    [Fact]
    public void ViewNeedsAFileAndPicksTheLatestQuarter()
    {
        UseTier("TINH", "Hà Tĩnh");
        Assert.Equal("data.missing", Refused("tt05.view", []));
        Import(true, Copy("indicators/tinh-1.xlsx"));
        var view = Run("tt05.view");
        Assert.Equal("Quý 3/2026", view["periodLabel"]!.GetValue<string>());
        Assert.Equal("Hà Tĩnh", view["area"]!.GetValue<string>());

        // Chỉ có TT05: vẫn đủ số; 95 thứ hai ghi rõ cần nguồn nào.
        Assert.All(view["cards"]!.AsArray(), c => Assert.NotNull(c!["figure"]!["value"]));
        Assert.Equal("Cần HIV INFO", view["cascade"]![1]!["figure"]!["reason"]!.GetValue<string>());
        Assert.Contains("Dân số trung bình năm 2025", view["topics"]!.ToJsonString(new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }), StringComparison.Ordinal);
        Assert.Empty(view["options"]!["facilities"]!.AsArray());
        Assert.True(Run("tt05.view", Q(2022, "4"))["empty"]!.GetValue<bool>());
        Assert.Equal("invalid_params", Refused("tt05.view", Q(2026, "7")));

        // Nạp thêm tệp liệt kê: có cơ sở, số của tỉnh không cộng chồng.
        var before = CardOf(view, "4.65")["figure"]!["value"]!.GetValue<double>();
        Import(false, Copy("indicators/tinh-2.xlsx"));
        var again = Run("tt05.view");
        Assert.Equal(before, CardOf(again, "4.65")["figure"]!["value"]!.GetValue<double>());
        var facility = again["options"]!["facilities"]!.AsArray()[0]!.GetValue<string>();
        var one = Run("tt05.view", new JsonObject { ["facility"] = facility });
        Assert.StartsWith(facility, one["area"]!.GetValue<string>());
        Assert.True(CardOf(one, "4.65")["figure"]!["value"]!.GetValue<double>() < before);
        Assert.Equal("Chỉ tính theo tỉnh", one["cascade"]![1]!["figure"]!["reason"]!.GetValue<string>());
    }

    [Fact]
    public void EachTierSeesOnlyItsOwnLevels()
    {
        Import(true, Copy("indicators/toan-quoc-1.xlsx"), Copy("indicators/tinh-2.xlsx"));
        static JsonObject With(JsonObject o, string key, string value) { o[key] = value; return o; }
        JsonObject Compare(string level, string? province = null) => new() { ["metric"] = "4.65", ["level"] = level, ["province"] = province ?? "" };

        // Trung ương: 34 tỉnh, 4 Viện, không có cơ sở.
        var national = Run("tt05.view");
        Assert.Equal(34, national["options"]!["provinces"]!.AsArray().Count);
        Assert.Equal(4, national["options"]!["institutes"]!.AsArray().Count);
        Assert.Empty(Run("tt05.view", Q(2026, "3", "Hà Tĩnh"))["options"]!["facilities"]!.AsArray());
        Assert.Equal("data.forbidden", Refused("tt05.view", With(Q(2026, "3", "Hà Tĩnh"), "facility", "Cơ sở thử")));
        Assert.Equal("data.forbidden", Refused("tt05.compare", Compare("facility", "Hà Tĩnh")));
        Assert.Equal(4, Count(Run("tt05.compare", Compare("institute"))));
        Assert.Equal(34, Count(Run("tt05.compare", Compare("province"))));

        // Viện: chỉ tỉnh được phân công; mở cơ sở khi có tệp liệt kê.
        UseTier("VIEN", "NIHE");
        var mine = Run("tt05.view")["options"]!["provinces"]!.AsArray().Select(p => p!.GetValue<string>()).ToList();
        Assert.Contains("Hà Tĩnh", mine);
        Assert.DoesNotContain("Cần Thơ", mine);
        Assert.Equal(mine.Count, Count(Run("tt05.compare", Compare("province"))));
        Assert.True(Count(Run("tt05.compare", Compare("facility", "Hà Tĩnh"))) > 1);
        Assert.Equal("invalid_params", Refused("tt05.compare", Compare("facility")));
        Assert.Equal("data.forbidden", Refused("tt05.compare", Compare("institute")));
        Assert.Equal("data.forbidden", Refused("tt05.view", Q(2026, "3", "Cần Thơ")));
        Assert.Equal("data.forbidden", Refused("tt05.view", new JsonObject { ["institute"] = "IPHCM" }));

        // Tỉnh: một tỉnh, đến cơ sở.
        UseTier("TINH", "Hà Tĩnh");
        Assert.Equal(["Hà Tĩnh"], Run("tt05.view")["options"]!["provinces"]!.AsArray().Select(p => p!.GetValue<string>()));
        Assert.True(Count(Run("tt05.compare", Compare("facility"))) > 1);
        Assert.Equal("data.forbidden", Refused("tt05.view", Q(2026, "3", "Cần Thơ")));

        // Chỉ số chỉ dùng trong Word không so được trên màn hình.
        Assert.Equal("invalid_params", Refused("tt05.compare", new JsonObject { ["metric"] = "CS-01", ["level"] = "facility" }));

        var province = Head.Engine.Geo.AreaCatalog.Default.Provinces[0];
        work.Invoke("tier.set", new JsonObject { ["id"] = "XA", ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[0].Code } });
        foreach (var method in new[] { "tt05.view", "tt05.compare", "tt05.annual" }) Assert.Equal("data.forbidden", Refused(method, Compare("province")));
        Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportChart", new JsonObject { ["chart"] = "arv.current" }, work.CurrentTier()));

        static int Count(JsonNode r) => r["rows"]!.AsArray().Count + r["small"]!.AsArray().Count + r["missing"]!.AsArray().Count;
    }

    [Fact]
    public void AnnualReportFeedsCoverageAndReportsWrongTotals()
    {
        UseTier("TINH", "Phú Thọ");
        Import(true, Copy("indicators/nam-tinh-cu-1.xlsx"));
        static JsonNode? Coverage(JsonNode v) => v["topics"]![0]!["charts"]!.AsArray().Single(c => c!["id"]!.GetValue<string>() == "harm.coverage")!["lines"]![0]!["points"]![0];
        Assert.Equal("Chưa có số ước tính năm 2024", Coverage(Run("tt05.view", Q(2024, "12")))!["reason"]!.GetValue<string>());
        ImportAnnual(true, "nam-tinh-cu-nam.xlsx");
        var info = session.Database.Datasets.List(DatasetKinds.Tt05Annual).Single();
        Assert.Contains("2024", work.Invoke("data.list", null)!["datasets"]!.AsArray().Single(d => d!["id"]!.GetValue<long>() == info.Id)!["tt05Years"]!.ToJsonString(), StringComparison.Ordinal);
        Assert.Equal(0.25, Coverage(Run("tt05.view", Q(2024, "12")))!["value"]!.GetValue<double>()); // 250 trên 1.000 người, tính tay ở Tt05IndicatorTests

        var files = Run("tt05.annual").AsArray();
        Assert.Equal(6, files.Single()!["sheets"]!.AsArray().Count);
        Assert.All(files.Single()!["sheets"]!.AsArray(), s => Assert.Equal("ok", s!["status"]!.GetValue<string>()));

        // Tệp quý không nạp được vào mục báo cáo năm và ngược lại.
        var wrong = work.PrepareTt05AnnualImport([Copy("indicators/tinh-1.xlsx")], false, []);
        Assert.Empty(wrong.Accepted);
        var swapped = work.PrepareTt05Import([Copy("indicators/tinh-nam.xlsx")], false, [], false);
        Assert.Contains("báo cáo năm Thông tư 05", swapped.Rejected.Single().Reason, StringComparison.Ordinal);

        // Gỡ báo cáo năm: độ bao phủ hết số, không dùng bộ nhớ đệm cũ.
        work.Invoke("data.remove", new JsonObject { ["id"] = info.Id });
        Assert.Null(Coverage(Run("tt05.view", Q(2024, "12")))!["value"]);
    }

    [Fact]
    public void FlaggedNumbersPointToTheFindingAndStayVisible()
    {
        Import(true, Copy("loi/B7-02.xlsx"));
        var id = session.Database.Datasets.Active(DatasetKinds.Tt05)!.Id;
        var province = Run("tt05.overview")["provinces"]![0]!["name"]!.GetValue<string>();
        UseTier("TINH", province);
        var findings = Run("tt05.findings", new JsonObject { ["id"] = id })["findings"]!.AsArray();
        var flags = AllFlags(Run("tt05.view")).ToList();
        Assert.NotEmpty(flags);
        foreach (var flag in flags)
        {
            Assert.Equal(id, flag["file"]!.GetValue<long>());
            Assert.Contains(findings, f => (string?)f!["code"] == (string?)flag["code"] && (string?)f["sheet"] == (string?)flag["sheet"] &&
                (string?)f["period"] == (string?)flag["period"] && (string?)f["unit"] == (string?)flag["unit"]);
        }

        // Tắt quy tắc thì bỏ dấu, số giữ nguyên.
        var before = Values(Run("tt05.view"));
        foreach (var code in flags.Select(f => (string)f["code"]!).Distinct()) Run("tt05.setVisibility", new JsonObject { ["code"] = code, ["visible"] = false });
        var after = Run("tt05.view");
        Assert.DoesNotContain(AllFlags(after), f => flags.Any(x => (string?)x["code"] == (string?)f["code"]));
        Assert.Equal(before, Values(after));

        static string Values(JsonNode v) => string.Join("|", v["cards"]!.AsArray().Select(c => c!["figure"]!["value"]?.ToJsonString()));
        static IEnumerable<JsonObject> AllFlags(JsonNode? n) => n switch
        {
            JsonObject o => o.SelectMany(p => p.Key == "flag" && p.Value is JsonObject f ? [f] : AllFlags(p.Value)),
            JsonArray a => a.SelectMany(x => x is JsonObject o && o.ContainsKey("code") && o.ContainsKey("file") ? [o] : AllFlags(x)),
            _ => [],
        };
    }

    [Fact]
    public void ChartExportCarriesTheSameNumbers()
    {
        UseTier("TINH", "Hà Tĩnh");
        Import(true, Copy("indicators/tinh-1.xlsx"), Copy("indicators/tinh-2.xlsx"));
        var view = Run("tt05.view");
        var file = tt05.BeginExportScoped("tt05.exportChart", new JsonObject { ["chart"] = "arv.load" }, work.CurrentTier()).Build();
        var book = SpreadsheetImport.ReadWorkbook(file.Bytes);
        Assert.Equal("BIỂU ĐỒ THÔNG TƯ 05", book.Sheets[book.SheetNames[0]].Cell(0, 0));
        Assert.StartsWith("Nguồn: Thông tư 05", (string)book.Sheets[book.SheetNames[0]].Cell(1, 0)!);
        var chart = view["topics"]!.AsArray().SelectMany(t => t!["charts"]!.AsArray()).Single(c => c!["id"]!.GetValue<string>() == "arv.load")!;
        var lines = chart["lines"]!.AsArray();
        for (var i = 0; i < lines.Count; i++)
        for (var q = 0; q < 5; q++)
            Assert.Equal(lines[i]!["points"]![q]!["value"]?.GetValue<double>(), (double?)book.Sheets[book.SheetNames[1]].Cell(3 + q, i + 1));

        var goals = SpreadsheetImport.ReadWorkbook(tt05.BeginExportScoped("tt05.exportChart", new JsonObject { ["chart"] = "cascade" }, work.CurrentTier()).Build().Bytes);
        for (var i = 0; i < 3; i++)
            Assert.Equal(view["cascade"]![i]!["figure"]!["value"]?.GetValue<double>(), (double?)goals.Sheets[goals.SheetNames[1]].Cell(3 + i, 1));

        var request = new JsonObject { ["chart"] = "compare", ["metric"] = "CS-06", ["level"] = "facility" };
        var ranking = Run("tt05.compare", request);
        var made = SpreadsheetImport.ReadWorkbook(tt05.BeginExportScoped("tt05.exportChart", request, work.CurrentTier()).Build().Bytes);
        var sheet = made.Sheets[made.SheetNames[1]];
        var first = ranking["rows"]!.AsArray().Concat(ranking["small"]!.AsArray()).First()!;
        Assert.Equal(first["name"]!.GetValue<string>(), sheet.Cell(3, 0));
        Assert.Equal(first["figure"]!["value"]!.GetValue<double>(), sheet.Cell(3, 1));
        Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportChart", new JsonObject { ["chart"] = "khong-co" }, work.CurrentTier()).Build());
    }

    [Fact]
    public async Task LockWhileReadingDropsTheResultAndTheCache()
    {
        Import(true, Copy("indicators/toan-quoc-1.xlsx"));
        var (_, compute) = tt05.BeginScoped("tt05.view", null, work.CurrentTier());
        using var started = new ManualResetEventSlim();
        SessionScope.For(session).BeforeReadForTesting = reader =>
        {
            started.Set();
            reader.Revoked.WaitHandle.WaitOne(TimeSpan.FromSeconds(20));
        };
        var token = TestContext.Current.CancellationToken;
        var task = Task.Run(compute, token);
        Assert.True(started.Wait(TimeSpan.FromSeconds(20), token));
        session.Lock(LockReason.Manual);
        Assert.Equal(UnlockOutcome.Success, session.Unlock("mat-khau-thu-nghiem-1").Outcome);
        Assert.Equal("locked", (await Assert.ThrowsAsync<BridgeException>(() => task)).Code);
        SessionScope.For(session).BeforeReadForTesting = null;
        Assert.False(tt05.HasModel);

        Run("tt05.view");
        Assert.True(tt05.HasModel);
        var (_, view) = tt05.BeginScoped("tt05.view", null, work.CurrentTier());
        var (_, export) = tt05.BeginExportScoped("tt05.exportChart", new JsonObject { ["chart"] = "arv.current" }, work.CurrentTier());
        session.Lock(LockReason.Manual);
        Assert.False(tt05.HasModel);
        Assert.Throws<BridgeException>(() => view());
        Assert.Throws<BridgeException>(() => export());
    }
}
