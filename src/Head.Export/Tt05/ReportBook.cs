using System.Globalization;
using System.Text;
using Head.Domain.Js;
using Head.Export.Xlsx;

namespace Head.Export.Tt05;

/// <summary>Một ô của sổ báo cáo: chữ hoặc số kèm định dạng. Dấu * và † nằm trong định dạng nên giá trị vẫn là số.</summary>
internal readonly record struct BookCell(string? Text, double? Number, string? Format)
{
    public static BookCell Blank => default;
    public static implicit operator BookCell(string? text) => new(text is { Length: > 0 } ? text : null, null, null);
    public static BookCell Of(double? value, string format, string mark = "") => value is null ? default : new(null, value, mark.Length > 0 ? $"{format}\"{mark}\"" : format);
    public bool Has => Text is not null || Number is not null;
}

/// <summary>Một trang của sổ báo cáo. Dòng 5 là tiêu đề cột, dữ liệu từ dòng 6.</summary>
internal sealed record BookSheet(string Name, string Title, string Subtitle, IReadOnlyList<string> Head, IReadOnlyList<BookCell[]> Rows, IReadOnlyList<double> Widths)
{
    /// <summary>Dòng 3, ví dụ dòng ghi bản dùng số giả.</summary>
    public string Banner { get; init; } = "";

    /// <summary>Câu lưu ý ở dòng 4, gộp ô và xuống dòng.</summary>
    public string Note { get; init; } = "";

    /// <summary>Số cột luôn giữ bên trái khi cuộn.</summary>
    public int Fixed { get; init; } = 1;

    public bool Filter { get; init; }

    /// <summary>Số dòng tổng ở cuối trang: in đậm, nằm ngoài bộ lọc.</summary>
    public int Totals { get; init; }
}

/// <summary>
/// Ghi sổ Excel của báo cáo TT05. Chữ ghi thẳng trong ô, nên tên bắt đầu bằng = + - @ là chữ, không thành công thức; các ô này có thêm
/// dấu "chữ" (quotePrefix) để sửa lại trong Excel vẫn là chữ.
/// </summary>
internal static class ReportBook
{
    private const string Head = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    private const string Main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private const string Rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const string Package = "http://schemas.openxmlformats.org/package/2006/relationships";
    private const string Content = "application/vnd.openxmlformats-officedocument.spreadsheetml.";

    private enum Look { Body, Bold, Title, Small, Banner, Header, HeaderRight, Note, After, BoldAfter }

    /// <summary>Ký tự đầu khiến Excel hiểu chữ gõ vào là công thức.</summary>
    internal static bool LikeFormula(string text) => text.TrimStart() is ['=' or '+' or '-' or '@', ..];

    private sealed class Styles
    {
        private readonly List<string> formats = [];
        private readonly List<(Look Look, string? Format, bool Quote)> used = [];

        public int Of(Look look, string? format, bool quote)
        {
            var i = used.IndexOf((look, format, quote));
            if (i >= 0) return i + 1;
            used.Add((look, format, quote));
            return used.Count;
        }

