using Head.Engine.Hmed;
using Head.Export.Pptx;
using Head.Export.Xlsx;
using static Head.Export.Pptx.SlideDeck;

namespace Head.Export.Hmed;

/// <summary>
/// Tệp trình chiếu "Trinh_chieu_HMED" của HEAD 1.0 (<c>exportPpt</c> trong legacy/src/modules/hmed/hmed.js, PptxGenJS 4.0.1,
/// <c>LAYOUT_WIDE</c>, phông Arial): bìa, 11 thẻ chỉ số, mỗi ảnh biểu đồ một slide (tiêu đề, dòng phụ, ảnh vừa khung 12,3 ×
/// 5,65 inch), rồi slide bảng chất lượng dữ liệu và bốn nhận định đầu tiên. Không có biểu đồ gốc của PowerPoint.
/// </summary>
public static class HmedDeck
{
    private const string Navy = "0F2A4A";
    private const string Arial = "Arial";

    /// <summary>Thứ tự slide biểu đồ (<c>chartDefs</c>); lao tiềm ẩn chỉ có khi báo cáo có số liệu lao tiềm ẩn.</summary>
    public static readonly IReadOnlyList<string> ChartOrder =
        ["trend", "status", "facility", "pyramid", "risk", "retention", "overdue", "vl", "tb", "ltbi", "province", "map"];

    /// <summary>Tên tệp: Trinh_chieu_HMED_yyyymmdd.pptx theo ngày chốt.</summary>
    public static string FileName(string? cutoff) => $"Trinh_chieu_HMED_{HmedExportText.Day(cutoff)}.pptx";

    /// <summary>Nội dung tệp .pptx.</summary>
    public static byte[] Write(HmedExportInfo info) => XlsxWriter.Pack(Parts(info).Select(p => (p.Path, p.Data)));

    /// <summary>Số slide của tệp.</summary>
    public static int SlideCount(HmedExportInfo info) => BuildSlides(info).Count;

    /// <summary>Các phần của tệp theo thứ tự trong tệp zip.</summary>
    public static IReadOnlyList<DeckPart> Parts(HmedExportInfo info)
    {
        ArgumentNullException.ThrowIfNull(info);
        return Package(BuildSlides(info), "Phân tích điều trị HMED", info.CreatedUtcMs, aptosTheme: false);
    }

