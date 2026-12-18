using System.Globalization;
using Head.Domain.Js;
using Head.Engine.Epi;
using Head.Engine.Reports;
using Head.Engine.Text;
using Head.Engine.Tiers;
using Head.Export.Nd30;
using Head.Export.Xlsx;

namespace Head.Export.Reports;

/// <summary>Thể thức ghi đè của báo cáo Phụ lục 4 (trống là dùng mặc định theo tuyến).</summary>
public sealed record Tt07HeaderOverride(string ParentAgency, string IssuingAgency, string SignerTitle);

/// <summary>Thông tin ngữ cảnh khi xuất Phụ lục 4 Thông tư 07/2023/TT-BYT ra Word và Excel.</summary>
public sealed record Tt07ExportInfo(
    Tier? Tier,
    string SourceFileName,
    IReadOnlyList<(string Label, string Value)> Filters,
    DateOnly DocumentDate,
    double ExportUtcMs,
    Tt07HeaderOverride? HeaderOverride = null);

/// <summary>
/// Xuất Phụ lục 4 Thông tư 07/2023/TT-BYT (văn bản hợp nhất) ra Word (.docx, tái sử dụng lõi dựng Word ở
/// <see cref="Nd30Word"/>) và Excel (.xlsx, cùng nội dung qua <see cref="XlsxWriter"/>).
/// </summary>
public static class Tt07Export
{
    /// <summary>Tên tệp mặc định: <c>Phu_luc_4_TT07_Q3_2026_yyyyMMdd.docx|xlsx</c> hoặc <c>Phu_luc_4_TT07_2026_yyyyMMdd.docx|xlsx</c>.</summary>
    public static string FileName(Tt07Period period, double exportUtcMs, string ext) =>
        $"Phu_luc_4_TT07_{period.FileToken}_{Nd30Format.DateStamp(exportUtcMs)}.{ext}";

    /// <summary>
    /// Mục "Kính gửi" theo tuyến:
    /// xã gửi cơ quan giám sát cấp tỉnh; tỉnh gửi Cục Phòng bệnh và Viện phụ trách; Viện gửi Cục Phòng bệnh; Trung ương gửi Bộ Y tế.
    /// </summary>
    public static string Recipient(Tier? tier)
    {
        if (tier is null)
        {
            var inst = TierScope.ProvinceInstitute(null);
            return inst is not null
                ? $"Cục Phòng bệnh – Bộ Y tế; {inst.Name}"
                : "Cục Phòng bệnh – Bộ Y tế; Viện phụ trách khu vực";
        }

        switch (tier.Id)
        {
            case TierIds.Commune:
                var prov = TextNormalizer.Clean(tier.Area.ProvinceName);
                return prov.Length > 0
                    ? $"Trung tâm Kiểm soát bệnh tật {prov}"
                    : "Trung tâm Kiểm soát bệnh tật tỉnh/thành phố (Cơ quan giám sát dịch cấp tỉnh)";

            case TierIds.Province:
                var provInst = TierScope.ProvinceInstitute(tier);
                return provInst is not null
                    ? $"Cục Phòng bệnh – Bộ Y tế; {provInst.Name}"
                    : "Cục Phòng bệnh – Bộ Y tế; Viện phụ trách khu vực";

            case TierIds.Institute:
                return "Cục Phòng bệnh – Bộ Y tế";

            case TierIds.Central:
                return "Bộ Y tế";

            default:
                return "Cục Phòng bệnh – Bộ Y tế";
        }
    }

