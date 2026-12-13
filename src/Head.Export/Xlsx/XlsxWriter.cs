using System.IO.Compression;
using System.Text;
using Head.Domain.Js;

namespace Head.Export.Xlsx;

/// <summary>Loại ô: chữ (<c>t="str"</c>), số, ngày (ghi thành số ngày kiểu Excel kèm định dạng).</summary>
public enum XlsxCellKind
{
    Text,
    Number,
    Date,
}

/// <summary>
/// Một ô của mảng <c>aoa</c> truyền cho <c>XLSX.utils.aoa_to_sheet</c> của HEAD 1.0: chữ, số, hoặc ngày
/// (<c>{ t: "d", v: Date, z }</c>; thời điểm là mili giây UTC của đối tượng Date).
/// </summary>
public readonly record struct XlsxCell(XlsxCellKind Kind, string? Text, double Number, string? Format)
{
    public static XlsxCell Str(string s) => new(XlsxCellKind.Text, s, 0, null);

    public static XlsxCell Num(double n) => new(XlsxCellKind.Number, null, n, null);

    /// <summary>Ô ngày: <paramref name="utcMs"/> như <c>Date.getTime()</c>, <paramref name="format"/> như "dd/mm/yyyy".</summary>
    public static XlsxCell Date(double utcMs, string format) => new(XlsxCellKind.Date, null, utcMs, format);

    public static implicit operator XlsxCell(string s) => Str(s);

    public static implicit operator XlsxCell(double n) => Num(n);
}

/// <summary>
/// Một trang: các dòng của mảng <c>aoa</c> (null là ô <c>null</c> của JS: mở rộng vùng dữ liệu nhưng không ghi ô) và độ rộng
/// cột tính bằng số ký tự (<c>!cols</c> dạng <c>{ wch }</c>).
/// </summary>
public sealed record XlsxSheet(string Name, IReadOnlyList<IReadOnlyList<XlsxCell?>> Rows, IReadOnlyList<double>? ColumnWidths = null);

/// <summary>
/// Ghi tệp .xlsx giống <c>XLSX.write(wb, { bookType: "xlsx", type: "array", compression: true })</c> của SheetJS 0.18.5
/// (legacy/src/vendor/xlsx.js) với trang dựng bằng <c>aoa_to_sheet</c>: cùng các phần XML, cùng nội dung từng phần, cùng
/// thứ tự phần trong tệp zip. Chuỗi ghi kiểu <c>t="str"</c> (không dùng bảng chuỗi chung), ngày ghi thành số ngày tính theo
/// giờ Việt Nam như hàm <c>datenum</c> của SheetJS (kể cả độ lệch vài chục giây do múi giờ năm 1899).
/// </summary>
/// <remarks>
/// Khác HEAD 1.0 ở một điểm không nhìn thấy: SheetJS giữ bảng định dạng số dùng chung cho cả lần đọc tệp, nên tệp xuất của
/// HEAD 1.0 còn chép các định dạng số của tệp HIV INFO đã nạp vào <c>styles.xml</c> (không ô nào dùng). Ở đây bảng định dạng
/// luôn là bảng gốc của SheetJS cộng các định dạng ô dùng tới, như lần ghi đầu tiên trong một phiên SheetJS mới.
/// </remarks>
public static class XlsxWriter
{
    private const string Header = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\r\n";
    private const string MainNs = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private const string RelNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

    /// <summary>Định dạng số 56 có sẵn trong bảng gốc của SheetJS, luôn được ghi vào <c>numFmts</c>.</summary>
    private const string Format56 = "\"上午/下午 \"hh\"時\"mm\"分\"ss\"秒 \"";

    /// <summary>Mã định dạng tự đặt đầu tiên còn trống trong bảng gốc (hàm ghi kiểu ô của SheetJS dò từ 60).</summary>
    private const int FirstCustomFormat = 60;

    private const int MaxText = 32767;

    // 1899-12-30 00:00 giờ địa phương và getTimezoneOffset của nó (hàm datenum: biến sr của SheetJS).
    private static readonly double BaseDate = JsLocalTime.FromLocal(1899, 11, 30);
    private static readonly double BaseOffset = JsLocalTime.TimezoneOffset(BaseDate);