    /// <summary>Dòng phụ của các slide biểu đồ, như chữ trên giao diện HEAD 1.0 lúc xuất.</summary>
    public static IReadOnlyDictionary<string, string> Subtitles(HmedExportInfo info)
    {
        ArgumentNullException.ThrowIfNull(info);
        var report = info.Report;
        var cutoff = HmedExportText.IsoVi(report.CutoffDate);
        var pyramid = report.Pyramid;
        var overdue = report.Overdue;
        var facilities = report.ByFacility.Count;
        const int maxFacilities = 15;
        return new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["trend"] = info.TrendMode == "year"
                ? $"Số BN bắt đầu ARV theo năm (≤ {cutoff})."
                : $"Số BN bắt đầu ARV theo quý{(report.Trend.ByQuarter.Count > 20 ? " (20 quý gần nhất)" : "")} (≤ {cutoff}).",
            ["status"] = "Phân nhóm loại trừ lẫn nhau (tổng 7 nhóm = Tổng BN)",
            ["facility"] = $"Hiển thị {(facilities > maxFacilities ? maxFacilities + 1 : facilities)} nhóm trên tổng {facilities} cơ sở điều trị.",
            ["pyramid"] = $"BN đang quản lý: {HmedInsights.Int(pyramid.TotalManaged)} (Nam: {HmedInsights.Int(pyramid.Male.Sum())} · Nữ: {HmedInsights.Int(pyramid.Female.Sum())}"
                + (pyramid.UnknownAge != 0 || pyramid.UnknownSex != 0 ? $" · Thiếu tuổi/giới: {HmedInsights.Int(pyramid.UnknownAge + pyramid.UnknownSex)}" : "")
                + ").",
            ["risk"] = "Chuẩn hóa theo 16 nhóm đối tượng",
            ["retention"] = "Nhóm Bệnh nhân mới đủ thời gian quan sát tính đến ngày chốt",
            ["overdue"] = $"Tổng quá hạn: {HmedInsights.Int(overdue.TotalOverdue)} BN (Đúng hẹn/chưa đến hạn: {HmedInsights.Int(overdue.OnTime)} · Thiếu ngày hẹn: {HmedInsights.Int(overdue.NoAppt)}).",
            ["vl"] = "Số có XN, ức chế (<1.000) và không phát hiện",
            ["tb"] = "Bằng chứng sàng lọc lao và điều trị lao",
            ["ltbi"] = "Số BN điều trị và hoàn thành lao tiềm ẩn",
            ["province"] = $"Trong tỉnh: {HmedInsights.Int(report.Jurisdiction.InProvince)} · Ngoại tỉnh: {HmedInsights.Int(report.Jurisdiction.OutProvince)}",
            ["map"] = info.MapStatus,
        };
    }

    private static readonly IReadOnlyDictionary<string, string> Titles = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["trend"] = "Xu hướng bệnh nhân mới bắt đầu ARV",
        ["status"] = "Cơ cấu 7 trạng thái điều trị",
        ["facility"] = "Trạng thái điều trị theo cơ sở (OPC)",
        ["pyramid"] = "Tháp tuổi – giới BN đang quản lý",
        ["risk"] = "Phân bố theo nhóm đối tượng",
        ["retention"] = "Giữ chân điều trị 6 / 12 / 24 tháng theo cohort",
        ["overdue"] = "Quá hạn tái khám theo khoảng ngày",
        ["vl"] = "Xét nghiệm tải lượng vi rút (TLVR) theo năm",
        ["tb"] = "Sàng lọc và điều trị lao",
        ["ltbi"] = "Điều trị lao tiềm ẩn (TPT)",
        ["province"] = "Phân bố BN đang điều trị theo tỉnh thường trú",
        ["map"] = "Bản đồ xã/phường BN đang điều trị (HMED)",
    };

    private static TextBox Text(double x, double y, double w, double h, string text, double size, string color, bool bold = false, bool top = false) =>
        new(x, y, w, h, text, size, bold, color, false, top) { Font = Arial };

    private static List<Slide> BuildSlides(HmedExportInfo info)
    {
        var report = info.Report;
        var kpi = report.Kpi;
        var cutoff = HmedExportText.IsoVi(report.CutoffDate);
        var filterText = HmedExportText.FilterText(info.Filters);
        var footer = $"Nguồn: HMED · HEAD v{info.Version} ({info.TierLabel}) · Ngày chốt {cutoff}";

        var cover = new Slide { Background = Navy };
        cover.Shapes.Add(Text(0.7, 1.8, 11.9, 1.0, "PHÂN TÍCH ĐIỀU TRỊ ARV — HMED", 32, "FFFFFF", bold: true));
        cover.Shapes.Add(Text(0.7, 3.0, 11.9, 0.6, $"Ngày chốt số liệu: {cutoff} · Tổng số hồ sơ: {HmedInsights.Int(kpi.Total)} BN", 18, "B7D3F6"));
        cover.Shapes.Add(Text(0.7, 3.8, 11.9, 0.9, $"Phạm vi lọc: {filterText}", 13, "DDE6F0"));
        cover.Shapes.Add(Text(0.7, 4.85, 11.9, 1.1, HmedExportText.PptSourceLine(info.Meta), 11.5, "B7D3F6"));
        cover.Shapes.Add(Text(0.7, 6.6, 11.9, 0.4, $"HEAD v{info.Version} ({info.TierLabel}) · Chỉ số tổng hợp, không định danh", 11, "9BB3CC"));

        var kpiSlide = new Slide { Background = "FFFFFF" };
        kpiSlide.Shapes.Add(Text(0.5, 0.3, 12.3, 0.5, "Tổng quan chỉ số điều trị HMED", 22, Navy, bold: true));
        kpiSlide.Shapes.Add(Text(0.5, 0.8, 12.3, 0.35, $"Ngày chốt {cutoff} · {filterText}", 11, "46556A"));
        (string Label, string Value, string Color)[] cards =
        [
            ("Tổng BN", HmedInsights.Int(kpi.Total), "173D66"),
            ("Đang điều trị (tại chỗ)", HmedInsights.Int(kpi.Active), "1BAF7A"),
            ("Chuyển đến (đang ĐT)", HmedInsights.Int(kpi.TransferredIn), "2A78D6"),
            ("Chuyển đi", HmedInsights.Int(kpi.TransferredOut), "EDA100"),
            ("Bỏ trị / Mất dấu", HmedInsights.Int(kpi.Lost), "EB6834"),
            ("Thiếu ngày khám", HmedInsights.Int(kpi.MissingVisit), "6250D6"),
            ("Tử vong", HmedInsights.Int(kpi.Deaths), "E34948"),
            ("Chưa có đợt ĐT", HmedInsights.Int(kpi.NoEpisode), "8795A6"),
            ("Mới điều trị trong kỳ", HmedInsights.Int(kpi.NewInPeriod), "2A78D6"),
            ("% XN TLVR (12 tháng)", HmedInsights.Rate(kpi.Vl12mPct), "2A78D6"),
            ("% ức chế TLVR", HmedInsights.Rate(kpi.VlSuppressedPct), "008300"),
        ];
        for (var i = 0; i < cards.Length; i++)
        {
            var x = 0.5 + (i % 6) * 2.08;
            var y = 1.5 + (i / 6) * 2.4;
            kpiSlide.Shapes.Add(new Rect(x, y, 1.94, 2.05, "F6F8FB", "DDE3EA"));
            kpiSlide.Shapes.Add(new Rect(x, y, 1.94, 0.08, cards[i].Color, null));
            kpiSlide.Shapes.Add(Text(x + 0.1, y + 0.22, 1.74, 0.55, cards[i].Label, 10.5, "46556A", bold: true));
            kpiSlide.Shapes.Add(Text(x + 0.1, y + 0.9, 1.74, 0.7, cards[i].Value, 22, Navy, bold: true));
        }

        kpiSlide.Shapes.Add(Text(0.5, 7.1, 12.3, 0.3, footer, 9, "6B7889"));
        var slides = new List<Slide> { cover, kpiSlide };

        var subtitles = Subtitles(info);
        foreach (var key in ChartOrder)
        {
            if ((key == "ltbi" && !report.Ltbi.HasData) || !info.Images.TryGetValue(key, out var image))
            {
                continue;
            }

            var slide = new Slide { Background = "FFFFFF", Png = image.Png };
            slide.Shapes.Add(Text(0.45, 0.25, 12.4, 0.48, Titles[key], 20, Navy, bold: true));
            slide.Shapes.Add(Text(0.45, 0.74, 12.4, 0.35, subtitles[key], 11.5, "46556A"));
            const double maxW = 12.3;
            const double maxH = 5.65;
            var w = maxW;
            var h = w * image.Ratio;
            if (h > maxH)
            {
                h = maxH;
                w = h / image.Ratio;
            }

            slide.Shapes.Add(new Picture(0.5 + (maxW - w) / 2, 1.22, w, h));
            slide.Shapes.Add(Text(0.45, 7.1, 12.4, 0.3, $"{footer} · Trang {slides.Count + 1}", 9, "6B7889"));
            slides.Add(slide);
        }

        var quality = report.Quality;
        IReadOnlyList<string> Q(string label, int count) => [label, HmedInsights.Int(count), HmedInsights.Pct(count, quality.Total)];
        var end = new Slide { Background = "FFFFFF" };
        end.Shapes.Add(Text(0.45, 0.25, 12.4, 0.48, "Chất lượng dữ liệu & Nhận định rà soát HMED", 20, Navy, bold: true));
        end.Shapes.Add(new Table(
            0.45,
            0.95,
            5.5,
            [
                ["Tiêu chí chất lượng", "Số HS", "Tỷ lệ"],
                Q("Thiếu năm sinh", quality.MissingBirthYear),
                Q("Thiếu ĐC thường trú", quality.MissingPermanentAddress),
                Q("Thiếu ĐC tạm trú", quality.MissingCurrentAddress),
                Q("Thiếu nhóm đối tượng", quality.MissingRisk),
                Q("Ngày hẹn < Ngày khám", quality.AppointmentBeforeVisit),
                Q("Ngày KT thiếu lý do", quality.EndDateNoReason),
                Q("CMND 9 số cần đổi CCCD", quality.Cmnd9),
                Q("CCCD sai cấu trúc", quality.CccdInvalidTotal),
            ],
            10.5,
            Arial,
            "1B2733",
            0.5,
            "DDE3EA",
            "FFFFFF"));
        var insights = string.Join("\n\n", report.Insights.Take(4).Select(it => $"• {it.Title}\n  Dữ kiện: {it.Fact}\n  Câu hỏi: {it.Question}"));
        end.Shapes.Add(Text(6.2, 0.95, 6.65, 5.85, insights, 10, "1B2733", top: true));
        end.Shapes.Add(Text(0.45, 7.1, 12.4, 0.3, $"{footer} · Trang {slides.Count + 1}", 9, "6B7889"));
        slides.Add(end);
        return slides;
    }
}