    /// <summary>Thể thức đầu văn bản mặc định theo tuyến (đơn vị chủ quản, đơn vị ban hành, chức danh người ký, số văn bản, địa danh).</summary>
    public static (string Parent, string Unit, string Signer, string DocNumber, string Place) DefaultHeader(Tier? tier)
    {
        var tierId = tier?.Id ?? TierIds.Province;
        switch (tierId)
        {
            case TierIds.Commune:
                var commune = TextNormalizer.Clean(tier?.Area.CommuneName);
                var commUpper = commune.Length > 0 ? JsString.ToUpper(commune) : "XÃ/PHƯỜNG ......";
                var xaPlace = commune.Length > 0
                    ? commune
                    : TextNormalizer.StripProvincePrefix(TextNormalizer.Clean(tier?.Area.ProvinceName));
                return (
                    $"ỦY BAN NHÂN DÂN {commUpper}",
                    $"TRẠM Y TẾ {commUpper}",
                    "TRƯỞNG TRẠM",
                    "Số:        /BC-TYT",
                    xaPlace.Length > 0 ? xaPlace : "......");

            case TierIds.Institute:
                var inst = TierScope.SelectedInstitute(tier);
                var vienDef = Nd30Tier.DefaultHeader(TierIds.Institute, inst?.Name);
                var vienPlace = inst?.Id switch
                {
                    "NIHE" => "Hà Nội",
                    "IPHCM" => "TP. Hồ Chí Minh",
                    "IPNT" => "Khánh Hòa",
                    "TIHE" => "Đắk Lắk",
                    _ => "......",
                };
                return (vienDef.Parent, vienDef.Unit, vienDef.Signer, vienDef.DocNumber, vienPlace);

            case TierIds.Central:
                var twDef = Nd30Tier.DefaultHeader(TierIds.Central, null);
                return (twDef.Parent, twDef.Unit, twDef.Signer, twDef.DocNumber, "Hà Nội");

            default:
                var provName = TextNormalizer.Clean(tier?.Area.ProvinceName);
                var provShort = TextNormalizer.StripProvincePrefix(provName);
                var place = TextNormalizer.ProvinceKey(provName) == "ho chi minh"
                    ? "TP. Hồ Chí Minh"
                    : provShort.Length > 0 ? provShort : "......";
                var tinhDef = Nd30Tier.DefaultHeader(TierIds.Province, null);
                var parent = provName.Length > 0 ? $"SỞ Y TẾ {JsString.ToUpper(provName)}" : tinhDef.Parent;
                return (parent, tinhDef.Unit, tinhDef.Signer, tinhDef.DocNumber, place);
        }
    }

    private static (string Parent, string Unit, string Signer, string DocNumber, string PlaceDate, string RecipientText) ResolveHeader(Tt07ExportInfo info)
    {
        var def = DefaultHeader(info.Tier);
        var ov = info.HeaderOverride;
        static string Or(string? a, string b) => !string.IsNullOrWhiteSpace(a) ? a.Trim() : b;

        var parent = Or(ov?.ParentAgency, def.Parent);
        var unit = Or(ov?.IssuingAgency, def.Unit);
        var signer = Or(ov?.SignerTitle, def.Signer);
        var d = info.DocumentDate;
        var placeDate = string.Create(CultureInfo.InvariantCulture, $"{def.Place}, ngày {d.Day:00} tháng {d.Month:00} năm {d.Year}");
        return (parent, unit, signer, def.DocNumber, placeDate, Recipient(info.Tier));
    }

    private static readonly HashSet<string> KeepPair = new(StringComparer.Ordinal)
    {
        "THÀNH|PHỐ", "KIỂM|SOÁT", "BỆNH|TẬT", "TRUNG|TÂM", "VỆ|SINH", "DỊCH|TỄ", "TRUNG|ƯƠNG", "TÂY|NGUYÊN",
    };

