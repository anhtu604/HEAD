using System.Globalization;
using Head.Domain.Js;
using Head.Engine.Hmed;
using Head.Export.Reports;
using Head.Export.Xlsx;

namespace Head.Export.Hmed;

/// <summary>
/// Đầu vào của hai tệp xuất tab Phân tích HMED: báo cáo đã lọc, thông tin gộp của các tệp nguồn, dòng bộ lọc đang áp dụng,
/// phiên bản, ảnh biểu đồ (giao diện vẽ, khóa như <c>chartKeys</c> của HEAD 1.0: trend, status, facility, pyramid, risk,
/// retention, overdue, vl, tb, ltbi, province, map).
/// </summary>
/// <param name="Report">Báo cáo của bộ lọc đang chọn.</param>
/// <param name="Meta">Thông tin gộp (tên tệp nguồn, số gộp trùng, nối ca chuyển OPC, nghi trùng).</param>
/// <param name="Filters">Dòng "Bộ lọc đang áp dụng" (<c>getFilterSummaryRows</c>); rỗng là toàn bộ dữ liệu.</param>
/// <param name="Version">Phiên bản ứng dụng (<c>ns.version</c>).</param>
/// <param name="Variant">Bản dựng (<c>ns.variant</c>, bản hợp nhất là "HEAD").</param>
/// <param name="TierLabel">Nhãn tuyến đầy đủ (<c>getTierMeta().fullLabel</c>).</param>
/// <param name="CreatedUtcMs">Lúc xuất (mili giây UTC, như <c>new Date()</c>).</param>
/// <param name="Images">Ảnh biểu đồ theo khóa; thiếu khóa là biểu đồ không có ảnh.</param>
public sealed record HmedExportInfo(
    HmedReport Report,
    HmedMergedMeta Meta,
    IReadOnlyList<(string Label, string Value)> Filters,
    string Version,
    string Variant,
    string TierLabel,
    double CreatedUtcMs,
    IReadOnlyDictionary<string, ChartImage> Images)
{
    /// <summary>Chế độ biểu đồ xu hướng đang xem: "quarter" hoặc "year" (dòng phụ của slide xu hướng).</summary>
    public string TrendMode { get; init; } = "quarter";

    /// <summary>Dòng trạng thái của bản đồ xã/phường (dòng phụ của slide bản đồ).</summary>
    public string MapStatus { get; init; } = "";
}

/// <summary>Câu chữ dùng chung của hai tệp xuất HMED (legacy/src/modules/hmed/hmed.js), giữ nguyên.</summary>
public static class HmedExportText
{
    private static readonly (string Id, string Label)[] TransferKeys =
        [("cccd", "CCCD"), ("cmnd", "CMND"), ("bhyt", "BHYT"), ("demoDx", "HT+NS+Giới+XNKĐ")];

    /// <summary><c>baseFileName</c>: tên tệp sau dấu gạch chéo cuối cùng.</summary>
    public static string BaseFileName(string? name)
    {
        var s = HmedText.Clean(name);
        if (s.Length == 0)
        {
            return "";
        }

        var last = s.Split('\\', '/')[^1];
        return last.Length > 0 ? last : s;
    }

    /// <summary>Tên các tệp nguồn (bỏ tên rỗng).</summary>
    public static IReadOnlyList<string> SourceNames(HmedMergedMeta meta) =>
        [.. meta.Files.Select(BaseFileName).Where(s => s.Length > 0)];

    /// <summary><c>formatTransferNotePart</c>: "Nối n ca chuyển OPC (CCCD a · …)", rỗng khi không nối ca nào.</summary>
    public static string TransferNotePart(HmedMergedMeta meta)
    {
        ArgumentNullException.ThrowIfNull(meta);
        if (meta.TransferMergedCount <= 0)
        {
            return "";
        }

        var parts = TransferKeys
            .Where(k => meta.TransferMergedByKey.GetValueOrDefault(k.Id) > 0)
            .Select(k => k.Label + " " + HmedInsights.Int(meta.TransferMergedByKey[k.Id]))
            .ToList();
        return "Nối " + HmedInsights.Int(meta.TransferMergedCount) + " ca chuyển OPC" + (parts.Count > 0 ? " (" + string.Join(" · ", parts) + ")" : "");
    }

