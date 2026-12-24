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
    private void Area(string commune, string code = "1") => session.Database.Settings.Set(WorkBridge.TierSettingKey, new JsonObject
    {
        ["id"] = "XA",
        ["area"] = new JsonObject { ["provinceCode"] = "92", ["provinceName"] = Province, ["communeCode"] = code, ["communeName"] = commune },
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
        foreach (var method in Tt05Bridge.ExportMethods.Where(m => m != "tt05.exportCheck"))
            Assert.Equal("data.forbidden", Refused(() => tt05.BeginExportScoped(method, null, work.CurrentTier())));
        Assert.Equal("data.forbidden", Refused(() => work.Tt05ImportKind(DatasetKinds.Tt05Annual)));

        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
        Assert.Equal("data.forbidden", Refused(() => work.PrepareTt05CommuneImport(SessionScope.For(session).Capture(), [Source("xa/xa-1.xlsx")], false, [])));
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
    public void LockingDropsTheWaitingFile()
    {
        var result = Import("append", "xa/xa-khac.xlsx");
        var pending = result["pending"]!.GetValue<string>();
        session.Lock(LockReason.Manual);
        session.Unlock("mat-khau-thu-nghiem-1");
        Assert.Equal("data.pendingGone", Refused(() => work.Invoke("data.importConfirm", new JsonObject { ["pending"] = pending, ["files"] = new JsonArray(0) })));
    }
}
