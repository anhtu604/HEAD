using Head.Engine.Columns;
using Head.Engine.Dates;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Text;
using Head.Import;
using CellSpec = Head.Parity.Tests.ImportDateFormatTests.CellSpec;

namespace Head.Parity.Tests;

/// <summary>
/// Kiểm thử nhận mẫu query HIV INFO 71 cột (KB-06, KB-07, KB-08).
/// Tệp .xlsx 71 cột 2.000 dòng được sinh hoàn toàn bằng mã với hạt giống cố định (không lưu tệp nhị phân trong repo).
/// </summary>
public sealed class Query71ColumnTests
{
    private static readonly DateOnly ExcelEpoch = new(1899, 12, 30);

    private static double Serial(DateOnly d) => d.DayNumber - ExcelEpoch.DayNumber;

    /// <summary>Đúng thứ tự và tên 71 cột của mẫu query HIV INFO (docs/ke-hoach/2.0.2/GIAO_VIEC.md mục 3).</summary>
    private static readonly string[] Query71Headers =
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
    ];

    [Fact]
    public void KB06_HeaderKeyOfTinhTT_IsShortKeyTt_WithoutCollidingWithOtherFields()
    {
        Assert.Equal(71, Query71Headers.Length);
        Assert.Equal("tt", TextNormalizer.HeaderKey("Tinh TT"));

        // Kiểm tra khi tiêu đề chỉ có "Tinh TT" (khóa "tt"), duy nhất provincePermanent khớp; mọi trường khác đều rỗng.
        var onlyTt = ColumnMap.Detect(["Tinh TT"]);
        Assert.Equal("Tinh TT", onlyTt.ProvincePermanent);
        Assert.Empty(onlyTt.ArvEnd);
        Assert.Equal("", onlyTt.ProvinceDx);
        Assert.Equal("", onlyTt.RecentTestDate);
        foreach (var (key, value) in onlyTt.Entries())
        {
            if (key == "provincePermanent")
            {
                Assert.Equal("Tinh TT", value);
            }
            else if (value is string s)
            {
                Assert.Equal("", s);
            }
            else if (value is IReadOnlyList<string> list)
            {
                Assert.Empty(list);
            }
        }

        // Chỉ đúng cột "Tinh TT" trong 71 cột query có HeaderKey == "tt".
        var ttCols = Query71Headers.Where(h => TextNormalizer.HeaderKey(h) == "tt").ToArray();
        Assert.Equal(["Tinh TT"], ttCols);
    }

    [Fact]
    public void KB06_StandardHeadersKeepPrecedenceAndOracleEntriesShape()
    {
        // Mẫu chuẩn không có "Tinh XNKĐ" và "Ngày nhập liệu": giữ đúng Entries() cũ, không phát khóa "provinceDx".
        string[] standard =
        [
            "Mã bệnh nhân", "Tỉnh/TP hiện tại", "Mã Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Mã Xã/Phường hiện tại",
            "Ngày XN khẳng định đầu tiên", "Hiện trạng cư trú theo Tỉnh hiện tại", "Tỉnh/TP thường trú",
            "Xã/Phường thường trú", "Trạng thái người nhiễm", "Ngày điều trị ARV lần đầu", "Ngày chuyển GSCB",
            "Số CCCD", "Phân loại ca (Ca chính/phụ)",
            // Đặt thêm tên mẫu query ở sau để kiểm thứ tự ưu tiên giữ nguyên tên mẫu chuẩn:
            "IDQL", "ID Tinh HT", "ID Xa HT", "Hiện trạng cư trú hiện tại", "Tinh TT", "Xa TT",
            "Trang Thai NN", "Ngày ARV đầu tiên", "Ngay chuyen quan ly", "Số giấy tờ", "Ca phụ",
        ];

        var map = ColumnMap.Detect(standard);
        Assert.Equal("Mã bệnh nhân", map.PatientCode);
        Assert.Equal("Mã Tỉnh/TP hiện tại", map.ProvinceCode);
        Assert.Equal("Mã Xã/Phường hiện tại", map.CommuneCode);
        Assert.Equal("Hiện trạng cư trú theo Tỉnh hiện tại", map.ResCurrent);
        Assert.Equal("Tỉnh/TP thường trú", map.ProvincePermanent);
        Assert.Equal("Xã/Phường thường trú", map.CommunePermanent);
        Assert.Equal("Trạng thái người nhiễm", map.Status);
        Assert.Equal("Ngày điều trị ARV lần đầu", map.Arv);
        Assert.Equal("Ngày chuyển GSCB", map.TransferSurveillanceDate);
        Assert.Equal("Ngày chuyển GSCB", map.DataEntryDate);
        Assert.False(map.HasOwnDataEntryDate);
        Assert.Equal("", map.ProvinceDx);
        Assert.Equal("Số CCCD", map.Cccd);
        Assert.True(map.HasDedicatedCccd);
        Assert.Equal("Phân loại ca (Ca chính/phụ)", map.CaseType);
        Assert.False(map.IsPrimaryIdCaseType);

        var entryKeys = map.Entries().Select(e => e.Key).ToList();
        Assert.DoesNotContain("provinceDx", entryKeys);
        Assert.Equal("Ngày chuyển GSCB", map.Entries().Last(e => e.Key == "dataEntryDate").Value);
    }

    [Fact]
    public void KB06_ProvinceDxAndSeparateDataEntryDate_DetectedWhenPresent()
    {
        var map = ColumnMap.Detect(Query71Headers);

        Assert.Equal("Tinh XNKĐ", map.ProvinceDx);
        Assert.Equal("Ngay nhap lieu", map.DataEntryDate);
        Assert.True(map.HasOwnDataEntryDate);
        Assert.Equal("Ngay chuyen quan ly", map.TransferSurveillanceDate);
        Assert.NotEqual("Ngay chuyen ra soat", map.TransferSurveillanceDate);
        Assert.Equal("Ngay XNNM", map.RecentTestDate);

        var entries = map.Entries().ToDictionary(e => e.Key, e => e.Value);
        Assert.Equal("Ngay nhap lieu", entries["dataEntryDate"]);
        Assert.Equal("Tinh XNKĐ", entries["provinceDx"]);
    }

    [Fact]
    public void LECH25_CaPhuOnlyExcludesRowsWithALinkCode()
    {
        var seed = new Random(202617);
        string LinkCode() => $"SYN{seed.Next(100_000, 1_000_000)}";
        var fields = new[] { "", LinkCode(), "Không", "0", "-", "Có", "1" };
        var xlsx = ImportDateFormatTests.BuildXlsx(
            customNumFmts: [],
            xfNumFmtIds: [0, 14],
            headers: ["IDQL", "Tinh HT", "Xa HT", "Ngay XNKD", "Ca phụ"],
            rows: fields.Select((field, i) => new[]
            {
                CellSpec.Str(LinkCode()), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"),
                CellSpec.Num(Serial(new DateOnly(2024, 4, i + 1)), 1), CellSpec.Str(field),
            }).ToArray());

        var intake = CaseIntake.Prepare(SpreadsheetImport.Read(xlsx, "co-ca-phu-gia.xlsx"),
            new IntakeOptions(new DateOnly(2026, 12, 17), 2026));
        Assert.Equal([3], intake.SecondarySrcs);
        Assert.Equal(6, intake.KeptRows.Count);
    }

    [Fact]
    public void KB07_CaPhuWithPrimaryId_SeparatesSecondaryCases_WhilePhanLoaiCaKeepsLegacyRule()
    {
        // Trường hợp 1: cột "Ca phụ" ghi mã ca chính → khác rỗng là ca phụ, rỗng/khoảng trắng là ca chính.
        var queryXlsx = ImportDateFormatTests.BuildXlsx(
            customNumFmts: [],
            xfNumFmtIds: [0, 14],
            headers: ["IDQL", "Họ tên", "Nam sinh", "Gioi tinh", "Tinh HT", "Xa HT", "Ngay XNKD", "Ca phụ"],
            rows:
            [
                [CellSpec.Str("BN001"), CellSpec.Str("Nguyễn Văn A"), CellSpec.Num(1990), CellSpec.Str("Nam"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 5, 10)), 1), CellSpec.Str("")],
                [CellSpec.Str("BN002"), CellSpec.Str("Trần Thị B"), CellSpec.Num(1992), CellSpec.Str("Nữ"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 5, 11)), 1), CellSpec.Str("   ")],
                [CellSpec.Str("BN003"), CellSpec.Str("Nguyễn Văn A"), CellSpec.Num(1990), CellSpec.Str("Nam"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 5, 12)), 1), CellSpec.Str("BN001")],
                [CellSpec.Str("BN004"), CellSpec.Str("Lê Văn C"), CellSpec.Num(1988), CellSpec.Str("Nam"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 5, 13)), 1), CellSpec.Str("01012345")],
            ]);

        var queryTable = SpreadsheetImport.Read(queryXlsx, "kb07-query.xlsx");
        var queryIntake = CaseIntake.Prepare(queryTable, new IntakeOptions(new DateOnly(2026, 12, 17), 2026));
        Assert.True(queryIntake.Map.IsPrimaryIdCaseType);
        Assert.Equal(2, queryIntake.SecondarySrcs.Count);
        Assert.Equal(2, queryIntake.KeptRows.Count);
        Assert.Equal([4, 5], queryIntake.SecondarySrcs);

        // Khi KeepSecondary = true thì giữ đủ 4 dòng.
        var keptAll = CaseIntake.Prepare(queryTable, new IntakeOptions(new DateOnly(2026, 12, 17), 2026, KeepSecondary: true));
        Assert.Empty(keptAll.SecondarySrcs);
        Assert.Equal(4, keptAll.KeptRows.Count);

        // Trường hợp 2: cột "Phân loại ca (Ca chính/phụ)" vẫn dùng ViDateParser.IsSecondaryCase (mã số không bị coi là ca phụ).
        var stdXlsx = ImportDateFormatTests.BuildXlsx(
            customNumFmts: [],
            xfNumFmtIds: [0, 14],
            headers: ["Họ và tên", "Năm sinh", "Giới tính", "Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ", "Phân loại ca (Ca chính/phụ)"],
            rows:
            [
                [CellSpec.Str("Nguyễn Văn A"), CellSpec.Num(1990), CellSpec.Str("Nam"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 5, 10)), 1), CellSpec.Str("Ca chính")],
                [CellSpec.Str("Trần Thị B"), CellSpec.Num(1992), CellSpec.Str("Nữ"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 5, 11)), 1), CellSpec.Str("BN001")],
                [CellSpec.Str("Lê Văn C"), CellSpec.Num(1988), CellSpec.Str("Nam"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 5, 12)), 1), CellSpec.Str("Ca phụ")],
            ]);

        var stdTable = SpreadsheetImport.Read(stdXlsx, "kb07-std.xlsx");
        var stdIntake = CaseIntake.Prepare(stdTable, new IntakeOptions(new DateOnly(2026, 12, 17), 2026));
        Assert.False(stdIntake.Map.IsPrimaryIdCaseType);
        Assert.Single(stdIntake.SecondarySrcs);
        Assert.Equal(2, stdIntake.KeptRows.Count);
        Assert.False(ViDateParser.IsSecondaryCase("BN001"));
        Assert.True(ViDateParser.IsSecondaryCase("Ca phụ"));
    }

    [Fact]
    public void KB08_SoGiayTo_UsedForDedupAndMissingId_DisablesInvalidCccdEverywhere()
    {
        var xlsx = ImportDateFormatTests.BuildXlsx(
            customNumFmts: [],
            xfNumFmtIds: [0, 14],
            headers: ["IDQL", "Họ tên", "Nam sinh", "Gioi tinh", "Số giấy tờ", "Tinh HT", "Xa HT", "Ngay XNKD", "Trang Thai NN"],
            rows:
            [
                // Hai dòng trùng CMND 9 số → phải gộp ở bước 1 (CCCD), KHÔNG bị báo sai định dạng CCCD.
                [CellSpec.Str("Q1"), CellSpec.Str("Nguyễn Văn An"), CellSpec.Num(1985), CellSpec.Str("Nam"), CellSpec.Str("123456789"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 2, 15)), 1), CellSpec.Str("Còn sống")],
                [CellSpec.Str("Q2"), CellSpec.Str("Nguyễn Văn An"), CellSpec.Num(1985), CellSpec.Str("Nam"), CellSpec.Str("123456789"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 3, 20)), 1), CellSpec.Str("Còn sống")],
                // Hai dòng cùng Số giấy tờ 12 số (mã tỉnh sai 999) nhưng khác người → vẫn báo CccdConflict, KHÔNG báo sai định dạng CCCD.
                [CellSpec.Str("Q3"), CellSpec.Str("Trần Thị Bình"), CellSpec.Num(1990), CellSpec.Str("Nữ"), CellSpec.Str("999090012345"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 4, 1)), 1), CellSpec.Str("Còn sống")],
                [CellSpec.Str("Q4"), CellSpec.Str("Phạm Văn Cường"), CellSpec.Num(1980), CellSpec.Str("Nam"), CellSpec.Str("999090012345"), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 4, 2)), 1), CellSpec.Str("Còn sống")],
                // Dòng thiếu Số giấy tờ → vẫn đếm vào "1. Thiếu cả CMND/CCCD".
                [CellSpec.Str("Q5"), CellSpec.Str("Hoàng Thị Dung"), CellSpec.Num(1995), CellSpec.Str("Nữ"), CellSpec.Str(""), CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(Serial(new(2024, 4, 3)), 1), CellSpec.Str("Còn sống")],
            ]);

        var table = SpreadsheetImport.Read(xlsx, "kb08.xlsx");
        var today = new DateOnly(2026, 12, 17);
        var intake = CaseIntake.Prepare(table, new IntakeOptions(today, 2026));
        Assert.Equal("Số giấy tờ", intake.Map.Cccd);
        Assert.False(intake.Map.HasDedicatedCccd);

        // Gộp trùng bước 1 và xung đột CCCD vẫn hoạt động trên "Số giấy tờ".
        Assert.Contains(intake.Dedup.Audit, g => g.Step == Deduplicator.StepCccd);
        Assert.Equal(2, intake.Cccd.Same.Count);

        var flags = new LogicFlags(table.Columns, intake.Map, today, 2026);
        var qa = new QualityAggregator(table.Columns, intake.Map, flags);
        var state = DuplicateState.From(intake);
        var filtered = new FilteredRecords(
            intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords, new CaseFilter(new Dictionary<string, IReadOnlySet<string>>()), new ReportPeriod(), intake.DefaultCutoff);
        var summary = AnalysisSummary.Compute(
            filtered,
            new EpiAggregator(table.Columns, intake.Map, instituteBuild: false),
            qa,
            state,
            intake.SecondarySrcs.Count,
            today,
            withBench: false);

        // 1. QualityAggregator.InvalidCccd luôn false
        Assert.All(intake.RawRecords, r => Assert.False(qa.InvalidCccd(r)));
        // 2. QualityAggregator.Compute: CccdInvalid = 0, CccdPresent = 0; nhưng Missing[0] (thiếu CMND/CCCD) = 1
        Assert.Equal(0, summary.Quality.CccdInvalid);
        Assert.Equal(0, summary.Quality.CccdPresent);
        Assert.Equal(1, summary.Quality.Missing[0]);
        // 3. QualityAggregator.Lists: không có mục "cccdInvalid"
        var listItems = qa.ListItems(summary.Context, state);
        Assert.DoesNotContain(listItems, item => item.Id == "cccdInvalid");
        Assert.Contains(listItems, item => item.Id == "missing.0");
        // 4. ReportTables bảng 14: "Sai định dạng CCCD" hiện "Không có trường"
        var tables = ReportTables.Quality(
            summary,
            intake.Map,
            new Dictionary<string, string>(),
            new ReportTables.QualityReportState(KeepSecondary: false, UnmergedCount: 0));
        var table14 = Assert.Single(tables, t => t.Title.StartsWith("14.", StringComparison.Ordinal));
        var invalidRow = Assert.Single(table14.Rows, r => r[0].Text == "Sai định dạng CCCD");
        Assert.Equal("Không có trường", invalidRow[1].Text);
    }

    [Fact]
    public void KB06_KB07_KB08_Synthetic71Columns_2000Rows_Format14_EndToEnd()
    {
        const int totalRows = 2000;
        const int secondaryCount = 80;
        const int cccdDupPairs = 25;
        var rng = new Random(20261217);

        string[] firstNames = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Võ", "Đặng", "Bùi"];
        string[] middleNames = ["Văn", "Thị", "Minh", "Quốc", "Thanh", "Hồng"];
        string[] givenNames = ["An", "Bình", "Cường", "Dung", "Em", "Giang", "Hà", "Khanh", "Lan", "Nam"];
        string[] risks = ["MSM", "NCMT", "Vợ/chồng/bạn tình người nhiễm HIV", "Phụ nữ mang thai", "Bệnh nhân lao", "Đối tượng khác"];
        string[] routes = ["Tình dục đồng giới", "Tình dục khác giới", "Đường máu", "Mẹ truyền sang con"];
        string[] residences = ["Đang điều trị tại địa phương", "Có mặt tại địa phương", "Chuyển đi tỉnh khác", "Không rõ"];
        string[] artStatuses = ["Đang được điều trị", "Đang được điều trị", "Đang được điều trị", "Bỏ trị", "Chưa điều trị", "Bệnh nhân chuyển đi", "Mất dấu"];
        string[] ritas = ["Nhiễm mới", "Nhiễm lâu", "Không rõ"];
        (string Prov, string ProvId, string Comm, string CommId)[] places =
        [
            ("Thành phố Hà Nội", "01", "Phường Ba Đình", "00001"),
            ("Thành phố Hà Nội", "01", "Phường Hoàn Kiếm", "00004"),
            ("Thành phố Hồ Chí Minh", "79", "Phường Bến Nghé", "26734"),
            ("Thành phố Hồ Chí Minh", "79", "Phường Bến Thành", "26743"),
        ];

        var rows = new List<CellSpec[]>(totalRows);
        var baseDx = new DateOnly(2018, 1, 1);

        for (var i = 0; i < totalRows; i++)
        {
            var isSecondary = i >= totalRows - secondaryCount;
            var isDupCopy = !isSecondary && i >= cccdDupPairs && i < cccdDupPairs * 2;
            var srcIdx = isDupCopy ? i - cccdDupPairs : i;

            var place = places[srcIdx % places.Length];
            var permPlace = places[(srcIdx + 1) % places.Length];
            var dxPlace = places[(srcIdx + 2) % places.Length];

            var sex = srcIdx % 3 == 0 ? "Nữ" : "Nam";
            var birthYear = 1970 + (srcIdx % 35);
            var name = $"{firstNames[srcIdx % firstNames.Length]} {middleNames[(srcIdx / 8) % middleNames.Length]} {givenNames[(srcIdx / 48) % givenNames.Length]} {srcIdx}";
            var idql = $"IDQL{i + 1:000000}";

            // Trộn CMND 9 số, CCCD/CMND 12 số (kể cả mã tỉnh không hợp lệ 999) và ô trống.
            var docId = isDupCopy
                ? (srcIdx % 2 == 0 ? $"24{(1000000 + srcIdx):0000000}" : $"999085{(100000 + srcIdx):000000}")
                : i % 15 == 0
                    ? ""
                    : i % 2 == 0
                        ? $"24{(1000000 + srcIdx):0000000}"
                        : $"999085{(100000 + srcIdx):000000}";

            var dxDate = baseDx.AddDays(rng.Next(0, 2900));
            var entryDate = dxDate.AddDays(rng.Next(1, 10));
            var reviewDate = dxDate.AddDays(rng.Next(2, 15));
            var transferDate = dxDate.AddDays(rng.Next(3, 45));

            var isDead = !isSecondary && !isDupCopy && i % 10 == 0;
            var status = isDead ? "Tử vong" : "Còn sống";
            var deathDate = isDead ? dxDate.AddDays(rng.Next(30, 365)) : (DateOnly?)null;
            var deathReportDate = deathDate?.AddDays(5);

            var artStatus = isDead ? "Tử vong" : artStatuses[i % artStatuses.Length];
            var hasArv = artStatus is "Đang được điều trị" or "Bỏ trị" or "Bệnh nhân chuyển đi" or "Mất dấu";
            var arvDate = hasArv ? dxDate.AddDays(rng.Next(0, 30)) : (DateOnly?)null;
            var regDate = arvDate?.AddDays(2);
            var arvEndDate = artStatus is "Bỏ trị" or "Bệnh nhân chuyển đi" or "Mất dấu" && arvDate is { } ad
                ? ad.AddDays(rng.Next(60, 240))
                : (DateOnly?)null;

            var hasXnnm = i % 5 == 0;
            var xnnmDate = hasXnnm ? dxDate.AddDays(2) : (DateOnly?)null;
            var rapidRes = hasXnnm ? (i % 10 == 0 ? "Nhiễm mới" : "Nhiễm lâu") : "";
            var rita = hasXnnm ? ritas[i % ritas.Length] : "";
            var vlDate = hasArv && i % 2 == 0 ? arvDate!.Value.AddDays(180) : (DateOnly?)null;
            var vlResult = vlDate is not null ? "< 200 bản sao/ml" : "";

            static CellSpec DateOrEmpty(DateOnly? d) => d is { } v ? CellSpec.Num(Serial(v), style: 1) : CellSpec.Str("");

            CellSpec[] row =
            [
                CellSpec.Str(idql),                                // 1. IDQL
                CellSpec.Str($"MPI{i + 1:000000}"),                // 2. Mã MPI
                CellSpec.Str(name),                                // 3. Họ tên
                CellSpec.Str(sex),                                 // 4. Gioi tinh
                CellSpec.Num(birthYear),                           // 5. Nam sinh
                CellSpec.Str(i % 7 == 0 ? "Tày" : "Kinh"),         // 6. Dan toc
                CellSpec.Str(docId),                               // 7. Số giấy tờ
                CellSpec.Str(i % 4 == 0 ? "" : $"DN401{i:0000000000}"), // 8. Số thẻ BHYT
                CellSpec.Str(place.ProvId),                        // 9. ID Tinh XNSL
                CellSpec.Str(place.Prov),                          // 10. Tinh XNSL
                CellSpec.Str(dxPlace.ProvId),                      // 11. ID Tinh XNKĐ
                CellSpec.Str(dxPlace.Prov),                        // 12. Tinh XNKĐ
                CellSpec.Str(permPlace.Prov),                      // 13. Tinh TT
                CellSpec.Str(permPlace.ProvId),                    // 14. ID Tinh TT
                CellSpec.Str(permPlace.Comm),                      // 15. Xa TT
                CellSpec.Str(permPlace.CommId),                    // 16. ID Xa TT
                CellSpec.Str(residences[(i + 1) % residences.Length]), // 17. Hiện trạng cư trú thường trú
                CellSpec.Str(permPlace.Prov),                      // 18. Tinh TT 3c
                CellSpec.Str(permPlace.ProvId),                    // 19. ID Tinh TT 3c
                CellSpec.Str("Quận 1"),                            // 20. Huyen TT 3c
                CellSpec.Str("001"),                               // 21. ID Huyen TT 3c
                CellSpec.Str(permPlace.Comm),                      // 22. Xa TT 3c
                CellSpec.Str(permPlace.CommId),                    // 23. ID Xa TT 3c
                CellSpec.Str(place.Prov),                          // 24. Tinh HT
                CellSpec.Str(place.ProvId),                        // 25. ID Tinh HT
                CellSpec.Str(place.Comm),                          // 26. Xa HT
                CellSpec.Str(place.CommId),                        // 27. ID Xa HT
                CellSpec.Str(residences[i % residences.Length]),   // 28. Hiện trạng cư trú hiện tại
                CellSpec.Str(place.Prov),                          // 29. Tinh HT 3c
                CellSpec.Str(place.ProvId),                        // 30. ID Tinh HT 3c
                CellSpec.Str("Quận 1"),                            // 31. Huyen HT 3c
                CellSpec.Str("001"),                               // 32. ID Huyen HT 3c
                CellSpec.Str(place.Comm),                          // 33. Xa HT 3c
                CellSpec.Str(place.CommId),                        // 34. ID Xa HT 3c
                CellSpec.Str(risks[i % risks.Length]),             // 35. Doi tuong
                CellSpec.Str(routes[i % routes.Length]),           // 36. Duong lay
                DateOrEmpty(entryDate),                            // 37. Ngay nhap lieu
                DateOrEmpty(reviewDate),                           // 38. Ngay chuyen ra soat
                DateOrEmpty(transferDate),                         // 39. Ngay chuyen quan ly
                DateOrEmpty(dxDate),                               // 40. Ngay XNKD
                CellSpec.Str("BV Đa khoa tỉnh"),                   // 41. Noi lay mau
                CellSpec.Str(place.Prov),                          // 42. Tỉnh NLM
                CellSpec.Str("Quận 1"),                            // 43. Huyện NLM
                CellSpec.Str("CDC tỉnh"),                          // 44. Noi XNKĐ
                DateOrEmpty(deathReportDate),                      // 45. Ngay bao tu vong
                DateOrEmpty(deathDate),                            // 46. Ngay tu vong
                CellSpec.Str(hasXnnm ? "Có" : "Không"),            // 47. Đề nghị làm XNNM
                CellSpec.Str(hasXnnm ? "Có" : "Không"),            // 48. Đồng ý làm XNNM
                DateOrEmpty(xnnmDate),                             // 49. Ngay XNNM
                CellSpec.Str(rapidRes),                            // 50. Ket qua nhiem moi bang sinh pham nhanh
                DateOrEmpty(vlDate),                               // 51. Ngay lam XN TLVR
                CellSpec.Str(vlDate is not null ? "50" : ""),      // 52. Nong do virus
                CellSpec.Str(vlResult),                            // 53. KQXN TLVR
                CellSpec.Str(rita),                                // 54. RITA
                CellSpec.Str(artStatus),                           // 55. Trạng thái điều trị
                CellSpec.Str(hasArv ? "OPC Trung tâm" : ""),       // 56. Cơ sở điều trị
                DateOrEmpty(arvDate),                              // 57. Ngày ARV đầu tiên
                DateOrEmpty(regDate),                              // 58. Ngày đăng ký
                CellSpec.Str(hasArv ? "Mới" : ""),                 // 59. Loại đăng ký
                CellSpec.Str(hasArv ? "TLD" : ""),                 // 60. Phác đồ điều trị
                DateOrEmpty(arvEndDate),                           // 61. Ngày kết thúc điều trị
                CellSpec.Str(hasArv ? "Đã kết nối" : "Chưa kết nối"), // 62. Trang Thai Ket noi DLDT
                CellSpec.Str(status),                              // 63. Trang Thai NN
                CellSpec.Str("Đã xác minh"),                       // 64. Trạng thái xác minh
                CellSpec.Str(isSecondary ? $"IDQL{(i % 50) + 1:000000}" : ""), // 65. Ca phụ
                CellSpec.Num(dxDate.Year),                         // 66. Năm XNKĐ
                CellSpec.Num(dxDate.Year - birthYear),             // 67. Tuổi theo ngày XNKĐ
                CellSpec.Str("25-49"),                             // 68. Nhóm tuổi theo ngày XNKĐ
                CellSpec.Num(2026 - birthYear),                    // 69. Tuổi theo ngày hiện tại
                CellSpec.Str("25-49"),                             // 70. Nhóm tuổi theo ngày hiện tại
                CellSpec.Str("Đang quản lý"),                      // 71. Trạng thái quản lý
            ];

            Assert.Equal(71, row.Length);
            rows.Add(row);
        }

        var xlsx = ImportDateFormatTests.BuildXlsx(
            customNumFmts: [],
            xfNumFmtIds: [0, 14],
            headers: Query71Headers,
            rows: rows);

        var table = SpreadsheetImport.Read(xlsx, "hivinfo-query-71-2000.xlsx");
        Assert.Equal(71, table.Columns.Count);
        Assert.Equal(totalRows, table.Rows.Count);

        var today = new DateOnly(2026, 12, 17);
        var intake = CaseIntake.Prepare(table, new IntakeOptions(today, 2026));
        var map = intake.Map;

        // 1. Mọi trường trong bảng C02 đều nhận đúng cột của mẫu query 71 cột.
        Assert.Equal("IDQL", map.PatientCode);
        Assert.Equal("Tinh HT", map.Province);
        Assert.Equal("ID Tinh HT", map.ProvinceCode);
        Assert.Equal("Xa HT", map.Commune);
        Assert.Equal("ID Xa HT", map.CommuneCode);
        Assert.Equal("Hiện trạng cư trú hiện tại", map.ResCurrent);
        Assert.Equal("Hiện trạng cư trú thường trú", map.ResPermanent);
        Assert.Equal("Tinh TT", map.ProvincePermanent);
        Assert.Equal("Xa TT", map.CommunePermanent);
        Assert.Equal("Trang Thai NN", map.Status);
        Assert.Equal("Ngày ARV đầu tiên", map.Arv);
        Assert.Equal("Ngay lam XN TLVR", map.VlDate);
        Assert.Equal("KQXN TLVR", map.Vl);
        Assert.Equal("Ket qua nhiem moi bang sinh pham nhanh", map.RapidRecent);
        Assert.Equal("Ket qua nhiem moi bang sinh pham nhanh", map.RecentDone);
        Assert.Equal("RITA", map.Recent);
        Assert.Equal("RITA", map.RecentConclusion);
        Assert.Equal("Ngay chuyen quan ly", map.TransferSurveillanceDate);
        Assert.Equal("Ca phụ", map.CaseType);
        Assert.Equal("Số giấy tờ", map.Cccd);
        Assert.Equal("Tinh XNKĐ", map.ProvinceDx);
        Assert.Equal("Ngay nhap lieu", map.DataEntryDate);
        Assert.True(map.HasOwnDataEntryDate);
        Assert.Equal("Ngay XNNM", map.RecentTestDate);
        Assert.True(map.IsPrimaryIdCaseType);
        Assert.False(map.HasDedicatedCccd);

        // 2. Loại đúng 80 ca phụ (ghi mã ca chính trong cột "Ca phụ").
        Assert.Equal(secondaryCount, intake.SecondarySrcs.Count);
        Assert.Equal(totalRows - secondaryCount, intake.KeptRows.Count);

        // 3. 0 hồ sơ thiếu/sai ngày XNKĐ, 0 cảnh báo định dạng ngày.
        Assert.Equal(0, intake.RawRecords.Count(r => r.DxDate is null));
        Assert.Empty(intake.DateFormatWarnings);

        // 4. Tổng hợp dịch tễ & chất lượng: KPI "Đang điều trị ARV" > 0, 0 sai định dạng CCCD, có gộp trùng bước 1.
        var flags = new LogicFlags(table.Columns, map, today, 2026);
        var qa = new QualityAggregator(table.Columns, map, flags);
        var state = DuplicateState.From(intake);
        var filtered = new FilteredRecords(
            intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords, new CaseFilter(new Dictionary<string, IReadOnlySet<string>>()), new ReportPeriod(), intake.DefaultCutoff);
        var summary = AnalysisSummary.Compute(
            filtered,
            new EpiAggregator(table.Columns, map, instituteBuild: false),
            qa,
            state,
            intake.SecondarySrcs.Count,
            today,
            withBench: false);

        var kpi = summary.Kpi;
        Assert.Equal(0, kpi.MissingDx);
        Assert.True(kpi.OnArt > 0, $"KPI Đang điều trị ARV phải > 0, nhận được {kpi.OnArt}");
        Assert.True(summary.Quality.Dedup[0] >= cccdDupPairs - 2, $"Gộp trùng bước 1 theo Số giấy tờ phải hoạt động, nhận {summary.Quality.Dedup[0]}");
        Assert.Equal(0, summary.Quality.CccdInvalid);
        Assert.Equal(0, summary.Quality.CccdPresent);
        Assert.DoesNotContain(qa.ListItems(summary.Context, state), item => item.Id == "cccdInvalid");
    }
}