    private static IReadOnlyList<string> SplitHeader(string text, int maxChars = 24)
    {
        var clean = JsString.ToUpper(string.Join(' ', text.Split(' ', StringSplitOptions.RemoveEmptyEntries)));
        if (clean.Length == 0)
        {
            return [""];
        }

        if (clean.Length <= maxChars)
        {
            return [clean];
        }

        var words = clean.Split(' ');
        var best = -1;
        var bestScore = int.MaxValue;
        for (var i = 1; i < words.Length; i++)
        {
            var leftLen = string.Join(' ', words[..i]).Length;
            var rightLen = string.Join(' ', words[i..]).Length;
            var penalty = KeepPair.Contains(words[i - 1] + "|" + words[i]) ? 12 : 0;
            var score = Math.Abs(leftLen - rightLen) + penalty;
            if (score < bestScore)
            {
                bestScore = score;
                best = i;
            }
        }

        return best > 0 ? [string.Join(' ', words[..best]), string.Join(' ', words[best..])] : [clean];
    }

    private static IReadOnlyList<string> FootnoteLines(Tt07Result result)
    {
        var lines = new List<string>(result.FormulaDescriptions.Count + result.Notes.Count + 1);
        lines.AddRange(result.FormulaDescriptions);

        var hasUnknownSexNote = result.Notes.Any(n =>
            n.Contains("Giới tính không rõ", StringComparison.Ordinal)
            || n.Contains("thiếu cột Giới tính", StringComparison.Ordinal));
        if (!hasUnknownSexNote && result.ScopeAvailable)
        {
            lines.Add("Giới tính không rõ: 0 ca (không phát sinh ca giới tính không rõ trong bảng).");
        }

        lines.AddRange(result.Notes);
        return lines;
    }

    private static string FiltersSummary(IReadOnlyList<(string Label, string Value)> filters) =>
        filters.Count == 0 ? "Không áp dụng bộ lọc bổ sung" : string.Join("; ", filters.Select(f => $"{f.Label}: {f.Value}"));

    private static IReadOnlyList<string> SignatureRecipients(string recipient) =>
    [
        $"- Như trên ({recipient});",
        "- Lưu: VT, Phòng/Khoa phòng, chống HIV/AIDS.",
    ];

