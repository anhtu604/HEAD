using Head.Engine.Linkage;
using System.Text;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>Cầu nối <c>analysis.run</c> trên tệp CSV giả: phạm vi tuyến, bộ lọc, kỳ báo cáo, bộ nhớ đệm, phiên khóa.</summary>
public sealed class AnalysisBridgeTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-analysis-");
    private readonly SessionManager session;
    private readonly WorkBridge work;
    private readonly AnalysisBridge analysis;
    private readonly CatalogProvince province = AreaCatalog.Default.FindProvince("79")!;

    public AnalysisBridgeTests()
    {
        session = new SessionManager(dir.FullName, "2.0.0-test", kdf: Fast);
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        work = new WorkBridge(session, dir.FullName);
        analysis = new AnalysisBridge(session);
    }

    public void Dispose()
    {
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    /// <summary>
    /// 6 hồ sơ bịa ở hai xã của tỉnh đang chọn và 1 hồ sơ ở tỉnh khác; 1 người tử vong; BN006 là bản ghi trùng CCCD của
    /// BN005 nên bị gộp.
    /// </summary>
    private void ImportSample() => Adopt(false);
    [Fact]
    public void E04_TwMatchesQualityAndAuditsEachSelectedUnit()
    {
        ImportSample();
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        analysis.Begin("analysis.twDedupSet", new JsonObject { ["enabled"] = false }, work.CurrentTier())();
        var query = new JsonObject { ["cutoff"] = "2025-10-01" };
        var quality = Run(query)["quality"]!;
        var report = analysis.Begin("analysis.review", query, work.CurrentTier())()!;
        var units = report["units"]!.AsArray();
        Assert.Equal(2, units.Count);
        Assert.Equal(quality["records"]!.GetValue<int>(), units.Sum(u => u!["total"]!.GetValue<int>()));
        Assert.Equal(quality["suspect"]!.GetValue<int>(), units.Sum(u => u!["counts"]![5]!.GetValue<int>()));
        Assert.Equal(2, units.Sum(u => u!["counts"]![5]!.GetValue<int>()));
        var (token, build) = analysis.BeginExportScoped("analysis.exportReview", query, work.CurrentTier());
        var finish = SessionCoordinator.PrepareExport(analysis.Scope, token, build, _ => dir.FullName, analysis.Exported);
        finish();
        Assert.Equal(2, dir.GetFiles("Ra_soat_*.xlsx").Length);
        var logs = session.Database.Audit.RecentByKind(AuditKinds.IdentifiedExport);
        Assert.Equal(2, logs.Count);
        Assert.All(logs, entry => Assert.Equal(5, JsonNode.Parse(entry.Detail!)!.AsObject().Count));
        query["units"] = new JsonArray(province.Name);
        var file = analysis.BeginExport("analysis.exportReview", query, work.CurrentTier())();
        Assert.Empty(file.Additional);
        Assert.Contains(AnalysisBridge.RawNote, Sheet(file, 1));
        Assert.Contains("dòng liên quan", Sheet(file, 2));
        Assert.Contains("Kết quả rà soát", Sheet(file, 2));
    }

    [Fact]
    public void E04_InstituteHasNoIdentifiedRoute()
    {
        ImportSample();
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        var request = new JsonObject { ["unit"] = province.Name, ["identified"] = true };
        Assert.Throws<BridgeException>(() => analysis.Begin("analysis.review", request, work.CurrentTier())());
        Assert.Throws<BridgeException>(() => analysis.BeginExport("analysis.exportReview", request, work.CurrentTier())());
        var file = analysis.BeginExport("analysis.exportReview", null, work.CurrentTier())();
        Assert.False(file.Identified);
        Assert.DoesNotContain("Mã HIV INFO", Sheet(file, 1));
        Assert.Contains("Năm phát hiện", Sheet(file, 2));
    }

    [Fact]
    public void E04_ProvinceSplitsByCommuneAndCommuneGetsOneList()
    {
        ImportSample();
        SetProvinceTier();
        var file = analysis.BeginExport("analysis.exportReview", null, work.CurrentTier())();
        Assert.Single(file.Additional);
        Assert.Equal(2, file.Sheets);
        work.Invoke("tier.set", new JsonObject { ["id"] = "XA", ["area"] = new JsonObject
            { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[0].Code } });
        file = analysis.BeginExport("analysis.exportReview", null, work.CurrentTier())();
        Assert.True(file.Identified);
        Assert.Empty(file.Additional);
        Assert.Equal(1, file.Sheets);
        Assert.Contains("Kết quả rà soát", Sheet(file, 1));
    }

    [Fact]
    public void E03_OriginalTwPreservesDuplicatesAndSurvivesLock()
    {
        var path = Path.Combine(dir.FullName, "original.csv");
        File.WriteAllLines(path, new[]
        {
            "IDQL,Họ tên,Nam sinh,Gioi tinh,Số giấy tờ,Tinh HT,Xa HT,Ngay XNKD,Ca phụ",
            "A01,Người Thử Một,1990,Nam,079090000001,Tỉnh A,Xã A,05/03/2024,",
            "A02,Người Thử Một,1990,Nam,079090000001,Tỉnh A,Xã A,05/03/2024,",
            "A03,,,,,Tỉnh A,Xã A,05/03/2024,A01",
            "A04,,,,,Tỉnh A,Xã A,,",
            "A05,,,,,Tỉnh A,Xã A,31/02/2024,",
            "A06,,,,,Tỉnh A,Xã A,01/06/2025,",
        }, new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        var query = new JsonObject { ["cutoff"] = "2024-12-31" };
        void Set(bool enabled) => analysis.Begin("analysis.twDedupSet", new JsonObject { ["enabled"] = enabled }, work.CurrentTier())();
        Assert.Equal(1, Run(query)["epi"]!["total"]!.GetValue<int>());
        Set(false);
        var raw = Run(query);
        Assert.Equal(2, raw["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(0, raw["epi"]!["funnel"]![2]!["count"]!.GetValue<int>());
        Assert.Equal(2, raw["quality"]!["suspect"]!.GetValue<int>());
        var report = analysis.BeginExport("analysis.exportReport", query, work.CurrentTier())();
        Assert.Contains(AnalysisBridge.RawNote, Sheet(report, 1));
        session.Lock(LockReason.Manual);
        session.Unlock("mat-khau-thu-nghiem-1");
        Assert.False(Run(query)["dedupEnabled"]!.GetValue<bool>());
        Set(true);
        Assert.Equal(1, Run(query)["epi"]!["total"]!.GetValue<int>());
    }

    [Fact]
    public void E03_OnlyCentralMayChangeDedup()
    {
        SetProvinceTier();
        Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(() =>
            analysis.Begin("analysis.twDedupSet", new JsonObject { ["enabled"] = false, ["tier"] = "TW" }, work.CurrentTier())).Code);
    }

    [Fact]
    public void E01_NationalKeysRoundTripThroughBothSettings()
    {
        var rng = new Random(20301);
        var provinces = AreaCatalog.Default.Provinces;
        Assert.Equal(34, provinces.Count);
        var names = provinces.Select(p => p.Name).Concat(["Tỉnh Hà Tây", "Tỉnh Bình Dương", "Tỉnh Long An", "Tỉnh Bến Tre"]);
        var path = Path.Combine(dir.FullName, "national.csv");
        File.WriteAllLines(path, names.Select(n => $"{n},Xã Mẫu,05/03/2025,{rng.Next(1960, 2000)}")
            .Prepend("Tỉnh/TP hiện tại,Xã HT,Ngày XNKĐ,Năm sinh"), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        var before = Run()["epi"]!;
        var key = before["cascade"]!["key"]!.GetValue<string>();
        var populationKey = (before["population"] ?? before["populationInfo"])!["key"]!.GetValue<string>();
        Assert.True(key.Length > 500);
        Assert.Equal(key, populationKey);
        Assert.Null(before["cascade"]!["rates"]![0]);
        void Set(string method, string area, int value) =>
            analysis.Begin(method, new JsonObject { ["key"] = area, ["value"] = value }, work.CurrentTier())();
        Set("analysis.estimateSet", key, 100);
        Set("analysis.populationSet", populationKey, 1000000);
        var after = Run()["epi"]!;
        var alive = after["alive"]!.GetValue<int>();
        Assert.Equal(38, alive);
        Assert.Equal(100, after["cascade"]!["estimate"]!.GetValue<double>());
        Assert.Equal(alive / 100d, after["cascade"]!["rates"]![0]!.GetValue<double>());
        Assert.Equal(1000000, after["population"]!["value"]!.GetValue<double>());
        Assert.Equal(alive / 10d, after["population"]!["perHundredK"]!.GetValue<double>());
        Set("analysis.populationSet", after["population"]!["key"]!.GetValue<string>(), 2000000);
        Assert.Equal(alive / 20d, Run()["epi"]!["population"]!["perHundredK"]!.GetValue<double>());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void D04_MonthlyStacksMatchEventsAndExcludeUndatedDeaths(bool full)
    {
        var path = Path.Combine(dir.FullName, "monthly.csv");
        var lines = new List<string> { "Tỉnh HT,Xã HT,Ngày XNKĐ,Giới tính,Năm sinh,Đối tượng,Đường lây,Ngày tử vong,Trạng thái người nhiễm" };
        var rng = new Random(20261218);
        string[] risks = ["MSM", "NCMT", "Tình dục khác giới", "Không rõ", "PNMT", "Khác", "Bệnh nhân lao"];
        for (var m = 1; m <= 12; ++m)
        {
            for (var j = 0; j < 12 + rng.Next(12); ++j)
            {
                var sex = j % 3 == 0 ? "Không rõ" : j % 2 == 0 ? "Nữ" : "Nam";
                var death = j == 1 ? $"20/{m:00}/2026" : "";
                var status = m == 3 && j == 2 ? "Tử vong" : "";
                lines.Add($"{province.Name},{province.Communes[j % 4].Name},15/{m:00}/2026,{sex},{1980+j},{risks[rng.Next(risks.Length)]},,{death},{status}");
            }
        }
        File.WriteAllLines(path, lines, new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();
        var period = new JsonObject { ["y1"] = 2026, ["y2"] = 2026, ["m1"] = 3, ["m2"] = 9, ["full"] = full };
        var query = new JsonObject { ["period"] = period, ["cutoff"] = "2026-12-31" };
        var charts = Run(query)["epi"]!["charts"]!.AsObject();
        Assert.False(charts.ContainsKey("trend"));
        Assert.NotNull(charts["periodCompare"]);
        Assert.Equal("hbar", charts["communeTrend"]!["kind"]!.GetValue<string>());
        Assert.Equal("1 ca tử vong không rõ ngày, không xếp được theo tháng", charts["deadAge"]!["warning"]!.GetValue<string>());
        string[] ids = ["riskTrend", "riskTrend2", "sexNew", "ageChart", "routeChart", "deadAge"];
        foreach (var id in ids)
        {
            var spec = charts[id]!;
            Assert.Equal("area", spec["kind"]!.GetValue<string>());
            Assert.Equal(Enumerable.Range(3, 7).Select(m => $"Tháng {m}"), spec["labels"]!.AsArray().Select(v => v!.GetValue<string>()));
            var expected = charts["monthlyPeriod"]!["series"]![id == "deadAge" ? 1 : 0]!["data"]!.AsArray();
            Assert.All(expected, n => Assert.True(n!.GetValue<double>() > 0));
            for (var i = 0; i < 7; ++i)
            {
                Assert.Equal(expected[i]!.GetValue<double>(), spec["series"]!.AsArray().Sum(s => s!["data"]![i]!.GetValue<double>()));
            }
        }
        var last = charts["sexNew"]!["series"]!.AsArray().Last()!;
        Assert.Equal("Không rõ", last["name"]!.GetValue<string>());
        Assert.Equal("#c3cad3", last["color"]!.GetValue<string>());

        ExportFile Export(string method) => analysis.BeginExport(method, query, work.CurrentTier())();
        query["only"] = "riskTrend2";
        var excel = Export("analysis.exportCharts");
        Assert.Contains("<c:areaChart><c:grouping val=\"stacked\"", Part(excel, "xl/charts/chart1.xml"));
        query.Remove("only");
        var book = Export("analysis.exportCharts");
        var slides = Export("analysis.exportSlides");
        foreach (var file in new[] { book, slides })
        {
            using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes));
            var xml = zip.Entries.Where(e => e.FullName.Contains("/charts/chart", StringComparison.Ordinal)
                && e.FullName.EndsWith(".xml", StringComparison.Ordinal)).Select(e => Part(file, e.FullName)).ToArray();
            Assert.Equal(6, xml.Count(x => x.Contains("<c:areaChart><c:grouping val=\"stacked\"", StringComparison.Ordinal)));
            var prefix = file == book ? "xl/worksheets/sheet" : "ppt/slides/slide";
            Assert.Contains(zip.Entries.Where(e => e.FullName.StartsWith(prefix, StringComparison.Ordinal)),
                e => Part(file, e.FullName).Contains("1 ca tử vong không rõ ngày, không xếp được theo tháng", StringComparison.Ordinal));
            Assert.Contains(xml, x => x.Contains("<c:barDir val=\"bar\"", StringComparison.Ordinal));
        }
        var html = Export("analysis.exportEmbed");
        Assert.Contains("không xếp được theo tháng", Encoding.UTF8.GetString(html.Bytes));
        period["y1"] = 2025;
        var annual = Run(query)["epi"]!["charts"]!;
        Assert.NotNull(annual["trend"]);
        Assert.All(ids, id => Assert.Null(annual[id]!["kind"]));
    }
    [Fact]
    public void D03_HivOnlyUsesFilteredCascadeAndSeparateAreaEstimates()
    {
        ImportSample();
        SetProvinceTier();
        JsonObject Query(int index) => new()
        {
            ["cutoff"] = "2025-10-01",
            ["filter"] = new JsonObject { ["communeKey"] = new JsonArray(province.Name + "|" + province.Communes[index].Name) },
        };
        var query = Query(0);
        var first = Run(query)["epi"]!["cascade"]!;
        Assert.Null(first["rates"]![0]);
        var key = first["key"]!.GetValue<string>();
        analysis.Begin("analysis.estimateSet", new JsonObject { ["key"] = key, ["value"] = 4 }, work.CurrentTier())();
        var epi = Run(query)["epi"]!;
        var c = epi["cascade"]!;
        Assert.Equal(2, epi["alive"]!.GetValue<int>());
        var people = Cascade.Population([new() { DxDate = "2024-03-05" }, new() { DxDate = "2025-06-10" }],
            [], new LinkResult([], [], [], []), null, "2025-10-01", "2025-09-20", null);
        var expected = Cascade.Compute(people, "2025-10-01", new CascadeFilters(), 4d);
        Assert.Equal(expected.AliveHivInfo, c["alive"]!.GetValue<double>());
        Assert.Equal(expected.First95, c["rates"]![0]!.GetValue<double>());
        Assert.Equal(expected.Treated, c["treated"]!.GetValue<double>());
        Assert.Equal(expected.Suppressed, c["suppressed"]!.GetValue<double>());
        Assert.Null(epi["population"]);
        Assert.Null(Run(Query(1))["epi"]!["cascade"]!["estimate"]);
        Assert.NotNull(session.Database.Settings.Get("plhiv.estimates"));
        query["only"] = "cascade";
        var export = analysis.BeginExport("analysis.exportCharts", query, work.CurrentTier())();
        Assert.Contains("Ức chế tải lượng virus", Sheet(export, 2));
        Assert.Contains("barChart", Part(export, "xl/charts/chart1.xml"));
        work.Invoke("tier.set", new JsonObject { ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[0].Code } });
        Assert.Null(Run()["epi"]!["cascade"]);
        Assert.Throws<BridgeException>(() => analysis.BeginExport("analysis.exportCharts", query, work.CurrentTier())());
    }

    /// <summary>UX06: ca mới hai năm cuối kỳ theo nhóm. Mỗi cách chia cộng lại đúng tổng, và cùng số với "Hai năm cuối kỳ".</summary>
    [Fact]
    public void UX06_MovementAddsUpInEveryGroupingAndFollowsTheComparisonRule()
    {
        var other = AreaCatalog.Default.Provinces.First(p => p.Code != province.Code);
        string[] risks = ["MSM", "NCMT", "", "Khác"];
        var lines = new List<string> { "Tỉnh HT,Xã HT,Ngày XNKĐ,Giới tính,Năm sinh,Đối tượng,Đường lây" };
        void Add(int year, int month, int count, int risk, string commune, string? place = null)
        {
            for (var i = 0; i < count; i++) lines.Add($"{place ?? province.Name},{commune},10/{month:00}/{year},Nam,{1970 + i},{risks[risk]},");
        }

        var (a, b) = (province.Communes[0].Name, province.Communes[1].Name);
        Add(2025, 2, 10, 0, a); Add(2026, 2, 16, 0, a);
        Add(2025, 3, 9, 1, b); Add(2026, 3, 4, 1, b);
        Add(2025, 4, 3, 2, a); Add(2026, 4, 6, 2, "");
        Add(2025, 11, 5, 3, b); // sau tháng chốt: chỉ tính khi so cả năm
        Add(2026, 5, 2, 0, other.Communes[0].Name, other.Name);
        var path = Path.Combine(dir.FullName, "movement.csv");
        File.WriteAllLines(path, lines, new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();
        JsonObject Query(int y1, bool full) => new()
        {
            ["cutoff"] = "2026-09-30",
            ["period"] = new JsonObject { ["y1"] = y1, ["y2"] = 2026, ["m1"] = 1, ["m2"] = full ? 12 : 9, ["full"] = full },
        };
        static string Row(JsonNode? r) => $"{r!["label"]} {r["before"]}>{r["after"]}{((bool)r["unknown"]! ? " ?" : "")}";

        var epi = Run(Query(2025, false))["epi"]!;
        var m = epi["movement"]!;
        Assert.Equal((22, 26), ((int)m["before"]!, (int)m["after"]!));
        Assert.Equal([22, 26], epi["charts"]!["periodCompare"]!["series"]!.AsArray().Select(s => (int)(double)s!["data"]![0]!));
        Assert.Equal(["risk", "age", "route", "area"], m["groups"]!.AsArray().Select(g => (string)g!["id"]!));
        Assert.All(m["groups"]!.AsArray(), g => Assert.Equal((22, 26),
            (g!["rows"]!.AsArray().Sum(r => (int)r!["before"]!), g["rows"]!.AsArray().Sum(r => (int)r!["after"]!))));
        Assert.Equal(["MSM 10>16", "NCMT 9>4", "Không rõ 3>6 ?"], m["groups"]![0]!["rows"]!.AsArray().Select(Row));
        Assert.Equal([$"{a} 13>16", $"{b} 9>4", "Chưa xác định địa bàn 0>6 ?"], m["groups"]![3]!["rows"]!.AsArray().Select(Row));

        // Cả năm mà năm cuối chưa đủ tháng: không so theo nhóm, cũng không xuất. Một năm thì không có thẻ.
        var partial = Run(Query(2025, true))["epi"]!["movement"]!;
        Assert.False((bool)partial["comparable"]!);
        Assert.Empty(partial["groups"]!.AsArray());
        Assert.Null(Run(Query(2026, false))["epi"]!["movement"]);

        ExportFile Export(JsonObject query)
        {
            query["only"] = "newMovement";
            return analysis.BeginExport("analysis.exportCharts", query, work.CurrentTier())();
        }

        Assert.Throws<BridgeException>(() => Export(Query(2025, true)));
        var file = Export(Query(2025, false));
        var sheet = Sheet(file, 2);
        Assert.Contains("Nhóm tuổi", sheet);
        Assert.Contains(a, sheet);
        Assert.Contains("Tăng, giảm", sheet);
        Assert.Contains("barChart", Part(file, "xl/charts/chart1.xml"));

        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        var places = Run(Query(2025, false))["epi"]!["movement"]!["groups"]![3]!;
        Assert.Equal("Tỉnh, thành phố", (string)places["label"]!);
        Assert.Equal(2, places["rows"]!.AsArray().Count);
        work.Invoke("tier.set", new JsonObject { ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[0].Code } });
        Assert.Equal(["risk", "age", "route"], Run(Query(2025, false))["epi"]!["movement"]!["groups"]!.AsArray().Select(g => (string)g!["id"]!));
    }

    /// <summary>UX06: số cần thêm lấy 95% mẫu số, làm tròn lên; thiếu số ước tính thì bước thứ nhất để trống.</summary>
    [Fact]
    public void UX06_CascadeReportsPeopleStillNeededForEachStep()
    {
        var rows = Enumerable.Range(0, 41).Select(i =>
            $"{province.Name},{province.Communes[0].Name},05/03/2024,{1960 + i},{(i < 30 ? "10/03/2024" : "")},{(i < 20 ? "01/06/2025" : i < 23 ? "01/06/2025" : "")},{(i < 20 ? "20" : i < 22 ? "5000" : i < 23 ? "mẫu hỏng" : "")}");
        var path = Path.Combine(dir.FullName, "cascade.csv");
        File.WriteAllLines(path, rows.Prepend("Tỉnh HT,Xã HT,Ngày XNKĐ,Năm sinh,Ngày ARV,Ngày XN TLVR,Tải lượng virus"), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();
        var query = new JsonObject { ["cutoff"] = "2025-10-01" };
        var c = Run(query)["epi"]!["cascade"]!;
        Assert.Equal((41, 30, 20, 23, 22), ((int)(double)c["alive"]!, (int)(double)c["treated"]!, (int)(double)c["suppressed"]!, (int)(double)c["tested"]!, (int)(double)c["interpretable"]!));
        double?[] Lacking(JsonNode n) => [.. n["lacking"]!.AsArray().Select(v => (double?)v)];
        Assert.Equal([null, 9, 9], Lacking(c)); // 95% của 41 là 38,95 -> 39; của 30 là 28,5 -> 29
        analysis.Begin("analysis.estimateSet", new JsonObject { ["key"] = (string)c["key"]!, ["value"] = 42 }, work.CurrentTier())();
        Assert.Equal([0, 9, 9], Lacking(Run(query)["epi"]!["cascade"]!)); // 95% của 42 là 39,9 -> 40, đã có 41
        query["only"] = "cascade";
        Assert.Contains("Cần thêm để đạt 95%", Sheet(analysis.BeginExport("analysis.exportCharts", query, work.CurrentTier())(), 2));
    }

    /// <summary>Nạp tệp mẫu; adopt: chuyển kết quả nạp sang phần phân tích như khi nhập từ giao diện.</summary>
    private void Adopt(bool adopt)
    {
        var a = province.Communes[0].Name;
        var b = province.Communes[1].Name;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Ngày tử vong,Đối tượng,Đường lây,Dân tộc,Số CCCD",
            $"BN001,Nguyễn Văn Thử,1990,Nam,{province.Name},{a},05/03/2024,,Nghiện chích ma túy,Tiêm chích ma túy,Kinh,079090000001",
            $"BN002,Trần Thị Mẫu,1985,Nữ,{province.Name},{a},10/06/2025,,,Tình dục khác giới,Kinh,079185000002",
            $"BN003,Lê Văn Giả,1970,Nam,{province.Name},{b},01/02/2023,15/08/2025,,Tình dục khác giới,Hoa,",
            $"BN004,Phạm Văn Bịa,2001,Nam,{province.Name},{b},20/09/2025,,MSM,Tình dục đồng giới nam,Kinh,123",
            $"BN005,Hoàng Thị Thử,1995,Nữ,{province.Name},{b},12/04/2025,,,Tình dục khác giới,,079195000005",
            $"BN006,Hoàng Thị Thử,1995,Nữ,{province.Name},{b},12/04/2025,,,Tình dục khác giới,,079195000005",
            "BN007,Đỗ Văn Ngoài,1980,Nam,Tỉnh Khác Xa,Xã Không Có,03/03/2025,,,Tình dục khác giới,Kinh,",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_thu.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        var plan = work.PrepareImport(DatasetKinds.HivInfo, path);
        var result = work.CommitImport(plan);
        if (adopt)
        {
            analysis.Adopt(result["dataset"]!["id"]!.GetValue<long>(), plan.CurrentYear, plan.Intake);
        }
    }

    private JsonNode Run(JsonObject? p = null) => analysis.Begin("analysis.run", p, work.CurrentTier())()!;

    private void SetProvinceTier() =>
        work.Invoke("tier.set", new JsonObject { ["id"] = "TINH", ["area"] = new JsonObject { ["provinceCode"] = province.Code } });

    [Fact]
    public void Without_data_or_when_locked_it_refuses()
    {
        var e = Assert.Throws<BridgeException>(() => Run());
        Assert.Equal("analysis.noData", e.Code);
        session.Lock(LockReason.Manual);
        e = Assert.Throws<BridgeException>(() => Run());
        Assert.Equal("locked", e.Code);
    }

    [Fact]
    public void Province_tier_counts_only_its_records_and_reports_quality()
    {
        ImportSample();
        SetProvinceTier();
        var r = Run();

        Assert.Equal(5, r["inScope"]!.GetValue<int>());
        Assert.Equal("2025-09-20", r["cutoff"]!.GetValue<string>());
        var epi = r["epi"]!;
        Assert.Equal(5, epi["total"]!.GetValue<int>());
        Assert.Equal(4, epi["alive"]!.GetValue<int>());
        Assert.Equal(1, epi["dead"]!.GetValue<int>());
        Assert.NotNull(epi["population"]);
        Assert.Equal(2, epi["communes"]!.AsArray().Count);
        Assert.Null(epi["bench"]);
        Assert.Equal(2023, r["period"]!["y1"]!.GetValue<int>());
        Assert.Equal(2025, r["period"]!["y2"]!.GetValue<int>());
        Assert.Equal(1, epi["periodDeaths"]!.GetValue<int>());

        var q = r["quality"]!;
        Assert.Equal(1, q["dedup"]!["cccd"]!.GetValue<int>());
        Assert.True(q["cccdInvalid"]!.GetValue<int>() >= 1);
        // Chất lượng tính trên dữ liệu thô: BN005 và bản ghi trùng BN006 đều thiếu dân tộc.
        var missingEthnicity = q["missing"]!.AsArray().First(m => m!["label"]!.GetValue<string>() == "Thiếu thông tin dân tộc")!;
        Assert.Equal(2, missingEthnicity["count"]!.GetValue<int>());
        Assert.Equal(5, q["alive"]!.GetValue<int>());
        Assert.Equal(15, q["logic"]!.AsArray().Count);

        // Tuyến tỉnh lọc được theo xã, không lọc theo tỉnh.
        var options = r["filters"]!["options"]!.AsObject();
        Assert.False(options.ContainsKey("province"));
        Assert.Equal(2, options["communeKey"]!.AsArray().Count);
    }

    [Fact]
    public void Filters_and_period_change_the_numbers()
    {
        ImportSample();
        SetProvinceTier();
        var sex = Run(new JsonObject { ["filter"] = new JsonObject { ["sex"] = new JsonArray("Nam") } });
        Assert.Equal(3, sex["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(["Nam"], sex["filters"]!["applied"]!["sex"]!.AsArray().Select(v => v!.GetValue<string>()));

        var y2025 = Run(new JsonObject { ["period"] = new JsonObject { ["y1"] = 2025, ["y2"] = 2025, ["m1"] = 1, ["m2"] = 12, ["full"] = true } });
        Assert.Equal(3, y2025["epi"]!["periodNew"]!.GetValue<int>());
        Assert.Single(y2025["epi"]!["years"]!.AsArray());

        var early = Run(new JsonObject { ["cutoff"] = "2024-12-31" });
        Assert.Equal(2, early["epi"]!["total"]!.GetValue<int>());

        Assert.Throws<BridgeException>(() => Run(new JsonObject { ["filter"] = new JsonObject { ["hoTen"] = new JsonArray("x") } }));
        Assert.Throws<BridgeException>(() => Run(new JsonObject { ["period"] = new JsonObject { ["y1"] = 2025, ["y2"] = 2024, ["m1"] = 1, ["m2"] = 12 } }));
        Assert.Throws<BridgeException>(() => Run(new JsonObject { ["cutoff"] = "31/12/2024" }));
    }

    [Fact]
    public void Commune_tier_compares_with_the_province_and_hides_area_filters()
    {
        ImportSample();
        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[1].Code },
        });
        var r = Run(new JsonObject { ["filter"] = new JsonObject { ["communeKey"] = new JsonArray("x|y") } });
        Assert.Equal(3, r["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(5, r["epi"]!["bench"]!["total"]!.GetValue<int>());
        Assert.Null(r["epi"]!["population"]);
        Assert.False(r["filters"]!["options"]!.AsObject().ContainsKey("communeKey"));
        Assert.False(r["filters"]!["applied"]!.AsObject().ContainsKey("communeKey"));
    }

    /// <summary>Màn Tình hình dịch nhận số liệu các biểu đồ của tab Tình hình dịch HEAD 1.0 và khối so sánh khu vực, cả nước.</summary>
    [Fact]
    public void Run_sends_the_epidemic_charts_and_the_comparison_block()
    {
        ImportSample();
        SetProvinceTier();
        var epi = Run()["epi"]!;
        var charts = epi["charts"]!.AsObject();
        Assert.Equal(
            ["trend", "monthlyPeriod", "regionChart", "periodCompare", "riskTrend", "communeTrend", "sexNew", "ageChart", "routeChart",
                "riskTrend2", "aliveRisk", "deadAge", "deadRisk", "deadCause"],
            charts.Select(c => c.Key));
        var trend = charts["trend"]!;
        Assert.Equal("Xu hướng số ca HIV mới phát hiện và tử vong", trend["title"]!.GetValue<string>());
        Assert.Equal(["2023", "2024", "2025"], trend["labels"]!.AsArray().Select(l => l!.GetValue<string>()));
        Assert.Equal(3, trend["series"]!.AsArray().Count);
        Assert.Null(trend["series"]![0]!["color"]);
        Assert.Equal(1, charts["deadRisk"]!["series"]![0]!["data"]!.AsArray().Sum(v => v!.GetValue<double>()));

        var compare = epi["compare"]!;
        Assert.Equal("TINH", compare["mode"]!.GetValue<string>());
        Assert.True(compare["missing"]!.GetValue<bool>());
        Assert.Equal(4, compare["alive"]!.GetValue<int>());
        Assert.False(compare["region"]!["hasData"]!.GetValue<bool>());
        Assert.Empty(epi["provinces"]!.AsArray());
    }

    /// <summary>Tệp mẫu không có các cột: mục tương ứng gửi null; 10 xã nhiều vấn đề nhất dùng được để lọc theo xã.</summary>
    [Fact]
    public void Quality_extras_are_null_without_their_columns()
    {
        ImportSample();
        SetProvinceTier();
        var q = Run()["quality"]!;
        foreach (var key in new[] { "suspectFlag", "recent", "sites", "transfer" })
        {
            Assert.Null(q[key]);
        }

        Assert.Empty(q["dateWarnings"]!.AsArray());
        var communes = q["communes"]!.AsArray();
        Assert.NotEmpty(communes);
        var flagged = communes.Select(c => c!["flagged"]!.GetValue<int>()).ToList();
        Assert.Equal(flagged.OrderDescending(), flagged);
        var first = communes[0]!;
        Assert.Equal(first["key"]!.GetValue<string>().Split('|')[^1], first["name"]!.GetValue<string>());
        var filtered = Run(new JsonObject { ["filter"] = new JsonObject { ["communeKey"] = new JsonArray(first["key"]!.GetValue<string>()) } });
        Assert.Equal(first["alive"]!.GetValue<int>(), filtered["quality"]!["alive"]!.GetValue<int>());
    }

    /// <summary>Tệp có đủ cột: số của từng mục mới bằng số hồ sơ của danh sách cùng mục (cùng điều kiện như HEAD 1.0).</summary>
    [Fact]
    public void Quality_extras_match_their_record_lists()
    {
        var a = province.Communes[0].Name;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Đối tượng,Đường lây,"
                + "Kết quả XN bằng sinh phẩm nhanh,Kết luận chẩn đoán nhiễm mới,Đồng ý làm XNNM,Nơi lấy máu,Ngày chuyển GSCB,Nghi trùng",
            $"BN101,Nguyễn Văn Một,1990,Nam,{province.Name},{a},05/03/2025,Bệnh nhân lao,Tình dục khác giới,Nhiễm mới,Nhiễm mới,Có,Bệnh viện Phổi,08/03/2025,",
            $"BN102,Trần Thị Hai,1985,Nữ,{province.Name},{a},10/06/2025,,Tình dục khác giới,Nhiễm mới,,Có,Bệnh viện A,20/08/2025,Có",
            $"BN103,Lê Văn Ba,1970,Nam,{province.Name},{a},01/07/2025,,Tình dục khác giới,Nhiễm lâu,Nhiễm lâu,Có,Bệnh viện A,15/12/2025,",
            $"BN104,Phạm Văn Bốn,2001,Nam,{province.Name},{a},12/13/2025,,Tình dục khác giới,,,,,,",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_du_cot.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var q = Run()["quality"]!;
        int Total(string item) => Records(new JsonObject { ["item"] = item })["total"]!.GetValue<int>();
        Assert.Single(q["dateWarnings"]!.AsArray());
        Assert.Equal(Total("suspectFlag"), q["suspectFlag"]!.GetValue<int>());
        Assert.Equal(1, q["suspectFlag"]!.GetValue<int>());

        var recent = q["recent"]!;
        Assert.Equal(3, recent["tested"]!.GetValue<int>());
        Assert.Equal(Total("xnnm.tb"), recent["tbAids"]!.GetValue<int>());
        Assert.Equal(1, recent["tbAids"]!.GetValue<int>());
        Assert.Equal(2, recent["rtri"]!.GetValue<int>());
        Assert.Equal(Total("xnnm.rtri"), recent["rtriNoConclusion"]!.GetValue<int>());
        Assert.Equal(1, recent["rtriNoConclusion"]!.GetValue<int>());

        var transfer = q["transfer"]!;
        var counts = transfer["counts"]!.AsArray().Select(c => c!.GetValue<int>()).ToList();
        for (var g = 0; g < 4; g++)
        {
            Assert.Equal(Total($"transfer.{g}"), counts[g]);
        }

        Assert.True(counts.Sum() <= transfer["base"]!.GetValue<int>());
        Assert.Equal(["≤7 ngày", "8–30 ngày", "31–90 ngày", ">90 ngày"], transfer["labels"]!.AsArray().Select(l => l!.GetValue<string>()));

        var site = Assert.Single(q["sites"]!.AsArray())!;
        Assert.Equal("Bệnh viện Phổi", site["site"]!.GetValue<string>());
        Assert.Equal(2025, site["year"]!.GetValue<int>());
        Assert.Equal(1, site["count"]!.GetValue<int>());

        var byYear = q["xnnm"]!["byYear"]!.AsArray();
        var steps = q["xnnm"]!["steps"]!.AsArray().Select(s => s!["value"]!.GetValue<int>()).ToList();
        for (var i = 0; i < 5; i++)
        {
            Assert.Equal(steps[i], byYear.Sum(y => y!["values"]![i]!.GetValue<int>()));
        }
    }

    private JsonNode KvpnSet(JsonObject p) => analysis.Begin("analysis.kvpnSet", p, work.CurrentTier())()!;

    /// <summary>Số khu vực, cả nước được kiểm tra, lưu theo cách so sánh của tuyến và dùng cho màn hình, tệp xuất.</summary>
    [Fact]
    public void Kvpn_numbers_are_checked_saved_and_used()
    {
        ImportSample();
        SetProvinceTier();
        var saved = KvpnSet(new JsonObject
        {
            ["natAlive"] = "250000", ["natDead"] = "110000", ["natDate"] = "2025-06-30", ["regAlive"] = " 98000 ", ["regDead"] = "41000",
        });
        Assert.Equal("98000", saved["regAlive"]!.GetValue<string>());
        Assert.Equal("", saved["regDate"]!.GetValue<string>());

        var compare = Run()["epi"]!["compare"]!;
        Assert.False(compare["missing"]!.GetValue<bool>());
        Assert.Equal(98000, compare["region"]!["alive"]!.GetValue<double>());
        Assert.Equal("30/06/2025", compare["national"]!["date"]!.GetValue<string>());
        // Ngày khu vực để trống: lấy ngày tính như HEAD 1.0.
        Assert.Equal("20/09/2025", compare["region"]!["date"]!.GetValue<string>());
        Assert.Equal("250000", compare["inputs"]!["natAlive"]!.GetValue<string>());

        foreach (var bad in new JsonObject[]
        {
            new() { ["natAlive"] = "12a" },
            new() { ["natAlive"] = "007" },
            new() { ["natAlive"] = "-5" },
            new() { ["natAlive"] = "123456789" },
            new() { ["natDate"] = "2025-13-01" },
            new() { ["natAlive"] = 5 },
        })
        {
            Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => KvpnSet(bad)).Code);
        }

        // Số cũ vẫn giữ sau các lần gửi sai.
        Assert.Equal(250000, Run()["epi"]!["compare"]!["national"]!["alive"]!.GetValue<double>());

        // Tuyến xã so với toàn tỉnh tính từ tệp: không nhập số.
        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[1].Code },
        });
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => KvpnSet(new JsonObject())).Code);
        var xa = Run()["epi"]!["compare"]!;
        Assert.Equal("XA", xa["mode"]!.GetValue<string>());
        Assert.Equal(5, xa["region"]!["alive"]!.GetValue<double>() + xa["region"]!["dead"]!.GetValue<double>());
    }

    /// <summary>
    /// Bản đồ theo xã: hồ sơ của tỉnh ghép vào hai xã có ranh giới, số liệu theo thứ tự xã của analysis.mapShapes; lọc
    /// theo một xã thì các xã khác ngoài bộ lọc địa bàn.
    /// </summary>
    [Fact]
    public void Map_puts_records_into_communes_with_shapes_in_the_same_order()
    {
        ImportSample();
        SetProvinceTier();
        var map = Run()["map"]!["epi"]!;
        Assert.Equal(0, map["unmatched"]!.GetValue<int>());
        var key = map["key"]!.GetValue<string>();
        var shapes = analysis.Begin("analysis.mapShapes", new JsonObject { ["key"] = key }, work.CurrentTier())()!;
        var units = shapes["units"]!.AsArray();
        Assert.Equal(units.Count, map["inFilter"]!.AsArray().Count);
        Assert.All(map["inFilter"]!.AsArray(), x => Assert.True(x!.GetValue<bool>()));
        Assert.StartsWith("M", units[0]!["d"]!.GetValue<string>(), StringComparison.Ordinal);

        double[] Values(JsonNode m, string id) =>
            [.. m["metrics"]!.AsArray().First(x => x!["id"]!.GetValue<string>() == id)!["values"]!.AsArray().Select(v => v?.GetValue<double>() ?? 0)];
        var alive = Values(map, "alive");
        Assert.Equal(4, alive.Sum());
        Assert.Equal(2, alive.Count(v => v > 0));
        Assert.Equal(1, Values(map, "dead").Sum());

        // Chỉ số chất lượng tính trên dữ liệu thô còn sống (có cả bản ghi trùng BN006).
        var flag = map.Root["map"]!["quality"]!["fields"]!.AsArray().First(x => x!["id"]!.GetValue<string>() == "flag")!;
        Assert.Equal(5, flag["denominators"]!.AsArray().Sum(v => v!.GetValue<int>()));

        // Lọc theo một xã: chỉ xã đó trong bộ lọc địa bàn, các xã khác không có số.
        var hit = Enumerable.Range(0, units.Count).First(i => alive[i] > 0);
        var communeKey = map["communeKeys"]!.AsArray()[hit]!.AsArray()[0]!.GetValue<string>();
        var one = Run(new JsonObject { ["filter"] = new JsonObject { ["communeKey"] = new JsonArray(communeKey) } })["map"]!["epi"]!;
        var inFilter = one["inFilter"]!.AsArray().Select(x => x!.GetValue<bool>()).ToArray();
        Assert.Equal(1, inFilter.Count(x => x));
        Assert.True(inFilter[hit]);
        Assert.Null(one["metrics"]!.AsArray()[0]!["values"]!.AsArray()[hit == 0 ? 1 : 0]);

        var e = Assert.Throws<BridgeException>(() => analysis.Begin("analysis.mapShapes", new JsonObject { ["key"] = "79,xx" }, null)());
        Assert.Equal("analysis.invalid", e.Code);
    }

    /// <summary>
    /// Lớp tỉnh (concept docs/concept/BanDoTinh.html): tuyến Trung ương chưa lọc tỉnh vẽ đủ 34 tỉnh (tỉnh không có hồ sơ là 0),
    /// có <c>byProvince</c> theo thứ tự tỉnh; hồ sơ biết tỉnh mà không ghép được xã vẫn tính vào tỉnh, hồ sơ không rõ tỉnh đếm
    /// riêng; lọc hai tỉnh thì bản đồ chỉ còn hai tỉnh đó; lọc một tỉnh thì không còn lớp tỉnh.
    /// </summary>
    [Fact]
    public void Map_of_two_provinces_has_a_province_layer_counting_records_by_province()
    {
        var other = AreaCatalog.Default.FindProvince("01")!;
        var a = province.Communes[0].Name;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Ngày tử vong,Đối tượng,Đường lây,Dân tộc,Số CCCD",
            $"BN001,Nguyễn Văn Thử,1990,Nam,{province.Name},{a},05/03/2024,,,Tình dục khác giới,Kinh,079090000001",
            $"BN002,Trần Thị Mẫu,1985,Nữ,{province.Name},{a},10/06/2025,,,Tình dục khác giới,Kinh,079185000002",
            $"BN003,Lê Văn Giả,1970,Nam,{province.Name},Xã Không Có,01/02/2023,,,Tình dục khác giới,Kinh,079070000003",
            $"BN004,Phạm Văn Bịa,2001,Nam,{other.Name},{other.Communes[0].Name},20/09/2025,,,Tình dục khác giới,Kinh,001201000004",
            "BN005,Đỗ Văn Ngoài,1980,Nam,Tỉnh Khác Xa,Xã Không Có,03/03/2025,,,Tình dục khác giới,Kinh,",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_hai_tinh.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });

        var epi = Run()["map"]!["epi"]!;
        Assert.Equal(2, epi["unmatched"]!.GetValue<int>());
        var layer = epi["byProvince"]!;
        var names = layer["provinces"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray();
        Assert.Equal(CommuneShapes.Default.Provinces.Count, names.Length);
        Assert.Equal(34, names.Length);
        Assert.Equal(1, layer["unknown"]!.GetValue<int>());
        var at = Array.FindIndex(names, n => n.Contains("Hồ Chí Minh", StringComparison.Ordinal));
        Assert.True(at >= 0, string.Join(", ", names));
        double?[] Values(JsonNode m, string id) =>
            [.. m["metrics"]!.AsArray().First(x => x!["id"]!.GetValue<string>() == id)!["values"]!.AsArray().Select(v => v?.GetValue<double>())];
        var hanoi = Array.FindIndex(names, n => n.Contains("Hà Nội", StringComparison.Ordinal));
        var alive = Values(layer, "alive");
        Assert.Equal(3, alive[at]);
        Assert.Equal(1, alive[hanoi]);
        Assert.Equal(4, alive.Sum(v => v ?? 0));
        Assert.Equal(32, alive.Count(v => v == 0));
        // Lớp xã chỉ có 3 hồ sơ ghép được xã; lớp tỉnh thêm BN003 (biết tỉnh, không ghép được xã).
        Assert.Equal(3, Values(epi, "alive").Sum(v => v ?? 0));
        Assert.Equal(province.Name, layer["filterValues"]!.AsArray()[at]!.AsArray().Single()!.GetValue<string>());
        Assert.NotNull(Run()["map"]!["quality"]!["byProvince"]);

        // Lọc hai tỉnh: chỉ hai tỉnh đó.
        var two = Run(new JsonObject { ["filter"] = new JsonObject { ["province"] = new JsonArray(province.Name, other.Name) } })["map"]!["epi"]!;
        Assert.Equal(2, two["byProvince"]!["provinces"]!.AsArray().Count);

        // Tuyến tỉnh: như HEAD 1.0, chỉ tỉnh có hồ sơ (ở đây chỉ tỉnh của tuyến).
        SetProvinceTier();
        Assert.Null(Run()["map"]!["epi"]!["byProvince"]);
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });

        // Lọc một tỉnh: bản đồ một tỉnh, không có lớp tỉnh.
        var one = Run(new JsonObject { ["filter"] = new JsonObject { ["province"] = new JsonArray(province.Name) } })["map"]!;
        Assert.Null(one["epi"]!["byProvince"]);
        Assert.Null(one["quality"]!["byProvince"]);
    }

    /// <summary>
    /// D10: ảnh bản đồ gửi kèm lớp và tầng đang xem. Lớp tỉnh: trang Excel theo Tỉnh/TP (một dòng mỗi tỉnh trong bộ lọc), ghi
    /// tầng ở dòng ghi chú; lớp xã hoặc thiếu trường: bảng theo xã như trước. Lớp, tầng sai kiểu bị từ chối.
    /// </summary>
    [Fact]
    public void D10_map_sheet_follows_layer_and_level_being_viewed()
    {
        var other = AreaCatalog.Default.FindProvince("01")!;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Ngày tử vong,Đối tượng,Đường lây,Dân tộc,Số CCCD",
            $"BN001,Nguyễn Văn Thử,1990,Nam,{province.Name},{province.Communes[0].Name},05/03/2024,,,Tình dục khác giới,Kinh,079090000001",
            $"BN002,Phạm Văn Bịa,2001,Nam,{other.Name},{other.Communes[0].Name},20/09/2025,,,Tình dục khác giới,Kinh,001201000004",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_d10.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });

        ExportFile Export(string only, JsonObject picture, JsonObject? filter = null) => analysis.BeginExport("analysis.exportCharts", new JsonObject
        {
            ["only"] = only,
            ["maps"] = new JsonObject { [only == "mapSvg" ? "epi" : "quality"] = picture },
            ["filter"] = filter ?? new JsonObject(),
        }, work.CurrentTier())();
        JsonObject Picture(string metric, string? layer, string? at)
        {
            var o = new JsonObject { ["metric"] = metric, ["png"] = TinyPng, ["ratio"] = 0.7 };
            if (layer is not null)
            {
                o["layer"] = layer;
            }

            if (at is not null)
            {
                o["path"] = at;
            }

            return o;
        }

        // Toàn quốc, lớp tỉnh: một dòng mỗi tỉnh (tập tỉnh của tệp Excel như HEAD 1.0: tỉnh có hồ sơ), không có cột xã.
        var national = Sheet(Export("mapSvg", Picture("alive", "province", "Toàn quốc")), 2);
        Assert.Contains("Bản đồ chỉ số HIV theo tỉnh/thành phố", national);
        Assert.Contains("Tầng: Toàn quốc.", national);
        Assert.Contains("Bảng theo Tỉnh/TP (2 Tỉnh/TP)", national);
        Assert.DoesNotContain("Xã/Phường", national);
        Assert.DoesNotContain(province.Communes[0].Name, national);
        var quality = Sheet(Export("qmapSvg", Picture("flag", "province", "Toàn quốc")), 2);
        Assert.Contains("Bảng theo Tỉnh/TP", quality);
        Assert.DoesNotContain("Xã/Phường", quality);

        // Một tỉnh, lớp xã: bảng theo xã của tỉnh đó, tầng ghi đủ.
        var one = Sheet(Export("mapSvg", Picture("alive", "commune", $"Toàn quốc › {province.Name}"),
            new JsonObject { ["province"] = new JsonArray(province.Name) }), 2);
        Assert.Contains($"Tầng: Toàn quốc › {province.Name}.", one);
        Assert.Contains("Xã/Phường", one);
        Assert.Contains(province.Communes[0].Name, one);
        Assert.DoesNotContain(other.Communes[0].Name, one);

        // Thiếu lớp, tầng: như 2.0.2 (theo xã, không ghi tầng). PHCR luôn theo xã.
        var old = Sheet(Export("mapSvg", Picture("alive", null, null)), 2);
        Assert.Contains("Bản đồ chỉ số HIV theo xã/phường", old);
        Assert.DoesNotContain("Tầng:", old);
        Assert.Contains("Bản đồ chỉ số HIV theo xã/phường — Cảnh báo dịch", Sheet(Export("mapSvg", Picture("phcr", "province", "Toàn quốc")), 2));

        foreach (var bad in new[] { Picture("alive", "vung", null), Picture("alive", null, ""), Picture("alive", null, "a\nb"), Picture("alive", null, new string('x', 301)) })
        {
            Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => Export("mapSvg", bad)).Code);
        }
    }

    private JsonNode Records(JsonObject p) => analysis.Begin("analysis.records", p, work.CurrentTier())()!;

    private static string Codes(JsonNode list) =>
        string.Join(",", list["rows"]!.AsArray().Select(r => r!["code"]!.GetValue<string>()));

    [Fact]
    public void Record_lists_are_only_for_tiers_that_may_see_identities()
    {
        ImportSample();
        var p = new JsonObject { ["item"] = "missing.4" };
        Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(() => Records(p)).Code);

        // Tuyến Viện (VIEN) bị từ chối ở phía C#; kể cả tham số client tự gửi tier="TW" vẫn không vượt qua được.
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(() => Records(new JsonObject { ["item"] = "missing.4", ["tier"] = "TW" })).Code);
        Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(
            () => analysis.Begin("analysis.record", new JsonObject { ["item"] = "missing.4", ["src"] = 6 }, work.CurrentTier())()).Code);

        // LECH-22: tuyến Trung ương (TW) xem được danh sách và chi tiết hồ sơ có định danh.
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        Assert.Equal("BN005,BN006", Codes(Records(p)));
        var twDetail = analysis.Begin("analysis.record", new JsonObject { ["item"] = "missing.4", ["src"] = 6 }, work.CurrentTier())()!;
        Assert.Equal("BN005", twDetail["code"]!.GetValue<string>());

        SetProvinceTier();
        Assert.Equal("BN005,BN006", Codes(Records(p)));
        session.Lock(LockReason.Manual);
        Assert.Equal("locked", Assert.Throws<BridgeException>(() => Records(p)).Code);
    }

    [Fact]
    public void Province_list_searches_filters_by_commune_and_explains_each_record()
    {
        ImportSample();
        SetProvinceTier();
        var list = Records(new JsonObject { ["item"] = "missing.4" });
        Assert.Equal(2, list["total"]!.GetValue<int>());
        Assert.Equal("Thiếu thông tin dân tộc", list["item"]!["label"]!.GetValue<string>()[3..]);
        var row = list["rows"]![0]!;
        Assert.Equal("Hoàng Thị Thử", row["name"]!.GetValue<string>());
        Assert.Equal("1995", row["birth"]!.GetValue<string>());
        Assert.Equal("12/04/2025", row["dx"]!.GetValue<string>());
        Assert.Equal(province.Communes[1].Name, list["communes"]![0]!["label"]!.GetValue<string>());

        // Tìm không dấu theo họ tên hoặc mã; lọc theo xã; trang quá số trang thì về trang cuối.
        Assert.Equal("BN005,BN006", Codes(Records(new JsonObject { ["item"] = "missing.4", ["search"] = "hoang thi" })));
        Assert.Equal("BN006", Codes(Records(new JsonObject { ["item"] = "missing.4", ["search"] = "bn006" })));
        var other = province.Name + "|" + province.Communes[0].Name;
        var none = Records(new JsonObject { ["item"] = "missing.4", ["commune"] = other, ["page"] = 3 });
        Assert.Equal(0, none["matched"]!.GetValue<int>());
        Assert.Equal(0, none["page"]!.GetValue<int>());

        // Mục trùng lặp ghi lý do; mục cờ lỗi ghi nội dung cần rà soát.
        var dup = Records(new JsonObject { ["item"] = "dup.cccd" });
        Assert.Equal("BN006", Codes(dup));
        Assert.Equal("Gộp trùng bước CCCD với dòng 6", dup["rows"]![0]!["note"]!.GetValue<string>());
        Assert.Equal("BN004", Codes(Records(new JsonObject { ["item"] = "cccdInvalid" })));

        var detail = analysis.Begin("analysis.record", new JsonObject { ["item"] = "dup.cccd", ["src"] = 7 }, work.CurrentTier())()!;
        Assert.Equal("BN006", detail["code"]!.GetValue<string>());
        Assert.Contains("Gộp trùng bước CCCD với dòng 6", detail["duplicates"]!.AsArray().Select(d => d!.GetValue<string>()));
        var items = detail["items"]!.AsArray().Select(i => i!["id"]!.GetValue<string>()).ToList();
        Assert.Contains("missing.4", items);
        Assert.DoesNotContain("dup.cccd", items);
        Assert.DoesNotContain("dup", items);
        Assert.Contains(detail["fields"]!.AsArray(), f => f!["label"]!.GetValue<string>() == "Số CCCD" && f["value"]!.GetValue<string>() == "079195000005");

        // Hồ sơ ngoài phạm vi tuyến, mục không có.
        Assert.Equal("analysis.notFound", Assert.Throws<BridgeException>(
            () => analysis.Begin("analysis.record", new JsonObject { ["item"] = "missing.4", ["src"] = 8 }, work.CurrentTier())()).Code);
        Assert.Equal("analysis.noItem", Assert.Throws<BridgeException>(() => Records(new JsonObject { ["item"] = "xyz" })).Code);
    }

    [Fact]
    public void Result_holds_no_personal_fields()
    {
        ImportSample();
        SetProvinceTier();
        var text = Run().ToJsonString();
        foreach (var personal in new[] { "Nguyễn Văn Thử", "BN001", "079090000001", "Hoàng Thị Thử" })
        {
            Assert.DoesNotContain(personal, text, StringComparison.Ordinal);
        }
    }

    /// <summary>
    /// Kết quả nạp chuyển từ bước nhập và kết quả nạp lại từ dòng gốc trong CSDL cho cùng một kết quả phân tích; đổi tuyến
    /// dùng lại kết quả nạp mà số liệu vẫn như tính mới.
    /// </summary>
    [Fact]
    public void Adopted_intake_and_tier_changes_give_the_same_results_as_a_fresh_load()
    {
        SetProvinceTier();
        Adopt(true);
        var filter = new JsonObject { ["filter"] = new JsonObject { ["sex"] = new JsonArray("Nam") } };
        var adopted = Run().ToJsonString();
        var adoptedFiltered = Run(filter.DeepClone().AsObject()).ToJsonString();

        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[1].Code },
        });
        var commune = Run().ToJsonString();
        SetProvinceTier();
        Assert.Equal(adopted, Run().ToJsonString());

        analysis.Forget();
        Assert.Equal(adopted, Run().ToJsonString());
        Assert.Equal(adoptedFiltered, Run(filter.DeepClone().AsObject()).ToJsonString());
        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[1].Code },
        });
        analysis.Forget();
        Assert.Equal(commune, Run().ToJsonString());
    }

    [Fact]
    public void Lock_drops_the_cached_records()
    {
        ImportSample();
        SetProvinceTier();
        Run();
        Assert.NotNull(CachedField("loaded"));
        session.Lock(LockReason.Manual);
        Assert.Null(CachedField("loaded"));
    }

    [Fact]
    public void Lock_drops_an_adopted_intake()
    {
        SetProvinceTier();
        Adopt(true);
        Assert.NotNull(CachedField("adopted"));
        session.Lock(LockReason.Manual);
        Assert.Null(CachedField("adopted"));
    }

    private JsonNode Issues(JsonObject? p = null) => analysis.Begin("analysis.issues", p, work.CurrentTier())()!;

    private JsonNode PhcrSet(JsonObject p) => analysis.Begin("analysis.phcrSet", p, work.CurrentTier())()!;

    [Fact]
    public void Issues_list_alerts_thresholds_and_default_phcr_params()
    {
        ImportSample();
        SetProvinceTier();
        var r = Issues();

        // Tuyến tỉnh: 1 bản ghi gộp trùng đạt ngưỡng Vàng (≥1 bản ghi); danh sách xem ở mục gộp trùng của màn Chất lượng.
        var dup = r["issues"]!.AsArray().First(i => i!["code"]!.GetValue<string>() == "TRUNG")!;
        Assert.Equal("yellow", dup["level"]!.GetValue<string>());
        Assert.Equal(1, dup["count"]!.GetValue<int>());
        Assert.Equal("dup", dup["list"]!.GetValue<string>());
        Assert.Equal(7, r["thresholds"]!.AsArray().Count);
        Assert.Equal("≥1 bản ghi", r["thresholds"]!.AsArray().First(t => t!["code"]!.GetValue<string>() == "TRUNG")!["yellow"]!.GetValue<string>());
        Assert.Equal(r["red"]!.GetValue<int>() + r["yellow"]!.GetValue<int>(), r["issues"]!.AsArray().Count);
        Assert.Equal(7, r["issues"]!.AsArray().Select(i => i!["code"]!.GetValue<string>()).Distinct().Count() + r["quiet"]!.AsArray().Count);

        // Ngày chốt 20/09/2025 không phải cuối tháng: tháng T là 08/2025; dữ liệu chưa đủ 48 tháng nền.
        var phcr = r["phcr"]!;
        Assert.Equal("2025-08", phcr["month"]!.GetValue<string>());
        Assert.False(phcr["hasBaseline"]!.GetValue<bool>());
        Assert.Equal(2, phcr["params"]!["minExcess"]!.GetValue<double>());
        Assert.Equal(2, phcr["communes"]!.GetValue<int>());

        // Không có thông tin định danh trong kết quả.
        var text = r.ToJsonString();
        Assert.DoesNotContain("Hoàng Thị Thử", text);
        Assert.DoesNotContain("BN00", text);
    }

    [Fact]
    public void Phcr_params_are_cleaned_saved_and_drive_the_alerts()
    {
        ImportSample();
        SetProvinceTier();
        var saved = PhcrSet(new JsonObject
        {
            ["minExcess"] = -1,
            ["sdMode"] = "population",
            ["evalMonth"] = "9/2025",
            ["minMonthlyByProvince"] = new JsonObject { [province.Name] = 0.6, ["Tỉnh Khác Xa"] = "" },
        });
        Assert.Equal(2, saved["minExcess"]!.GetValue<double>());
        Assert.Equal("population", saved["sdMode"]!.GetValue<string>());
        Assert.Equal("2025-09", saved["evalMonth"]!.GetValue<string>());
        var key = Head.Engine.Issues.Phcr.ProvinceKey(province.Name);
        Assert.Equal(1, saved["minMonthlyByProvince"]![key]!.GetValue<double>());
        Assert.Null(saved["minMonthlyByProvince"]!["khac xa"]);

        // Tháng 09/2025 xã thứ hai có 1 ca (BN004) ≥ ngưỡng tháng 1: cảnh báo Vàng, danh sách hồ sơ là ca của tháng T.
        var r = Issues();
        Assert.Equal("2025-09", r["phcr"]!["month"]!.GetValue<string>());
        Assert.Equal("SD tổng thể (n)", r["phcr"]!["sdLabel"]!.GetValue<string>());
        var alert = r["issues"]!.AsArray().First(i => i!["code"]!.GetValue<string>() == "PHCR_XA")!;
        Assert.Equal("yellow", alert["level"]!.GetValue<string>());
        Assert.Equal(1, alert["phcr"]!["monthT"]!.GetValue<int>());
        var id = alert["list"]!.GetValue<string>();
        Assert.StartsWith("issue.PHCR_XA.", id);
        var list = Records(new JsonObject { ["item"] = id });
        Assert.Equal("BN004", Codes(list));
        Assert.Equal("Vấn đề", list["item"]!["section"]!.GetValue<string>());
        var detail = analysis.Begin("analysis.record", new JsonObject { ["item"] = id, ["src"] = 5 }, work.CurrentTier())()!;
        Assert.Equal("BN004", detail["code"]!.GetValue<string>());

        // LECH-22: tuyến Trung ương thấy cảnh báo và xem được danh sách hồ sơ; tuyến Viện thấy cảnh báo nhưng bị chặn danh sách.
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        Assert.True(Issues()["phcr"]!["byProvince"]!.GetValue<bool>());
        Assert.Equal("BN004", Codes(Records(new JsonObject { ["item"] = id })));

        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        Assert.True(Issues()["phcr"]!["byProvince"]!.GetValue<bool>());
        Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(() => Records(new JsonObject { ["item"] = id })).Code);

        // Mục không còn trong dữ liệu đang xem.
        SetProvinceTier();
        Assert.Equal("analysis.noItem", Assert.Throws<BridgeException>(
            () => Records(new JsonObject { ["item"] = "issue.PHCR_XA.khong-co" })).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(
            () => analysis.Begin("analysis.phcrSet", JsonValue.Create(3), work.CurrentTier())()).Code);

        // Đối tượng rỗng: trở về mặc định.
        Assert.Equal(PhcrDefaults, PhcrSet(new JsonObject()).ToJsonString());
        Assert.Equal(PhcrDefaults, Issues()["phcr"]!["params"]!.ToJsonString());
    }

    [Fact]
    public void Reports_give_the_tables_and_export_the_workbook_with_its_filter_sheet()
    {
        ImportSample();
        SetProvinceTier();
        var p = new JsonObject { ["filter"] = new JsonObject { ["sex"] = new JsonArray("Nam") } };
        var r = analysis.Begin("analysis.reports", p, work.CurrentTier())()!;
        // Bảng 16, 18, 19 chỉ có khi tệp có các cột tương ứng (nơi lấy máu, ngày chuyển GSCB): tệp mẫu có 12 + 5 bảng.
        Assert.Equal(12, r["epiCount"]!.GetValue<int>());
        Assert.Equal(17, r["tables"]!.AsArray().Count);
        Assert.Matches(@"^Bao_cao_HIV_\d{8}\.xlsx$", r["fileName"]!.GetValue<string>());
        Assert.Matches(@"^HEAD_BieuDo_TINH_\d{8}\.xlsx$", r["chartsFile"]!.GetValue<string>());
        Assert.Matches(@"^Trinh_chieu_HIV_\d{8}\.pptx$", r["slidesFile"]!.GetValue<string>());
        Assert.Matches(@"^HIV_Dashboard_Nhung_Web_\d{8}\.html$", r["embedFile"]!.GetValue<string>());
        var filters = r["filters"]!.AsArray();
        Assert.Equal("Giới tính", Assert.Single(filters)!["label"]!.GetValue<string>());
        Assert.Equal("Nam", filters[0]!["value"]!.GetValue<string>());
        var text = r.ToJsonString();
        Assert.DoesNotContain("BN00", text);
        Assert.DoesNotContain("Nguyễn Văn Thử", text);

        // Tệp xuất: trang "Bo loc" rồi 19 bảng; trang đầu ghi tuyến, nguồn, bộ lọc và ghi chú số tham chiếu còn trống.
        var file = analysis.BeginExport("analysis.exportReport", p, work.CurrentTier())();
        Assert.Equal(18, file.Sheets);
        Assert.Equal(r["fileName"]!.GetValue<string>(), file.FileName);
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes)))
        {
            Assert.NotNull(zip.GetEntry("xl/worksheets/sheet18.xml"));
            using var reader = new StreamReader(zip.GetEntry("xl/worksheets/sheet1.xml")!.Open());
            var sheet = reader.ReadToEnd();
            Assert.Contains("BÁO CÁO SỐ LIỆU HIV", sheet);
            Assert.Contains("hivinfo_thu.csv", sheet);
            Assert.Contains("<v>Giới tính</v>", sheet);
            Assert.Contains("Ghi chú đối chiếu", sheet);
            Assert.DoesNotContain("BN00", sheet);
        }

        // Ghi vào thư mục: không ghi đè tệp cùng tên; nhật ký ghi tên tệp, không ghi đường dẫn; nhớ thư mục cho lần sau.
        var folder = Directory.CreateDirectory(Path.Combine(dir.FullName, "xuat")).FullName;
        Assert.Equal(file.FileName, ExportTarget.Write(folder, file.FileName, file.Bytes));
        var second = ExportTarget.Write(folder, file.FileName, file.Bytes);
        Assert.Equal(Path.GetFileNameWithoutExtension(file.FileName) + " (2).xlsx", second);
        analysis.Exported(file, folder, second);
        var entry = session.Database.Audit.Recent().First();
        Assert.Equal(AuditKinds.Export, entry.Kind);
        Assert.Contains(second, entry.Detail);
        Assert.Contains("\"type\":\"report19\"", entry.Detail);
        Assert.DoesNotContain("xuat", entry.Detail);
        Assert.Equal(folder, analysis.BeginExport("analysis.exportReport", p, work.CurrentTier())().Folder);

        // Đường dẫn mạng bị từ chối.
        Assert.True(ExportTarget.IsNetwork(@"\\may-chu\chia-se"));
        Assert.True(ExportTarget.IsNetwork("//may-chu/chia-se"));
        Assert.False(ExportTarget.IsNetwork(folder));
        Assert.Equal("export.network", Assert.Throws<BridgeException>(() => ExportTarget.Write(@"\\may-chu\chia-se", "a.xlsx", [1])).Code);

        // Phiên khóa: không dựng được tệp.
        session.Lock(LockReason.Manual);
        Assert.Throws<BridgeException>(() => analysis.BeginExport("analysis.exportReport", p, work.CurrentTier()));
    }

    [Fact]
    public void Identified_lists_export_only_at_tiers_that_may_see_identities()
    {
        ImportSample();
        var p = new JsonObject();
        string[] methods = ["analysis.exportQuality", "analysis.exportDedup"];
        foreach (var method in methods)
        {
            Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(() => analysis.BeginExport(method, p, work.CurrentTier())).Code);
        }

        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        foreach (var method in methods)
        {
            Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(
                () => analysis.BeginExport(method, new JsonObject { ["tier"] = "TW" }, work.CurrentTier())).Code);
        }

        // LECH-22: tuyến Trung ương (TW) xuất được danh sách chất lượng và danh sách gộp trùng có định danh.
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        var twQuality = analysis.BeginExport("analysis.exportQuality", p, work.CurrentTier())();
        Assert.Equal("qualityList", twQuality.Kind);
        Assert.True(twQuality.Identified);
        Assert.Equal("TW", twQuality.TierId);
        Assert.Equal("Tuyến Trung ương", twQuality.TierLabel);
        var twDedup = analysis.BeginExport("analysis.exportDedup", p, work.CurrentTier())();
        Assert.Equal("dedupList", twDedup.Kind);
        Assert.True(twDedup.Identified);
        Assert.Contains("<v>BN006</v>", Sheet(twDedup, 1));

        SetProvinceTier();

        // Cả danh sách: trang "Muc luc" rồi mỗi mục có hồ sơ một trang; có mã bệnh nhân.
        var all = analysis.BeginExport("analysis.exportQuality", p, work.CurrentTier())();
        Assert.Equal("qualityList", all.Kind);
        Assert.Matches(@"^Danh_sach_chat_luong_du_lieu_\d{8}\.xlsx$", all.FileName);
        Assert.True(all.Sheets > 2);
        Assert.Contains("DANH SÁCH CHẤT LƯỢNG DỮ LIỆU HIV INFO", Sheet(all, 1));

        // Một mục: trang mục lục và trang của mục đó.
        var one = analysis.BeginExport("analysis.exportQuality", new JsonObject { ["item"] = "missing.4" }, work.CurrentTier())();
        Assert.Equal(2, one.Sheets);
        Assert.Equal(2, one.Rows);
        // Mục không có cột lỗi logic: không có cột Mã BN, có họ tên và số dòng của tệp.
        var sheet = Sheet(one, 2);
        Assert.Contains("<v>Hoàng Thị Thử</v>", sheet);
        Assert.DoesNotContain("BN005", sheet);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(
            () => analysis.BeginExport("analysis.exportQuality", new JsonObject { ["item"] = "issue.PHCR_XA.x" }, work.CurrentTier())).Code);
        Assert.Equal("analysis.noItem", Assert.Throws<BridgeException>(
            () => analysis.BeginExport("analysis.exportQuality", new JsonObject { ["item"] = "khong-co" }, work.CurrentTier())()).Code);

        // Gộp trùng: BN006 gộp vào BN005 ở bước CCCD.
        var dedup = analysis.BeginExport("analysis.exportDedup", p, work.CurrentTier())();
        Assert.Equal("dedupList", dedup.Kind);
        Assert.Matches(@"^HEAD_DS_gop_trung_\d{8}\.xlsx$", dedup.FileName);
        Assert.Equal(2, dedup.Rows);
        sheet = Sheet(dedup, 1);
        Assert.Contains("<v>Ca chính</v>", sheet);
        Assert.Contains("<v>Đã gộp</v>", sheet);
        Assert.Contains("<v>BN006</v>", sheet);

        // Lọc theo xã không có hồ sơ trùng: danh sách rỗng.
        var other = new JsonObject { ["filter"] = new JsonObject { ["sex"] = new JsonArray("Nam") } };
        Assert.Equal(0, analysis.BeginExport("analysis.exportDedup", other, work.CurrentTier())().Rows);
    }

    [Fact]
    public void Nd30_reports_follow_the_session_tier_keep_the_header_and_hold_no_identities()
    {
        ImportSample();
        var p = new JsonObject();

        // Tuyến tỉnh: báo cáo tuyến, thể thức mặc định của tuyến tỉnh.
        SetProvinceTier();
        var info = analysis.Begin("analysis.reports", p, work.CurrentTier())()!["nd30"]!;
        Assert.Equal("tier", info["kind"]!.GetValue<string>());
        Assert.Equal("Báo cáo tuyến tỉnh", info["title"]!.GetValue<string>());
        Assert.Matches(@"^Bao_cao_HIV_tuyen_tinh_\d{8}\.docx$", info["docx"]!.GetValue<string>());
        Assert.Equal("GIÁM ĐỐC", info["header"]!["signerTitle"]!.GetValue<string>());

        var header = new JsonObject { ["parentAgency"] = "SỞ Y TẾ THỬ", ["issuingAgency"] = " TRUNG TÂM THỬ ", ["signerTitle"] = "" };
        var word = analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "docx", ["header"] = header }, work.CurrentTier())();
        Assert.Equal("nd30Tier", word.Kind);
        Assert.Equal(info["docx"]!.GetValue<string>(), word.FileName);
        var document = Part(word, "word/document.xml");
        Assert.Contains("SỞ Y TẾ THỬ", document);
        Assert.Contains("TRUNG TÂM THỬ", document);
        Assert.Contains("GIÁM ĐỐC", document);
        Assert.DoesNotContain("BN00", document);
        Assert.DoesNotContain("Nguyễn Văn Thử", document);

        // Thể thức đã dùng được giữ cho lần sau (ô trống thì hiện mặc định), mất khi khóa phiên.
        info = analysis.Begin("analysis.reports", p, work.CurrentTier())()!["nd30"]!;
        Assert.Equal("SỞ Y TẾ THỬ", info["header"]!["parentAgency"]!.GetValue<string>());
        Assert.Equal("TRUNG TÂM THỬ", info["header"]!["issuingAgency"]!.GetValue<string>());
        Assert.Equal("GIÁM ĐỐC", info["header"]!["signerTitle"]!.GetValue<string>());

        var excel = analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "xlsx" }, work.CurrentTier())();
        Assert.Equal(info["xlsx"]!.GetValue<string>(), excel.FileName);
        Assert.Contains("SỞ Y TẾ THỬ", Part(excel, "xl/worksheets/sheet1.xml"));
        Assert.DoesNotContain("BN00", Sheet(excel, 1));

        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(
            () => analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "pdf" }, work.CurrentTier())).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => analysis.BeginExport(
            "analysis.exportNd30", new JsonObject { ["format"] = "docx", ["header"] = new JsonObject { ["signerTitle"] = new string('A', 201) } },
            work.CurrentTier())).Code);

        // Trung ương: báo cáo toàn quốc, không nêu tên xã.
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        info = analysis.Begin("analysis.reports", p, work.CurrentTier())()!["nd30"]!;
        Assert.Equal("Báo cáo toàn quốc", info["title"]!.GetValue<string>());
        Assert.Equal("CỤC TRƯỞNG", info["header"]!["signerTitle"]!.GetValue<string>());
        var central = Part(analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "docx" }, work.CurrentTier())(), "word/document.xml");
        Assert.Contains("TOÀN QUỐC", central, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(province.Communes[1].Name, central);

        // Tuyến xã: báo cáo rút gọn tuyến xã, không có thể thức để sửa.
        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[1].Code },
        });
        info = analysis.Begin("analysis.reports", p, work.CurrentTier())()!["nd30"]!;
        Assert.Equal("xa", info["kind"]!.GetValue<string>());
        Assert.Null(info["header"]);
        var xa = analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "docx", ["header"] = header.DeepClone() }, work.CurrentTier())();
        Assert.Equal("nd30Xa", xa.Kind);
        Assert.Matches(@"^Bao_cao_HIV_tuyen_xa_\d{8}\.docx$", xa.FileName);
        Assert.DoesNotContain("SỞ Y TẾ THỬ", Part(xa, "word/document.xml"));
        Assert.Equal("nd30Xa", analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "xlsx" }, work.CurrentTier())().Kind);

        session.Lock(LockReason.Manual);
        session.Unlock("mat-khau-thu-nghiem-1");
        SetProvinceTier();
        info = analysis.Begin("analysis.reports", p, work.CurrentTier())()!["nd30"]!;
        Assert.Equal("SỞ Y TẾ ......", info["header"]!["parentAgency"]!.GetValue<string>());
    }

    /// <summary>Ảnh PNG 1 × 1 điểm thay cho ảnh bản đồ giao diện vẽ.</summary>
    private const string TinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    [Fact]
    public void Chart_workbook_and_slides_hold_only_aggregates_and_take_the_map_picture()
    {
        ImportSample();
        SetProvinceTier();
        var maps = new JsonObject
        {
            ["epi"] = new JsonObject { ["metric"] = "cumulative", ["png"] = TinyPng, ["ratio"] = 0.7 },
            ["quality"] = new JsonObject { ["metric"] = "missId", ["png"] = TinyPng, ["ratio"] = 0.7 },
        };

        // Excel biểu đồ: trang bộ lọc, bản đồ chỉ số, các biểu đồ, bản đồ chất lượng; có ảnh trong tệp.
        var charts = analysis.BeginExport("analysis.exportCharts", new JsonObject { ["maps"] = maps.DeepClone() }, work.CurrentTier())();
        Assert.Equal("charts", charts.Kind);
        Assert.Matches(@"^HEAD_BieuDo_TINH_\d{8}\.xlsx$", charts.FileName);
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(charts.Bytes)))
        {
            Assert.Equal(2, zip.Entries.Count(e => e.FullName.EndsWith(".png", StringComparison.Ordinal)));
            Assert.Contains(zip.Entries, e => e.FullName.StartsWith("xl/charts/chart", StringComparison.Ordinal));
            foreach (var e in zip.Entries.Where(e => e.FullName.EndsWith(".xml", StringComparison.Ordinal)))
            {
                using var reader = new StreamReader(e.Open());
                var text = reader.ReadToEnd();
                Assert.DoesNotContain("BN00", text);
                Assert.DoesNotContain("Nguyễn Văn Thử", text);
            }
        }

        // Trình chiếu: bìa, tổng quan, bản đồ, mỗi biểu đồ một slide có biểu đồ PowerPoint.
        var slides = analysis.BeginExport("analysis.exportSlides", new JsonObject { ["maps"] = maps.DeepClone() }, work.CurrentTier())();
        Assert.Equal("slides", slides.Kind);
        Assert.Matches(@"^Trinh_chieu_HIV_\d{8}\.pptx$", slides.FileName);
        Assert.Equal(3 + slides.Rows, slides.Sheets);
        Assert.True(slides.Rows > 0);
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(slides.Bytes)))
        {
            Assert.Equal(slides.Sheets, zip.Entries.Count(e => e.FullName.StartsWith("ppt/slides/slide", StringComparison.Ordinal) && e.FullName.EndsWith(".xml", StringComparison.Ordinal)));
            Assert.Equal(slides.Rows, zip.Entries.Count(e => e.FullName.StartsWith("ppt/charts/chart", StringComparison.Ordinal) && e.FullName.EndsWith(".xml", StringComparison.Ordinal)));
            Assert.NotNull(zip.GetEntry("ppt/media/image-3-1.png"));
            Assert.Contains("Lũy tích", Part(slides, "ppt/slides/slide3.xml"));
            foreach (var e in zip.Entries.Where(e => e.FullName.EndsWith(".xml", StringComparison.Ordinal)))
            {
                using var reader = new StreamReader(e.Open());
                var text = reader.ReadToEnd();
                Assert.DoesNotContain("BN00", text);
                Assert.DoesNotContain("Nguyễn Văn Thử", text);
            }
        }

        // Không gửi ảnh: không có slide bản đồ.
        var plain = analysis.BeginExport("analysis.exportSlides", new JsonObject(), work.CurrentTier())();
        Assert.Equal(2 + plain.Rows, plain.Sheets);

        // Ảnh không phải PNG, chỉ số lạ: từ chối.
        var bad = new JsonObject { ["epi"] = new JsonObject { ["metric"] = "cumulative", ["png"] = "AAAA", ["ratio"] = 0.7 } };
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(
            () => analysis.BeginExport("analysis.exportSlides", new JsonObject { ["maps"] = bad }, work.CurrentTier())).Code);
        var unknown = new JsonObject { ["epi"] = new JsonObject { ["metric"] = "khong-co", ["png"] = TinyPng, ["ratio"] = 0.7 } };
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(
            () => analysis.BeginExport("analysis.exportSlides", new JsonObject { ["maps"] = unknown }, work.CurrentTier())()).Code);

        // Tuyến không được xuất danh sách định danh vẫn xuất được biểu đồ và trình chiếu (chỉ có số tổng hợp).
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        Assert.Equal("slides", analysis.BeginExport("analysis.exportSlides", new JsonObject(), work.CurrentTier())().Kind);
        Assert.Equal("charts", analysis.BeginExport("analysis.exportCharts", new JsonObject(), work.CurrentTier())().Kind);
    }

    [Fact]
    public void Embed_page_holds_only_aggregates_and_is_blocked_when_identities_leak()
    {
        ImportSample();
        SetProvinceTier();

        // Mã nhúng để chép: số xã, số ô, tên tệp; số liệu nén trong thẻ script, không có mã hồ sơ hay họ tên.
        var code = analysis.Begin("analysis.embedCode", new JsonObject { ["embed"] = new JsonObject { ["title"] = "Tình hình dịch" } },
            work.CurrentTier())()!;
        var snippet = code["code"]!.GetValue<string>();
        Assert.StartsWith("<div class=\"hivx\" data-hivx><style>", snippet);
        Assert.True(code["communes"]!.GetValue<int>() >= 2);
        Assert.True(code["units"]!.GetValue<int>() >= code["communes"]!.GetValue<int>());
        Assert.Matches(@"^HIV_Dashboard_Nhung_Web_\d{8}\.html$", code["fileName"]!.GetValue<string>());
        var packed = System.Text.RegularExpressions.Regex.Match(snippet, "class=\"hivx-gz\">([^<]+)</script>").Groups[1].Value;
        var data = Head.Export.Embed.EmbedPage.Unpack(packed);
        Assert.Equal("Tình hình dịch", data["title"]!.GetValue<string>());
        Assert.NotNull(data["map"]);
        var text = data.ToJsonString();
        Assert.DoesNotContain("BN00", text);
        Assert.DoesNotContain("Nguyễn Văn Thử", text);
        Assert.DoesNotContain("079090000001", text);

        // Trang đứng riêng; tắt bản đồ thì số liệu không có bản đồ.
        var page = analysis.BeginExport(
            "analysis.exportEmbed", new JsonObject { ["embed"] = new JsonObject { ["title"] = "", ["map"] = false } }, work.CurrentTier())();
        Assert.Equal("embedHtml", page.Kind);
        Assert.Matches(@"^HIV_Dashboard_Nhung_Web_\d{8}\.html$", page.FileName);
        var html = System.Text.Encoding.UTF8.GetString(page.Bytes);
        Assert.StartsWith("<!doctype html><html lang=\"vi\">", html);
        Assert.Contains("<title>Tình hình dịch HIV</title>", html);
        var noMap = Head.Export.Embed.EmbedPage.Unpack(
            System.Text.RegularExpressions.Regex.Match(html, "class=\"hivx-gz\">([^<]+)</script>").Groups[1].Value);
        Assert.Null(noMap["map"]);
        Assert.False(noMap["opt"]!["map"]!.GetValue<bool>());

        // Tiêu đề mang họ tên hay số CCCD của một hồ sơ: chặn, không trả mã hay tệp.
        Assert.Equal("analysis.identified", Assert.Throws<BridgeException>(() => analysis.Begin(
            "analysis.embedCode", new JsonObject { ["embed"] = new JsonObject { ["title"] = "Báo cáo nguyễn văn thử" } }, work.CurrentTier())()).Code);
        var blocked = Assert.Throws<BridgeException>(() => analysis.BeginExport(
            "analysis.exportEmbed", new JsonObject { ["embed"] = new JsonObject { ["title"] = "Số 079090000001" } }, work.CurrentTier())());
        Assert.Equal("analysis.identified", blocked.Code);
        Assert.Equal("Đã chặn xuất: phát hiện dữ liệu định danh (CCCD).", blocked.Message);

        // Tùy chọn sai kiểu: từ chối.
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => analysis.BeginExport(
            "analysis.exportEmbed", new JsonObject { ["embed"] = new JsonObject { ["kpi"] = "có" } }, work.CurrentTier())).Code);

        // Tuyến không được xuất danh sách định danh vẫn xuất được trang nhúng (chỉ có số tổng hợp).
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        Assert.Equal("embedHtml", analysis.BeginExport("analysis.exportEmbed", new JsonObject(), work.CurrentTier())().Kind);
    }

    private static string Part(ExportFile file, string path)
    {
        using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes));
        using var reader = new StreamReader(zip.GetEntry(path)!.Open());
        return reader.ReadToEnd();
    }

    private static string Sheet(ExportFile file, int n)
    {
        using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes));
        using var reader = new StreamReader(zip.GetEntry($"xl/worksheets/sheet{n}.xml")!.Open());
        return reader.ReadToEnd();
    }

    private const string PhcrDefaults = """{"minExcess":2,"sdMode":"sample","evalMonth":"","minMonthlyByProvince":{}}""";

    private object? CachedField(string name)
    {
        var value = typeof(AnalysisBridge).GetField(name, System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.GetValue(analysis);
        return value is ISessionCacheSlot slot ? slot.PeekValue() : value;
    }

    // Chỉ báo khi mở dữ liệu (15/12/2026): báo bước khi thật sự nạp, không báo khi dùng lại dữ liệu đang giữ.
    [Fact]
    public void Progress_reports_stages_only_when_loading()
    {
        ImportSample();
        var stages = new List<string>();
        analysis.Progress = (job, stage) =>
        {
            Assert.Equal("hivinfo", job);
            lock (stages)
            {
                stages.Add(stage);
            }
        };
        Run();
        Assert.Equal(["dedup", "check", "compute"], stages);

        stages.Clear();
        Run(new JsonObject { ["filters"] = new JsonObject() });
        Assert.Empty(stages);

        // Đổi tuyến: dùng lại kết quả nạp, chỉ tính lại phần theo tuyến.
        SetProvinceTier();
        Run();
        Assert.Equal(["compute"], stages);
    }

    [Fact]
    public void KB06_KB07_KB08_Query_columns_disable_cccdChecked_and_exclude_primary_id_secondary_cases()
    {
        var a = province.Communes[0].Name;
        string[] lines =
        [
            "IDQL,Họ tên,Nam sinh,Gioi tinh,Số giấy tờ,Tinh HT,Xa HT,Ngay XNKD,Ngày ARV đầu tiên,Trang Thai NN,Trạng thái điều trị,Ca phụ",
            $"IDQL01,Nguyễn Văn An,1990,Nam,123456789,{province.Name},{a},05/03/2024,10/03/2024,Còn sống,Đang được điều trị,",
            $"IDQL02,Nguyễn Văn An,1990,Nam,123456789,{province.Name},{a},05/03/2024,10/03/2024,Còn sống,Đang được điều trị,",
            $"IDQL03,Trần Thị Bình,1992,Nữ,999092000003,{province.Name},{a},10/06/2025,10/06/2025,Còn sống,Đang được điều trị,",
            $"IDQL04,Lê Văn CaPhu,1988,Nam,111222333,{province.Name},{a},12/06/2025,,Còn sống,Chưa điều trị,IDQL01",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_query_kb08.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var r = Run();
        Assert.Equal(2, r["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(2, r["epi"]!["onArt"]!.GetValue<int>());

        var q = r["quality"]!;
        Assert.False(q["cccdChecked"]!.GetValue<bool>());
        Assert.Equal(0, q["cccdInvalid"]!.GetValue<int>());
        Assert.Equal(0, q["cccdPresent"]!.GetValue<int>());
        Assert.Equal(1, q["dedup"]!["cccd"]!.GetValue<int>());
        Assert.Equal(1, q["secondary"]!.GetValue<int>());
    }

    [Fact]
    public void C03_EpiJson_Returns_Availability_CommuneCount_Unmapped_And_SixStepFunnel()
    {
        var c1 = province.Communes[0].Name;
        var c2 = province.Communes[1].Name;
        // Thiếu cột Ngày tử vong và Ngày ARV; có Trạng thái người nhiễm và Ca phụ.
        string[] lines =
        [
            "IDQL,Họ tên,Nam sinh,Gioi tinh,Số giấy tờ,Tinh HT,Xa HT,Ngay XNKD,Trang Thai NN,Ca phụ",
            $"Q01,Nguyễn Văn Một,1990,Nam,079090000001,{province.Name},{c1},05/03/2024,Còn sống,",
            $"Q02,Trần Thị Hai,1988,Nữ,079188000002,{province.Name},{c2},10/06/2024,Còn sống,",
            $"Q03,Lê Văn Ba,1985,Nam,079085000003,{province.Name},,12/09/2024,Còn sống,",
            $"Q04,Lê Văn Ba,1985,Nam,079085000003,{province.Name},,13/09/2024,Còn sống,",
            $"Q05,Phạm Thị Năm,1992,Nữ,079192000005,{province.Name},{c1},,Còn sống,",
            $"Q06,Hoàng Văn Sáu,1991,Nam,079091000006,{province.Name},{c2},15/02/2026,Còn sống,",
            $"Q07,Võ Văn Bảy,1989,Nam,079089000007,{province.Name},{c1},08/04/2024,Còn sống,Q01",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_c03.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var r = Run(new JsonObject { ["cutoff"] = "2025-12-31" });
        var epi = r["epi"]!;

        // Số xã/phường (c1, c2) và Chưa xác định địa bàn (Q03 trống xã).
        Assert.Equal(2, epi["communeCount"]!.GetValue<int>());
        Assert.Equal(1, epi["unmapped"]!.GetValue<int>());
        Assert.Equal(3, epi["total"]!.GetValue<int>());

        // Cờ đủ cột KPI: thiếu Ngày tử vong -> dead/ratio/periodDeaths false; thiếu Ngày điều trị ARV -> onArt false.
        var av = epi["availability"]!;
        Assert.True(av["total"]!["available"]!.GetValue<bool>());
        Assert.True(av["alive"]!["available"]!.GetValue<bool>());
        Assert.True(av["periodNew"]!["available"]!.GetValue<bool>());
        Assert.True(av["population"]!["available"]!.GetValue<bool>());
        Assert.True(av["places"]!["available"]!.GetValue<bool>());
        Assert.False(av["dead"]!["available"]!.GetValue<bool>());
        Assert.Equal(["Ngày tử vong"], av["dead"]!["missing"]!.AsArray().Select(n => n!.GetValue<string>()).ToArray());
        Assert.False(av["ratio"]!["available"]!.GetValue<bool>());
        Assert.False(av["periodDeaths"]!["available"]!.GetValue<bool>());
        Assert.False(av["onArt"]!["available"]!.GetValue<bool>());
        Assert.Equal(["Ngày điều trị ARV"], av["onArt"]!["missing"]!.AsArray().Select(n => n!.GetValue<string>()).ToArray());

        // Phễu 6 bước: 7 đọc -> 1 bỏ ca phụ -> 1 gộp trùng -> 1 thiếu XNKĐ -> 1 sau ngày chốt -> 3 số tính.
        var funnel = epi["funnel"]!.AsArray();
        Assert.Equal(6, funnel.Count);
        Assert.Equal(
            ["funnel.read", "funnel.secondary", "funnel.dedup", "funnel.missingDx", "funnel.outOfCutoff", "funnel.counted"],
            funnel.Select(s => s!["id"]!.GetValue<string>()).ToArray());
        Assert.Equal("Dòng trong phạm vi", funnel[0]!["label"]!.GetValue<string>());
        Assert.Equal("Số dòng trong phạm vi", funnel[0]!["title"]!.GetValue<string>());
        Assert.Equal([7, 1, 1, 1, 1, 3], funnel.Select(s => s!["count"]!.GetValue<int>()).ToArray());
    }

    [Fact]
    public void C03_FunnelRecords_And_RecordDetail_SupportAllSixSteps_IncludingSecondary_And_BlockExport()
    {
        var c1 = province.Communes[0].Name;
        string[] lines =
        [
            "IDQL,Họ tên,Nam sinh,Gioi tinh,Số giấy tờ,Tinh HT,Xa HT,Ngay XNKD,Trang Thai NN,Ca phụ",
            $"Q01,Nguyễn Văn Một,1990,Nam,079090000001,{province.Name},{c1},05/03/2024,Còn sống,",
            $"Q02,Nguyễn Văn Một,1990,Nam,079090000001,{province.Name},{c1},06/03/2024,Còn sống,",
            $"Q03,Phạm Thị Ba,1992,Nữ,079192000003,{province.Name},{c1},,Còn sống,",
            $"Q04,Hoàng Văn Bốn,1991,Nam,079091000004,{province.Name},{c1},15/02/2026,Còn sống,",
            $"Q05,Võ Văn CaPhu,1989,Nam,079089000005,{province.Name},{c1},08/04/2024,Còn sống,Q01",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_c03_records.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var expectedCounts = new Dictionary<string, int>
        {
            ["funnel.read"] = 5,
            ["funnel.secondary"] = 1,
            ["funnel.dedup"] = 1,
            ["funnel.missingDx"] = 1,
            ["funnel.outOfCutoff"] = 1,
            ["funnel.counted"] = 1,
        };

        foreach (var (id, expected) in expectedCounts)
        {
            var list = Records(new JsonObject { ["item"] = id, ["cutoff"] = "2025-12-31" });
            Assert.Equal(expected, list["total"]!.GetValue<int>());
            Assert.Equal("Phễu dữ liệu", list["item"]!["section"]!.GetValue<string>());
            if (id == "funnel.read")
            {
                Assert.Equal("Số dòng trong phạm vi", list["item"]!["label"]!.GetValue<string>());
            }
        }

        // Kiểm tra ghi chú cho ca phụ và ngoài kỳ, đồng thời mở chi tiết hồ sơ ca phụ từ cả funnel.secondary lẫn funnel.read.
        var secList = Records(new JsonObject { ["item"] = "funnel.secondary", ["cutoff"] = "2025-12-31" });
        var secRow = Assert.Single(secList["rows"]!.AsArray())!;
        Assert.Equal("Ca phụ của mã Q01", secRow["note"]!.GetValue<string>());
        var secSrc = secRow["src"]!.GetValue<int>();

        var secDetail = analysis.Begin("analysis.record", new JsonObject { ["item"] = "funnel.secondary", ["src"] = secSrc, ["cutoff"] = "2025-12-31" }, work.CurrentTier())()!;
        Assert.Equal("Q05", secDetail["code"]!.GetValue<string>());
        Assert.Equal("Võ Văn CaPhu", secDetail["name"]!.GetValue<string>());

        var readSecDetail = analysis.Begin("analysis.record", new JsonObject { ["item"] = "funnel.read", ["src"] = secSrc, ["cutoff"] = "2025-12-31" }, work.CurrentTier())()!;
        Assert.Equal("Q05", readSecDetail["code"]!.GetValue<string>());

        var outList = Records(new JsonObject { ["item"] = "funnel.outOfCutoff", ["cutoff"] = "2025-12-31" });
        Assert.Contains("31/12/2025", Assert.Single(outList["rows"]!.AsArray())!["note"]!.GetValue<string>());

        // Không cho phép xuất Excel quality đối với mục funnel.*.
        var exportErr = Assert.Throws<BridgeException>(() => analysis.BeginExport("analysis.exportQuality", new JsonObject { ["item"] = "funnel.dedup" }, work.CurrentTier()));
        Assert.Equal("invalid_params", exportErr.Code);

        // Tuyến không được xem định danh (VIEN) vẫn bị chặn khi hỏi danh sách phễu.
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        var forbidden = Assert.Throws<BridgeException>(() => Records(new JsonObject { ["item"] = "funnel.read" }));
        Assert.Equal("analysis.forbidden", forbidden.Code);
    }

    [Fact]
    public void C03_EpiJson_MissingDxColumn_MarksAllKpisUnavailable()
    {
        var c1 = province.Communes[0].Name;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày tử vong,Ngày ARV",
            $"BN01,Nguyễn Văn A,1990,Nam,{province.Name},{c1},,10/01/2024",
            $"BN02,Trần Thị B,1992,Nữ,{province.Name},{c1},15/06/2024,",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_no_dx.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var epi = Run()["epi"]!;
        var av = epi["availability"]!.AsObject();
        foreach (var key in new[] { "total", "alive", "dead", "ratio", "periodNew", "periodDeaths", "onArt", "population", "places" })
        {
            Assert.False(av[key]!["available"]!.GetValue<bool>());
            Assert.Contains("Ngày XNKĐ", av[key]!["missing"]!.AsArray().Select(n => n!.GetValue<string>()));
        }

        var funnel = epi["funnel"]!.AsArray();
        Assert.Equal(2, funnel[0]!["count"]!.GetValue<int>()); // read
        Assert.Equal(2, funnel[3]!["count"]!.GetValue<int>()); // missingDx
        Assert.Equal(0, funnel[5]!["count"]!.GetValue<int>()); // counted
    }

    [Fact]
    public void Lech22_IdentifiedExportAudit_WritesFiveFieldsWithoutContentOrPath_And_SessionBridgeListsThem()
    {
        ImportSample();
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        var secretFolder = Directory.CreateDirectory(Path.Combine(dir.FullName, "thu-muc-bi-mat")).FullName;

        // 1. Xuất tệp KHÔNG định danh (report19): ghi AuditKinds.Export, KHÔNG ghi AuditKinds.IdentifiedExport.
        var report = analysis.BeginExport("analysis.exportReport", new JsonObject(), work.CurrentTier())();
        Assert.False(report.Identified);
        var savedReport = ExportTarget.Write(secretFolder, report.FileName, report.Bytes);
        analysis.Exported(report, secretFolder, savedReport);
        Assert.Empty(session.Database.Audit.RecentByKind(AuditKinds.IdentifiedExport));
        Assert.Single(session.Database.Audit.RecentByKind(AuditKinds.Export));

        // 2. Xuất 2 tệp CÓ định danh ở tuyến Trung ương (qualityList, dedupList): mỗi lần xuất ghi đúng 1 dòng AuditKinds.IdentifiedExport.
        var quality = analysis.BeginExport("analysis.exportQuality", new JsonObject { ["item"] = "missing.4" }, work.CurrentTier())();
        var savedQuality = ExportTarget.Write(secretFolder, quality.FileName, quality.Bytes);
        analysis.Exported(quality, secretFolder, savedQuality);

        var dedup = analysis.BeginExport("analysis.exportDedup", new JsonObject(), work.CurrentTier())();
        var savedDedup = ExportTarget.Write(secretFolder, dedup.FileName, dedup.Bytes);
        analysis.Exported(dedup, secretFolder, savedDedup);

        // Không ghi thêm dòng trùng vào AuditKinds.Export.
        Assert.Single(session.Database.Audit.RecentByKind(AuditKinds.Export));

        var rawEntries = session.Database.Audit.RecentByKind(AuditKinds.IdentifiedExport);
        Assert.Equal(2, rawEntries.Count);
        foreach (var entry in rawEntries)
        {
            Assert.NotNull(entry.Detail);
            Assert.DoesNotContain("thu-muc-bi-mat", entry.Detail, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(savedQuality, entry.Detail, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain(savedDedup, entry.Detail, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("Hoàng Thị Thử", entry.Detail, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("BN005", entry.Detail, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("079195000005", entry.Detail, StringComparison.OrdinalIgnoreCase);
        }

        // 3. SessionBridge.Invoke("session.identifiedExports") trả đủ 5 trường, mới nhất trước; từ chối khi phiên khóa.
        var sessionBridge = new SessionBridge(session);
        var logs = sessionBridge.Invoke("session.identifiedExports", new JsonObject())!.AsArray();
        Assert.Equal(2, logs.Count);

        var latest = logs[0]!.AsObject();
        Assert.False(string.IsNullOrWhiteSpace(latest["at"]!.GetValue<string>()));
        Assert.Equal("TW", latest["tier"]!.GetValue<string>());
        Assert.Equal("Tuyến Trung ương", latest["tierLabel"]!.GetValue<string>());
        Assert.Equal("Cán bộ thử", latest["account"]!.GetValue<string>());
        Assert.Equal("dedupList", latest["type"]!.GetValue<string>());
        Assert.Equal(dedup.Rows, latest["rows"]!.GetValue<int>());

        var earlier = logs[1]!.AsObject();
        Assert.Equal("TW", earlier["tier"]!.GetValue<string>());
        Assert.Equal("qualityList", earlier["type"]!.GetValue<string>());
        Assert.Equal(quality.Rows, earlier["rows"]!.GetValue<int>());

        session.Lock(LockReason.Manual);
        Assert.Equal("locked", Assert.Throws<BridgeException>(() => sessionBridge.Invoke("session.identifiedExports", null)).Code);
    }

    [Fact]
    public void C06_Query71Columns_ReceivesFullHtctValues_And_SixAvailableAdvancedFilters_And_AppliesToExports()
    {
        var c1 = province.Communes[0].Name;
        var c2 = province.Communes[1].Name;
        // Đủ cột query 71 cột đại diện (không có cột AIDS → bộ lọc aids ẩn; Hiện trạng cư trú hiện tại đủ 4 giá trị).
        string[] lines =
        [
            "IDQL,Họ tên,Gioi tinh,Nam sinh,Dan toc,Số giấy tờ,Tinh HT,Xa HT,Hiện trạng cư trú hiện tại,Doi tuong,Duong lay,Ngay XNKD,Noi XNKĐ,Ngay tu vong,Trạng thái điều trị,Cơ sở điều trị,Trang Thai NN,Ca phụ",
            $"Q01,Nguyễn Văn Một,Nam,1990,Kinh,079090000001,{province.Name},{c1},Đang điều trị tại địa phương,MSM,Tình dục khác giới,10/03/2024,CDC tỉnh,,Đang được điều trị,OPC An Lạc,Còn sống,",
            $"Q02,Trần Thị Hai,Nữ,1988,Khmer,079188000002,{province.Name},{c1},Có mặt tại địa phương,Bạn tình,Tình dục khác giới,12/04/2024,BV Đa khoa,,Đang được điều trị,OPC Bình Minh,Còn sống,",
            $"Q03,Lê Văn Ba,Nam,1985,Hoa,079085000003,{province.Name},{c2},Chuyển đi tỉnh khác,NCMT,Lây qua đường máu,15/05/2024,CDC tỉnh,20/09/2025,Tử vong,OPC An Lạc,Tử vong,",
            $"Q04,Phạm Thị Bốn,Nữ,1992,Không rõ,079192000004,{province.Name},{c2},Không rõ,Khác,Không rõ,18/06/2025,BV Nhiệt đới,,Bỏ trị,OPC Bình Minh,Còn sống,",
            $"Q05,Ngô Văn Năm,Nam,1980,Kinh,079080000005,{province.Name},{c1},Đang điều trị tại địa phương,Khác,Tình dục khác giới,20/07/2025,CDC tỉnh,,,OPC An Lạc,Tử vong,",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_c06_query71.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var baseline = Run();
        var options = baseline["filters"]!["options"]!.AsObject();

        // 1. Bộ lọc HTCT (khóa residence) nhận đủ cả 4 giá trị của cột "Hiện trạng cư trú hiện tại" trong mẫu query.
        var htctValues = options["residence"]!.AsArray().Select(n => n!["value"]!.GetValue<string>()).ToHashSet(StringComparer.Ordinal);
        Assert.Equal(
            new[] { "Chuyển đi tỉnh khác", "Có mặt tại địa phương", "Đang điều trị tại địa phương", "Không rõ" }.Order(StringComparer.Ordinal).ToArray(),
            htctValues.Order(StringComparer.Ordinal).ToArray());

        // 2. Có đủ 6 bộ lọc nâng cao có cột (route, ethnicity, lifeStatus, artStatus, diagnosisFacility, treatmentFacility); aids không có cột nên ẩn.
        foreach (var k in new[] { "route", "ethnicity", "lifeStatus", "artStatus", "diagnosisFacility", "treatmentFacility" })
        {
            Assert.True(options.ContainsKey(k), $"Thiếu bộ lọc nâng cao {k}");
            Assert.NotEmpty(options[k]!.AsArray());
        }
        Assert.False(options.ContainsKey("aids"));

        // 3. Dân tộc có nhóm gộp "Dân tộc thiểu số"; lọc theo nhóm này lấy đúng Khmer + Hoa (2 ca).
        var ethValues = options["ethnicity"]!.AsArray().Select(n => n!["value"]!.GetValue<string>()).ToList();
        Assert.Contains("Dân tộc thiểu số", ethValues);
        var minorityRun = Run(new JsonObject { ["filter"] = new JsonObject { ["ethnicity"] = new JsonArray("Dân tộc thiểu số") } });
        Assert.Equal(2, minorityRun["epi"]!["total"]!.GetValue<int>());

        // 4. Kiểm tra các bộ lọc nâng cao còn lại (route, lifeStatus, artStatus, diagnosisFacility, treatmentFacility).
        Assert.Equal(1, Run(new JsonObject { ["filter"] = new JsonObject { ["route"] = new JsonArray("Đường máu") } })["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(1, Run(new JsonObject { ["filter"] = new JsonObject { ["lifeStatus"] = new JsonArray("Tử vong không rõ ngày") } })["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(2, Run(new JsonObject { ["filter"] = new JsonObject { ["artStatus"] = new JsonArray("Đang được điều trị") } })["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(3, Run(new JsonObject { ["filter"] = new JsonObject { ["diagnosisFacility"] = new JsonArray("CDC tỉnh") } })["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(2, Run(new JsonObject { ["filter"] = new JsonObject { ["treatmentFacility"] = new JsonArray("OPC Bình Minh") } })["epi"]!["total"]!.GetValue<int>());

        // 5. Bộ lọc nâng cao + HTCT (nhãn xuất vẫn giữ "Cư trú") đi qua analysis.reports, exportReport, exportCharts, exportSlides, exportNd30, embedCode.
        var comboFilter = new JsonObject
        {
            ["filter"] = new JsonObject
            {
                ["residence"] = new JsonArray("Đang điều trị tại địa phương", "Có mặt tại địa phương"),
                ["route"] = new JsonArray("Tình dục"),
                ["treatmentFacility"] = new JsonArray("OPC An Lạc"),
            },
        };
        var filteredRun = Run(comboFilter);
        Assert.Equal(2, filteredRun["epi"]!["total"]!.GetValue<int>());

        var reports = analysis.Begin("analysis.reports", comboFilter, work.CurrentTier())()!;
        var filterRows = reports["filters"]!.AsArray().Select(n => (Label: n!["label"]!.GetValue<string>(), Value: n["value"]!.GetValue<string>())).ToList();
        Assert.Contains(("Cư trú", "Có mặt tại địa phương, Đang điều trị tại địa phương"), filterRows);
        Assert.Contains(("Đường lây", "Tình dục"), filterRows);
        Assert.Contains(("Cơ sở điều trị hiện tại", "OPC An Lạc"), filterRows);

        // Trang đầu của reports là Tổng quan: Lũy tích = 2.
        var overviewRows = reports["tables"]![0]!["rows"]!.AsArray();
        Assert.Equal(2, overviewRows[0]![1]!.GetValue<double>());

        // Các tệp xuất nhận đúng bộ lọc (không ném lỗi invalid_params và giữ đúng số dòng/dữ liệu sau lọc).
        var reportXlsx = analysis.BeginExport("analysis.exportReport", comboFilter, work.CurrentTier())();
        Assert.True(reportXlsx.Bytes.Length > 0);
        var chartXlsx = analysis.BeginExport("analysis.exportCharts", comboFilter, work.CurrentTier())();
        Assert.True(chartXlsx.Bytes.Length > 0);
        var slides = analysis.BeginExport("analysis.exportSlides", comboFilter, work.CurrentTier())();
        Assert.True(slides.Bytes.Length > 0);
        var nd30 = analysis.BeginExport("analysis.exportNd30", new JsonObject
        {
            ["filter"] = comboFilter["filter"]!.DeepClone(),
            ["format"] = "xlsx",
        }, work.CurrentTier())();
        Assert.True(nd30.Bytes.Length > 0);

        var embed = analysis.Begin("analysis.embedCode", comboFilter, work.CurrentTier())()!;
        Assert.True(embed["code"]!.GetValue<string>().Length > 0);
    }

    [Fact]
    public void C06_AllSevenAdvancedFilters_IncludingAids_ApplyToAnalysisAndQualityExport()
    {
        var c1 = province.Communes[0].Name;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Đường lây,Dân tộc,Trạng thái người nhiễm,Trạng thái điều trị,Tình trạng AIDS,Cơ sở xét nghiệm khẳng định,Cơ sở điều trị",
            $"A01,Nguyễn Văn Một,1990,Nam,{province.Name},{c1},10/01/2024,Tình dục khác giới,Kinh,Còn sống,Đang điều trị,AIDS,CDC A,OPC 1",
            $"A02,Trần Thị Hai,1992,Nữ,{province.Name},{c1},15/02/2024,Lây qua đường máu,Tày,Còn sống,Bỏ trị,,BV B,OPC 2",
            $"A03,Lê Văn Ba,1988,Nam,{province.Name},{c1},20/03/2024,Tình dục khác giới,Kinh,Còn sống,Đang điều trị,Không AIDS,CDC A,OPC 1",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_c06_all7.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var baseline = Run();
        var options = baseline["filters"]!["options"]!.AsObject();
        foreach (var k in new[] { "route", "ethnicity", "lifeStatus", "artStatus", "aids", "diagnosisFacility", "treatmentFacility" })
        {
            Assert.True(options.ContainsKey(k), $"Thiếu bộ lọc nâng cao {k}");
        }

        var aidsFilter = new JsonObject
        {
            ["filter"] = new JsonObject
            {
                ["aids"] = new JsonArray("Có AIDS"),
                ["diagnosisFacility"] = new JsonArray("CDC A"),
            },
        };
        var r = Run(aidsFilter);
        Assert.Equal(1, r["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(1, r["quality"]!["records"]!.GetValue<int>());

        var qExport = analysis.BeginExport("analysis.exportQuality", aidsFilter, work.CurrentTier())();
        Assert.True(qExport.Bytes.Length > 0);
    }

    [Fact]
    public void LECH24_EmptySelectionReturnsZeroCasesAndAppearsInReport()
    {
        var path = Path.Combine(dir.FullName, "bo-loc-gia.csv");
        File.WriteAllText(path, $"Tinh HT,Xa HT,Ngay XNKD,Gioi tinh\r\n{province.Name},{province.Communes[0].Name},30/06/2026,Nam",
            new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var all = Run();
        Assert.Equal(1, all["epi"]!["total"]!.GetValue<int>());
        var query = new JsonObject { ["filter"] = new JsonObject { ["sex"] = new JsonArray() } };
        var none = Run(query);
        Assert.Equal(0, none["epi"]!["total"]!.GetValue<int>());
        Assert.Empty(none["filters"]!["applied"]!["sex"]!.AsArray());
        var report = analysis.Begin("analysis.tt07", query, work.CurrentTier())()!;
        Assert.Contains(report["filters"]!.AsArray(), row => row?["value"]?.GetValue<string>() == "0 mục");
    }

    [Fact]
    public void LECH27_ExistingProvinceAndSubProvinceOverridesShareSettings()
    {
        var path = Path.Combine(dir.FullName, "dan-so-tinh.csv");
        File.WriteAllLines(path, [
            "Tinh HT,Xa HT,Ngay XNKD,Gioi tinh",
            "Tỉnh A,Xã X,10/06/2026,Nam",
            "Tỉnh A,Xã Y,11/06/2026,Nữ",
        ], new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        session.Database.Settings.Set("population.overrides", """{"Tỉnh A":3500000}""", DateTimeOffset.UtcNow);

        JsonNode For(params string[] communes)
        {
            var filter = new JsonObject { ["province"] = new JsonArray("Tỉnh A") };
            if (communes.Length > 0)
            {
                filter["communeKey"] = new JsonArray([.. communes.Select(c => (JsonNode?)("Tỉnh A|" + c))]);
            }

            return Run(new JsonObject { ["filter"] = filter })["epi"]!;
        }

        Assert.Equal(3500000, For()["population"]!["value"]!.GetValue<double>());
        var x = For("Xã X");
        Assert.Equal(1, x["alive"]!.GetValue<int>());
        Assert.Null(x["population"]);
        var key = x["populationInfo"]!["key"]!.GetValue<string>();
        Assert.Matches("^dia-ban:[0-9A-F]{64}$", key);
        analysis.Begin("analysis.populationSet", new JsonObject { ["key"] = key, ["value"] = 10000 }, work.CurrentTier())();
        var stored = JsonNode.Parse(session.Database.Settings.Get("population.overrides")!)!;
        Assert.Equal(3500000, stored["Tỉnh A"]!.GetValue<double>());
        Assert.Equal(10000, stored[key]!.GetValue<double>());
        Assert.Equal(10000, For("Xã X")["population"]!["value"]!.GetValue<double>());
        Assert.Null(For("Xã Y")["population"]);
        var pair = For("Xã X", "Xã Y")["populationInfo"]!["key"]!.GetValue<string>();
        Assert.NotEqual(key, pair);
        Assert.Equal(pair, For("Xã Y", "Xã X")["populationInfo"]!["key"]!.GetValue<string>());
        var region = Run(new JsonObject { ["filter"] = new JsonObject { ["region"] = new JsonArray("A") } });
        Assert.Null(region["epi"]!["population"]);
    }

    private const string RateLabel = "Tỷ lệ nhiễm HIV/100.000 dân";

    private static void AssertRate(string xml, string expected)
    {
        var cells = System.Xml.Linq.XDocument.Parse(xml).Descendants()
            .Where(e => e.Name.LocalName is "t" or "v").Select(e => e.Value).ToArray();
        var index = Array.FindIndex(cells, cell => cell.StartsWith(RateLabel, StringComparison.Ordinal));
        Assert.InRange(index, 0, cells.Length - 2);
        Assert.Equal(expected, cells[index + 1]);
    }

    private void AssertPopulationExports(JsonObject query, string rate, double population)
    {
        ExportFile Export(string method, string? format = null)
        {
            var options = query.DeepClone().AsObject();
            if (format is not null)
            {
                options["format"] = format;
            }

            return analysis.BeginExport(method, options, work.CurrentTier())();
        }

        AssertRate(Sheet(Export("analysis.exportReport"), 2), rate);
        AssertRate(Sheet(Export("analysis.exportCharts"), 1), rate);
        AssertRate(Part(Export("analysis.exportSlides"), "ppt/slides/slide2.xml"), rate);
        AssertRate(Part(Export("analysis.exportNd30", "docx"), "word/document.xml"), rate);
        AssertRate(Sheet(Export("analysis.exportNd30", "xlsx"), 1), rate);

        var html = Encoding.UTF8.GetString(Export("analysis.exportEmbed").Bytes);
        const string marker = "class=\"hivx-gz\">";
        var start = html.IndexOf(marker, StringComparison.Ordinal) + marker.Length;
        var end = html.IndexOf("</script>", start, StringComparison.Ordinal);
        var payload = Head.Export.Embed.EmbedPage.Unpack(html[start..end]);
        Assert.Equal(population, payload["pop"]!["scopeValue"]!.GetValue<double>());
        Assert.Contains("if(n.pop.scopeValue!=null)return o.p.active()?0:n.pop.scopeValue;", html, StringComparison.Ordinal);
        Assert.Contains("Z>0?I(1e5*m.alive/Z):\"—\"", html, StringComparison.Ordinal);
    }

    [Fact]
    public void LECH27_PopulationDoesNotFollowAnotherCommuneOrFallBackToProvince()
    {
        var communes = province.Communes.Take(2).ToArray();
        var path = Path.Combine(dir.FullName, "dan-so-gia.csv");
        var rows = communes.Select((c, i) => $"{province.Name},{c.Name},{i + 10}/06/2026,Nam");
        File.WriteAllLines(path, new[] { "Tinh HT,Xa HT,Ngay XNKD,Gioi tinh" }.Concat(rows), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        JsonObject Query(int index) => new()
        {
            ["filter"] = new JsonObject { ["communeKey"] = new JsonArray($"{province.Name}|{communes[index].Name}") },
        };

        var first = Query(0);
        var second = Query(1);
        var baseline = Run(first);
        var key = baseline["epi"]!["populationInfo"]!["key"]!.GetValue<string>();
        analysis.Begin("analysis.populationSet", new JsonObject { ["key"] = key, ["value"] = 10000 }, work.CurrentTier())();

        Assert.Equal(10, Run(first)["epi"]!["population"]!["perHundredK"]!.GetValue<double>());
        var embed = analysis.Begin("analysis.embedCode", first, work.CurrentTier())()!;
        var code = embed["code"]!.GetValue<string>();
        Assert.Contains("if(o.rg.active()||o.k.active())return 0;", code, StringComparison.Ordinal);
        const string dataMarker = "class=\"hivx-gz\">";
        var payloadStart = code.IndexOf(dataMarker, StringComparison.Ordinal) + dataMarker.Length;
        var payloadEnd = code.IndexOf("</script>", payloadStart, StringComparison.Ordinal);
        var payload = Head.Export.Embed.EmbedPage.Unpack(code[payloadStart..payloadEnd]);
        Assert.Equal(10000, payload["pop"]!["scopeValue"]!.GetValue<double>());
        var other = Run(second);
        Assert.NotEqual(key, other["epi"]!["populationInfo"]!["key"]!.GetValue<string>());
        Assert.Null(other["epi"]!["population"]);
        var report = analysis.Begin("analysis.reports", second, work.CurrentTier())()!;
        Assert.Contains(report["tables"]![0]!["rows"]!.AsArray(), row =>
            row![0]!.GetValue<string>().StartsWith("Dân số dùng tính tỷ lệ", StringComparison.Ordinal)
            && row[1]!.GetValue<string>() == "—");
        Assert.Contains(report["tables"]![0]!["rows"]!.AsArray(), row =>
            row![0]!.GetValue<string>().StartsWith(RateLabel, StringComparison.Ordinal)
            && row[1]!.GetValue<string>() == "—");
        AssertPopulationExports(second, "—", 0);
        AssertPopulationExports(first, "10,0", 10000);

        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = communes[0].Code },
        });
        Assert.Null(Run()["epi"]!["population"]);
        var xa = analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "docx" }, work.CurrentTier())();
        Assert.Contains(RateLabel + ": —", Part(xa, "word/document.xml"), StringComparison.Ordinal);
        var xaExcel = analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "xlsx" }, work.CurrentTier())();
        Assert.Contains(RateLabel + ": —", Sheet(xaExcel, 1), StringComparison.Ordinal);
    }

    [Fact]
    public void C07_ManualPopulationOverride_PersistsInSettings_UpdatesKpiAndAllExports_And_ResetsToDefault()
    {
        ImportSample();
        SetProvinceTier();

        var baseline = Run();
        var pop = baseline["epi"]!["population"]!;
        var popInfo = baseline["epi"]!["populationInfo"]!;
        var defaultPop = popInfo["default"]!.GetValue<double>();
        var key = popInfo["key"]!.GetValue<string>();
        var alive = baseline["epi"]!["alive"]!.GetValue<int>();
        Assert.Equal(province.Name, key);
        Assert.True(defaultPop > 0);
        Assert.False(popInfo["overridden"]!.GetValue<bool>());
        Assert.Equal(defaultPop, pop["value"]!.GetValue<double>());
        var defaultRate = pop["perHundredK"]!.GetValue<double>();

        // 1. Lưu dân số nhập tay qua analysis.populationSet -> lưu vào db.Settings và cập nhật KPI + 6 nơi xuất.
        var manualPop = 2_000_000d;
        var saved = analysis.Begin("analysis.populationSet", new JsonObject { ["key"] = key, ["value"] = manualPop }, work.CurrentTier())()!;
        Assert.Equal(manualPop, saved["value"]!.GetValue<double>());
        Assert.NotNull(session.Database.Settings.Get(AnalysisBridge.PopulationSettingKey));

        var overriddenRun = Run();
        Assert.True(overriddenRun["epi"]!["populationInfo"]!["overridden"]!.GetValue<bool>());
        Assert.Equal(manualPop, overriddenRun["epi"]!["population"]!["value"]!.GetValue<double>());
        Assert.Equal(defaultPop, overriddenRun["epi"]!["populationInfo"]!["default"]!.GetValue<double>());
        var manualRate = alive * 100000.0 / manualPop;
        Assert.Equal(manualRate, overriddenRun["epi"]!["population"]!["perHundredK"]!.GetValue<double>(), precision: 6);

        // Sổ báo cáo (analysis.reports & exportReport): bảng 1 hiện dân số mới và tỷ lệ mới.
        var reports = analysis.Begin("analysis.reports", new JsonObject(), work.CurrentTier())()!;
        var table1Rows = reports["tables"]![0]!["rows"]!.AsArray();
        Assert.Contains(table1Rows, r => r![0]!.GetValue<string>().Contains("Dân số dùng tính tỷ lệ", StringComparison.Ordinal) && r[1]!.GetValue<double>() == manualPop);
        var expectedRateStr = Head.Domain.Js.JsNumber.ToFixed(manualRate, 1).Replace('.', ',');
        Assert.Contains(table1Rows, r => r![0]!.GetValue<string>().Contains("/100.000 dân", StringComparison.Ordinal) && r[1]!.GetValue<string>() == expectedRateStr);

        // Các tệp xuất: exportReport, exportCharts, exportSlides (PPTX chứa tỷ lệ mới), exportNd30 (DOCX chứa "dân số nhập tay" & 2.000.000), embedCode (ov chứa key).
        var reportXlsx = analysis.BeginExport("analysis.exportReport", new JsonObject(), work.CurrentTier())();
        Assert.True(reportXlsx.Bytes.Length > 0);
        var chartXlsx = analysis.BeginExport("analysis.exportCharts", new JsonObject(), work.CurrentTier())();
        Assert.True(chartXlsx.Bytes.Length > 0);

        var slides = analysis.BeginExport("analysis.exportSlides", new JsonObject(), work.CurrentTier())();
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(slides.Bytes)))
        {
            var slideTexts = string.Join("\n", zip.Entries
                .Where(e => e.FullName.StartsWith("ppt/slides/slide", StringComparison.Ordinal))
                .Select(e => { using var r = new StreamReader(e.Open()); return r.ReadToEnd(); }));
            Assert.Contains(expectedRateStr, slideTexts);
        }

        var nd30 = analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "docx" }, work.CurrentTier())();
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(nd30.Bytes)))
        {
            using var doc = new StreamReader(zip.GetEntry("word/document.xml")!.Open());
            var xml = doc.ReadToEnd();
            Assert.Contains("dân số nhập tay", xml);
            Assert.Contains("2.000.000", xml);
            Assert.Contains(expectedRateStr, xml);
        }

        var embed = analysis.Begin("analysis.embedCode", new JsonObject(), work.CurrentTier())()!;
        var snippet = embed["code"]!.GetValue<string>();
        const string marker = "class=\"hivx-gz\">";
        var start = snippet.IndexOf(marker, StringComparison.Ordinal) + marker.Length;
        var end = snippet.IndexOf("</script>", start, StringComparison.Ordinal);
        var unpacked = Head.Export.Embed.EmbedPage.Unpack(snippet[start..end]);
        Assert.Equal(manualPop, unpacked["pop"]!["ov"]![key]!.GetValue<double>());

        // Tham số sai bị từ chối rõ ràng.
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => analysis.Begin("analysis.populationSet", new JsonObject { ["key"] = "", ["value"] = 100 }, work.CurrentTier())).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => analysis.Begin("analysis.populationSet", new JsonObject { ["key"] = key, ["value"] = -5 }, work.CurrentTier())).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => analysis.Begin("analysis.populationSet", new JsonObject { ["key"] = key, ["value"] = 0 }, work.CurrentTier())).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => analysis.Begin("analysis.populationSet", new JsonObject { ["key"] = new string('x', AnalysisBridge.MaxPopulationKeyLength + 1), ["value"] = 100 }, work.CurrentTier())).Code);

        // Khóa tập tỉnh toàn quốc (34 tỉnh, hơn 500 ký tự) lưu được cho cả dân số và số ước tính.
        var nationalKey = string.Join("|", Enumerable.Range(1, 63).Select(i => $"Thành phố Tỉnh giả số {i:00}"));
        Assert.True(nationalKey.Length > 500);
        foreach (var (method, setting) in new[] { ("analysis.populationSet", AnalysisBridge.PopulationSettingKey), ("analysis.estimateSet", "plhiv.estimates") })
        {
            analysis.Begin(method, new JsonObject { ["key"] = nationalKey, ["value"] = 265000 }, work.CurrentTier())();
            Assert.Equal(265000, AnalysisBridge.ReadPopulationOverrides(session.Database, setting)[nationalKey]);
            analysis.Begin(method, new JsonObject { ["key"] = nationalKey, ["value"] = null }, work.CurrentTier())();
        }

        // 2. Xóa về mặc định (value: null): xóa setting và khôi phục đúng số mặc định khớp oracle.
        analysis.Begin("analysis.populationSet", new JsonObject { ["key"] = key, ["value"] = null }, work.CurrentTier())();
        Assert.Null(session.Database.Settings.Get(AnalysisBridge.PopulationSettingKey));

        var resetRun = Run();
        Assert.False(resetRun["epi"]!["populationInfo"]!["overridden"]!.GetValue<bool>());
        Assert.Equal(defaultPop, resetRun["epi"]!["population"]!["value"]!.GetValue<double>());
        Assert.Equal(defaultRate, resetRun["epi"]!["population"]!["perHundredK"]!.GetValue<double>(), precision: 6);
    }

    [Fact]
    public void C08_PhcrMapMode_MatchesPhcrEvaluateAll_And_ExportsOutbreakChartsAndSlides()
    {
        // Dữ liệu 5 năm (2022-2026) để đủ 48 tháng nền tại 11/2026:
        // - Xã 0: nền A=1, B=1, C=1; X=8 (đỏ: > TB+2SD=1 và > TB+2=3)
        // - Xã 1: nền A=1, B=1, C=1; X=3 (tháng 11/2026 có 3 ca -> vàng khi ngưỡng tháng = 3)
        // - Xã 2: nền A=1, B=1, C=1; X=1 (ok: không vượt ngưỡng)
        var shapeCommunes = CommuneShapes.Default.ByCode[province.Code].Communes;
        var c0 = shapeCommunes[0];
        var c1 = shapeCommunes[1];
        var c2 = shapeCommunes[2];
        var rows = new List<string> { "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Mã Phường/Xã hiện tại,Xã/Phường hiện tại,Ngày XNKĐ" };
        var id = 1;
        void Add(ShapeCommune c, string dx) => rows.Add($"P{id++:000},Bệnh nhân {id},1990,Nam,{province.Name},{c.Code},{c.Name},{dx}");

        foreach (var c in new[] { c0, c1, c2 })
        {
            Add(c, "10/01/2022"); // sớm hơn đầu cửa sổ A (12/2022)
            Add(c, "10/05/2023"); // cửa sổ A
            Add(c, "10/05/2024"); // cửa sổ B
            Add(c, "10/05/2025"); // cửa sổ C
        }
        // Xã 0: 8 ca trong X (12/2025 - 11/2026)
        for (var i = 0; i < 8; i++) Add(c0, $"0{i + 1}/03/2026");
        // Xã 1: 3 ca trong tháng T (11/2026)
        for (var i = 0; i < 3; i++) Add(c1, $"1{i}/11/2026");
        // Xã 2: 1 ca trong X
        Add(c2, "05/06/2026");

        // Thêm 1 tỉnh khác để kiểm tra byProvince khi chưa chọn tuyến (nhiều tỉnh).
        var otherProv = AreaCatalog.Default.Provinces.First(p => p.Code != province.Code);
        rows.Add($"P{id++:000},Bệnh nhân Khác,1990,Nam,{otherProv.Name},{otherProv.Communes[0].Code},{otherProv.Communes[0].Name},10/05/2026");

        var path = Path.Combine(dir.FullName, "hivinfo_c08_phcr.csv");
        File.WriteAllText(path, string.Join("\r\n", rows), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));

        // 1. Khi chưa chọn tuyến và có >1 tỉnh: analysis.issues bật byProvince = true.
        var multiIssues = analysis.Begin("analysis.issues", new JsonObject(), null)()!;
        Assert.True(multiIssues["phcr"]!["byProvince"]!.GetValue<bool>());

        // 2. Chọn tuyến tỉnh: byProvince = false; bật ngưỡng tháng = 3 cho tỉnh để Xã 1 lên Vàng.
        SetProvinceTier();
        var provKey = Head.Engine.Issues.Phcr.ProvinceKey(province.Name);
        analysis.Begin("analysis.phcrSet", new JsonObject
        {
            ["minExcess"] = 2,
            ["sdMode"] = "sample",
            ["evalMonth"] = "2026-11",
            ["minMonthlyByProvince"] = new JsonObject { [provKey] = 3 },
        }, work.CurrentTier())();

        var run = Run();
        Assert.Equal(0, run["map"]!["epi"]!["unmatched"]!.GetValue<int>());
        var phcr = run["map"]!["epi"]!["phcr"]!;
        Assert.Equal("11/2026", phcr["evalMonth"]!.GetValue<string>());
        Assert.True(phcr["hasSufficientBaseline"]!.GetValue<bool>());
        Assert.Equal(1, phcr["red"]!.GetValue<int>());
        Assert.Equal(1, phcr["yellow"]!.GetValue<int>());

        var shapes = analysis.Begin("analysis.mapShapes", new JsonObject { ["key"] = run["map"]!["epi"]!["key"]!.GetValue<string>() }, work.CurrentTier())()!;
        var unitCodes = shapes["units"]!.AsArray().Select(u => u!["code"]!.GetValue<string>()).ToList();
        var units = phcr["units"]!.AsArray();
        Assert.Equal(unitCodes.Count, units.Count);

        var idx0 = unitCodes.IndexOf(c0.Code);
        var idx1 = unitCodes.IndexOf(c1.Code);
        var idx2 = unitCodes.IndexOf(c2.Code);
        Assert.Equal("red", units[idx0]!["level"]!.GetValue<string>());
        Assert.Equal(8, units[idx0]!["x"]!.GetValue<int>());
        Assert.Equal("yellow", units[idx1]!["level"]!.GetValue<string>());
        Assert.Equal(3, units[idx1]!["monthT"]!.GetValue<int>());
        Assert.Equal("ok", units[idx2]!["level"]!.GetValue<string>());

        // Khớp với Phcr.EvaluateAll qua analysis.issues.
        var issues = analysis.Begin("analysis.issues", new JsonObject(), work.CurrentTier())()!;
        Assert.False(issues["phcr"]!["byProvince"]!.GetValue<bool>());
        Assert.Equal(1, issues["phcr"]!["red"]!.GetValue<int>());
        Assert.Equal(1, issues["phcr"]!["yellow"]!.GetValue<int>());
        var phcrIssues = issues["issues"]!.AsArray().Where(i => i!["code"]!.GetValue<string>() == "PHCR_XA").ToList();
        Assert.Equal(2, phcrIssues.Count);
        Assert.Contains(phcrIssues, i => i!["phcr"]!["commune"]!.GetValue<string>() == c0.Name && i["level"]!.GetValue<string>() == "red");
        Assert.Contains(phcrIssues, i => i!["phcr"]!["commune"]!.GetValue<string>() == c1.Name && i["level"]!.GetValue<string>() == "yellow");

        // 3. Xuất Biểu đồ Excel và Trình chiếu PPTX với metric "phcr" (chế độ Cảnh báo dịch).
        var maps = new JsonObject
        {
            ["epi"] = new JsonObject { ["metric"] = "phcr", ["png"] = TinyPng, ["ratio"] = 0.7 },
        };
        var charts = analysis.BeginExport("analysis.exportCharts", new JsonObject { ["maps"] = maps.DeepClone() }, work.CurrentTier())();
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(charts.Bytes)))
        {
            var sheetsXml = string.Join("\n", zip.Entries
                .Where(e => e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.Ordinal))
                .Select(e => { using var r = new StreamReader(e.Open()); return r.ReadToEnd(); }));
            Assert.Contains("Cảnh báo dịch", sheetsXml);
            Assert.Contains("Ngưỡng", sheetsXml);
            Assert.Contains("Tiêu chí đạt", sheetsXml);
        }

        var slides = analysis.BeginExport("analysis.exportSlides", new JsonObject { ["maps"] = maps.DeepClone() }, work.CurrentTier())();
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(slides.Bytes)))
        {
            var slideTexts = string.Join("\n", zip.Entries
                .Where(e => e.FullName.StartsWith("ppt/slides/slide", StringComparison.Ordinal))
                .Select(e => { using var r = new StreamReader(e.Open()); return r.ReadToEnd(); }));
            Assert.Contains("Cảnh báo dịch (PHCR)", slideTexts);
        }

        // 4. Đặt evalMonth = "" và ngày chốt 2024-12-31 (không đủ 48 tháng nền từ 01/2021): đơn vị không vượt chuyển sang noBase.
        analysis.Begin("analysis.phcrSet", new JsonObject
        {
            ["minExcess"] = 2,
            ["sdMode"] = "sample",
            ["evalMonth"] = "",
            ["minMonthlyByProvince"] = new JsonObject { [provKey] = 3 },
        }, work.CurrentTier())();
        var earlyRun = Run(new JsonObject { ["cutoff"] = "2024-12-31" });
        var earlyPhcr = earlyRun["map"]!["epi"]!["phcr"]!;
        Assert.False(earlyPhcr["hasSufficientBaseline"]!.GetValue<bool>());
        Assert.Equal("noBase", earlyPhcr["units"]![idx2]!["level"]!.GetValue<string>());
    }

    [Fact]
    public void C09_ExportCharts_Only_SupportsAll22ChartsAndBothMapsIncludingPhcr_AndRejectsInvalid()
    {
        // Dữ liệu 5 năm (2022-2026) để đủ bản đồ thường, bản đồ PHCR 12 cột, bản đồ chất lượng và đủ 22 biểu đồ.
        var shapeCommunes = CommuneShapes.Default.ByCode[province.Code].Communes;
        var c0 = shapeCommunes[0];
        var c1 = shapeCommunes[1];
        var rows = new List<string>
        {
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Số CCCD,Tỉnh/TP hiện tại,Mã Phường/Xã hiện tại,Xã/Phường hiện tại,Đối tượng,Đường lây,Ngày XNKĐ,Ngày tử vong,Nguyên nhân tử vong,Đồng ý làm XNNM,Kết quả XN sinh phẩm nhanh,Kết luận nhiễm mới",
        };
        var id = 1;
        void Add(ShapeCommune c, string sex, string dx, string death = "", string cause = "", string cccd = "079090000001") =>
            rows.Add($"P{id++:000},Nguyễn Văn Thử {id},1990,{sex},{cccd},{province.Name},{c.Code},{c.Name},MSM,Tình dục khác giới,{dx},{death},{cause},Có,Nhiễm mới,Nhiễm mới");

        Add(c0, "Nam", "10/01/2022");
        Add(c0, "Nữ", "10/05/2023");
        Add(c0, "Nam", "10/05/2024", "15/06/2025", "Liên quan AIDS", "");
        Add(c0, "Nữ", "10/05/2025");
        for (var i = 0; i < 6; i++)
        {
            Add(c0, i % 2 == 0 ? "Nam" : "Nữ", $"0{i + 1}/03/2026", cccd: $"07909000010{i}");
        }

        Add(c1, "Nam", "10/01/2022");
        Add(c1, "Nam", "10/05/2023");
        Add(c1, "Nữ", "10/05/2024");
        Add(c1, "Nam", "10/05/2025");
        Add(c1, "Nam", "12/11/2026", cccd: "");

        var path = Path.Combine(dir.FullName, "hivinfo_c09.csv");
        File.WriteAllText(path, string.Join("\r\n", rows), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var bothMaps = new JsonObject
        {
            ["epi"] = new JsonObject { ["metric"] = "cumulative", ["png"] = TinyPng, ["ratio"] = 0.7 },
            ["quality"] = new JsonObject { ["metric"] = "flag", ["png"] = TinyPng, ["ratio"] = 0.7 },
        };

        // 1. Toàn bộ 22 mã biểu đồ hợp lệ: xuất đúng 2 sheet (Mục lục 1 dòng + 1 biểu đồ), 0 PNG ngay cả khi có maps.
        Assert.Equal(22, Head.Engine.Reports.EpiCharts.ValidChartIds.Count);
        foreach (var chartId in Head.Engine.Reports.EpiCharts.ValidChartIds)
        {
            var payload = new JsonObject { ["only"] = chartId };
            if (chartId == "trend")
            {
                payload["maps"] = bothMaps.DeepClone();
            }

            var file = analysis.BeginExport("analysis.exportCharts", payload, work.CurrentTier())();
            Assert.Equal("charts", file.Kind);
            Assert.Matches(@"^HEAD_BieuDo_TINH_\d{8}\.xlsx$", file.FileName);
            Assert.Equal(2, file.Sheets);
            Assert.Equal(1, file.Rows);

            using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes));
            Assert.Equal(2, zip.Entries.Count(e => e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.Ordinal) && e.FullName.EndsWith(".xml", StringComparison.Ordinal)));
            Assert.Single(zip.Entries, e => e.FullName.StartsWith("xl/charts/chart", StringComparison.Ordinal) && e.FullName.EndsWith(".xml", StringComparison.Ordinal));
            Assert.DoesNotContain(zip.Entries, e => e.FullName.EndsWith(".png", StringComparison.Ordinal));
            var indexXml = Part(file, "xl/worksheets/sheet1.xml");
            Assert.Single(System.Text.RegularExpressions.Regex.Matches(indexXml, "<hyperlink "));
            Assert.DoesNotContain("Nguyễn Văn Thử", indexXml);
        }

        // 2. Bản đồ dịch tễ thường (only: "mapSvg", metric: "cumulative"): 2 sheet, 1 PNG, 0 chart XML.
        var epiMapFile = analysis.BeginExport("analysis.exportCharts", new JsonObject
        {
            ["only"] = "mapSvg",
            ["maps"] = bothMaps.DeepClone(),
        }, work.CurrentTier())();
        Assert.Equal(2, epiMapFile.Sheets);
        Assert.Equal(1, epiMapFile.Rows);
        Assert.Matches(@"^HEAD_BieuDo_TINH_\d{8}\.xlsx$", epiMapFile.FileName);
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(epiMapFile.Bytes)))
        {
            Assert.Single(zip.Entries, e => e.FullName.EndsWith(".png", StringComparison.Ordinal));
            Assert.DoesNotContain(zip.Entries, e => e.FullName.StartsWith("xl/charts/chart", StringComparison.Ordinal));
        }

        var epiMapSheet = Sheet(epiMapFile, 2);
        Assert.Contains("Bản đồ chỉ số HIV theo xã/phường — Lũy tích", epiMapSheet);
        Assert.DoesNotContain("Bản đồ cảnh báo chất lượng dữ liệu", epiMapSheet);

        // 3. Bản đồ dịch tễ chế độ PHCR (only: "mapSvg", metric: "phcr"): 2 sheet, 1 PNG, bảng 12 cột PHCR.
        var phcrMapFile = analysis.BeginExport("analysis.exportCharts", new JsonObject
        {
            ["only"] = "mapSvg",
            ["maps"] = new JsonObject
            {
                ["epi"] = new JsonObject { ["metric"] = "phcr", ["png"] = TinyPng, ["ratio"] = 0.7 },
            },
        }, work.CurrentTier())();
        Assert.Equal(2, phcrMapFile.Sheets);
        Assert.Equal(1, phcrMapFile.Rows);
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(phcrMapFile.Bytes)))
        {
            Assert.Single(zip.Entries, e => e.FullName.EndsWith(".png", StringComparison.Ordinal));
            Assert.DoesNotContain(zip.Entries, e => e.FullName.StartsWith("xl/charts/chart", StringComparison.Ordinal));
        }

        var phcrMapSheet = Sheet(phcrMapFile, 2);
        Assert.Contains("Bản đồ chỉ số HIV theo xã/phường — Cảnh báo dịch", phcrMapSheet);
        foreach (var col in new[] { "Tỉnh", "Xã", "Ngưỡng", "X−μ", "Ca tháng T", "Tiêu chí đạt" })
        {
            Assert.Contains(col, phcrMapSheet);
        }

        // 4. Bản đồ chất lượng (only: "qmapSvg"): 2 sheet, 1 PNG, 0 chart XML.
        var qMapFile = analysis.BeginExport("analysis.exportCharts", new JsonObject
        {
            ["only"] = "qmapSvg",
            ["maps"] = bothMaps.DeepClone(),
        }, work.CurrentTier())();
        Assert.Equal(2, qMapFile.Sheets);
        Assert.Equal(1, qMapFile.Rows);
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(qMapFile.Bytes)))
        {
            Assert.Single(zip.Entries, e => e.FullName.EndsWith(".png", StringComparison.Ordinal));
            Assert.DoesNotContain(zip.Entries, e => e.FullName.StartsWith("xl/charts/chart", StringComparison.Ordinal));
        }

        var qMapSheet = Sheet(qMapFile, 2);
        Assert.Contains("Bản đồ cảnh báo chất lượng dữ liệu", qMapSheet);

        // 5. Chặn only rỗng, mã lạ, sai kiểu, hoặc mapSvg/qmapSvg thiếu ảnh.
        foreach (var bad in new JsonObject[]
        {
            new() { ["only"] = "" },
            new() { ["only"] = "khong-ton-tai" },
            new() { ["only"] = 123 },
            new() { ["only"] = "mapSvg" },
            new() { ["only"] = "qmapSvg" },
            new() { ["only"] = "mapSvg", ["maps"] = new JsonObject { ["quality"] = bothMaps["quality"]!.DeepClone() } },
        })
        {
            Assert.Equal("invalid_params", Assert.Throws<BridgeException>(
                () => analysis.BeginExport("analysis.exportCharts", bad, work.CurrentTier())).Code);
        }
    }

    [Fact]
    public void LECH28_Tt07_RejectsAPeriodAfterCutoffForPreviewAndExport()
    {
        var path = Path.Combine(dir.FullName, "ky-bao-cao-gia.csv");
        File.WriteAllText(path, $"Tinh HT,Xa HT,Ngay XNKD\r\n{province.Name},{province.Communes[0].Name},30/06/2026",
            new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var tier = work.CurrentTier();
        var quarter = new JsonObject { ["kind"] = "quarter", ["year"] = 2026, ["quarter"] = 3 };
        var query = new JsonObject { ["cutoff"] = "2026-06-30", ["tt07Period"] = quarter, ["format"] = "xlsx" };
        var preview = Record.Exception(() => analysis.Begin("analysis.tt07", query, tier)());
        var export = Record.Exception(() => analysis.BeginExport("analysis.exportTt07", query, tier)());
        Assert.Equal("analysis.tt07PeriodAfterCutoff", Assert.IsType<BridgeException>(preview).Code);
        Assert.Equal("analysis.tt07PeriodAfterCutoff", Assert.IsType<BridgeException>(export).Code);

        quarter["quarter"] = 2;
        query["cutoff"] = "2026-06-15";
        var inProgress = analysis.Begin("analysis.tt07", query, tier)()!;
        Assert.Equal("2026-06-15", inProgress["effectiveCutoff"]!.GetValue<string>());
    }

    [Fact]
    public void C11_Tt07Bridge_PersistsOptionsPerTier_ComputesQuarterAndYear_MatchesKpi_And_ValidatesParams()
    {
        var c1 = province.Communes[0].Name;
        var c2 = province.Communes[1].Name;
        string[] lines =
        [
            "IDQL,Họ tên,Gioi tinh,Nam sinh,Tinh HT,Xa HT,Tinh TT,Xa TT,Tinh XNKĐ,Hiện trạng cư trú hiện tại,Ngay XNKD,Ngay nhap lieu,Ngay chuyen quan ly,Trang Thai NN,Ngay tu vong,RITA,Ngay XNNM,Ca phụ",
            $"P01,Nguyễn Văn A,Nam,1990,{province.Name},{c1},{province.Name},{c1},{province.Name},Đang ở tại địa phương,10/07/2026,12/07/2026,15/07/2026,Còn sống,,Nhiễm mới,20/07/2026,",
            $"P02,Trần Thị B,Nữ,1992,{province.Name},{c1},Tỉnh Tây Ninh,Phường 1,{province.Name},Tạm trú,05/08/2026,06/08/2026,07/08/2026,Còn sống,,Nhiễm lâu,10/08/2026,",
            $"P03,Lê Văn C,Không rõ,1988,{province.Name},{c2},{province.Name},{c2},Tỉnh Long An,Ngoại tỉnh,25/06/2026,05/07/2026,28/06/2026,Tử vong,,Nhiễm mới,08/07/2026,",
            $"P04,Phạm Thị D,Nữ,1985,{province.Name},{c1},{province.Name},{c1},{province.Name},Đang ở tại địa phương,10/03/2024,12/03/2024,15/03/2024,Tử vong,01/09/2026,,,",
            $"P05,Hoàng Văn E,Nam,1995,Tỉnh Đồng Nai,Phường Trảng Dài,{province.Name},{c1},Tỉnh Đồng Nai,Đang ở tại địa phương,01/05/2025,02/05/2025,03/05/2025,Còn sống,,,,",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_c11_tt07.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var provinceTier = work.CurrentTier()!;
        var cutoff = "2026-09-30";

        // 1. Mặc định ở tuyến TINH, Q3/2026: Mục III khớp 4 đẳng thức KPI Phương án A với analysis.run ở cùng ngày chốt.
        var run = Run(new JsonObject { ["cutoff"] = cutoff });
        var kpi = run["epi"]!.AsObject();
        var q3 = analysis.Begin("analysis.tt07", new JsonObject
        {
            ["cutoff"] = cutoff,
            ["tt07Period"] = new JsonObject { ["kind"] = "quarter", ["year"] = 2026, ["quarter"] = 3 },
        }, provinceTier)()!.AsObject();

        Assert.Equal("Quý 3/2026", q3["period"]!["label"]!.GetValue<string>());
        Assert.Equal("30/09/2026", q3["cutoffDisplay"]!.GetValue<string>());
        Assert.Equal(3, q3["sections"]!.AsArray().Count);
        Assert.Equal(1, q3["unknownDeathCount"]!.GetValue<int>());

        var s3Rows = q3["sections"]!.AsArray()[2]!["rows"]!.AsArray();
        var iii1 = s3Rows[0]!["total"]!.GetValue<int>();
        var iii2 = s3Rows[1]!["total"]!.GetValue<int>();
        var iii3 = s3Rows[2]!["total"]!.GetValue<int>();
        Assert.Equal(kpi["total"]!.GetValue<int>(), iii1);
        Assert.Equal(kpi["alive"]!.GetValue<int>(), iii2);
        Assert.Equal(kpi["dead"]!.GetValue<int>() + kpi["unknownDeath"]!.GetValue<int>(), iii3);
        Assert.Equal(iii1, iii2 + iii3);

        // 2. Báo cáo Năm bỏ Mục I (chỉ còn Mục II, III).
        var y2026 = analysis.Begin("analysis.tt07", new JsonObject
        {
            ["cutoff"] = cutoff,
            ["tt07Period"] = new JsonObject { ["kind"] = "year", ["year"] = 2026 },
        }, provinceTier)()!.AsObject();
        Assert.Equal(2, y2026["sections"]!.AsArray().Count);
        Assert.Equal("II", y2026["sections"]!.AsArray()[0]!["id"]!.GetValue<string>());

        // 3. Lưu 6 tùy chọn công thức theo tuyến trong db.Settings với khóa "tt07.pl4." + TierScope.Key(tier).
        var saved = analysis.Begin("analysis.tt07Set", new JsonObject
        {
            ["d1"] = "entry",
            ["d2"] = "htct",
            ["d3"] = "recentTestDate",
            ["d4"] = "exclude",
            ["d5"] = "permanent",
            ["d6"] = "exclude",
        }, provinceTier)()!.AsObject();
        Assert.Equal("entry", saved["d1"]!.GetValue<string>());
        Assert.Equal("permanent", saved["d5"]!.GetValue<string>());

        var expectedKey = "tt07.pl4." + Head.Engine.Tiers.TierScope.Key(provinceTier);
        var storedRaw = session.Database.Settings.Get(expectedKey);
        Assert.NotNull(storedRaw);
        Assert.Contains("\"d4\":\"exclude\"", storedRaw, StringComparison.Ordinal);

        // Gọi lại analysis.tt07 ở tuyến TINH dùng đúng cấu hình đã lưu:
        // Đ5=permanent giữ P01 (Nam), P03 (Không rõ, TV không rõ ngày), P04 (Nữ, TV 01/09/2026), P05 (Nam) và bỏ P02 (TT Tây Ninh);
        // Đ6=exclude bỏ P03 khỏi Tổng -> III.1 = 2 Nam + 1 Nữ = 3 (unknownSex=1); Đ4=exclude -> III.3 = 1 (chỉ P04).
        var afterSet = analysis.Begin("analysis.tt07", new JsonObject
        {
            ["cutoff"] = cutoff,
            ["tt07Period"] = new JsonObject { ["kind"] = "quarter", ["year"] = 2026, ["quarter"] = 3 },
        }, provinceTier)()!.AsObject();
        Assert.Equal("entry", afterSet["options"]!["d1"]!.GetValue<string>());
        Assert.Equal("exclude", afterSet["options"]!["d4"]!.GetValue<string>());
        var afterS3 = afterSet["sections"]!.AsArray()[2]!["rows"]!.AsArray();
        Assert.Equal(2, afterS3[0]!["male"]!.GetValue<int>());
        Assert.Equal(1, afterS3[0]!["female"]!.GetValue<int>());
        Assert.Equal(3, afterS3[0]!["total"]!.GetValue<int>());
        Assert.Equal(1, afterS3[0]!["unknownSex"]!.GetValue<int>());
        Assert.Equal(1, afterS3[2]!["total"]!.GetValue<int>());

        // 4. Đổi sang tuyến khác (TW, VIEN, XA): mỗi tuyến có cài đặt độc lập (cả 4 tuyến đều dùng được).
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        var vienRes = analysis.Begin("analysis.tt07", new JsonObject { ["cutoff"] = cutoff }, work.CurrentTier())()!.AsObject();
        Assert.Equal("dx", vienRes["options"]!["d1"]!.GetValue<string>());
        Assert.Equal("includeSection3", vienRes["options"]!["d4"]!.GetValue<string>());

        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        var twRes = analysis.Begin("analysis.tt07", new JsonObject { ["cutoff"] = cutoff }, work.CurrentTier())()!.AsObject();
        Assert.Equal(5, twRes["sections"]!.AsArray()[2]!["rows"]!.AsArray()[0]!["total"]!.GetValue<int>());

        // 5. Từ chối tham số sai với invalid_params.
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() =>
            analysis.Begin("analysis.tt07Set", new JsonObject { ["d1"] = "khong-hop-le" }, provinceTier)).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() =>
            analysis.Begin("analysis.tt07Set", new JsonObject { ["d4"] = "unknown" }, provinceTier)).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() =>
            analysis.Begin("analysis.tt07", new JsonObject
            {
                ["tt07Period"] = new JsonObject { ["kind"] = "quarter", ["year"] = 2026, ["quarter"] = 5 },
            }, provinceTier)).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() =>
            analysis.Begin("analysis.tt07", new JsonObject
            {
                ["tt07Period"] = new JsonObject { ["kind"] = "month", ["year"] = 2026 },
            }, provinceTier)).Code);
    }

    [Fact]
    public void C12_ExportTt07_DocxAndXlsx_AllTiers_AuditExport_And_ValidatesParams()
    {
        var c1 = province.Communes[0].Name;
        string[] lines =
        [
            "IDQL,Họ tên,Gioi tinh,Nam sinh,Tinh HT,Xa HT,Tinh TT,Xa TT,Tinh XNKĐ,Hiện trạng cư trú hiện tại,Ngay XNKD,Ngay nhap lieu,Ngay chuyen quan ly,Trang Thai NN,Ngay tu vong,RITA,Ngay XNNM,Ca phụ",
            $"E01,Nguyễn Văn A,Nam,1990,{province.Name},{c1},{province.Name},{c1},{province.Name},Đang ở tại địa phương,15/07/2026,16/07/2026,17/07/2026,Còn sống,,Nhiễm mới,20/07/2026,",
            $"E02,Trần Thị B,Nữ,1992,{province.Name},{c1},Tỉnh Long An,Phường 1,{province.Name},Tạm trú,10/08/2026,11/08/2026,12/08/2026,Còn sống,,Nhiễm lâu,15/08/2026,",
            $"E03,Lê Văn C,Không rõ,1988,{province.Name},{c1},{province.Name},{c1},{province.Name},Đang ở tại địa phương,05/03/2025,06/03/2025,07/03/2025,Tử vong,,,,",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_c12_tt07.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var pTier = work.CurrentTier()!;
        var q3Period = new JsonObject { ["kind"] = "quarter", ["year"] = 2026, ["quarter"] = 3 };

        // 1. analysis.tt07 trả đủ recipient, docx/xlsx tên tệp và header mặc định.
        var tt07 = analysis.Begin("analysis.tt07", new JsonObject { ["cutoff"] = "2026-09-30", ["tt07Period"] = q3Period.DeepClone() }, pTier)()!.AsObject();
        Assert.Contains("Cục Phòng bệnh", tt07["recipient"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Matches(@"^Phu_luc_4_TT07_Q3_2026_\d{8}\.docx$", tt07["docx"]!.GetValue<string>());
        Assert.Matches(@"^Phu_luc_4_TT07_Q3_2026_\d{8}\.xlsx$", tt07["xlsx"]!.GetValue<string>());

        // 2. Xuất Word (.docx) và Excel (.xlsx) với thể thức ghi đè; không mang định danh, ghi AuditKinds.Export.
        var docx = analysis.BeginExport("analysis.exportTt07", new JsonObject
        {
            ["cutoff"] = "2026-09-30",
            ["tt07Period"] = q3Period.DeepClone(),
            ["format"] = "docx",
            ["header"] = new JsonObject { ["parentAgency"] = "SỞ Y TẾ THỬ C12", ["issuingAgency"] = "CDC THỬ C12", ["signerTitle"] = "GIÁM ĐỐC THỬ" },
        }, pTier)();
        Assert.Equal("tt07", docx.Kind);
        Assert.False(docx.Identified);
        Assert.Matches(@"^Phu_luc_4_TT07_Q3_2026_\d{8}\.docx$", docx.FileName);
        using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(docx.Bytes)))
        {
            using var sr = new StreamReader(zip.GetEntry("word/document.xml")!.Open());
            var xml = sr.ReadToEnd();
            Assert.Contains("SỞ Y TẾ THỬ C12", xml, StringComparison.Ordinal);
            Assert.Contains("GIÁM ĐỐC THỬ", xml, StringComparison.Ordinal);
            Assert.DoesNotContain("Nguyễn Văn A", xml, StringComparison.Ordinal);
        }

        var xlsx = analysis.BeginExport("analysis.exportTt07", new JsonObject
        {
            ["cutoff"] = "2026-09-30",
            ["tt07Period"] = new JsonObject { ["kind"] = "year", ["year"] = 2026 },
            ["format"] = "xlsx",
        }, pTier)();
        Assert.Equal("tt07", xlsx.Kind);
        Assert.Equal(2, xlsx.Sheets);
        Assert.False(xlsx.Identified);
        Assert.Matches(@"^Phu_luc_4_TT07_2026_\d{8}\.xlsx$", xlsx.FileName);
        // Thể thức đã lưu theo tuyến trong phiên được dùng lại ở lần xuất kế tiếp.
        var xlsxSheet1 = Sheet(xlsx, 1);
        Assert.Contains("SỞ Y TẾ THỬ C12", xlsxSheet1, StringComparison.Ordinal);
        Assert.DoesNotContain("Nguyễn Văn A", xlsxSheet1, StringComparison.Ordinal);

        // Ghi nhật ký xuất thường (AuditKinds.Export), không ghi AuditKinds.IdentifiedExport.
        var outFolder = Directory.CreateDirectory(Path.Combine(dir.FullName, "out-c12")).FullName;
        analysis.Exported(docx, outFolder, ExportTarget.Write(outFolder, docx.FileName, docx.Bytes));
        Assert.Single(session.Database.Audit.RecentByKind(AuditKinds.Export));
        Assert.Empty(session.Database.Audit.RecentByKind(AuditKinds.IdentifiedExport));

        // 3. Cả 4 tuyến (XA, TINH, VIEN, TW) đều xuất được Phụ lục 4.
        work.Invoke("tier.set", new JsonObject { ["id"] = "XA", ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["provinceName"] = province.Name, ["communeCode"] = province.Communes[0].Code, ["communeName"] = c1 } });
        Assert.Equal("tt07", analysis.BeginExport("analysis.exportTt07", new JsonObject { ["format"] = "docx" }, work.CurrentTier())().Kind);
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        Assert.Equal("tt07", analysis.BeginExport("analysis.exportTt07", new JsonObject { ["format"] = "docx" }, work.CurrentTier())().Kind);
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        Assert.Equal("tt07", analysis.BeginExport("analysis.exportTt07", new JsonObject { ["format"] = "xlsx" }, work.CurrentTier())().Kind);

        // 4. Từ chối định dạng/kỳ/tùy chọn sai với invalid_params.
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() =>
            analysis.BeginExport("analysis.exportTt07", new JsonObject { ["format"] = "pdf" }, pTier)).Code);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() =>
            analysis.BeginExport("analysis.exportTt07", new JsonObject { ["format"] = "docx", ["options"] = new JsonObject { ["d2"] = "sai" } }, pTier)).Code);
    }

    [Fact]
    public void C13_AppVersionAndCopyright_MatchRelease203Spec()
    {
        Assert.Equal("2.1.0", BridgeHost.AppVersion.Split('+')[0]);
        Assert.Equal(
            "© 2026 · Bản quyền thuộc Cục Phòng bệnh, với sự tham gia đóng góp của Viện Pasteur Thành phố Hồ Chí Minh, Viện Vệ sinh dịch tễ Trung ương, U.S. CDC tại Việt Nam.",
            BridgeHost.AppCopyright);
    }

    [Fact]
    public void C14_ExportCharts_PeriodCards_MatchEpiAggregator_ExportAllRoutes_And_ReflectFilters()
    {
        // Giữ nguyên tập 22 biểu đồ và 24 mã xuất cũ của C09; 3 mã thẻ "Trong kỳ" nằm riêng ở PeriodCardIds.
        Assert.Equal(22, Head.Engine.Reports.EpiCharts.ValidChartIds.Count);
        Assert.Equal(24, Head.Engine.Reports.EpiCharts.ValidExportIds.Count);
        Assert.Equal(3, Head.Engine.Reports.EpiCharts.PeriodCardIds.Count);
        foreach (var pid in Head.Engine.Reports.EpiCharts.PeriodCardIds)
        {
            Assert.DoesNotContain(pid, Head.Engine.Reports.EpiCharts.ValidChartIds);
            Assert.DoesNotContain(pid, Head.Engine.Reports.EpiCharts.ValidExportIds);
        }

        // Dữ liệu giả định nhiều giới tính, đủ 5 nhóm tuổi + "Không rõ", đủ 4 nhóm đường lây thực tế của HivClassifier.RouteGroup,
        // 2 xã khác nhau và nhiều kỳ/năm để kiểm tra lọc giới tính, lọc xã, lọc kỳ và trường hợp periodNew == 0.
        var c0 = province.Communes[0].Name;
        var c1 = province.Communes[1].Name;
        var fakeNames = new[]
        {
            "Họ Tên Thử C14-01", "Họ Tên Thử C14-02", "Họ Tên Thử C14-03", "Họ Tên Thử C14-04",
            "Họ Tên Thử C14-05", "Họ Tên Thử C14-06", "Họ Tên Thử C14-07", "Họ Tên Thử C14-08",
            "Họ Tên Thử C14-09", "Họ Tên Thử C14-10",
        };
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Đối tượng,Đường lây,Số CCCD",
            $"C14P01,{fakeNames[0]},2015,Nam,{province.Name},{c0},15/02/2025,Con của người nhiễm,Mẹ truyền sang con,079215000101",
            $"C14P02,{fakeNames[1]},2008,Nữ,{province.Name},{c0},18/03/2025,MSM,Tình dục đồng giới nam,079208000102",
            $"C14P03,{fakeNames[2]},2003,Nam,{province.Name},{c0},20/04/2025,Nghiện chích ma túy,Tiêm chích ma túy,079203000103",
            $"C14P04,{fakeNames[3]},1992,Nam,{province.Name},{c0},22/05/2025,MSM,Tình dục khác giới,079192000104",
            $"C14P05,{fakeNames[4]},1965,Nữ,{province.Name},{c1},10/06/2025,Khác,Không rõ,079165000105",
            $"C14P06,{fakeNames[5]},,Không rõ,{province.Name},{c1},12/07/2025,Khác,Truyền máu,079190000106",
            $"C14P07,{fakeNames[6]},1995,Nam,{province.Name},{c1},08/08/2025,Vợ/chồng/bạn tình của người nhiễm,Tình dục khác giới,079195000107",
            $"C14P08,{fakeNames[7]},1990,Nữ,{province.Name},{c0},14/03/2024,Nghiện chích ma túy,Tiêm chích ma túy,079190000108",
            $"C14P09,{fakeNames[8]},1988,Nam,{province.Name},{c1},19/04/2024,MSM,Tình dục đồng giới nam,079188000109",
            $"C14P10,{fakeNames[9]},1985,Nam,{province.Name},{c0},05/11/2025,Khác,,079185000110",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_c14.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        var plan = work.PrepareImport(DatasetKinds.HivInfo, path);
        work.CommitImport(plan);
        SetProvinceTier();

        var tier = work.CurrentTier()!;

        static Dictionary<string, string> ReadCells(string sheetXml)
        {
            var doc = System.Xml.Linq.XDocument.Parse(sheetXml);
            System.Xml.Linq.XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
            var map = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var c in doc.Descendants(ns + "c"))
            {
                var r = c.Attribute("r")?.Value;
                var v = c.Element(ns + "v")?.Value;
                if (r is not null && v is not null)
                {
                    map[r] = v;
                }
            }

            return map;
        }

        static double NumCell(Dictionary<string, string> cells, string addr) =>
            double.Parse(cells[addr], System.Globalization.CultureInfo.InvariantCulture);

        void AssertNoPiiInWorkbook(ExportFile file)
        {
            using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes));
            foreach (var entry in zip.Entries)
            {
                if (!entry.FullName.EndsWith(".xml", StringComparison.Ordinal) && !entry.FullName.EndsWith(".rels", StringComparison.Ordinal))
                {
                    continue;
                }

                using var sr = new StreamReader(entry.Open());
                var text = sr.ReadToEnd();
                foreach (var n in fakeNames)
                {
                    Assert.DoesNotContain(n, text, StringComparison.Ordinal);
                }

                Assert.DoesNotContain("C14P0", text, StringComparison.Ordinal);
                Assert.DoesNotContain("079215000101", text, StringComparison.Ordinal);
            }
        }

        void VerifyPeriodExports(JsonObject baseQuery, bool expectNoExtraFilter, string? expectedFilterSubstring = null)
        {
            var run = Run(baseQuery.DeepClone().AsObject());
            var epi = run["epi"]!.AsObject();
            var periodNew = epi["periodNew"]!.GetValue<int>();

            var cases = new[]
            {
                (Id: Head.Engine.Reports.EpiCharts.NewSexPeriodId, Field: "newSex", Title: "Ca mới phát hiện trong kỳ — Giới tính", Doughnut: true),
                (Id: Head.Engine.Reports.EpiCharts.NewAgePeriodId, Field: "newAge", Title: "Ca mới phát hiện trong kỳ — Nhóm tuổi", Doughnut: false),
                (Id: Head.Engine.Reports.EpiCharts.NewRoutePeriodId, Field: "newRoute", Title: "Ca mới phát hiện trong kỳ — Đường lây", Doughnut: true),
            };

            foreach (var c in cases)
            {
                var payload = baseQuery.DeepClone().AsObject();
                payload["only"] = c.Id;
                var file = analysis.BeginExport("analysis.exportCharts", payload, tier)();
                Assert.Equal("charts", file.Kind);
                Assert.False(file.Identified);
                Assert.Equal(2, file.Sheets);
                Assert.Equal(1, file.Rows);
                Assert.Matches(@"^HEAD_BieuDo_TINH_\d{8}\.xlsx$", file.FileName);

                var expectedGroups = epi[c.Field]!.AsArray()
                    .Select(x => (Label: x!["label"]!.GetValue<string>(), Count: x["value"]!.GetValue<int>()))
                    .ToList();

                var sheetXml = Sheet(file, 2);
                var cells = ReadCells(sheetXml);

                Assert.Equal(c.Title, cells["A1"]);
                var note = cells["A2"];
                Assert.Contains("Tuyến Tỉnh / Thành phố", note, StringComparison.Ordinal);
                if (expectNoExtraFilter)
                {
                    Assert.Contains("Không lọc thêm", note, StringComparison.Ordinal);
                }
                else if (expectedFilterSubstring is not null)
                {
                    Assert.DoesNotContain("Không lọc thêm", note, StringComparison.Ordinal);
                    Assert.Contains(expectedFilterSubstring, note, StringComparison.Ordinal);
                }

                if (c.Id == Head.Engine.Reports.EpiCharts.NewRoutePeriodId)
                {
                    Assert.Contains("Màn hình chỉ hiện 5 nhóm đầu; bảng này xuất đủ các nhóm.", note, StringComparison.Ordinal);
                }
                else
                {
                    Assert.DoesNotContain("Màn hình chỉ hiện 5 nhóm đầu", note, StringComparison.Ordinal);
                }

                Assert.Equal("Nhóm", cells["A3"]);
                Assert.Equal("Số ca", cells["B3"]);
                Assert.Equal("Tỷ lệ %", cells["C3"]);

                for (var i = 0; i < expectedGroups.Count; i++)
                {
                    var rowNum = 4 + i;
                    Assert.Equal(expectedGroups[i].Label, cells[$"A{rowNum}"]);
                    Assert.Equal(expectedGroups[i].Count, NumCell(cells, $"B{rowNum}"), precision: 6);
                    var expectedPct = periodNew > 0 ? (double)expectedGroups[i].Count / periodNew : 0.0;
                    Assert.Equal(expectedPct, NumCell(cells, $"C{rowNum}"), precision: 6);
                }

                var totalRow = 4 + expectedGroups.Count;
                Assert.Equal("Tổng", cells[$"A{totalRow}"]);
                Assert.Equal(periodNew, NumCell(cells, $"B{totalRow}"), precision: 6);
                Assert.Equal(periodNew > 0 ? 1.0 : 0.0, NumCell(cells, $"C{totalRow}"), precision: 6);

                using (var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes)))
                {
                    Assert.Equal(2, zip.Entries.Count(e => e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.Ordinal) && e.FullName.EndsWith(".xml", StringComparison.Ordinal)));
                    Assert.DoesNotContain(zip.Entries, e => e.FullName.EndsWith(".png", StringComparison.Ordinal));
                    if (expectedGroups.Count > 0)
                    {
                        var chartEntry = zip.GetEntry("xl/charts/chart1.xml");
                        Assert.NotNull(chartEntry);
                        Assert.NotNull(zip.GetEntry("xl/drawings/drawing1.xml"));
                        var chartXml = Part(file, "xl/charts/chart1.xml");
                        Assert.Contains($"!$A$4:$A${3 + expectedGroups.Count}</c:f>", chartXml, StringComparison.Ordinal);
                        Assert.Contains($"!$B$4:$B${3 + expectedGroups.Count}</c:f>", chartXml, StringComparison.Ordinal);
                        if (c.Doughnut)
                        {
                            Assert.Contains("<c:doughnutChart>", chartXml, StringComparison.Ordinal);
                        }
                        else
                        {
                            Assert.Contains("<c:barDir val=\"col\"/>", chartXml, StringComparison.Ordinal);
                        }

                        Assert.DoesNotContain("Tổng", chartXml, StringComparison.Ordinal);
                    }
                    else
                    {
                        Assert.Null(zip.GetEntry("xl/charts/chart1.xml"));
                        Assert.Null(zip.GetEntry("xl/drawings/drawing1.xml"));
                        Assert.DoesNotContain("<drawing", sheetXml, StringComparison.Ordinal);
                    }
                }

                AssertNoPiiInWorkbook(file);
            }
        }

        // 1. Mặc định không lọc thêm: đối chiếu trực tiếp với EpiAggregator + kiểm tra đủ 4 nhóm đường lây và thứ tự nhóm tuổi.
        var defaultQuery = new JsonObject();
        var defaultRun = Run(defaultQuery);
        var defaultEpiJson = defaultRun["epi"]!.AsObject();
        var directEpi = new Head.Engine.Epi.EpiAggregator(plan.Intake.Columns, plan.Intake.Map, instituteBuild: false).Compute(
            plan.Intake.DedupedRecords,
            Head.Engine.Quality.QualityContext.Create(
                plan.Intake.DefaultCutoff,
                Head.Engine.Filters.ReportPeriods.Default(Head.Engine.Filters.ReportPeriods.DataYears(plan.Intake.DedupedRecords), plan.Intake.DefaultCutoff, plan.CurrentYear),
                DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7))));
        Assert.Equal(directEpi.PeriodNew, defaultEpiJson["periodNew"]!.GetValue<int>());
        Assert.Equal(10, directEpi.PeriodNew);
        Assert.Equal(
            directEpi.OrderedPeriodAge().Select(x => $"{x.Label}:{x.Count}"),
            defaultEpiJson["newAge"]!.AsArray().Select(x => $"{x!["label"]!.GetValue<string>()}:{x["value"]!.GetValue<int>()}"));
        Assert.Equal(
            ["<15", "15–19", "20–24", "25–49", "50+", "Không rõ"],
            directEpi.OrderedPeriodAge().Select(x => x.Label));
        Assert.Equal(
            new HashSet<string>(["Tình dục", "Đường máu", "Mẹ truyền sang con", "Không rõ"]),
            directEpi.OrderedPeriodRoute().Select(x => x.Label).ToHashSet(StringComparer.Ordinal));

        VerifyPeriodExports(defaultQuery, expectNoExtraFilter: true);

        // 2. Bộ lọc giới tính ("Nam") làm đổi số và bảng xuất khớp đúng.
        var sexFilter = new JsonObject { ["filter"] = new JsonObject { ["sex"] = new JsonArray("Nam") } };
        Assert.True(Run(sexFilter)["epi"]!["periodNew"]!.GetValue<int>() < defaultEpiJson["periodNew"]!.GetValue<int>());
        VerifyPeriodExports(sexFilter, expectNoExtraFilter: false, expectedFilterSubstring: "Nam");

        // 3. Bộ lọc xã (communeKey) làm đổi số và bảng xuất khớp đúng.
        var communeFilter = new JsonObject { ["filter"] = new JsonObject { ["communeKey"] = new JsonArray($"{province.Name}|{c1}") } };
        Assert.Equal(4, Run(communeFilter)["epi"]!["periodNew"]!.GetValue<int>());
        VerifyPeriodExports(communeFilter, expectNoExtraFilter: false, expectedFilterSubstring: c1);

        // 4. Bộ lọc kỳ (chỉ 2025 tháng 1–6) + ngày chốt làm đổi số và bảng xuất khớp đúng.
        var narrowPeriod = new JsonObject
        {
            ["period"] = new JsonObject { ["y1"] = 2025, ["y2"] = 2025, ["m1"] = 1, ["m2"] = 6, ["full"] = false },
            ["cutoff"] = "2025-06-30",
        };
        Assert.Equal(5, Run(narrowPeriod)["epi"]!["periodNew"]!.GetValue<int>());
        VerifyPeriodExports(narrowPeriod, expectNoExtraFilter: true);

        // 5. Trường hợp periodNew == 0 (kỳ không có ca mới): vẫn xuất tệp 2 sheet hợp lệ không có chart/drawing rỗng.
        var emptyPeriod = new JsonObject
        {
            ["period"] = new JsonObject { ["y1"] = 2020, ["y2"] = 2020, ["m1"] = 1, ["m2"] = 12, ["full"] = true },
        };
        Assert.Equal(0, Run(emptyPeriod)["epi"]!["periodNew"]!.GetValue<int>());
        VerifyPeriodExports(emptyPeriod, expectNoExtraFilter: true);
    }

    [Fact]
    public void C15_TwMap_Has34ProvincesInProvinceLayer_And_CommuneLevelPhcr()
    {
        var other = AreaCatalog.Default.FindProvince("01")!;
        var shapeCommunes = CommuneShapes.Default.ByCode[province.Code].Communes;
        var otherShapeCommunes = CommuneShapes.Default.ByCode[other.Code].Communes;
        var c0 = shapeCommunes[0];
        var c1 = shapeCommunes[1];
        var otherC0 = otherShapeCommunes[0];

        var rows = new List<string>
        {
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Mã Phường/Xã hiện tại,Xã/Phường hiện tại,Ngày XNKĐ",
        };
        var id = 1;
        void Add(string provName, string communeCode, string communeName, string dx) =>
            rows.Add($"C15P{id++:000},Bệnh nhân Giả {id},1990,Nam,{provName},{communeCode},{communeName},{dx}");

        // Đủ 48 tháng nền tại 11/2026 cho c0, c1 (tỉnh chính) và otherC0 (Hà Nội).
        foreach (var (provName, c) in new[] { (province.Name, c0), (province.Name, c1), (other.Name, otherC0) })
        {
            Add(provName, c.Code, c.Name, "10/01/2022");
            Add(provName, c.Code, c.Name, "10/05/2023");
            Add(provName, c.Code, c.Name, "10/05/2024");
            Add(provName, c.Code, c.Name, "10/05/2025");
        }

        // c0: 8 ca trong X -> Đỏ; c1: 3 ca trong tháng T (11/2026) -> Vàng khi ngưỡng tháng = 3; otherC0: 1 ca -> ok.
        for (var i = 0; i < 8; i++)
        {
            Add(province.Name, c0.Code, c0.Name, $"0{i + 1}/03/2026");
        }

        for (var i = 0; i < 3; i++)
        {
            Add(province.Name, c1.Code, c1.Name, $"1{i}/11/2026");
        }

        Add(other.Name, otherC0.Code, otherC0.Name, "05/06/2026");
        // Thêm 1 hồ sơ biết tỉnh nhưng không khớp xã để xác nhận lớp tỉnh vẫn tính vào tỉnh trong khi PHCR tính theo xã.
        Add(province.Name, "", "Xã Không Khớp Địa Giới", "12/04/2026");

        var path = Path.Combine(dir.FullName, "hivinfo_c15_tw_phcr.csv");
        File.WriteAllText(path, string.Join("\r\n", rows), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });

        var provKey = Head.Engine.Issues.Phcr.ProvinceKey(province.Name);
        analysis.Begin("analysis.phcrSet", new JsonObject
        {
            ["minExcess"] = 2,
            ["sdMode"] = "sample",
            ["evalMonth"] = "2026-11",
            ["minMonthlyByProvince"] = new JsonObject { [provKey] = 3 },
        }, work.CurrentTier())();

        var run = Run();
        var epiMap = run["map"]!["epi"]!;
        var qualityMap = run["map"]!["quality"]!;

        // 1. Tuyến TW chưa lọc tỉnh: byProvince có đúng 34 tỉnh/TP.
        var byProvince = epiMap["byProvince"]!;
        var provNames = byProvince["provinces"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray();
        Assert.Equal(34, provNames.Length);
        Assert.Equal(CommuneShapes.Default.Provinces.Count, provNames.Length);
        Assert.Equal(34, qualityMap["byProvince"]!["provinces"]!.AsArray().Count);

        // 2. PHCR trên bản đồ TW vẫn trả mức từng xã (đủ 3.321 xã của cả nước) và đánh đúng Đỏ/Vàng/ok theo xã.
        var phcr = epiMap["phcr"]!;
        Assert.True(phcr["hasSufficientBaseline"]!.GetValue<bool>());
        Assert.Equal(1, phcr["red"]!.GetValue<int>());
        Assert.Equal(1, phcr["yellow"]!.GetValue<int>());

        var shapes = analysis.Begin("analysis.mapShapes", new JsonObject { ["key"] = epiMap["key"]!.GetValue<string>() }, work.CurrentTier())()!;
        var unitCodes = shapes["units"]!.AsArray().Select(u => u!["code"]!.GetValue<string>()).ToList();
        var phcrUnits = phcr["units"]!.AsArray();
        Assert.Equal(3321, unitCodes.Count);
        Assert.Equal(3321, phcrUnits.Count);
        Assert.Equal(3321, epiMap["inFilter"]!.AsArray().Count);

        var idx0 = unitCodes.IndexOf(c0.Code);
        var idx1 = unitCodes.IndexOf(c1.Code);
        var idxOther = unitCodes.IndexOf(otherC0.Code);
        Assert.Equal("red", phcrUnits[idx0]!["level"]!.GetValue<string>());
        Assert.Equal(8, phcrUnits[idx0]!["x"]!.GetValue<int>());
        Assert.Equal("yellow", phcrUnits[idx1]!["level"]!.GetValue<string>());
        Assert.Equal(3, phcrUnits[idx1]!["monthT"]!.GetValue<int>());
        Assert.Equal("ok", phcrUnits[idxOther]!["level"]!.GetValue<string>());

        // 3. Quy tắc 3b: xuất Excel mapSvg vẫn dùng allProvinces: false (chỉ tính các xã của 2 tỉnh có hồ sơ, như HEAD 1.0).
        var maps = new JsonObject
        {
            ["epi"] = new JsonObject { ["metric"] = "cumulative", ["png"] = TinyPng, ["ratio"] = 0.75 },
        };
        var exported = analysis.BeginExport("analysis.exportCharts", new JsonObject { ["only"] = "mapSvg", ["maps"] = maps }, work.CurrentTier())();
        var sheetXml = Part(exported, "xl/worksheets/sheet2.xml");
        var expectedRows = shapeCommunes.Count + otherShapeCommunes.Count;
        Assert.True(expectedRows < 3321);
        Assert.Contains($"r=\"A{3 + expectedRows}\"", sheetXml, StringComparison.Ordinal);
        Assert.DoesNotContain($"r=\"A{4 + expectedRows}\"", sheetXml, StringComparison.Ordinal);
    }

    [Fact]
    public void C16_PeriodCards_Excel_HasDoughnutAndBarCharts_MatchingTableWithoutTotal()
    {
        var c0 = province.Communes[0].Name;
        // Cố ý cho "Không rõ" nhiều hơn Nữ (giới tính: Nam=5, Không rõ=3, Nữ=2) và nhiều hơn Đường máu / Mẹ truyền sang con
        // (đường lây: Tình dục=4, Không rõ=3, Đường máu=2, Mẹ truyền sang con=1) để kiểm "Không rõ" luôn đứng cuối bảng và cuối lát.
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Đường lây,Số CCCD",
            $"C16P01,Người Thử C16-01,2015,Nam,{province.Name},{c0},10/01/2025,Mẹ truyền sang con,079215001601",
            $"C16P02,Người Thử C16-02,2008,Nam,{province.Name},{c0},15/02/2025,Tình dục khác giới,079208001602",
            $"C16P03,Người Thử C16-03,2003,Nam,{province.Name},{c0},20/03/2025,Tình dục đồng giới nam,079203001603",
            $"C16P04,Người Thử C16-04,1992,Nam,{province.Name},{c0},12/04/2025,Tiêm chích ma túy,079192001604",
            $"C16P05,Người Thử C16-05,1988,Nam,{province.Name},{c0},18/05/2025,Tình dục khác giới,079188001605",
            $"C16P06,Người Thử C16-06,1995,Nữ,{province.Name},{c0},22/06/2025,Tình dục khác giới,079195001606",
            $"C16P07,Người Thử C16-07,1968,Nữ,{province.Name},{c0},10/07/2025,Truyền máu,079168001607",
            $"C16P08,Người Thử C16-08,1990,Không rõ,{province.Name},{c0},14/08/2025,Không rõ,079190001608",
            $"C16P09,Người Thử C16-09,1985,Không rõ,{province.Name},{c0},19/09/2025,,079185001609",
            $"C16P10,Người Thử C16-10,,Không rõ,{province.Name},{c0},25/10/2025,,079180001610",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_c16.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        SetProvinceTier();

        var tier = work.CurrentTier()!;
        var run = Run();
        var epi = run["epi"]!.AsObject();
        Assert.Equal(10, epi["periodNew"]!.GetValue<int>());

        // Kiểm tra EpiAggregator.OrderCounts(..., unknownLast: true) đưa "Không rõ" xuống cuối cho Giới tính và Đường lây.
        Assert.Equal(
            ["Nam", "Nữ", "Không rõ"],
            epi["newSex"]!.AsArray().Select(x => x!["label"]!.GetValue<string>()));
        Assert.Equal(
            ["Tình dục", "Đường máu", "Mẹ truyền sang con", "Không rõ"],
            epi["newRoute"]!.AsArray().Select(x => x!["label"]!.GetValue<string>()));
        Assert.Equal(
            ["<15", "15–19", "20–24", "25–49", "50+", "Không rõ"],
            epi["newAge"]!.AsArray().Select(x => x!["label"]!.GetValue<string>()));

        static Dictionary<string, string> ReadCells(string sheetXml)
        {
            var doc = System.Xml.Linq.XDocument.Parse(sheetXml);
            System.Xml.Linq.XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
            var map = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var c in doc.Descendants(ns + "c"))
            {
                var r = c.Attribute("r")?.Value;
                var v = c.Element(ns + "v")?.Value;
                if (r is not null && v is not null)
                {
                    map[r] = v;
                }
            }

            return map;
        }

        var specs = new[]
        {
            (
                Id: Head.Engine.Reports.EpiCharts.NewSexPeriodId,
                Field: "newSex",
                IsDoughnut: true,
                ExpectedColors: new[] { "005EAA", "88C3EA", "C9D3DC" }
            ),
            (
                Id: Head.Engine.Reports.EpiCharts.NewAgePeriodId,
                Field: "newAge",
                IsDoughnut: false,
                ExpectedColors: new[] { "005EAA" }
            ),
            (
                Id: Head.Engine.Reports.EpiCharts.NewRoutePeriodId,
                Field: "newRoute",
                IsDoughnut: true,
                ExpectedColors: new[] { "005EAA", "88C3EA", "BB4D00", "C9D3DC" }
            ),
        };

        System.Xml.Linq.XNamespace cNs = "http://schemas.openxmlformats.org/drawingml/2006/chart";
        System.Xml.Linq.XNamespace aNs = "http://schemas.openxmlformats.org/drawingml/2006/main";

        foreach (var s in specs)
        {
            var file = analysis.BeginExport("analysis.exportCharts", new JsonObject { ["only"] = s.Id }, tier)();
            var groups = epi[s.Field]!.AsArray()
                .Select(x => (Label: x!["label"]!.GetValue<string>(), Count: x["value"]!.GetValue<int>()))
                .ToList();
            var k = groups.Count;

            using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(file.Bytes));
            Assert.NotNull(zip.GetEntry("xl/drawings/drawing1.xml"));
            Assert.NotNull(zip.GetEntry("xl/charts/chart1.xml"));

            var sheetXml = Sheet(file, 2);
            Assert.Contains("<drawing", sheetXml, StringComparison.Ordinal);
            var cells = ReadCells(sheetXml);
            Assert.Equal("Tổng", cells[$"A{4 + k}"]);
            Assert.Equal(10.0, double.Parse(cells[$"B{4 + k}"], System.Globalization.CultureInfo.InvariantCulture), precision: 6);

            var chartXml = Part(file, "xl/charts/chart1.xml");
            Assert.DoesNotContain("Tổng", chartXml, StringComparison.Ordinal);
            Assert.DoesNotContain("Người Thử C16", chartXml, StringComparison.Ordinal);
            Assert.DoesNotContain("C16P0", sheetXml, StringComparison.Ordinal);

            var doc = System.Xml.Linq.XDocument.Parse(chartXml);
            var ser = Assert.Single(doc.Descendants(cNs + "ser"));

            if (s.IsDoughnut)
            {
                var doughnut = Assert.Single(doc.Descendants(cNs + "doughnutChart"));
                Assert.Empty(doc.Descendants(cNs + "barChart"));
                Assert.Equal("50", doughnut.Element(cNs + "holeSize")?.Attribute("val")?.Value);
                Assert.Equal("1", doughnut.Element(cNs + "varyColors")?.Attribute("val")?.Value);
                Assert.NotNull(doc.Descendants(cNs + "legend").SingleOrDefault());
                // Không gán color ở cấp series khi là doughnut để <c:dPt> tô từng lát rõ nét.
                Assert.Null(ser.Element(cNs + "spPr"));

                var dPts = ser.Elements(cNs + "dPt").ToList();
                Assert.Equal(s.ExpectedColors.Length, dPts.Count);
                for (var i = 0; i < dPts.Count; i++)
                {
                    Assert.Equal(i.ToString(System.Globalization.CultureInfo.InvariantCulture), dPts[i].Element(cNs + "idx")?.Attribute("val")?.Value);
                    var hex = dPts[i].Descendants(aNs + "srgbClr").Single().Attribute("val")?.Value;
                    Assert.Equal(s.ExpectedColors[i], hex);
                }
            }
            else
            {
                var bar = Assert.Single(doc.Descendants(cNs + "barChart"));
                Assert.Empty(doc.Descendants(cNs + "doughnutChart"));
                Assert.Equal("col", bar.Element(cNs + "barDir")?.Attribute("val")?.Value);
                var seriesHex = ser.Element(cNs + "spPr")?.Descendants(aNs + "srgbClr").Single().Attribute("val")?.Value;
                Assert.Equal("005EAA", seriesHex);
            }

            // Dải <c:cat> và <c:val> kết thúc đúng tại dòng 3 + K (không chứa dòng Tổng).
            var catFormula = ser.Element(cNs + "cat")!.Descendants(cNs + "f").Single().Value;
            var valFormula = ser.Element(cNs + "val")!.Descendants(cNs + "f").Single().Value;
            Assert.EndsWith($"!$A$4:$A${3 + k}", catFormula, StringComparison.Ordinal);
            Assert.EndsWith($"!$B$4:$B${3 + k}", valFormula, StringComparison.Ordinal);

            // Cache trong XML khớp 100% giá trị từng ô trong bảng sheet2.xml.
            var strPts = ser.Element(cNs + "cat")!.Descendants(cNs + "strCache").Single().Elements(cNs + "pt").ToList();
            var numPts = ser.Element(cNs + "val")!.Descendants(cNs + "numCache").Single().Elements(cNs + "pt").ToList();
            Assert.Equal(k, strPts.Count);
            Assert.Equal(k, numPts.Count);
            for (var i = 0; i < k; i++)
            {
                var rowNum = 4 + i;
                Assert.Equal(cells[$"A{rowNum}"], strPts[i].Element(cNs + "v")!.Value);
                var tableVal = double.Parse(cells[$"B{rowNum}"], System.Globalization.CultureInfo.InvariantCulture);
                var cacheVal = double.Parse(numPts[i].Element(cNs + "v")!.Value, System.Globalization.CultureInfo.InvariantCulture);
                Assert.Equal(tableVal, cacheVal, precision: 6);
            }
        }
    }
}
