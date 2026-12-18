using System.IO.Compression;
using System.Text;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Issues;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>
/// Kiểm tra biên làm tròn chú giải và ngưỡng PHCR (D09 / A7): hiển thị chính xác giá trị <c>k</c> đã lưu với dấu phẩy
/// thập phân tiếng Việt (không làm tròn 2,99 thành 3 hay lệch định dạng vùng).
/// </summary>
public sealed class PhcrLegendRoundingTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private const string TinyPng = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-phcr-rounding-");
    private readonly SessionManager session;
    private readonly WorkBridge work;
    private readonly AnalysisBridge analysis;
    private readonly CatalogProvince province = AreaCatalog.Default.FindProvince("79")!;

    public PhcrLegendRoundingTests()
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

    [Fact]
    public void FormatExcess_PreservesFullPrecision_WithVietnameseDecimalComma()
    {
        Assert.Equal("2,99", Phcr.FormatExcess(2.99));
        Assert.Equal("3", Phcr.FormatExcess(3));
        Assert.Equal("3,01", Phcr.FormatExcess(3.01));
        Assert.Equal("2,125", Phcr.FormatExcess(2.125));
        Assert.Equal("–", Phcr.FormatExcess(double.NaN));
        Assert.Equal("–", Phcr.FormatExcess(double.PositiveInfinity));
    }

    [Fact]
    public void EvaluateCounts_ExactBoundary_WithBaselineOneAndFourCases()
    {
        var w = PhcrWindows.For(new YearMonth(2026, 11));

        var hit = Phcr.EvaluateCounts(1, 1, 1, 4, 0, hasSufficientBaseline: true, "12/2022", 2.99, populationSd: false, minMonthly: null);
        Assert.True(hit.PrimaryMet);
        Assert.Equal("red", hit.Level);
        Assert.Equal(3.99, hit.MeanPlusK, precision: 6);
        Assert.Contains("X > TB + 2,99", Phcr.Message("An Lạc", province.Name, hit, w, multiProvince: false), StringComparison.Ordinal);

        var exactEqual = Phcr.EvaluateCounts(1, 1, 1, 4, 0, hasSufficientBaseline: true, "12/2022", 3.0, populationSd: false, minMonthly: null);
        Assert.False(exactEqual.PrimaryMet);
        Assert.Null(exactEqual.Level);

        var above = Phcr.EvaluateCounts(1, 1, 1, 4, 0, hasSufficientBaseline: true, "12/2022", 3.01, populationSd: false, minMonthly: null);
        Assert.False(above.PrimaryMet);
        Assert.Null(above.Level);

        var threeDecimals = Phcr.EvaluateCounts(1, 1, 1, 4, 0, hasSufficientBaseline: true, "12/2022", 2.125, populationSd: false, minMonthly: null);
        Assert.True(threeDecimals.PrimaryMet);
        Assert.Contains("X > TB + 2,125", Phcr.Message("An Lạc", province.Name, threeDecimals, w, multiProvince: false), StringComparison.Ordinal);
    }

    [Fact]
    public void Bridge_IssuesThresholdsAndExcelMapNote_PreserveExactExcessPrecisionAtBoundary()
    {
        var c0 = CommuneShapes.Default.ByCode[province.Code].Communes[0];
        var rows = new List<string> { "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Mã Phường/Xã hiện tại,Xã/Phường hiện tại,Ngày XNKĐ" };
        var id = 1;
        void Add(string dx) => rows.Add($"P{id++:000},Bệnh nhân {id},1990,Nam,{province.Name},{c0.Code},{c0.Name},{dx}");

        // A = 1 (12/2022 đủ 48 tháng nền tại 11/2026), B = 1, C = 1, X = 4 (tháng 11/2026 có 0 ca).
        Add("10/12/2022");
        Add("10/05/2024");
        Add("10/05/2025");
        Add("01/03/2026");
        Add("02/03/2026");
        Add("03/03/2026");
        Add("04/03/2026");

        var path = Path.Combine(dir.FullName, "hivinfo_a7_phcr.csv");
        File.WriteAllText(path, string.Join("\r\n", rows), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TINH", ["area"] = new JsonObject { ["provinceCode"] = province.Code } });

        var provKey = Phcr.ProvinceKey(province.Name);
        var query = new JsonObject { ["cutoff"] = "2026-11-30" };

        void SetExcess(double k) => analysis.Begin("analysis.phcrSet", new JsonObject
        {
            ["minExcess"] = k,
            ["sdMode"] = "sample",
            ["evalMonth"] = "2026-11",
            ["minMonthlyByProvince"] = new JsonObject { [provKey] = 0 },
        }, work.CurrentTier())();

        string PhcrRedThreshold(JsonNode issues) => issues["thresholds"]!.AsArray()
            .First(t => t!["code"]!.GetValue<string>() == "PHCR_XA")!["red"]!
            .GetValue<string>();

        string ExportPhcrMapSheetText()
        {
            var file = analysis.BeginExport("analysis.exportCharts", new JsonObject
            {
                ["cutoff"] = "2026-11-30",
                ["only"] = "mapSvg",
                ["maps"] = new JsonObject
                {
                    ["epi"] = new JsonObject { ["metric"] = "phcr", ["png"] = TinyPng, ["ratio"] = 0.7 },
                },
            }, work.CurrentTier())();
            using var zip = new ZipArchive(new MemoryStream(file.Bytes));
            using var reader = new StreamReader(zip.GetEntry("xl/worksheets/sheet2.xml")!.Open());
            var doc = XDocument.Parse(reader.ReadToEnd());
            XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
            return string.Join("\n", doc.Descendants(ns + "v").Select(v => v.Value));
        }

        // k = 2.99: X = 4 > μ + k = 3.99 => Đỏ; chú giải/ngưỡng giữ "2,99".
        SetExcess(2.99);
        var issues299 = analysis.Begin("analysis.issues", query, work.CurrentTier())()!;
        Assert.Equal(1, issues299["phcr"]!["red"]!.GetValue<int>());
        var alert299 = Assert.Single(issues299["issues"]!.AsArray(), i => i!["code"]!.GetValue<string>() == "PHCR_XA");
        Assert.Equal("red", alert299!["level"]!.GetValue<string>());
        Assert.True(alert299["phcr"]!["primary"]!.GetValue<bool>());
        Assert.Contains("X > TB + 2,99", alert299["problem"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.Equal("X > μ + 2σ và X > μ + 2,99 (đủ 48 tháng nền)", PhcrRedThreshold(issues299));

        var sheet299 = ExportPhcrMapSheetText();
        Assert.Contains("X > μ + 2,99", sheet299, StringComparison.Ordinal);
        Assert.DoesNotContain("X > μ + 3", sheet299, StringComparison.Ordinal);

        // k = 3: X = 4 không vượt μ + 3 = 4 => không Đỏ; ngưỡng hiển thị "X > μ + 3".
        SetExcess(3.0);
        var issues3 = analysis.Begin("analysis.issues", query, work.CurrentTier())()!;
        Assert.Equal(0, issues3["phcr"]!["red"]!.GetValue<int>());
        Assert.DoesNotContain(issues3["issues"]!.AsArray(), i => i!["code"]!.GetValue<string>() == "PHCR_XA");
        Assert.Equal("X > μ + 2σ và X > μ + 3 (đủ 48 tháng nền)", PhcrRedThreshold(issues3));
        Assert.Contains("X > μ + 3", ExportPhcrMapSheetText(), StringComparison.Ordinal);

        // k = 3.01: X = 4 không vượt μ + 3.01 => không Đỏ; ngưỡng hiển thị "X > μ + 3,01".
        SetExcess(3.01);
        var issues301 = analysis.Begin("analysis.issues", query, work.CurrentTier())()!;
        Assert.Equal(0, issues301["phcr"]!["red"]!.GetValue<int>());
        Assert.DoesNotContain(issues301["issues"]!.AsArray(), i => i!["code"]!.GetValue<string>() == "PHCR_XA");
        Assert.Equal("X > μ + 2σ và X > μ + 3,01 (đủ 48 tháng nền)", PhcrRedThreshold(issues301));
        Assert.Contains("X > μ + 3,01", ExportPhcrMapSheetText(), StringComparison.Ordinal);

        // k = 2.125: giữ đủ 3 chữ số thập phân (không làm tròn 2 chữ số thành 2,13).
        SetExcess(2.125);
        var issues2125 = analysis.Begin("analysis.issues", query, work.CurrentTier())()!;
        Assert.Equal("X > μ + 2σ và X > μ + 2,125 (đủ 48 tháng nền)", PhcrRedThreshold(issues2125));
        Assert.Contains("X > μ + 2,125", ExportPhcrMapSheetText(), StringComparison.Ordinal);
    }
}