    /// <summary>Dựng tệp Word (.docx) Phụ lục 4 theo đúng mẫu TT07/2023/TT-BYT, tái sử dụng <see cref="Nd30Word"/>.</summary>
    public static byte[] Docx(Tt07Result result, Tt07ExportInfo info)
    {
        var hdr = ResolveHeader(info);
        var meta = TierScope.Meta(info.Tier, TierScope.InstituteVariant(info.Tier, instituteBuild: false));
        var parentLines = SplitHeader(hdr.Parent);
        var unitLines = SplitHeader(hdr.Unit);
        var maxAgency = parentLines.Concat(unitLines).Max(l => l.Length);
        var agencySz = maxAgency > 22 ? 24 : 26;
        var placeDateSz = hdr.PlaceDate.Length > 44 ? 24 : 26;

        int[] headerWidths = [3650, 5421];
        var leftAgency = new List<string>();
        leftAgency.AddRange(parentLines.Select((line, i) =>
            Nd30Word.P(Nd30Word.Run(line, agencySz), new ParaStyle("center", 0, i == parentLines.Count - 1 ? 40 : 0, 240))));
        leftAgency.AddRange(unitLines.Select((line, i) =>
            Nd30Word.P(Nd30Word.Run(line, agencySz, bold: true), new ParaStyle("center", 0, i == unitLines.Count - 1 ? 100 : 0, 240))));
        leftAgency.Add(Nd30Word.RuleLine(1080));

        var headerTable = Nd30Word.Table(
            headerWidths,
            [
                Nd30Word.Tr([
                    Nd30Word.Cell(leftAgency, headerWidths[0], vAlign: "top"),
                    Nd30Word.Cell(
                        [
                            Nd30Word.P(Nd30Word.Run("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", 24, bold: true), new ParaStyle("center", 0, 20, 240)),
                            Nd30Word.P(Nd30Word.Run("Độc lập - Tự do - Hạnh phúc", 26, bold: true), new ParaStyle("center", 0, 40, 240)),
                            Nd30Word.RuleLine(1120),
                        ],
                        headerWidths[1],
                        vAlign: "top"),
                ]),
                Nd30Word.Tr([
                    Nd30Word.Cell(Nd30Word.P(Nd30Word.Run(hdr.DocNumber, 26), new ParaStyle("center", 0, 0, 240)), headerWidths[0], vAlign: "top"),
                    Nd30Word.Cell(Nd30Word.P(Nd30Word.Run(hdr.PlaceDate, placeDateSz, italic: true), new ParaStyle("center", 0, 0, 240)), headerWidths[1], vAlign: "top"),
                ]),
            ],
            bordered: false,
            cellPadV: 10,
            cellPadH: 5);

        var parts = new List<string>
        {
            headerTable,
            Nd30Word.P(Nd30Word.Run("PHỤ LỤC 4", 26, bold: true), new ParaStyle("center", 160, 20, 240, KeepNext: true)),
            Nd30Word.P(Nd30Word.Run("BÁO CÁO TỔNG HỢP GIÁM SÁT CA BỆNH HIV/AIDS", 28, bold: true), new ParaStyle("center", 20, 20, 260, KeepNext: true)),
            Nd30Word.P(Nd30Word.Run("(Ban hành kèm theo Thông tư số 07/2023/TT-BYT của Bộ trưởng Bộ Y tế)", 22, italic: true), new ParaStyle("center", 0, 40, 240, KeepNext: true)),
            Nd30Word.P(Nd30Word.Run($"Kỳ báo cáo: {result.Period.Label}", 26, bold: true), new ParaStyle("center", 20, 60, 240, KeepNext: true)),
            Nd30Word.RuleLine(2900, 0, 80, 240, keepNext: true),
            Nd30Word.P(
                [
                    Nd30Word.Run("Kính gửi: ", 26, bold: true),
                    Nd30Word.Run(hdr.RecipientText, 26),
                ],
                new ParaStyle("center", 20, 100, 260)),
        };

        // Thông tin thời gian chốt số liệu, địa bàn, nguồn dữ liệu, bộ lọc.
        var cutoffDisplay = result.EffectiveCutoff.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
        var cutoffNote = result.DataCutoff is { } dc && dc != result.EffectiveCutoff
            ? $" (ngày chốt tệp dữ liệu: {dc.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)})"
            : "";
        parts.Add(Nd30Word.P(
            [
                Nd30Word.Run("Thời gian chốt số liệu: ", 24, bold: true),
                Nd30Word.Run(cutoffDisplay + cutoffNote, 24),
            ],
            new ParaStyle("left", 0, 40, 240)));
        parts.Add(Nd30Word.P(
            [
                Nd30Word.Run("Tuyến / Địa bàn: ", 24, bold: true),
                Nd30Word.Run(meta.FullLabel, 24),
            ],
            new ParaStyle("left", 0, 40, 240)));
        if (!string.IsNullOrWhiteSpace(info.SourceFileName))
        {
            parts.Add(Nd30Word.P(
                [
                    Nd30Word.Run("Nguồn dữ liệu: ", 24, bold: true),
                    Nd30Word.Run($"HIV INFO ({info.SourceFileName})", 24),
                ],
                new ParaStyle("left", 0, 40, 240)));
        }

        if (info.Filters.Count > 0)
        {
            parts.Add(Nd30Word.P(
                [
                    Nd30Word.Run("Bộ lọc đang áp dụng: ", 24, bold: true),
                    Nd30Word.Run(FiltersSummary(info.Filters), 24),
                ],
                new ParaStyle("left", 0, 80, 240)));
        }

        // Bảng 5 cột: TT | Chỉ tiêu | Nam | Nữ | Tổng (tổng bề rộng 9071 dxa == Nd30Word.PrintWidth).
        int[] colWidths = [720, 4451, 1300, 1300, 1300];
        var tableRows = new List<string>
        {
            Nd30Word.Tr(
            [
                Nd30Word.Cell(Nd30Word.P(Nd30Word.Run("TT", 24, bold: true), new ParaStyle("center", 20, 20, 240)), colWidths[0], fill: "E8EEF5"),
                Nd30Word.Cell(Nd30Word.P(Nd30Word.Run("Chỉ tiêu", 24, bold: true), new ParaStyle("center", 20, 20, 240)), colWidths[1], fill: "E8EEF5"),
                Nd30Word.Cell(Nd30Word.P(Nd30Word.Run("Nam", 24, bold: true), new ParaStyle("center", 20, 20, 240)), colWidths[2], fill: "E8EEF5"),
                Nd30Word.Cell(Nd30Word.P(Nd30Word.Run("Nữ", 24, bold: true), new ParaStyle("center", 20, 20, 240)), colWidths[3], fill: "E8EEF5"),
                Nd30Word.Cell(Nd30Word.P(Nd30Word.Run("Tổng", 24, bold: true), new ParaStyle("center", 20, 20, 240)), colWidths[4], fill: "E8EEF5"),
            ], isHeader: true),
        };

        foreach (var sec in result.Sections)
        {
            tableRows.Add(Nd30Word.Tr(
            [
                Nd30Word.Cell(
                    Nd30Word.P(Nd30Word.Run($"{sec.Roman}. {sec.Title}", 24, bold: true), new ParaStyle("left", 20, 20, 240)),
                    Nd30Word.PrintWidth,
                    fill: "F3F6FA",
                    colSpan: 5),
            ]));

            foreach (var row in sec.Rows)
            {
                var orderCell = Nd30Word.Cell(
                    Nd30Word.P(Nd30Word.Run(row.Order, 24), new ParaStyle("center", 20, 20, 240)),
                    colWidths[0]);
                var labelCell = Nd30Word.Cell(
                    Nd30Word.P(
                        Nd30Word.Run(row.Label, 24, italic: row.IsSubRow),
                        new ParaStyle("left", 20, 20, 240, IndentLeft: row.IsSubRow ? 220 : null)),
                    colWidths[1]);

                if (row.AllMissing)
                {
                    tableRows.Add(Nd30Word.Tr(
                    [
                        orderCell,
                        labelCell,
                        Nd30Word.Cell(
                            Nd30Word.P(Nd30Word.Run(Tt07Appendix4.InsufficientData, 22, italic: true), new ParaStyle("center", 20, 20, 240)),
                            colWidths[2] + colWidths[3] + colWidths[4],
                            colSpan: 3),
                    ]));
                }
                else
                {
                    tableRows.Add(Nd30Word.Tr(
                    [
                        orderCell,
                        labelCell,
                        ValueCell(row.Male, colWidths[2], bold: false),
                        ValueCell(row.Female, colWidths[3], bold: false),
                        ValueCell(row.Total, colWidths[4], bold: !row.IsSubRow),
                    ]));
                }
            }
        }

        parts.Add(Nd30Word.Table(colWidths, tableRows, bordered: true, cellPadV: 55, cellPadH: 85));

        // Chú thích cuối bảng: 6 tùy chọn công thức Đ1–Đ6 đã dùng và ghi chú giới tính không rõ / tử vong không rõ ngày / cột thiếu.
        parts.Add(Nd30Word.P(Nd30Word.Run("Ghi chú và tùy chọn công thức đã dùng:", 24, bold: true, italic: true), new ParaStyle("left", 140, 40, 240, KeepNext: true)));
        foreach (var note in FootnoteLines(result))
        {
            parts.Add(Nd30Word.P(Nd30Word.Run("- " + note, 22, italic: true), new ParaStyle("left", 0, 30, 240, IndentLeft: 180)));
        }

        // Khối chữ ký theo thể thức NĐ30.
        parts.AddRange(Nd30Word.SignatureParts(SignatureRecipients(hdr.RecipientText), hdr.Signer));

        var docXml = Nd30Word.Document(parts, hasCharts: false);
        return Nd30Word.PackDocx(docXml, $"Phụ lục 4 TT07 - {result.Period.Label}", "HEAD", info.ExportUtcMs, []);
    }

