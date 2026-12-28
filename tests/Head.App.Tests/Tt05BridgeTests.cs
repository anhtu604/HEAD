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
public sealed partial class Tt05BridgeTests : IDisposable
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


    private JsonObject Request(params string[] files)
    {
        Import(true, files.Select(x => Copy("g06c/" + x + ".xlsx")).ToArray());
        return new JsonObject { ["id"] = session.Database.Datasets.List(DatasetKinds.Tt05).Max(d => d.Id) };
    }

    [Fact]
    public void MissingQuarterMessagesUseTheActualComparison()
    {
        var result = Run("tt05.findings", Request("q2"));
        var messages = result["missing"]!.AsArray().Select(n => n!.GetValue<string>()).ToArray();
        Assert.Contains("Chưa so được với quý trước vì chưa nạp Quý 1/2026", messages);
        Assert.Contains("Chưa so được với hai quý trước vì chưa nạp Quý 4/2025", messages);
        Assert.Equal(messages.Length, messages.Distinct().Count());
    }

    [Fact]
    public void FindingDetailIsLoadedOnDemandAndMatchesTheList()
    {
        Import(true, Copy("g06c/new-lech.xlsx"), Copy("g06c/old.xlsx"));
        var id = session.Database.Datasets.List(DatasetKinds.Tt05).Single(d => d.FileName == "new-lech.xlsx").Id;
        var list = Run("tt05.findings", new JsonObject { ["id"] = id })["findings"]!.AsArray();
        var index = Enumerable.Range(0, list.Count).Single(i => list[i]!["code"]!.GetValue<string>() == "B4-03");
        var row = list[index]!;
        Assert.Equal(("125", "≠", "120", 1), (Text(row["vs"]!, "left"), Text(row["vs"]!, "op"), Text(row["vs"]!, "right"), row["vs"]!["count"]!.GetValue<int>()));
        Assert.Null(row["pairs"]);
        Assert.Equal(Text(Run("tt05.rules").AsArray().Single(r => Text(r!, "code") == "B4-03")!, "short"), Text(row, "short"));

        JsonObject Ask(int at, string code, int from = 0) => new() { ["id"] = id, ["index"] = at, ["code"] = code, ["from"] = from };
        var detail = Run("tt05.finding", Ask(index, "B4-03"));
        var pair = Assert.Single(detail["pairs"]!.AsArray())!;
        Assert.Equal(("Lệch 5.", 3, 1), (Text(pair, "say"), pair["rightCells"]!.AsArray().Count, detail["total"]!.GetValue<int>()));
        Assert.All(pair["rightCells"]!.AsArray(), c => Assert.Equal("old.xlsx", Text(c!, "file")));
        Assert.Null(pair["leftCells"]![0]!["file"]);
        Assert.Empty(Run("tt05.finding", Ask(index, "B4-03", 1))["pairs"]!.AsArray());

        Assert.Equal("data.missing", Assert.Throws<BridgeException>(() => Run("tt05.finding", Ask(index, "B4-02"))).Code);
        Assert.Equal("data.missing", Assert.Throws<BridgeException>(() => Run("tt05.finding", Ask(list.Count, "B4-03"))).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => Run("tt05.finding", Ask(-1, "B4-03"))).Code);

        // Bỏ tệp quý trước thì kết quả nhớ sẵn không còn dùng được.
        session.Database.Datasets.Retire(session.Database.Datasets.List(DatasetKinds.Tt05).Single(d => d.FileName == "old.xlsx").Id);
        Assert.DoesNotContain("B4-03", Names(Run("tt05.findings", new JsonObject { ["id"] = id })["findings"], "code"));

        Assert.Equal("data.forbidden", Assert.Throws<BridgeException>(() => tt05.BeginScoped("tt05.finding", Ask(index, "B4-03"), null)).Code);
        static string Text(JsonNode node, string key) => node[key]!.GetValue<string>();
    }

    [Fact]
    public void CheckWorkbookListsTheCellsOfBothSides()
    {
        Import(true, Copy("g06c/new-lech.xlsx"), Copy("g06c/old.xlsx"));
        var id = session.Database.Datasets.List(DatasetKinds.Tt05).Single(d => d.FileName == "new-lech.xlsx").Id;
        var bytes = tt05.BeginExportScoped("tt05.exportCheck", new JsonObject { ["id"] = id }, work.CurrentTier()).Build().Bytes;
        var sheet = SpreadsheetImport.ReadWorkbook(bytes).Sheet("Kết quả kiểm tra")!;
        var (rows, last) = (sheet.Range!.Value.EndRow, sheet.Range.Value.EndCol);
        var head = Enumerable.Range(0, rows + 1).Single(r => sheet.Cell(r, last) as string == "Các ô liên quan");
        Assert.Equal((15, "Giải thích của đơn vị"), (last, sheet.Cell(head, last - 1) as string));
        Assert.Contains(Enumerable.Range(head + 1, rows - head).Select(r => sheet.Cell(r, last) as string),
            t => t == "I10 = 125 ≠ BM10 (quý 2/2025, old.xlsx) + BM11 (quý 2/2025, old.xlsx) + BM12 (quý 2/2025, old.xlsx) = 120");
    }

    [Fact]
    public void PopulationChangeRechecksFindings()
    {
        Import(true, Copy("loi/B9-02.xlsx"));
        var req = new JsonObject { ["id"] = session.Database.Datasets.List(DatasetKinds.Tt05).Single(d => d.Active).Id };
        bool HasHit() => Names(Run("tt05.findings", req)["findings"], "code").Contains("B9-02", StringComparer.Ordinal);
        string Counts() => Run("tt05.overview")["files"]![0]!["findings"]!.ToJsonString();
        var initial = Counts();
        Assert.Contains("B9-02", AllText(Report("excel").Bytes), StringComparison.Ordinal);
        Assert.True(HasHit());
        session.Database.Settings.Set(AnalysisBridge.PopulationSettingKey, """{"Hà Nội":50000000}""", Now);
        Assert.False(HasHit());
        Assert.NotEqual(initial, Counts());
        Assert.DoesNotContain("B9-02", AllText(Report("excel").Bytes), StringComparison.Ordinal);
        session.Database.Settings.Set(AnalysisBridge.PopulationSettingKey, """{"Hà Nội":1000000}""", Now);
        Assert.True(HasHit());
        Assert.Equal(initial, Counts());
    }

    [Fact]
    public void VisibilityPersistsWithoutChangingFindingsOrSourceCounts()
    {
        Import(true, Copy(ListingFile));
        var req = new JsonObject { ["id"] = session.Database.Datasets.List(DatasetKinds.Tt05).Single(d => d.Active).Id };
        var initial = Run("tt05.rules").AsArray();
        Assert.Equal(73, initial.Count);
        Assert.All(initial, r => Assert.True(r!["visible"]!.GetValue<bool>()));
        var before = Run("tt05.findings", req);
        var sources = Run("tt05.sources", req);
        var codes = Names(before["findings"], "code");
        var off = codes.Count(c => c == "S-08");
        Assert.InRange(off, 1, codes.Length - 1);
        var unknown = Names(sources["rows"], "code").Count(c => c == "X-05");
        Assert.True(unknown > 0);
        foreach (var code in new[] { "S-08", "X-05" })
            Run("tt05.setVisibility", new JsonObject { ["code"] = code, ["visible"] = false });
        var reopened = new Tt05Bridge(session).BeginScoped("tt05.rules", null, work.CurrentTier()).Compute()!.AsArray();
        Assert.Equal(initial.Count - 2, reopened.Count(r => r!["visible"]!.GetValue<bool>()));
        Assert.True(JsonNode.DeepEquals(before, Run("tt05.findings", req)));
        Assert.True(JsonNode.DeepEquals(sources, Run("tt05.sources", req)));
        var file = tt05.BeginExportScoped("tt05.exportCheck", req, work.CurrentTier()).Build();
        Assert.Equal(codes.Length - off, file.Rows);
        var wb = SpreadsheetImport.ReadWorkbook(file.Bytes);
        var summary = wb.Sheet("Kết quả kiểm tra")!;
        Assert.Contains($"S-08 ({off} dòng)", Assert.IsType<string>(summary.Cell(1, 0)), StringComparison.Ordinal);
        Assert.Contains($"X-05 ({unknown} dòng)", Assert.IsType<string>(wb.Sheet("Đối chiếu nguồn")!.Cell(0, 5)), StringComparison.Ordinal);
        var visible = Enumerable.Range(3, file.Rows).Select(i => Assert.IsType<string>(summary.Cell(i, 0))).ToArray();
        Assert.Equal(codes.Where(c => c != "S-08").Order(), visible.Order());
        foreach (var g in visible.GroupBy(c => Tt05RuleSet.Default.Rule(c)!.Explanation.Label))
            Assert.Contains($"{g.Key} {g.Count()}", Assert.IsType<string>(summary.Cell(1, 0)), StringComparison.Ordinal);
        using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes));
        using var stream = zip.GetEntry("xl/worksheets/sheet1.xml")!.Open();
        var validation = System.Xml.Linq.XDocument.Load(stream).Descendants().Single(x => x.Name.LocalName == "dataValidation");
        Assert.Equal($"N4:N{file.Rows + 3}", validation.Attribute("sqref")!.Value);
        Assert.Equal("\"Đúng là lỗi,Không phải lỗi,Chưa rõ\"", validation.Value);
        Assert.True(JsonNode.DeepEquals(initial, Run("tt05.setVisibility", new JsonObject { ["reset"] = true })));
        Assert.True(JsonNode.DeepEquals(before, Run("tt05.findings", req)));
        Assert.Equal(codes.Length, tt05.BeginExportScoped("tt05.exportCheck", req, work.CurrentTier()).Build().Rows);
    }

    [Fact]
    public async Task NationalEightQuarters()
    {
        var req = Request("twPast", "q1", "q2", "q3", "q4", "tw8");
        var watch = System.Diagnostics.Stopwatch.StartNew();
        var (_, compute) = tt05.BeginScoped("tt05.findings", req, work.CurrentTier());
        var prepare = watch.Elapsed;
        var result = await Task.Run(compute, TestContext.Current.CancellationToken);
        TestContext.Current.TestOutputHelper!.WriteLine($"Prepare {prepare.TotalMilliseconds:F1} ms, total {watch.Elapsed.TotalMilliseconds:F1} ms");
        Assert.Equal(34 * 8 * 7, result!["coverage"]!["B4-03"]!["ran"]!.GetValue<int>());
    }

    [Fact]
    public async Task LockDuringTt05ReadDiscardsReply()
    {
        var req = Request("q1", "q2");
        var (_, compute) = tt05.BeginScoped("tt05.findings", req, work.CurrentTier());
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
        var error = await Assert.ThrowsAsync<BridgeException>(() => task);
        Assert.Equal("locked", error.Code);
    }

    [Fact]
    public void LockInvalidatesPendingChecksAndExport()
    {
        var req = Request("q1", "q3");
        Assert.Contains("Thiếu kỳ báo cáo Quý 2 năm 2026", Run("tt05.findings", req)["coverage"]!["B4-03"]!.AsObject()["reasons"]!.AsObject().Select(x => x.Key));
        var (_, compute) = tt05.BeginScoped("tt05.findings", req, work.CurrentTier());
        var (_, export) = tt05.BeginExportScoped("tt05.exportCheck", req, work.CurrentTier());
        session.Lock(LockReason.Manual);
        Assert.Throws<BridgeException>(() => compute());
        Assert.Throws<BridgeException>(() => export());
    }

    /// <summary>Ca A7: tệp nhãn "12 tháng năm 2024" là số cộng dồn, không được nạp như một quý.</summary>
    [Fact]
    public void CumulativeFileIsRefusedWithAClearReason()
    {
        work.EnsureTt05Tier();
        var plan = work.PrepareTt05Import([Copy("g06c/annual.xlsx")], false, [], false);
        Assert.Empty(plan.Accepted);
        Assert.StartsWith("Tệp số liệu cả năm, HEAD tự cộng từ 4 quý", plan.Rejected.Single().Reason, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("A1")]
    [InlineData("A2")]
    [InlineData("A3")]
    [InlineData("A4")]
    [InlineData("A5")]
    [InlineData("A6")]
    [InlineData("A8")]
    [InlineData("A9")]
    [InlineData("A10")]
    [InlineData("B1")]
    [InlineData("B2")]
    [InlineData("B3")]
    [InlineData("B4")]
    [InlineData("B5")]
    [InlineData("B7")]
    public void RegressionG06c(string test)
    {
        var readable = new System.Text.Json.JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.Create(System.Text.Unicode.UnicodeRanges.All) };
        var req = test switch
        {
            "A1" or "B1" => Request("q1", "q3", "q4", "q2"),
            "A2" => Request("empty"),
            "A4" or "A5" => Request("mixed"),
            "A6" => Request("partial", "new"),
            "A8" => Request("invalid"),
            "A10" => Request("other", "q2"),
            _ => Request("multi"),
        };
        if (test == "A10") req["compareId"] = req["id"]!.GetValue<long>() - 1;
        var r = Run("tt05.findings", req);
        var rows = r["findings"]!.AsArray();
        JsonNode One(string code) => Assert.Single(rows, x => x!["code"]!.GetValue<string>() == code)!;
        switch (test)
        {
            case "A1":
                Assert.Contains("q1.xlsx", One("B4-03").ToJsonString(readable), StringComparison.Ordinal);
                Assert.Equal(r["counts"]!.ToJsonString(readable), Run("tt05.overview")["files"]!.AsArray().Last()!["findings"]!.ToJsonString(readable));
                var (_, export) = tt05.BeginExportScoped("tt05.exportCheck", req, work.CurrentTier());
                Assert.Equal("B4-03", SpreadsheetImport.ReadWorkbook(export().Bytes).Sheet("Kết quả kiểm tra")!.Cell(3, 0));
                Import(false, Copy("g06c/override.xlsx"));
                Assert.DoesNotContain("B4-03", Codes(Run("tt05.findings", req)));
                break;
            case "A2":
                Assert.Contains("Không có số liệu", r.ToJsonString(readable), StringComparison.Ordinal);
                Assert.Contains("Thiếu kỳ báo cáo Quý 1 năm 2026", r.ToJsonString(readable), StringComparison.Ordinal);
                break;
            case "A3":
                Assert.Equal(2, One("B1-02")["cells"]!.AsArray().Count);
                Assert.Equal(2, One("B2-07")["cells"]!.AsArray().Count);
                break;
            case "A4": Assert.Contains("Cần Thơ", One("S-03")["unit"]!.GetValue<string>(), StringComparison.Ordinal); break;
            case "A5": Assert.Contains("trùng tên", r["coverage"]!.ToJsonString(readable), StringComparison.Ordinal); break;
            case "A6":
                Assert.DoesNotContain("B4-03", Codes(r));
                Assert.Contains("khác địa giới", r.ToJsonString(readable), StringComparison.Ordinal);
                var complete = Run("tt05.findings", Request("old", "new"));
                Assert.DoesNotContain("B4-03", Codes(complete));
                Assert.Equal(1, complete["coverage"]!["B4-03"]!["ran"]!.GetValue<int>());
                break;
            case "A8": Assert.Contains("S-10", Codes(r)); Assert.DoesNotContain("S-08", Codes(r)); break;
            case "A9": Assert.DoesNotContain("B4-10", Codes(r)); break;
            case "A10": Assert.Contains("Hai tệp không có biểu, kỳ và đơn vị chung", r.ToJsonString(readable), StringComparison.Ordinal); break;
            case "B1": Assert.Contains("120", One("B4-03")["details"]!.ToJsonString(readable), StringComparison.Ordinal); break;
            case "B2": Assert.Contains("ít hơn", One("B6-05")["details"]!.ToJsonString(readable), StringComparison.Ordinal); break;
            case "B3": Assert.Equal("G10", One("B7-04")["cells"]![0]!.GetValue<string>()); break;
            case "B4": Assert.Contains("90%", Run("tt05.rules").ToJsonString(readable), StringComparison.Ordinal); break;
            case "B5":
                var (_, build) = tt05.BeginExportScoped("tt05.exportCheck", req, work.CurrentTier());
                using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(build().Bytes)))
                using (var reader = new StreamReader(zip.GetEntry("xl/styles.xml")!.Open()))
                {
                    var xml = reader.ReadToEnd();
                    Assert.Contains("FFFFE8B3", xml, StringComparison.Ordinal);
                    Assert.Contains("FFDCEEFF", xml, StringComparison.Ordinal);
                }
                break;
            case "B7": Assert.Contains("Quý 2/2026", work.Invoke("data.list", null)!.ToJsonString(readable), StringComparison.Ordinal); break;
        }
    }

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
        var sheets = SpreadsheetImport.ReadWorkbook(file.Bytes).SheetNames;
        Assert.Equal(11, sheets.Count);
        Assert.Equal("Đối chiếu nguồn", sheets.Last());
        Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportCheck", new JsonObject { ["id"] = id + 99 }, work.CurrentTier()));
    }

    [Theory]
    [InlineData("TINH")]
    [InlineData("VIEN")]
    public void SourceSummariesExcludeCodesAndExportRequiresConsent(string tier)
    {
        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = tier,
            ["area"] = tier == "VIEN" ? new JsonObject { ["institute"] = "IPHCM" }
                : new JsonObject { ["provinceCode"] = Tt05Units.CurrentProvince("Cần Thơ")!.Code },
        });
        Import(true, Copy("../tt05-sources/match.xlsx"));
        var request = new JsonObject { ["id"] = session.Database.Datasets.Active(DatasetKinds.Tt05)!.Id };
        var none = Run("tt05.sources", request);
        Assert.False(none["hasHmed"]!.GetValue<bool>());
        Assert.False(none["hasHiv"]!.GetValue<bool>());
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, Copy("../tt05-sources/hiv.xlsx")));
        work.CommitHmedImport(work.PrepareHmedImport([Copy("../tt05-sources/hmed.xlsx")], true, work.HmedKnownFiles()));
        var result = Run("tt05.sources", request);
        Assert.False(result.ToJsonString().Contains("TEST-", StringComparison.Ordinal));
        Assert.True(result["canCases"]!.GetValue<bool>());
        Assert.True(result["canExportCases"]!.GetValue<bool>());
        if (tier == "VIEN") Assert.False(work.CurrentTier()!.Config!.AllowIdentified);
        Assert.Equal(14, result["rows"]!.AsArray().Count);
        Assert.All(result["rows"]!.AsArray(), row => Assert.Equal("Khớp", row!["status"]!.GetValue<string>()));
        var choices = Run("tt05.sourceFacilities", request).AsArray();
        request["links"] = new JsonArray(choices.First()!.DeepClone());
        var saved = Run("tt05.setSourceFacilities", request).AsArray();
        Assert.True(saved.First()!["confirmed"]!.GetValue<bool>());
        Assert.Null(session.Database.Settings.Get(Tt05Bridge.MergesKey));
        var (_, build) = tt05.BeginExportScoped("tt05.exportCheck", request, work.CurrentTier());
        var file = build();
        Assert.False(file.Identified);
        Assert.NotNull(SpreadsheetImport.ReadWorkbook(file.Bytes).Sheet("Đối chiếu nguồn"));
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes)))
        foreach (var entry in zip.Entries)
        {
            using var reader = new StreamReader(entry.Open());
            Assert.False(reader.ReadToEnd().Contains("TEST-", StringComparison.Ordinal));
        }
        request["code"] = "X-01";
        request["province"] = "Cần Thơ";
        request["period"] = "Quý 1 - Năm 2026";
        var codes = Run("tt05.sourceCases", request).AsArray();
        Assert.Equal(20, codes.Count);
        Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportSourceCases", request, work.CurrentTier()));
        request["confirmed"] = true;
        var (_, export) = tt05.BeginExportScoped("tt05.exportSourceCases", request, work.CurrentTier());
        var detail = export();
        Assert.True(detail.Identified);
        Assert.Equal(tier, detail.TierId);
        var sheet = SpreadsheetImport.ReadWorkbook(detail.Bytes).Sheet("Ca đã đếm")!;
        Assert.Equal("Mã ca", sheet.Cell(0, 0));
        Assert.Null(sheet.Cell(1, 1));
        var (_, pending) = tt05.BeginScoped("tt05.sourceCases", request, work.CurrentTier());
        session.Lock(LockReason.Manual);
        Assert.Throws<BridgeException>(() => pending());
        Assert.Throws<BridgeException>(() => export());
    }

    [Fact]
    public void CommuneTierCannotUseProvinceCommands()
    {
        var province = AreaCatalog.Default.Provinces[0];
        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[0].Code },
        });
        Assert.Throws<BridgeException>(() => work.EnsureTt05Tier());
        foreach (var action in new[] { "tt05.sources", "tt05.sourceFacilities", "tt05.setSourceFacilities", "tt05.sourceCases" })
            Assert.Throws<BridgeException>(() => tt05.BeginScoped(action, null, work.CurrentTier()));
        // Tuyến xã có tổng quan riêng (G10b), không thấy tệp của tuyến khác.
        Assert.Empty(Run("tt05.overview")["files"]!.AsArray());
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