    /// <summary><c>buildPptSourceLine</c>: dòng tệp nguồn và gộp trùng của slide bìa.</summary>
    public static string PptSourceLine(HmedMergedMeta meta)
    {
        ArgumentNullException.ThrowIfNull(meta);
        var names = SourceNames(meta);
        var transfer = TransferNotePart(meta);
        var filePart = names.Count > 0 ? $"File nguồn ({names.Count}): {string.Join("; ", names)}" : "Nguồn: HMED đã nạp";
        var dedupPart = "Gộp trùng giữa các file: " + HmedInsights.Int(meta.MergedPatientsCount) + " BN"
            + (transfer.Length > 0 ? " · " + transfer : "")
            + (meta.SuspectedDuplicates > 0 ? " · Nghi trùng: " + HmedInsights.Int(meta.SuspectedDuplicates) : "");
        return filePart + " · " + dedupPart;
    }

    /// <summary>Phạm vi lọc một dòng ("Nhãn: giá trị · …"), không lọc là "Toàn bộ dữ liệu HMED".</summary>
    public static string FilterText(IReadOnlyList<(string Label, string Value)> filters) =>
        filters.Count > 0 ? string.Join(" · ", filters.Select(f => f.Label + ": " + f.Value)) : "Toàn bộ dữ liệu HMED";

    /// <summary>
    /// <c>getFilterSummaryRows</c>: một dòng cho mỗi bộ lọc đang thu hẹp (chọn một phần các lựa chọn), tên lựa chọn theo thứ
    /// tự của bộ lọc, quá ba mục thì hai mục đầu và "(+n)"; rồi khoảng ngày bắt đầu ARV.
    /// </summary>
    public static IReadOnlyList<(string Label, string Value)> FilterRows(
        HmedFilterOptions options, HmedFilters filters, bool emptyMeansNone = false)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(filters);
        var rows = new List<(string, string)>();
        foreach (var (label, opts, selected) in new[]
        {
            ("Cơ sở", options.Facilities, filters.Facilities),
            ("Tỉnh thường trú", options.Provinces, filters.Provinces),
            ("Xã thường trú", options.Communes, filters.Communes),
            ("Giới tính", options.Sexes, filters.Sexes),
            ("Nhóm tuổi", options.Ages, filters.Ages),
            ("Đối tượng", options.Risks, filters.Risks),
        })
        {
            // LECH-32: ghi rõ phạm vi rỗng do người dùng bỏ chọn toàn bộ.
            if (emptyMeansNone && selected is { Count: 0 })
            {
                rows.Add((label, "0 mục"));
                continue;
            }

            if (selected is null || opts.Count == 0 || opts.All(o => selected.Contains(o.Value)))
            {
                continue;
            }

            var names = opts.Where(o => selected.Contains(o.Value)).Select(o => o.Label).ToList();
            rows.Add((label, names.Count <= 3 ? string.Join(", ", names) : $"{string.Join(", ", names.Take(2))} (+{names.Count - 2})"));
        }

        if (filters.ArvFrom.Length > 0 || filters.ArvTo.Length > 0)
        {
            rows.Add(("Bắt đầu ARV", $"{(filters.ArvFrom.Length > 0 ? IsoVi(filters.ArvFrom) : "…")} – {(filters.ArvTo.Length > 0 ? IsoVi(filters.ArvTo) : "…")}"));
        }

        return rows;
    }

    /// <summary>Dòng trạng thái của bản đồ xã (<c>renderMapSection</c>), dòng phụ của slide bản đồ.</summary>
    /// <param name="map">Bản đồ của báo cáo (null khi không có BN đang quản lý có tỉnh thường trú).</param>
    /// <param name="managed">Tổng BN đang quản lý của bộ lọc.</param>
    public static string MapStatus(HmedMapView? map, int managed)
    {
        if (map is null)
        {
            return "Không có bệnh nhân đang quản lý có địa chỉ thường trú để vẽ bản đồ.";
        }

        if (map.ProvinceName.Length == 0)
        {
            return "Không tìm thấy ranh giới bản đồ cho tỉnh đã chọn.";
        }

        return $"Đang hiển thị {map.ProvinceName}: đã ghép {HmedInsights.Int(map.Matched)} BN đang quản lý vào "
            + $"{HmedInsights.Int(map.CommunesWithPatients)}/{HmedInsights.Int(map.TotalCommunes)} xã/phường"
            + (map.Unmatched != 0 ? $" ({HmedInsights.Int(map.Unmatched)} BN chưa khớp tên xã trên bản đồ)" : "")
            + $" · Tổng đang quản lý toàn bộ lọc: {HmedInsights.Int(managed)} BN.";
    }

    /// <summary><c>fmtIsoVi</c>: "yyyy-mm-dd" thành "dd/mm/yyyy"; không phải ngày thì "–".</summary>
    public static string IsoVi(string? iso) =>
        TryIso(iso, out var d) ? d.ToString("dd'/'MM'/'yyyy", CultureInfo.InvariantCulture) : "–";

    internal static bool TryIso(string? iso, out DateOnly date) =>
        DateOnly.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);

    /// <summary>Phần ngày của tên tệp: ngày chốt bỏ gạch nối, không có thì "HMED".</summary>
    internal static string Day(string? cutoff)
    {
        var day = (cutoff ?? "").Replace("-", "", StringComparison.Ordinal);
        return day.Length > 0 ? day : "HMED";
    }
}

