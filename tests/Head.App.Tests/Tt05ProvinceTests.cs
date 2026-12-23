using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Tt05;
using Head.Export.Xlsx;
using Head.Import;

namespace Head.App.Tests;

/// <summary>Bước 3B: xuất Word tuyến Tỉnh, chỉ tiêu năm và số ước tính qua cầu nối.</summary>
public sealed partial class Tt05BridgeTests
{
    private static readonly string[] ProvinceMethods = ["tt05.provinceCheck", "tt05.goals", "tt05.saveGoals", "tt05.goalsImport"];

    private string Word(JsonObject? p = null) => WordText(tt05.BeginExportScoped("tt05.exportProvince", p, work.CurrentTier()).Build().Bytes);

    private static string WordText(byte[] docx)
    {
        using var zip = new ZipArchive(new MemoryStream(docx));
        using var reader = new StreamReader(zip.GetEntry("word/document.xml")!.Open());
        return string.Join("\n", Regex.Matches(reader.ReadToEnd(), "<w:p[ >].*?</w:p>", RegexOptions.Singleline)
            .Select(m => string.Concat(Regex.Matches(m.Value, "<w:t[^>]*>([^<]*)</w:t>").Select(t => t.Groups[1].Value))).Where(t => t.Length > 0));
    }

    /// <summary>Danh sách ca bịa: mỗi tỉnh n ca, chẩn đoán rải từ 2022 đến ngày cho trước, cứ 5 ca có 1 ca tử vong năm 2026.</summary>
    private void ImportHiv(string exportDate, params (string Province, int Count)[] sets) => ImportHiv(false, exportDate, sets);

    /// <param name="asWritten">Ghi đúng tên tỉnh đưa vào, kể cả tên cũ; không thì ghi tên tỉnh hiện nay.</param>
    private void ImportHiv(bool asWritten, string exportDate, params (string Province, int Count)[] sets)
    {
        var lines = new List<string> { "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Ngày tử vong,Đối tượng,Đường lây,Dân tộc,Số CCCD" };
        var id = 0;
        foreach (var (name, count) in sets)
        {
            var p = Tt05Units.CurrentProvince(name)!;
            for (var i = 0; i < count; i++, id++)
            {
                var found = new DateOnly(2022 + i % 5, 1 + i % 9, 1 + i % 27);
                var dead = i % 5 == 4 ? "29/09/2026" : ""; // ca phát hiện năm 2026
                lines.Add($"T{id:0000},Người Thử {name} {id},{1950 + i % 50},{(i % 4 == 0 ? "Nữ" : "Nam")},{(asWritten ? name : p.Name)},{p.Communes[i % p.Communes.Count].Name},{found:dd/MM/yyyy},{dead},MSM,Tình dục đồng giới nam,Kinh,");
            }
        }

        var path = Path.Combine(dir.FullName, "hiv-gia.csv");
        File.WriteAllLines(path, lines, new UTF8Encoding(true));
        File.SetLastWriteTimeUtc(path, DateTime.ParseExact(exportDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal).AddHours(3));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
    }

    private static JsonObject Item(string kind, int? year, string key, string value, string source = "") =>
        new() { ["kind"] = kind, ["year"] = year, ["key"] = key, ["value"] = value, ["source"] = source };

    private static JsonObject Items(params JsonObject[] items) => new() { ["items"] = new JsonArray(items) };

    private static JsonNode SourceRow(JsonNode check, string id) => check["sources"]!.AsArray().Single(s => (string?)s!["id"] == id)!;

