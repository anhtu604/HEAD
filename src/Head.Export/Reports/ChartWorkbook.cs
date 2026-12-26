using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Reports;
using Head.Export.Nd30;
using Head.Export.Xlsx;

namespace Head.Export.Reports;

/// <summary>Ảnh PNG của một bản đồ (giao diện vẽ từ SVG) và tỷ lệ cao/rộng của nó.</summary>
public sealed record ChartImage(byte[] Png, double Ratio);

/// <summary>Tên, nguồn và nhãn dòng thứ ba ở đầu trang "Mục lục".</summary>
public sealed record ChartHeading(string Title, string Source, string CutoffLabel);

/// <summary>
/// Một trang của sổ biểu đồ: số liệu biểu đồ như <see cref="EpiCharts.ExcelSpecs"/> (id, type, title, tab, note, labels,
/// series, yTitle, y2Title, pct), hoặc trang bản đồ có <c>table</c> ({ headers, rows, percentages }) cùng ảnh.
/// </summary>
public sealed record ChartSheet(JsonObject Spec, ChartImage? Image = null);

/// <summary>
/// Tệp Excel biểu đồ HEAD_BieuDo (legacy/src/app.js: <c>buildChartXlsx</c>): trang "Mục lục" có liên kết tới từng trang, mỗi
/// biểu đồ một trang gồm tiêu đề, ghi chú, bảng số và biểu đồ gốc của Excel (bản đồ là ảnh). SheetJS ghi sổ, rồi JSZip thêm
/// hình vẽ, biểu đồ, ảnh, tắt đường lưới và khai báo kiểu nội dung; ở đây dựng cùng các phần theo cùng thứ tự.
/// </summary>
public static partial class ChartWorkbook
{
    public const string IndexName = "Mục lục";
    public const string CountFormat = "[$-42A]#,##0";
    public const string PercentFormat = "[$-42A]0.0%";
    private const string PyramidFormat = CountFormat + ";" + CountFormat;

    private const string XmlHeader = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";
    private const string OfficeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const string PackageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    private const string DrawingNs = "http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing";
    private const string MainNs = "http://schemas.openxmlformats.org/drawingml/2006/main";
    private const string ChartNs = "http://schemas.openxmlformats.org/drawingml/2006/chart";
    private const string ContentPrefix = "application/vnd.openxmlformats-officedocument.";
    private const string NoFill = "<a:noFill/>";

    /// <summary>Một dãy số của biểu đồ (dãy "Phần ngoài nhóm hiển thị" là dãy ẩn).</summary>
    private sealed record Series(JsonNode? Name, IReadOnlyList<JsonNode?> Data, JsonNode? Color, JsonNode? Colors, JsonNode? Labels, bool Y2, bool Line, bool Invisible);

    /// <summary>Bảng số của trang: ô là chữ, số hoặc null.</summary>
    private sealed record Table(IReadOnlyList<Series> Series, IReadOnlyList<object?> Headers, IReadOnlyList<IReadOnlyList<object?>> Rows, IReadOnlyList<int> Percentages);

    private sealed record Item(JsonObject Spec, ChartImage? Image, string Title, string Note, string Tab, string YTitle, string Y2Title, string Name, Table Table)
    {
        public string Type => JsNode.StrOrEmpty(Spec["type"]);
    }

