using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Export.Xlsx;

namespace Head.Export.Nd30;

/// <summary>Định dạng một lần chạy chữ (<c>rPrXml</c>): cỡ chữ tính bằng nửa điểm.</summary>
public sealed record RunStyle(int Size = 26, bool Bold = false, bool Italic = false);

/// <summary>Tùy chọn của đoạn văn (<c>pXml</c>).</summary>
public sealed record ParaStyle(
    string Align = "left",
    int Before = 0,
    int After = 120,
    int Line = 276,
    bool KeepNext = false,
    bool BorderBottom = false,
    bool BorderTop = false,
    int? IndentLeft = null,
    int? IndentRight = null);

/// <summary>Một chuỗi số liệu của biểu đồ cột.</summary>
public sealed record ChartSeries(string Name, string? Color, IReadOnlyList<double> Data);

/// <summary>
/// Biểu đồ cột (<c>chartSpec</c> của lõi NĐ30): <c>col-clustered</c>, <c>col-stacked</c>, <c>bar-clustered</c>, <c>bar-stacked</c>.
/// </summary>
public sealed record ChartSpec(
    string Title,
    string Kind,
    string? CategoryHeader,
    IReadOnlyList<string> Categories,
    IReadOnlyList<ChartSeries> Series,
    bool IsPercent = false,
    string? AxisFormatCode = null,
    string? LabelFormatCode = null,
    // Số chuỗi cuối vẽ bằng đường tỷ lệ trên trục phải; chỉ dùng cho "column-line".
    int RateLines = 1,
    int RowCount = 0,
    // Chỉ dùng cho "bar": các vạch đứng, và dấu ghi sau từng nhãn ("*" khi chưa đủ số).
    IReadOnlyList<ChartMark>? Marks = null,
    IReadOnlyList<string>? LabelSuffixes = null);

/// <summary>Vùng số liệu của biểu đồ trên trang Excel (<c>sheetRef</c>), dòng tính từ 1.</summary>
public sealed record ChartSheetRef(string SheetName, int HeaderRow, int DataStartRow, int DataEndRow, int CatCol, IReadOnlyList<int> SeriesCols);

/// <summary>Vị trí đặt biểu đồ trên trang Excel (<c>anchor</c>), dòng và cột tính từ 0.</summary>
public sealed record ChartAnchor(int FromCol, int FromRow, int ToCol, int ToRow);

/// <summary>Biểu đồ đặt trên trang Excel (một phần tử của <c>sheetCharts[].charts</c>).</summary>
public sealed record SheetChart(ChartSpec Spec, ChartSheetRef? SheetRef, ChartAnchor Anchor);

/// <summary>Biểu đồ của tệp Word: mã quan hệ và số liệu.</summary>
public sealed record WordChart(string RId, ChartSpec Spec);

/// <summary>
/// Phần dựng XML của lõi báo cáo NĐ30 (legacy/src/modules/report/nd30-core.js): đoạn văn, bảng, khối thể thức NĐ30, khối
/// ký, biểu đồ DrawingML, gói tệp Word, chỉnh tệp Excel. Chép nguyên từng chuỗi XML để tệp ra giống HEAD 1.0 từng byte.
/// </summary>
public static partial class Nd30Word
{
    public const string NsW = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    public const string NsR = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    public const string NsCt = "http://schemas.openxmlformats.org/package/2006/content-types";
    public const string NsRels = "http://schemas.openxmlformats.org/package/2006/relationships";
    public const string RelDoc = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument";
    public const string RelStyles = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles";
    public const string RelHeader = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header";
    public const string RelCore = "http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties";
    public const string NsCp = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties";
    public const string NsDc = "http://purl.org/dc/elements/1.1/";
    public const string NsDcTerms = "http://purl.org/dc/terms/";
    public const string NsXsi = "http://www.w3.org/2001/XMLSchema-instance";
    public const string NsWp = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
    public const string NsA = "http://schemas.openxmlformats.org/drawingml/2006/main";
    public const string NsC = "http://schemas.openxmlformats.org/drawingml/2006/chart";
    public const string NsXdr = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
    public const string RelChart = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart";
    public const string RelPackage = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/package";
    public const string RelDrawing = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing";
    public const string CtChart = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
    public const string CtDrawing = "application/vnd.openxmlformats-officedocument.drawing+xml";
    public const string CtXlsx = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    /// <summary>Câu nhắc dưới mục cảnh báo PHCR.</summary>
    public const string PhcrDisclaimer = "Đây là tín hiệu cảnh báo, cần xác minh.";

    public const string FontName = "Times New Roman";

    /// <summary>Bề rộng vùng in của trang A4 theo lề NĐ30 (dxa).</summary>
    public const int PrintWidth = 9071;

    private const string XmlHead = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";

    /// <summary><c>escXml</c>: năm ký tự đặc biệt thành thực thể (ký tự điều khiển giữ nguyên).</summary>
    public static string Esc(string? s) =>
        (s ?? "").Replace("&", "&amp;", StringComparison.Ordinal).Replace("<", "&lt;", StringComparison.Ordinal)
            .Replace(">", "&gt;", StringComparison.Ordinal).Replace("\"", "&quot;", StringComparison.Ordinal)
            .Replace("'", "&apos;", StringComparison.Ordinal);

    public static string RPr(RunStyle s) =>
        "<w:rPr>"
        + $"<w:rFonts w:ascii=\"{FontName}\" w:hAnsi=\"{FontName}\" w:cs=\"{FontName}\"/>"
        + (s.Bold ? "<w:b/><w:bCs/>" : "")
        + (s.Italic ? "<w:i/><w:iCs/>" : "")
        + "<w:color w:val=\"000000\"/>"
        + $"<w:sz w:val=\"{s.Size}\"/><w:szCs w:val=\"{s.Size}\"/>"
        + "</w:rPr>";

