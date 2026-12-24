using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Tt05;
using Head.Import;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>G10b: nạp tệp Thông tư 05 của tài khoản xã, kiểm địa bàn, chặn tệp sai tuyến, hai tệp cùng quý. Tên xã và số đều giả.</summary>
public sealed class Tt05CommuneBridgeTests : IDisposable
{
    private const string Commune = "Xã Giả Định", Province = "Thành phố Cần Thơ";
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-tt05xa-");
    private readonly Clock clock = new();
    private readonly SessionManager session;
    private readonly WorkBridge work;
    private readonly Tt05Bridge tt05;

    public Tt05CommuneBridgeTests()
    {
        session = new SessionManager(dir.FullName, "2.1.0-test", kdf: new KdfParameters(8 * 1024, 1));
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        work = new WorkBridge(session, dir.FullName, clock);
        tt05 = new Tt05Bridge(session, clock);
        Area(Commune);
    }

    public void Dispose()
    {
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = new(2026, 12, 21, 2, 0, 0, TimeSpan.Zero);

        public override DateTimeOffset GetUtcNow() => Now;
    }

    // Tên xã giả không có trong danh mục nên ghi thẳng cài đặt, không qua tier.set.
    private void Area(string commune, string code = "1", string provinceCode = "92", string province = Province) => session.Database.Settings.Set(WorkBridge.TierSettingKey, new JsonObject
    {
        ["id"] = "XA",
        ["area"] = new JsonObject { ["provinceCode"] = provinceCode, ["provinceName"] = province, ["communeCode"] = code, ["communeName"] = commune },
    }.ToJsonString(), clock.Now);