    /// <summary>Tên tệp như <c>chartExcelExport</c>: HEAD_BieuDo_&lt;mã tuyến&gt;_yyyymmdd.xlsx (ngày giờ Việt Nam).</summary>
    public static string FileName(string tierId, double createdUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(createdUtcMs));
        return $"HEAD_BieuDo_{tierId}_{f.Year:0000}{f.Month + 1:00}{f.Day:00}.xlsx";
    }

    /// <summary>Thời điểm xuất như <c>new Date().toLocaleString("vi-VN")</c>: "HH:mm:ss d/M/yyyy" giờ Việt Nam.</summary>
    public static string ExportedAt(double createdUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(createdUtcMs));
        return $"{f.Hour:00}:{f.Minute:00}:{f.Second:00} {f.Day}/{f.Month + 1}/{f.Year:0000}";
    }

    /// <summary>Nội dung tệp .xlsx.</summary>
    /// <param name="charts">Các trang theo thứ tự.</param>
    /// <param name="filters">Các dòng "Bộ lọc đang áp dụng" (nhãn, giá trị).</param>
    /// <param name="cutoff">Ngày chốt báo cáo (dd/mm/yyyy hoặc "—").</param>
    /// <param name="exportedAt">Thời điểm xuất, như <c>new Date().toLocaleString("vi-VN")</c>.</param>
    /// <param name="heading">Ba dòng đầu của mục lục khi nguồn không phải HIV INFO; null thì như trước.</param>
    public static byte[] Write(
        IReadOnlyList<ChartSheet> charts, IReadOnlyList<IReadOnlyList<string>> filters, string cutoff, string exportedAt, ChartHeading? heading = null) =>
        XlsxWriter.Pack(Parts(charts, filters, cutoff, exportedAt, heading));

    /// <summary>Các phần của tệp theo thứ tự trong tệp zip của JSZip (mục thư mục kết thúc bằng "/", nội dung rỗng).</summary>
    public static IReadOnlyList<(string Path, byte[] Data)> Parts(
        IReadOnlyList<ChartSheet> charts, IReadOnlyList<IReadOnlyList<string>> filters, string cutoff, string exportedAt, ChartHeading? heading = null)
    {
        heading ??= new("BIỂU ĐỒ HIV", "Nguồn: HIV INFO · HEAD", "Ngày chốt báo cáo");
        ArgumentNullException.ThrowIfNull(charts);
        ArgumentNullException.ThrowIfNull(filters);
        var used = new HashSet<string>(StringComparer.Ordinal) { JsString.ToLower(IndexName), "history" };
        var items = charts.Select(c => MakeItem(c, used)).ToList();

        var top = new List<IReadOnlyList<XlsxCell?>>
        {
            Row(heading.Title),
            Row(ChartText.Text(heading.Source)),
            Row(heading.CutoffLabel, ChartText.Text(cutoff)),
            Row("Thời điểm xuất", ChartText.Text(exportedAt)),
            Row(),
            Row("Bộ lọc đang áp dụng"),
        };
        top.AddRange(filters.Select(r => (IReadOnlyList<XlsxCell?>)[.. r.Select(x => (XlsxCell?)ChartText.Text(x))]));
        top.Add(Row());
        top.Add(Row("STT", "Tên biểu đồ", "Tab", "Sheet"));
        var indexRows = new List<IReadOnlyList<XlsxCell?>>(top);
        var links = new Dictionary<(int, int), string>();
        for (var i = 0; i < items.Count; i++)
        {
            indexRows.Add([XlsxCell.Num(i + 1), items[i].Title, items[i].Tab, items[i].Name]);
            links[(top.Count + i, 3)] = SheetRef(items[i].Name) + "!A1";
        }

        var sheets = new List<XlsxSheet> { new(IndexName, indexRows, [25, 72, 24, 34]) { Links = links } };
        foreach (var item in items)
        {
            sheets.Add(ChartSheetOf(item));
        }

        var zip = new ZipParts(XlsxWriter.Parts(sheets).Select(p => (p.Path, Encoding.UTF8.GetBytes(p.Content))));
        var overrides = new List<string>();
        void AddType(string part, string kind) => overrides.Add($"<Override PartName=\"/{part}\" ContentType=\"{ContentPrefix}{kind}+xml\"/>");
        for (var index = 0; index < items.Count; index++)
        {
            var item = items[index];
            var id = index + 1;
            var sheet = "sheet" + (id + 1) + ".xml";
            var path = "xl/worksheets/" + sheet;
            var source = zip.Text(path);
            var withoutGrid = SheetView().Replace(source, m =>
                "<sheetView" + GridAttr().Replace(m.Groups[1].Value, "") + " showGridLines=\"0\"" + m.Groups[2].Value + ">");
            if (item.Image is null && item.Table.Series.Count == 0)
            {
                zip.Set(path, withoutGrid);
                continue;
            }

            var drawing = "drawing" + id + ".xml";
            var target = item.Image is not null ? "media/image" + id + ".png" : "charts/chart" + id + ".xml";
            zip.Set(path, ReplaceFirst(withoutGrid, "</worksheet>", $"<drawing xmlns:r=\"{OfficeRel}\" r:id=\"rId1\"/></worksheet>"));
            zip.Set("xl/worksheets/_rels/" + sheet + ".rels", ZipRel("drawing", "../drawings/" + drawing));
            zip.Set("xl/drawings/" + drawing, DrawingXml(item));
            zip.Set("xl/drawings/_rels/" + drawing + ".rels", ZipRel(item.Image is not null ? "image" : "chart", "../" + target));
            zip.Set("xl/" + target, item.Image?.Png ?? Encoding.UTF8.GetBytes(ChartXml(item)));
            AddType("xl/drawings/" + drawing, "drawing");
            if (item.Image is null)
            {
                AddType("xl/" + target, "drawingml.chart");
            }
        }

        const string typesFile = "[Content_Types].xml";
        if (items.Any(i => i.Image is not null))
        {
            overrides.Insert(0, "<Default Extension=\"png\" ContentType=\"image/png\"/>");
        }

        zip.Set(typesFile, ReplaceFirst(zip.Text(typesFile), "</Types>", string.Concat(overrides) + "</Types>"));
        return zip.All;
    }

    private static IReadOnlyList<XlsxCell?> Row(params string[] cells) => [.. cells.Select(c => (XlsxCell?)c)];

    private static string ReplaceFirst(string s, string find, string with)
    {
        var at = s.IndexOf(find, StringComparison.Ordinal);
        return at < 0 ? s : s[..at] + with + s[(at + find.Length)..];
    }

    private static string SheetRef(string name) => "'" + name.Replace("'", "''", StringComparison.Ordinal) + "'";

    private static string ZipRel(string type, string target) => XmlHeader + $"<Relationships xmlns=\"{PackageRel}\">"
        + $"<Relationship Id=\"rId1\" Type=\"{OfficeRel}/{type}\" Target=\"{target}\"/></Relationships>";

    private static Item MakeItem(ChartSheet chart, HashSet<string> used)
    {
        var spec = chart.Spec;
        var title = ChartText.Text(JsNode.StrOrEmpty(spec["title"]));
        var table = spec["table"] is JsonObject given ? GivenTable(given, spec) : NativeTable(spec);
        object? Localize(object? cell) => cell is string s ? ChartText.Text(s) : cell;
        table = table with
        {
            Headers = [.. table.Headers.Select(Localize)],
            Rows = [.. table.Rows.Select(r => (IReadOnlyList<object?>)[.. r.Select(Localize)])],
        };
        return new Item(
            spec,
            chart.Image,
            title,
            ChartText.Text(JsNode.StrOrEmpty(spec["note"])),
            ChartText.Text(JsNode.StrOrEmpty(spec["tab"])),
            ChartText.Text(JsNode.StrOrEmpty(spec["yTitle"])),
            ChartText.Text(JsNode.StrOrEmpty(spec["y2Title"])),
            MakeName(title, used),
            table);
    }

    /// <summary>Tên trang: bỏ ký tự Excel cấm, nháy đơn ở hai đầu, tối đa 31 ký tự, trùng thì thêm "_2", "_3"…</summary>
    private static string MakeName(string title, HashSet<string> used)
    {
        var clean = Collapse(JsString.Trim(Forbidden().Replace(title, " ")));
        var stripped = JsString.Trim(Quotes().Replace(clean, ""));
        var b = stripped.Length > 0 ? stripped : "Biểu đồ";
        string SafeSlice(int length)
        {
            var s = b.Length > length ? b[..length] : b;
            var end = s.Length;
            while (end > 0 && (char.IsHighSurrogate(s[end - 1]) || s[end - 1] == '\'' || JsString.IsWhitespace(s[end - 1])))
            {
                end--;
            }

            return s[..end];
        }

        var name = SafeSlice(31);
        for (var i = 2; used.Contains(JsString.ToLower(name)); i++)
        {
            var suffix = "_" + i;
            name = SafeSlice(31 - suffix.Length) + suffix;
        }

        used.Add(JsString.ToLower(name));
        return name;
    }

    private static string Collapse(string s)
    {
        var sb = new StringBuilder(s.Length);
        var space = false;
        foreach (var c in s)
        {
            if (JsString.IsWhitespace(c))
            {
                space = true;
                continue;
            }

            if (space)
            {
                sb.Append(' ');
                space = false;
            }

            sb.Append(c);
        }

        if (space)
        {
            sb.Append(' ');
        }

        return sb.ToString();
    }

    private static object? Cell(JsonNode? n) => n switch
    {
        null => null,
        _ when JsNode.IsString(n) => JsNode.Str(n),
        _ when JsNode.IsNumber(n) => JsNode.Number(n),
        _ => JsNode.Str(n),
    };

    private static Table GivenTable(JsonObject table, JsonObject spec) => new(
        [.. JsNode.Items(spec["series"]).Select(SeriesOf)],
        [.. JsNode.Items(table["headers"]).Select(Cell)],
        [.. JsNode.Items(table["rows"]).Select(r => (IReadOnlyList<object?>)[.. JsNode.Items(r).Select(Cell)])],
        [.. JsNode.Items(table["percentages"]).Select(p => (int)JsNode.Number(p))]);

    private static double? Finite(JsonNode? n) => JsNode.IsNumber(n) && JsNode.Number(n) is var d && double.IsFinite(d) ? d : null;

    private static Series SeriesOf(JsonNode? s) => new(
        JsNode.Get(s, "name"),
        JsNode.Items(JsNode.Get(s, "data")),
        JsNode.Get(s, "color"),
        JsNode.Get(s, "colors"),
        JsNode.Get(s, "labels"),
        JsNode.Truthy(JsNode.Get(s, "y2")),
        JsNode.Truthy(JsNode.Get(s, "line")),
        JsNode.Truthy(JsNode.Get(s, "invisible")));

    /// <summary><c>nativeTable</c>: cột đầu là nhãn, mỗi dãy một cột; phần trăm chia 100 để ô dùng định dạng %.</summary>
    private static Table NativeTable(JsonObject spec)
    {
        var labels = JsNode.Items(spec["labels"]).Select(JsNode.Str).ToList();
        var given = JsNode.Items(spec["series"]);
        var plotted = given.Count > 0 ? given.Select(SeriesOf).ToList() : [new Series(JsonValue.Create("Giá trị"), [], null, null, null, false, false, false)];
        var type = JsNode.StrOrEmpty(spec["type"]);
        var stackedPercent = type is "stack100" or "area100";
        var remainder = stackedPercent
            ? labels.Select((_, row) =>
            {
                var total = plotted.Aggregate(0.0, (sum, item) => sum + (Finite(row < item.Data.Count ? item.Data[row] : null) ?? 0));
                return total > 0 && total < 100 - 1e-8 ? 100 - total : 0;
            }).ToList()
            : [];
        var series = remainder.Any(r => r != 0 && !double.IsNaN(r))
            ? [.. plotted, new Series(JsonValue.Create("Phần ngoài nhóm hiển thị"), [.. remainder.Select(r => (JsonNode?)JsonValue.Create(r))], null, null, null, false, false, true)]
            : plotted;
        var pct = JsNode.Truthy(spec["pct"]);
        var percentages = series.Select((item, index) => pct || item.Y2 || stackedPercent ? index + 1 : 0).Where(i => i > 0).ToList();
        return new Table(
            series,
            ["Nhóm", .. series.Select(item => Cell(item.Name))],
            [.. labels.Select((label, row) => (IReadOnlyList<object?>)[label, .. series.Select((item, index) =>
            {
                var value = Finite(row < item.Data.Count ? item.Data[row] : null);
                return value is { } v && percentages.Contains(index + 1) ? v / 100 : (object?)value;
            })])],
            percentages);
    }

    private static XlsxCell? SheetCell(object? cell) => cell switch
    {
        string s => XlsxCell.Str(s),
        double d => XlsxCell.Num(d),
        _ => (XlsxCell?)null,
    };

    private static XlsxSheet ChartSheetOf(Item item)
    {
        var table = item.Table;
        var note = item.Note.Length > 0 ? item.Note : table.Rows.Count == 0 ? "Không có số liệu theo bộ lọc đang chọn." : "";
        var rows = new List<IReadOnlyList<XlsxCell?>>
        {
            Row(item.Title),
            note.Length > 0 ? Row(note) : Row(),
            table.Headers.Select(SheetCell).ToList(),
        };
        foreach (var row in table.Rows)
        {
            rows.Add([.. row.Select((cell, c) => cell is double d && table.Percentages.Contains(c) ? XlsxCell.Num(d, PercentFormat) : SheetCell(cell))]);
        }

        if (JsNode.StrOrEmpty(item.Spec["type"]) == "area" && JsNode.StrOrEmpty(item.Spec["warnNote"]) is { Length: > 0 } warning)
        {
            // Biểu đồ bắt đầu tại hàng 3, cao 595 px. Chừa thêm một hàng trước ghi chú.
            while (rows.Count < 2 + (int)Math.Ceiling(960 * 0.62 / 20) + 1)
            {
                rows.Add(Row());
            }

            rows.Add(Row([.. Enumerable.Repeat("", table.Headers.Count + 1), warning]));
        }

        var widths = table.Headers.Select((header, column) => (double)table.Rows.Aggregate(
            Math.Min(46, Math.Max(column == 0 ? 20 : 13, HeaderText(header).Length + 2)),
            (width, row) => column < row.Count && row[column] is string s ? Math.Max(width, Math.Min(46, s.Length + 2)) : width)).ToList();
        return new XlsxSheet(item.Name, rows, widths);
    }

    private static string HeaderText(object? header) => header switch
    {
        string s => s,
        double d => JsNumber.ToString(d),
        _ => "null",
    };

    private static string Xml(object? value) => ChartText.Xml(value switch
    {
        null => "",
        double d => JsNumber.ToString(d),
        _ => value.ToString(),
    });

    private static string Tag(string name, object value) => $"<c:{name} val=\"{Xml(value is int i ? (double)i : value)}\"/>";

    private static string Fill(JsonNode? color)
    {
        var s = color is null ? "" : JsNode.Str(color);
        var hex = s.StartsWith('#') ? s[1..] : s;
        return hex.Length == 6 && hex.All(char.IsAsciiHexDigit)
            ? $"<a:solidFill><a:srgbClr val=\"{hex.ToUpperInvariant()}\"/></a:solidFill>"
            : "";
    }

    private static string FillHex(string color) => Fill(JsonValue.Create(color));

    private static string Shape(string inner) => inner.Length > 0 ? $"<c:spPr>{inner}</c:spPr>" : "";

    private static string TextTitle(string text) => text.Length == 0
        ? ""
        : $"<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t xml:space=\"preserve\">{ChartText.Xml(text)}</a:t></a:r></a:p></c:rich></c:tx><c:layout/>{Tag("overlay", 0)}</c:title>";

    private static string Cache(IReadOnlyList<object?> values, bool isNumber, string format = "General")
    {
        var kind = isNumber ? "num" : "str";
        var points = string.Concat(values.Select((value, index) => value is null ? "" : $"<c:pt idx=\"{index}\"><c:v>{Xml(value)}</c:v></c:pt>"));
        var numberFormat = isNumber ? $"<c:formatCode>{format}</c:formatCode>" : "";
        return $"<c:{kind}Cache>{numberFormat}{Tag("ptCount", values.Count)}{points}</c:{kind}Cache>";
    }

    /// <summary>Nhãn dữ liệu riêng của một cột (<c>chartExportLabelXml</c>).</summary>
    private static string LabelXml(string label, int index, string position) =>
        "<c:dLbl><c:idx val=\"" + index + "\"/><c:tx><c:rich><a:bodyPr/><a:lstStyle/>"
        + "<a:p><a:r><a:rPr lang=\"vi-VN\"><a:latin typeface=\"Aptos\"/></a:rPr><a:t xml:space=\"preserve\">"
        + ChartText.Xml(label) + "</a:t></a:r></a:p></c:rich></c:tx>"
        + "<c:dLblPos val=\"" + position + "\"/><c:showLegendKey val=\"0\"/><c:showVal val=\"0\"/>"
        + "<c:showCatName val=\"0\"/><c:showSerName val=\"0\"/><c:showPercent val=\"0\"/><c:showBubbleSize val=\"0\"/></c:dLbl>";

    private static string SeriesXml(string sheet, Table table, JsonObject spec, int index, string kind, string grouped)
    {
        var series = table.Series[index];
        var column = XlsxWriter.ColumnName(index + 1);
        var rowStart = Finite(spec["plotStart"]) is { } ps && ps == Math.Truncate(ps)
            ? Math.Clamp((int)Math.Clamp(ps, int.MinValue, int.MaxValue), 0, table.Rows.Count)
            : 0;
        var maxRows = table.Rows.Count - rowStart;
        var rowCount = Finite(spec["plotRows"]) is { } pr && pr == Math.Truncate(pr)
            ? Math.Clamp((int)Math.Clamp(pr, int.MinValue, int.MaxValue), 0, maxRows)
            : maxRows;
        var rows = rowStart == 0 && rowCount == table.Rows.Count ? table.Rows : [.. table.Rows.Skip(rowStart).Take(rowCount)];
        var dataStart = 4 + rowStart;
        var dataEnd = Math.Max(dataStart, dataStart + rowCount - 1);
        string Ref(string letter) => $"{sheet}!${letter}${dataStart}:${letter}${dataEnd}";
        var color = series.Invisible ? NoFill : Fill(series.Color);
        var marker = kind == "line"
            ? $"<c:marker>{Tag("symbol", "circle")}{Tag("size", series.Y2 ? 7 : 5)}{Shape(color + $"<a:ln>{FillHex("#ffffff")}</a:ln>")}</c:marker>"
            : "";
        var line = series.Y2 && !series.Line ? NoFill : color;
        var styling = kind == "line" ? Shape(line.Length > 0 ? $"<a:ln w=\"25400\">{line}</a:ln>" : "") : Shape(color);
        var points = string.Concat(JsNode.Items(series.Colors).Take(rowCount).Select((pointColor, point) =>
            $"<c:dPt>{Tag("idx", point)}{Shape(Fill(pointColor))}</c:dPt>"));
        var labels = JsNode.Items(series.Labels);
        var annotated = kind == "bar" && grouped == "clustered" && labels.Count > 0;
        var dLbls = annotated
            ? "<c:dLbls>" + string.Concat(labels.Take(rowCount).Select((label, idx) =>
                JsNode.Truthy(label) ? LabelXml(ChartText.Text(JsNode.Str(label)), idx, "outEnd") : ""))
                + Tag("dLblPos", "outEnd") + Tag("showVal", 0) + "</c:dLbls>"
            : "";
        var name = $"<c:tx><c:strRef><c:f>{ChartText.Xml($"{sheet}!${column}$3")}</c:f>{Cache([table.Headers[index + 1]], false)}</c:strRef></c:tx>";
        var categories = $"<c:cat><c:strRef><c:f>{ChartText.Xml(Ref("A"))}</c:f>{Cache([.. rows.Select(r => r[0])], false)}</c:strRef></c:cat>";
        var values = $"<c:val><c:numRef><c:f>{ChartText.Xml(Ref(column))}</c:f>"
            + Cache([.. rows.Select(r => r[index + 1])], true, table.Percentages.Contains(index + 1) ? PercentFormat : "General")
            + "</c:numRef></c:val>";
        return $"<c:ser>{Tag("idx", index)}{Tag("order", index)}{name}{styling}{marker}{points}{dLbls}{categories}{values}{(kind == "line" ? Tag("smooth", 1) : "")}</c:ser>";
    }

    private static string Axes(Item item, (int Category, int Value) ids, bool secondary, bool horizontal, double maximum)
    {
        var type = item.Type;
        var pyramid = type == "pyramid";
        var categoryScale = $"<c:scaling>{Tag("orientation", horizontal ? "maxMin" : "minMax")}</c:scaling>";
        var categoryAxis = $"<c:catAx>{Tag("axId", ids.Category)}{categoryScale}{Tag("delete", secondary ? 1 : 0)}{Tag("axPos", horizontal ? "l" : "b")}"
            + $"{Tag("tickLblPos", secondary ? "none" : pyramid ? "low" : "nextTo")}{Tag("crossAx", ids.Value)}{Tag("crosses", pyramid ? "autoZero" : "min")}"
            + $"{Tag("auto", 1)}{Tag("lblAlgn", "ctr")}{Tag("lblOffset", 100)}</c:catAx>";
        var pct = secondary || JsNode.Truthy(item.Spec["pct"]) || type is "stack100" or "area100";
        var limit = pct ? Tag("max", secondary ? maximum : 1) : "";
        var bounds = pyramid ? Tag("max", maximum) + Tag("min", -maximum) : limit + Tag("min", 0);
        var valueScale = $"<c:scaling>{Tag("orientation", "minMax")}{bounds}</c:scaling>";
        var format = $"<c:numFmt formatCode=\"{(pyramid ? PyramidFormat : pct ? PercentFormat : CountFormat)}\" sourceLinked=\"0\"/>";
        var valuePosition = horizontal ? "b" : secondary ? "r" : "l";
        var valueAxis = $"<c:valAx>{Tag("axId", ids.Value)}{valueScale}{Tag("delete", 0)}{Tag("axPos", valuePosition)}{TextTitle(secondary ? item.Y2Title : item.YTitle)}"
            + $"{format}{Tag("tickLblPos", "nextTo")}{Tag("crossAx", ids.Category)}{Tag("crosses", secondary || horizontal ? "max" : "min")}{Tag("crossBetween", "between")}</c:valAx>";
        return categoryAxis + valueAxis;
    }

    /// <summary><c>chartExportPyramidLimit</c>.</summary>
    private static double PyramidLimit(IReadOnlyList<Series> series)
    {
        var maximum = series.SelectMany(s => s.Data).Aggregate(1.0, (m, v) => Math.Max(m, Math.Abs(JsNode.Truthy(v) ? JsNode.Number(v) : 0)));
        return Math.Ceiling(maximum * 1.15);
    }

    /// <summary><c>chartExportSecondaryLimit</c>.</summary>
    private static double SecondaryLimit(IReadOnlyList<Series> series) => series.Aggregate(1.0, (maximum, item) => item.Y2
        ? item.Data.Aggregate(maximum, (limit, v) => Finite(v) is { } d ? Math.Max(limit, Math.Ceiling(d / 10) / 10) : limit)
        : maximum);

    private static string ChartXml(Item item)
    {
        (int, int) primary = (100, 200);
        (int, int) secondaryIds = (300, 400);
        var type = item.Type;
        var table = item.Table;
        var horizontal = type is "hbar" or "pyramid";
        var pie = type is "pie" or "doughnut";
        var area = type is "area100" or "area";
        var stacked = type is "area" or "stack" or "stacked" or "pyramid";
        var grouped = type is "stack100" or "area100" ? "percentStacked" : stacked ? "stacked" : "clustered";
        var groups = new Dictionary<string, List<string>> { ["bar"] = [], ["line"] = [], ["secondary"] = [], ["area"] = [], ["pie"] = [] };
        var sheet = SheetRef(item.Name);
        for (var index = 0; index < table.Series.Count; index++)
        {
            var series = table.Series[index];
            var group = pie ? "pie" : area ? "area" : series.Y2 ? "secondary" : series.Line || type == "line" ? "line" : "bar";
            groups[group].Add(SeriesXml(sheet, table, item.Spec, index, group == "secondary" ? "line" : group, grouped));
        }

        static string AxisIds((int A, int B) ids) => Tag("axId", ids.A) + Tag("axId", ids.B);
        static string GroupXml(string type, List<string> data, string settings, string end = "") =>
            data.Count > 0 ? $"<c:{type}Chart>{settings}{string.Concat(data)}{end}</c:{type}Chart>" : "";
        static string LineGroup(List<string> data, (int, int) ids) => GroupXml("line", data, Tag("grouping", "standard"), Tag("marker", 1) + AxisIds(ids));
        var bar = GroupXml(
            "bar",
            groups["bar"],
            Tag("barDir", horizontal ? "bar" : "col") + Tag("grouping", grouped),
            Tag("gapWidth", 60) + Tag("overlap", grouped == "clustered" ? 0 : 100) + AxisIds(primary));
        var areaXml = GroupXml("area", groups["area"], Tag("grouping", grouped), AxisIds(primary));
        var pieXml = GroupXml(type, groups["pie"], Tag("varyColors", 1), Tag("firstSliceAng", 0) + (type == "doughnut" ? Tag("holeSize", 50) : ""));
        var maximum = type == "pyramid" ? PyramidLimit(table.Series) : 1;
        var axisXml = (bar.Length > 0 || areaXml.Length > 0 || groups["line"].Count > 0 ? Axes(item, primary, false, horizontal, maximum) : "")
            + (groups["secondary"].Count > 0 ? Axes(item, secondaryIds, true, false, SecondaryLimit(table.Series)) : "");
        var plot = $"<c:plotArea><c:layout/>{bar}{areaXml}{LineGroup(groups["line"], primary)}{LineGroup(groups["secondary"], secondaryIds)}{pieXml}{axisXml}</c:plotArea>";
        var legendEntries = string.Concat(table.Series.Select((series, index) => series.Invisible
            ? $"<c:legendEntry>{Tag("idx", index)}{Tag("delete", 1)}</c:legendEntry>"
            : ""));
        var legend = table.Series.Count > 1 || pie
            ? $"<c:legend>{Tag("legendPos", "b")}{legendEntries}<c:layout/>{Tag("overlay", 0)}</c:legend>"
            : "";
        return XmlHeader + $"<c:chartSpace xmlns:c=\"{ChartNs}\" xmlns:a=\"{MainNs}\">"
            + $"{Tag("lang", "vi-VN")}<c:chart>{TextTitle(item.Title)}{plot}{legend}{Tag("plotVisOnly", 1)}{Tag("dispBlanksAs", "gap")}</c:chart></c:chartSpace>";
    }

    private static string DrawingXml(Item item)
    {
        var label = ChartText.Xml(item.Title);
        var ratio = item.Image?.Ratio ?? 0.62;
        var width = Math.Min(960, JsNumber.Round(730 / ratio));
        var height = JsNumber.Round(width * ratio);
        var properties = $"<xdr:cNvPr id=\"2\" name=\"{label}\"/>";
        var graphic = item.Image is not null
            ? $"<xdr:pic><xdr:nvPicPr>{properties}<xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed=\"rId1\"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>"
            : $"<xdr:graphicFrame><xdr:nvGraphicFramePr>{properties}<xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"0\" cy=\"0\"/></xdr:xfrm><a:graphic><a:graphicData uri=\"{ChartNs}\"><c:chart xmlns:c=\"{ChartNs}\" r:id=\"rId1\"/></a:graphicData></a:graphic></xdr:graphicFrame>";
        return XmlHeader + $"<xdr:wsDr xmlns:xdr=\"{DrawingNs}\" xmlns:a=\"{MainNs}\" xmlns:r=\"{OfficeRel}\">"
            + $"<xdr:oneCellAnchor><xdr:from><xdr:col>{item.Table.Headers.Count + 1}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>2</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>"
            + $"<xdr:ext cx=\"{JsNumber.ToString(width * 9525)}\" cy=\"{JsNumber.ToString(height * 9525)}\"/>{graphic}<xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>";
    }

    [GeneratedRegex("[\\\\/:?*\\[\\]\\u0000-\\u001F]")]
    private static partial Regex Forbidden();

    [GeneratedRegex("^'+|'+$")]
    private static partial Regex Quotes();

    [GeneratedRegex("<sheetView(?=\\s|/?>)([^>]*?)(/?)>")]
    private static partial Regex SheetView();

    [GeneratedRegex("\\s+showGridLines=\"[^\"]*\"")]
    private static partial Regex GridAttr();
}
