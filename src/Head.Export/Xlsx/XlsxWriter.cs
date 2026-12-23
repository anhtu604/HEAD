using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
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

    /// <summary>Ô số có định dạng (<c>{ t: "n", v, z }</c>), ví dụ "0.0%".</summary>
    public static XlsxCell Num(double n, string format) => new(XlsxCellKind.Number, null, n, format);

    /// <summary>Ô ngày: <paramref name="utcMs"/> như <c>Date.getTime()</c>, <paramref name="format"/> như "dd/mm/yyyy".</summary>
    public static XlsxCell Date(double utcMs, string format) => new(XlsxCellKind.Date, null, utcMs, format);

    public static implicit operator XlsxCell(string s) => Str(s);

    public static implicit operator XlsxCell(double n) => Num(n);
}

/// <summary>
/// Một trang: các dòng của mảng <c>aoa</c> (null là ô <c>null</c> của JS: mở rộng vùng dữ liệu nhưng không ghi ô) và độ rộng
/// cột tính bằng số ký tự (<c>!cols</c> dạng <c>{ wch }</c>).
/// </summary>
public sealed record XlsxSheet(string Name, IReadOnlyList<IReadOnlyList<XlsxCell?>> Rows, IReadOnlyList<double>? ColumnWidths = null)
{
    /// <summary>Vùng bộ lọc tự động (<c>!autofilter</c>), ví dụ "A3:AF8"; kèm tên định nghĩa <c>_xlnm._FilterDatabase</c>.</summary>
    public string? AutoFilter { get; init; }

    public (string Range, string Options)? ListValidation { get; init; }

    /// <summary>
    /// Ô tô đỏ (dòng, cột tính từ 0), như bước chỉnh tệp <c>patchQualityXlsxBytes</c> của HEAD 1.0: chữ đậm đỏ trên nền hồng.
    /// </summary>
    public IReadOnlySet<(int Row, int Col)>? Highlights { get; init; }
    public IReadOnlyDictionary<(int Row, int Col), int>? HighlightLevels { get; init; }

    /// <summary>Cố định cột và hàng đầu (số cột, số hàng), như <c>patchQualityXlsxBytes</c>.</summary>
    public (int X, int Y)? Freeze { get; init; }

    /// <summary>Vùng ô gộp (<c>!merges</c>): dòng, cột đầu và cuối, tính từ 0.</summary>
    public IReadOnlyList<(int R1, int C1, int R2, int C2)>? Merges { get; init; }

    /// <summary>
    /// Liên kết tới vị trí trong sổ (ô <c>l: { Target: "#..." }</c> của SheetJS): dòng, cột tính từ 0 → vị trí, ví dụ
    /// <c>'Trang'!A1</c>. Chỉ ô có giá trị mới mang liên kết.
    /// </summary>
    public IReadOnlyDictionary<(int Row, int Col), string>? Links { get; init; }

    /// <summary>Trang được chỉnh sau khi ghi (tô ô hoặc cố định hàng, cột).</summary>
    internal bool Patched => Freeze is not null || Highlights is { Count: > 0 };
}