    public static string Run(string? text, RunStyle? style = null) =>
        $"<w:r>{RPr(style ?? new RunStyle())}<w:t xml:space=\"preserve\">{Esc(text)}</w:t></w:r>";

    public static string Run(string? text, int size, bool bold = false, bool italic = false) => Run(text, new RunStyle(size, bold, italic));

    public static string P(IEnumerable<string> runs, ParaStyle s)
    {
        var bdr = new StringBuilder();
        if (s.BorderTop)
        {
            bdr.Append("<w:top w:val=\"single\" w:sz=\"6\" w:space=\"1\" w:color=\"000000\"/>");
        }

        if (s.BorderBottom)
        {
            bdr.Append("<w:bottom w:val=\"single\" w:sz=\"6\" w:space=\"1\" w:color=\"000000\"/>");
        }

        var ind = new List<string>();
        if (s.IndentLeft is { } l)
        {
            ind.Add($"w:left=\"{l}\"");
        }

        if (s.IndentRight is { } r)
        {
            ind.Add($"w:right=\"{r}\"");
        }

        return "<w:p>"
            + "<w:pPr>"
            + (s.KeepNext ? "<w:keepNext/>" : "")
            + (bdr.Length > 0 ? $"<w:pBdr>{bdr}</w:pBdr>" : "")
            + $"<w:spacing w:before=\"{s.Before}\" w:after=\"{s.After}\" w:line=\"{s.Line}\" w:lineRule=\"auto\"/>"
            + (ind.Count > 0 ? $"<w:ind {string.Join(" ", ind)}/>" : "")
            + $"<w:jc w:val=\"{s.Align}\"/>"
            + "</w:pPr>"
            + string.Concat(runs)
            + "</w:p>";
    }

    public static string P(string run, ParaStyle s) => P([run], s);

    public static string RuleLine(int indentSide, int before = 0, int after = 0, int line = 240, bool keepNext = false) =>
        P([], new ParaStyle("center", before, after, line, keepNext, BorderTop: true, IndentLeft: indentSide, IndentRight: indentSide));

    public static string Heading(string text) => P(Run(text, 28, bold: true), new ParaStyle("left", 180, 120, 276, KeepNext: true));

    public static string SubHeading(string text) => P(Run(text, 26, bold: true), new ParaStyle("left", 120, 80, 276, KeepNext: true));

    /// <param name="width">Bề rộng (dxa); null là <c>undefined</c> của JS (ô ngoài mảng bề rộng), ghi nguyên chữ "undefined".</param>
    /// <param name="colSpan">Số cột gộp (&gt; 1 mới phát <c>w:gridSpan</c>; mặc định 1 giữ nguyên XML NĐ30 cũ từng byte).</param>
    public static string Cell(IEnumerable<string> paragraphs, int? width, string? fill = null, string vAlign = "center", int colSpan = 1) =>
        "<w:tc><w:tcPr>"
        + $"<w:tcW w:w=\"{(width is { } w ? w.ToString(System.Globalization.CultureInfo.InvariantCulture) : "undefined")}\" w:type=\"dxa\"/>"
        + (colSpan > 1 ? $"<w:gridSpan w:val=\"{colSpan}\"/>" : "")
        + (fill is not null ? $"<w:shd w:val=\"clear\" w:color=\"auto\" w:fill=\"{fill}\"/>" : "")
        + $"<w:vAlign w:val=\"{vAlign}\"/>"
        + "</w:tcPr>" + string.Concat(paragraphs) + "</w:tc>";

    public static string Cell(string paragraph, int? width, string? fill = null, string vAlign = "center", int colSpan = 1) =>
        Cell([paragraph], width, fill, vAlign, colSpan);

    private static readonly string[] Sides = ["top", "left", "bottom", "right", "insideH", "insideV"];

    public static string Table(IReadOnlyList<int> widths, IEnumerable<string> rows, bool bordered = true, int cellPadV = 50, int cellPadH = 85)
    {
        var total = widths.Sum();
        var borders = "<w:tblBorders>"
            + string.Concat(Sides.Select(side => bordered
                ? $"<w:{side} w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"000000\"/>"
                : $"<w:{side} w:val=\"none\" w:sz=\"0\" w:space=\"0\" w:color=\"auto\"/>"))
            + "</w:tblBorders>";
        var grid = "<w:tblGrid>" + string.Concat(widths.Select(w => $"<w:gridCol w:w=\"{w}\"/>")) + "</w:tblGrid>";
        var tblPr = "<w:tblPr>"
            + $"<w:tblW w:w=\"{total}\" w:type=\"dxa\"/>"
            + "<w:tblLayout w:type=\"fixed\"/>"
            + borders
            + $"<w:tblCellMar><w:top w:w=\"{cellPadV}\" w:type=\"dxa\"/><w:bottom w:w=\"{cellPadV}\" w:type=\"dxa\"/><w:left w:w=\"{cellPadH}\" w:type=\"dxa\"/><w:right w:w=\"{cellPadH}\" w:type=\"dxa\"/></w:tblCellMar>"
            + "</w:tblPr>";
        return $"<w:tbl>{tblPr}{grid}{string.Concat(rows)}</w:tbl>";
    }

    public static string Tr(IEnumerable<string> cells, bool isHeader = false) =>
        $"<w:tr><w:trPr><w:cantSplit/>{(isHeader ? "<w:tblHeader/>" : "")}</w:trPr>{string.Concat(cells)}</w:tr>";

