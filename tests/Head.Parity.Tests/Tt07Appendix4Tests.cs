using Head.Domain.Tables;
using Head.Import;
using static Head.Parity.Tests.ImportDateFormatTests;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Tiers;

namespace Head.Parity.Tests;

/// <summary>
/// Kiểm thử phần tính Phụ lục 4 (Thông tư 07/2023/TT-BYT — <see cref="Tt07Appendix4"/>) trên bộ dữ liệu giả
/// 300 dòng đếm tay sẵn từng ô (Nam, Nữ, Tổng của I, II, III cho cả Quý và Năm), có UnknownDeath &gt; 0 và
/// UnknownSex &gt; 0, kiểm 4 đẳng thức bắt buộc Mục III theo Phương án A (#41), đổi từng tùy chọn Đ1–Đ6 và đầy đủ
/// các tình huống thiếu cột trả "Không đủ dữ liệu" (không trả 0).
/// </summary>
public sealed class Tt07Appendix4Tests
{
    [Theory]
    [InlineData("Non-recent", "Không ngoại tỉnh", false)]
    [InlineData("Not recent", "Không chuyển đi tỉnh khác", false)]
    [InlineData("Recent", "Ngoại tỉnh", true)]
    [InlineData("Nhiễm mới", "Đang tạm trú", true)]
    public void LECH29_Tt07_RecognizesPositiveConclusions(string rita, string htct, bool expected)
    {
        Assert.Equal((expected, expected),
            (Tt07Appendix4.IsRitaRecent(rita), Tt07Appendix4.IsOutOfProvinceByHtct(htct)));
    }

    private static readonly DateOnly ExportDate = new(2026, 12, 31);

    private static readonly Tier HcmProvince = new(
        TierIds.Province,
        new TierArea(ProvinceCode: "79", ProvinceName: "Thành phố Hồ Chí Minh"));

    private static readonly Tier BenNgheCommune = new(
        TierIds.Commune,
        new TierArea(ProvinceCode: "79", ProvinceName: "Thành phố Hồ Chí Minh", CommuneCode: "26740", CommuneName: "Phường Bến Nghé"));

    private static readonly Tier CentralTier = new(TierIds.Central, new TierArea());

    private static readonly Tier IphcmTier = new(
        TierIds.Institute,
        new TierArea(Institute: "IPHCM"),
        TierRegistry.FindInstitute("IPHCM"));

    private static readonly string[] FullHeaders =
    [
        "IDQL", "Họ tên", "Gioi tinh", "Nam sinh",
        "Tinh HT", "ID Tinh HT", "Xa HT", "ID Xa HT",
        "Tinh TT", "ID Tinh TT", "Xa TT", "ID Xa TT",
        "Tinh XNKĐ", "ID Tinh XNKĐ",
        "Hiện trạng cư trú hiện tại",
        "Ngay XNKD", "Ngay nhap lieu", "Ngay chuyen quan ly",
        "Trang Thai NN", "Ngay tu vong",
        "RITA", "Ngay XNNM",
        "Duong lay", "Doi tuong", "Ca phụ",
    ];