    private static string ValueCell(int? value, int width, bool bold) =>
        value is { } n
            ? Nd30Word.Cell(Nd30Word.P(Nd30Word.Run(Kpi.Number(n), 24, bold: bold), new ParaStyle("right", 20, 20, 240)), width)
            : Nd30Word.Cell(Nd30Word.P(Nd30Word.Run(Tt07Appendix4.InsufficientData, 22, italic: true), new ParaStyle("center", 20, 20, 240)), width);

    /// <summary>Dựng sổ Excel (.xlsx) cùng nội dung Phụ lục 4 (sheet chính + sheet công thức &amp; bộ lọc).</summary>
    public static byte[] Xlsx(Tt07Result result, Tt07ExportInfo info)
    {
        var hdr = ResolveHeader(info);
        var meta = TierScope.Meta(info.Tier, TierScope.InstituteVariant(info.Tier, instituteBuild: false));
        var cutoffDisplay = result.EffectiveCutoff.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);

        var rows = new List<IReadOnlyList<XlsxCell?>>();
        var merges = new List<(int R1, int C1, int R2, int C2)>();

        void AddMergedRow(string text)
        {
            var r = rows.Count;
            rows.Add([XlsxCell.Str(text), null, null, null, null]);
            merges.Add((r, 0, r, 4));
        }