    /// <summary><c>buildNd30HeaderParts</c>: bảng thể thức (cơ quan, quốc hiệu, số, địa danh), "BÁO CÁO", trích yếu.</summary>
    public static IReadOnlyList<string> HeaderParts(
        IReadOnlyList<string> parentLines,
        IReadOnlyList<string> unitLines,
        string docNumberText,
        string placeDate,
        string subjectLine,
        int agencySz = 26,
        int placeDateSz = 26)
    {
        int[] widths = [3650, 5421];
        var p = parentLines.Where(s => s.Length > 0).ToList();
        var u = unitLines.Where(s => s.Length > 0).ToList();
        var left = new List<string>();
        left.AddRange(p.Select((line, i) => P(Run(line, agencySz), new ParaStyle("center", 0, i == p.Count - 1 ? 40 : 0, 240))));
        left.AddRange(u.Select((line, i) => P(Run(line, agencySz, bold: true), new ParaStyle("center", 0, i == u.Count - 1 ? 100 : 0, 240))));
        left.Add(RuleLine(1080));

        var header = Table(
            widths,
            [
                Tr([
                    Cell(left, widths[0], vAlign: "top"),
                    Cell(
                        [
                            P(Run("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", 24, bold: true), new ParaStyle("center", 0, 20, 240)),
                            P(Run("Độc lập - Tự do - Hạnh phúc", 26, bold: true), new ParaStyle("center", 0, 40, 240)),
                            RuleLine(1120),
                        ],
                        widths[1],
                        vAlign: "top"),
                ]),
                Tr([
                    Cell(P(Run(docNumberText, 26), new ParaStyle("center", 0, 0, 240)), widths[0], vAlign: "top"),
                    Cell(P(Run(placeDate, placeDateSz, italic: true), new ParaStyle("center", 0, 0, 240)), widths[1], vAlign: "top"),
                ]),
            ],
            bordered: false,
            cellPadV: 10,
            cellPadH: 5);

        return
        [
            header,
            P(Run("BÁO CÁO", 28, bold: true), new ParaStyle("center", 180, 40, 260, KeepNext: true)),
            P(Run(subjectLine, 28, bold: true), new ParaStyle("center", 20, 60, 260, KeepNext: true)),
            RuleLine(2900, 0, 60, 240, keepNext: true),
        ];
    }

    /// <summary><c>buildBlankBoxXml</c>: khung có các dòng chấm để viết tay nhận xét.</summary>
    public static string BlankBox(int lineCount)
    {
        const string dots = "...............................................................................................................................";
        var lines = Enumerable.Range(0, lineCount).Select(_ => P(Run(dots, 26), new ParaStyle("left", 40, 40, 280))).ToList();
        return Table([PrintWidth], [Tr([Cell(lines, PrintWidth, vAlign: "top")])], bordered: true, cellPadV: 60, cellPadH: 100);
    }

    /// <summary><c>buildNd30SignatureParts</c>: nơi nhận và chức danh người ký (họ tên để trống).</summary>
    public static IReadOnlyList<string> SignatureParts(IReadOnlyList<string> recipients, string signerTitle)
    {
        int[] widths = [4800, 4271];
        var spacer = P(Run("", 26), new ParaStyle("left", 120, 0, 240));
        var left = new List<string> { P(Run("Nơi nhận:", 24, bold: true, italic: true), new ParaStyle("left", 20, 20, 240)) };
        left.AddRange(recipients.Select((line, i) => P(Run(line, 22), new ParaStyle("left", 0, i == recipients.Count - 1 ? 0 : 20, 240))));
        var right = new List<string> { P(Run(JsString.ToUpper(signerTitle), 28, bold: true), new ParaStyle("center", 20, 0, 240)) };
        for (var i = 0; i < 4; i++)
        {
            right.Add(P(Run("", 26), new ParaStyle("center", 0, 0, 240)));
        }

        right.Add(P(Run("", 28, bold: true), new ParaStyle("center", 0, 0, 240)));
        var sig = Table(widths, [Tr([Cell(left, widths[0], vAlign: "top"), Cell(right, widths[1], vAlign: "top")])], bordered: false, cellPadV: 20, cellPadH: 30);
        return [spacer, sig];
    }

    public const string SectPr =
        "<w:sectPr>"
        + "<w:headerReference w:type=\"default\" r:id=\"rId2\"/>"
        + "<w:headerReference w:type=\"first\" r:id=\"rId3\"/>"
        + "<w:pgSz w:w=\"11906\" w:h=\"16838\"/>"
        + "<w:pgMar w:top=\"1134\" w:right=\"1134\" w:bottom=\"1134\" w:left=\"1701\" w:header=\"567\" w:footer=\"708\" w:gutter=\"0\"/>"
        + "<w:titlePg/>"
        + "</w:sectPr>";

    private static string QuoteSheetName(string name)
    {
        var clean = name.Length > 0 ? name : "Sheet1";
        return PlainSheetName().IsMatch(clean) ? clean : "'" + clean.Replace("'", "''", StringComparison.Ordinal) + "'";
    }

    [GeneratedRegex("^[A-Za-z0-9_]+$")]
    private static partial Regex PlainSheetName();

