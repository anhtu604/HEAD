using System.Globalization;
using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Text;
using Head.Engine.Tiers;

namespace Head.Engine.Reports;

/// <summary>Một ô của bảng báo cáo: số (hiển thị theo vi-VN) hoặc chữ (đã định dạng sẵn, như "49,5%").</summary>
public readonly record struct ReportCell(double? Number, string? Text)
{
    public static implicit operator ReportCell(int n) => new(n, null);

    public static implicit operator ReportCell(double n) => new(n, null);

    public static implicit operator ReportCell(string s) => new(null, s);
}

/// <summary>Một bảng của tab Báo cáo: tiêu đề, tiêu đề cột, các dòng.</summary>
public sealed record ReportTable(string Title, IReadOnlyList<string> Headers, IReadOnlyList<IReadOnlyList<ReportCell>> Rows);

/// <summary>Phần ngữ cảnh mà các bảng tình hình dịch dùng (tập con của <c>En()</c>).</summary>
/// <param name="Years">Các năm của kỳ (<c>jt</c>).</param>
/// <param name="LifeDate">Ngày tính còn sống/tử vong, dạng dd/mm/yyyy ("—" khi không có).</param>
/// <param name="ComparisonLabel">Nhãn "So sánh theo năm".</param>
/// <param name="YearLabel">Nhãn của một năm (<c>comparisonYearLabel</c>).</param>
/// <param name="Institute">Bản VIỆN: bảng 7, 8 theo tỉnh thay vì theo xã.</param>
/// <param name="HasDeathCause">Tệp có cột nguyên nhân tử vong.</param>
/// <param name="Population">Dân số dùng tính tỷ lệ/100.000; 0 là chưa có.</param>
/// <param name="InstituteRows">Dòng so sánh 4 Viện, chỉ có ở tuyến trung ương (bảng 12b).</param>
public sealed record EpiReportContext(
    IReadOnlyList<string> Years,
    string LifeDate,
    string ComparisonLabel,
    Func<string, string> YearLabel,
    bool Institute,
    bool HasDeathCause,
    double Population,
    IReadOnlyList<InstituteRow>? InstituteRows = null)
{
    /// <summary>
    /// Ngữ cảnh từ kỳ báo cáo, ngày chốt, bản dựng (theo tuyến, <see cref="TierScope.InstituteVariant"/>), cột của tệp, dân số
    /// và dòng so sánh 4 Viện (tuyến trung ương, <see cref="InstituteComparison.Rows"/>).
    /// </summary>
    public static EpiReportContext Create(
        ReportPeriod period, DateOnly? cutoff, bool institute, ColumnMap map, double population, IReadOnlyList<InstituteRow>? instituteRows = null) =>
        new(
            ReportPeriods.Years(period, cutoff),
            QualityContext.ReportLifeCutoff(cutoff, period) is { } d ? d.ToString("dd'/'MM'/'yyyy", CultureInfo.InvariantCulture) : "—",
            ReportPeriods.ComparisonLabel(period, cutoff),
            year => ReportPeriods.ComparisonYearLabel(year, period, cutoff),
            institute,
            map.DeathCause.Length > 0,
            population,
            instituteRows);
}

/// <summary>19 bảng của tab Báo cáo (hàm <c>ci</c>: bảng 1–12, hàm <c>pi</c>: bảng 13–19).</summary>
public static class ReportTables
{
    /// <summary><c>Nt</c>: 6 nhóm tuổi lúc tử vong.</summary>
    private static readonly string[] DeathAgeGroups = ["<18", "18–29", "30–44", "45–59", "60–74", "75+"];

    /// <summary><c>Qt</c>: 7 mục thiếu thông tin.</summary>
    private static readonly string[] MissingLabels =
    [
        "Thiếu cả CMND/CCCD",
        "Thiếu Xã/Phường hiện tại",
        "Thiếu Hiện trạng cư trú – Tỉnh hiện tại",
        "Thiếu Hiện trạng cư trú – Tỉnh thường trú",
        "Thiếu thông tin dân tộc",
        "Thiếu/Không rõ đối tượng",
        "Thiếu/không có/không rõ đường lây hoặc đường lây không hợp lý",
    ];

    /// <summary><c>zzAll</c>: cờ lỗi logic tính trên toàn bộ hồ sơ thô (cờ 6, 13, 14, 15).</summary>
    private static readonly HashSet<int> AllRecordFlags = [5, 12, 13, 14];