    private static readonly Lazy<string> Theme = new(() => Part("theme1.xml"));
    private static readonly Lazy<string> Metadata = new(() => Part("metadata.xml"));

    /// <summary>Các phần XML của tệp, theo thứ tự trong tệp zip của SheetJS.</summary>
    public static IReadOnlyList<(string Path, string Content)> Parts(IReadOnlyList<XlsxSheet> sheets)
    {
        ArgumentNullException.ThrowIfNull(sheets);
        if (sheets.Count == 0)
        {
            throw new ArgumentException("Workbook is empty", nameof(sheets));
        }

        var styles = new StyleTable();
        var sheetXml = sheets.Select(s => SheetXml(s, styles)).ToList();
        var parts = new List<(string, string)>
        {
            ("xl/_rels/workbook.xml.rels", WorkbookRels(sheets.Count)),
            ("xl/theme/theme1.xml", Theme.Value),
            ("xl/styles.xml", styles.Xml()),
        };
        for (var i = 0; i < sheetXml.Count; i++)
        {
            parts.Add(($"xl/worksheets/sheet{i + 1}.xml", sheetXml[i]));
        }

        parts.Add(("xl/metadata.xml", Metadata.Value));
        parts.Add(("xl/workbook.xml", WorkbookXml(sheets)));
        parts.Add(("_rels/.rels", RootRels));
        parts.Add(("docProps/app.xml", AppXml(sheets)));
        parts.Add(("docProps/core.xml", CoreXml));
        parts.Add(("[Content_Types].xml", ContentTypes(sheets.Count)));
        return parts;
    }

    /// <summary>Nội dung tệp .xlsx (zip, nén deflate, giờ của mọi phần là 01/01/1980 để hai lần ghi cùng dữ liệu ra cùng tệp).</summary>
    public static byte[] Write(IReadOnlyList<XlsxSheet> sheets)
    {
        var parts = Parts(sheets);
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
        {
            var stamp = new DateTimeOffset(1980, 1, 1, 0, 0, 0, TimeSpan.Zero);
            foreach (var (path, content) in parts)
            {
                var entry = zip.CreateEntry(path, CompressionLevel.Optimal);
                entry.LastWriteTime = stamp;
                using var stream = entry.Open();
                var bytes = Encoding.UTF8.GetBytes(content);
                stream.Write(bytes);
            }
        }

        return buffer.ToArray();
    }

    /// <summary>Hàm <c>datenum</c> của SheetJS: số ngày kể từ 30/12/1899 theo giờ địa phương.</summary>
    public static double DateNumber(double utcMs)
    {
        var threshold = BaseDate + ((JsLocalTime.TimezoneOffset(utcMs) - BaseOffset) * 60000);
        return (utcMs - threshold) / JsLocalTime.MsPerDay;
    }

    /// <summary>Độ rộng cột của SheetJS từ số ký tự (<c>wch</c>), với độ rộng ký tự mặc định 6 điểm ảnh.</summary>
    public static double ColumnWidth(double wch) => Math.Floor(((((wch * 6) + 5) / 6) * 256) + 0.5) / 256;

    /// <summary>Tên cột kiểu Excel: 0 → A, 26 → AA.</summary>
    public static string ColumnName(int c)
    {
        var s = "";
        for (c++; c > 0; c = (c - 1) / 26)
        {
            s = (char)('A' + ((c - 1) % 26)) + s;
        }

        return s;
    }