/// <summary>
/// Sổ Excel "Tong_hop_HMED" của HEAD 1.0 (<c>exportExcel</c> trong legacy/src/modules/hmed/hmed.js): tám trang số liệu tổng hợp
/// không định danh (<c>buildExcelSheetsData</c>), độ rộng cột theo độ dài chữ (<c>autoCols</c>, 10 đến 48 ký tự); SheetJS ghi
/// sổ, rồi JSZip thêm ảnh biểu đồ cạnh bảng số của từng trang (<c>embedPngsIntoXlsx</c>). Ở đây dựng cùng các phần theo cùng
/// thứ tự.
/// </summary>
public static class HmedWorkbook
{
    private const string XmlHeader = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";
    private const string OfficeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const string PackageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    private const string DrawingNs = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
    private const string MainNs = "http://schemas.openxmlformats.org/drawingml/2006/main";
    private const string DrawingType = "application/vnd.openxmlformats-officedocument.drawing+xml";

    /// <summary>Một trang: tên, các dòng và khóa ảnh biểu đồ đặt cạnh bảng.</summary>
    public sealed record Sheet(string Name, IReadOnlyList<IReadOnlyList<XlsxCell?>> Rows, IReadOnlyList<string> ChartKeys);

    /// <summary>Tên tệp: Tong_hop_HMED_yyyymmdd.xlsx theo ngày chốt.</summary>
    public static string FileName(string? cutoff) => $"Tong_hop_HMED_{HmedExportText.Day(cutoff)}.xlsx";

    /// <summary>Nội dung tệp .xlsx.</summary>
    public static byte[] Write(HmedExportInfo info) => XlsxWriter.Pack(Parts(info));