        // Đầu văn bản
        rows.Add([XlsxCell.Str(hdr.Parent), null, XlsxCell.Str("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM"), null, null]);
        merges.Add((0, 0, 0, 1));
        merges.Add((0, 2, 0, 4));

        rows.Add([XlsxCell.Str(hdr.Unit), null, XlsxCell.Str("Độc lập - Tự do - Hạnh phúc"), null, null]);
        merges.Add((1, 0, 1, 1));
        merges.Add((1, 2, 1, 4));

        rows.Add([XlsxCell.Str(hdr.DocNumber), null, XlsxCell.Str(hdr.PlaceDate), null, null]);
        merges.Add((2, 0, 2, 1));
        merges.Add((2, 2, 2, 4));

        rows.Add([]);
        AddMergedRow("PHỤ LỤC 4");
        AddMergedRow("BÁO CÁO TỔNG HỢP GIÁM SÁT CA BỆNH HIV/AIDS");
        AddMergedRow("(Ban hành kèm theo Thông tư số 07/2023/TT-BYT của Bộ trưởng Bộ Y tế)");
        AddMergedRow($"Kỳ báo cáo: {result.Period.Label}");
        AddMergedRow($"Kính gửi: {hdr.RecipientText}");
        AddMergedRow($"Thời gian chốt số liệu: {cutoffDisplay}");
        AddMergedRow($"Tuyến / Địa bàn: {meta.FullLabel}");
        if (!string.IsNullOrWhiteSpace(info.SourceFileName))
        {
            AddMergedRow($"Nguồn dữ liệu: HIV INFO ({info.SourceFileName})");
        }

        if (info.Filters.Count > 0)
        {
            AddMergedRow($"Bộ lọc đang áp dụng: {FiltersSummary(info.Filters)}");
        }

        rows.Add([]);

        // Bảng 5 cột
        rows.Add([XlsxCell.Str("TT"), XlsxCell.Str("Chỉ tiêu"), XlsxCell.Str("Nam"), XlsxCell.Str("Nữ"), XlsxCell.Str("Tổng")]);

