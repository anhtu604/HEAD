using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Records;

namespace Head.Parity.Tests;

/// <summary>Kiểm thử cờ đủ cột KPI, phễu dữ liệu 6 bước và Số xã/phường, Chưa xác định địa bàn (C03).</summary>
public sealed class EpiAvailabilityAndFunnelTests
{
    private static readonly DateOnly Today = new(2026, 12, 17);
    private static readonly CatalogProvince Hcm = AreaCatalog.Default.FindProvince("79")!;

    [Fact]
    public void KpiAvailability_AllColumnsPresent_MarksAllNineMetricsAvailable()
    {
        var map = ColumnMap.Detect(
        [
            "Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ", "Ngày tử vong",
            "Trạng thái người nhiễm", "Ngày điều trị ARV lần đầu",
        ]);
        var a = KpiAvailability.From(map);

        Assert.True(a.Total.Available);
        Assert.True(a.Alive.Available);
        Assert.True(a.Dead.Available);
        Assert.True(a.Ratio.Available);
        Assert.True(a.PeriodNew.Available);
        Assert.True(a.PeriodDeaths.Available);
        Assert.True(a.OnArt.Available);
        Assert.True(a.Population.Available);
        Assert.True(a.Places.Available);
        Assert.Empty(a.Total.Missing);
        Assert.Empty(a.OnArt.Missing);
    }

    [Fact]
    public void KpiAvailability_MissingSpecificColumns_ReportsOnlyAffectedKpisWithVietnameseNames()
    {
        // 1. Chỉ thiếu Ngày ARV → chỉ OnArt false.
        var noArv = KpiAvailability.From(ColumnMap.Detect(["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ", "Ngày tử vong"]));
        Assert.False(noArv.OnArt.Available);
        Assert.Equal(["Ngày điều trị ARV"], noArv.OnArt.Missing);
        Assert.True(noArv.Total.Available);
        Assert.True(noArv.Alive.Available);
        Assert.True(noArv.Dead.Available);
        Assert.True(noArv.Ratio.Available);
        Assert.True(noArv.PeriodNew.Available);
        Assert.True(noArv.PeriodDeaths.Available);
        Assert.True(noArv.Population.Available);
        Assert.True(noArv.Places.Available);

        // 2. Thiếu Ngày tử vong nhưng có Trạng thái người nhiễm → Dead, Ratio, PeriodDeaths false; Alive/OnArt/Population vẫn true.
        var noDeathWithStatus = KpiAvailability.From(ColumnMap.Detect(
            ["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ", "Trạng thái người nhiễm", "Ngày ARV"]));
        Assert.False(noDeathWithStatus.Dead.Available);
        Assert.Equal(["Ngày tử vong"], noDeathWithStatus.Dead.Missing);
        Assert.False(noDeathWithStatus.Ratio.Available);
        Assert.False(noDeathWithStatus.PeriodDeaths.Available);
        Assert.True(noDeathWithStatus.Alive.Available);
        Assert.True(noDeathWithStatus.OnArt.Available);
        Assert.True(noDeathWithStatus.Population.Available);

        // 3. Thiếu cả Ngày tử vong lẫn Trạng thái người nhiễm → Alive, Dead, Ratio, PeriodDeaths, OnArt, Population false.
        var noLife = KpiAvailability.From(ColumnMap.Detect(["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ", "Ngày ARV"]));
        Assert.True(noLife.Total.Available);
        Assert.True(noLife.PeriodNew.Available);
        Assert.True(noLife.Places.Available);
        Assert.False(noLife.Alive.Available);
        Assert.Contains("Ngày tử vong hoặc Trạng thái người nhiễm", noLife.Alive.Missing);
        Assert.False(noLife.OnArt.Available);
        Assert.False(noLife.Population.Available);

        // 4. Thiếu Ngày XNKĐ → cả 9 chỉ số đều false và nêu thiếu "Ngày XNKĐ".
        var noDx = KpiAvailability.From(ColumnMap.Detect(["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày tử vong", "Ngày ARV"]));
        foreach (var f in new[] { noDx.Total, noDx.Alive, noDx.Dead, noDx.Ratio, noDx.PeriodNew, noDx.PeriodDeaths, noDx.OnArt, noDx.Population, noDx.Places })
        {
            Assert.False(f.Available);
            Assert.Contains("Ngày XNKĐ", f.Missing);
        }

        // 5. Thiếu cột xã/phường → Places false.
        var noCommune = KpiAvailability.From(ColumnMap.Detect(["Tỉnh/TP hiện tại", "Ngày XNKĐ", "Ngày tử vong"]));
        Assert.False(noCommune.Places.Available);
        Assert.Equal(["Xã/Phường hiện tại"], noCommune.Places.Missing);
    }