/// <summary>
/// Một phiên SheetJS: bảng định dạng số dùng chung cho mọi lần ghi trong phiên. Định dạng tự đặt mà một lần ghi đăng ký
/// (từ mã 60) còn lại cho các lần ghi sau và được ghi vào <c>numFmts</c> của chúng dù không ô nào dùng, như các tệp Excel
/// nhúng trong cùng một tệp Word của báo cáo NĐ30.
/// </summary>
public sealed class XlsxSession
{
    internal List<string> Custom { get; } = [];
}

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
public static partial class XlsxWriter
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
    /// <param name="sheets">Các trang.</param>
    /// <param name="session">Phiên SheetJS dùng chung bảng định dạng số; null là một phiên mới.</param>
    public static IReadOnlyList<(string Path, string Content)> Parts(IReadOnlyList<XlsxSheet> sheets, XlsxSession? session = null)
    {
        ArgumentNullException.ThrowIfNull(sheets);
        if (sheets.Count == 0)
        {
            throw new ArgumentException("Workbook is empty", nameof(sheets));
        }

        // Kiểu ô của mọi ô có định dạng (ngày, số có định dạng) theo thứ tự ghi, để biết trước số kiểu gốc: ô tô đỏ dùng bản
        // sao của kiểu gốc đứng sau chúng.
        var styles = new StyleTable((session ?? new XlsxSession()).Custom);
        foreach (var sheet in sheets)
        {
            foreach (var row in sheet.Rows)
            {
                foreach (var cell in row)
                {
                    if (cell is { Kind: not XlsxCellKind.Text, Format: { } format })
                    {
                        styles.Index(format);
                    }
                }
            }
        }

        var highlighted = sheets.Any(s => s.Highlights is { Count: > 0 });
        var names = new List<(int Sheet, string Ref)>();
        var sheetXml = sheets.Select((s, i) => SheetXml(s, i, styles, highlighted ? styles.Count : 0, names)).ToList();
        var parts = new List<(string, string)>
        {
            ("xl/_rels/workbook.xml.rels", WorkbookRels(sheets.Count)),
            ("xl/theme/theme1.xml", Theme.Value),
            ("xl/styles.xml", styles.Xml(highlighted, sheets.Any(s => s.HighlightLevels is not null))),
        };
        for (var i = 0; i < sheetXml.Count; i++)
        {
            parts.Add(($"xl/worksheets/sheet{i + 1}.xml", sheetXml[i]));
        }

        parts.Add(("xl/metadata.xml", Metadata.Value));
        parts.Add(("xl/workbook.xml", WorkbookXml(sheets, names)));
        parts.Add(("_rels/.rels", RootRels));
        parts.Add(("docProps/app.xml", AppXml(sheets)));
        parts.Add(("docProps/core.xml", CoreXml));
        parts.Add(("[Content_Types].xml", ContentTypes(sheets.Count)));
        if (sheets.Any(s => s.Patched))
        {
            // HEAD 1.0 chỉnh tệp bằng JSZip (zip.file với createFolders mặc định): gói zip mới có thêm hai mục thư mục ở cuối.
            parts.Add(("xl/", ""));
            parts.Add(("xl/worksheets/", ""));
        }

        return parts;
    }

    /// <summary>Nội dung tệp .xlsx (zip, nén deflate, giờ của mọi phần là 01/01/1980 để hai lần ghi cùng dữ liệu ra cùng tệp).</summary>
    public static byte[] Write(IReadOnlyList<XlsxSheet> sheets, XlsxSession? session = null) =>
        Pack(Parts(sheets, session).Select(p => (p.Path, Encoding.UTF8.GetBytes(p.Content))));

    /// <summary>Gói các phần thành tệp zip nén deflate, giờ của mọi phần là 01/01/1980; tên kết thúc bằng "/" là mục thư mục.</summary>
    public static byte[] Pack(IEnumerable<(string Path, byte[] Data)> parts)
    {
        ArgumentNullException.ThrowIfNull(parts);
        using var buffer = new MemoryStream();
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Create, leaveOpen: true))
        {
            var stamp = new DateTimeOffset(1980, 1, 1, 0, 0, 0, TimeSpan.Zero);
            foreach (var (path, data) in parts)
            {
                var entry = zip.CreateEntry(path, path.EndsWith('/') ? CompressionLevel.NoCompression : CompressionLevel.Optimal);
                entry.LastWriteTime = stamp;
                if (path.EndsWith('/'))
                {
                    continue;
                }

                using var stream = entry.Open();
                stream.Write(data);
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

    private static string SheetXml(XlsxSheet sheet, int index, StyleTable styles, int baseXfs, List<(int Sheet, string Ref)> names)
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
        sb.Append("<sheetViews>").Append(sheet.Freeze is { } f ? FrozenView(f.X, f.Y) : "<sheetView workbookViewId=\"0\"/>").Append("</sheetViews>");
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
                        var xml = CellXml(cell, ColumnName(c) + (r + 1), styles);
                        var level = sheet.HighlightLevels?.GetValueOrDefault((r, c)) ?? 0;
                        cells.Append(baseXfs > 0 && sheet.Highlights?.Contains((r, c)) == true ? Highlight(xml, baseXfs * (1 + level)) : xml);
                    }
                    else if (sheet.HighlightLevels?.TryGetValue((r, c), out var blankLevel) == true)
                    {
                        cells.Append($"<c r=\"{ColumnName(c)}{r + 1}\" s=\"{baseXfs * (1 + blankLevel)}\"/>");
                    }
                }

                if (cells.Length > 0)
                {
                    rows.Append(Tag("row", cells.ToString(), $" r=\"{r + 1}\""));
                }
            }
        }

        sb.Append(rows.Length > 0 ? "<sheetData>" + rows + "</sheetData>" : "<sheetData/>");
        if (sheet.AutoFilter is { } filter)
        {
            // write_autofilter: vùng một dòng thì kéo tới dòng cuối của trang; tên định nghĩa luôn có dấu nháy quanh tên trang.
            var parts = filter.Split(':');
            var end = parts.Length > 1 ? parts[1] : parts[0];
            if (RowOf(parts[0]) == RowOf(end) && hasRef)
            {
                filter = parts[0] + ":" + ColOf(end) + (er + 1);
                if (filter.Split(':') is [var a, var b] && a == b)
                {
                    filter = a;
                }
            }

            names.Add((index, "'" + sheet.Name + "'!" + filter));
            sb.Append("<autoFilter ref=\"").Append(Escape(filter)).Append("\"/>");
        }

        if (sheet.Merges is { Count: > 0 } merges)
        {
            sb.Append("<mergeCells count=\"").Append(merges.Count).Append("\">");
            foreach (var (r1, c1, r2, c2) in merges)
            {
                var a = ColumnName(c1) + (r1 + 1);
                var b = ColumnName(c2) + (r2 + 1);
                sb.Append("<mergeCell ref=\"").Append(a == b ? a : a + ":" + b).Append("\"/>");
            }

            sb.Append("</mergeCells>");
        }

        if (sheet.ListValidation is { } list)
        {
            sb.Append("<dataValidations count=\"1\"><dataValidation type=\"list\" allowBlank=\"1\" showErrorMessage=\"1\" sqref=\"")
                .Append(Escape(list.Range)).Append("\"><formula1>&quot;").Append(Escape(list.Options))
                .Append("&quot;</formula1></dataValidation></dataValidations>");
        }

        if (sheet.Links is { Count: > 0 } links)
        {
            // !links theo thứ tự ghi ô (từng dòng, trái sang phải); vị trí là phần sau "#" của Target, qua escapexml.
            sb.Append("<hyperlinks>");
            foreach (var ((r, c), location) in links.OrderBy(l => l.Key.Row).ThenBy(l => l.Key.Col))
            {
                if (r < sheet.Rows.Count && c < sheet.Rows[r].Count && sheet.Rows[r][c] is not null)
                {
                    sb.Append("<hyperlink ref=\"").Append(ColumnName(c)).Append(r + 1).Append("\" location=\"").Append(Escape(location)).Append("\"/>");
                }
            }

            sb.Append("</hyperlinks>");
        }

        sb.Append("<ignoredErrors><ignoredError numberStoredAsText=\"1\" sqref=\"").Append(reference).Append("\"/></ignoredErrors>");
        sb.Append("</worksheet>");
        return sb.ToString();
    }

    /// <summary>
    /// Ô tô đỏ (<c>patchQualityXlsxBytes</c>): kiểu ô k đổi thành bản sao n + k; ô chưa có kiểu thêm <c>s="n"</c> vào cuối thẻ.
    /// </summary>
    private static string Highlight(string cellXml, int baseXfs)
    {
        var close = cellXml.IndexOf('>', StringComparison.Ordinal);
        var head = cellXml[..close];
        var m = StyleAttr().Match(head);
        head = m.Success
            ? head[..m.Index] + "s=\"" + (baseXfs + int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture)) + "\"" + head[(m.Index + m.Length)..]
            : head + " s=\"" + baseXfs + "\"";
        return head + cellXml[close..];
    }

    /// <summary>Khung cố định cột, hàng như <c>patchQualityXlsxBytes</c>.</summary>
    private static string FrozenView(int x, int y)
    {
        var topLeft = ColumnName(x) + (y + 1);
        string pane;
        if (x > 0 && y > 0)
        {
            pane = $"<pane xSplit=\"{x}\" ySplit=\"{y}\" topLeftCell=\"{topLeft}\" activePane=\"bottomRight\" state=\"frozen\"/>"
                + $"<selection pane=\"topRight\" activeCell=\"{ColumnName(x)}1\" sqref=\"{ColumnName(x)}1\"/>"
                + $"<selection pane=\"bottomLeft\" activeCell=\"A{y + 1}\" sqref=\"A{y + 1}\"/>"
                + $"<selection pane=\"bottomRight\" activeCell=\"{topLeft}\" sqref=\"{topLeft}\"/>";
        }
        else if (y > 0)
        {
            pane = $"<pane ySplit=\"{y}\" topLeftCell=\"A{y + 1}\" activePane=\"bottomLeft\" state=\"frozen\"/>"
                + $"<selection pane=\"bottomLeft\" activeCell=\"A{y + 1}\" sqref=\"A{y + 1}\"/>";
        }
        else if (x > 0)
        {
            pane = $"<pane xSplit=\"{x}\" topLeftCell=\"{ColumnName(x)}1\" activePane=\"topRight\" state=\"frozen\"/>"
                + $"<selection pane=\"topRight\" activeCell=\"{ColumnName(x)}1\" sqref=\"{ColumnName(x)}1\"/>";
        }
        else
        {
            return "<sheetView workbookViewId=\"0\"/>";
        }

        return "<sheetView workbookViewId=\"0\">" + pane + "</sheetView>";
    }

    private static int RowOf(string cellRef) => int.Parse(cellRef.TrimStart('$').SkipWhile(char.IsLetter).Where(char.IsDigit).ToArray(), CultureInfo.InvariantCulture);

    private static string ColOf(string cellRef) => new([.. cellRef.TrimStart('$').TakeWhile(char.IsLetter)]);

    [GeneratedRegex("\\bs=\"(\\d+)\"")]
    private static partial Regex StyleAttr();

    private static string CellXml(XlsxCell cell, string reference, StyleTable styles)
    {
        string value;
        string? format = null;
        string? type = null;
        switch (cell.Kind)
        {
            case XlsxCellKind.Number:
                value = JsNumber.ToString(cell.Number);
                format = cell.Format;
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

    private static string WorkbookXml(IReadOnlyList<XlsxSheet> sheets, IReadOnlyList<(int Sheet, string Ref)> names)
    {
        var sb = new StringBuilder(Header);
        sb.Append("<workbook xmlns=\"").Append(MainNs).Append("\" xmlns:r=\"").Append(RelNs).Append("\"><workbookPr codeName=\"ThisWorkbook\"/><sheets>");
        for (var i = 0; i < sheets.Count; i++)
        {
            sb.Append("<sheet name=\"").Append(Escape(JsString.Slice(sheets[i].Name, 0, 31))).Append("\" sheetId=\"").Append(i + 1)
                .Append("\" r:id=\"rId").Append(i + 1).Append("\"/>");
        }

        sb.Append("</sheets>");
        if (names.Count > 0)
        {
            sb.Append("<definedNames>");
            foreach (var (sheet, reference) in names)
            {
                sb.Append(Tag("definedName", Escape(reference), $" name=\"_xlnm._FilterDatabase\" localSheetId=\"{sheet}\""));
            }

            sb.Append("</definedNames>");
        }

        sb.Append("</workbook>");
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
    private sealed class StyleTable(List<string> custom)
    {
        private readonly List<int> xfs = [0];

        public int Index(string? format)
        {
            var id = format is null ? 0 : BuiltIn.TryGetValue(format, out var b) ? b : FormatId(format);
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

        public int Count => xfs.Count;

        /// <summary>Bảng định dạng gốc của SheetJS 0.18.5 (biến <c>table_fmt</c>): định dạng có sẵn dùng mã của nó.</summary>
        private static readonly Dictionary<string, int> BuiltIn = new(StringComparer.Ordinal)
        {
            ["General"] = 0, ["0"] = 1, ["0.00"] = 2, ["#,##0"] = 3, ["#,##0.00"] = 4, ["0%"] = 9, ["0.00%"] = 10,
            ["0.00E+00"] = 11, ["# ?/?"] = 12, ["# ??/??"] = 13, ["m/d/yy"] = 14, ["d-mmm-yy"] = 15, ["d-mmm"] = 16,
            ["mmm-yy"] = 17, ["h:mm AM/PM"] = 18, ["h:mm:ss AM/PM"] = 19, ["h:mm"] = 20, ["h:mm:ss"] = 21,
            ["m/d/yy h:mm"] = 22, ["#,##0 ;(#,##0)"] = 37, ["#,##0 ;[Red](#,##0)"] = 38, ["#,##0.00;(#,##0.00)"] = 39,
            ["#,##0.00;[Red](#,##0.00)"] = 40, ["mm:ss"] = 45, ["[h]:mm:ss"] = 46, ["mmss.0"] = 47, ["##0.0E+0"] = 48,
            ["@"] = 49, [Format56] = 56,
        };

        /// <param name="highlighted">Có ô tô đỏ: thêm phông chữ, nền và bản sao của mọi kiểu ô như <c>patchQualityXlsxBytes</c>.</param>
        public string Xml(bool highlighted, bool multi)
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
            const string font = "<font><sz val=\"12\"/><color theme=\"1\"/><name val=\"Calibri\"/><family val=\"2\"/><scheme val=\"minor\"/></font>";
            const string fills = "<fill><patternFill patternType=\"none\"/></fill><fill><patternFill patternType=\"gray125\"/></fill>";
            var colors = multi ? new[] { "FFF8D7DA", "FFFFE8B3", "FFDCEEFF" } : new[] { "FFF8D7DA" };
            if (highlighted)
            {
                sb.Append("<fonts count=\"2\">").Append(font)
                    .Append("<font><b/><sz val=\"11\"/><color rgb=\"FF842029\"/><name val=\"Calibri\"/><family val=\"2\"/></font></fonts>");
                sb.Append("<fills count=\"").Append(2 + colors.Length).Append("\">").Append(fills);
                foreach (var color in colors)
                    sb.Append("<fill><patternFill patternType=\"solid\"><fgColor rgb=\"").Append(color)
                        .Append("\"/><bgColor indexed=\"64\"/></patternFill></fill>");
                sb.Append("</fills>");
            }
            else
            {
                sb.Append("<fonts count=\"1\">").Append(font).Append("</fonts>");
                sb.Append("<fills count=\"2\">").Append(fills).Append("</fills>");
            }

            sb.Append("<borders count=\"1\"><border><left/><right/><top/><bottom/><diagonal/></border></borders>");
            sb.Append("<cellStyleXfs count=\"1\"><xf numFmtId=\"0\" fontId=\"0\" fillId=\"0\" borderId=\"0\"/></cellStyleXfs>");
            sb.Append("<cellXfs count=\"").Append(highlighted ? xfs.Count * (1 + colors.Length) : xfs.Count).Append("\">");
            foreach (var id in xfs)
            {
                sb.Append("<xf numFmtId=\"").Append(id).Append("\" fontId=\"0\" fillId=\"0\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\"/>");
            }

            if (highlighted)
            {
                for (var level = 0; level < colors.Length; level++)
                foreach (var id in xfs)
                {
                    sb.Append("<xf numFmtId=\"").Append(id)
                        .Append("\" borderId=\"0\" xfId=\"0\" applyNumberFormat=\"1\" fontId=\"").Append(level == 0 ? 1 : 0).Append("\" fillId=\"").Append(level + 2).Append("\" applyFont=\"1\" applyFill=\"1\"/>");
                }
            }

            sb.Append("</cellXfs>");
            sb.Append("<cellStyles count=\"1\"><cellStyle name=\"Normal\" xfId=\"0\" builtinId=\"0\"/></cellStyles><dxfs count=\"0\"/>");
            sb.Append("<tableStyles count=\"0\" defaultTableStyle=\"TableStyleMedium9\" defaultPivotStyle=\"PivotStyleMedium4\"/></styleSheet>");
            return sb.ToString();
        }
    }
}