    /// <summary>
    /// Sinh đúng 300 hồ sơ giả định (12 nhóm G1–G12, không trùng lặp, không ca phụ) để đếm tay từng ô Nam/Nữ/Tổng.
    /// </summary>
    private static ImportedTable Build300RowTable(params string[] omitColumns)
    {
        var omit = new HashSet<string>(omitColumns, StringComparer.Ordinal);
        var rows = new List<Dictionary<string, string>>(300);
        var nextId = 1;

        void AddBatch(
            int male, int female, int unknownSex,
            string dx = "2023-05-10",
            string? entry = null,
            string? transfer = null,
            string prov = "Thành phố Hồ Chí Minh",
            string provCode = "79",
            string comm = "Phường Bến Nghé",
            string commCode = "26740",
            string permProv = "Thành phố Hồ Chí Minh",
            string permProvCode = "79",
            string permComm = "Phường Bến Nghé",
            string permCommCode = "26740",
            string dxProv = "Thành phố Hồ Chí Minh",
            string dxProvCode = "79",
            string htct = "Đang ở tại địa phương",
            string status = "Còn sống",
            string death = "",
            string rita = "",
            string recentDate = "")
        {
            var sexSeq = Enumerable.Repeat("Nam", male)
                .Concat(Enumerable.Repeat("Nữ", female))
                .Concat(Enumerable.Repeat("Không rõ", unknownSex));
            foreach (var sex in sexSeq)
            {
                var id = $"IDQL{nextId++:000}";
                rows.Add(new Dictionary<string, string>(StringComparer.Ordinal)
                {
                    ["IDQL"] = id,
                    ["Họ tên"] = $"Ca thử {id}",
                    ["Gioi tinh"] = sex,
                    ["Nam sinh"] = "1990",
                    ["Tinh HT"] = prov,
                    ["ID Tinh HT"] = provCode,
                    ["Xa HT"] = comm,
                    ["ID Xa HT"] = commCode,
                    ["Tinh TT"] = permProv,
                    ["ID Tinh TT"] = permProvCode,
                    ["Xa TT"] = permComm,
                    ["ID Xa TT"] = permCommCode,
                    ["Tinh XNKĐ"] = dxProv,
                    ["ID Tinh XNKĐ"] = dxProvCode,
                    ["Hiện trạng cư trú hiện tại"] = htct,
                    ["Ngay XNKD"] = dx,
                    ["Ngay nhap lieu"] = entry ?? dx,
                    ["Ngay chuyen quan ly"] = transfer ?? dx,
                    ["Trang Thai NN"] = status,
                    ["Ngay tu vong"] = death,
                    ["RITA"] = rita,
                    ["Ngay XNNM"] = recentDate,
                    ["Duong lay"] = "Tình dục",
                    ["Doi tuong"] = "Khác",
                    ["Ca phụ"] = "",
                });
            }
        }

        // G1 (40: 22/18/0) — Lịch sử còn sống tại HCM (Bến Nghé)
        AddBatch(22, 18, 0, dx: "2023-05-10", entry: "2023-05-12", transfer: "2023-05-15");

        // G2 (25: 15/10/0) — Lịch sử tử vong 2024
        AddBatch(15, 10, 0, dx: "2022-03-15", entry: "2022-03-20", transfer: "2022-03-25", status: "Tử vong", death: "2024-08-10");

        // G3 (30: 18/12/0) — XNKĐ 2024, tử vong Q4/2026 (còn sống ở Q3/2026, tử vong ở Năm 2026)
        AddBatch(18, 12, 0, dx: "2024-06-01", entry: "2024-06-05", transfer: "2024-06-10", status: "Tử vong", death: "2026-11-15");

        // G4 (15: 9/6/0) — Tử vong không rõ ngày (UnknownDeath = 15): 9 trống + 6 sai định dạng
        AddBatch(5, 4, 0, dx: "2023-09-01", entry: "2023-09-02", transfer: "2023-09-03", status: "Tử vong", death: "");
        AddBatch(4, 2, 0, dx: "2023-09-01", entry: "2023-09-02", transfer: "2023-09-03", status: "Tử vong", death: "không rõ ngày");

        // G5 (30: 18/11/1) — Q1/2026
        AddBatch(3, 2, 0, dx: "2026-02-10", entry: "2026-02-12", transfer: "2026-02-14", rita: "Nhiễm mới", recentDate: "2026-02-20"); // G5a (5 RITA+)
        AddBatch(4, 3, 0, dx: "2026-02-10", entry: "2026-02-12", transfer: "2026-02-14"); // G5a (7 còn lại)
        AddBatch(5, 3, 0, dx: "2026-02-10", entry: "2026-02-12", transfer: "2026-02-14", permProv: "Tỉnh Bình Dương", permProvCode: "74", permComm: "Phường Phú Cường", permCommCode: "25942", htct: "Tạm trú"); // G5b
        AddBatch(4, 2, 0, dx: "2026-02-10", entry: "2026-02-12", transfer: "2026-02-14", dxProv: "Tỉnh Long An", dxProvCode: "80"); // G5c
        AddBatch(2, 1, 1, dx: "2026-02-10", entry: "2026-02-12", transfer: "2026-02-14", htct: "Ngoại tỉnh", status: "Tử vong", death: "2026-03-20"); // G5d

        // G6 (20: 12/8/0) — Q2/2026 (gồm ca nhảy sang Q3 theo Đ1=entry, Đ1=transfer, Đ3=recentTestDate)
        AddBatch(3, 1, 0, dx: "2026-05-15", entry: "2026-05-18", transfer: "2026-05-20", status: "Tử vong", death: "2026-06-20"); // G6a TV Q2
        AddBatch(2, 2, 0, dx: "2026-05-15", entry: "2026-05-18", transfer: "2026-05-20", rita: "Nhiễm lâu", recentDate: "2026-05-25"); // G6a RITA-
        AddBatch(4, 2, 0, dx: "2026-06-25", entry: "2026-07-05", transfer: "2026-06-28"); // G6b (Entry Q3)
        AddBatch(3, 3, 0, dx: "2026-06-28", entry: "2026-06-29", transfer: "2026-07-10", rita: "Nhiễm mới", recentDate: "2026-07-08"); // G6c (Transfer Q3 & XNNM Q3)

        // G7 (40: 23/14/3) — Q3/2026
        AddBatch(3, 0, 0, dx: "2026-07-20", entry: "2026-07-22", transfer: "2026-07-25", status: "Tử vong", death: "2026-08-15"); // G7a TV Q3
        AddBatch(2, 2, 1, dx: "2026-07-20", entry: "2026-07-22", transfer: "2026-07-25", rita: "Nhiễm mới", recentDate: "2026-08-01"); // G7a RITA+ XNNM Q3
        AddBatch(2, 2, 0, dx: "2026-07-20", entry: "2026-07-22", transfer: "2026-07-25", rita: "Nhiễm mới", recentDate: "2026-10-05"); // G7a RITA+ XNNM Q4
        AddBatch(3, 1, 0, dx: "2026-08-10", entry: "2026-08-12", transfer: "2026-08-15", comm: "Phường Bến Thành", commCode: "26743", permProv: "Tỉnh Long An", permProvCode: "80", permComm: "Phường 1", permCommCode: "27688"); // G7b-LA
        AddBatch(2, 2, 0, dx: "2026-08-10", entry: "2026-08-12", transfer: "2026-08-15", comm: "Phường Bến Thành", commCode: "26743", permComm: "Phường Bến Thành", permCommCode: "26743", dxProv: "Thành phố Cần Thơ", dxProvCode: "92", htct: "Đi làm ăn xa"); // G7b-CT
        AddBatch(1, 0, 1, dx: "2026-08-10", entry: "2026-08-12", transfer: "2026-08-15", comm: "Phường Bến Thành", commCode: "26743", permProv: "", permProvCode: "", permComm: "", permCommCode: "", htct: "Chuyển đi tỉnh khác"); // G7b-blankPerm
        AddBatch(6, 3, 1, dx: "2026-09-25", entry: "2026-10-05", transfer: "2026-09-28", permProv: "Tỉnh Tây Ninh", permProvCode: "72", permComm: "Phường 1", permCommCode: "25456", dxProv: "Tỉnh Bình Dương", dxProvCode: "74", htct: "Không tạm trú"); // G7c (Entry Q4, Không tạm trú -> false)
        AddBatch(4, 4, 0, dx: "2026-09-20", entry: "2026-09-22", transfer: "2026-10-10", htct: "Người ngoại tỉnh"); // G7d (Transfer Q4, Người ngoại tỉnh -> true)

        // G8 (30: 16/12/2) — Q4/2026
        AddBatch(2, 2, 0, dx: "2026-10-20", entry: "2026-10-22", transfer: "2026-10-25", status: "Tử vong", death: "2026-12-01");
        AddBatch(4, 2, 0, dx: "2026-10-20", entry: "2026-10-22", transfer: "2026-10-25", rita: "Nhiễm mới", recentDate: "2026-10-25");
        AddBatch(3, 2, 0, dx: "2026-10-20", entry: "2026-10-22", transfer: "2026-10-25", permProv: "Tỉnh Tiền Giang", permProvCode: "82", permComm: "Phường 1", permCommCode: "28246", htct: "Tạm trú");
        AddBatch(7, 6, 2, dx: "2026-10-20", entry: "2026-10-22", transfer: "2026-10-25");

        // G9 (15: 8/6/1) — XNKĐ 2021, tử vong Q3/2026
        AddBatch(8, 6, 1, dx: "2021-04-10", entry: "2021-04-12", transfer: "2021-04-15", status: "Tử vong", death: "2026-08-25");

        // G10 (15: 8/7/0) — Thiếu Ngày XNKĐ (LifeState.Out)
        AddBatch(8, 7, 0, dx: "", entry: "", transfer: "");

        // G11 (20: 11/8/1) — HT=Đồng Nai, TT=HCM (Phường Bến Nghé), XNKĐ=Đồng Nai (kiểm Đ5=Thường trú)
        AddBatch(8, 6, 1, dx: "2024-02-15", entry: "2024-02-18", transfer: "2024-02-20",
            prov: "Tỉnh Đồng Nai", provCode: "75", comm: "Phường Trảng Dài", commCode: "26000",
            permProv: "Thành phố Hồ Chí Minh", permProvCode: "79", permComm: "Phường Bến Nghé", permCommCode: "26740",
            dxProv: "Tỉnh Đồng Nai", dxProvCode: "75");
        AddBatch(3, 2, 0, dx: "2024-02-15", entry: "2024-02-18", transfer: "2024-02-20",
            prov: "Tỉnh Đồng Nai", provCode: "75", comm: "Phường Trảng Dài", commCode: "26000",
            permProv: "Thành phố Hồ Chí Minh", permProvCode: "79", permComm: "Phường Bến Nghé", permCommCode: "26740",
            dxProv: "Tỉnh Đồng Nai", dxProvCode: "75", status: "Tử vong", death: "2025-10-01");

        // G12 (20: 12/7/1) — HT=Bình Dương, TT=Bình Dương, XNKĐ=HCM (kiểm Đ5=Nơi XNKĐ)
        AddBatch(7, 4, 1, dx: "2026-08-05", entry: "2026-08-06", transfer: "2026-08-07",
            prov: "Tỉnh Bình Dương", provCode: "74", comm: "Phường Phú Cường", commCode: "25942",
            permProv: "Tỉnh Bình Dương", permProvCode: "74", permComm: "Phường Phú Cường", permCommCode: "25942",
            dxProv: "Thành phố Hồ Chí Minh", dxProvCode: "79");
        AddBatch(5, 3, 0, dx: "2023-03-10", entry: "2023-03-12", transfer: "2023-03-14",
            prov: "Tỉnh Bình Dương", provCode: "74", comm: "Phường Phú Cường", commCode: "25942",
            permProv: "Tỉnh Bình Dương", permProvCode: "74", permComm: "Phường Phú Cường", permCommCode: "25942",
            dxProv: "Thành phố Hồ Chí Minh", dxProvCode: "79", status: "Tử vong", death: "2026-08-20");

        Assert.Equal(300, rows.Count);

        var cols = FullHeaders.Where(h => !omit.Contains(h)).ToArray();
        var imported = rows.Select(r => new ImportedRow(cols.Select(c => (string?)r[c]).ToArray(), null)).ToArray();
        return new ImportedTable("TT07", cols, imported);
    }