    /// <summary>Các phần của tệp theo thứ tự trong tệp zip của JSZip (mục thư mục kết thúc bằng "/", nội dung rỗng).</summary>
    public static IReadOnlyList<(string Path, byte[] Data)> Parts(HmedExportInfo info)
    {
        ArgumentNullException.ThrowIfNull(info);
        var sheets = Sheets(info);
        var drawings = new List<(int SheetNumber, int StartCol, List<ChartImage> Images)>();
        for (var i = 0; i < sheets.Count; i++)
        {
            var images = sheets[i].ChartKeys.Select(k => info.Images.GetValueOrDefault(k)).OfType<ChartImage>().ToList();
            if (images.Count > 0)
            {
                var maxCols = sheets[i].Rows.Aggregate(3, (m, r) => Math.Max(m, r.Count));
                drawings.Add((i + 1, maxCols + 1, images));
            }
        }

        var xlsx = sheets.Select(s => new XlsxSheet(JsString.Slice(s.Name, 0, 31), s.Rows, AutoCols(s.Rows.Skip(1)))).ToList();
        var zip = new ZipParts(XlsxWriter.Parts(xlsx).Select(p => (p.Path, System.Text.Encoding.UTF8.GetBytes(p.Content))));
        if (drawings.Count == 0)
        {
            return zip.All;
        }

        var overrides = new List<string>();
        var counter = 0;
        for (var d = 0; d < drawings.Count; d++)
        {
            var (sheetNumber, startCol, images) = drawings[d];
            var drawingFile = $"drawing{d + 1}.xml";
            var sheetFile = $"sheet{sheetNumber}.xml";
            var sheetPath = "xl/worksheets/" + sheetFile;
            zip.Set(sheetPath, ReplaceFirst(zip.Text(sheetPath), "</worksheet>", $"<drawing xmlns:r=\"{OfficeRel}\" r:id=\"rId1\"/></worksheet>"));
            zip.Set(
                $"xl/worksheets/_rels/{sheetFile}.rels",
                XmlHeader + $"<Relationships xmlns=\"{PackageRel}\"><Relationship Id=\"rId1\" Type=\"{OfficeRel}/drawing\" Target=\"../drawings/{drawingFile}\"/></Relationships>");

            var rels = new System.Text.StringBuilder();
            var anchors = new System.Text.StringBuilder();
            var rowOffset = 1;
            for (var i = 0; i < images.Count; i++)
            {
                counter++;
                var rId = $"rId{i + 1}";
                var media = $"image{counter}.png";
                const int pxW = 760;
                var pxH = (long)JsNumber.Round(pxW * images[i].Ratio);
                zip.Set("xl/media/" + media, images[i].Png);
                rels.Append($"<Relationship Id=\"{rId}\" Type=\"{OfficeRel}/image\" Target=\"../media/{media}\"/>");
                anchors.Append($"<xdr:oneCellAnchor><xdr:from><xdr:col>{startCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>{rowOffset}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>")
                    .Append($"<xdr:ext cx=\"{pxW * 9525}\" cy=\"{(pxH * 9525).ToString(CultureInfo.InvariantCulture)}\"/>")
                    .Append($"<xdr:pic><xdr:nvPicPr><xdr:cNvPr id=\"{i + 2}\" name=\"Chart {counter}\"/><xdr:cNvPicPr/></xdr:nvPicPr>")
                    .Append($"<xdr:blipFill><a:blip r:embed=\"{rId}\"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>")
                    .Append("<xdr:spPr><a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>")
                    .Append("<xdr:clientData/></xdr:oneCellAnchor>");
                rowOffset += (int)Math.Ceiling(pxH / 20.0) + 3;
            }

            zip.Set("xl/drawings/" + drawingFile, XmlHeader + $"<xdr:wsDr xmlns:xdr=\"{DrawingNs}\" xmlns:a=\"{MainNs}\" xmlns:r=\"{OfficeRel}\">{anchors}</xdr:wsDr>");
            zip.Set($"xl/drawings/_rels/{drawingFile}.rels", XmlHeader + $"<Relationships xmlns=\"{PackageRel}\">{rels}</Relationships>");
            overrides.Add($"<Override PartName=\"/xl/drawings/{drawingFile}\" ContentType=\"{DrawingType}\"/>");
        }

        const string typesPath = "[Content_Types].xml";
        var types = zip.Text(typesPath);
        var pngDefault = types.Contains("Extension=\"png\"", StringComparison.Ordinal) ? "" : "<Default Extension=\"png\" ContentType=\"image/png\"/>";
        zip.Set(typesPath, ReplaceFirst(types, "</Types>", pngDefault + string.Concat(overrides) + "</Types>"));
        return zip.All;
    }

    /// <summary><c>autoCols</c>: độ dài chữ của ô cộng 2 (ô ngày 14, có giờ 20), ít nhất 10, nhiều nhất 48 ký tự.</summary>
    public static IReadOnlyList<double> AutoCols(IEnumerable<IReadOnlyList<XlsxCell?>> rows)
    {
        var widths = new List<double>();
        foreach (var row in rows)
        {
            for (var c = 0; c < row.Count; c++)
            {
                var len = row[c] is { } cell
                    ? cell.Kind switch
                    {
                        XlsxCellKind.Date => (cell.Format is { } z && z.Contains("hh", StringComparison.Ordinal) ? 18 : 12) + 2,
                        XlsxCellKind.Number => JsNumber.ToString(cell.Number).Length + 2,
                        _ => (cell.Text ?? "").Length + 2,
                    }
                    : 2;
                if (c == widths.Count)
                {
                    widths.Add(0);
                }

                widths[c] = Math.Min(48, Math.Max(widths[c] == 0 ? 10 : widths[c], len));
            }
        }

        return widths;
    }

