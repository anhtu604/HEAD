using Head.Domain.Js;
using Head.Engine.Quality;
using Head.Engine.Tiers;
using Head.Export.Xlsx;

namespace Head.Export.Reports;

/// <summary>Một mục của sổ danh sách chất lượng: nhóm, nhãn, số hồ sơ và bảng (null khi mục không có hồ sơ).</summary>
public sealed record QualityExportItem(string Section, string Label, int Count, QualityTable? Table);

/// <summary>Phần đầu trang "Muc luc" của sổ danh sách chất lượng.</summary>
/// <param name="Filters">Dòng "Bộ lọc đang áp dụng" (<see cref="FilterSummary.Rows"/>).</param>
public sealed record QualityExportInfo(
    TierMeta Meta,
    string Source,
    DateOnly? LifeCutoff,
    DateOnly? Cutoff,
    double CreatedUtcMs,
    IReadOnlyList<(string Label, string Value)> Filters,
    string PeriodLabel,
    string ComparisonLabel);

/// <summary>
/// Sổ "Danh sách chất lượng dữ liệu" của HEAD 1.0 (hàm <c>zzQExport</c> trong legacy/src/app.js): trang "Muc luc" (thông tin
/// xuất, bộ lọc, mục lục các mục), rồi mỗi mục có hồ sơ một trang (bảng <see cref="QualityAggregator.Table"/>), ô gây lỗi tô
/// đỏ, cố định cột STT, Mã BN, dòng tiêu đề, bộ lọc tự động ở mục lỗi logic và gộp trùng. Có thông tin định danh: chỉ xuất ở
/// tuyến được phép.
/// </summary>
public static class QualityWorkbook
{
    /// <summary>Tên tệp mặc định: Danh_sach_chat_luong_du_lieu_yyyymmdd.xlsx theo ngày (giờ Việt Nam) lúc tạo.</summary>
    public static string FileName(double createdUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(createdUtcMs));
        return $"Danh_sach_chat_luong_du_lieu_{f.Year:0000}{f.Month + 1:00}{f.Day:00}.xlsx";
    }

    /// <summary>Các trang của sổ.</summary>
    public static IReadOnlyList<XlsxSheet> Sheets(QualityExportInfo info, IReadOnlyList<QualityExportItem> items)
    {
        ArgumentNullException.ThrowIfNull(info);
        ArgumentNullException.ThrowIfNull(items);
        var toc = new List<IReadOnlyList<XlsxCell?>>
        {
            ReportWorkbook.Row("DANH SÁCH CHẤT LƯỢNG DỮ LIỆU HIV INFO — " + info.Meta.FullLabel),
            ReportWorkbook.Row("Tuyến công tác", info.Meta.Label),
        };
        if (info.Meta.AreaLabel.Length > 0)
        {
            toc.Add(ReportWorkbook.Row("Đơn vị / Địa bàn", info.Meta.AreaLabel));
        }

        toc.Add(ReportWorkbook.Row("Nguồn", info.Source));
        toc.Add([XlsxCell.Str("Mốc kỳ báo cáo (tính tại)"), ReportWorkbook.DateCell(info.LifeCutoff, "—")]);
        toc.Add([XlsxCell.Str("Ngày chốt dữ liệu"), ReportWorkbook.DateCell(info.Cutoff, "–")]);
        toc.Add([XlsxCell.Str("Ngày tạo"), XlsxCell.Date(ReportWorkbook.WholeSeconds(info.CreatedUtcMs), ReportWorkbook.DateTimeFormat)]);
        toc.Add(ReportWorkbook.Row("Chú thích", "Ô tô đỏ là trường gây lỗi"));
        toc.Add(ReportWorkbook.Empty);
        toc.Add(ReportWorkbook.Row("BỘ LỌC ĐANG ÁP DỤNG"));
        foreach (var (label, value) in info.Filters)
        {
            toc.Add(ReportWorkbook.Row(label, value));
        }

        toc.Add(ReportWorkbook.Row("Kỳ báo cáo", info.PeriodLabel));
        toc.Add(ReportWorkbook.Row("So sánh theo năm", info.ComparisonLabel));
        toc.Add(ReportWorkbook.Empty);
        toc.Add(ReportWorkbook.Row("STT", "Nhóm", "Mục", "Số hồ sơ", "Sheet"));

        var used = new HashSet<string>(StringComparer.Ordinal) { "muc luc" };
        var sheets = new List<XlsxSheet>();
        for (var l = 0; l < items.Count; l++)
        {
            var o = items[l];
            var name = "";
            if (o.Count > 0 && o.Table is { } t)
            {
                name = QualityAggregator.SheetName(o.Section, o.Label, l, used);
                sheets.Add(ItemSheet(name, o, t));
            }

            toc.Add([XlsxCell.Num(l + 1), XlsxCell.Str(o.Section), XlsxCell.Str(o.Label), XlsxCell.Num(o.Count),
                XlsxCell.Str(name.Length > 0 ? name : "(không có hồ sơ)")]);
        }

        return [new XlsxSheet("Muc luc", toc, [6, 30, 70, 10, 32]), .. sheets];
    }

    private static XlsxSheet ItemSheet(string name, QualityExportItem item, QualityTable t)
    {
        var rows = new List<IReadOnlyList<XlsxCell?>> { ReportWorkbook.Row($"{item.Section} — {item.Label}") };
        if (t.HasLogic)
        {
            rows.Add(ReportWorkbook.Row("Ô tô đỏ là trường gây lỗi"));
        }

        var headerRow = rows.Count;
        rows.Add([.. t.Headers.Select(h => (XlsxCell?)XlsxCell.Str(h))]);
        foreach (var r in t.Rows)
        {
            rows.Add([.. r.Select(c => (XlsxCell?)Cell(c))]);
        }

        var highlights = new HashSet<(int, int)>();
        if (t.HasLogic)
        {
            for (var r = 0; r < t.Highlights.Count; r++)
            {
                foreach (var c in t.Highlights[r])
                {
                    highlights.Add((headerRow + 1 + r, c));
                }
            }
        }

        return new XlsxSheet(name, rows, [.. t.Headers.Select(Width)])
        {
            AutoFilter = t.HasLogic && t.Headers.Count > 0
                ? $"A{headerRow + 1}:{XlsxWriter.ColumnName(t.Headers.Count - 1)}{headerRow + 1 + t.Rows.Count}"
                : null,
            Highlights = highlights,
            Freeze = (t.PatientCode ? 3 : 2, headerRow + 1),
        };
    }

    /// <summary>Độ rộng cột theo tiêu đề, như <c>zzQExport</c>.</summary>
    private static double Width(string h) => h switch
    {
        "STT" => 7,
        "Mã BN" => 16,
        "Dòng trong file HIV INFO" => 12,
        "Số lỗi logic" => 13,
        "Lỗi logic" => 44,
        "Nội dung cần rà soát" => 48,
        _ => Math.Min(30, Math.Max(12, h.Length + 2)),
    };

    private static XlsxCell Cell(QualityCell c) => c.Kind switch
    {
        QualityCellKind.Number => XlsxCell.Num(c.Number),
        QualityCellKind.Date => XlsxCell.Date(JsLocalTime.FromLocal(c.Date.Year, c.Date.Month - 1, c.Date.Day), ReportWorkbook.DateFormat),
        _ => XlsxCell.Str(c.Text),
    };
}