    [Fact]
    public void OnlyTheProvinceTierMayReportAndSetTargets()
    {
        Import(true, Copy("indicators/toan-quoc-1.xlsx"));
        tt05.PickGoalsFile = () => throw new InvalidOperationException("Không được mở hộp thoại khi tuyến không có quyền.");
        var own = AreaCatalog.Default.Provinces[0];
        void Denied()
        {
            foreach (var method in ProvinceMethods)
                Assert.Equal("data.forbidden", Refused(method, new JsonObject { ["province"] = "Hà Tĩnh", ["items"] = new JsonArray(Item("target", 2026, "1", "5")) }));
            foreach (var method in new[] { "tt05.exportProvince", "tt05.goalsTemplate" })
                Assert.Equal("data.forbidden", Assert.Throws<BridgeException>(() => tt05.BeginExportScoped(method, new JsonObject { ["province"] = "Hà Tĩnh" }, work.CurrentTier())).Code);
        }

        Denied();
        UseTier("VIEN", "NIHE");
        Denied();
        work.Invoke("tier.set", new JsonObject { ["id"] = "XA", ["area"] = new JsonObject { ["provinceCode"] = own.Code, ["communeCode"] = own.Communes[0].Code } });
        Denied();
        Assert.Null(session.Database.Settings.Get(Tt05Bridge.TargetsKey));
    }

