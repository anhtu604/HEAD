using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Tt05;
using Head.Export.Xlsx;
using Head.Import;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>
/// G03 của kế hoạch 2.1.0: nạp tệp TT05 vào CSDL mã hóa (thay, thêm, bỏ tệp trùng, từ chối tệp không phải "Xuất theo biểu"),
/// gộp nhiều tệp (tệp nạp sau thắng), kết quả kiểm tra, ghép cơ sở, xuất tệp kết quả kiểm tra, chặn tuyến không dùng TT05, và
/// dừng khi phiên khóa giữa lúc nạp. Dùng các tệp giả của <c>oracle/make-synth-tt05.cjs</c>.
/// </summary>
public sealed class Tt05BridgeTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private static readonly DateTimeOffset Now = new(2026, 12, 21, 2, 0, 0, TimeSpan.Zero);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-tt05-");
    private readonly SessionManager session;
    private readonly WorkBridge work;
    private readonly Tt05Bridge tt05;

    public Tt05BridgeTests()
    {
        session = new SessionManager(dir.FullName, "2.1.0-test", kdf: Fast);
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        work = new WorkBridge(session, dir.FullName, new FixedClock(Now));
        tt05 = new Tt05Bridge(session, new FixedClock(Now));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
    }

    public void Dispose()
    {
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private static string Source(string name)
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
        {
            if (File.Exists(Path.Combine(d.FullName, "Head.slnx")))
            {
                var path = Path.Combine(d.FullName, "oracle", "out", "tt05", name);
                return File.Exists(path)
                    ? path
                    : throw new InvalidOperationException($"Thiếu {path}. Chạy 'node oracle/make-synth-tt05.cjs' ở thư mục gốc repo trước.");
            }
        }

        throw new InvalidOperationException("Không tìm thấy thư mục gốc repo.");
    }

    private string Copy(string name, string? asName = null)
    {
        var path = Path.Combine(dir.FullName, asName ?? Path.GetFileName(name));
        File.Copy(Source(name), path, overwrite: true);
        File.SetLastWriteTimeUtc(path, new DateTime(2026, 12, 20, 3, 0, 0, DateTimeKind.Utc));
        return path;
    }

    private JsonObject Import(bool replace, params string[] paths)
    {
        work.EnsureCanImport(DatasetKinds.Tt05);
        var national = work.EnsureTt05Tier() == "TW";
        return work.CommitHmedImport(work.PrepareTt05Import(paths, replace, work.KnownFiles(DatasetKinds.Tt05), national));
    }

    private JsonNode Run(string method, JsonNode? p = null)
    {
        var (_, compute) = tt05.BeginScoped(method, p, work.CurrentTier());
        return compute()!;
    }

    private static string[] Names(JsonNode? list, string field) => list!.AsArray().Select(n => n![field]!.GetValue<string>()).ToArray();


    private const string ProvinceFile = "tinh-01.xlsx";
    private const string ListingFile = "tinh-01-lietke.xlsx";

    private static string[] Keys(IEnumerable<Tt05Finding> findings) =>
        findings.Select(f => $"{f.Code}|{f.Sheet}|{f.Period}|{f.Unit}|{string.Join(",", f.Cells)}").ToArray();

    private static HashSet<string> Codes(JsonNode findings) =>
        findings["findings"]!.AsArray().Select(f => f!["code"]!.GetValue<string>()).ToHashSet();

    [Fact]
    public void ImportKeepsOneDatasetPerFileSkipsDuplicatesAndRejectsOtherFiles()
    {
        var other = Path.Combine(dir.FullName, "tong_hop.xlsx");
        File.WriteAllBytes(other, XlsxWriter.Write([new XlsxSheet("Phụ lục 4", [new XlsxCell?[] { "STT", "Chỉ tiêu" }])]));
        var first = Import(replace: true, Copy(ProvinceFile), Copy("tw.xlsx"), other);
        Assert.Equal([ProvinceFile, "tw.xlsx"], Names(first["accepted"], "fileName"));
        Assert.Equal(["tong_hop.xlsx"], Names(first["rejected"], "name"));
        Assert.Contains("Xuất theo biểu", first["rejected"]![0]!["reason"]!.GetValue<string>(), StringComparison.Ordinal);

        var again = Import(replace: false, Copy("tw.xlsx", "tw-ban-sao.xlsx"), Copy(ListingFile));
        Assert.Equal([ListingFile], Names(again["accepted"], "fileName"));
        Assert.Equal(["tw-ban-sao.xlsx"], Names(again["skipped"], "name"));

        var active = session.Database.Datasets.List(DatasetKinds.Tt05).Where(d => d.Active).ToList();
        Assert.Equal(3, active.Count);
        var summary = JsonNode.Parse(active.Single(d => d.FileName == ListingFile).ColumnMap!)!;
        Assert.True(summary["facilities"]!.GetValue<bool>());
        Assert.Equal(9, summary["readableSheets"]!.GetValue<int>());
        Assert.True(summary["findings"]!["L"]!.GetValue<int>() > 0);
        Assert.Equal(34, JsonNode.Parse(active.Single(d => d.FileName == "tw.xlsx").ColumnMap!)!["units"]!.GetValue<int>());

        // Đọc lại từ CSDL cho đúng kết quả đọc thẳng tệp.
        var stored = WorkBridge.Tt05WorkbookOf(session.Database.Datasets.LoadDocuments(active.Single(d => d.FileName == "tw.xlsx").Id));
        var direct = Tt05Parser.Parse(SpreadsheetImport.ReadWorkbook(File.ReadAllBytes(Source("tw.xlsx"))));
        Assert.Equal(Keys(Tt05Checker.Check(direct)), Keys(Tt05Checker.Check(stored)));
        Assert.Empty(Tt05Checker.CrossCheck(stored, direct));
        Assert.Equal(
            direct.Sheets.Select(s => s.Blocks.Sum(b => b.Rows.Count)),
            stored.Sheets.Select(s => s.Blocks.Sum(b => b.Rows.Count)));

        var replaced = Import(replace: true, Copy("vien-gia.xlsx"));
        Assert.Single(replaced["accepted"]!.AsArray());
        Assert.Single(session.Database.Datasets.List(DatasetKinds.Tt05), d => d.Active);
    }

    [Fact]
    public void OverviewCombinesFilesAndLaterFileWins()
    {
        Import(replace: true, Copy("tw.xlsx"), Copy(ProvinceFile), Copy("loi/C-01.xlsx", "tinh-sua.xlsx"));
        var overview = Run("tt05.overview");
        Assert.Equal(["Quý 1 - Năm 2026", "Quý 2 - Năm 2026", "Quý 3 - Năm 2026"], overview["periods"]!.AsArray().Select(n => n!.GetValue<string>()));
        Assert.Equal(34, overview["provinces"]!.AsArray().Count);
        Assert.Equal(3, overview["files"]!.AsArray().Count);
        Assert.Equal("0.2", overview["rulesVersion"]!.GetValue<string>());

        var conflicts = overview["conflicts"]!.AsArray();
        Assert.Equal(3, conflicts.Count);
        Assert.All(conflicts, c =>
        {
            Assert.Equal("Thành phố Hà Nội", c!["unit"]!.GetValue<string>());
            Assert.Equal("tinh-sua.xlsx", c["usedFile"]!.GetValue<string>());
            Assert.Equal(3, c["files"]!.AsArray().Count);
        });
        Assert.Contains(conflicts, c => !c!["sameValues"]!.GetValue<bool>());
    }

    [Fact]
    public void CompareUsesSelectedFileCoordinatesOnScreenAndInExcel()
    {
        Import(true, Copy("tw.xlsx"), Copy("loi/C-01.xlsx"));
        var files = Run("tt05.overview")["files"]!;
        var request = new JsonObject { ["id"] = files[1]!["id"]!.GetValue<long>() };
        Assert.DoesNotContain("C-01", Codes(Run("tt05.findings", request)));
        request["compareId"] = files[0]!["id"]!.GetValue<long>();
        var finding = Assert.Single(Run("tt05.findings", request)["findings"]!.AsArray());
        Assert.Equal("C-01", finding!["code"]!.GetValue<string>());
        Assert.Equal("C10", finding["cells"]![0]!.GetValue<string>());
        var (_, build) = tt05.BeginExportScoped("tt05.exportCheck", request, work.CurrentTier());
        var summary = SpreadsheetImport.ReadWorkbook(build().Bytes).Sheet("Kết quả kiểm tra")!;
        Assert.Contains("tw.xlsx", Assert.IsType<string>(summary.Cell(0, 0)), StringComparison.Ordinal);
        Assert.Equal("C-01", summary.Cell(3, 0));
        Assert.Equal("C10", summary.Cell(3, 5));
        request["compareId"] = request["id"]!.DeepClone();
        Assert.Throws<BridgeException>(() => Run("tt05.findings", request));
        request["compareId"] = -1L;
        Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportCheck", request, work.CurrentTier()));
    }

    [Theory]
    [InlineData("TW", 1)]
    [InlineData("TINH", 0)]
    public void NationalCheckUsesTierForImportOverviewFindingsAndExport(string tier, int expected)
    {
        if (tier == "TINH")
        {
            work.Invoke("tier.set", new JsonObject
            {
                ["id"] = tier,
                ["area"] = new JsonObject { ["provinceCode"] = AreaCatalog.Default.Provinces[0].Code },
            });
        }
        Import(true, Copy("loi/B4-10.xlsx"));
        var active = session.Database.Datasets.List(DatasetKinds.Tt05).Single(d => d.Active);
        Assert.Equal(expected, JsonNode.Parse(active.ColumnMap!)!["findings"]!["T"]!.GetValue<int>());
        Assert.Equal(expected, Run("tt05.overview")["files"]![0]!["findings"]!["T"]!.GetValue<int>());
        var request = new JsonObject { ["id"] = active.Id };
        var result = Run("tt05.findings", request);
        Assert.Equal(expected, result["findings"]!.AsArray().Count);
        Assert.Equal(expected == 1, Codes(result).Contains("B4-10"));
        var (_, build) = tt05.BeginExportScoped("tt05.exportCheck", request, work.CurrentTier());
        var summary = SpreadsheetImport.ReadWorkbook(build().Bytes).Sheet("Kết quả kiểm tra")!;
        Assert.Equal(expected == 1 ? "B4-10" : "Không có phát hiện nào.", summary.Cell(3, 0));
    }

    [Fact]
    public void FindingsMergesAndExport()
    {
        Import(replace: true, Copy(ListingFile));
        var id = session.Database.Datasets.List(DatasetKinds.Tt05).Single(d => d.Active).Id;
        var before = Run("tt05.findings", new JsonObject { ["id"] = id });
        Assert.Contains("S-08", Codes(before));
        Assert.Contains("S-05", Codes(before));
        Assert.All(before["sheets"]!.AsArray(), s => Assert.Equal("ok", s!["status"]!.GetValue<string>()));
        Assert.All(before["findings"]!.AsArray(), f => Assert.NotEqual("", f!["title"]!.GetValue<string>()));

        var merges = Run("tt05.merges");
        var suggestions = merges["suggestions"]!.AsArray();
        Assert.Equal(2, suggestions.Count);
        Assert.All(suggestions, s => Assert.False(s!["confirmed"]!.GetValue<bool>()));

        var set = Run("tt05.setMerges", new JsonObject { ["merges"] = suggestions.DeepClone() });
        Assert.All(set["suggestions"]!.AsArray(), s => Assert.True(s!["confirmed"]!.GetValue<bool>()));
        Assert.Equal(2, set["confirmed"]!.AsArray().Count);

        var after = Run("tt05.findings", new JsonObject { ["id"] = id });
        Assert.DoesNotContain("S-08", Codes(after));
        Assert.DoesNotContain("S-05", Codes(after));
        Assert.Contains("S-03", Codes(after));

        Assert.Throws<BridgeException>(() => Run("tt05.setMerges", new JsonObject
        {
            ["merges"] = new JsonArray(new JsonObject { ["province"] = "x" }),
        }));
        Assert.Throws<BridgeException>(() => Run("tt05.findings", new JsonObject { ["id"] = id + 99 }));

        var (_, build) = tt05.BeginExportScoped("tt05.exportCheck", new JsonObject { ["id"] = id }, work.CurrentTier());
        var file = build();
        Assert.Equal("tinh-01-lietke_kiem_tra.xlsx", file.FileName);
        Assert.Equal(10, SpreadsheetImport.ReadWorkbook(file.Bytes).SheetNames.Count);
        Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportCheck", new JsonObject { ["id"] = id + 99 }, work.CurrentTier()));
    }

    [Fact]
    public void CommuneTierCannotUseTt05()
    {
        var province = AreaCatalog.Default.Provinces[0];
        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[0].Code },
        });
        Assert.Throws<BridgeException>(() => work.EnsureTt05Tier());
        Assert.Throws<BridgeException>(() => tt05.BeginScoped("tt05.overview", null, work.CurrentTier()));
    }

    [Fact]
    public void LockDuringImportStopsBeforeSaving()
    {
        var scope = SessionScope.For(session);
        var token = scope.Capture();
        var path = Copy("tw.xlsx");
        var analysis = new AnalysisBridge(session);
        Assert.ThrowsAny<Exception>(() => SessionCoordinator.PrepareImport(
            scope, token, DatasetKinds.Tt05, replace: true, [], () =>
            {
                session.Lock(LockReason.Manual);
                return [path];
            },
            work,
            analysis));
        Assert.Equal(UnlockOutcome.Success, session.Unlock("mat-khau-thu-nghiem-1").Outcome);
        Assert.Empty(session.Database.Datasets.List(DatasetKinds.Tt05));
    }
}