    private static IntakeResult Prepare(params string[] omitColumns)
    {
        var table = Build300RowTable(omitColumns);
        var intake = CaseIntake.Prepare(table, new IntakeOptions(ExportDate, 2026));
        Assert.Equal(300, intake.RawRecords.Count);
        Assert.Equal(300, intake.DedupedRecords.Count);
        return intake;
    }

    private static AnalysisSummary ComputeSummary(IntakeResult intake, Tier tier, DateOnly cutoff)
    {
        var period = new ReportPeriod(2020, cutoff.Year, 1, 12);
        var filtered = new FilteredRecords(
            intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords,
            CaseFilter.All, period, cutoff, r => TierScope.InScope(r, tier));
        var flags = new LogicFlags(intake.Columns, intake.Map, ExportDate, 2026);
        var epi = new EpiAggregator(intake.Columns, intake.Map, instituteBuild: false);
        var quality = new QualityAggregator(intake.Columns, intake.Map, flags);
        return AnalysisSummary.Compute(filtered, epi, quality, DuplicateState.From(intake), intake.SecondaryRecords.Count, ExportDate, withBench: false);
    }

    private static void AssertRow(Tt07Row row, int male, int female, int total, int? unknownSex = null)
    {
        Assert.True(row.Available, $"Dòng {row.Id} ({row.Label}) phải đủ dữ liệu nhưng thiếu: {string.Join(", ", row.MissingColumns)}");
        Assert.False(row.AllMissing);
        Assert.Empty(row.MissingColumns);
        Assert.Equal(male, row.Male);
        Assert.Equal(female, row.Female);
        Assert.Equal(total, row.Total);
        if (unknownSex is { } u)
        {
            Assert.Equal(u, row.UnknownSex);
        }
    }

    private static void AssertRowMissing(Tt07Row row, params string[] expectedMissing)
    {
        Assert.False(row.Available);
        Assert.True(row.AllMissing);
        Assert.Null(row.Male);
        Assert.Null(row.Female);
        Assert.Null(row.Total);
        foreach (var col in expectedMissing)
        {
            Assert.Contains(col, row.MissingColumns);
        }
    }

    [Fact]
    public void C11_QuarterReport_DefaultOptions_MatchesHandCountedCells_And_FourKpiEquations()
    {
        var intake = Prepare();
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        var res = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff);

        Assert.True(res.ScopeAvailable);
        Assert.Empty(res.ScopeMissingColumns);
        Assert.Equal(cutoff, res.EffectiveCutoff);
        Assert.Equal(15, res.UnknownDeathCount);
        Assert.NotNull(res.SectionI);
        Assert.Equal(3, res.Sections.Count);

        // Mục I — Trong quý 3/2026 (2026-07-01 .. 2026-09-30)
        AssertRow(res.SectionI!.Row("I.1"), 23, 14, 40, unknownSex: 3);
        AssertRow(res.SectionI.Row("I.1a"), 11, 6, 18, unknownSex: 1);
        AssertRow(res.SectionI.Row("I.2"), 4, 4, 9, unknownSex: 1);
        AssertRow(res.SectionI.Row("I.3"), 11, 6, 18, unknownSex: 1);

        // Mục II — Từ 01/01/2026 đến 30/09/2026
        AssertRow(res.SectionII.Row("II.1"), 53, 33, 90, unknownSex: 4);
        AssertRow(res.SectionII.Row("II.1a"), 20, 11, 32, unknownSex: 1);
        AssertRow(res.SectionII.Row("II.2"), 10, 9, 20, unknownSex: 1);
        AssertRow(res.SectionII.Row("II.3"), 16, 8, 26, unknownSex: 2);