    [Fact]
    public void DataFunnel_SixSteps_ExactCountsAndSelectableRecords_WithoutPollutingQualityListItems()
    {
        var c1 = Hcm.Communes[0].Name;
        var c2 = Hcm.Communes[1].Name;
        string[] headers = ["Mã bệnh nhân", "Họ và tên", "Năm sinh", "Giới tính", "Số CCCD", "Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ", "Ngày tử vong", "Phân loại ca (Ca chính/phụ)"];
        var rows = new List<ImportedRow>
        {
            // 5 hồ sơ hợp lệ tính đến ngày chốt 31/12/2025 (src 2..6)
            Row("BN01", "Nguyễn Văn Một", "1990", "Nam", "079090000001", Hcm.Name, c1, "10/01/2023", "", "Ca chính"),
            Row("BN02", "Trần Thị Hai", "1988", "Nữ", "079188000002", Hcm.Name, c1, "15/06/2024", "", "Ca chính"),
            Row("BN03", "Lê Văn Ba", "1975", "Nam", "079075000003", Hcm.Name, c2, "20/08/2024", "10/05/2025", "Ca chính"),
            Row("BN04", "Phạm Thị Bốn", "1995", "Nữ", "079195000004", Hcm.Name, c2, "01/11/2025", "", "Ca chính"),
            Row("BN05", "Hoàng Văn Năm", "1982", "Nam", "079082000005", Hcm.Name, c1, "15/12/2025", "", "Ca chính"),
            // 1 bản ghi trùng CCCD với BN05 (src 7) -> bị gộp trùng
            Row("BN06", "Hoàng Văn Năm", "1982", "Nam", "079082000005", Hcm.Name, c1, "16/12/2025", "", "Ca chính"),
            // 1 bản ghi thiếu ngày XNKĐ (src 8)
            Row("BN07", "Võ Thị Bảy", "1991", "Nữ", "079191000007", Hcm.Name, c1, "", "", "Ca chính"),
            // 1 bản ghi có ngày XNKĐ sau ngày chốt 31/12/2025 (src 9)
            Row("BN08", "Đặng Văn Tám", "1993", "Nam", "079093000008", Hcm.Name, c2, "10/02/2026", "", "Ca chính"),
            // 2 ca phụ bị loại trước khi gộp trùng (src 10, 11)
            Row("BN09", "Bùi Văn Chín", "1980", "Nam", "079080000009", Hcm.Name, c1, "05/03/2024", "", "Ca phụ"),
            Row("BN10", "Đỗ Thị Mười", "1984", "Nữ", "079184000010", Hcm.Name, c2, "06/03/2024", "", "Ca phụ"),
        };

        var table = new ImportedTable("funnel.xlsx", headers, rows);
        var intake = CaseIntake.Prepare(table, new IntakeOptions(Today, 2026));
        var state = DuplicateState.From(intake);
        var cutoff = new DateOnly(2025, 12, 31);
        var filtered = new FilteredRecords(intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords, CaseFilter.All, new ReportPeriod(2023, 2025, 1, 12), cutoff);
        var flags = new LogicFlags(table.Columns, intake.Map, Today, 2026);
        var qa = new QualityAggregator(table.Columns, intake.Map, flags);
        var summary = AnalysisSummary.Compute(filtered, new EpiAggregator(table.Columns, intake.Map, instituteBuild: false), qa, state, intake.SecondarySrcs.Count, Today, withBench: false);

        var steps = DataFunnel.Compute(filtered, state, summary.Epi, summary.Context.LifeCutoff);
        Assert.Equal(6, steps.Count);
        Assert.Equal([DataFunnel.ReadId, DataFunnel.SecondaryId, DataFunnel.DedupId, DataFunnel.MissingDxId, DataFunnel.OutOfCutoffId, DataFunnel.CountedId], steps.Select(s => s.Id).ToArray());
        Assert.Equal("Dòng trong phạm vi", steps[0].Label);
        Assert.Equal("Số dòng trong phạm vi", steps[0].Title);
        Assert.Equal([10, 2, 1, 1, 1, 5], steps.Select(s => s.Count).ToArray());
        Assert.Equal(summary.Epi.Total, steps[5].Count);
        Assert.Equal(steps[0].Count - steps[1].Count - steps[2].Count - steps[3].Count - steps[4].Count, steps[5].Count);

        // Mỗi bước trả đúng danh sách hồ sơ khớp số đếm; bước không hợp lệ trả null.
        foreach (var step in steps)
        {
            var selected = DataFunnel.Select(step.Id, filtered, state, summary.Context.LifeCutoff);
            Assert.NotNull(selected);
            Assert.Equal(DataFunnel.Section, selected.Value.Item.Section);
            Assert.Equal(step.Title, selected.Value.Item.Label);
            Assert.Equal(step.Count, selected.Value.Rows.Count);
        }

        Assert.Equal([10, 11], DataFunnel.Select(DataFunnel.SecondaryId, filtered, state, summary.Context.LifeCutoff)!.Value.Rows.Select(r => r.Src).ToArray());
        Assert.Equal([7], DataFunnel.Select(DataFunnel.DedupId, filtered, state, summary.Context.LifeCutoff)!.Value.Rows.Select(r => r.Src).ToArray());
        Assert.Equal([8], DataFunnel.Select(DataFunnel.MissingDxId, filtered, state, summary.Context.LifeCutoff)!.Value.Rows.Select(r => r.Src).ToArray());
        Assert.Equal([9], DataFunnel.Select(DataFunnel.OutOfCutoffId, filtered, state, summary.Context.LifeCutoff)!.Value.Rows.Select(r => r.Src).ToArray());
        Assert.Null(DataFunnel.Select("funnel.unknown", filtered, state, summary.Context.LifeCutoff));

        // Tuyệt đối không đưa mục funnel.* vào QualityAggregator.ListItems (giữ nguyên QualityListParityTests).
        Assert.DoesNotContain(qa.ListItems(summary.Context, state), item => item.Id.StartsWith(DataFunnel.Prefix, StringComparison.Ordinal));
    }

