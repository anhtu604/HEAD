using System.Text;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Geo;
using Head.Security;
using Head.Session;

namespace Head.App.Tests;

public sealed class ColumnMappingTests : IDisposable
{
    private const string Password = "mat-khau-thu-d13-1";
    private readonly DirectoryInfo directory = Directory.CreateTempSubdirectory("head-d13-");
    private readonly Clock clock = new();
    private readonly SessionManager session;
    private readonly SessionScope scope;
    private readonly WorkBridge work;
    private readonly AnalysisBridge analysis;

    public ColumnMappingTests()
    {
        session = new SessionManager(directory.FullName, "2.0.3-test", clock: clock, kdf: new KdfParameters(8192, 1));
        session.CreateAccount("Tài khoản thử", Password, withRecovery: false);
        scope = SessionScope.For(session);
        work = new WorkBridge(session, directory.FullName, clock);
        analysis = new AnalysisBridge(session, clock);
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
    }

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 18, 1, 0, 0, TimeSpan.Zero);
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private string Sample(string dateHeader, bool reorder = false, bool extra = false, bool original = false, int year = 2025, bool unfamiliarProvince = false)
    {
        var path = Path.Combine(directory.FullName, "mau-d13.csv");
        var area = AreaCatalog.Default.FindProvince("79")!;
        var random = new Random(20261218);
        var headers = new List<string> { unfamiliarProvince ? "Địa bàn thử" : "Tỉnh HT", "Xã HT", dateHeader, "Giới tính", "Năm sinh" };
        if (extra) headers.Add("Cột giả thêm");
        if (original) headers.Add("Ngày XNKĐ");
        var rows = Enumerable.Range(0, 5).Select(i =>
        {
            var cells = new List<string> { area.Name, area.Communes[i].Name, $"12/03/{year}", "Nữ", (1970 + random.Next(20)).ToString() };
            if (extra) cells.Add("Mẫu");
            if (original) cells.Add("12/03/2024");
            if (reorder) cells.Reverse();
            return string.Join(',', cells);
        }).ToArray();
        if (reorder) headers.Reverse();
        File.WriteAllLines(path, new[] { string.Join(',', headers) }.Concat(rows), new UTF8Encoding(true));
        File.SetLastWriteTimeUtc(path, new DateTime(2026, 12, 17, 23, 0, 0, DateTimeKind.Utc));
        return path;
    }

    private JsonObject Import(string path) => (JsonObject)work.BeginHivImport(scope.Capture(), path, analysis)()!;
    private JsonNode Run(string method = "analysis.run", JsonNode? request = null) =>
        analysis.Begin(method, request ?? new JsonObject(), work.CurrentTier())()!;
    private static JsonObject Pair(string column, string field = "dx") => new() { ["column"] = column, ["field"] = field };
    private static JsonObject Request(JsonObject pending, JsonArray manual, bool allow = false, bool save = true) => new()
    {
        ["pending"] = pending["pending"]!.DeepClone(),
        ["manual"] = manual, ["save"] = save, ["allowMissingDx"] = allow,
    };

    private JsonObject Map(JsonObject request) => (JsonObject)work.PrepareMapped(scope.Capture(), request, analysis)()!;

    [Fact]
    public void LECH40_MappedImportMatchesRecognizedHeaderAndReusesUnorderedSignature()
    {
        var original = Import(Sample("Ngày XNKĐ", extra: true));
        Assert.Null(original["needsMapping"]);
        var expected = Run();
        var pending = Import(Sample("Ngày lấy mẫu KĐ"));
        Assert.True(pending["needsMapping"]!.GetValue<bool>());
        Assert.Equal("dx", Assert.Single(pending["missing"]!.AsArray())!.GetValue<string>());
        Assert.Equal(original["dataset"]!["id"]!.GetValue<long>(), session.Database.Datasets.Active(DatasetKinds.HivInfo)!.Id);

        var result = Map(Request(pending, new JsonArray(Pair("Ngày lấy mẫu KĐ"))));
        Assert.Equal(1, result["appliedManual"]!.GetValue<int>());
        var actual = Run();
        Assert.True(JsonNode.DeepEquals(expected["epi"], actual["epi"]));
        Assert.Equal("{\"count\":1}", Assert.Single(session.Database.Audit.RecentByKind("dataset.columnsMapped")).Detail);

        var reused = Import(Sample("Ngày lấy mẫu KĐ", reorder: true, year: 2026));
        Assert.True(reused["reusedMapping"]!.GetValue<bool>());
        Assert.Contains(2026, Run()["dataYears"]!.AsArray().Select(y => y!.GetValue<int>()));
        Assert.True(Import(Sample("Ngày lấy mẫu KĐ", extra: true))["needsMapping"]!.GetValue<bool>());
    }

    [Fact]
    public void LECH40_AllowMissingDateMatchesOldIntake()
    {
        var path = Sample("Cột lạ");
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        var expected = Run();
        var pending = Import(path);
        Map(Request(pending, [], allow: true));
        var actual = Run();
        Assert.True(JsonNode.DeepEquals(expected["epi"], actual["epi"]));
        Assert.True(JsonNode.DeepEquals(expected["quality"], actual["quality"]));
    }

    [Theory]
    [InlineData("duplicateColumn")]
    [InlineData("duplicateField")]
    [InlineData("missingColumn")]
    [InlineData("missingRequired")]
    [InlineData("overwrite")]
    public void RejectsInvalidMappings(string problem)
    {
        var pending = Import(Sample("Ngày lấy mẫu KĐ", extra: true));
        var manual = problem switch
        {
            "duplicateColumn" => new JsonArray(Pair("Ngày lấy mẫu KĐ"), Pair("Ngày lấy mẫu KĐ", "death")),
            "duplicateField" => new JsonArray(Pair("Ngày lấy mẫu KĐ"), Pair("Cột giả thêm")),
            "missingColumn" => new JsonArray(Pair("Không có cột")),
            "overwrite" => new JsonArray(Pair("Ngày lấy mẫu KĐ"), Pair("Cột giả thêm", "province")),
            _ => new JsonArray(),
        };
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => Map(Request(pending, manual))).Code);
        Assert.Null(session.Database.Datasets.Active(DatasetKinds.HivInfo));
    }

    [Theory]
    [InlineData("timeout")]
    [InlineData("lock")]
    [InlineData("cancel")]
    public void PendingFileExpiresOrIsRemoved(string reason)
    {
        var pending = Import(Sample("Ngày lấy mẫu KĐ"));
        if (reason == "timeout") clock.Now += TimeSpan.FromMinutes(16);
        else if (reason == "cancel") work.Invoke("data.importCancel", new JsonObject { ["pending"] = pending["pending"]!.DeepClone() });
        else
        {
            session.Lock(LockReason.Idle);
            session.Unlock(Password);
        }

        Assert.Equal("data.pendingGone", Assert.Throws<BridgeException>(() =>
            Map(Request(pending, new JsonArray(Pair("Ngày lấy mẫu KĐ"))))).Code);
    }

    [Fact]
    public void SetColumnsChangesAnalysisAndSurvivesLockWithoutChangingRawTable()
    {
        Import(Sample("Ngày lấy mẫu KĐ", original: true));
        var info = session.Database.Datasets.Active(DatasetKinds.HivInfo)!;
        var original = session.Database.Datasets.Load(info);
        Assert.Contains(2024, Run()["dataYears"]!.AsArray().Select(y => y!.GetValue<int>()));
        work.Invoke("data.setColumns", new JsonObject
        {
            ["id"] = info.Id, ["manual"] = new JsonArray(Pair("Ngày lấy mẫu KĐ")), ["save"] = true,
        });
        var updated = session.Database.Datasets.Active(DatasetKinds.HivInfo)!;
        var raw = session.Database.Datasets.Load(updated);
        Assert.Equal(original.Columns, raw.Columns);
        Assert.Equal(original.Rows.SelectMany(r => r.Values), raw.Rows.SelectMany(r => r.Values));
        var temp = Head.Engine.Columns.ManualColumns.Apply(raw, WorkBridge.StoredManual(updated.ColumnMap));
        Assert.Contains("Ngày XNKĐ (gốc)", temp.Columns);
        Assert.Contains(2025, Run()["dataYears"]!.AsArray().Select(y => y!.GetValue<int>()));
        session.Lock(LockReason.Idle);
        session.Unlock(Password);
        Assert.Contains(2025, Run()["dataYears"]!.AsArray().Select(y => y!.GetValue<int>()));
    }

    [Theory]
    [InlineData("analysis.run", "epi")]
    [InlineData("analysis.reports", "tables")]
    [InlineData("analysis.tt07", "sections")]
    [InlineData("analysis.issues", "phcr")]
    public void ColdReadMatchesDirectImportThroughAnalysisReportsTt07AndPhcr(string method, string key)
    {
        var query = new JsonObject { ["tt07Period"] = new JsonObject { ["kind"] = "year", ["year"] = 2025 } };
        Import(Sample("Ngày XNKĐ"));
        var expected = Run(method, query)[key]?.DeepClone();
        Assert.NotNull(expected);
        var pending = Import(Sample("Ngày lấy mẫu KĐ", unfamiliarProvince: true));
        Map(Request(pending, new JsonArray(Pair("Ngày lấy mẫu KĐ"), Pair("Địa bàn thử", "province"))));
        analysis.Forget();
        var reads = 0;
        scope.BeforeReadForTesting = _ => reads++;
        Assert.True(JsonNode.DeepEquals(expected, Run(method, query)[key]));
        Assert.True(reads > 0);
    }

    [Fact]
    public void SavedMappingsEvictLeastRecentlyUsedAndRemovalKeepsDatasetMapping()
    {
        var pending = Import(Sample("Ngày lấy mẫu KĐ"));
        Map(Request(pending, new JsonArray(Pair("Ngày lấy mẫu KĐ"))));
        var key = WorkBridge.Signature(session.Database.Datasets.Active(DatasetKinds.HivInfo)!.Columns);
        var value = session.Database.Settings.Get("import.columnMap." + key)!;
        for (var i = 0; i < 49; i++)
        {
            clock.Now = clock.Now.AddMinutes(1);
            session.Database.Settings.Set($"import.columnMap.{i:x16}", value, clock.Now);
        }

        clock.Now = clock.Now.AddMinutes(1);
        Assert.True(Import(Sample("Ngày lấy mẫu KĐ"))["reusedMapping"]!.GetValue<bool>());
        clock.Now = clock.Now.AddMinutes(1);
        var other = Import(Sample("Ngày lấy mẫu KĐ", extra: true));
        Map(Request(other, new JsonArray(Pair("Ngày lấy mẫu KĐ"))));
        var saved = work.Invoke("columns.saved.list", null)!.AsArray();
        Assert.Equal(50, saved.Count);
        Assert.DoesNotContain(saved, entry => entry!["id"]!.GetValue<string>() == "0000000000000000");
        Assert.Contains(saved, entry => entry!["id"]!.GetValue<string>() == key);

        var active = session.Database.Datasets.Active(DatasetKinds.HivInfo)!;
        work.Invoke("columns.saved.remove", new JsonObject { ["id"] = WorkBridge.Signature(active.Columns) });
        analysis.Forget();
        Assert.Contains(2025, Run()["dataYears"]!.AsArray().Select(y => y!.GetValue<int>()));
    }

    [Fact]
    public async Task D01BackgroundReaderAppliesManualAfterReadingOriginalHeaders()
    {
        var pending = Import(Sample("Ngày lấy mẫu KĐ", unfamiliarProvince: true));
        Map(Request(pending, new JsonArray(Pair("Ngày lấy mẫu KĐ"), Pair("Địa bàn thử", "province"))));
        analysis.Forget();
        var token = scope.Capture();
        var info = session.Database.Datasets.Active(DatasetKinds.HivInfo)!;
        var raw = scope.Read(token, reader => reader.Datasets.ReadTable(info, reader.Revoked));
        Assert.Contains("Địa bàn thử", raw.Columns);
        Assert.Contains("Ngày lấy mẫu KĐ", raw.Columns);
        var load = analysis.HivLoader(session.Database, token, work.CurrentTier(), new DateOnly(2026, 12, 18));
        var result = await Task.Run(load, TestContext.Current.CancellationToken);
        Assert.Equal("Tỉnh HT", result.Intake.Map.Province);
        Assert.Equal("Ngày XNKĐ", result.Intake.Map.Dx);
    }

    [Fact]
    public void TwLinkLoadsManualFromColdDataset()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(root.FullName, "Head.slnx"))) root = root.Parent!;
        var path = Path.Combine(root.FullName, "oracle", "out", "linkage", "HMED_HoChiMinh_GhepNoi_T11.xlsx");
        work.CommitHmedImport(work.PrepareHmedImport([path], true, work.HmedKnownFiles()));
        var link = new LinkBridge(session, analysis, new HmedBridge(session, clock), clock);
        Import(Sample("Ngày XNKĐ"));
        var expected = link.Begin("link.run", new JsonObject(), work.CurrentTier())()!;
        var pending = Import(Sample("Ngày lấy mẫu KĐ", unfamiliarProvince: true));
        Map(Request(pending, new JsonArray(Pair("Ngày lấy mẫu KĐ"), Pair("Địa bàn thử", "province"))));
        analysis.Forget();
        link.Forget();
        var actual = link.Begin("link.run", new JsonObject(), work.CurrentTier())()!;
        Assert.True(JsonNode.DeepEquals(expected["combined"], actual["combined"]));
        Assert.Equal(expected["dataCutoff"]?.ToString(), actual["dataCutoff"]?.ToString());
    }

    [Fact]
    public void Tt07ExportLoadsManualFromColdDataset()
    {
        var query = new JsonObject { ["format"] = "xlsx", ["tt07Period"] = new JsonObject { ["kind"] = "year", ["year"] = 2025 } };
        Import(Sample("Ngày XNKĐ"));
        var expected = analysis.BeginExport("analysis.exportTt07", query, work.CurrentTier())();
        var pending = Import(Sample("Ngày lấy mẫu KĐ", unfamiliarProvince: true));
        Map(Request(pending, new JsonArray(Pair("Ngày lấy mẫu KĐ"), Pair("Địa bàn thử", "province"))));
        analysis.Forget();
        var actual = analysis.BeginExport("analysis.exportTt07", query, work.CurrentTier())();
        Assert.Equal(expected.Bytes, actual.Bytes);
    }

    public void Dispose()
    {
        session.Dispose();
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        directory.Delete(recursive: true);
    }
}