    private static string SheetXml(XlsxSheet sheet, StyleTable styles)
    {
        // aoa_to_sheet: vùng dữ liệu gồm mọi ô có giá trị khác undefined (kể cả null), cột luôn bắt đầu từ A.
        int sr = -1, er = -1, ec = -1;
        for (var r = 0; r < sheet.Rows.Count; r++)
        {
            if (sheet.Rows[r].Count > 0)
            {
                sr = sr < 0 ? r : sr;
                er = r;
                ec = Math.Max(ec, sheet.Rows[r].Count - 1);
            }
        }

        var hasRef = er >= 0;
        var reference = hasRef ? Range(sr, er, ec) : "A1";
        var sb = new StringBuilder(Header);
        sb.Append("<worksheet xmlns=\"").Append(MainNs).Append("\" xmlns:r=\"").Append(RelNs).Append("\">");
        sb.Append("<dimension ref=\"").Append(reference).Append("\"/>");
        sb.Append("<sheetViews><sheetView workbookViewId=\"0\"/></sheetViews>");
        if (sheet.ColumnWidths is { Count: > 0 } widths)
        {
            sb.Append("<cols>");
            for (var i = 0; i < widths.Count; i++)
            {
                sb.Append("<col min=\"").Append(i + 1).Append("\" max=\"").Append(i + 1).Append("\" width=\"")
                    .Append(JsNumber.ToString(ColumnWidth(widths[i]))).Append("\" customWidth=\"1\"/>");
            }

            sb.Append("</cols>");
        }

        var rows = new StringBuilder();
        if (hasRef)
        {
            for (var r = sr; r <= er; r++)
            {
                var cells = new StringBuilder();
                var row = sheet.Rows[r];
                for (var c = 0; c < row.Count; c++)
                {
                    if (row[c] is { } cell)
                    {
                        cells.Append(CellXml(cell, ColumnName(c) + (r + 1), styles));
                    }
                }

                if (cells.Length > 0)
                {
                    rows.Append(Tag("row", cells.ToString(), $" r=\"{r + 1}\""));
                }
            }
        }

        sb.Append(rows.Length > 0 ? "<sheetData>" + rows + "</sheetData>" : "<sheetData/>");
        sb.Append("<ignoredErrors><ignoredError numberStoredAsText=\"1\" sqref=\"").Append(reference).Append("\"/></ignoredErrors>");
        sb.Append("</worksheet>");
        return sb.ToString();
    }

    private static string CellXml(XlsxCell cell, string reference, StyleTable styles)
    {
        string value;
        string? format = null;
        string? type = null;
        switch (cell.Kind)
        {
            case XlsxCellKind.Number:
                value = JsNumber.ToString(cell.Number);
                break;
            case XlsxCellKind.Date:
                value = JsNumber.ToString(DateNumber(cell.Number));
                format = cell.Format;
                break;
            default:
                value = cell.Text ?? "";
                if (value.Length > MaxText)
                {
                    throw new ArgumentException("Text length must not exceed 32767 characters");
                }

                type = "str";
                break;
        }

        var attrs = new StringBuilder(" r=\"").Append(reference).Append('"');
        var style = styles.Index(format);
        if (style != 0)
        {
            attrs.Append(" s=\"").Append(style).Append('"');
        }

        if (type is not null)
        {
            attrs.Append(" t=\"").Append(type).Append('"');
        }

        return Tag("c", Tag("v", Escape(value), ""), attrs.ToString());
    }

    /// <summary>Hàm <c>writextag</c> của SheetJS: thêm <c>xml:space="preserve"</c> khi nội dung có khoảng trắng đầu, cuối hoặc xuống dòng.</summary>
    private static string Tag(string name, string content, string attrs)
    {
        var preserve = content.Contains('\n')
            || (content.Length > 0 && (JsString.IsWhitespace(content[0]) || JsString.IsWhitespace(content[^1])));
        return "<" + name + attrs + (preserve ? " xml:space=\"preserve\"" : "") + ">" + content + "</" + name + ">";
    }

    /// <summary>Hàm <c>escapexml</c> của SheetJS: năm ký tự đặc biệt thành thực thể, ký tự điều khiển (trừ tab và xuống dòng) thành <c>_xHHHH_</c>.</summary>
    public static string Escape(string s)
    {
        var sb = new StringBuilder(s.Length);
        foreach (var ch in s)
        {
            switch (ch)
            {
                case '&':
                    sb.Append("&amp;");
                    break;
                case '<':
                    sb.Append("&lt;");
                    break;
                case '>':
                    sb.Append("&gt;");
                    break;
                case '"':
                    sb.Append("&quot;");
                    break;
                case '\'':
                    sb.Append("&apos;");
                    break;
                default:
                    if (ch <= '\u0008' || (ch >= '\u000b' && ch <= '\u001f'))
                    {
                        sb.Append("_x").Append(((int)ch).ToString("x4", System.Globalization.CultureInfo.InvariantCulture)).Append('_');
                    }
                    else
                    {
                        sb.Append(ch);
                    }

                    break;
            }
        }

        return sb.ToString();
    }

