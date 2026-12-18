using System.Text;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>
/// Kiểm thử D07 (LECH-39) qua <see cref="AnalysisBridge"/>:
/// bộ lọc nâng cao <c>screeningFacility</c> / <c>screeningProvince</c> và khối <c>quality.screeningVsDx</c> trên dữ liệu
/// 76 cột sinh bằng mã, đồng thời đảm bảo tệp thiếu cột vẫn chạy bình thường và trả <c>null</c>.
/// </summary>
public sealed class ScreeningBridgeTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-d07-screening-");
    private readonly SessionManager session;
    private readonly WorkBridge work;
    private readonly AnalysisBridge analysis;
    private readonly CatalogProvince hn = AreaCatalog.Default.FindProvince("01")!;
    private readonly CatalogProvince hcm = AreaCatalog.Default.FindProvince("79")!;
    private readonly CatalogProvince ct = AreaCatalog.Default.FindProvince("92")!;

    private static readonly string[] Query76Headers =
    [
        "IDQL", "Mã MPI", "Họ tên", "Gioi tinh", "Nam sinh", "Dan toc", "Số giấy tờ", "Số thẻ BHYT",
        "ID Tinh XNSL", "Tinh XNSL", "ID Tinh XNKĐ", "Tinh XNKĐ", "Tinh TT", "ID Tinh TT", "Xa TT", "ID Xa TT",
        "Hiện trạng cư trú thường trú", "Tinh TT 3c", "ID Tinh TT 3c", "Huyen TT 3c", "ID Huyen TT 3c",
        "Xa TT 3c", "ID Xa TT 3c", "Tinh HT", "ID Tinh HT", "Xa HT", "ID Xa HT", "Hiện trạng cư trú hiện tại",
        "Tinh HT 3c", "ID Tinh HT 3c", "Huyen HT 3c", "ID Huyen HT 3c", "Xa HT 3c", "ID Xa HT 3c",
        "Doi tuong", "Duong lay", "Ngay nhap lieu", "Ngay chuyen ra soat", "Ngay chuyen quan ly", "Ngay XNKD",
        "Noi lay mau", "Tỉnh NLM", "Huyện NLM", "Noi XNKĐ", "Ngay bao tu vong", "Ngay tu vong",
        "Đề nghị làm XNNM", "Đồng ý làm XNNM", "Ngay XNNM", "Ket qua nhiem moi bang sinh pham nhanh",
        "Ngay lam XN TLVR", "Nong do virus", "KQXN TLVR", "RITA", "Trạng thái điều trị", "Cơ sở điều trị",
        "Ngày ARV đầu tiên", "Ngày đăng ký", "Loại đăng ký", "Phác đồ điều trị", "Ngày kết thúc điều trị",
        "Trang Thai Ket noi DLDT", "Trang Thai NN", "Trạng thái xác minh", "Ca phụ",
        "Năm XNKĐ", "Tuổi theo ngày XNKĐ", "Nhóm tuổi theo ngày XNKĐ", "Tuổi theo ngày hiện tại",
        "Nhóm tuổi theo ngày hiện tại", "Trạng thái quản lý",
        "Nguyên nhân tử vong", "Ngày cập nhật", "Tình trạng AIDS", "Ngày chẩn đoán AIDS", "Nghi trùng",
    ];

    public ScreeningBridgeTests()
    {
        session = new SessionManager(dir.FullName, "2.0.3-test", kdf: Fast);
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

    private JsonNode Run(JsonObject? p = null) => analysis.Begin("analysis.run", p, work.CurrentTier())()!;

    private string BuildQuery76Row(
        int index,
        CatalogProvince currentProvince,
        string dxDate,
        string noiLayMau,
        string tinhNlm,
        string tinhXnsl,
        string idXnsl,
        string tinhXnkd,
        string idXnkd,
        string docId,
        string caPhu = "")
    {
        var cells = new string[76];
        Array.Fill(cells, "");
        cells[0] = $"Q76_{index:0000}";
        cells[1] = $"MPI_{index:0000}";
        cells[2] = $"Bệnh nhân giả lập {index}";
        cells[3] = index % 2 == 0 ? "Nam" : "Nữ";
        cells[4] = (1985 + (index % 20)).ToString();
        cells[5] = "Kinh";
        cells[6] = docId;
        cells[8] = idXnsl;
        cells[9] = tinhXnsl;
        cells[10] = idXnkd;
        cells[11] = tinhXnkd;
        cells[23] = currentProvince.Name;
        cells[24] = currentProvince.Code;
        cells[25] = currentProvince.Communes[0].Name;
        cells[26] = currentProvince.Communes[0].Code;
        cells[27] = "Có mặt tại địa phương";
        cells[34] = "MSM";
        cells[35] = "Tình dục đồng giới";
        cells[36] = dxDate;
        cells[39] = dxDate;
        cells[40] = noiLayMau;
        cells[41] = tinhNlm;
        cells[42] = "Quận 1";
        cells[54] = "Đang được điều trị";
        cells[55] = "OPC Trung tâm";
        cells[62] = "Còn sống";
        cells[64] = caPhu;
        cells[72] = dxDate;
        cells[73] = "Không";
        return string.Join(",", cells);
    }

    [Fact]
    public void Query76_PopulatesScreeningFilters_FiltersCounts_And_ComputesExactScreeningVsDx()
    {
        var rng = new Random(20261218);
        string RandomDoc(int seedIdx) => $"079090{(100000 + rng.Next(800_000) + seedIdx):000000}";

        var dupDoc = "079090555111";
        var lines = new List<string>
        {
            string.Join(",", Query76Headers),
            // 1-2: Hà Nội -> HCM (2 ca khác tỉnh, trong đó ca 1 dùng tên ngắn "Hà Nội").
            BuildQuery76Row(1, hcm, "10/03/2025", "BV A", "Hà Nội", "", "", hcm.Name, hcm.Code, dupDoc),
            BuildQuery76Row(2, hcm, "12/05/2025", "BV A", hn.Name, "", "", hcm.Name, hcm.Code, RandomDoc(2)),
            // 3-4: HCM -> HCM (2 ca cùng tỉnh).
            BuildQuery76Row(3, hcm, "15/06/2025", "BV B", hcm.Name, "", "", hcm.Name, hcm.Code, RandomDoc(3)),
            BuildQuery76Row(4, hcm, "20/08/2025", "BV B", hcm.Name, "", "", hcm.Name, hcm.Code, RandomDoc(4)),
            // 5: Cần Thơ (lùi về Tinh XNSL) -> HCM (1 ca khác tỉnh).
            BuildQuery76Row(5, hcm, "05/11/2025", "BV B", "", ct.Name, "", hcm.Name, hcm.Code, RandomDoc(5)),
            // 6: Hà Nội (lùi về ID Tinh XNSL "1") -> Hà Nội (lùi về ID Tinh XNKĐ "01") (1 ca cùng tỉnh).
            BuildQuery76Row(6, hn, "14/01/2026", "BV C", "", "", "1", "", "01", RandomDoc(6)),
            // 7: Không xác định -> HCM (1 ca chưa đủ tỉnh).
            BuildQuery76Row(7, hcm, "18/02/2026", "BV C", "", "", "", hcm.Name, hcm.Code, RandomDoc(7)),
            // 8: Cần Thơ -> Không xác định (1 ca chưa đủ tỉnh).
            BuildQuery76Row(8, ct, "10/03/2026", "", ct.Name, "", "", "", "", RandomDoc(8)),
            // 9: Trùng CCCD với ca 1 (Q76_0001) → bị gộp trùng, không đếm hai lần trong screeningVsDx.
            BuildQuery76Row(1, hcm, "11/03/2025", "BV A", hn.Name, "", "", hcm.Name, hcm.Code, dupDoc),
            // 10: Ca phụ (Ca phụ = Q76_0001) → bị loại trước phân tích.
            BuildQuery76Row(10, hcm, "12/03/2025", "BV A", hn.Name, "", "", hcm.Name, hcm.Code, RandomDoc(10), caPhu: "Q76_0001"),
            // 11: Ngoài ngày chốt 2026-03-31 → không đếm khi chạy với cutoff=2026-03-31.
            BuildQuery76Row(11, hcm, "15/06/2026", "BV A", ct.Name, "", "", hcm.Name, hcm.Code, RandomDoc(11)),
        };

        var path = Path.Combine(dir.FullName, "hivinfo_query_76.csv");
        File.WriteAllLines(path, lines, new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });

        var cutoffQuery = new JsonObject { ["cutoff"] = "2026-03-31" };
        var res = Run(cutoffQuery);

        // Không rò rỉ định danh trong kết quả analysis.run.
        var jsonText = res.ToJsonString();
        Assert.DoesNotContain("Bệnh nhân giả lập", jsonText, StringComparison.Ordinal);
        Assert.DoesNotContain("Q76_0001", jsonText, StringComparison.Ordinal);
        Assert.DoesNotContain(dupDoc, jsonText, StringComparison.Ordinal);

        // Bộ lọc nâng cao screeningFacility & screeningProvince xuất hiện và sắp đúng thứ tự ("Không xác định" cuối cùng).
        var options = res["filters"]!["options"]!.AsObject();
        Assert.Equal(
            ["BV A", "BV B", "BV C", "Không rõ"],
            options["screeningFacility"]!.AsArray().Select(x => x!["value"]!.GetValue<string>()));
        var provOpts = options["screeningProvince"]!.AsArray().Select(x => x!["value"]!.GetValue<string>()).ToArray();
        Assert.Equal("Không xác định", provOpts[^1]);
        Assert.Equal(4, provOpts.Length);

        // Kiểm tra chính xác quality.screeningVsDx (8 ca tại cutoff 2026-03-31: 3 khác tỉnh, 3 cùng tỉnh, 2 chưa đủ tỉnh).
        var svd = res["quality"]!["screeningVsDx"]!;
        Assert.Equal(8, svd["total"]!.GetValue<int>());
        Assert.Equal(3, svd["different"]!.GetValue<int>());
        Assert.Equal(3, svd["same"]!.GetValue<int>());
        Assert.Equal(2, svd["unknown"]!.GetValue<int>());

        var pairs = svd["pairs"]!.AsArray();
        Assert.Equal(6, pairs.Count);

        // Thứ tự sắp xếp: Count giảm dần → Khác tỉnh trước → Cả hai tỉnh rõ trước Không xác định → sàng lọc rõ trước ĐX rõ.
        Assert.Equal((hn.Name, hcm.Name, 2, true), PairTuple(pairs[0]!));
        Assert.Equal((hcm.Name, hcm.Name, 2, false), PairTuple(pairs[1]!));
        Assert.Equal((ct.Name, hcm.Name, 1, true), PairTuple(pairs[2]!));
        Assert.Equal((hn.Name, hn.Name, 1, false), PairTuple(pairs[3]!));
        Assert.Equal((ct.Name, "Không xác định", 1, false), PairTuple(pairs[4]!));
        Assert.Equal(("Không xác định", hcm.Name, 1, false), PairTuple(pairs[5]!));

        // Lọc theo screeningFacility = ["BV A"] ở cùng cutoff → 2 ca (đều HN -> HCM).
        var byFacility = Run(new JsonObject
        {
            ["cutoff"] = "2026-03-31",
            ["filter"] = new JsonObject { ["screeningFacility"] = new JsonArray("BV A") },
        });
        Assert.Equal(2, byFacility["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(2, byFacility["quality"]!["screeningVsDx"]!["total"]!.GetValue<int>());
        Assert.Equal(2, byFacility["quality"]!["screeningVsDx"]!["different"]!.GetValue<int>());

        // Lọc theo screeningProvince = [ct.Name] → 2 ca (ca 5: CT->HCM, ca 8: CT->Không xác định).
        var byProvince = Run(new JsonObject
        {
            ["cutoff"] = "2026-03-31",
            ["filter"] = new JsonObject { ["screeningProvince"] = new JsonArray(ct.Name) },
        });
        Assert.Equal(2, byProvince["epi"]!["total"]!.GetValue<int>());
        Assert.Equal(1, byProvince["quality"]!["screeningVsDx"]!["different"]!.GetValue<int>());
        Assert.Equal(1, byProvince["quality"]!["screeningVsDx"]!["unknown"]!.GetValue<int>());

        // Kiểm tra nhãn bộ lọc đi qua analysis.reports và exportReport.
        var combo = new JsonObject
        {
            ["cutoff"] = "2026-03-31",
            ["filter"] = new JsonObject
            {
                ["screeningFacility"] = new JsonArray("BV A"),
                ["screeningProvince"] = new JsonArray(hn.Name),
            },
        };
        var reports = analysis.Begin("analysis.reports", combo, work.CurrentTier())()!;
        var filterLabels = reports["filters"]!.AsArray().Select(f => (f!["label"]!.GetValue<string>(), f["value"]!.GetValue<string>())).ToList();
        Assert.Contains(("Nơi sàng lọc", "BV A"), filterLabels);
        Assert.Contains(("Tỉnh sàng lọc", hn.Name), filterLabels);
        var reportXlsx = analysis.BeginExport("analysis.exportReport", combo, work.CurrentTier())();
        Assert.True(reportXlsx.Bytes.Length > 0);
    }

    [Fact]
    public void WithoutCommuneCurrentColumn_StillComputesScreeningVsDx_WhileCommunesIsNull()
    {
        // Tệp dùng ID Xa HT (không có cột tên Xã hiện tại) → quality.communes = null nhưng quality.screeningVsDx vẫn có số liệu!
        string[] lines =
        [
            "Tinh HT,ID Xa HT,Ngay XNKD,Tỉnh NLM,Tinh XNKĐ",
            $"{hcm.Name},{hcm.Communes[0].Code},15/04/2025,{hn.Name},{hcm.Name}",
            $"{hcm.Name},{hcm.Communes[0].Code},20/05/2025,{hcm.Name},{hcm.Name}",
        ];
        var path = Path.Combine(dir.FullName, "no_commune_name.csv");
        File.WriteAllLines(path, lines, new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });

        var q = Run()["quality"]!;
        Assert.Null(q["communes"]);
        var svd = q["screeningVsDx"]!;
        Assert.NotNull(svd);
        Assert.Equal(2, svd["total"]!.GetValue<int>());
        Assert.Equal(1, svd["different"]!.GetValue<int>());
        Assert.Equal(1, svd["same"]!.GetValue<int>());
    }

    [Fact]
    public void StandardDatasetWithoutScreeningOrDxProvince_OmitsOptionsAndReturnsNullScreeningVsDx()
    {
        // 1. Mẫu chuẩn không có cột sàng lọc và không có Tỉnh XNKĐ.
        string[] stdLines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ",
            $"BN01,Nguyễn Văn Một,1990,Nam,{hcm.Name},{hcm.Communes[0].Name},10/03/2025",
            $"BN02,Trần Thị Hai,1992,Nữ,{hcm.Name},{hcm.Communes[0].Name},15/04/2025",
        ];
        var stdPath = Path.Combine(dir.FullName, "standard_no_screening.csv");
        File.WriteAllLines(stdPath, stdLines, new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, stdPath));
        work.Invoke("tier.set", new JsonObject { ["id"] = "TINH", ["area"] = new JsonObject { ["provinceCode"] = hcm.Code } });

        var stdRun = Run();
        var stdOpts = stdRun["filters"]!["options"]!.AsObject();
        Assert.False(stdOpts.ContainsKey("screeningFacility"));
        Assert.False(stdOpts.ContainsKey("screeningProvince"));
        Assert.Null(stdRun["quality"]!["screeningVsDx"]);

        // 2. Có Tỉnh NLM nhưng thiếu Tinh XNKĐ / ID Tinh XNKĐ → hiện bộ lọc Tỉnh sàng lọc, còn screeningVsDx vẫn là null.
        string[] onlyScrLines =
        [
            "Tinh HT,Xa HT,Ngay XNKD,Tỉnh NLM",
            $"{hcm.Name},{hcm.Communes[0].Name},10/03/2025,{hn.Name}",
        ];
        var onlyScrPath = Path.Combine(dir.FullName, "only_screening_prov.csv");
        File.WriteAllLines(onlyScrPath, onlyScrLines, new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, onlyScrPath));

        var onlyScrRun = Run();
        Assert.True(onlyScrRun["filters"]!["options"]!.AsObject().ContainsKey("screeningProvince"));
        Assert.Null(onlyScrRun["quality"]!["screeningVsDx"]);
    }

    private static (string Screening, string Dx, int Count, bool Different) PairTuple(JsonNode p) =>
        (
            p["screening"]!.GetValue<string>(),
            p["dx"]!.GetValue<string>(),
            p["count"]!.GetValue<int>(),
            p["different"]!.GetValue<bool>()
        );
}