        foreach (var sec in result.Sections)
        {
            AddMergedRow($"{sec.Roman}. {sec.Title}");
            foreach (var row in sec.Rows)
            {
                var label = row.IsSubRow ? "   " + row.Label : row.Label;
                rows.Add([
                    XlsxCell.Str(row.Order),
                    XlsxCell.Str(label),
                    row.Male is { } m ? XlsxCell.Num(m) : XlsxCell.Str(Tt07Appendix4.InsufficientData),
                    row.Female is { } f ? XlsxCell.Num(f) : XlsxCell.Str(Tt07Appendix4.InsufficientData),
                    row.Total is { } t ? XlsxCell.Num(t) : XlsxCell.Str(Tt07Appendix4.InsufficientData),
                ]);
            }
        }

        // Chú thích cuối bảng
        rows.Add([]);
        AddMergedRow("Ghi chú và tùy chọn công thức đã dùng:");
        foreach (var note in FootnoteLines(result))
        {
            AddMergedRow("- " + note);
        }

        // Chữ ký
        rows.Add([]);
        var sigRow = rows.Count;
        rows.Add([XlsxCell.Str("Nơi nhận:"), null, XlsxCell.Str(JsString.ToUpper(hdr.Signer)), null, null]);
        merges.Add((sigRow, 0, sigRow, 1));
        merges.Add((sigRow, 2, sigRow, 4));
        foreach (var line in SignatureRecipients(hdr.RecipientText))
        {
            var r = rows.Count;
            rows.Add([XlsxCell.Str(line), null, null, null, null]);
            merges.Add((r, 0, r, 1));
        }

        var mainSheet = new XlsxSheet("Phu_luc_4_TT07", rows, [8, 44, 18, 18, 18]) { Merges = merges };

        // Sheet 2: Công thức & Bộ lọc
        var metaRows = new List<IReadOnlyList<XlsxCell?>>
        {
            new XlsxCell?[] { XlsxCell.Str("Mục"), XlsxCell.Str("Giá trị") },
            new XlsxCell?[] { XlsxCell.Str("Kỳ báo cáo"), XlsxCell.Str(result.Period.Label) },
            new XlsxCell?[] { XlsxCell.Str("Từ ngày"), XlsxCell.Str(result.Period.PeriodStart.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)) },
            new XlsxCell?[] { XlsxCell.Str("Đến ngày (cuối kỳ)"), XlsxCell.Str(result.Period.PeriodEnd.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture)) },
            new XlsxCell?[] { XlsxCell.Str("Thời gian chốt số liệu"), XlsxCell.Str(cutoffDisplay) },
            new XlsxCell?[] { XlsxCell.Str("Kính gửi"), XlsxCell.Str(hdr.RecipientText) },
            new XlsxCell?[] { XlsxCell.Str("Tuyến / Địa bàn"), XlsxCell.Str(meta.FullLabel) },
            new XlsxCell?[] { XlsxCell.Str("Nguồn dữ liệu"), XlsxCell.Str(string.IsNullOrWhiteSpace(info.SourceFileName) ? "HIV INFO" : info.SourceFileName) },
            new XlsxCell?[] { XlsxCell.Str("Tử vong không rõ ngày (Mục III)"), XlsxCell.Num(result.UnknownDeathCount) },
        };

        foreach (var desc in result.FormulaDescriptions)
        {
            var colon = desc.IndexOf(':');
            if (colon > 0)
            {
                metaRows.Add([XlsxCell.Str(desc[..colon].Trim()), XlsxCell.Str(desc[(colon + 1)..].Trim())]);
            }
            else
            {
                metaRows.Add([XlsxCell.Str("Công thức"), XlsxCell.Str(desc)]);
            }
        }

        foreach (var f in info.Filters)
        {
            metaRows.Add([XlsxCell.Str("Bộ lọc – " + f.Label), XlsxCell.Str(f.Value)]);
        }

        foreach (var note in result.Notes)
        {
            metaRows.Add([XlsxCell.Str("Ghi chú"), XlsxCell.Str(note)]);
        }

        var metaSheet = new XlsxSheet("Cong_thuc_Bo_loc", metaRows, [36, 68]);

        return XlsxWriter.Write([mainSheet, metaSheet]);
    }
}