        public string Xml()
        {
            var xfs = new StringBuilder("""<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>""");
            foreach (var (look, format, quote) in used)
            {
                var number = 0;
                if (format is not null)
                {
                    if (!formats.Contains(format)) formats.Add(format);
                    number = 164 + formats.IndexOf(format);
                }

                var (font, fill, border) = look switch { Look.Bold => (1, 0, 0), Look.Title => (2, 0, 0), Look.Small => (3, 0, 0), Look.Banner => (4, 0, 0), Look.Header or Look.HeaderRight => (1, 2, 1), Look.BoldAfter => (1, 0, 0), Look.Note => (3, 0, 0), _ => (0, 0, 0) };
                var align = look switch
                {
                    Look.Title or Look.Small or Look.Banner => "",
                    Look.Header => """<alignment vertical="center" wrapText="1"/>""",
                    Look.HeaderRight => """<alignment horizontal="right" vertical="center" wrapText="1"/>""",
                    // Chữ đứng sau cột số thì thụt vào một chút để không dính vào số.
                    Look.After or Look.BoldAfter => """<alignment horizontal="left" vertical="top" wrapText="1" indent="1"/>""",
                    _ => """<alignment vertical="top" wrapText="1"/>""",
                };
                xfs.Append($"""<xf numFmtId="{number}" fontId="{font}" fillId="{fill}" borderId="{border}" xfId="0" applyFont="1"{(number > 0 ? " applyNumberFormat=\"1\"" : "")}{(fill > 0 ? " applyFill=\"1\" applyBorder=\"1\"" : "")}{(quote ? " quotePrefix=\"1\"" : "")}{(align.Length > 0 ? $" applyAlignment=\"1\">{align}</xf>" : "/>")}""");
            }

            static string Font(int size, string color, bool bold) => $"""<font>{(bold ? "<b/>" : "")}<sz val="{size}"/><color rgb="FF{color}"/><name val="Arial"/><family val="2"/></font>""";
            return Head + $"""<styleSheet xmlns="{Main}">"""
                + (formats.Count == 0 ? "" : $"<numFmts count=\"{formats.Count}\">{string.Concat(formats.Select((f, i) => $"<numFmt numFmtId=\"{164 + i}\" formatCode=\"{XlsxWriter.Escape(f)}\"/>"))}</numFmts>")
                + $"""<fonts count="5">{Font(10, "000000", false)}{Font(10, "000000", true)}{Font(14, "003A6B", true)}{Font(9, "44546A", false)}{Font(9, "BB4D00", true)}</fonts>"""
                + """<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD7F1FF"/><bgColor indexed="64"/></patternFill></fill></fills>"""
                + """<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF93A3B3"/></bottom><diagonal/></border></borders>"""
                + """<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>"""
                + $"""<cellXfs count="{used.Count + 1}">{xfs}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>""";
        }
    }

    public static byte[] Write(IReadOnlyList<BookSheet> sheets, string title, double createdUtcMs)
    {
        var styles = new Styles();
        var bodies = sheets.Select((s, i) => Sheet(s, i == 0, styles)).ToList();
        static string Quoted(BookSheet s) => $"'{s.Name.Replace("'", "''", StringComparison.Ordinal)}'";
        var names = string.Concat(sheets.Select((s, i) => s.Filter && s.Rows.Count > s.Totals ? $"""<definedName name="_xlnm._FilterDatabase" localSheetId="{i}" hidden="1">{XlsxWriter.Escape(Quoted(s))}!{Area(s, true)}</definedName>""" : ""))
            + string.Concat(sheets.Select((s, i) => $"""<definedName name="_xlnm.Print_Titles" localSheetId="{i}">{XlsxWriter.Escape(Quoted(s))}!$5:$5</definedName>"""));
        var time = DateTimeOffset.FromUnixTimeMilliseconds((long)createdUtcMs).UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
        List<(string Path, string Xml)> parts =
        [
            ("[Content_Types].xml", $"""{Head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="{Content}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="{Content}styles+xml"/>{string.Concat(sheets.Select((_, i) => $"<Override PartName=\"/xl/worksheets/sheet{i + 1}.xml\" ContentType=\"{Content}worksheet+xml\"/>"))}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>"""),
            ("_rels/.rels", $"""{Head}<Relationships xmlns="{Package}"><Relationship Id="rId1" Type="{Rel}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>"""),
            ("docProps/core.xml", $"""{Head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>{XlsxWriter.Escape(title)}</dc:title><dc:creator>HEAD</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">{time}</dcterms:created></cp:coreProperties>"""),
            ("xl/workbook.xml", $"""{Head}<workbook xmlns="{Main}" xmlns:r="{Rel}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>{string.Concat(sheets.Select((s, i) => $"<sheet name=\"{XlsxWriter.Escape(s.Name)}\" sheetId=\"{i + 1}\" r:id=\"rId{i + 1}\"/>"))}</sheets><definedNames>{names}</definedNames></workbook>"""),
            ("xl/_rels/workbook.xml.rels", $"""{Head}<Relationships xmlns="{Package}">{string.Concat(sheets.Select((_, i) => $"<Relationship Id=\"rId{i + 1}\" Type=\"{Rel}/worksheet\" Target=\"worksheets/sheet{i + 1}.xml\"/>"))}<Relationship Id="rId{sheets.Count + 1}" Type="{Rel}/styles" Target="styles.xml"/></Relationships>"""),
            ("xl/styles.xml", styles.Xml()),
            .. bodies.Select((b, i) => ($"xl/worksheets/sheet{i + 1}.xml", b)),
        ];
        return XlsxWriter.Pack(parts.Select(p => (p.Path, Encoding.UTF8.GetBytes(p.Xml))));
    }

    private static string Area(BookSheet s, bool absolute)
    {
        var (col, row) = (XlsxWriter.ColumnName(s.Head.Count - 1), 5 + s.Rows.Count - s.Totals);
        return absolute ? $"$A$5:${col}${row}" : $"A5:{col}{row}";
    }

    private static string Sheet(BookSheet s, bool first, Styles styles)
    {
        if (s.Widths.Count != s.Head.Count || s.Rows.Any(r => r.Length != s.Head.Count)) throw new ArgumentException("Số cột không khớp: " + s.Name, nameof(s));
        var last = 5 + s.Rows.Count;
        var body = new StringBuilder();
        // Câu lưu ý trải trên các cột đầu, đủ rộng để đọc, không quá bề rộng của bảng.
        var (across, width) = (0, 0.0);
        while (across < s.Head.Count && width < 110) width += s.Widths[across++];
        var numeric = Enumerable.Range(0, s.Head.Count).Select(c => s.Rows.Any(r => r[c].Number is not null)).ToArray();
        void Row(int at, IEnumerable<BookCell> cells, Look look, double? height = null)
        {
            var xml = new StringBuilder();
            foreach (var (cell, c) in cells.Select((cell, c) => (cell, c)))
            {
                if (!cell.Has && look is not (Look.Header or Look.Bold)) continue;
                var place = XlsxWriter.ColumnName(c) + at.ToString(CultureInfo.InvariantCulture);
                var own = look == Look.Header && numeric[c] ? Look.HeaderRight : cell.Number is not null || c == 0 || !numeric[c - 1] ? look : look switch { Look.Body => Look.After, Look.Bold => Look.BoldAfter, _ => look };
                var style = styles.Of(own, cell.Format, cell.Text is { } t && LikeFormula(t));
                xml.Append(cell.Text is { } text ? $"""<c r="{place}" s="{style}" t="inlineStr"><is><t xml:space="preserve">{XlsxWriter.Escape(text)}</t></is></c>"""
                    : cell.Number is { } n ? $"""<c r="{place}" s="{style}"><v>{JsNumber.ToString(n)}</v></c>""" : $"""<c r="{place}" s="{style}"/>""");
            }

            if (xml.Length > 0) body.Append(CultureInfo.InvariantCulture, $"<row r=\"{at}\"{(height is { } h ? $" ht=\"{h:0.##}\" customHeight=\"1\"" : "")}>{xml}</row>");
        }

        Row(1, [s.Title], Look.Title, 22);
        Row(2, [s.Subtitle], Look.Small);
        Row(3, [s.Banner], Look.Banner);
        Row(4, [s.Note], Look.Note, 12.5 * Math.Ceiling(s.Note.Length / Math.Max(20, width * 1.05)));
        Row(5, s.Head.Select(h => (BookCell)h), Look.Header);
        for (var r = 0; r < s.Rows.Count; r++) Row(6 + r, s.Rows[r], r >= s.Rows.Count - s.Totals ? Look.Bold : Look.Body);

        var corner = XlsxWriter.ColumnName(s.Fixed) + "6";
        var pane = s.Fixed == 0
            ? """<pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A6" sqref="A6"/>"""
            : $"""<pane xSplit="{s.Fixed}" ySplit="5" topLeftCell="{corner}" activePane="bottomRight" state="frozen"/><selection pane="topRight"/><selection pane="bottomLeft"/><selection pane="bottomRight" activeCell="{corner}" sqref="{corner}"/>""";
        return $"""{Head}<worksheet xmlns="{Main}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:{XlsxWriter.ColumnName(s.Head.Count - 1)}{last}"/>"""
            + $"""<sheetViews><sheetView showGridLines="0"{(first ? " tabSelected=\"1\"" : "")} workbookViewId="0">{pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="13"/>"""
            + $"<cols>{string.Concat(s.Widths.Select((w, i) => string.Create(CultureInfo.InvariantCulture, $"<col min=\"{i + 1}\" max=\"{i + 1}\" width=\"{w + 0.71:0.##}\" customWidth=\"1\"/>")))}</cols>"
            + $"<sheetData>{body}</sheetData>"
            + (s.Filter && s.Rows.Count > s.Totals ? $"""<autoFilter ref="{Area(s, false)}"/>""" : "")
            + (s.Note.Length > 0 && across > 1 ? $"""<mergeCells count="1"><mergeCell ref="A4:{XlsxWriter.ColumnName(across - 1)}4"/></mergeCells>""" : "")
            + """<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;A&amp;RTrang &amp;P/&amp;N</oddFooter></headerFooter></worksheet>""";
    }
}