    [Fact]
    public void DataFunnel_KeepSecondary_HasZeroSecondaryDropAndCountsThemInRead()
    {
        var c1 = Hcm.Communes[0].Name;
        string[] headers = ["Mã bệnh nhân", "Họ và tên", "Năm sinh", "Giới tính", "Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ", "Phân loại ca (Ca chính/phụ)"];
        var table = new ImportedTable("funnel-keep.xlsx", headers,
        [
            Row("BN01", "Nguyễn Văn Một", "1990", "Nam", Hcm.Name, c1, "10/01/2024", "Ca chính"),
            Row("BN02", "Trần Thị Hai", "1991", "Nữ", Hcm.Name, c1, "15/02/2024", "Ca phụ"),
        ]);

        var intake = CaseIntake.Prepare(table, new IntakeOptions(Today, 2026, KeepSecondary: true));
        var state = DuplicateState.From(intake);
        var filtered = new FilteredRecords(intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords, CaseFilter.All, new ReportPeriod(), intake.DefaultCutoff);
        var qa = new QualityAggregator(table.Columns, intake.Map, new LogicFlags(table.Columns, intake.Map, Today, 2026));
        var summary = AnalysisSummary.Compute(filtered, new EpiAggregator(table.Columns, intake.Map, instituteBuild: false), qa, state, intake.SecondarySrcs.Count, Today, withBench: false);

        var steps = DataFunnel.Compute(filtered, state, summary.Epi, summary.Context.LifeCutoff);
        Assert.Equal(2, steps[0].Count); // funnel.read
        Assert.Equal(0, steps[1].Count); // funnel.secondary
        Assert.Equal(2, steps[5].Count); // funnel.counted
    }

    [Fact]
    public void PlacesCounts_MatchHead10KpiCommunesAndUnmapped()
    {
        var c1 = Hcm.Communes[0].Name;
        var c2 = Hcm.Communes[1].Name;
        string[] headers = ["Mã bệnh nhân", "Họ và tên", "Năm sinh", "Giới tính", "Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XNKĐ"];
        var table = new ImportedTable("places.xlsx", headers,
        [
            Row("BN01", "Nguyễn Văn A", "1990", "Nam", Hcm.Name, c1, "10/01/2024"),
            Row("BN02", "Trần Thị B", "1991", "Nữ", Hcm.Name, c2, "12/01/2024"),
            // Thiếu tên xã -> Commune = "Không xác định" -> tính vào Unmapped, không tính vào Communes.
            Row("BN03", "Lê Văn C", "1989", "Nam", Hcm.Name, "", "15/01/2024"),
            // Tên xã không khớp danh mục khu vực -> Region = "Chưa mapping" -> tính vào Unmapped (và vẫn là 1 tên xã khác "Không xác định" như HEAD 1.0 kn.ncomm).
            Row("BN04", "Phạm Thị D", "1992", "Nữ", Hcm.Name, "Xã Chưa Có Trong Danh Mục", "18/01/2024"),
        ]);

        var intake = CaseIntake.Prepare(table, new IntakeOptions(Today, 2026));
        var filtered = new FilteredRecords(intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords, CaseFilter.All, new ReportPeriod(), intake.DefaultCutoff);
        var qa = new QualityAggregator(table.Columns, intake.Map, new LogicFlags(table.Columns, intake.Map, Today, 2026));
        var summary = AnalysisSummary.Compute(filtered, new EpiAggregator(table.Columns, intake.Map, instituteBuild: false), qa, DuplicateState.From(intake), 0, Today, withBench: false);

        // Khớp HEAD 1.0: kn.ncomm đếm xã khác "Không xác định" có hồ sơ (3), kn.unmapped đếm hồ sơ thiếu xã hoặc Chưa mapping (2).
        Assert.Equal(3, summary.Kpi.Communes);
        Assert.Equal(2, summary.Kpi.Unmapped);
    }

    private static ImportedRow Row(params string[] values) => new(values, null);
}