    private static string TxPr(int size, bool bold = false, string color = "1F2937") =>
        "<c:txPr>"
        + "<a:bodyPr/>"
        + "<a:lstStyle/>"
        + "<a:p><a:pPr>"
        + $"<a:defRPr sz=\"{size}\"{(bold ? " b=\"1\"" : "")}>"
        + $"<a:solidFill><a:srgbClr val=\"{color}\"/></a:solidFill>"
        + $"<a:latin typeface=\"{FontName}\"/><a:ea typeface=\"{FontName}\"/><a:cs typeface=\"{FontName}\"/>"
        + "</a:defRPr>"
        + "</a:pPr><a:endParaRPr lang=\"vi-VN\"/></a:p>"
        + "</c:txPr>";

    private static string ChartTitle(string text, int size) =>
        text.Length == 0
            ? ""
            : "<c:title>"
                + "<c:tx><c:rich>"
                + "<a:bodyPr/><a:lstStyle/>"
                + "<a:p><a:pPr><a:defRPr/></a:pPr>"
                + "<a:r>"
                + $"<a:rPr lang=\"vi-VN\" sz=\"{size}\" b=\"1\">"
                + "<a:solidFill><a:srgbClr val=\"0F2A4A\"/></a:solidFill>"
                + $"<a:latin typeface=\"{FontName}\"/><a:ea typeface=\"{FontName}\"/><a:cs typeface=\"{FontName}\"/>"
                + "</a:rPr>"
                + $"<a:t>{Esc(text)}</a:t>"
                + "</a:r>"
                + "</a:p>"
                + "</c:rich></c:tx>"
                + "<c:layout/>"
                + "<c:overlay val=\"0\"/>"
                + "</c:title>";

    private static string StrCache(IReadOnlyList<string> values) =>
        $"<c:strCache><c:ptCount val=\"{values.Count}\"/>"
        + string.Concat(values.Select((v, i) => $"<c:pt idx=\"{i}\"><c:v>{Esc(v)}</c:v></c:pt>"))
        + "</c:strCache>";

    private static string NumCache(IReadOnlyList<double> values, string formatCode) =>
        $"<c:numCache><c:formatCode>{Esc(formatCode)}</c:formatCode><c:ptCount val=\"{values.Count}\"/>"
        + string.Concat(values.Select((v, i) => double.IsFinite(v) ? $"<c:pt idx=\"{i}\"><c:v>{JsNumber.ToString(v)}</c:v></c:pt>" : ""))
        + "</c:numCache>";

    private static readonly string[] Palette = ["2A78D6", "E87BA4", "1BAF7A", "EB6834", "6F7E91", "157F8C"];

    private static double DataAt(ChartSeries s, int i) => i < s.Data.Count && double.IsFinite(s.Data[i]) ? s.Data[i] : 0;

    /// <summary><c>buildChartXml</c>: biểu đồ cột DrawingML (không có đường lưới), dùng chung cho Word và Excel.</summary>
    public static string ChartXml(ChartSpec spec, bool forWord, ChartSheetRef? sheetRef = null)
    {
        if (forWord && IsReportChart(spec)) return ReportChart(spec);
        var kind = spec.Kind.Length > 0 ? spec.Kind : "col-clustered";
        var horizontal = kind is "bar-clustered" or "bar-stacked";
        var stacked = kind is "col-stacked" or "bar-stacked";
        var barDir = horizontal ? "bar" : "col";
        var grouping = stacked ? "stacked" : "clustered";
        var overlap = stacked ? 100 : -15;
        var dLblPos = stacked ? "ctr" : "outEnd";
        var categories = spec.Categories;
        var series = spec.Series;
        var axisFormat = !string.IsNullOrEmpty(spec.AxisFormatCode) ? spec.AxisFormatCode : spec.IsPercent ? "0.0%" : "#,##0";
        var labelFormat = !string.IsNullOrEmpty(spec.LabelFormatCode) ? spec.LabelFormatCode : spec.IsPercent ? "0.0%;-0.0%;;" : "#,##0;-#,##0;;";

        var sRef = sheetRef ?? new ChartSheetRef("Sheet1", 1, 2, Math.Max(2, categories.Count + 1), 0, [.. series.Select((_, i) => i + 1)]);
        var qSheet = QuoteSheetName(sRef.SheetName);
        var catCol = XlsxWriter.ColumnName(sRef.CatCol);
        var catRange = $"{qSheet}!${catCol}${sRef.DataStartRow}:${catCol}${sRef.DataEndRow}";
        var catCache = StrCache(categories);

        var seriesXml = series.Select((s, idx) =>
        {
            var colIdx = idx < sRef.SeriesCols.Count ? sRef.SeriesCols[idx] : idx + 1;
            var col = XlsxWriter.ColumnName(colIdx);
            var txRange = $"{qSheet}!${col}${sRef.HeaderRow}";
            var valRange = $"{qSheet}!${col}${sRef.DataStartRow}:${col}${sRef.DataEndRow}";
            var hex = JsString.ToUpper(LeadingHash().Replace(!string.IsNullOrEmpty(s.Color) ? s.Color : Palette[idx % Palette.Length], ""));
            var values = categories.Select((_, r) => DataAt(s, r)).ToList();
            var labelColor = stacked ? "FFFFFF" : "1F2937";
            var zero = string.Concat(values.Select((v, r) => v == 0 ? $"<c:dLbl><c:idx val=\"{r}\"/><c:delete val=\"1\"/></c:dLbl>" : ""));
            var dLbls = "<c:dLbls>"
                + zero
                + $"<c:numFmt formatCode=\"{Esc(labelFormat)}\" sourceLinked=\"0\"/>"
                + TxPr(900, bold: true, color: labelColor)
                + $"<c:dLblPos val=\"{dLblPos}\"/>"
                + "<c:showLegendKey val=\"0\"/>"
                + "<c:showVal val=\"1\"/>"
                + "<c:showCatName val=\"0\"/>"
                + "<c:showSerName val=\"0\"/>"
                + "<c:showPercent val=\"0\"/>"
                + "<c:showBubbleSize val=\"0\"/>"
                + "</c:dLbls>";
            return "<c:ser>"
                + $"<c:idx val=\"{idx}\"/>"
                + $"<c:order val=\"{idx}\"/>"
                + $"<c:tx><c:strRef><c:f>{Esc(txRange)}</c:f>{StrCache([s.Name])}</c:strRef></c:tx>"
                + $"<c:spPr><a:solidFill><a:srgbClr val=\"{hex}\"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>"
                + "<c:invertIfNegative val=\"0\"/>"
                + dLbls
                + $"<c:cat><c:strRef><c:f>{Esc(catRange)}</c:f>{catCache}</c:strRef></c:cat>"
                + $"<c:val><c:numRef><c:f>{Esc(valRange)}</c:f>{NumCache(values, axisFormat)}</c:numRef></c:val>"
                + "</c:ser>";
        });

        const int catAxId = 1001;
        const int valAxId = 1002;
        var barChart = "<c:barChart>"
            + $"<c:barDir val=\"{barDir}\"/>"
            + $"<c:grouping val=\"{grouping}\"/>"
            + "<c:varyColors val=\"0\"/>"
            + string.Concat(seriesXml)
            + "<c:gapWidth val=\"80\"/>"
            + $"<c:overlap val=\"{overlap}\"/>"
            + $"<c:axId val=\"{catAxId}\"/>"
            + $"<c:axId val=\"{valAxId}\"/>"
            + "</c:barChart>";
        var catAx = "<c:catAx>"
            + $"<c:axId val=\"{catAxId}\"/>"
            + $"<c:scaling><c:orientation val=\"{(horizontal ? "maxMin" : "minMax")}\"/></c:scaling>"
            + "<c:delete val=\"0\"/>"
            + $"<c:axPos val=\"{(horizontal ? "l" : "b")}\"/>"
            + "<c:majorTickMark val=\"none\"/>"
            + "<c:minorTickMark val=\"none\"/>"
            + "<c:tickLblPos val=\"nextTo\"/>"
            + "<c:spPr><a:ln w=\"9525\"><a:solidFill><a:srgbClr val=\"BFBFBF\"/></a:solidFill></a:ln></c:spPr>"
            + TxPr(1000)
            + $"<c:crossAx val=\"{valAxId}\"/>"
            + "<c:crosses val=\"min\"/>"
            + "<c:auto val=\"1\"/>"
            + "<c:lblAlgn val=\"ctr\"/>"
            + "<c:lblOffset val=\"100\"/>"
            + "</c:catAx>";
        var valAx = "<c:valAx>"
            + $"<c:axId val=\"{valAxId}\"/>"
            + "<c:scaling><c:orientation val=\"minMax\"/><c:min val=\"0\"/></c:scaling>"
            + "<c:delete val=\"0\"/>"
            + $"<c:axPos val=\"{(horizontal ? "b" : "l")}\"/>"
            + $"<c:numFmt formatCode=\"{Esc(axisFormat)}\" sourceLinked=\"0\"/>"
            + "<c:majorTickMark val=\"none\"/>"
            + "<c:minorTickMark val=\"none\"/>"
            + "<c:tickLblPos val=\"nextTo\"/>"
            + "<c:spPr><a:ln><a:noFill/></a:ln></c:spPr>"
            + TxPr(1000)
            + $"<c:crossAx val=\"{catAxId}\"/>"
            + $"<c:crosses val=\"{(horizontal ? "max" : "min")}\"/>"
            + "<c:crossBetween val=\"between\"/>"
            + "</c:valAx>";
        var legend = series.Count > 1
            ? "<c:legend>" + "<c:legendPos val=\"b\"/>" + "<c:layout/>" + "<c:overlay val=\"0\"/>" + TxPr(1000) + "</c:legend>"
            : "";
        var external = forWord ? "<c:externalData r:id=\"rId1\"><c:autoUpdate val=\"0\"/></c:externalData>" : "";
        return XmlHead
            + $"<c:chartSpace xmlns:c=\"{NsC}\" xmlns:a=\"{NsA}\" xmlns:r=\"{NsR}\">"
            + "<c:date1904 val=\"0\"/>"
            + "<c:lang val=\"vi-VN\"/>"
            + "<c:roundedCorners val=\"0\"/>"
            + "<c:chart>"
            + ChartTitle(spec.Title, 1200)
            + "<c:autoTitleDeleted val=\"0\"/>"
            + $"<c:plotArea><c:layout/>{barChart}{catAx}{valAx}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>"
            + legend
            + "<c:plotVisOnly val=\"1\"/>"
            + "<c:dispBlanksAs val=\"gap\"/>"
            + "</c:chart>"
            + "<c:spPr><a:solidFill><a:srgbClr val=\"FFFFFF\"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr>"
            + TxPr(1000)
            + external
            + "</c:chartSpace>";
    }

    [GeneratedRegex("^#")]
    private static partial Regex LeadingHash();

    /// <summary><c>buildWordChartParagraphXml</c>: đoạn chứa biểu đồ (kích thước EMU).</summary>
    public static string ChartParagraph(string rId, int docPrId, string name, double cx, double cy) =>
        "<w:p>"
        + "<w:pPr><w:spacing w:before=\"100\" w:after=\"140\" w:line=\"240\" w:lineRule=\"auto\"/><w:jc w:val=\"center\"/></w:pPr>"
        + "<w:r><w:drawing>"
        + "<wp:inline distT=\"0\" distB=\"0\" distL=\"0\" distR=\"0\">"
        + $"<wp:extent cx=\"{JsNumber.ToString(JsNumber.Round(cx))}\" cy=\"{JsNumber.ToString(JsNumber.Round(cy))}\"/>"
        + "<wp:effectExtent l=\"0\" t=\"0\" r=\"0\" b=\"0\"/>"
        + $"<wp:docPr id=\"{docPrId}\" name=\"{Esc(name.Length > 0 ? name : "BieuDo" + docPrId)}\"/>"
        + "<wp:cNvGraphicFramePr/>"
        + "<a:graphic>"
        + $"<a:graphicData uri=\"{NsC}\">"
        + $"<c:chart r:id=\"{Esc(rId)}\"/>"
        + "</a:graphicData>"
        + "</a:graphic>"
        + "</wp:inline>"
        + "</w:drawing></w:r>"
        + "</w:p>";

    private static string DrawingXml(IReadOnlyList<SheetChart> charts)
    {
        var anchors = string.Concat(charts.Select((item, idx) =>
        {
            var a = item.Anchor;
            var label = Esc(item.Spec.Title.Length > 0 ? item.Spec.Title : "BieuDo" + (idx + 1));
            return "<xdr:twoCellAnchor>"
                + $"<xdr:from><xdr:col>{a.FromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>{a.FromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>"
                + $"<xdr:to><xdr:col>{a.ToCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>{a.ToRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>"
                + "<xdr:graphicFrame macro=\"\">"
                + $"<xdr:nvGraphicFramePr><xdr:cNvPr id=\"{idx + 2}\" name=\"{label}\"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr>"
                + "<xdr:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"0\" cy=\"0\"/></xdr:xfrm>"
                + "<a:graphic>"
                + $"<a:graphicData uri=\"{NsC}\">"
                + $"<c:chart xmlns:c=\"{NsC}\" xmlns:r=\"{NsR}\" r:id=\"rId{idx + 1}\"/>"
                + "</a:graphicData>"
                + "</a:graphic>"
                + "</xdr:graphicFrame>"
                + "<xdr:clientData/>"
                + "</xdr:twoCellAnchor>";
        }));
        return XmlHead + $"<xdr:wsDr xmlns:xdr=\"{NsXdr}\" xmlns:a=\"{NsA}\" xmlns:r=\"{NsR}\">{anchors}</xdr:wsDr>";
    }

    /// <summary>
    /// <c>XLSX.write</c> không nén rồi <c>patchXlsxReportBytes</c>: tắt đường lưới của trang 1, gắn biểu đồ vào trang 1, gói
    /// lại bằng zip không nén của lõi NĐ30.
    /// </summary>
    public static byte[] ReportXlsx(IReadOnlyList<XlsxSheet> sheets, IReadOnlyList<SheetChart> sheet1Charts)
    {
        var parts = XlsxWriter.Parts(sheets).ToList();
        int Find(string path) => parts.FindIndex(p => p.Path == path);

        var first = Find("xl/worksheets/sheet1.xml");
        if (first >= 0)
        {
            var xml = parts[first].Content;
            xml = xml.Contains("showGridLines=", StringComparison.Ordinal)
                ? xml.Replace("showGridLines=\"1\"", "showGridLines=\"0\"", StringComparison.Ordinal)
                : SheetViewTag().Replace(xml, "<sheetView showGridLines=\"0\"", 1);
            parts[first] = (parts[first].Path, xml);
        }

        var overrides = new StringBuilder();
        if (sheet1Charts.Count > 0 && first >= 0)
        {
            const string drawingName = "drawing1.xml";
            var sheetXml = parts[first].Content;
            if (!sheetXml.Contains("<drawing ", StringComparison.Ordinal))
            {
                var at = sheetXml.IndexOf("</worksheet>", StringComparison.Ordinal);
                sheetXml = sheetXml[..at] + "<drawing r:id=\"rId1\"/>" + sheetXml[at..];
                parts[first] = (parts[first].Path, sheetXml);
            }

            void Set(string path, string content)
            {
                var i = Find(path);
                if (i >= 0)
                {
                    parts[i] = (path, content);
                }
                else
                {
                    parts.Add((path, content));
                }
            }

            Set(
                "xl/worksheets/_rels/sheet1.xml.rels",
                XmlHead + $"<Relationships xmlns=\"{NsRels}\">" + $"<Relationship Id=\"rId1\" Type=\"{RelDrawing}\" Target=\"../drawings/{drawingName}\"/>" + "</Relationships>");
            var rels = new StringBuilder();
            for (var i = 0; i < sheet1Charts.Count; i++)
            {
                var chartFile = $"chart{i + 1}.xml";
                Set($"xl/charts/{chartFile}", ChartXml(sheet1Charts[i].Spec, forWord: false, sheet1Charts[i].SheetRef));
                rels.Append($"<Relationship Id=\"rId{i + 1}\" Type=\"{RelChart}\" Target=\"../charts/{chartFile}\"/>");
                overrides.Append($"<Override PartName=\"/xl/charts/{chartFile}\" ContentType=\"{CtChart}\"/>");
            }

            Set($"xl/drawings/{drawingName}", DrawingXml(sheet1Charts));
            Set($"xl/drawings/_rels/{drawingName}.rels", XmlHead + $"<Relationships xmlns=\"{NsRels}\">{rels}</Relationships>");
            overrides.Append($"<Override PartName=\"/xl/drawings/{drawingName}\" ContentType=\"{CtDrawing}\"/>");
        }

        var ct = Find("[Content_Types].xml");
        if (overrides.Length > 0 && ct >= 0)
        {
            var xml = parts[ct].Content;
            var at = xml.IndexOf("</Types>", StringComparison.Ordinal);
            parts[ct] = (parts[ct].Path, xml[..at] + overrides + xml[at..]);
        }

        return StoreZip.Write(parts.Select(p => (p.Path, p.Content)));
    }

    private static readonly Regex SheetViewTagRegex = JsRegex.Create(@"<sheetView\b");

    private static Regex SheetViewTag() => SheetViewTagRegex;

    /// <summary><c>wrapDocumentXml</c>.</summary>
    public static string Document(IEnumerable<string> parts, bool hasCharts) =>
        XmlHead
        + $"<w:document xmlns:w=\"{NsW}\" xmlns:r=\"{NsR}\"{(hasCharts ? $" xmlns:wp=\"{NsWp}\" xmlns:a=\"{NsA}\" xmlns:c=\"{NsC}\"" : "")}>"
        + $"<w:body>{string.Concat(parts)}{SectPr}</w:body>"
        + "</w:document>";

    private static string HeaderDefault()
    {
        var rPr = RPr(new RunStyle(26));
        return XmlHead
            + $"<w:hdr xmlns:w=\"{NsW}\">"
            + "<w:p>"
            + "<w:pPr><w:spacing w:before=\"0\" w:after=\"0\" w:line=\"240\" w:lineRule=\"auto\"/><w:jc w:val=\"center\"/></w:pPr>"
            + $"<w:r>{rPr}<w:fldChar w:fldCharType=\"begin\"/></w:r>"
            + $"<w:r>{rPr}<w:instrText xml:space=\"preserve\"> PAGE </w:instrText></w:r>"
            + $"<w:r>{rPr}<w:fldChar w:fldCharType=\"separate\"/></w:r>"
            + $"<w:r>{rPr}<w:t>2</w:t></w:r>"
            + $"<w:r>{rPr}<w:fldChar w:fldCharType=\"end\"/></w:r>"
            + "</w:p>"
            + "</w:hdr>";
    }

    private static string HeaderFirst() =>
        XmlHead
        + $"<w:hdr xmlns:w=\"{NsW}\">"
        + "<w:p><w:pPr><w:spacing w:before=\"0\" w:after=\"0\" w:line=\"240\" w:lineRule=\"auto\"/><w:jc w:val=\"center\"/></w:pPr></w:p>"
        + "</w:hdr>";

    private static string Styles() =>
        XmlHead
        + $"<w:styles xmlns:w=\"{NsW}\">"
        + "<w:docDefaults>"
        + "<w:rPrDefault><w:rPr>"
        + $"<w:rFonts w:ascii=\"{FontName}\" w:hAnsi=\"{FontName}\" w:cs=\"{FontName}\"/>"
        + "<w:color w:val=\"000000\"/>"
        + "<w:sz w:val=\"26\"/><w:szCs w:val=\"26\"/>"
        + "<w:lang w:val=\"vi-VN\"/>"
        + "</w:rPr></w:rPrDefault>"
        + "<w:pPrDefault><w:pPr><w:spacing w:before=\"0\" w:after=\"120\" w:line=\"276\" w:lineRule=\"auto\"/></w:pPr></w:pPrDefault>"
        + "</w:docDefaults>"
        + "<w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\">"
        + "<w:name w:val=\"Normal\"/>"
        + "</w:style>"
        + "</w:styles>";

    /// <summary><c>Date.prototype.toISOString()</c> của thời điểm (mili giây UTC).</summary>
    public static string IsoString(double utcMs)
    {
        var f = JsLocalTime.Fields(utcMs);
        return $"{JsNumber.ToString(f.Year).PadLeft(4, '0')}-{f.Month + 1:00}-{f.Day:00}T{f.Hour:00}:{f.Minute:00}:{f.Second:00}.{f.Ms:000}Z";
    }

    private static string Core(string title, string creator, double exportUtcMs)
    {
        var iso = IsoString(exportUtcMs);
        return XmlHead
            + $"<cp:coreProperties xmlns:cp=\"{NsCp}\" xmlns:dc=\"{NsDc}\" xmlns:dcterms=\"{NsDcTerms}\" xmlns:xsi=\"{NsXsi}\">"
            + $"<dc:title>{Esc(title.Length > 0 ? title : "Báo cáo tình hình dịch HIV/AIDS")}</dc:title>"
            + $"<dc:creator>{Esc(creator.Length > 0 ? creator : "HEAD")}</dc:creator>"
            + $"<dcterms:created xsi:type=\"dcterms:W3CDTF\">{Esc(iso)}</dcterms:created>"
            + $"<dcterms:modified xsi:type=\"dcterms:W3CDTF\">{Esc(iso)}</dcterms:modified>"
            + "</cp:coreProperties>";
    }

    /// <summary>
    /// Sổ Excel nhúng của một biểu đồ Word (<c>buildEmbeddedXlsxBytes</c>): trang "Sheet1" gồm dòng tiêu đề và mỗi nhóm
    /// một dòng; số phần trăm có định dạng của trục.
    /// </summary>
    public static IReadOnlyList<XlsxSheet> EmbeddedSheets(ChartSpec spec)
    {
        var pct = spec.IsPercent ? (!string.IsNullOrEmpty(spec.AxisFormatCode) ? spec.AxisFormatCode : "0.0%") : null;
        var rows = new List<IReadOnlyList<XlsxCell?>>
        {
            new List<XlsxCell?> { XlsxCell.Str(!string.IsNullOrEmpty(spec.CategoryHeader) ? spec.CategoryHeader : "Nhóm") }
                .Concat(spec.Series.Select(s => (XlsxCell?)XlsxCell.Str(s.Name.Length > 0 ? s.Name : "Chuỗi"))).ToList(),
        };
        for (var r = 0; r < spec.Categories.Count; r++)
        {
            var row = new List<XlsxCell?> { XlsxCell.Str(spec.Categories[r]) };
            foreach (var s in spec.Series)
            {
                if (IsReportChart(spec))
                {
                    var percent = spec.IsPercent || (spec.Kind == "column-line" && spec.Series.TakeLast(spec.RateLines).Contains(s, ReferenceEqualityComparer.Instance));
                    row.Add(r >= s.Data.Count || !double.IsFinite(s.Data[r]) ? (XlsxCell?)null : XlsxCell.Num(s.Data[r], percent ? "0.0%" : "#,##0"));
                    continue;
                }
                var v = DataAt(s, r);
                row.Add(pct is null ? XlsxCell.Num(v) : XlsxCell.Num(v, pct));
            }

            rows.Add(row);
        }

        return [new XlsxSheet("Sheet1", rows)];
    }

    /// <summary><c>packDocx</c>: gói tệp Word; mỗi biểu đồ kèm một sổ Excel nhúng, ghi trong cùng một phiên SheetJS.</summary>
    public static byte[] PackDocx(string documentXml, string title, string creator, double exportUtcMs, IReadOnlyList<WordChart> charts)
    {
        var contentTypes = XmlHead
            + $"<Types xmlns=\"{NsCt}\">"
            + "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>"
            + "<Default Extension=\"xml\" ContentType=\"application/xml\"/>"
            + (charts.Count > 0 ? $"<Default Extension=\"xlsx\" ContentType=\"{CtXlsx}\"/>" : "")
            + "<Override PartName=\"/word/document.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml\"/>"
            + "<Override PartName=\"/word/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml\"/>"
            + "<Override PartName=\"/word/header1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml\"/>"
            + "<Override PartName=\"/word/header2.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml\"/>"
            + "<Override PartName=\"/docProps/core.xml\" ContentType=\"application/vnd.openxmlformats-package.core-properties+xml\"/>"
            + string.Concat(charts.Select((_, i) => $"<Override PartName=\"/word/charts/chart{i + 1}.xml\" ContentType=\"{CtChart}\"/>"))
            + string.Concat(charts.Select((ch, i) => HasMarks(ch.Spec) ? $"<Override PartName=\"/word/drawings/drawing{i + 1}.xml\" ContentType=\"{CtUserShapes}\"/>" : ""))
            + "</Types>";
        var rootRels = XmlHead
            + $"<Relationships xmlns=\"{NsRels}\">"
            + $"<Relationship Id=\"rId1\" Type=\"{RelDoc}\" Target=\"word/document.xml\"/>"
            + $"<Relationship Id=\"rId2\" Type=\"{RelCore}\" Target=\"docProps/core.xml\"/>"
            + "</Relationships>";
        var docRels = XmlHead
            + $"<Relationships xmlns=\"{NsRels}\">"
            + $"<Relationship Id=\"rId1\" Type=\"{RelStyles}\" Target=\"styles.xml\"/>"
            + $"<Relationship Id=\"rId2\" Type=\"{RelHeader}\" Target=\"header1.xml\"/>"
            + $"<Relationship Id=\"rId3\" Type=\"{RelHeader}\" Target=\"header2.xml\"/>"
            + string.Concat(charts.Select((ch, i) => $"<Relationship Id=\"{Esc(ch.RId.Length > 0 ? ch.RId : "rId" + (4 + i))}\" Type=\"{RelChart}\" Target=\"charts/chart{i + 1}.xml\"/>"))
            + "</Relationships>";

        static byte[] Utf8(string s) => Encoding.UTF8.GetBytes(s);
        var entries = new List<(string, byte[])>
        {
            ("[Content_Types].xml", Utf8(contentTypes)),
            ("_rels/.rels", Utf8(rootRels)),
            ("word/_rels/document.xml.rels", Utf8(docRels)),
            ("word/styles.xml", Utf8(Styles())),
            ("word/header1.xml", Utf8(HeaderDefault())),
            ("word/header2.xml", Utf8(HeaderFirst())),
            ("docProps/core.xml", Utf8(Core(title, creator, exportUtcMs))),
            ("word/document.xml", Utf8(documentXml)),
        };
        var session = new XlsxSession();
        for (var i = 0; i < charts.Count; i++)
        {
            var idx = i + 1;
            var embName = $"Microsoft_Excel_Worksheet{idx}.xlsx";
            entries.Add(($"word/charts/chart{idx}.xml", Utf8(ChartXml(charts[i].Spec, forWord: true))));
            entries.Add((
                $"word/charts/_rels/chart{idx}.xml.rels",
                Utf8(XmlHead + $"<Relationships xmlns=\"{NsRels}\">" + $"<Relationship Id=\"rId1\" Type=\"{RelPackage}\" Target=\"../embeddings/{embName}\"/>"
                    + (HasMarks(charts[i].Spec) ? $"<Relationship Id=\"rId2\" Type=\"{RelUserShapes}\" Target=\"../drawings/drawing{idx}.xml\"/>" : "") + "</Relationships>")));
            if (HasMarks(charts[i].Spec)) entries.Add(($"word/drawings/drawing{idx}.xml", Utf8(BarMarks(charts[i].Spec))));
            entries.Add(($"word/embeddings/{embName}", XlsxWriter.Write(EmbeddedSheets(charts[i].Spec), session)));
        }

        return StoreZip.Write(entries);
    }
}