    private static readonly string[] TransferLabels = ["≤7 ngày", "8–30 ngày", "31–90 ngày", ">90 ngày"];

    private const string NoField = "Không có trường";

    /// <summary><c>R</c>: một chữ số thập phân, dấu phẩy.</summary>
    private static string R(double x) => JsNumber.ToFixed(x, 1).Replace('.', ',');

    private static string Ut(int part, int whole) => Kpi.Percent(part, whole);

    /// <summary><c>pt</c>: phần sau "|" đầu tiên.</summary>
    private static string AfterBar(string key) => key.IndexOf('|') is var i and >= 0 ? key[(i + 1)..] : key;

    private static int Rt(string a, string b) => ViCollation.Instance.Compare(a, b);

    /// <summary><c>vt</c>: các cặp (khóa, số) theo số giảm dần, rồi theo khóa.</summary>
    private static List<KeyValuePair<string, int>> ByCount(IEnumerable<KeyValuePair<string, int>> counts) =>
        [.. counts.Order(Comparer<KeyValuePair<string, int>>.Create((e, n) => n.Value - e.Value is var d and not 0 ? d : Rt(e.Key, n.Key)))];

    private static IReadOnlyList<ReportCell> Row(params ReportCell[] cells) => cells;

    /// <summary><c>ci</c>: bảng 1–12 (tình hình dịch), bảng 12b (so sánh 4 Viện) ở tuyến trung ương.</summary>
    public static IReadOnlyList<ReportTable> Epidemic(EpiAggregate t, EpiReportContext e)
    {
        var n = e.Years;
        var i = Kpi.From(t);
        var s = new List<ReportTable>();
        var a = t.Communes;
        s.Add(new ReportTable(
            "1. Tổng quan tính tại " + e.LifeDate,
            ["Chỉ số", "Giá trị"],
            [
                Row("HIV lũy tích", i.Total),
                Row("Còn sống", i.Alive),
                Row("Tử vong", i.Dead),
                Row("Tỷ số còn sống/tử vong", i.Ratio),
                Row("Số xã/phường", i.Communes),
                Row("Chưa xác định địa bàn", a.Where(g => AfterBar(g.Key) == RecordNormalizer.UnknownPlace).Sum(g => g.Value[0])),
                Row("Số bản ghi trùng đã gộp", i.Dedup.Total),
                Row("Còn sống đang điều trị ARV", i.OnArt),
                Row("Còn sống từng kết nối điều trị (theo hồ sơ)", i.Connected),
                Row("Có ghi nhận điều trị nhưng thiếu/sai ngày bắt đầu ARV", i.MissingArvStart),
                Row("Tử vong không rõ ngày", i.UnknownDeath),
                Row("Thiếu/sai ngày XNKĐ", i.MissingDx),
                Row("Chưa xác định ARV tại mốc báo cáo", i.ArtUnknown),
                Row("Tỷ lệ đang điều trị ARV", i.ArtPercent),
                Row("Dân số dùng tính tỷ lệ/100.000 (TB 2025 Cục Thống kê hoặc nhập tay)", e.Population != 0 ? e.Population : "—"),
                Row("Tỷ lệ nhiễm HIV/100.000 dân (còn sống ÷ dân số × 100.000)", e.Population != 0 ? R(1e5 * i.Alive / e.Population) : "—"),
            ]));
        s.Add(new ReportTable(
            "2. HIV mới phát hiện và tử vong theo năm • " + e.ComparisonLabel,
            ["Năm", "Mới phát hiện", "Tử vong", "TV/MPH"],
            [.. n.Select(g =>
            {
                var p = t.NewCases.Get(g);
                var v = t.Deaths.Get(g);
                return Row(e.YearLabel(g), p, v, p != 0 ? JsNumber.ToFixed((double)v / p, 3).Replace('.', ',') : "—");
            })]));

        void ByYear(string title, JsObject<JsObject<int>> p, IEnumerable<string> groups, Func<string, string>? label = null) =>
            s.Add(new ReportTable(
                title + " • " + e.ComparisonLabel,
                ["Nhóm", .. n.SelectMany(b => new[] { e.YearLabel(b) + " n", e.YearLabel(b) + " %" })],
                [.. groups.Select(b => (IReadOnlyList<ReportCell>)
                [
                    (label ?? (x => x))(b),
                    .. n.SelectMany(T =>
                    {
                        var f = p.TryGetValue(T, out var inner) ? inner : null;
                        var m = f?.Sum(x => x.Value) ?? 0;
                        var x = f.Get(b);
                        return new ReportCell[] { x, m != 0 ? R(100.0 * x / m) + "%" : "0,0%" };
                    }),
                ])]));

        List<string> Keys(JsObject<JsObject<int>> g) =>
            [.. n.SelectMany(p => g.TryGetValue(p, out var inner) ? inner.Keys : []).Distinct(StringComparer.Ordinal)];

        JsObject<int> SumYears(JsObject<JsObject<int>> g)
        {
            var sum = new JsObject<int>();
            foreach (var y in n)
            {
                if (g.TryGetValue(y, out var inner))
                {
                    foreach (var (k, v) in inner)
                    {
                        sum.Add(k, v);
                    }
                }
            }

            return sum;
        }

        ByYear("3. Ca mới theo giới tính", t.NewBySex, Keys(t.NewBySex).Order(ViCollation.Instance));
        ByYear("4. Ca mới theo nhóm tuổi", t.NewByAge, HivClassifier.AgeGroups);
        ByYear("5. Ca mới theo đường lây", t.NewByRoute, HivClassifier.RouteGroups);
        ByYear("6. Ca mới theo nhóm đối tượng", t.NewByRisk, ByCount(SumYears(t.NewByRisk)).Select(g => g.Key), HivClassifier.RiskGroup);

        var l = e.Institute ? "Tỉnh/TP" : "Xã/Phường";
        var c = e.Institute ? t.Provinces : t.Communes;
        var h = c.Keys.Where(g => AfterBar(g) != RecordNormalizer.UnknownPlace && g != RecordNormalizer.UnknownPlace).ToList();
        IReadOnlyList<ReportCell> D(string g) => Row(e.Institute ? g : AfterBar(g), c[g][0], c[g][1], c[g][2]);
        s.Add(new ReportTable($"7. Top 5 {l.ToLowerInvariant()} cao nhất", [l, "Lũy tích", "Còn sống", "Tử vong"],
            [.. h.OrderByDescending(g => c[g][0]).Take(5).Select(D)]));
        s.Add(new ReportTable($"8. 5 {l.ToLowerInvariant()} thấp nhất", [l, "Lũy tích", "Còn sống", "Tử vong"],
            [.. h.OrderBy(g => c[g][0]).Take(5).Select(D)]));

        List<(string Key, int Count, string Share)> Shares(JsObject<int> g)
        {
            var p = ByCount(g);
            var v = p.Sum(x => x.Value);
            return [.. p.Select(x => (x.Key, x.Value, Ut(x.Value, v)))];
        }

        s.Add(new ReportTable("9. Người còn sống theo nhóm đối tượng", ["Nhóm đối tượng", "Số ca", "Tỷ lệ"],
            [.. Shares(t.AliveRisk).Select(x => Row(HivClassifier.RiskGroup(x.Key), x.Count, x.Share))]));
        ByYear("10. Tử vong theo nhóm tuổi (năm tử vong)", t.DeathsByAge, DeathAgeGroups);
        s.Add(new ReportTable("11. Tử vong theo nhóm đối tượng", ["Nhóm đối tượng", "Số ca", "Tỷ lệ"],
            [.. Shares(t.DeadRisk).Select(x => Row(HivClassifier.RiskGroup(x.Key), x.Count, x.Share))]));
        s.Add(new ReportTable("12. Tử vong theo nguyên nhân tử vong", ["Nguyên nhân tử vong", "Số ca", "Tỷ lệ"],
            e.HasDeathCause ? [.. Shares(t.DeathCauses).Select(x => Row(x.Key, x.Count, x.Share))] : []));
        if (e.InstituteRows is { } rows)
        {
            s.Add(new ReportTable(
                "12b. So sánh 4 khu vực Viện (theo QĐ 1108/QĐ-BYT ngày 21/4/2026)",
                ["Viện khu vực", "Số tỉnh/TP phụ trách", "Số tỉnh có dữ liệu", "Lũy tích", "Còn sống", "Tử vong", "Tỷ trọng (%)"],
                [.. rows.Select(r => Row(r.Name, r.AssignedProvinces, r.ActiveProvinces, r.Total, r.Alive, r.Dead, Ut(r.Total, i.Total)))]));
        }

        return s;
    }