    private static string Source(string name)
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(d.FullName, "Head.slnx"))) d = d.Parent!;
        return Path.Combine(d.FullName, "oracle", "out", "tt05", name);
    }

    private JsonNode Import(string mode, params string[] files)
    {
        var scope = SessionScope.For(session);
        var kind = work.Tt05ImportKind(DatasetKinds.Tt05);
        return SessionCoordinator.PrepareImport(scope, scope.Capture(), kind, mode == "replace", work.KnownFiles(kind),
            () => [.. files.Select(f => Source(f))], work, new AnalysisBridge(session, clock), work.CurrentTier()?.Id == "TW")()!;
    }

    private JsonNode Run(string method, JsonNode? p = null)
    {
        var (_, compute) = tt05.BeginScoped(method, p, work.CurrentTier());
        return compute()!;
    }

    private static int Count(JsonNode result, string key) => result[key]?.AsArray().Count ?? 0;

    private static string Reason(JsonNode result) => Assert.Single(result["rejected"]!.AsArray())!["reason"]!.GetValue<string>();

    private static string Refused(Action act) => Assert.Throws<BridgeException>(act).Code;

    [Fact]
    public void MatchingFileIsStoredAndChecked()
    {
        var result = Import("replace", "xa/xa-2.xlsx");
        var saved = Assert.Single(result["accepted"]!.AsArray())!;
        Assert.Equal((DatasetKinds.Tt05Commune, Commune, 0), (saved["kind"]!.GetValue<string>(), saved["tt05Commune"]!.GetValue<string>(), Count(result, "questions")));

        var overview = Run("tt05.overview");
        Assert.Equal((Commune, Province), (overview["commune"]!.GetValue<string>(), overview["province"]!.GetValue<string>()));
        Assert.Equal(["Quý 1 - Năm 2026", "Quý 2 - Năm 2026", "Quý 3 - Năm 2026"], overview["periods"]!.AsArray().Select(p => p!.GetValue<string>()));
        Assert.Equal(["Trạm Y tế Giả Định", "Bệnh viện Giả 01"], overview["facilities"]!.AsArray().Select(p => p!.GetValue<string>()));

        var id = saved["id"]!.GetValue<long>();
        var found = Run("tt05.findings", new JsonObject { ["id"] = id });
        Assert.Contains(Tt05Communes.NoEarlyDiagnosis, found["notices"]!.AsArray().Select(n => n!.GetValue<string>()));
        Assert.Equal(Enumerable.Range(1, 8).Select(i => "Bảng " + i), found["sheets"]!.AsArray().Select(s => s!["name"]!.GetValue<string>()));
        Assert.All(found["findings"]!.AsArray(), f => Assert.NotEqual("Bảng 9", f!["sheet"]!.GetValue<string>()));
        Assert.All(found["findings"]!.AsArray(), f => Assert.NotEqual("", f!["title"]!.GetValue<string>()));
        Assert.Contains(found["findings"]!.AsArray(), f => f!["code"]!.GetValue<string>() == "XA-02");

        var (_, build) = tt05.BeginExportScoped("tt05.exportCheck", new JsonObject { ["id"] = id }, work.CurrentTier());
        Assert.Equal(9, SpreadsheetImport.ReadWorkbook(build().Bytes).SheetNames.Count);

        Assert.Equal(["XA-01", "XA-02"], Run("tt05.rules").AsArray().Select(r => r!["code"]!.GetValue<string>()).Where(c => c.StartsWith("XA", StringComparison.Ordinal)));
        // Ngưỡng của máy cũng dùng ở tuyến xã, chữ dành cho xã giữ nguyên.
        Run("tt05.setThresholds", new JsonObject { ["values"] = new JsonObject { ["B2-08"] = 2.5m } });
        Assert.True(Run("tt05.thresholds")["rows"]!.AsArray().Single(r => r!["code"]!.GetValue<string>() == "B2-08")!["changed"]!.GetValue<bool>());
        Assert.Contains("2,5%", Run("tt05.rules").AsArray().Single(r => r!["code"]!.GetValue<string>() == "B2-08")!["checks"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Contains("đã chỉnh, khác mặc định", Column(5), StringComparer.Ordinal);
        IEnumerable<string?> Column(int c)
        {
            var sheet = SpreadsheetImport.ReadWorkbook(tt05.BeginExportScoped("tt05.exportCheck", new JsonObject { ["id"] = id }, work.CurrentTier()).Build().Bytes).Sheet("Kết quả kiểm tra")!;
            return Enumerable.Range(0, sheet.Range!.Value.EndRow + 1).Select(i => sheet.Cell(i, c) as string);
        }


        Run("tt05.setVisibility", new JsonObject { ["code"] = "XA-01", ["visible"] = false });
        Assert.False(Run("tt05.rules").AsArray().Single(r => r!["code"]!.GetValue<string>() == "XA-01")!["visible"]!.GetValue<bool>());
    }

    [Fact]
    public void AnotherCommuneIsNeverStoredWithoutConfirmation()
    {
        var result = Import("append", "xa/xa-khac.xlsx", "xa/xa-1.xlsx");
        Assert.Equal((1, 1, 0), (Count(result, "accepted"), Count(result, "questions"), Count(result, "rejected")));
        var question = result["questions"]![0]!;
        Assert.Equal("different", question["kind"]!.GetValue<string>());
        Assert.Contains("Xã Giả Đinh", question["reason"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Contains($"{Commune}, {Province}", question["reason"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Single(Run("tt05.overview")["files"]!.AsArray());

        // Bỏ: không lưu gì, và không xác nhận lại được.
        var pending = result["pending"]!.GetValue<string>();
        work.Invoke("data.importCancel", new JsonObject { ["pending"] = pending });
        Assert.Equal("data.pendingGone", Refused(() => work.Invoke("data.importConfirm", new JsonObject { ["pending"] = pending, ["files"] = new JsonArray(0) })));
        Assert.Single(Run("tt05.overview")["files"]!.AsArray());
    }

    [Fact]
    public void ConfirmedFileIsStoredForTheCurrentArea()
    {
        JsonObject Confirm(JsonNode r, params int[] files) => new() { ["pending"] = r["pending"]!.GetValue<string>(), ["files"] = new JsonArray([.. files.Select(i => (JsonNode)i)]) };
        var result = Import("replace", "xa/xa-khac.xlsx");
        Assert.Equal("invalid_params", Refused(() => work.Invoke("data.importConfirm", Confirm(result, 1))));
        Assert.Equal(1, Count(work.Invoke("data.importConfirm", Confirm(result, 0))!, "accepted"));
        Assert.Single(Run("tt05.overview")["files"]!.AsArray());

        // Hết hạn, khóa phiên hoặc đổi địa bàn trong lúc chờ thì phải chọn lại tệp.
        Area(Commune, "2");
        result = Import("append", "xa/xa-khac.xlsx");
        Area(Commune, "3");
        Assert.Equal("tier.area", Refused(() => work.Invoke("data.importConfirm", Confirm(result, 0))));
        result = Import("append", "xa/xa-khac.xlsx");
        clock.Now += TimeSpan.FromDays(1);
        Assert.Equal("data.pendingGone", Refused(() => work.Invoke("data.importConfirm", Confirm(result, 0))));
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
    }

    [Fact]
    public void FilesOfAnotherAreaDoNotTakePart()
    {
        Import("append", "xa/xa-1.xlsx");
        Area(Commune, "2");
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
        Area(Commune);
        Assert.Single(Run("tt05.overview")["files"]!.AsArray());
    }

    [Fact]
    public void FilesOfTheWrongTierAreRefused()
    {
        var province = Reason(Import("replace", "tw.xlsx"));
        Assert.Contains("tỉnh", province, StringComparison.Ordinal);
        Assert.Contains("tài khoản xã", province, StringComparison.Ordinal);
        Assert.Empty(work.KnownFiles(DatasetKinds.Tt05Commune));

        foreach (var tier in new[] { "TINH", "VIEN", "TW" })
        {
            work.Invoke("tier.set", new JsonObject { ["id"] = tier, ["area"] = new JsonObject { ["provinceCode"] = "92", ["institute"] = "IPHCM" } });
            var reason = Reason(Import("replace", "xa/xa-2.xlsx"));
            Assert.Contains(Commune, reason, StringComparison.Ordinal);
            Assert.Contains("tài khoản tỉnh", reason, StringComparison.Ordinal);
            Assert.Empty(work.KnownFiles(DatasetKinds.Tt05));
        }
    }

    [Fact]
    public void CommuneFilesDoNotReachOtherTiersAndOtherCommandsStayClosed()
    {
        Import("replace", "xa/xa-2.xlsx");
        foreach (var method in new[] { "tt05.view", "tt05.compare", "tt05.merges", "tt05.sources", "tt05.annual", "tt05.goals", "tt05.estimates" })
            Assert.Equal("data.forbidden", Refused(() => Run(method)));
        foreach (var method in Tt05Bridge.ExportMethods.Where(m => m is not ("tt05.exportCheck" or "tt05.exportCommune")))
            Assert.Equal("data.forbidden", Refused(() => tt05.BeginExportScoped(method, null, work.CurrentTier())));
        Assert.Equal("data.forbidden", Refused(() => work.Tt05ImportKind(DatasetKinds.Tt05Annual)));

        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
        Assert.ThrowsAny<BridgeException>(() => Run("tt05.commune"));
        Assert.Equal("data.forbidden", Refused(() => tt05.BeginExportScoped("tt05.exportCommune", new JsonObject { ["period"] = "Quý 2 - Năm 2026" }, work.CurrentTier())));
        Assert.Equal("data.forbidden", Refused(() => work.PrepareTt05CommuneImport(SessionScope.For(session).Capture(), [Source("xa/xa-1.xlsx")], false, [])));
    }

    [Fact]
    public void CommuneOverviewAndFindingsUseTheSavedThresholdAndReportADamagedOne()
    {
        var req = new JsonObject { ["id"] = Import("replace", "xa/xa-2.xlsx")["accepted"]![0]!["id"]!.GetValue<long>() };
        int Review() => Run("tt05.overview")["review"]!.GetValue<int>();
        JsonArray Found() => Run("tt05.findings", req.DeepClone())["findings"]!.AsArray();
        int Places() => Found().Where(f => f!["level"]!.GetValue<string>() != "T").Select(f => (f!["code"]!.ToString(), f["sheet"]?.ToString(), f["period"]?.ToString(), f["unit"]?.ToString())).Distinct().Count();
        var (review, places) = (Review(), Places());
        Assert.Equal(places, review);

        Run("tt05.setThresholds", new JsonObject { ["values"] = new JsonObject { ["B2-08"] = 0.1m, ["K-01"] = 0.1m } });
        Assert.True(Places() > places);
        Assert.Equal(Places(), Review());

        session.Database.Settings.Set(Tt05Bridge.ThresholdsKey, """{"B2-08":{"percent":0}}""", clock.Now);
        Assert.Equal((review, places), (Review(), Places()));
        const string problem = "Ngưỡng đã lưu của B2-08 không hợp lệ. HEAD đang dùng ngưỡng mặc định cho quy tắc này.";
        Assert.Contains(problem, Run("tt05.findings", req.DeepClone())["notices"]!.AsArray().Select(n => n!.GetValue<string>()));
        var excel = tt05.BeginExportScoped("tt05.exportCheck", req.DeepClone(), work.CurrentTier()).Build().Bytes;
        Assert.Contains(problem, Assert.IsType<string>(Head.Import.SpreadsheetImport.ReadWorkbook(excel).Sheet("Kết quả kiểm tra")!.Cell(1, 0)), StringComparison.Ordinal);
    }

    [Fact]
    public void WordReportUsesTheChosenQuarterAndRefusesWhatItCannotAnswer()
    {
        ExportFile Export(string? period) => tt05.BeginExportScoped("tt05.exportCommune", period is null ? null : new JsonObject { ["period"] = period }, work.CurrentTier()).Build();
        Assert.Equal("data.missing", Refused(() => Export("Quý 2 - Năm 2026")));
        Import("append", "xa/xa-2.xlsx");
        var file = Export("Quý 2 - Năm 2026");
        Assert.Equal(("tt05Commune", "Xa_Gia_Dinh_quy_2_2026.docx", false), (file.Kind, file.FileName, file.Identified));
        Assert.Equal("PK", System.Text.Encoding.ASCII.GetString(file.Bytes, 0, 2));
        Assert.Equal("invalid_params", Refused(() => Export(null)));
        // Quý chưa có thì từ chối, không lấy quý khác thay vào.
        Assert.Equal("data.missing", Refused(() => Export("Quý 4 - Năm 2026")));

        // Tệp khác số chưa chọn thì không xuất.
        Import("append", "xa/xa-1-khac-so.xlsx");
        Assert.Contains("Chưa chọn tệp", Assert.Throws<BridgeException>(() => Export("Quý 2 - Năm 2026")).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void AQuarterWithOnlyBlankTablesIsNotExported()
    {
        Import("append", "xa/xa-quy-trong.xlsx");
        ExportFile Export(string period) => tt05.BeginExportScoped("tt05.exportCommune", new JsonObject { ["period"] = period }, work.CurrentTier()).Build();
        var refused = Assert.Throws<BridgeException>(() => Export("Quý 3 - Năm 2026"));
        Assert.Equal(("data.missing", "Tệp để trống mọi bảng của Quý 3/2026, chưa có gì để báo cáo."), (refused.Code, refused.Message));
        Assert.Equal("Xa_Gia_Dinh_quy_2_2026.docx", Export("Quý 2 - Năm 2026").FileName);
    }

    [Fact]
    public void BothKindsOfFileCountOnceAndDifferentNumbersAreAsked()
    {
        Import("append", "xa/xa-1.xlsx", "xa/xa-2.xlsx");
        Assert.Empty(Run("tt05.overview")["choices"]!.AsArray());

        var third = Import("append", "xa/xa-1-khac-so.xlsx")["accepted"]![0]!["id"]!.GetValue<long>();
        var choice = Assert.Single(Run("tt05.overview")["choices"]!.AsArray())!;
        Assert.Equal(("Quý 2 - Năm 2026", 3), (choice["period"]!.GetValue<string>(), choice["files"]!.AsArray().Count));
        Assert.Null(choice["chosen"]);
        Assert.Contains(Run("tt05.findings", new JsonObject { ["id"] = third })["notices"]!.AsArray(), n => n!.GetValue<string>().Contains("chưa chọn tệp", StringComparison.Ordinal));

        Assert.Equal("invalid_params", Refused(() => Run("tt05.chooseFile", new JsonObject { ["period"] = "Quý 4 - Năm 2026", ["id"] = third })));
        Assert.Equal("invalid_params", Refused(() => Run("tt05.chooseFile", new JsonObject { ["period"] = "Quý 2 - Năm 2026", ["id"] = 999 })));
        Run("tt05.chooseFile", new JsonObject { ["period"] = "Quý 2 - Năm 2026", ["id"] = third });
        Assert.Equal(third, Run("tt05.overview")["choices"]![0]!["chosen"]!.GetValue<long>());

        // Gỡ tệp đang chọn: hai tệp còn lại cùng số, không còn gì để hỏi.
        work.Invoke("data.remove", new JsonObject { ["id"] = third });
        Assert.Empty(Run("tt05.overview")["choices"]!.AsArray());
    }

    [Fact]
    public void ReplacingOrRemovingFilesLeavesOtherCommunesAlone()
    {
        Import("append", "xa/xa-2.xlsx");
        Area(Commune, "2");
        Import("append", "xa/xa-1.xlsx");
        Import("replace", "xa/xa-trang-thai.xlsx");
        Assert.Equal("xa-trang-thai.xlsx", Assert.Single(Run("tt05.overview")["files"]!.AsArray())!["fileName"]!.GetValue<string>());
        work.Invoke("data.removeAll", new JsonObject { ["kind"] = "tt05" });
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
        Area(Commune);
        Assert.Equal("xa-2.xlsx", Assert.Single(Run("tt05.overview")["files"]!.AsArray())!["fileName"]!.GetValue<string>());
        // Dòng số liệu còn đủ, không chỉ còn thông tin tệp.
        Assert.Equal("Quý 3/2026", Run("tt05.commune")["label"]!.GetValue<string>());
        var listed = work.Invoke("data.list", null)!["datasets"]!.AsArray().Single(d => d!["active"]!.GetValue<bool>())!;
        Assert.Equal(("92/1", "Quý 3/2026"), (listed["tt05Area"]!.GetValue<string>(), listed["tt05Period"]!.GetValue<string>()));
    }

    [Fact]
    public void SameCommuneCodeInAnotherProvinceIsAnotherCommune()
    {
        Import("append", "xa/xa-2.xlsx");
        Area(Commune, "1", "01", "Thành phố Hà Nội");
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
        Import("append", "xa/xa-1.xlsx");
        Import("replace", "xa/xa-trang-thai.xlsx");
        Assert.Equal("xa-trang-thai.xlsx", Assert.Single(Run("tt05.overview")["files"]!.AsArray())!["fileName"]!.GetValue<string>());
        work.Invoke("data.removeAll", new JsonObject { ["kind"] = "tt05" });
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
        Area(Commune);
        Assert.Equal("xa-2.xlsx", Assert.Single(Run("tt05.overview")["files"]!.AsArray())!["fileName"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("2", "92", Province)]
    [InlineData("1", "01", "Thành phố Hà Nội")]
    public void RemovingAFileOfAnotherCommuneIsRefused(string code, string provinceCode, string province)
    {
        Import("append", "xa/xa-2.xlsx");
        var id = Assert.Single(Run("tt05.overview")["files"]!.AsArray())!["id"]!.GetValue<long>();
        Area(Commune, code, provinceCode, province);
        Assert.Equal("data.forbidden", Refused(() => work.Invoke("data.remove", new JsonObject { ["id"] = id })));
        Area(Commune);
        Assert.Equal(id, Assert.Single(Run("tt05.overview")["files"]!.AsArray())!["id"]!.GetValue<long>());
        work.Invoke("data.remove", new JsonObject { ["id"] = id });
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
    }

    [Fact]
    public void ScreenAndCardReadTheSameNumbers()
    {
        Assert.Equal("data.missing", Refused(() => Run("tt05.commune")));
        Assert.Null(Run("tt05.overview")["latest"]);
        Import("append", "xa/xa-trang-thai.xlsx");
        var overview = Run("tt05.overview");
        var latest = Run("tt05.commune");
        Assert.Equal("Quý 3/2026", latest["label"]!.GetValue<string>());
        Assert.Equal(latest["summary"]!.GetValue<string>(), overview["latest"]!["summary"]!.GetValue<string>());
        Assert.Equal(1, overview["files"]![0]!["units"]!.GetValue<int>());
        Assert.Equal("2 bảng có số khác 0, 6 bảng ghi 0", Run("tt05.commune", new JsonObject { ["period"] = "Quý 2 - Năm 2026" })["summary"]!.GetValue<string>());

        // Tắt quy tắc thì số chỗ cần xem lại cũng bớt.
        var before = overview["review"]!.GetValue<int>();
        Run("tt05.setVisibility", new JsonObject { ["code"] = "XA-01", ["visible"] = false });
        Assert.True(Run("tt05.overview")["review"]!.GetValue<int>() < before);
    }

    [Fact]
    public void ChoiceShowsWhenEachFileWasLoadedAndWhatDiffers()
    {
        Import("append", "xa/xa-2.xlsx");
        clock.Now += TimeSpan.FromHours(1);
        var later = Import("append", "xa/xa-1-khac-so.xlsx")["accepted"]![0]!["id"]!.GetValue<long>();
        var choice = Assert.Single(Run("tt05.overview")["choices"]!.AsArray())!;
        var files = choice["files"]!.AsArray();
        Assert.Equal([false, true], files.Select(f => f!["newest"]!.GetValue<bool>()));
        Assert.Equal([true, false], files.Select(f => f!["units"]!.GetValue<bool>()));
        Assert.True(string.CompareOrdinal(files[0]!["importedAt"]!.GetValue<string>(), files[1]!["importedAt"]!.GetValue<string>()) < 0);
        Assert.Equal(["60", "61"], choice["differences"]![0]!["values"]!.AsArray().Select(v => v!.GetValue<string>()));
        Assert.Null(choice["chosen"]);

        // Không tự chọn tệp nạp sau: quý này chưa có số cho đến khi người dùng chọn.
        var period = new JsonObject { ["period"] = "Quý 2 - Năm 2026" };
        Assert.True(Run("tt05.commune", period.DeepClone())["open"]!.GetValue<bool>());
        Run("tt05.chooseFile", new JsonObject { ["period"] = "Quý 2 - Năm 2026", ["id"] = later });
        var view = Run("tt05.commune", period.DeepClone());
        Assert.Equal(61, view["cards"]!.AsArray().Single(c => c!["id"]!.GetValue<string>() == "media")!["value"]!.GetValue<double>());
        Assert.Empty(view["units"]!.AsArray());
    }

    [Fact]
    public void FilesLoadedTogetherHaveNoLaterOne()
    {
        Import("append", "xa/xa-2.xlsx");
        Import("append", "xa/xa-1-khac-so.xlsx");
        var choice = Assert.Single(Run("tt05.overview")["choices"]!.AsArray())!;
        Assert.All(choice["files"]!.AsArray(), f => Assert.False(f!["newest"]!.GetValue<bool>()));
    }

    [Fact]
    public void LockingDropsTheWaitingFile()
    {
        var result = Import("append", "xa/xa-khac.xlsx");
        var pending = result["pending"]!.GetValue<string>();
        session.Lock(LockReason.Manual);
        session.Unlock("mat-khau-thu-nghiem-1");
        Assert.Equal("data.pendingGone", Refused(() => work.Invoke("data.importConfirm", new JsonObject { ["pending"] = pending, ["files"] = new JsonArray(0) })));
    }
}
