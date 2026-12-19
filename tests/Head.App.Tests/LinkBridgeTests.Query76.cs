using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Domain.Tables;
using Head.Engine.Hmed;
using Head.Engine.Linkage;
using Head.Export.Linkage;
using Head.Export.Xlsx;
using static Head.TestData.Query76Fixture;

namespace Head.App.Tests;

public sealed partial class LinkBridgeTests
{
    [Theory]
    [InlineData("Số CCCD")]
    [InlineData("CMND")]
    public void E06_DedicatedHeaderBlocksMixedDocumentEvenWhenMissing(string header)
    {
        foreach (var mixed in new[] { "123456789", "079090123456" })
        {
            var r = HivLinkRecord.Map(["Số giấy tờ", header], new([mixed, null], [false, true]), 2026);
            Assert.True(r.Cccd == "" && r.Cmnd == "");
        }
    }

    [Fact]
    public void E06_StandardColumnsTakePriority()
    {
        var r = HivLinkRecord.Map(["IDQL", "Ngày ARV đầu tiên", "Số giấy tờ", "Mã BN", "Ngày ARV", "CMND"],
            new ImportedRow(["query", "10/03/2021", "079090123456", "standard", "11/03/2021", "123456789"], null), 2026);
        Assert.True(r.PatientCode == "standard" && r.Cccd == "" && r.Cmnd == "123456789");
        Assert.Equal("2021-03-11", r.ArvDate);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void E06_LinkTiersCascadeAndWorkbook(bool query76)
    {
        SetTier("TW");
        const string cutoff = "2026-11-30";
        var random = new Random(20306);
        int[] tiers = [1, 1, 2, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 5];
        string[] standard = ["Mã bệnh nhân", "Họ và tên", "Giới", "Năm sinh", "Số CCCD", "Số CMND",
            "Số thẻ BHYT", "Ngày XNKĐ", "Tỉnh thường trú", "Xã thường trú", "Tỉnh HT", "Xã HT",
            "Ngày ARV", "Trạng thái điều trị hiện tại", "Trạng thái người nhiễm", "Cơ sở điều trị hiện tại",
            "TLVR gần nhất", "Ngày XN TLVR"];
        var headers = query76 ? Query76Headers : standard;
        static IReadOnlyList<XlsxCell?> Row(IEnumerable<string> values) =>
            [.. values.Select(v => (XlsxCell?)XlsxCell.Str(v))];
        var rows = new List<IReadOnlyList<XlsxCell?>> { Row(headers) };
        var patients = new List<HmedPatient>();
        var codes = new HashSet<string>();
        for (int i = 0; i < tiers.Length; i++)
        {
            var tier = tiers[i];
            var name = $"Hồ sơ thử {(char)('A' + i)}";
            var code = $"TEST-{random.Next()}";
            codes.Add(code);
            var cccd = i % 2 == 0 ? $"079090{random.Next(100000, 999999)}" : "";
            var cmnd = i % 2 == 1 ? random.Next(100000000, 999999999).ToString() : "";
            var bhyt = $"DN479{random.Next(100000000, 999999999)}0";
            var permanent = province.Communes[1].Name;
            var current = province.Communes[0].Name;
            var vl = i % 2 == 0 ? "50" : "1200";
            var date = i == 0 ? "16/07/2023" : "16/07/2026";
            var values = new Dictionary<string, string>
            {
                ["IDQL"] = code, ["Họ tên"] = name, ["Gioi tinh"] = "Nam", ["Nam sinh"] = "1990",
                ["Số giấy tờ"] = cccd + cmnd, ["Số thẻ BHYT"] = bhyt, ["Ngay XNKD"] = "10/03/2021",
                ["Tinh TT"] = province.Name, ["Xa TT"] = permanent, ["Tinh HT"] = province.Name, ["Xa HT"] = current,
                ["Ngày ARV đầu tiên"] = "15/03/2021", ["Trạng thái điều trị"] = "Đang điều trị",
                ["Trang Thai NN"] = "Còn sống", ["Cơ sở điều trị"] = "Cơ sở giả",
                ["KQXN TLVR"] = vl, ["Ngay lam XN TLVR"] = date,
            };
            rows.Add(query76 ? Row(headers.Select(h => values.GetValueOrDefault(h, ""))) :
                Row([code, name, "Nam", "1990", cccd, cmnd, bhyt, "10/03/2021", province.Name, permanent,
                    province.Name, current, "15/03/2021", "Đang điều trị", "Còn sống", "Cơ sở giả", vl, date]));
            // Chỉ đưa vào HMED các khóa từ tầng cần thử trở đi.
            patients.Add(new HmedPatient
            {
                Idx = i, CaseCode = $"OPC-{i}", Name = name, BirthYear = 1990, Sex = "Nam",
                Cccd = tier == 1 ? cccd : "", Cmnd = tier == 1 ? cmnd : "",
                DxDate = tier <= 2 ? "2021-03-10" : "", Bhyt = tier <= 3 ? bhyt : "",
                PermProvince = tier <= 4 ? province.Name : "", PermCommune = tier <= 4 ? permanent : "",
                CurProvince = province.Name, CurCommune = current, HasEpisode = true, LastVisitDate = cutoff,
                FirstArvDate = "2021-03-15", ArvDate = "2021-03-15",
            });
        }

        var path = Path.Combine(dir.FullName, "synthetic.xlsx");
        File.WriteAllBytes(path, XlsxWriter.Write([new XlsxSheet("DATA", rows)]));
        var plan = work.PrepareImport(DatasetKinds.HivInfo, path);
        work.CommitImport(plan);
        var intake = plan.Intake;
        Assert.Equal(headers.Length, intake.Columns.Count);
        Assert.Equal(!query76, intake.Map.HasDedicatedCccd);
        var hiv = intake.DedupedRecords.Select(r => HivLinkRecord.Map(intake.Columns, r.Raw, 2026)).ToList();
        Assert.Equal(tiers.Length, hiv.Count);
        Assert.All(hiv, r => Assert.True(r.Status == "Còn sống" && r.Facility == "Cơ sở giả" && r.ArvDate == "2021-03-15"));
        Assert.Equal(8, hiv.Count(r => r.Cccd.Length == 12 && r.Cmnd.Length == 0));
        Assert.Equal(7, hiv.Count(r => r.Cmnd.Length == 9 && r.Cccd.Length == 0));

        var result = LinkBridge.Compute(hiv, patients, [], cutoff, "", cutoff, cutoff, 2026, true, false, true);
        Assert.Equal(new[] { 2, 1, 3, 4, 5 }, Enumerable.Range(1, 5).Select(t => result.Link.Pairs.Count(p => p.Tier == t)));
        var sheets = LinkWorkbooks.Sheets(LinkExportKinds.Reconciliation, new LinkExportData(hiv, patients, [],
            result.Link, result.Comparisons, result.Combined, result.Deaths, cutoff, "synthetic", ["synthetic"], [], false));
        var sheet = sheets.Single(s => s.Name == "Danh_sach_quan_ly_hien_tai");
        Assert.Equal("Mã BN HIV INFO", sheet.Rows[0][0]?.Text);
        Assert.True(codes.SetEquals(sheet.Rows.Skip(1).Select(r => r[0]?.Text ?? "")));

        var alone = LinkBridge.Compute(hiv, [], [], cutoff, "", "", cutoff, 2026, true, false, true);
        var c = Cascade.Compute(alone.Population!, cutoff, new CascadeFilters(), null);
        var screen = analysis.Begin("analysis.run", new JsonObject { ["cutoff"] = cutoff }, work.CurrentTier())()!;
        Assert.Equal(!query76, screen["quality"]!["cccdChecked"]!.GetValue<bool>());
        var epi = screen["epi"]!["cascade"]!;
        Assert.Equal(15, c.Treated);
        Assert.Equal(14, c.ViralTested);
        Assert.Equal(7, c.Suppressed);
        Assert.Equal(c.Treated, epi["treated"]!.GetValue<double>());
        Assert.Equal(c.Suppressed, epi["suppressed"]!.GetValue<double>());
        Assert.Equal(c.Second95, epi["rates"]![1]!.GetValue<double>());
        Assert.Equal(c.Third95, epi["rates"]![2]!.GetValue<double>());
    }
}