    [Fact]
    public void ScreenFiltersNeverChangeTheReport()
    {
        UseTier("TINH", "Hà Tĩnh");
        Import(true, Copy("indicators/tinh-1.xlsx"), Copy("indicators/tinh-2.xlsx"));
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60));
        var ask = new JsonObject { ["year"] = 2026, ["months"] = 9 };
        var plain = tt05.BeginExportScoped("tt05.exportProvince", ask, work.CurrentTier()).Build().Bytes;
        var facility = Run("tt05.view")["options"]!["facilities"]![0]!.GetValue<string>();
        var commune = Tt05Units.CurrentProvince("Hà Tĩnh")!.Communes[0].Name;
        var filtered = new JsonObject
        {
            ["year"] = 2026, ["months"] = 9, ["facility"] = facility, ["province"] = "Cần Thơ", ["period"] = "2",
            ["filter"] = new JsonObject { ["sex"] = new JsonArray("Nam"), ["communeKey"] = new JsonArray("Hà Tĩnh|" + commune) }, ["period1"] = 3,
        };
        Run("tt05.view", new JsonObject { ["year"] = 2026, ["period"] = "2", ["facility"] = facility });
        Assert.Equal(plain, tt05.BeginExportScoped("tt05.exportProvince", filtered, work.CurrentTier()).Build().Bytes);
        var text = WordText(plain);
        Assert.Contains("tỉnh Hà Tĩnh có 48 người nhiễm HIV còn sống trong 60 trường hợp đã ghi nhận", text, StringComparison.Ordinal);
        Assert.Contains("ghi nhận 12 trường hợp phát hiện mới và 12 trường hợp tử vong", text, StringComparison.Ordinal);
    }

    [Fact]
    public void TwoProvincesInARowShareNothing()
    {
        Import(true, Copy("indicators/toan-quoc-1.xlsx"));
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60), ("Cần Thơ", 35));
        UseTier("TINH", "Hà Tĩnh");
        Run("tt05.saveGoals", Items(Item("target", 2026, "1", "4321"), Item("plhiv", 2026, "", "98765", "Khảo sát giả Hà Tĩnh")));
        Assert.Contains("98.765", Word(), StringComparison.Ordinal);

        UseTier("TINH", "Cần Thơ");
        var after = tt05.BeginExportScoped("tt05.exportProvince", null, work.CurrentTier()).Build();
        var text = WordText(after.Bytes);
        Assert.StartsWith("Can_Tho_", after.FileName, StringComparison.Ordinal);
        Assert.Contains("thành phố Cần Thơ", text, StringComparison.Ordinal);
        foreach (var leftover in new[] { "Hà Tĩnh", "4.321", "98.765" }) Assert.DoesNotContain(leftover, text, StringComparison.Ordinal);
        Assert.Empty(Run("tt05.goals")["targets"]!.AsArray());

        // Làm mới từ đầu cho cùng kết quả: bộ nhớ đệm không để lại dấu của tỉnh trước.
        var fresh = new Tt05Bridge(session, new FixedClock(Now));
        Assert.Equal(after.Bytes, fresh.BeginExportScoped("tt05.exportProvince", null, work.CurrentTier()).Build().Bytes);

        // Tỉnh sáp nhập có khu vực theo tỉnh cũ; tỉnh không sáp nhập thì không.
        Assert.Contains("Sóc Trăng", text, StringComparison.Ordinal);
        Assert.Contains("theo khu vực", text, StringComparison.Ordinal);
        UseTier("TINH", "Hà Tĩnh");
        Assert.DoesNotContain("theo khu vực", Word(), StringComparison.Ordinal);
    }

    [Fact]
    public void EachSourceAloneStillMakesAReportAndTheCheckSaysWhatIsMissing()
    {
        UseTier("TINH", "Hà Tĩnh");
        var none = Run("tt05.provinceCheck");
        Assert.False(none["ready"]!.GetValue<bool>());
        Assert.All(none["sources"]!.AsArray(), s => Assert.Equal("none", (string?)s!["level"]));
        Assert.Equal("data.missing", Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportProvince", null, work.CurrentTier()).Build()).Code);

        // Chỉ HIV INFO, dữ liệu đến 20/08/2026: kỳ mặc định là 6 tháng đã trọn.
        ImportHiv("2026-08-20", ("Hà Tĩnh", 60));
        var hiv = Run("tt05.provinceCheck");
        Assert.True(hiv["ready"]!.GetValue<bool>());
        Assert.Equal((2026, 6, "2026-06-30"), ((int)hiv["year"]!, (int)hiv["months"]!, (string?)hiv["cut"]));
        Assert.Equal(("ok", "none"), ((string?)SourceRow(hiv, "hiv")["level"], (string?)SourceRow(hiv, "quarterly")["level"]));
        var nine = Run("tt05.provinceCheck", new JsonObject { ["year"] = 2026, ["months"] = 9 });
        Assert.Equal(("2026-08-20", "2026-08-20"), ((string?)nine["cut"], (string?)nine["cutMax"]));
        Assert.Equal("invalid_params", Refused("tt05.provinceCheck", new JsonObject { ["year"] = 2026, ["months"] = 9, ["cut"] = "2026-09-30" }));
        Assert.Equal("invalid_params", Refused("tt05.provinceCheck", new JsonObject { ["year"] = 2026, ["months"] = 7 }));
        Assert.Contains("Chưa có số liệu: cần tệp TT05 quý", Word(), StringComparison.Ordinal);

        // Năm báo cáo sau ngày dữ liệu: không lấy số năm trước thay vào.
        var later = Run("tt05.provinceCheck", new JsonObject { ["year"] = 2027, ["months"] = 3 });
        Assert.Equal("Tệp chỉ có số đến 20/08/2026", (string?)SourceRow(later, "hiv")["state"]);

        // Chỉ TT05.
        work.Invoke("data.remove", new JsonObject { ["id"] = session.Database.Datasets.Active(DatasetKinds.HivInfo)!.Id });
        Import(true, Copy("indicators/tinh-1.xlsx"));
        var quarterly = Run("tt05.provinceCheck");
        Assert.Equal((2026, 9, "Ha_Tinh_9_thang_2026.docx"), ((int)quarterly["year"]!, (int)quarterly["months"]!, (string?)quarterly["fileName"]));
        Assert.Equal("Quý III của TT05 kết thúc ngày 14/09/2026.", (string?)quarterly["quarterEnd"]);
        Assert.Contains("cần tệp liệt kê cơ sở", (string?)SourceRow(quarterly, "quarterly")["note"], StringComparison.Ordinal);
        Assert.StartsWith("Mục tiêu 95 thứ ba vẫn tính được từ TT05.", (string?)quarterly["manual"], StringComparison.Ordinal);
        Assert.Contains("Chưa có số liệu: cần HIV INFO đến ngày chốt", Word(), StringComparison.Ordinal);
    }

    [Fact]
    public void TemplateRoundTripsAndConflictsWaitForAChoice()
    {
        UseTier("TINH", "Hà Tĩnh");
        // Số cũ chưa ghi năm vẫn còn nguyên và vẫn được dùng khi chưa có số ghi năm.
        session.Database.Settings.Set("plhiv.estimates", """{"Hà Tĩnh":1500,"Nghệ An|Hà Tĩnh":9000}""", Now);
        Run("tt05.saveGoals", Items(Item("target", 2026, "1", "4.000"), Item("target", 2025, "11", "300"), Item("plhiv", 2026, "", "2000", "Quyết định giả"), Item("group", 2026, "TG", "50", "Khảo sát giả")));
        var file = Template();
        var same = ImportGoals(file);
        Assert.Equal((4, 0, 0), ((int)same["same"]!, same["items"]!.AsArray().Count, same["errors"]!.AsArray().Count));

        // Sửa trên tệp: một số khác, một số mới, một số cũ để trống (không bị xóa).
        var changed = ImportGoals(Edit(file, ("Chỉ tiêu năm", "D5", 4100d), ("Chỉ tiêu năm", "D6", 77d), ("Số người nhiễm ước tính", "B6", "2.100"), ("Số ước tính 4 nhóm nguy cơ", "C12", null), ("Số ước tính 4 nhóm nguy cơ", "D12", null)));
        Assert.Empty(changed["errors"]!.AsArray());
        Assert.Equal(["D5|4.000|4.100|True", "D6||77|False", "B6|2.000|2.100|True"],
            changed["items"]!.AsArray().Select(i => $"{i!["cell"]}|{i["old"]}|{i["value"]}|{(bool)i["conflict"]!}"));
        Assert.Equal("4.000", (string?)Run("tt05.goals")["targets"]!.AsArray().Single(t => (int)t!["year"]! == 2026)!["value"]);

        Run("tt05.saveGoals", Items([.. changed["items"]!.AsArray().Where(i => (string?)i!["cell"] != "D5").Select(i => Item((string)i!["kind"]!, (int)i["year"]!, (string)i["key"]!, (string)i["value"]!, (string)i["source"]!))]));
        var now = Run("tt05.goals");
        Assert.Equal(["2025/11=300", "2026/1=4.000", "2026/2=77"], now["targets"]!.AsArray().Select(t => $"{t!["year"]}/{t["key"]}={t["value"]}"));
        Assert.Equal("50", (string?)now["groups"]![0]!["value"]);
        Assert.Equal(["2026=2.100 Quyết định giả", "=1.500 "], now["plhiv"]!.AsArray().Select(t => $"{t!["year"]}={t["value"]} {t["source"]}"));
        Assert.Contains("\"Nghệ An|Hà Tĩnh\":9000", session.Database.Settings.Get("plhiv.estimates")!.Replace("\\u1EC7", "ệ").Replace("\\u00E0", "à").Replace("\\u0129", "ĩ"), StringComparison.Ordinal);
    }

    [Fact]
    public void OneWrongCellStopsTheWholeFileAndNamesTheCell()
    {
        UseTier("TINH", "Hà Tĩnh");
        var file = Template();
        string[] Errors(string path) => [.. ImportGoals(path)["errors"]!.AsArray().Select(e => $"{e!["cell"]}")];
        Assert.Equal(["B7", "C5", "C5", "D7"], Errors(Edit(file, ("Chỉ tiêu năm", "C5", 12.5), ("Chỉ tiêu năm", "D6", 80d), ("Chỉ tiêu năm", "D7", "vài trăm"), ("Chỉ tiêu năm", "B7", "Dòng lạ"),
            ("Số người nhiễm ước tính", "C5", null), ("Số ước tính 4 nhóm nguy cơ", "C5", 0d)))
            .Order());
        Assert.Equal(["B5"], Errors(Edit(file, ("Số người nhiễm ước tính", "C5", "Có nguồn mà thiếu số"))));
        Assert.Equal(["A6"], Errors(Edit(file, ("Số người nhiễm ước tính", "A6", 2025d), ("Số người nhiễm ước tính", "B5", 10d), ("Số người nhiễm ước tính", "B6", 11d))));
        Assert.Equal(["D4"], Errors(Edit(file, ("Chỉ tiêu năm", "D4", 1999d))));
        Assert.Equal(["A2"], Errors(Edit(file, ("Chỉ tiêu năm", "A2", "Tỉnh: Cần Thơ"))));
        Assert.Empty(ImportGoals(Edit(file, ("Chỉ tiêu năm", "C5", 12.5)))["items"]!.AsArray());
        Assert.Equal("", Errors(Copy("indicators/tinh-1.xlsx"))[0]);
        Assert.Null(session.Database.Settings.Get(Tt05Bridge.TargetsKey));

        // Lệnh lưu cũng kiểm lại: một mục sai thì không ghi mục nào ở cả ba kho.
        foreach (var bad in new[] { Item("target", 2026, "12", "5"), Item("target", 1999, "1", "5"), Item("target", 2026, "2", "1,5"), Item("plhiv", null, "", "5"), Item("group", 2026, "KHAC", "5"), Item("la", 2026, "1", "5"), Item("plhiv", 2025, "", "", "Nguồn") })
            Assert.Equal("invalid_params", Refused("tt05.saveGoals", Items(Item("target", 2026, "1", "4000"), Item("plhiv", 2026, "", "2000"), Item("group", 2026, "TG", "50"), bad)));
        foreach (var key in new[] { Tt05Bridge.TargetsKey, Tt05Bridge.EstimatesKey, "plhiv.estimates" }) Assert.Null(session.Database.Settings.Get(key));
    }

    [Fact]
    public void DatedEstimateIsSharedWithTheEpidemicScreen()
    {
        UseTier("TINH", "Hà Tĩnh");
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60));
        var analysis = new AnalysisBridge(session, new FixedClock(Now));
        JsonNode Card(string cut) => analysis.Begin("analysis.run", new JsonObject { ["cutoff"] = cut }, work.CurrentTier())()!["epi"]!["cascade"]!;
        void Set(string key, double? value) => analysis.Begin("analysis.estimateSet", new JsonObject { ["key"] = key, ["value"] = value }, work.CurrentTier())();
        var plain = (string)Card("2026-09-30")["key"]!;
        Set(plain, 90);
        Assert.Contains("Chưa ghi năm", Word(), StringComparison.Ordinal);
        Run("tt05.saveGoals", Items(Item("plhiv", 2025, "", "80", "Quyết định giả")));
        Assert.Equal((80d, 2025, "Quyết định giả"), ((double)Card("2026-09-30")["estimate"]!, (int)Card("2026-09-30")["estimateYear"]!, (string?)Card("2026-09-30")["estimateSource"]));
        Assert.Equal(90d, (double)Card("2024-09-30")["estimate"]!); // số 2025 không dùng cho năm trước đó
        Assert.Contains("Số người nhiễm ước tính năm 2025: Quyết định giả", Word(), StringComparison.Ordinal);

        // Sửa ở màn Tình hình dịch là sửa đúng số đang hiện; nguồn của số cũ không còn đúng nữa.
        Set((string)Card("2026-09-30")["key"]!, 85);
        Assert.Equal(["2025=85/", "=90/"], Run("tt05.goals")["plhiv"]!.AsArray().Select(t => $"{t!["year"]}={t["value"]}/{t["source"]}"));
        Set((string)Card("2026-09-30")["key"]!, null);
        Assert.Equal(90d, (double)Card("2026-09-30")["estimate"]!);
    }

    /// <summary>Hai tỉnh cùng năm, cùng dòng, cùng nhóm. Mỗi kho dùng chung cho mọi tỉnh trên máy.</summary>
    [Theory]
    [InlineData("targets", "2026/1=111,2026/2=222", "2026/1=333,2026/2=444", "2026/1=555")]
    [InlineData("groups", "2026/MSM=222,2026/TG=111", "2026/MSM=444,2026/TG=333", "2026/TG=555")]
    [InlineData("plhiv", "2026/=111", "2026/=333", "")]
    public void SavingOneProvinceKeepsTheNumbersOfOtherProvinces(string store, string mine, string theirs, string edited)
    {
        JsonObject All(string a, string b) => Items(Item("target", 2026, "1", a), Item("target", 2026, "2", b), Item("group", 2026, "TG", a, "Khảo sát giả"), Item("group", 2026, "MSM", b, "Khảo sát giả"), Item("plhiv", 2026, "", a, "Khảo sát giả"));
        string Goals() => string.Join(",", Run("tt05.goals")[store]!.AsArray().Select(t => $"{t!["year"]}/{t["key"]}={t["value"]}").Order(StringComparer.Ordinal));
        UseTier("TINH", "Hà Tĩnh");
        Run("tt05.saveGoals", All("111", "222"));
        Assert.Equal(mine, Goals());

        UseTier("TINH", "Cần Thơ");
        Run("tt05.saveGoals", All("333", "444"));
        Assert.Equal(theirs, Goals());
        UseTier("TINH", "Hà Tĩnh");
        Assert.Equal(mine, Goals());

        // Sửa và xóa số của tỉnh này cũng không động đến tỉnh kia.
        Run("tt05.saveGoals", Items(Item("target", 2026, "1", "555"), Item("target", 2026, "2", ""), Item("group", 2026, "TG", "555", "Khảo sát giả"), Item("group", 2026, "MSM", ""), Item("plhiv", 2026, "", "")));
        Assert.Equal(edited, Goals());
        UseTier("TINH", "Cần Thơ");
        Assert.Equal(theirs, Goals());

        // Bảng nhập ở màn Thông tư 05 ghi vào cùng kho bốn nhóm.
        Run("tt05.setEstimates", new JsonObject { ["province"] = "Cần Thơ", ["year"] = 2026, ["rows"] = new JsonArray(new JsonObject { ["group"] = "TG", ["value"] = "666", ["source"] = "" }) });
        UseTier("TINH", "Hà Tĩnh");
        Assert.Equal(edited, Goals());
    }

    [Fact]
    public void EstimateTableNeverUsesAYearAfterTheReport()
    {
        UseTier("TINH", "Hà Tĩnh");
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60));
        Run("tt05.saveGoals", Items(Item("group", 2024, "TG", "4024", "Nguồn 2024"), Item("group", 2025, "TG", "4025", "Nguồn 2025"), Item("group", 2027, "TG", "4027", "Nguồn 2027"),
            Item("group", 2027, "MSM", "5027", "Nguồn 2027"), Item("plhiv", 2025, "", "6025", "Nguồn 2025"), Item("plhiv", 2027, "", "6027", "Nguồn 2027")));
        string Text(int year) => Word(new JsonObject { ["year"] = year, ["months"] = 9 });
        var text = Text(2026);
        // Năm báo cáo chưa có số: lấy năm gần nhất trước đó. Nhóm chỉ có số của năm sau thì để trống.
        Assert.Contains("Người chuyển đổi giới tính\n4.025\nNguồn 2025\n2025\n", text, StringComparison.Ordinal);
        Assert.Contains("6.025", text, StringComparison.Ordinal);
        foreach (var later in new[] { "4.027", "5.027", "6.027", "Nguồn 2027" }) Assert.DoesNotContain(later, text, StringComparison.Ordinal);
        Assert.Contains("Người chuyển đổi giới tính\n4.024\nNguồn 2024\n2024\n", Text(2024), StringComparison.Ordinal);
    }

    private string Template()
    {
        var file = tt05.BeginExportScoped("tt05.goalsTemplate", null, work.CurrentTier()).Build();
        var path = Path.Combine(dir.FullName, file.FileName);
        File.WriteAllBytes(path, file.Bytes);
        return path;
    }

    private JsonNode ImportGoals(string path)
    {
        tt05.PickGoalsFile = () => [path];
        return Run("tt05.goalsImport");
    }

    /// <summary>Đổi vài ô rồi ghi thành tệp mới, như người dùng sửa trong Excel.</summary>
    private string Edit(string path, params (string Sheet, string Cell, object? Value)[] changes)
    {
        var book = SpreadsheetImport.ReadWorkbook(File.ReadAllBytes(path));
        var sheets = book.SheetNames.Select(name =>
        {
            var range = book.Sheets[name].Range!.Value;
            return new XlsxSheet(name, [.. Enumerable.Range(0, range.EndRow + 1).Select(r => (IReadOnlyList<XlsxCell?>)[.. Enumerable.Range(0, range.EndCol + 1).Select(c =>
            {
                var change = changes.Where(x => x.Sheet == name && x.Cell == $"{(char)('A' + c)}{r + 1}").ToList();
                return (change.Count > 0 ? change[0].Value : book.Sheets[name].Cell(r, c)) switch { string s => XlsxCell.Str(s), double d => XlsxCell.Num(d), _ => (XlsxCell?)null };
            })])]);
        }).ToList();
        var made = Path.Combine(dir.FullName, "sua.xlsx");
        File.WriteAllBytes(made, XlsxWriter.Write(sheets));
        return made;
    }
}