        // Mục III — Đến cuối kỳ (30/09/2026)
        AssertRow(res.SectionIII.Row("III.1"), 125, 85, 215, unknownSex: 5);
        AssertRow(res.SectionIII.Row("III.2"), 85, 61, 149, unknownSex: 3);
        AssertRow(res.SectionIII.Row("III.3"), 40, 24, 66, unknownSex: 2);

        // 4 đẳng thức bắt buộc (#41 Phương án A) với màn Tình hình dịch ở cùng ngày chốt
        var summary = ComputeSummary(intake, HcmProvince, cutoff);
        Assert.True(summary.Epi.UnknownDeath > 0);
        Assert.Equal(15, summary.Epi.UnknownDeath);
        Assert.Equal(summary.Kpi.Total, res.SectionIII.Row("III.1").Total);
        Assert.Equal(summary.Kpi.Alive, res.SectionIII.Row("III.2").Total);
        Assert.Equal(summary.Kpi.Dead + summary.Epi.UnknownDeath, res.SectionIII.Row("III.3").Total);
        Assert.Equal(res.SectionIII.Row("III.1").Total, res.SectionIII.Row("III.2").Total + res.SectionIII.Row("III.3").Total);

        // Chặn trần effectiveCutoff = min(periodEnd, cutoff): ngày chốt 31/12/2026 nhưng hỏi Q3/2026 vẫn chốt tại 30/09/2026.
        var clamped = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, new DateOnly(2026, 12, 31));
        Assert.Equal(new DateOnly(2026, 9, 30), clamped.EffectiveCutoff);
        AssertRow(clamped.SectionIII.Row("III.1"), 125, 85, 215);
        AssertRow(clamped.SectionIII.Row("III.2"), 85, 61, 149);
        AssertRow(clamped.SectionIII.Row("III.3"), 40, 24, 66);

        // Ghi chú có đủ thông tin giới tính không rõ và tử vong không rõ ngày.
        Assert.Contains(res.Notes, n => n.Contains("Giới tính không rõ", StringComparison.Ordinal));
        Assert.Contains(res.Notes, n => n.Contains("15 ca tử vong không rõ ngày", StringComparison.Ordinal));
    }

    [Fact]
    public void C11_YearReport_OmitsSectionI_MatchesHandCountedCells_And_FourKpiEquations()
    {
        var intake = Prepare();
        var cutoff = new DateOnly(2026, 12, 31);
        var yearPeriod = Tt07Period.ForYear(2026);

        var res = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, yearPeriod, cutoff);

        Assert.Null(res.SectionI);
        Assert.Equal(2, res.Sections.Count);
        Assert.Equal(cutoff, res.EffectiveCutoff);

        // Mục II — Cả năm 2026
        AssertRow(res.SectionII.Row("II.1"), 69, 45, 120, unknownSex: 6);
        AssertRow(res.SectionII.Row("II.1a"), 23, 13, 37, unknownSex: 1);
        AssertRow(res.SectionII.Row("II.2"), 14, 11, 26, unknownSex: 1);
        AssertRow(res.SectionII.Row("II.3"), 36, 22, 60, unknownSex: 2);

        // Mục III — Đến 31/12/2026
        AssertRow(res.SectionIII.Row("III.1"), 141, 97, 245, unknownSex: 7);
        AssertRow(res.SectionIII.Row("III.2"), 81, 59, 145, unknownSex: 5);
        AssertRow(res.SectionIII.Row("III.3"), 60, 38, 100, unknownSex: 2);

        // 4 đẳng thức bắt buộc (#41) ở mốc cuối năm
        var summary = ComputeSummary(intake, HcmProvince, cutoff);
        Assert.Equal(summary.Kpi.Total, res.SectionIII.Row("III.1").Total);
        Assert.Equal(summary.Kpi.Alive, res.SectionIII.Row("III.2").Total);
        Assert.Equal(summary.Kpi.Dead + summary.Epi.UnknownDeath, res.SectionIII.Row("III.3").Total);
        Assert.Equal(res.SectionIII.Row("III.1").Total, res.SectionIII.Row("III.2").Total + res.SectionIII.Row("III.3").Total);

        // Quý 1/2026: Mục I và Mục II có cùng khoảng [01/01..31/03] nên bằng hệt nhau từng ô.
        var q1 = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, Tt07Period.ForQuarter(2026, 1), cutoff);
        Assert.NotNull(q1.SectionI);
        for (var idx = 0; idx < q1.SectionI!.Rows.Count; idx++)
        {
            Assert.Equal(q1.SectionI.Rows[idx].Male, q1.SectionII.Rows[idx].Male);
            Assert.Equal(q1.SectionI.Rows[idx].Female, q1.SectionII.Rows[idx].Female);
            Assert.Equal(q1.SectionI.Rows[idx].Total, q1.SectionII.Rows[idx].Total);
        }
    }

    [Fact]
    public void C11_OptionD1_DetectionDate_ChangesNewCasesAndOutOfProvinceOnly()
    {
        var intake = Prepare();
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        // Đ1 = Ngày nhập liệu: G6b (+6) vào Q3, G7c (-10) rời Q3 và rời YTD
        var byEntry = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { DetectionDate = Tt07DetectionDate.DataEntryDate });
        AssertRow(byEntry.SectionI!.Row("I.1"), 21, 13, 36, unknownSex: 2);
        AssertRow(byEntry.SectionI.Row("I.1a"), 5, 3, 8, unknownSex: 0);
        AssertRow(byEntry.SectionII.Row("II.1"), 47, 30, 80, unknownSex: 3);
        AssertRow(byEntry.SectionII.Row("II.1a"), 14, 8, 22, unknownSex: 0);
        // Các chỉ tiêu không phụ thuộc Đ1 giữ nguyên
        AssertRow(byEntry.SectionI.Row("I.2"), 4, 4, 9);
        AssertRow(byEntry.SectionI.Row("I.3"), 11, 6, 18);
        AssertRow(byEntry.SectionIII.Row("III.1"), 125, 85, 215);

        // Đ1 = Ngày chuyển GSCB: G6c (+6) vào Q3, G7d (-8) rời Q3 và rời YTD
        var byTransfer = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { DetectionDate = Tt07DetectionDate.TransferSurveillanceDate });
        AssertRow(byTransfer.SectionI!.Row("I.1"), 22, 13, 38, unknownSex: 3);
        AssertRow(byTransfer.SectionI.Row("I.1a"), 11, 6, 18, unknownSex: 1);
        AssertRow(byTransfer.SectionII.Row("II.1"), 49, 29, 82, unknownSex: 4);
        AssertRow(byTransfer.SectionII.Row("II.1a"), 20, 11, 32, unknownSex: 1);
    }

    [Fact]
    public void C11_OptionD2_OutOfProvince_ChangesOutOfProvinceRowsOnly_And_HandlesBlankAndHtct()
    {
        var intake = Prepare();
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        // Đ2 = Tỉnh hiện tại khác tỉnh thường trú (tỉnh trống trả false)
        var curVsPerm = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { OutOfProvince = Tt07OutOfProvince.CurrentVsPermanent });
        AssertRow(curVsPerm.SectionI!.Row("I.1"), 23, 14, 40);
        AssertRow(curVsPerm.SectionI.Row("I.1a"), 9, 4, 14, unknownSex: 1);
        AssertRow(curVsPerm.SectionII.Row("II.1"), 53, 33, 90);
        AssertRow(curVsPerm.SectionII.Row("II.1a"), 14, 7, 22, unknownSex: 1);

        // Đ2 = Theo HTCT ("Ngoại tỉnh", "Người ngoại tỉnh", "Chuyển đi tỉnh khác", "Tạm trú" -> true; "Không tạm trú", "Đi làm ăn xa" -> false)
        var byHtct = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { OutOfProvince = Tt07OutOfProvince.ResidenceStatus });
        AssertRow(byHtct.SectionI!.Row("I.1"), 23, 14, 40);
        AssertRow(byHtct.SectionI.Row("I.1a"), 5, 4, 10, unknownSex: 1);
        AssertRow(byHtct.SectionII.Row("II.1"), 53, 33, 90);
        AssertRow(byHtct.SectionII.Row("II.1a"), 12, 8, 22, unknownSex: 2);

        // Kiểm trực tiếp các quy tắc tỉnh trống / Không rõ và 15 giá trị HTCT
        Assert.False(Tt07Appendix4.CompareProvincesDifferent("", "", "Thành phố Hồ Chí Minh", "79"));
        Assert.False(Tt07Appendix4.CompareProvincesDifferent("Không rõ", "", "Thành phố Hồ Chí Minh", "79"));
        Assert.False(Tt07Appendix4.CompareProvincesDifferent("Thành phố Hồ Chí Minh", "79", "TP. Hồ Chí Minh", "79"));
        Assert.True(Tt07Appendix4.CompareProvincesDifferent("Tỉnh Bình Dương", "74", "Thành phố Hồ Chí Minh", "79"));

        foreach (var yes in new[] { "Ngoại tỉnh", "Người ngoại tỉnh", "Chuyển tỉnh khác", "Chuyển đi tỉnh khác", "Tỉnh khác", "Tạm trú", "Đang tạm trú" })
        {
            Assert.True(Tt07Appendix4.IsOutOfProvinceByHtct(yes), $"HTCT \"{yes}\" phải là ngoại tỉnh");
        }

        foreach (var no in new[]
        {
            "Đang ở tại địa phương", "Có thực tế tại địa phương", "Có mặt tại địa phương",
            "Đang điều trị không yêu cầu rà soát", "Đang điều trị tại địa phương",
            "Đi làm ăn xa", "Đi trại", "Không có thực tế tại địa phương", "Không tìm thấy", "Mất dấu",
            "Không tạm trú", "", "Không rõ", "Chưa rõ", "Không xác định", "N/A",
        })
        {
            Assert.False(Tt07Appendix4.IsOutOfProvinceByHtct(no), $"HTCT \"{no}\" không được tính là ngoại tỉnh");
        }
    }

    [Fact]
    public void C11_OptionD3_RecentDate_ChangesRecentRowsOnly_And_ExpandsRecentTestDateNamesWithoutChangingEntries()
    {
        var intake = Prepare();
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        // Đ3 = Theo ngày XNNM: G6c (+6, XNNM=Jul 8) vào Q3; G7a-4ca (-4, XNNM=Oct 5 > cutoff) rời Q3 & YTD
        var byRecentDate = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { RecentDate = Tt07RecentDate.RecentTestDate });
        AssertRow(byRecentDate.SectionI!.Row("I.2"), 5, 5, 11, unknownSex: 1);
        AssertRow(byRecentDate.SectionII.Row("II.2"), 8, 7, 16, unknownSex: 1);
        // Phát hiện mới & Tử vong giữ nguyên
        AssertRow(byRecentDate.SectionI.Row("I.1"), 23, 14, 40);
        AssertRow(byRecentDate.SectionI.Row("I.3"), 11, 6, 18);

        // Kiểm khớp RITA (chặn phủ định)
        Assert.True(Tt07Appendix4.IsRitaRecent("Nhiễm mới"));
        Assert.True(Tt07Appendix4.IsRitaRecent("Recent"));
        Assert.False(Tt07Appendix4.IsRitaRecent("Nhiễm lâu"));
        Assert.False(Tt07Appendix4.IsRitaRecent("Không nhiễm mới"));
        Assert.False(Tt07Appendix4.IsRitaRecent("Chưa nhiễm mới"));
        Assert.False(Tt07Appendix4.IsRitaRecent("Không rõ"));

        // Mở rộng ColumnMap.RecentTestDateNames nhận đủ biến thể nhưng KHÔNG thêm khóa vào Entries()
        foreach (var header in new[] { "Ngày XNNM", "Ngay XNNM", "Ngày làm XNNM", "Ngay lam XNNM", "Ngày xét nghiệm nhiễm mới", "Ngay xet nghiem nhiem moi" })
        {
            var m = ColumnMap.Detect([header]);
            Assert.Equal(header, m.RecentTestDate);
            Assert.DoesNotContain(m.Entries(), e => e.Key == "recentTestDate");
        }
    }

    [Fact]
    public void C11_OptionD4_UnknownDeath_ExcludeChangesOnlySection3Dead()
    {
        var intake = Prepare();
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);
        var summary = ComputeSummary(intake, HcmProvince, cutoff);

        var excluded = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { UnknownDeath = Tt07UnknownDeath.Exclude });

        // Chỉ III.3 đổi từ 66 (51 + 15) xuống 51 (= Kpi.Dead); III.1, III.2, Mục I, II giữ nguyên.
        Assert.Equal(15, excluded.UnknownDeathCount);
        AssertRow(excluded.SectionIII.Row("III.1"), 125, 85, 215);
        AssertRow(excluded.SectionIII.Row("III.2"), 85, 61, 149);
        AssertRow(excluded.SectionIII.Row("III.3"), 31, 18, 51, unknownSex: 2);
        Assert.Equal(summary.Kpi.Dead, excluded.SectionIII.Row("III.3").Total);
        AssertRow(excluded.SectionI!.Row("I.3"), 11, 6, 18);
        AssertRow(excluded.SectionII.Row("II.3"), 16, 8, 26);
    }

    [Fact]
    public void C11_OptionD5_Scope_PermanentAndDiagnosisPlace_AtProvinceAndCommune()
    {
        var intake = Prepare();
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        // 1. TINH + Thường trú: bỏ G5b(8), G7b-LA(4), G7b-blank(2), G7c(10); thêm G11(20)
        var perm = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { Scope = Tt07Scope.Permanent });
        Assert.True(perm.ScopeAvailable);
        AssertRow(perm.SectionI!.Row("I.1"), 13, 10, 24, unknownSex: 1);
        AssertRow(perm.SectionI.Row("I.1a"), 2, 2, 4, unknownSex: 0);
        AssertRow(perm.SectionIII.Row("III.1"), 121, 86, 211, unknownSex: 4);
        AssertRow(perm.SectionIII.Row("III.2"), 78, 60, 140, unknownSex: 2);
        AssertRow(perm.SectionIII.Row("III.3"), 43, 26, 71, unknownSex: 2);

        // 2. TINH + Nơi XNKĐ: bỏ G5c(6), G7b-CT(4), G7c(10); thêm G12(20: 12 Q3 mới + 8 TV Q3)
        var dxPlace = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { Scope = Tt07Scope.DiagnosisPlace });
        Assert.True(dxPlace.ScopeAvailable);
        AssertRow(dxPlace.SectionI!.Row("I.1"), 22, 13, 38, unknownSex: 3);
        AssertRow(dxPlace.SectionI.Row("I.1a"), 10, 5, 16, unknownSex: 1);
        AssertRow(dxPlace.SectionI.Row("I.3"), 16, 9, 26, unknownSex: 1);
        AssertRow(dxPlace.SectionIII.Row("III.1"), 125, 85, 215, unknownSex: 5);
        AssertRow(dxPlace.SectionIII.Row("III.2"), 80, 58, 141, unknownSex: 3);
        AssertRow(dxPlace.SectionIII.Row("III.3"), 45, 27, 74, unknownSex: 2);

        // 3. XA = Phường Bến Nghé: Địa bàn hiện tại khớp 4 đẳng thức KPI tuyến xã; Thường trú thêm G11(20)
        var xaCur = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, BenNgheCommune, CaseFilter.All, period, cutoff);
        var xaSummary = ComputeSummary(intake, BenNgheCommune, cutoff);
        Assert.Equal(205, xaCur.SectionIII.Row("III.1").Total);
        Assert.Equal(xaSummary.Kpi.Total, xaCur.SectionIII.Row("III.1").Total);
        Assert.Equal(xaSummary.Kpi.Alive, xaCur.SectionIII.Row("III.2").Total);
        Assert.Equal(xaSummary.Kpi.Dead + xaSummary.Epi.UnknownDeath, xaCur.SectionIII.Row("III.3").Total);

        var xaPerm = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, BenNgheCommune, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { Scope = Tt07Scope.Permanent });
        Assert.True(xaPerm.ScopeAvailable);
        Assert.Equal(207, xaPerm.SectionIII.Row("III.1").Total);

        // 4. XA + Nơi XNKĐ: không có cột xã nơi XNKĐ -> toàn bộ các ô trả "Không đủ dữ liệu"
        var xaDx = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, BenNgheCommune, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { Scope = Tt07Scope.DiagnosisPlace });
        Assert.False(xaDx.ScopeAvailable);
        Assert.Contains("Xã/Phường nơi XNKĐ", xaDx.ScopeMissingColumns);
        foreach (var sec in xaDx.Sections)
        {
            foreach (var row in sec.Rows)
            {
                AssertRowMissing(row, "Xã/Phường nơi XNKĐ");
            }
        }
    }

    [Theory]
    [InlineData(Tt07Scope.Permanent, true)]
    [InlineData(Tt07Scope.DiagnosisPlace, true)]
    [InlineData(Tt07Scope.Permanent, false)]
    [InlineData(Tt07Scope.DiagnosisPlace, false)]
    public void LECH23_AlternateScopeFiltersUseTheSelectedArea(Tt07Scope scope, bool hasCommuneColumn)
    {
        const string province = "Thành phố Hồ Chí Minh";
        const string region = "KV Bình Dương";
        var headers = new List<string>
        {
            "Tinh HT", "Xa HT", "Ngay XNKD", "Tinh TT", "ID Tinh TT", "Tinh XNKĐ", "ID Tinh XNKĐ",
        };
        if (hasCommuneColumn)
        {
            headers.AddRange(["ID Xa TT", "ID Xa XNKĐ"]);
        }

        CellSpec[] Row(string name, string code, string commune, int day)
        {
            var cells = new List<CellSpec>
            {
                CellSpec.Str(province), CellSpec.Str("Phường Bà Rịa"), CellSpec.Str($"2026-03-{day:00}"),
                CellSpec.Str(name), CellSpec.Str(code), CellSpec.Str(name), CellSpec.Str(code),
            };
            if (hasCommuneColumn)
            {
                cells.AddRange([CellSpec.Str(commune), CellSpec.Str(commune)]);
            }
            return cells.ToArray();
        }

        var xlsx = BuildXlsx([], [0], headers, [
            Row(province, "79", "25975", 17), // KV Bình Dương
            Row("", "79", "25975", 18),       // KV Bình Dương, chỉ có mã tỉnh
            Row(province, "79", "26560", 19), // KV Bà Rịa - Vũng Tàu
            Row("", "", "", 20),             // Không rõ tỉnh
        ]);
        var intake = CaseIntake.Prepare(SpreadsheetImport.Read(xlsx, "khu-vuc-gia.xlsx"),
            new IntakeOptions(ExportDate, 2026));

        Tt07Result Report(string key, string value) => Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, CentralTier,
            new CaseFilter(new Dictionary<string, IReadOnlySet<string>>
            {
                [key] = new HashSet<string>(StringComparer.Ordinal) { value },
            }),
            Tt07Period.ForQuarter(2026, 1), new DateOnly(2026, 3, 31),
            Tt07Options.Default with { Scope = scope });

        var byRegion = Report(FilterKeys.Region, region);
        Assert.Equal(hasCommuneColumn, byRegion.ScopeAvailable);
        Assert.Equal(hasCommuneColumn ? (int?)2 : null, byRegion.SectionIII.Row("III.1").Total);
        Assert.Equal(3, Report(FilterKeys.Province, province).SectionIII.Row("III.1").Total);
        Assert.Equal(1, Report(FilterKeys.Province, "Không rõ").SectionIII.Row("III.1").Total);
    }

    [Fact]
    public void C11_OptionD6_UnknownSex_ExcludeFromTotal_ChangesOnlyTotals()
    {
        var intake = Prepare();
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        var ex = Tt07Appendix4.Compute(
            intake.DedupedRecords, intake.Columns, intake.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { UnknownSex = Tt07UnknownSex.ExcludeFromTotal });

        AssertRow(ex.SectionI!.Row("I.1"), 23, 14, 37, unknownSex: 3);
        AssertRow(ex.SectionI.Row("I.1a"), 11, 6, 17, unknownSex: 1);
        AssertRow(ex.SectionI.Row("I.2"), 4, 4, 8, unknownSex: 1);
        AssertRow(ex.SectionI.Row("I.3"), 11, 6, 17, unknownSex: 1);
        AssertRow(ex.SectionII.Row("II.1"), 53, 33, 86, unknownSex: 4);
        AssertRow(ex.SectionII.Row("II.1a"), 20, 11, 31, unknownSex: 1);
        AssertRow(ex.SectionII.Row("II.2"), 10, 9, 19, unknownSex: 1);
        AssertRow(ex.SectionII.Row("II.3"), 16, 8, 24, unknownSex: 2);
        AssertRow(ex.SectionIII.Row("III.1"), 125, 85, 210, unknownSex: 5);
        AssertRow(ex.SectionIII.Row("III.2"), 85, 61, 146, unknownSex: 3);
        AssertRow(ex.SectionIII.Row("III.3"), 40, 24, 64, unknownSex: 2);
    }

    [Fact]
    public void C11_MissingColumns_ReturnInsufficientData_NeverZero_WithExactIsolation()
    {
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        // 1. Thiếu cột Tinh XNKĐ (như mẫu chuẩn 29 cột):
        //    - Đ2 mặc định: CHỈ dòng "trong đó ngoại tỉnh" (I.1a, II.1a) thiếu; các chỉ tiêu khác vẫn tính đủ số.
        //    - Đ5 = Nơi XNKĐ ở TINH hoặc VIEN: toàn bộ bảng "Không đủ dữ liệu"; ở TW vẫn tính bình thường.
        var noProvDx = Prepare("Tinh XNKĐ", "ID Tinh XNKĐ");
        var resNoProvDx = Tt07Appendix4.Compute(noProvDx.DedupedRecords, noProvDx.Columns, noProvDx.Map, HcmProvince, CaseFilter.All, period, cutoff);
        AssertRow(resNoProvDx.SectionI!.Row("I.1"), 23, 14, 40);
        AssertRowMissing(resNoProvDx.SectionI.Row("I.1a"), "Tỉnh XN khẳng định");
        AssertRow(resNoProvDx.SectionI.Row("I.2"), 4, 4, 9);
        AssertRow(resNoProvDx.SectionI.Row("I.3"), 11, 6, 18);
        AssertRow(resNoProvDx.SectionII.Row("II.1"), 53, 33, 90);
        AssertRowMissing(resNoProvDx.SectionII.Row("II.1a"), "Tỉnh XN khẳng định");
        AssertRow(resNoProvDx.SectionIII.Row("III.1"), 125, 85, 215);

        foreach (var scopedTier in new[] { HcmProvince, IphcmTier })
        {
            var dxScopeMissing = Tt07Appendix4.Compute(
                noProvDx.DedupedRecords, noProvDx.Columns, noProvDx.Map, scopedTier, CaseFilter.All, period, cutoff,
                Tt07Options.Default with { Scope = Tt07Scope.DiagnosisPlace });
            Assert.False(dxScopeMissing.ScopeAvailable);
            Assert.Contains("Tỉnh XN khẳng định", dxScopeMissing.ScopeMissingColumns);
            Assert.All(dxScopeMissing.Sections.SelectMany(s => s.Rows), r => AssertRowMissing(r, "Tỉnh XN khẳng định"));
        }

        var twDxScope = Tt07Appendix4.Compute(
            noProvDx.DedupedRecords, noProvDx.Columns, noProvDx.Map, CentralTier, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { Scope = Tt07Scope.DiagnosisPlace });
        Assert.True(twDxScope.ScopeAvailable);
        Assert.Equal(255, twDxScope.SectionIII.Row("III.1").Total);

        // 2. Thiếu Xa TT ở tuyến XA + Đ5 = Thường trú -> cả bảng "Không đủ dữ liệu"; ở tuyến TINH vẫn tính được.
        var noXaTt = Prepare("Xa TT", "ID Xa TT");
        var xaMissing = Tt07Appendix4.Compute(
            noXaTt.DedupedRecords, noXaTt.Columns, noXaTt.Map, BenNgheCommune, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { Scope = Tt07Scope.Permanent });
        Assert.False(xaMissing.ScopeAvailable);
        Assert.Contains("Xã/Phường thường trú", xaMissing.ScopeMissingColumns);
        Assert.All(xaMissing.Sections.SelectMany(s => s.Rows), r => AssertRowMissing(r, "Xã/Phường thường trú"));

        var tinhOk = Tt07Appendix4.Compute(
            noXaTt.DedupedRecords, noXaTt.Columns, noXaTt.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { Scope = Tt07Scope.Permanent });
        Assert.True(tinhOk.ScopeAvailable);
        Assert.Equal(211, tinhOk.SectionIII.Row("III.1").Total);

        // 3. Thiếu Ngay nhap lieu (nhưng VẪN CÓ Ngay chuyen quan ly — bí danh KB-06):
        //    Đ1 = Ngày nhập liệu PHẢI kiểm HasOwnDataEntryDate và báo thiếu cho I.1, I.1a, II.1, II.1a; không được lấy nhầm ngày chuyển GSCB!
        var noEntry = Prepare("Ngay nhap lieu");
        Assert.False(noEntry.Map.HasOwnDataEntryDate);
        Assert.Equal("Ngay chuyen quan ly", noEntry.Map.DataEntryDate);
        var entryMissing = Tt07Appendix4.Compute(
            noEntry.DedupedRecords, noEntry.Columns, noEntry.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { DetectionDate = Tt07DetectionDate.DataEntryDate });
        AssertRowMissing(entryMissing.SectionI!.Row("I.1"), "Ngày nhập liệu");
        AssertRowMissing(entryMissing.SectionI.Row("I.1a"), "Ngày nhập liệu");
        AssertRowMissing(entryMissing.SectionII.Row("II.1"), "Ngày nhập liệu");
        AssertRowMissing(entryMissing.SectionII.Row("II.1a"), "Ngày nhập liệu");
        AssertRow(entryMissing.SectionI.Row("I.2"), 4, 4, 9);
        AssertRow(entryMissing.SectionI.Row("I.3"), 11, 6, 18);
        AssertRow(entryMissing.SectionIII.Row("III.1"), 125, 85, 215);

        // 4. Thiếu Ngay XNNM + Đ3 = Theo ngày XNNM -> CHỈ I.2, II.2 thiếu; Đ3 = Theo ngày XNKĐ vẫn tính đủ.
        var noRecentDate = Prepare("Ngay XNNM");
        var recMissing = Tt07Appendix4.Compute(
            noRecentDate.DedupedRecords, noRecentDate.Columns, noRecentDate.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { RecentDate = Tt07RecentDate.RecentTestDate });
        AssertRow(recMissing.SectionI!.Row("I.1"), 23, 14, 40);
        AssertRowMissing(recMissing.SectionI.Row("I.2"), "Ngày XNNM");
        AssertRowMissing(recMissing.SectionII.Row("II.2"), "Ngày XNNM");
        AssertRow(recMissing.SectionI.Row("I.3"), 11, 6, 18);

        // 5. Thiếu Ngay tu vong -> I.3, II.3, III.2, III.3 thiếu; III.1 (Lũy tích) VẪN TÍNH ĐƯỢC.
        var noDeath = Prepare("Ngay tu vong");
        var deathMissing = Tt07Appendix4.Compute(noDeath.DedupedRecords, noDeath.Columns, noDeath.Map, HcmProvince, CaseFilter.All, period, cutoff);
        AssertRow(deathMissing.SectionI!.Row("I.1"), 23, 14, 40);
        AssertRowMissing(deathMissing.SectionI.Row("I.3"), "Ngày tử vong");
        AssertRowMissing(deathMissing.SectionII.Row("II.3"), "Ngày tử vong");
        AssertRow(deathMissing.SectionIII.Row("III.1"), 125, 85, 215);
        AssertRowMissing(deathMissing.SectionIII.Row("III.2"), "Ngày tử vong");
        AssertRowMissing(deathMissing.SectionIII.Row("III.3"), "Ngày tử vong");

        // 6. Thiếu Gioi tinh -> Nam, Nữ là null ("Không đủ dữ liệu"); Tổng vẫn có số khi Đ6 = Tính vào Tổng, và là null khi Đ6 = Bỏ khỏi Tổng.
        var noSex = Prepare("Gioi tinh");
        var sexInc = Tt07Appendix4.Compute(noSex.DedupedRecords, noSex.Columns, noSex.Map, HcmProvince, CaseFilter.All, period, cutoff);
        var s3TotalInc = sexInc.SectionIII.Row("III.1");
        Assert.False(s3TotalInc.Available);
        Assert.False(s3TotalInc.AllMissing);
        Assert.Null(s3TotalInc.Male);
        Assert.Null(s3TotalInc.Female);
        Assert.Equal(215, s3TotalInc.Total);
        Assert.Contains("Giới tính", s3TotalInc.MissingColumns);

        var sexExc = Tt07Appendix4.Compute(
            noSex.DedupedRecords, noSex.Columns, noSex.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { UnknownSex = Tt07UnknownSex.ExcludeFromTotal });
        AssertRowMissing(sexExc.SectionIII.Row("III.1"), "Giới tính");

        // 7. Thiếu RITA -> chỉ I.2, II.2 thiếu; thiếu HTCT với Đ2=htct -> chỉ I.1a, II.1a thiếu.
        var noRita = Prepare("RITA");
        var ritaMissing = Tt07Appendix4.Compute(noRita.DedupedRecords, noRita.Columns, noRita.Map, HcmProvince, CaseFilter.All, period, cutoff);
        AssertRowMissing(ritaMissing.SectionI!.Row("I.2"), "Kết luận nhiễm mới (RITA)");
        AssertRowMissing(ritaMissing.SectionII.Row("II.2"), "Kết luận nhiễm mới (RITA)");
        AssertRow(ritaMissing.SectionI.Row("I.1"), 23, 14, 40);

        var noHtct = Prepare("Hiện trạng cư trú hiện tại");
        var htctMissing = Tt07Appendix4.Compute(
            noHtct.DedupedRecords, noHtct.Columns, noHtct.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { OutOfProvince = Tt07OutOfProvince.ResidenceStatus });
        AssertRow(htctMissing.SectionI!.Row("I.1"), 23, 14, 40);
        AssertRowMissing(htctMissing.SectionI.Row("I.1a"), "Hiện trạng cư trú hiện tại");
        AssertRowMissing(htctMissing.SectionII.Row("II.1a"), "Hiện trạng cư trú hiện tại");

        // 8. Thiếu Ngay XNKD: I.3, II.3 và toàn bộ Mục III trả "Không đủ dữ liệu"; nhưng I.1/II.1 (Đ1=entry) và I.2/II.2 (Đ3=recentTestDate) vẫn tính được.
        var noDx = Prepare("Ngay XNKD");
        var dxMissing = Tt07Appendix4.Compute(
            noDx.DedupedRecords, noDx.Columns, noDx.Map, HcmProvince, CaseFilter.All, period, cutoff,
            Tt07Options.Default with { DetectionDate = Tt07DetectionDate.DataEntryDate, RecentDate = Tt07RecentDate.RecentTestDate });
        AssertRow(dxMissing.SectionI!.Row("I.1"), 21, 13, 36);
        AssertRow(dxMissing.SectionI.Row("I.2"), 5, 5, 11);
        AssertRowMissing(dxMissing.SectionI.Row("I.3"), "Ngày XNKĐ");
        AssertRowMissing(dxMissing.SectionII.Row("II.3"), "Ngày XNKĐ");
        AssertRowMissing(dxMissing.SectionIII.Row("III.1"), "Ngày XNKĐ");
        AssertRowMissing(dxMissing.SectionIII.Row("III.2"), "Ngày XNKĐ");
        AssertRowMissing(dxMissing.SectionIII.Row("III.3"), "Ngày XNKĐ");
    }
}