    /// <summary><c>buildExcelSheetsData</c>: tám trang theo thứ tự.</summary>
    public static IReadOnlyList<Sheet> Sheets(HmedExportInfo info)
    {
        ArgumentNullException.ThrowIfNull(info);
        var report = info.Report;
        var kpi = report.Kpi;
        var quality = report.Quality;
        var meta = info.Meta;
        var sources = HmedExportText.SourceNames(meta);
        var transfer = HmedExportText.TransferNotePart(meta);
        var dedupNote = "Đã gộp " + HmedInsights.Int(meta.MergedPatientsCount) + " bệnh nhân trùng giữa các file"
            + (transfer.Length > 0 ? " · " + transfer : "")
            + (meta.SuspectedDuplicates > 0 ? " · " + HmedInsights.Int(meta.SuspectedDuplicates) + " nghi trùng" : "");

        var overview = new List<IReadOnlyList<XlsxCell?>>
        {
            R("BÁO CÁO TỔNG HỢP PHÂN TÍCH ĐIỀU TRỊ HMED (KHÔNG ĐỊNH DANH)"),
            R("Phiên bản", $"HEAD v{info.Version} ({info.Variant})"),
            C(S("Ngày chốt số liệu"), HmedExportText.TryIso(report.CutoffDate, out var cut)
                ? ReportWorkbook.DateCell(cut, "–") : S(HmedExportText.IsoVi(report.CutoffDate))),
            R("Các file nguồn HMED", sources.Count > 0 ? string.Join("; ", sources) : "HMED đã nạp"),
            R("Khử trùng giữa các file", dedupNote),
            C(S("Thời điểm xuất"), XlsxCell.Date(ReportWorkbook.WholeSeconds(info.CreatedUtcMs), ReportWorkbook.DateTimeFormat)),
            R(),
            R("BỘ LỌC ĐANG ÁP DỤNG"),
        };
        overview.AddRange(info.Filters.Count > 0 ? info.Filters.Select(f => R(f.Label, f.Value)) : [R("Phạm vi", "Toàn bộ dữ liệu HMED")]);
        overview.AddRange(
        [
            R(),
            R("CHỈ SỐ KPI TỔNG HỢP"),
            R("Chỉ số", "Giá trị", "Ghi chú / Mẫu số"),
            [S("Tổng BN"), N(kpi.Total), S(kpi.UniqueUuids != 0 && kpi.UniqueUuids != kpi.Total ? $"UUID duy nhất: {I(kpi.UniqueUuids)}" : "")],
            [S("Đang điều trị (tại chỗ)"), N(kpi.Active), S($"Tổng đang quản lý (+ chuyển đến): {I(kpi.Managed)}")],
            [S("Chuyển đến (đang điều trị)"), N(kpi.TransferredIn), S($"Tổng hồ sơ loại chuyển tuyến/đến: {I(kpi.TransferredInAll)}")],
            [S("Chuyển đi"), N(kpi.TransferredOut), S(HmedInsights.Pct(kpi.TransferredOut, kpi.Total))],
            [S("Bỏ trị / Mất dấu"), N(kpi.Lost), S($"Lý do KT: {I(kpi.LostByReason)} | Quá hẹn >90 ngày: {I(kpi.LostByOverdue)}")],
            [S("Thiếu ngày khám"), N(kpi.MissingVisit), S($"{HmedInsights.Pct(kpi.MissingVisit, kpi.Total)} (không tính đang điều trị, không tính mất dấu)")],
            [S("Tử vong"), N(kpi.Deaths), S(HmedInsights.Pct(kpi.Deaths, kpi.Total))],
            [S("Chưa có đợt điều trị"), N(kpi.NoEpisode), S(HmedInsights.Pct(kpi.NoEpisode, kpi.Total))],
            [S(HmedStatus.ArvUnknown), N(kpi.ArvUnknown), S(HmedInsights.Pct(kpi.ArvUnknown, kpi.Total))],
            [S(HmedStatus.Stopped), N(kpi.Stopped), S(HmedInsights.Pct(kpi.Stopped, kpi.Total))],
            [S("Mới điều trị trong kỳ"), N(kpi.NewInPeriod), S(kpi.NewPeriodLabel)],
            [S("% có XN TLVR trong 12 tháng"), RatePct(kpi.Vl12mPct), S($"{I(kpi.Vl12mCount)}/{I(kpi.Managed)} BN đang quản lý")],
            [S("% ức chế TLVR (<1.000)"), RatePct(kpi.VlSuppressedPct), S($"{I(kpi.VlSuppressedCount)}/{I(kpi.VlInterpretableCount)} có kết quả đọc được")],
            R(),
            R("NHẬN ĐỊNH TỰ ĐỘNG (DỮ KIỆN + CÂU HỎI RÀ SOÁT)"),
            R("Chủ đề", "Dữ kiện", "Câu hỏi rà soát"),
        ]);
        overview.AddRange(report.Insights.Select(it => R(it.Title, it.Fact, it.Question)));

        var statusFac = new List<IReadOnlyList<XlsxCell?>>
        {
            R("CƠ CẤU 7 TRẠNG THÁI ĐIỀU TRỊ (LOẠI TRỪ LẪN NHAU)"),
            R("Trạng thái", "Số BN", "Tỷ lệ (%)"),
        };
        foreach (var st in HmedStatus.Order)
        {
            var n = report.Status6.GetValueOrDefault(st);
            statusFac.Add([S(st), N(n), N(kpi.Total != 0 ? Fixed1(n / (double)kpi.Total * 100) : 0)]);
        }

        statusFac.Add([S("Tổng cộng"), N(kpi.Total), N(100)]);
        statusFac.Add(R());
        statusFac.Add(R("TRẠNG THÁI ĐIỀU TRỊ THEO CƠ SỞ (OPC)"));
        statusFac.Add([S("Cơ sở điều trị"), .. HmedStatus.Order.Select(S), S("Tổng BN")]);
        foreach (var f in report.ByFacility)
        {
            statusFac.Add([S(f.Facility), .. HmedStatus.Order.Select(st => N(f.Statuses.GetValueOrDefault(st))), N(f.Total)]);
        }

        var trend = new List<IReadOnlyList<XlsxCell?>>
        {
            R("XU HƯỚNG BỆNH NHÂN BẮT ĐẦU ARV THEO NĂM"),
            R("Năm", "BN mới bắt đầu ARV", "Tất cả loại BN bắt đầu ARV"),
        };
        trend.AddRange(report.Trend.ByYear.Select(x => (IReadOnlyList<XlsxCell?>)[S(x.Label), N(x.NewCount), N(x.AllCount)]));
        trend.Add(R());
        trend.Add(R("XU HƯỚNG BỆNH NHÂN BẮT ĐẦU ARV THEO QUÝ"));
        trend.Add(R("Quý", "BN mới bắt đầu ARV", "Tất cả loại BN bắt đầu ARV"));
        trend.AddRange(report.Trend.ByQuarter.Select(x => (IReadOnlyList<XlsxCell?>)[S(x.Label), N(x.NewCount), N(x.AllCount)]));

        var pyramid = report.Pyramid;
        var demo = new List<IReadOnlyList<XlsxCell?>>
        {
            R("THÁP TUỔI – GIỚI BỆNH NHÂN ĐANG QUẢN LÝ (ĐANG ĐT + CHUYỂN ĐẾN)"),
            R("Nhóm tuổi", "Nam", "Nữ", "Tổng"),
        };
        for (var i = 0; i < pyramid.Bands.Count; i++)
        {
            demo.Add([S(pyramid.Bands[i]), N(pyramid.Male[i]), N(pyramid.Female[i]), N(pyramid.Male[i] + pyramid.Female[i])]);
        }

        demo.Add([S("Thiếu tuổi / giới"), N(pyramid.UnknownAge), N(pyramid.UnknownSex), N(pyramid.UnknownAge + pyramid.UnknownSex)]);
        demo.Add(R());
        demo.Add(R("PHÂN BỐ THEO 16 NHÓM ĐỐI TƯỢNG (1 HỒ SƠ CÓ THỂ THUỘC NHIỀU NHÓM)"));
        demo.Add(R("Nhóm đối tượng", "Số lượt hồ sơ", "Tỷ lệ trên Tổng BN (%)"));
        demo.AddRange(report.Risk.Select(x => (IReadOnlyList<XlsxCell?>)[S(x.Label), N(x.Count), N(Fixed1(x.Pct * 100))]));

        var retention = report.Retention;
        var overdue = report.Overdue;
        static IEnumerable<XlsxCell?> Ret(HmedRetention r) =>
            [N(r.Eligible), N(r.Retained), N(r.Discontinued), N(r.Unknown), RatePct(r.Rate)];
        var retOver = new List<IReadOnlyList<XlsxCell?>>
        {
            R("GIỮ CHÂN ĐIỀU TRỊ 6 / 12 / 24 THÁNG THEO COHORT BẮT ĐẦU ARV (BỆNH NHÂN MỚI)"),
            R("Định nghĩa: Đủ thời gian quan sát tính đến ngày chốt; Tỷ lệ = Giữ chân / (Giữ chân + Dừng); hồ sơ thiếu bằng chứng tái khám xếp Chưa xác định."),
            R("Cohort (Năm)", "Đủ ĐK 6T", "Giữ chân 6T", "Dừng 6T", "Chưa XĐ 6T", "Tỷ lệ 6T (%)", "Đủ ĐK 12T", "Giữ chân 12T", "Dừng 12T", "Chưa XĐ 12T", "Tỷ lệ 12T (%)", "Đủ ĐK 24T", "Giữ chân 24T", "Dừng 24T", "Chưa XĐ 24T", "Tỷ lệ 24T (%)"),
        };
        retOver.AddRange(retention.ByCohort.Select(c => (IReadOnlyList<XlsxCell?>)[S(c.Cohort), .. Ret(c.M6), .. Ret(c.M12), .. Ret(c.M24)]));
        retOver.Add([S("Tổng cộng"), .. Ret(retention.Overall.M6), .. Ret(retention.Overall.M12), .. Ret(retention.Overall.M24)]);
        retOver.AddRange(
        [
            R(),
            R("QUÁ HẠN TÁI KHÁM THEO KHOẢNG NGÀY (ĐẾN NGÀY CHỐT)"),
            R("Nhóm quá hạn", "Số BN"),
            [S("Quá hạn ≤ 30 ngày"), N(overdue.Le30)],
            [S("Quá hạn 31 – 90 ngày"), N(overdue.D31To90)],
            [S("Quá hạn > 90 ngày"), N(overdue.Gt90)],
            [S("Tổng quá hạn"), N(overdue.TotalOverdue)],
            [S("Đúng hẹn / chưa đến hạn"), N(overdue.OnTime)],
            [S("Thiếu ngày hẹn"), N(overdue.NoAppt)],
        ]);

        var tb = report.Tb;
        var ltbi = report.Ltbi;
        var vlTb = new List<IReadOnlyList<XlsxCell?>>
        {
            R("XÉT NGHIỆM TẢI LƯỢNG VI RÚT (TLVR) THEO NĂM"),
            R("Năm", "Có XN TLVR", "Đọc được kết quả", "Ức chế (<1.000)", "Không phát hiện", "Tỷ lệ ức chế (%)"),
        };
        vlTb.AddRange(report.VlByYear.Select(v => (IReadOnlyList<XlsxCell?>)
            [S(v.Year), N(v.Tested), N(v.Interpretable), N(v.Suppressed), N(v.Undetected), RatePct(v.SupPct)]));
        vlTb.AddRange(
        [
            R(),
            R("SÀNG LỌC VÀ ĐIỀU TRỊ LAO"),
            R("Chỉ số", "Số BN", "Tỷ lệ trên BN có đợt ĐT (%)"),
            [S("BN có đợt điều trị"), N(tb.WithEpisode), N(100)],
            [S("Được sàng lọc lao"), N(tb.Screened), RatePct(tb.ScreenedPct)],
            [S("Điều trị lao"), N(tb.Treated), RatePct(tb.TreatedPct)],
        ]);
        if (ltbi.HasData)
        {
            vlTb.AddRange(
            [
                R(),
                R("ĐIỀU TRỊ LAO TIỀM ẨN (TPT)"),
                R("Chỉ số", "Số BN"),
                [S("BN đang quản lý chưa mắc lao"), N(ltbi.Eligible)],
                [S("Được điều trị lao tiềm ẩn"), N(ltbi.Treated)],
                [S("Hoàn thành lao tiềm ẩn"), N(ltbi.Completed)],
            ]);
        }

        var j = report.Jurisdiction;
        var geo = new List<IReadOnlyList<XlsxCell?>>
        {
            R("PHÂN BỐ BN ĐANG QUẢN LÝ THEO ĐỊA BÀN THƯỜNG TRÚ"),
            R("Tỉnh tham chiếu (cơ sở)", j.LocalProvinceLabel),
            C(S("Trong tỉnh"), N(j.InProvince), S(HmedInsights.Pct(j.InProvince, kpi.Managed))),
            C(S("Ngoại tỉnh"), N(j.OutProvince), S(HmedInsights.Pct(j.OutProvince, kpi.Managed))),
            C(S("Không rõ tỉnh"), N(j.UnknownProvince), S(HmedInsights.Pct(j.UnknownProvince, kpi.Managed))),
            R(),
            R("PHÂN BỐ BN ĐANG QUẢN LÝ THEO TỈNH THƯỜNG TRÚ"),
            R("Tỉnh/TP (sau quy đổi)", "Phân loại", "Số BN đang quản lý", "Tỷ lệ (%)"),
        };
        geo.AddRange(j.ByProvince.Select(p => (IReadOnlyList<XlsxCell?>)
        [
            S(p.Province),
            S(p.NormKey.Length == 0 ? HmedText.Unknown : p.IsLocal ? "Trong tỉnh" : "Ngoại tỉnh"),
            N(p.Count),
            N(kpi.Managed != 0 ? Fixed1(p.Count / (double)kpi.Managed * 100) : 0),
        ]));
        geo.Add(R());
        geo.Add(R("PHÂN BỐ BN ĐANG QUẢN LÝ THEO XÃ/PHƯỜNG THƯỜNG TRÚ"));
        geo.Add(R("Tỉnh/TP", "Xã/Phường", "Số BN đang quản lý"));
        geo.AddRange(j.ByCommune.Select(c => (IReadOnlyList<XlsxCell?>)[S(c.ProvinceLabel), S(c.CommuneLabel), N(c.Count)]));

        IReadOnlyList<XlsxCell?> Q(string label, int count, string note) =>
            [S(label), N(count), N(quality.Total != 0 ? Fixed1(count / (double)quality.Total * 100) : 0), S(note)];
        var qualitySheet = new List<IReadOnlyList<XlsxCell?>>
        {
            R("CHẤT LƯỢNG DỮ LIỆU HMED (TỔNG HỢP, KHÔNG ĐỊNH DANH)"),
            R("Tiêu chí kiểm tra", "Số hồ sơ", "Tỷ lệ (%)", "Ghi chú"),
            Q("Thiếu năm sinh", quality.MissingBirthYear, ""),
            Q("Thiếu địa chỉ thường trú (Tỉnh hoặc Xã)", quality.MissingPermanentAddress, ""),
            Q("Thiếu địa chỉ tạm trú (Tỉnh hoặc Xã)", quality.MissingCurrentAddress, ""),
            Q("Thiếu nhóm đối tượng", quality.MissingRisk, ""),
            Q("Ngày hẹn tái khám < Ngày khám gần nhất", quality.AppointmentBeforeVisit, ""),
            Q("Có ngày kết thúc nhưng không có lý do", quality.EndDateNoReason, ""),
            Q("CMND 9 số cần đổi sang CCCD 12 số", quality.Cmnd9, "HEADLink.validateIdOpc"),
            Q("CCCD 12 số sai cấu trúc / sai định dạng giấy tờ", quality.CccdInvalidTotal, $"CCCD lỗi: {I(quality.CccdErrors)} | Sai định dạng: {I(quality.InvalidFormat)}"),
            Q("Dòng có UUID lặp trong sheet bệnh nhân", quality.DuplicateUuidRows, ""),
            Q("Có đợt ĐT nhưng thiếu ngày khám hoặc ngày hẹn", quality.MissingVisitOrAppointment, ""),
            Q("Ngày bắt đầu ARV < Ngày XNKĐ HIV", quality.ArvBeforeDiagnosis, ""),
            Q("Ngày kết thúc < Ngày bắt đầu đợt", quality.EpisodeEndBeforeStart, ""),
            Q("Thiếu CMND/CCCD", quality.MissingId, ""),
        };

        return
        [
            new("Tong_quan", overview, []),
            new("Trang_thai_Co_so", statusFac, ["status", "facility"]),
            new("Xu_huong_ARV", trend, ["trend"]),
            new("Tuoi_Gioi_Doi_tuong", demo, ["pyramid", "risk"]),
            new("Giu_chan_Qua_han", retOver, ["retention", "overdue"]),
            new("TLVR_Lao", vlTb, ["vl", "tb", "ltbi"]),
            new("Dia_ban_Tinh_Xa", geo, ["province", "map"]),
            new("Chat_luong_DL", qualitySheet, []),
        ];
    }

    private static XlsxCell? S(string s) => XlsxCell.Str(s);

    private static IReadOnlyList<XlsxCell?> C(params XlsxCell?[] cells) => cells;

    private static XlsxCell? N(double n) => XlsxCell.Num(n);

    private static IReadOnlyList<XlsxCell?> R(params string[] cells) => [.. cells.Select(S)];

    /// <summary>Số nguyên trong chuỗi mẫu của JS (<c>${n}</c>).</summary>
    private static string I(int n) => n.ToString(CultureInfo.InvariantCulture);

    /// <summary><c>Number(x.toFixed(1))</c>.</summary>
    private static double Fixed1(double x) => JsNumber.ParseFloat(JsNumber.ToFixed(x, 1));

    /// <summary><c>rate == null ? "" : Number((rate * 100).toFixed(1))</c>.</summary>
    private static XlsxCell? RatePct(double? rate) => rate is { } r ? N(Fixed1(r * 100)) : S("");

    private static string ReplaceFirst(string s, string find, string with)
    {
        var at = s.IndexOf(find, StringComparison.Ordinal);
        return at < 0 ? s : s[..at] + with + s[(at + find.Length)..];
    }
}