    private static string Range(int sr, int er, int ec)
    {
        var start = "A" + (sr + 1);
        var end = ColumnName(ec) + (er + 1);
        return start == end ? start : start + ":" + end;
    }

    private static string WorkbookRels(int sheetCount)
    {
        var sb = new StringBuilder(Header);
        sb.Append("<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">");
        for (var i = 1; i <= sheetCount; i++)
        {
            sb.Append($"<Relationship Id=\"rId{i}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet{i}.xml\"/>");
        }

        sb.Append($"<Relationship Id=\"rId{sheetCount + 1}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme\" Target=\"theme/theme1.xml\"/>");
        sb.Append($"<Relationship Id=\"rId{sheetCount + 2}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/>");
        sb.Append($"<Relationship Id=\"rId{sheetCount + 3}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/sheetMetadata\" Target=\"metadata.xml\"/>");
        sb.Append("</Relationships>");
        return sb.ToString();
    }

    private static string WorkbookXml(IReadOnlyList<XlsxSheet> sheets)
    {
        var sb = new StringBuilder(Header);
        sb.Append("<workbook xmlns=\"").Append(MainNs).Append("\" xmlns:r=\"").Append(RelNs).Append("\"><workbookPr codeName=\"ThisWorkbook\"/><sheets>");
        for (var i = 0; i < sheets.Count; i++)
        {
            sb.Append("<sheet name=\"").Append(Escape(JsString.Slice(sheets[i].Name, 0, 31))).Append("\" sheetId=\"").Append(i + 1)
                .Append("\" r:id=\"rId").Append(i + 1).Append("\"/>");
        }

        sb.Append("</sheets></workbook>");
        return sb.ToString();
    }

    private const string RootRels = Header
        + "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
        + "<Relationship Id=\"rId2\" Type=\"http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties\" Target=\"docProps/core.xml\"/>"
        + "<Relationship Id=\"rId3\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties\" Target=\"docProps/app.xml\"/>"
        + "<Relationship Id=\"rId1\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument\" Target=\"xl/workbook.xml\"/>"
        + "</Relationships>";

    private const string CoreXml = Header
        + "<cp:coreProperties xmlns:cp=\"http://schemas.openxmlformats.org/package/2006/metadata/core-properties\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:dcterms=\"http://purl.org/dc/terms/\" xmlns:dcmitype=\"http://purl.org/dc/dcmitype/\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\"/>";

    private static string AppXml(IReadOnlyList<XlsxSheet> sheets)
    {
        var sb = new StringBuilder(Header);
        sb.Append("<Properties xmlns=\"http://schemas.openxmlformats.org/officeDocument/2006/extended-properties\" xmlns:vt=\"http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes\">");
        sb.Append("<Application>SheetJS</Application><HeadingPairs><vt:vector size=\"2\" baseType=\"variant\"><vt:variant><vt:lpstr>Worksheets</vt:lpstr></vt:variant><vt:variant><vt:i4>")
            .Append(sheets.Count).Append("</vt:i4></vt:variant></vt:vector></HeadingPairs>");
        sb.Append("<TitlesOfParts><vt:vector size=\"").Append(sheets.Count).Append("\" baseType=\"lpstr\">");
        foreach (var s in sheets)
        {
            // Tên trang trong TitlesOfParts không kèm xml:space, kể cả khi có khoảng trắng cuối.
            sb.Append("<vt:lpstr>").Append(Escape(s.Name)).Append("</vt:lpstr>");
        }

        sb.Append("</vt:vector></TitlesOfParts></Properties>");
        return sb.ToString();
    }

    private static string ContentTypes(int sheetCount)
    {
        var sb = new StringBuilder(Header);
        sb.Append("<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\" xmlns:xsd=\"http://www.w3.org/2001/XMLSchema\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\">");
        foreach (var (ext, type) in DefaultTypes)
        {
            sb.Append("<Default Extension=\"").Append(ext).Append("\" ContentType=\"").Append(type).Append("\"/>");
        }

        sb.Append("<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>");
        for (var i = 1; i <= sheetCount; i++)
        {
            sb.Append($"<Override PartName=\"/xl/worksheets/sheet{i}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>");
        }

        sb.Append("<Override PartName=\"/xl/theme/theme1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.theme+xml\"/>");
        sb.Append("<Override PartName=\"/xl/styles.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml\"/>");
        sb.Append("<Override PartName=\"/docProps/core.xml\" ContentType=\"application/vnd.openxmlformats-package.core-properties+xml\"/>");
        sb.Append("<Override PartName=\"/docProps/app.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.extended-properties+xml\"/>");
        sb.Append("<Override PartName=\"/xl/metadata.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheetMetadata+xml\"/>");
        sb.Append("</Types>");
        return sb.ToString();
    }

    private static readonly (string Ext, string Type)[] DefaultTypes =
    [
        ("xml", "application/xml"),
        ("bin", "application/vnd.ms-excel.sheet.binary.macroEnabled.main"),
        ("vml", "application/vnd.openxmlformats-officedocument.vmlDrawing"),
        ("data", "application/vnd.openxmlformats-officedocument.model+data"),
        ("bmp", "image/bmp"),
        ("png", "image/png"),
        ("gif", "image/gif"),
        ("emf", "image/x-emf"),
        ("wmf", "image/x-wmf"),
        ("jpg", "image/jpeg"),
        ("jpeg", "image/jpeg"),
        ("tif", "image/tiff"),
        ("tiff", "image/tiff"),
        ("pdf", "application/pdf"),
        ("rels", "application/vnd.openxmlformats-package.relationships+xml"),
    ];

    private static string Part(string name)
    {
        using var stream = typeof(XlsxWriter).Assembly.GetManifestResourceStream("Head.Export.Xlsx.Parts." + name)
            ?? throw new InvalidOperationException("Thiếu phần cố định của tệp .xlsx: " + name);
        using var reader = new StreamReader(stream, new UTF8Encoding(false));
        return reader.ReadToEnd();
    }

    /// <summary>
    /// Kiểu ô (<c>cellXfs</c>) và định dạng số tự đặt, theo thứ tự gặp lần đầu khi ghi các trang (hàm <c>get_cell_style</c>).
    /// Kiểu 0 là định dạng "General".
    /// </summary>
    private sealed class StyleTable
    {
        private readonly List<string> custom = [];
        private readonly List<int> xfs = [0];

        public int Index(string? format)
        {
            var id = format is null or "General" ? 0 : FormatId(format);
            var i = xfs.IndexOf(id);
            if (i >= 0)
            {
                return i;
            }

            xfs.Add(id);
            return xfs.Count - 1;
        }

        private int FormatId(string format)
        {
            var i = custom.IndexOf(format);
            if (i < 0)
            {
                custom.Add(format);
                i = custom.Count - 1;
            }

            return FirstCustomFormat + i;
        }

        public string Xml()
        {
            var sb = new StringBuilder(Header);
            sb.Append("<styleSheet xmlns=\"").Append(MainNs).Append("\" xmlns:vt=\"http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes\">");
            sb.Append("<numFmts count=\"").Append(1 + custom.Count).Append("\">");
            sb.Append("<numFmt numFmtId=\"56\" formatCode=\"").Append(Escape(Format56)).Append("\"/>");
            for (var i = 0; i < custom.Count; i++)
            {
                sb.Append("<numFmt numFmtId=\"").Append(FirstCustomFormat + i).Append("\" formatCode=\"").Append(Escape(custom[i])).Append("\"/>");
            }

            sb.Append("</numFmts>");
            sb.Append("<fonts count=\"1\"><font><sz val=\"12\"/><color theme=\"1\"/><name val=\"Calibri\"/><family val=\"2\"/><scheme val=\"minor\"/></font></fonts>");
            sb.Append("<fills count=\"2\"><fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill></fills>");
            sb.Append("<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>");
            sb.Append("<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>");
            sb.Append("<cellXfs count=\"").Append(xfs.Count).Append("\">");
            foreach (var id in xfs)
            {
                sb.Append("<xf numFmtId=\"").Append(id).Append("\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/>");
            }

            sb.Append("</cellXfs>");
            sb.Append("<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles><dxfs count=\"0\"/>");
            sb.Append("<tableStyles count=\"0\" defaultTableStyle=\"TableStyleMedium9\" defaultPivotStyle=\"PivotStyleMedium4\"/></styleSheet>");
            return sb.ToString();
        }
    }
}
