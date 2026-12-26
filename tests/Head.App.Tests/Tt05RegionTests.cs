using System.Text;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Tiers;
using Head.Engine.Tt05;

namespace Head.App.Tests;

/// <summary>Đợt 4a: Word Viện và Trung ương, số người nhiễm ước tính theo tỉnh, qua cầu nối.</summary>
public sealed partial class Tt05BridgeTests
{
    private const string Nationwide = "region/ca-nuoc.xlsx";
    private static readonly JsonObject NineMonths = new() { ["year"] = 2026, ["months"] = 9 };

    private static List<string> ProvincesOf(string institute) => [.. TierRegistry.Institutes.Single(i => i.Id == institute).Provinces.Select(p => TierScope.ProvinceShortName(p.Name))];
    private static IEnumerable<string> Everywhere => TierRegistry.Institutes.SelectMany(i => ProvincesOf(i.Id));

    private JsonNode Ask(string method, JsonObject? p = null) => Run(method, p ?? NineMonths.DeepClone());
    private string RegionWord(JsonObject? p = null) => Word(p ?? NineMonths.DeepClone().AsObject());
    private string DeniedExport(JsonObject p) => Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportProvince", p, work.CurrentTier())).Code;

    [Fact]
    public void AnInstituteReportsOnlyItsOwnProvinces()
    {
        UseTier("TW");
        Import(true, Copy(Nationwide));
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60), ("Đà Nẵng", 40), ("Cần Thơ", 35));
        foreach (var institute in TierRegistry.Institutes)
        {
            UseTier("VIEN", institute.Id);
            var own = ProvincesOf(institute.Id);
            var check = Ask("tt05.provinceCheck");
            Assert.True((bool)check["ready"]!);
            Assert.Contains($"{own.Count}/{own.Count} tỉnh", (string?)SourceRow(check, "quarterly")["state"], StringComparison.Ordinal);
            // Bảng III có đủ tỉnh của Viện. Tên tỉnh khác không được xuất hiện ở bất kỳ dòng nào của tệp.
            var lines = RegionWord().Split('\n');
            foreach (var name in own) Assert.Contains(name, lines);
            foreach (var name in Everywhere.Except(own)) Assert.DoesNotContain(name, lines);

            var outside = Everywhere.First(p => !own.Contains(p));
            var other = TierRegistry.Institutes.First(i => i.Id != institute.Id).Id;
            foreach (var ask in new[] { new JsonObject { ["province"] = outside }, new JsonObject { ["institute"] = other }, new JsonObject { ["provinces"] = new JsonArray(own[0], outside) }, new JsonObject { ["province"] = "Tỉnh không có" } })
            {
                Assert.Equal("data.forbidden", DeniedExport(ask));
                Assert.Equal("data.forbidden", Refused("tt05.provinceCheck", ask));
            }

            Assert.Equal("data.forbidden", Refused("tt05.saveGoals", Items(Item("plhiv", 2026, own[0], "100"), Item("plhiv", 2026, outside, "100"))));
        }

        Assert.Null(session.Database.Settings.Get(AnalysisBridge.EstimateByYearSetting));
        UseTier("TW");
        Assert.Equal(34, Ask("tt05.goals")["provinces"]!.AsArray().Count);
        Assert.Equal("data.forbidden", DeniedExport(new JsonObject { ["province"] = "Tỉnh không có" }));
    }

    [Fact]
    public void AProvinceShowsTheSameNumbersInAllThreeReports()
    {
        UseTier("TW");
        Import(true, Copy(Nationwide));
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60), ("Đà Nẵng", 40), ("Cần Thơ", 35));
        // Ghi lặp hai ca phát hiện năm 2026 của Hà Tĩnh: báo cáo chỉ được đếm một lần.
        var csv = Path.Combine(dir.FullName, "hiv-gia.csv");
        var rows = File.ReadAllLines(csv);
        File.WriteAllLines(csv, [.. rows, rows[5], rows[10]], new UTF8Encoding(true));
        File.SetLastWriteTimeUtc(csv, new DateTime(2026, 9, 30, 3, 0, 0, DateTimeKind.Utc));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, csv));
        string[] Row(string text, string first, int cells)
        {
            var lines = text.Split('\n');
            return lines[Array.IndexOf(lines, first)..][..cells];
        }

        var national = Row(RegionWord(), "Hà Tĩnh", 7);
        UseTier("VIEN", "NIHE");
        Assert.Equal(national, Row(RegionWord(), "Hà Tĩnh", 7));
        UseTier("TINH", "Hà Tĩnh");
        var own = RegionWord();
        // Bảng chỉ tiêu tuyến Tỉnh: cột chỉ tiêu đang trống nên số thực hiện nằm ngay sau tên.
        foreach (var (name, col) in new[] { ("Lượt xét nghiệm HIV", 2), ("Đang điều trị Methadone", 3), ("Dùng PrEP ít nhất một lần", 4), ("Đang điều trị ARV", 6) })
            Assert.Contains($"{name}\n{national[col]}\n", own, StringComparison.Ordinal);
        Assert.Contains("ghi nhận 12 trường hợp phát hiện mới", own, StringComparison.Ordinal);
        Assert.Equal("12", national[1]);

        // Trung ương đang xem dòng gốc ở màn Tình hình dịch thì báo cáo vẫn dùng tập đã gộp trùng.
        UseTier("TW");
        var before = RegionWord();
        session.Database.Settings.Set("analysis.dedup.tw", "false", Now);
        Assert.Equal(before, RegionWord());
    }

    [Fact]
    public void RegionReportNeedsOneSourceAndSaysWhatIsMissing()
    {
        UseTier("VIEN", "IPNT");
        var none = Run("tt05.provinceCheck");
        Assert.False((bool)none["ready"]!);
        Assert.Equal(["none", "none", "none"], none["sources"]!.AsArray().Select(s => (string)s!["level"]!));
        Assert.Equal("data.missing", Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportProvince", null, work.CurrentTier()).Build()).Code);

        // Tệp HIV INFO không có ca của Viện này thì không được coi là đã có số.
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60));
        Assert.Contains("không có ca của khu vực Nam Trung Bộ", (string?)SourceRow(Run("tt05.provinceCheck"), "hiv")["state"], StringComparison.Ordinal);
        ImportHiv("2026-09-30", ("Đà Nẵng", 40));
        var hiv = Ask("tt05.provinceCheck");
        Assert.True((bool)hiv["ready"]!);
        Assert.Equal("part", (string?)SourceRow(hiv, "hiv")["level"]);
        Assert.Contains("Quảng Trị", (string?)SourceRow(hiv, "hiv")["note"], StringComparison.Ordinal);
        var file = tt05.BeginExportScoped("tt05.exportProvince", NineMonths.DeepClone(), work.CurrentTier()).Build();
        Assert.Equal("Khu_vuc_Nam_Trung_Bo_9_thang_2026.docx", file.FileName);
    }

    [Fact]
    public void RegionEstimatesGoOnlyIntoTheDatedStore()
    {
        // Số chưa ghi năm của HEAD 2.0.3 phải còn nguyên từng ký tự.
        const string old = """{"Đà Nẵng":4100,"Hà Tĩnh":2100}""";
        session.Database.Settings.Set(AnalysisBridge.EstimateSetting, old, Now);
        UseTier("VIEN", "IPNT");
        var own = ProvincesOf("IPNT");
        var goals = Ask("tt05.goals");
        Assert.Contains("4.100 (chưa ghi năm)", goals["used"]!.AsArray().Select(u => (string)u!["text"]!).First(t => t.Contains("4.100", StringComparison.Ordinal)), StringComparison.Ordinal);

        var saved = Run("tt05.saveGoals", Items([.. own.Select((p, i) => Item("plhiv", 2026, p, $"{5000 + i}", "Khảo sát giả"))]));
        Assert.Equal(own.Count, saved["plhiv"]!.AsArray().Count(x => x!["year"]?.GetValue<int>() == 2026));
        Assert.Equal(old, session.Database.Settings.Get(AnalysisBridge.EstimateSetting));
        var store = JsonNode.Parse(session.Database.Settings.Get(AnalysisBridge.EstimateByYearSetting)!)!.AsObject();
        Assert.Equal(own.Select(p => p + "|2026").Order(StringComparer.Ordinal), store.Select(e => e.Key));

        // Cùng một kho với tuyến Tỉnh.
        UseTier("TINH", "Đà Nẵng");
        Assert.Contains(Run("tt05.goals")["plhiv"]!.AsArray(), x => x!["year"]?.GetValue<int>() == 2026 && (string?)x["value"] == Tt05Text.Number(5000 + own.IndexOf("Đà Nẵng")));

        UseTier("VIEN", "IPNT");
        foreach (var bad in new[] { Item("target", 2026, "1", "5"), Item("group", 2026, "MSM", "5"), Item("plhiv", null, "Đà Nẵng", "5"), Item("plhiv", 2026, "Đà Nẵng", "0"), Item("plhiv", 2026, "Đà Nẵng", "", "Chỉ có nguồn") })
            Assert.Equal("invalid_params", Refused("tt05.saveGoals", Items(Item("plhiv", 2026, own[0], "9999"), bad)));
        Assert.DoesNotContain("9999", session.Database.Settings.Get(AnalysisBridge.EstimateByYearSetting), StringComparison.Ordinal);

        Run("tt05.saveGoals", Items(Item("plhiv", 2026, "Đà Nẵng", "")));
        Assert.DoesNotContain("Đà Nẵng", session.Database.Settings.Get(AnalysisBridge.EstimateByYearSetting), StringComparison.Ordinal);
        Assert.Equal(old, session.Database.Settings.Get(AnalysisBridge.EstimateSetting));
    }

    [Fact]
    public void RegionWorkbookNamesEachWrongCellAndAsksBeforeReplacing()
    {
        const string sheet = Tt05GoalFile.RegionSheet;
        UseTier("VIEN", "IPNT");
        var own = ProvincesOf("IPNT");
        Run("tt05.saveGoals", Items(Item("plhiv", 2026, own[0], "1000", "Nguồn cũ"), Item("plhiv", 2026, own[1], "2000", "Nguồn cũ")));
        var path = Template();
        Assert.StartsWith("So_uoc_tinh_Khu_vuc_Nam_Trung_Bo_2026", Path.GetFileName(path), StringComparison.Ordinal);

        // Nạp lại tệp mẫu vừa tải: mọi số giống số đã lưu, dòng chưa điền thì bỏ qua.
        var same = ImportGoals(path);
        Assert.Equal((2, 0, 0), ((int)same["same"]!, same["items"]!.AsArray().Count, same["errors"]!.AsArray().Count));

        // A5 là dòng tỉnh đầu tiên.
        var bad = ImportGoals(Edit(path, (sheet, "A5", "Hà Tĩnh"), (sheet, "B6", "20x6"), (sheet, "A7", "Quảng Nam"), (sheet, "C7", 10d), (sheet, "C8", 12.5d), (sheet, "D9", "Có nguồn, thiếu số")));
        Assert.Empty(bad["items"]!.AsArray());
        Assert.Equal(["A5", "B6", "A7", "C8", "C9"], bad["errors"]!.AsArray().Select(e => (string)e!["cell"]!));
        var messages = bad["errors"]!.AsArray().Select(e => (string)e!["message"]!).ToList();
        Assert.Contains("không thuộc khu vực Nam Trung Bộ", messages[0], StringComparison.Ordinal);
        Assert.Contains("một phần của Đà Nẵng", messages[2], StringComparison.Ordinal);
        Assert.Contains("bị lặp", (string)ImportGoals(Edit(path, (sheet, "A6", own[0])))["errors"]![0]!["message"]!, StringComparison.Ordinal);

        var review = ImportGoals(Edit(path, (sheet, "C5", 1500d), (sheet, "D6", "Nguồn mới"), (sheet, "C7", 3000d)));
        var rows = review["items"]!.AsArray().ToDictionary(i => (string)i!["name"]!, i => i!);
        Assert.Equal((true, "1.000", "1.500", "C5"), ((bool)rows[own[0]]["conflict"]!, (string)rows[own[0]]["old"]!, (string)rows[own[0]]["value"]!, (string)rows[own[0]]["cell"]!));
        Assert.False((bool)rows[own[1]]["conflict"]!);
        Assert.False((bool)rows[own[2]]["conflict"]!);
        // Xem lại chưa ghi gì.
        Assert.DoesNotContain("1500", session.Database.Settings.Get(AnalysisBridge.EstimateByYearSetting), StringComparison.Ordinal);

        // Tệp ba trang của tuyến Tỉnh không dùng được ở đây.
        UseTier("TINH", "Hà Tĩnh");
        var province = Template();
        UseTier("VIEN", "IPNT");
        Assert.NotEmpty(ImportGoals(province)["errors"]!.AsArray());
    }

    [Fact]
    public void TwoEstimatesForAYearLeaveTheRegionBlankUntilOneIsKept()
    {
        UseTier("TW");
        Import(true, Copy(Nationwide));
        ImportHiv("2026-09-30", [.. ProvincesOf("IPNT").Select(p => (p, 20))]);
        UseTier("VIEN", "IPNT");
        Run("tt05.saveGoals", Items([.. ProvincesOf("IPNT").Select(p => Item("plhiv", 2026, p, "50"))]));
        Assert.Equal("ok", (string?)SourceRow(Ask("tt05.provinceCheck"), "goals")["level"]);

        // Hai tên cùng chỉ Đà Nẵng, cùng năm, khác số.
        var store = JsonNode.Parse(session.Database.Settings.Get(AnalysisBridge.EstimateByYearSetting)!)!.AsObject();
        store["Đà Nẵng|Quảng Nam|2026"] = new JsonObject { ["value"] = 77, ["source"] = "", ["date"] = "2026-01-01" };
        session.Database.Settings.Set(AnalysisBridge.EstimateByYearSetting, store.ToJsonString(), Now);
        var note = (string)SourceRow(Ask("tt05.provinceCheck"), "goals")["note"]!;
        Assert.Contains("chưa chọn: Đà Nẵng", note, StringComparison.Ordinal);
        Assert.Contains("để trống", note, StringComparison.Ordinal);
        var row = Run("tt05.goals")["plhiv"]!.AsArray().Single(x => (string?)x!["key"] == "Đà Nẵng")!;
        Assert.Equal(2, row["conflict"]!["numbers"]!.AsArray().Count);

        Run("tt05.saveGoals", Items(Item("plhiv", 2026, "Đà Nẵng", "77")));
        Assert.Equal("ok", (string?)SourceRow(Ask("tt05.provinceCheck"), "goals")["level"]);
    }
}