    /// <summary>
    /// <c>Rn</c>: khu vực của từng xã, lấy theo bản ghi đầu tiên của dữ liệu thô (dùng cho bảng 18).
    /// </summary>
    public static IReadOnlyDictionary<string, string> RegionsByCommune(IEnumerable<CaseRecord> raw)
    {
        var e = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var r in raw)
        {
            e.TryAdd(r.CommuneKey, r.Region);
        }

        return e;
    }

    /// <summary>Phần trạng thái phiên nạp mà bảng 13 dùng.</summary>
    /// <param name="KeepSecondary">Đang giữ ca phụ (không loại).</param>
    /// <param name="UnmergedCount">Số hồ sơ đã gỡ khỏi gộp trùng theo quyết định người dùng.</param>
    public sealed record QualityReportState(bool KeepSecondary, int UnmergedCount);

    /// <summary><c>ZZ_SUSPECT_HTNSG_LABEL</c>.</summary>
    public const string SuspectHtnsgLabel = "Nghi trùng Họ tên + Năm sinh + Giới (chỉ báo, không gộp)";

    /// <summary>
    /// <c>pi</c>: bảng 13–19 (chất lượng dữ liệu), từ kết quả <c>mn()</c> (tổng hợp chất lượng; số ca phụ và chuỗi XNNM
    /// lấy từ tổng hợp dịch tễ).
    /// </summary>
    public static IReadOnlyList<ReportTable> Quality(
        AnalysisSummary summary, ColumnMap e, IReadOnlyDictionary<string, string> regions, QualityReportState state)
    {
        var t = summary.Quality;
        bool Has(string col) => col.Length > 0;
        var i = new List<ReportTable>();
        var s = t.Alive;
        var a = t.Dedup;
        var dedupRows = new List<IReadOnlyList<ReportCell>>();
        if (Has(e.CaseType) && !state.KeepSecondary)
        {
            dedupRows.Add(Row("Ca phụ đã loại (trước khi gộp trùng)", summary.Epi.Secondary ?? 0));
        }

        dedupRows.Add(Row("Tổng số bản ghi trùng đã loại", a[0] + a[1] + a[2]));
        dedupRows.Add(Row("Bước 1: CCCD", a[0]));
        dedupRows.Add(Row("Bước 2: CMND", a[1]));
        dedupRows.Add(Row("Bước 3: Ngày XNKĐ", a[2]));
        dedupRows.Add(Row("Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh", t.CccdConflict));
        if (Has(e.Name) && Has(e.Birth) && Has(e.Sex))
        {
            dedupRows.Add(Row(SuspectHtnsgLabel, t.SuspectHtnsg));
        }

        if (state.UnmergedCount > 0)
        {
            dedupRows.Add(Row("Đã gỡ khỏi gộp trùng theo quyết định người dùng", state.UnmergedCount));
        }

        i.Add(new ReportTable("13. Gộp trùng 3 bước", ["Chỉ số", "Số hồ sơ"], dedupRows));

        bool[] r = [Has(e.Cmnd) || Has(e.Cccd), Has(e.CommuneCurrent), Has(e.ResCurrent), Has(e.ResPermanent), Has(e.Ethnicity), Has(e.Risk), Has(e.Route)];
        var o = new List<(string Label, int? Count, int Base)>
        {
            (MissingLabels[0], r[0] ? t.Missing[0] : null, s),
            // KB-08: không chấm "Sai định dạng CCCD" khi cột giấy tờ là "Số giấy tờ" dùng chung.
            ("Sai định dạng CCCD", e.HasDedicatedCccd ? t.CccdInvalid : null, t.CccdPresent),
        };
        o.AddRange(MissingLabels.Skip(1).Select((l, c) => (l, r[c + 1] ? t.Missing[c + 1] : (int?)null, s)));
        i.Add(new ReportTable("14. Thiếu thông tin trong số còn sống", ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"],
            [.. o.Select(x => x.Count is { } c ? Row(x.Label, c, x.Base, Ut(c, x.Base)) : Row(x.Label, NoField, "—", "—"))]));

        var xn = summary.Epi.RecentTesting;
        var rapid = Has(e.RapidRecent);
        i.Add(new ReportTable("15. Xét nghiệm nhiễm mới (dữ liệu đã lọc trùng 3 bước)", ["Chỉ số", "Số hồ sơ / tỷ lệ"],
        [
            Row("Được làm XNNM (KQ XN sinh phẩm nhanh: Nhiễm mới/Nhiễm lâu)", rapid ? xn[0] : NoField),
            Row("Trong đó Đối tượng là BN lao/người có triệu chứng nghi ngờ AIDS", rapid && Has(e.Risk) ? xn[1] : NoField),
            Row("1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM", rapid && Has(e.Risk) ? Ut(xn[1], xn[0]) : "—"),
            Row("RTRI (+) (KQ XN sinh phẩm nhanh: Nhiễm mới)", rapid ? xn[2] : NoField),
            Row("Trong đó Kết luận chẩn đoán nhiễm mới để trống", rapid && Has(e.Recent) ? xn[3] : NoField),
            Row("4. Số RTRI (+) thiếu kết luận nhiễm mới (tỷ lệ)", rapid && Has(e.Recent) ? Ut(xn[3], xn[2]) : "—"),
        ]));

        if (Has(e.BloodSite) && Has(e.ConsentRecent))
        {
            i.Add(new ReportTable("16. Top 10 nơi lấy máu – Lao/nghi ngờ AIDS đồng ý XNNM", ["Nơi lấy máu", "Năm phát hiện", "Số ca"],
                [.. TopSites(t).Select(x => Row(x.Site, x.Year.ToString(CultureInfo.InvariantCulture), x.Count))]));
        }

        i.Add(new ReportTable(
            "17. Lỗi logic và cờ chất lượng (hồ sơ thô còn sống, các mục 6 và 13–15 tính trên toàn bộ hồ sơ thô)",
            ["Chỉ số", "Số hồ sơ"],
            [
                .. LogicFlags.Names.Select((l, c) => Row(
                    $"{c + 1}. {l}" + (AllRecordFlags.Contains(c) ? " (toàn bộ hồ sơ thô)" : ""),
                    AllRecordFlags.Contains(c) ? t.LogicTotal[c] : t.Logic[c])),
                Row("Hồ sơ có ít nhất 1 lỗi logic", t.LogicAny),
                Row("Hồ sơ dữ liệu thô có ít nhất 1 cờ (lỗi logic hoặc trùng)", t.AnyIssue),
            ]));

        if (Has(e.CommuneCurrent))
        {
            i.Add(new ReportTable(
                "18. Top 10 xã/phường có vấn đề chất lượng dữ liệu",
                ["Xã/Phường", "Khu vực", "Còn sống", "% thiếu CMND/CCCD", "% thiếu/không rõ/không hợp lý đường lây", "% HTCT cần rà soát", "Hồ sơ có cờ", "% có cờ"],
                [.. TopCommunes(t)
                    .Select(q => Row(
                        AfterBar(q.CommuneKey),
                        regions.TryGetValue(q.CommuneKey, out var region) && region.Length > 0 ? region : "Chưa mapping",
                        q.Alive,
                        Ut(q.NoIdNumber, q.Alive),
                        Ut(q.RouteIssue, q.Alive),
                        Ut(q.ResidenceUnknown, q.Alive),
                        q.AnyIssue,
                        Ut(q.AnyIssue, q.Alive)))]));
        }

        if (Has(e.TransferSurveillanceDate) && Has(e.Dx))
        {
            i.Add(new ReportTable("19. Thời gian chuyển GSCB – ca mới 12 tháng gần nhất", ["Thời gian chuyển GSCB", "Số ca", "Tỷ lệ"],
                [.. TransferLabels.Select((l, c) => Row(l, t.TransferDelay[c], Ut(t.TransferDelay[c], t.TransferBase)))]));
        }

        return i;
    }

    /// <summary><c>de</c>: 10 nơi lấy máu, năm mới nhất trước, rồi số ca giảm dần, rồi tên.</summary>
    /// <summary>Bảng 18 (C1 của tab Chất lượng): 10 xã có hồ sơ có cờ nhiều nhất, rồi nhiều hồ sơ còn sống nhất (<c>ge</c>).</summary>
    public static IReadOnlyList<CommuneQuality> TopCommunes(QualitySummary t) =>
        [.. t.Communes
            .Where(q => q.AnyIssue > 0)
            .Order(Comparer<CommuneQuality>.Create((n, q) => q.AnyIssue - n.AnyIssue is var d and not 0 ? d : q.Alive - n.Alive))
            .Take(10)];

    public static IReadOnlyList<SiteYearCount> TopSites(QualitySummary t) =>
        [.. t.Sites
            .Order(Comparer<SiteYearCount>.Create((e, n) => n.Year != e.Year ? n.Year - e.Year : n.Count - e.Count is var d and not 0 ? d : Rt(e.Site, n.Site)))
            .Take(10)];
}
