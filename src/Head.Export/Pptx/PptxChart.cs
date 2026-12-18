using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Reports;
using Head.Export.Nd30;

namespace Head.Export.Pptx;

/// <summary>
/// Biểu đồ gốc của một slide (legacy/src/app.js: <c>addPptNativeChart</c>) như PptxGenJS 4.0.1 ghi (hàm <c>me</c>, <c>ve</c>,
/// <c>ye</c>, <c>be</c> và tệp Excel nhúng của <c>ge</c>), rồi các chỉnh sửa của <c>writeChartPptx</c>. Chỉ dựng các nhánh mà
/// HEAD 1.0 dùng: cột/thanh, đường, miền, tròn, vành khuyên, kết hợp có trục phụ.
/// </summary>
internal static partial class PptxChart
{
    public const string CountFormat = "[$-42A]#,##0";
    public const string PercentFormat = "[$-42A]0.0%";
    private const string PyramidFormat = CountFormat + ";" + CountFormat;
    private const string XmlHeader = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";

    // Mã trục cố định của PptxGenJS: giá trị chính, giá trị phụ, nhóm chính, nhóm phụ, trục dãy (3D).
    private const string ValAxis = "2094734552";
    private const string ValAxis2 = "2094734553";
    private const string CatAxis = "2094734554";
    private const string CatAxis2 = "2094734555";
    private const string SerAxis = "2094734556";

    private static readonly string[] DefaultColors =
        ["C0504D", "4F81BD", "9BBB59", "8064A2", "4BACC6", "F79646", "628FC6", "C86360", "C0504D", "4F81BD", "9BBB59", "8064A2", "4BACC6", "F79646", "628FC6", "C86360"];

    private static readonly string[] SchemeColors = ["bg1", "bg2", "tx1", "tx2", "accent1", "accent2", "accent3", "accent4", "accent5", "accent6"];

    /// <summary>Một dãy số đưa vào PptxGenJS: tên, nhãn nhóm (một cấp), giá trị (null là ô trống), chỉ số trong cả biểu đồ.</summary>
    private sealed record Data(JsonNode? Name, IReadOnlyList<string> Labels, IReadOnlyList<double?> Values, int Index);

    /// <summary>Tùy chọn biểu đồ của PptxGenJS sau khi <c>addChart</c> kiểm tra (chỉ các tùy chọn HEAD 1.0 dùng).</summary>
    private sealed record Options
    {
        public bool Combo { get; init; }
        public bool ComboHasArea { get; init; }
        public string BarDir { get; init; } = "col";
        public string? BarGrouping { get; init; }
        public double BarGapWidthPct { get; init; } = 60;
        public bool ShowValue { get; init; }
        public bool ShowLegend { get; init; }
        public bool ShowValAxisTitle { get; init; }
        public string? ValAxisTitle { get; init; }
        public string? DataLabelPosition { get; init; }
        public string DataLabelFormatCode { get; init; } = CountFormat;
        public string? ValAxisLabelFormatCode { get; init; }
        public double? ValAxisMinVal { get; init; }
        public double? ValAxisMaxVal { get; init; }
        public string? CatAxisLabelPos { get; init; }
        public string CatAxisOrientation { get; init; } = "minMax";
        public string? CatAxisCrossesAt { get; init; }
        public double CatAxisLabelRotate { get; init; }
        public bool CatAxisHidden { get; init; }
        public IReadOnlyList<string> ChartColors { get; init; } = DefaultColors;
        public double LineSize { get; init; } = 2;
        public bool SecondaryValAxis { get; init; }
        public bool SecondaryCatAxis { get; init; }
    }

    private sealed record Group(string Type, string Key, List<Data> Data, List<string> Colors);

    /// <summary>Biểu đồ đã dựng: XML của biểu đồ (đã qua <c>writeChartPptx</c>) và các phần của tệp Excel nhúng.</summary>
    public sealed record Built(string Xml, IReadOnlyList<(string Path, byte[] Data)> Workbook);

    public static Built Build(JsonObject spec, double createdUtcMs)
    {
        var type = JsNode.StrOrEmpty(spec["type"]);
        var pyramid = type == "pyramid";
        var horizontal = pyramid || type == "hbar";
        var percentStack = type is "stack100" or "area100";
        var stacked = pyramid || percentStack || type is "area" or "stack" or "stacked";
        var pie = type is "pie" or "doughnut";
        var format = pyramid ? PyramidFormat : JsNode.Truthy(spec["pct"]) || percentStack ? PercentFormat : CountFormat;
        var specLabels = JsNode.Items(spec["labels"]);
        var specSeries = JsNode.Items(spec["series"]);
        var options = new Options
        {
            CatAxisLabelPos = horizontal ? "low" : null,
            CatAxisOrientation = horizontal ? "maxMin" : "minMax",
            CatAxisCrossesAt = horizontal ? "max" : null,
            CatAxisLabelRotate = !horizontal && specLabels.Count > 12 ? -35 : 0,
            ValAxisMinVal = pyramid ? -PyramidLimit(specSeries) : 0,
            ValAxisMaxVal = pyramid ? PyramidLimit(specSeries) : percentStack ? 1 : null,
            ValAxisLabelFormatCode = format,
            ShowValAxisTitle = JsNode.Truthy(spec["yTitle"]),
            ValAxisTitle = JsNode.Get(spec, "yTitle") is { } yTitle ? JsNode.Str(yTitle) : null,
            BarDir = horizontal ? "bar" : "col",
            BarGrouping = stacked ? "stacked" : "clustered",
            ShowLegend = pie || specSeries.Count > 1,
            ShowValue = specLabels.Count * specSeries.Count <= 48,
            DataLabelFormatCode = format,
            DataLabelPosition = stacked || pie ? "ctr" : "outEnd",
        };

        IReadOnlyList<string> labels = specLabels.Count > 0
            ? [.. specLabels.Select(l => l is null ? "null" : JsNode.Str(l))]
            : [JsNode.StrOr(spec["note"], "Không có số liệu.")];
        IReadOnlyList<JsonNode?> series = specSeries.Count > 0
            ? specSeries
            : [new JsonObject { ["name"] = "Giá trị", ["data"] = new JsonArray() }];
        var groups = new List<Group>();
        foreach (var item in series)
        {
            var y2 = JsNode.Truthy(JsNode.Get(item, "y2"));
            var groupType = pie ? type : type is "area100" or "area" ? "area" :
                type == "line" || JsNode.Truthy(JsNode.Get(item, "line")) || y2 ? "line" : "bar";
            var key = y2 ? "secondary" : groupType;
            var group = groups.Find(g => g.Key == key);
            if (group is null)
            {
                group = new Group(groupType, key, [], []);
                groups.Add(group);
            }

            var data = JsNode.Items(JsNode.Get(item, "data"));
            var divide = y2 || JsNode.Truthy(spec["pct"]) || percentStack ? 100 : 1;
            group.Data.Add(new Data(
                JsNode.Get(item, "name"),
                labels,
                [.. labels.Select((_, index) =>
                {
                    var value = index < data.Count ? data[index] : null;
                    return JsNode.IsNumber(value) && double.IsFinite(JsNode.Number(value)) ? JsNode.Number(value) / divide : (double?)null;
                })],
                0));
            var colors = JsNode.Get(item, "colors") is JsonArray given && (pie || series.Count == 1)
                ? given.Select(c => JsNode.StrOrEmpty(c))
                : [JsNode.StrOr(JsNode.Get(item, "color"), "2A78D6")];
            group.Colors.AddRange(colors.Select(c => c.StartsWith('#') ? c[1..] : c));
        }

        var secondary = groups.Exists(g => g.Key == "secondary");
        Options GroupOptions(Options baseOptions, Group group)
        {
            var o = baseOptions with { ChartColors = group.Colors.Count > 0 ? group.Colors : ["2A78D6"] };
            if (group.Type == "line")
            {
                o = o with { DataLabelPosition = "t", ShowValue = group.Key == "secondary" || type == "line" };
            }

            if (group.Key == "secondary")
            {
                o = o with
                {
                    SecondaryValAxis = true,
                    SecondaryCatAxis = true,
                    LineSize = series.Any(s => JsNode.Truthy(JsNode.Get(s, "y2")) && JsNode.Truthy(JsNode.Get(s, "line"))) ? 2 : 0,
                    DataLabelFormatCode = PercentFormat,
                };
            }

            return o;
        }

        // Chỉ số dãy (_dataIndex) chạy qua mọi nhóm theo thứ tự nhóm.
        var all = new List<Data>();
        foreach (var group in groups)
        {
            for (var i = 0; i < group.Data.Count; i++)
            {
                group.Data[i] = group.Data[i] with { Index = all.Count };
                all.Add(group.Data[i]);
            }
        }

        string xml;
        if (groups.Count == 1 && !secondary)
        {
            var group = groups[0];
            var single = Validate(group.Type, GroupOptions(options, group));
            xml = ChartXml(group.Type, [(group.Type, group.Data, single)], single, null);
        }
        else
        {
            var combo = options with { Combo = true, ComboHasArea = groups.Exists(g => g.Type == "area") };
            var y2Title = JsNode.Get(spec, "y2Title");
            var secondaryAxis = secondary
                ? combo with
                {
                    ValAxisLabelFormatCode = PercentFormat,
                    ValAxisTitle = y2Title is null ? null : JsNode.Str(y2Title),
                    ShowValAxisTitle = JsNode.Truthy(y2Title),
                    ValAxisMaxVal = SecondaryLimit(series),
                }
                : null;
            xml = ChartXml("combo", [.. groups.Select(g => (g.Type, g.Data, GroupOptions(combo, g)))], combo, secondaryAxis);
        }

        return new Built(Correct(xml, spec), Workbook(all, createdUtcMs));
    }

    /// <summary>Phần kiểm tra tùy chọn của <c>addChart</c> (hàm <c>ce</c>) cho biểu đồ một loại.</summary>
    private static Options Validate(string type, Options o)
    {
        if (type == "area" && o.BarGrouping is not ("stacked" or "standard" or "percentStacked"))
        {
            o = o with { BarGrouping = "standard" };
        }

        if (type == "bar" && o.BarGrouping is not ("clustered" or "stacked" or "percentStacked"))
        {
            o = o with { BarGrouping = "clustered" };
        }

        if (o.BarGrouping?.Contains("tacked", StringComparison.Ordinal) == true && o.BarGapWidthPct == 0)
        {
            o = o with { BarGapWidthPct = 50 };
        }

        var position = o.DataLabelPosition;
        if (position is not null)
        {
            if (type is "area" or "doughnut")
            {
                position = null;
            }

            if (type == "pie" && position is not ("bestFit" or "ctr" or "inEnd" or "outEnd"))
            {
                position = null;
            }

            if (type == "line" && position is not ("b" or "ctr" or "l" or "r" or "t"))
            {
                position = null;
            }

            if (type == "bar")
            {
                if (o.BarGrouping is not ("stacked" or "percentStacked") && position is not ("ctr" or "inBase" or "inEnd"))
                {
                    position = null;
                }

                if (o.BarGrouping != "clustered" && position is not ("ctr" or "inBase" or "inEnd" or "outEnd"))
                {
                    position = null;
                }
            }
        }

        return o with { DataLabelPosition = position };
    }

    private static double PyramidLimit(IReadOnlyList<JsonNode?> series)
    {
        var maximum = series.SelectMany(s => JsNode.Items(JsNode.Get(s, "data")))
            .Aggregate(1.0, (m, v) => Math.Max(m, Math.Abs(JsNode.Truthy(v) ? JsNode.Number(v) : 0)));
        return Math.Ceiling(maximum * 1.15);
    }

    private static double SecondaryLimit(IReadOnlyList<JsonNode?> series) => series.Aggregate(1.0, (maximum, item) =>
        JsNode.Truthy(JsNode.Get(item, "y2"))
            ? JsNode.Items(JsNode.Get(item, "data")).Aggregate(maximum, (limit, v) =>
                JsNode.IsNumber(v) && double.IsFinite(JsNode.Number(v)) ? Math.Max(limit, Math.Ceiling(JsNode.Number(v) / 10) / 10) : limit)
            : maximum);

    private static string ChartXml(
        string type,
        IReadOnlyList<(string Type, List<Data> Data, Options Options)> groups,
        Options o,
        Options? secondaryAxis)
    {
        var sb = new StringBuilder(XmlHeader);
        sb.Append("<c:chartSpace xmlns:c=\"http://schemas.openxmlformats.org/drawingml/2006/chart\" xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\"><c:date1904 val=\"0\"/>");
        sb.Append("<c:roundedCorners val=\"1\"/>").Append("<c:chart>").Append("<c:autoTitleDeleted val=\"1\"/>").Append("<c:plotArea>").Append("<c:layout/>");
        foreach (var (groupType, data, options) in groups)
        {
            var valId = options.SecondaryValAxis ? ValAxis2 : ValAxis;
            var catId = options.SecondaryCatAxis ? CatAxis2 : CatAxis;
            sb.Append(GroupXml(groupType, data, options, valId, catId));
        }

        if (type is not ("pie" or "doughnut"))
        {
            sb.Append(CategoryAxis(o, CatAxis, ValAxis));
            sb.Append(ValueAxis(o, ValAxis));
            if (secondaryAxis is not null)
            {
                sb.Append(ValueAxis(secondaryAxis, ValAxis2));
                sb.Append(CategoryAxis(o with { CatAxisHidden = true }, CatAxis2, ValAxis2));
            }
        }

        sb.Append("  <c:spPr>").Append("<a:noFill/>").Append("<a:ln><a:noFill/></a:ln>").Append("    <a:effectLst/>").Append("  </c:spPr></c:plotArea>");
        if (o.ShowLegend)
        {
            sb.Append("<c:legend>").Append("<c:legendPos val=\"b\"/><c:overlay val=\"0\"/>");
            sb.Append("<c:txPr>").Append("  <a:bodyPr/>  <a:lstStyle/>").Append("  <a:p>    <a:pPr>").Append("<a:defRPr sz=\"1000\">");
            sb.Append("<a:latin typeface=\"Aptos\"/>").Append("<a:cs    typeface=\"Aptos\"/>");
            sb.Append("      </a:defRPr>").Append("    </a:pPr>    <a:endParaRPr lang=\"en-US\"/>").Append("  </a:p></c:txPr>");
            sb.Append("</c:legend>");
        }

        sb.Append("  <c:plotVisOnly val=\"1\"/>").Append("  <c:dispBlanksAs val=\"gap\"/>");
        sb.Append("</c:chart><c:spPr>").Append("<a:noFill/>").Append("<a:ln><a:noFill/></a:ln>").Append("  <a:effectLst/></c:spPr>");
        sb.Append("<c:externalData r:id=\"rId1\"><c:autoUpdate val=\"0\"/></c:externalData></c:chartSpace>");
        return sb.ToString();
    }

    private static string GroupXml(string a, List<Data> n, Options o, string valId, string catId) => a switch
    {
        "pie" or "doughnut" => PieXml(a, n, o),
        _ => SeriesGroupXml(a, n, o, valId, catId),
    };

    private static string SeriesGroupXml(string a, List<Data> n, Options o, string valId, string catId)
    {
        var sb = new StringBuilder();
        sb.Append("<c:").Append(a).Append("Chart>");
        if (a == "area" && o.BarGrouping == "stacked")
        {
            sb.Append("<c:grouping val=\"").Append(o.BarGrouping).Append("\"/>");
        }

        if (a == "bar")
        {
            sb.Append("<c:barDir val=\"").Append(o.BarDir).Append("\"/>").Append("<c:grouping val=\"").Append(o.BarGrouping ?? "clustered").Append("\"/>");
        }

        sb.Append("<c:varyColors val=\"0\"/>");
        var i = -1;
        foreach (var e in n)
        {
            i++;
            var column = Column(e.Index + 2);
            sb.Append("<c:ser>").Append("  <c:idx val=\"").Append(e.Index).Append("\"/><c:order val=\"").Append(e.Index).Append("\"/>");
            sb.Append("  <c:tx>    <c:strRef>").Append("      <c:f>Sheet1!$").Append(column).Append("$1</c:f>");
            sb.Append("      <c:strCache><c:ptCount val=\"1\"/><c:pt idx=\"0\"><c:v>").Append(O(e.Name)).Append("</c:v></c:pt></c:strCache>").Append("    </c:strRef>  </c:tx>");
            var t = o.ChartColors[i % o.ChartColors.Count];
            sb.Append("  <c:spPr>");
            sb.Append(t == "transparent" ? "<a:noFill/>" : "<a:solidFill>" + Color(t) + "</a:solidFill>");
            if (a == "line")
            {
                sb.Append(o.LineSize == 0
                    ? "<a:ln><a:noFill/></a:ln>"
                    : $"<a:ln w=\"{Points(o.LineSize)}\" cap=\"flat\"><a:solidFill>{Color(t)}</a:solidFill><a:prstDash val=\"solid\"/><a:round/></a:ln>");
            }

            sb.Append("<a:effectLst/>").Append("  </c:spPr>  <c:invertIfNegative val=\"0\"/>");
            sb.Append("<c:dLbls>").Append("<c:numFmt formatCode=\"").Append(O(o.DataLabelFormatCode)).Append("\" sourceLinked=\"0\"/>");
            sb.Append("<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr>").Append("<a:defRPr b=\"0\" i=\"0\" strike=\"noStrike\" sz=\"900\" u=\"none\">");
            sb.Append("<a:solidFill>").Append(Color("33404F")).Append("</a:solidFill>").Append("<a:latin typeface=\"Aptos\"/>").Append("</a:defRPr></a:pPr></a:p></c:txPr>");
            if (o.DataLabelPosition is { } position)
            {
                sb.Append("<c:dLblPos val=\"").Append(position).Append("\"/>");
            }

            sb.Append("<c:showLegendKey val=\"0\"/>").Append("<c:showVal val=\"").Append(o.ShowValue ? "1" : "0").Append("\"/>");
            sb.Append("<c:showCatName val=\"0\"/><c:showSerName val=\"0\"/><c:showPercent val=\"0\"/><c:showBubbleSize val=\"0\"/>");
            sb.Append("<c:showLeaderLines val=\"0\"/>").Append("</c:dLbls>");
            if (a == "line")
            {
                // PptxGenJS tô điểm đánh dấu bằng màu theo chỉ số dãy của cả biểu đồ (lệch màu khi có nhiều nhóm, chọn ngẫu nhiên khi
                // hết màu); HEAD 2.0 dùng màu của chính dãy.
                sb.Append("<c:marker>").Append("  <c:symbol val=\"circle\"/>").Append("<c:size val=\"6\"/>").Append("  <c:spPr>");
                sb.Append("    <a:solidFill>").Append(Color(t)).Append("</a:solidFill>");
                sb.Append("    <a:ln w=\"9525\" cap=\"flat\"><a:solidFill>").Append(Color(t)).Append("</a:solidFill><a:prstDash val=\"solid\"/><a:round/></a:ln>");
                sb.Append("    <a:effectLst/>").Append("  </c:spPr></c:marker>");
            }

            if (a == "bar" && n.Count == 1 && !ReferenceEquals(o.ChartColors, DefaultColors) && o.ChartColors.Count > 1)
            {
                for (var point = 0; point < e.Values.Count; point++)
                {
                    var colors = o.ChartColors;
                    sb.Append("  <c:dPt>").Append("    <c:idx val=\"").Append(point).Append("\"/>").Append("      <c:invertIfNegative val=\"0\"/>");
                    sb.Append("    <c:bubble3D val=\"0\"/>    <c:spPr>");
                    sb.Append(o.LineSize == 0
                        ? "<a:ln><a:noFill/></a:ln>"
                        : "<a:solidFill>" + "  <a:srgbClr val=\"" + colors[point % colors.Count] + "\"/></a:solidFill>");
                    sb.Append("<a:effectLst/>").Append("    </c:spPr>  </c:dPt>");
                }
            }

            var count = e.Labels.Count;
            sb.Append("<c:cat>").Append("  <c:multiLvlStrRef>").Append("    <c:f>Sheet1!$A$2:$A$").Append(count + 1).Append("</c:f>");
            sb.Append("    <c:multiLvlStrCache>").Append("      <c:ptCount val=\"").Append(count).Append("\"/>").Append("<c:lvl>");
            for (var t2 = 0; t2 < count; t2++)
            {
                sb.Append("<c:pt idx=\"").Append(t2).Append("\"><c:v>").Append(O(e.Labels[t2])).Append("</c:v></c:pt>");
            }

            sb.Append("</c:lvl>").Append("    </c:multiLvlStrCache>  </c:multiLvlStrRef>").Append("</c:cat>");
            sb.Append("<c:val>  <c:numRef>").Append("<c:f>Sheet1!$").Append(column).Append("$2:$").Append(column).Append('$').Append(count + 1).Append("</c:f>");
            sb.Append("    <c:numCache>").Append("      <c:formatCode>General</c:formatCode>").Append("      <c:ptCount val=\"").Append(count).Append("\"/>");
            for (var t2 = 0; t2 < e.Values.Count; t2++)
            {
                sb.Append("<c:pt idx=\"").Append(t2).Append("\"><c:v>").Append(Value(e.Values[t2])).Append("</c:v></c:pt>");
            }

            sb.Append("    </c:numCache>").Append("  </c:numRef></c:val>");
            if (a == "line")
            {
                sb.Append("<c:smooth val=\"0\"/>");
            }

            sb.Append("</c:ser>");
        }

        sb.Append("  <c:dLbls>").Append("    <c:numFmt formatCode=\"").Append(O(o.DataLabelFormatCode)).Append("\" sourceLinked=\"0\"/>");
        sb.Append("    <c:txPr>      <a:bodyPr/>").Append("      <a:lstStyle/>      <a:p><a:pPr>");
        sb.Append("        <a:defRPr b=\"0\" i=\"0\" strike=\"noStrike\" sz=\"900\" u=\"none\">").Append("          <a:solidFill>").Append(Color("33404F")).Append("</a:solidFill>");
        sb.Append("          <a:latin typeface=\"Aptos\"/>        </a:defRPr>").Append("      </a:pPr></a:p>    </c:txPr>");
        if (o.DataLabelPosition is { } groupPosition)
        {
            sb.Append(" <c:dLblPos val=\"").Append(groupPosition).Append("\"/>");
        }

        sb.Append("    <c:showLegendKey val=\"0\"/>").Append("    <c:showVal val=\"").Append(o.ShowValue ? "1" : "0").Append("\"/>    <c:showCatName val=\"0\"/>");
        sb.Append("    <c:showSerName val=\"0\"/>").Append("    <c:showPercent val=\"0\"/>    <c:showBubbleSize val=\"0\"/>");
        sb.Append("    <c:showLeaderLines val=\"0\"/>").Append("  </c:dLbls>");
        if (a == "bar")
        {
            sb.Append("  <c:gapWidth val=\"").Append(Num(o.BarGapWidthPct)).Append("\"/>");
            sb.Append("  <c:overlap val=\"").Append((o.BarGrouping ?? "").Contains("tacked", StringComparison.Ordinal) ? "100" : "0").Append("\"/>");
        }
        else if (a == "line")
        {
            sb.Append("  <c:marker val=\"1\"/>");
        }

        sb.Append("<c:axId val=\"").Append(catId).Append("\"/><c:axId val=\"").Append(valId).Append("\"/><c:axId val=\"").Append(SerAxis).Append("\"/>");
        sb.Append("</c:").Append(a).Append("Chart>");
        return sb.ToString();
    }

    private static string PieXml(string a, List<Data> n, Options o)
    {
        var r = n[0];
        var count = r.Labels.Count;
        var sb = new StringBuilder();
        sb.Append("<c:").Append(a).Append("Chart>").Append("  <c:varyColors val=\"1\"/>").Append("<c:ser>").Append("  <c:idx val=\"0\"/>");
        sb.Append("  <c:order val=\"0\"/>").Append("  <c:tx>").Append("    <c:strRef>").Append("      <c:f>Sheet1!$B$1</c:f>");
        sb.Append("      <c:strCache>").Append("        <c:ptCount val=\"1\"/>").Append("        <c:pt idx=\"0\"><c:v>").Append(O(r.Name)).Append("</c:v></c:pt>");
        sb.Append("      </c:strCache>").Append("    </c:strRef>").Append("  </c:tx>").Append("  <c:spPr>");
        sb.Append("    <a:solidFill><a:schemeClr val=\"accent1\"/></a:solidFill>");
        sb.Append("    <a:ln w=\"9525\" cap=\"flat\"><a:solidFill><a:srgbClr val=\"F9F9F9\"/></a:solidFill><a:prstDash val=\"solid\"/><a:round/></a:ln>");
        sb.Append("<a:effectLst/>").Append("  </c:spPr>");
        for (var t = 0; t < count; t++)
        {
            // PptxGenJS chọn màu ngẫu nhiên khi số màu ít hơn số phần; HEAD 2.0 xoay vòng bảng màu.
            sb.Append("<c:dPt>").Append(" <c:idx val=\"").Append(t).Append("\"/>").Append(" <c:bubble3D val=\"0\"/> <c:spPr>");
            sb.Append("<a:solidFill>").Append(Color(o.ChartColors[t % o.ChartColors.Count])).Append("</a:solidFill>");
            sb.Append("<a:effectLst/>").Append("  </c:spPr></c:dPt>");
        }

        sb.Append("<c:dLbls>");
        for (var t = 0; t < count; t++)
        {
            sb.Append("<c:dLbl>").Append(" <c:idx val=\"").Append(t).Append("\"/>");
            sb.Append("  <c:numFmt formatCode=\"").Append(O(o.DataLabelFormatCode)).Append("\" sourceLinked=\"0\"/>").Append("  <c:spPr/><c:txPr>");
            sb.Append("   <a:bodyPr/><a:lstStyle/>   <a:p><a:pPr>").Append("   <a:defRPr sz=\"900\" b=\"0\" i=\"0\" u=\"none\" strike=\"noStrike\">");
            sb.Append("    <a:solidFill>").Append(Color("33404F")).Append("</a:solidFill>").Append("    <a:latin typeface=\"Aptos\"/>");
            sb.Append("   </a:defRPr>").Append("      </a:pPr></a:p>    </c:txPr>");
            if (a == "pie" && o.DataLabelPosition is { } position)
            {
                sb.Append("<c:dLblPos val=\"").Append(position).Append("\"/>");
            }

            sb.Append("    <c:showLegendKey val=\"0\"/>").Append("    <c:showVal val=\"").Append(o.ShowValue ? "1" : "0").Append("\"/>");
            sb.Append("    <c:showCatName val=\"0\"/>").Append("    <c:showSerName val=\"0\"/>");
            sb.Append("    <c:showPercent val=\"0\"/>").Append("    <c:showBubbleSize val=\"0\"/>  </c:dLbl>");
        }

        sb.Append(" <c:numFmt formatCode=\"").Append(O(o.DataLabelFormatCode)).Append("\" sourceLinked=\"0\"/>").Append("    <c:txPr>");
        sb.Append("      <a:bodyPr/>").Append("      <a:lstStyle/>").Append("      <a:p>").Append("        <a:pPr>");
        sb.Append("          <a:defRPr sz=\"1800\" b=\"0\" i=\"0\" u=\"none\" strike=\"noStrike\">");
        sb.Append("            <a:solidFill><a:srgbClr val=\"000000\"/></a:solidFill><a:latin typeface=\"Arial\"/>");
        sb.Append("          </a:defRPr>").Append("        </a:pPr>").Append("      </a:p>").Append("    </c:txPr>");
        sb.Append(a == "pie" ? "<c:dLblPos val=\"ctr\"/>" : "");
        sb.Append("    <c:showLegendKey val=\"0\"/>").Append("    <c:showVal val=\"0\"/>").Append("    <c:showCatName val=\"1\"/>");
        sb.Append("    <c:showSerName val=\"0\"/>").Append("    <c:showPercent val=\"1\"/>").Append("    <c:showBubbleSize val=\"0\"/>");
        sb.Append(" <c:showLeaderLines val=\"0\"/>").Append("</c:dLbls>").Append("<c:cat>").Append("  <c:strRef>");
        sb.Append("    <c:f>Sheet1!$A$2:$A$").Append(count + 1).Append("</c:f>").Append("    <c:strCache>");
        sb.Append("         <c:ptCount val=\"").Append(count).Append("\"/>");
        for (var t = 0; t < count; t++)
        {
            sb.Append("<c:pt idx=\"").Append(t).Append("\"><c:v>").Append(O(r.Labels[t])).Append("</c:v></c:pt>");
        }

        sb.Append("    </c:strCache>").Append("  </c:strRef>").Append("</c:cat>").Append("  <c:val>").Append("    <c:numRef>");
        sb.Append("      <c:f>Sheet1!$B$2:$B$").Append(count + 1).Append("</c:f>").Append("      <c:numCache>");
        sb.Append("           <c:ptCount val=\"").Append(count).Append("\"/>");
        for (var t = 0; t < r.Values.Count; t++)
        {
            sb.Append("<c:pt idx=\"").Append(t).Append("\"><c:v>").Append(Value(r.Values[t])).Append("</c:v></c:pt>");
        }

        sb.Append("      </c:numCache>").Append("    </c:numRef>").Append("  </c:val>").Append("  </c:ser>");
        sb.Append("  <c:firstSliceAng val=\"0\"/>");
        if (a == "doughnut")
        {
            sb.Append("<c:holeSize val=\"50\"/>");
        }

        sb.Append("</c:").Append(a).Append("Chart>");
        return sb.ToString();
    }

    private static string CategoryAxis(Options t, string id, string crossId)
    {
        var col = t.BarDir == "col";
        var sb = new StringBuilder();
        sb.Append("<c:catAx>").Append("  <c:axId val=\"").Append(id).Append("\"/>").Append("  <c:scaling>");
        sb.Append("<c:orientation val=\"").Append(t.CatAxisOrientation).Append("\"/>").Append("</c:scaling>");
        sb.Append("  <c:delete val=\"").Append(t.CatAxisHidden ? "1" : "0").Append("\"/>").Append("  <c:axPos val=\"").Append(col ? "b" : "l").Append("\"/>");
        sb.Append("  <c:numFmt formatCode=\"General\" sourceLinked=\"1\"/>");
        sb.Append("  <c:majorTickMark val=\"none\"/>").Append("  <c:minorTickMark val=\"none\"/>");
        sb.Append("  <c:tickLblPos val=\"").Append(t.CatAxisLabelPos ?? (col ? "low" : "nextTo")).Append("\"/>");
        sb.Append("  <c:spPr>").Append("    <a:ln w=\"12700\" cap=\"flat\">").Append("<a:solidFill>").Append(Color("888888")).Append("</a:solidFill>");
        sb.Append("      <a:prstDash val=\"solid\"/>").Append("      <a:round/>").Append("    </a:ln>").Append("  </c:spPr>").Append("  <c:txPr>");
        sb.Append(t.CatAxisLabelRotate != 0 ? $"<a:bodyPr rot=\"{Num(Rotation(t.CatAxisLabelRotate))}\"/>" : "<a:bodyPr/>");
        sb.Append("    <a:lstStyle/>").Append("    <a:p>").Append("    <a:pPr>");
        sb.Append("      <a:defRPr sz=\"1000\" b=\"0\" i=\"0\" u=\"none\" strike=\"noStrike\">");
        sb.Append("      <a:solidFill>").Append(Color("000000")).Append("</a:solidFill>").Append("      <a:latin typeface=\"Aptos\"/>");
        sb.Append("   </a:defRPr>").Append("  </a:pPr>").Append("  <a:endParaRPr lang=\"vi-VN\"/>").Append("  </a:p>").Append(" </c:txPr>");
        sb.Append(" <c:crossAx val=\"").Append(crossId).Append("\"/>").Append(" <c:crosses val=\"autoZero\"/>");
        sb.Append(" <c:auto val=\"1\"/>").Append(" <c:lblAlgn val=\"ctr\"/>").Append(" <c:noMultiLvlLbl val=\"1\"/>").Append("</c:catAx>");
        return sb.ToString();
    }

    private static string ValueAxis(Options e, string id)
    {
        var col = e.BarDir == "col";
        var position = id == ValAxis ? (col ? "l" : "b") : (!col ? "r" : "t");
        if (id == ValAxis2)
        {
            position = "r";
        }

        var crossId = id == ValAxis ? CatAxis : CatAxis2;
        var sb = new StringBuilder();
        sb.Append("<c:valAx>").Append("  <c:axId val=\"").Append(id).Append("\"/>").Append("  <c:scaling>");
        sb.Append("<c:orientation val=\"minMax\"/>");
        if (e.ValAxisMaxVal is { } max)
        {
            sb.Append("<c:max val=\"").Append(Num(max)).Append("\"/>");
        }

        if (e.ValAxisMinVal is { } min)
        {
            sb.Append("<c:min val=\"").Append(Num(min)).Append("\"/>");
        }

        sb.Append("  </c:scaling>").Append("  <c:delete val=\"0\"/>").Append("  <c:axPos val=\"").Append(position).Append("\"/>");
        if (e.ShowValAxisTitle)
        {
            sb.Append(AxisTitle(string.IsNullOrEmpty(e.ValAxisTitle) ? "Axis Title" : e.ValAxisTitle));
        }

        sb.Append("<c:numFmt formatCode=\"").Append(e.ValAxisLabelFormatCode is { Length: > 0 } f ? O(f) : "General").Append("\" sourceLinked=\"0\"/>");
        sb.Append(" <c:majorTickMark val=\"none\"/>").Append(" <c:minorTickMark val=\"none\"/>");
        sb.Append(" <c:tickLblPos val=\"").Append(col ? "nextTo" : "low").Append("\"/>");
        sb.Append(" <c:spPr>").Append("   <a:ln w=\"12700\" cap=\"flat\">").Append("<a:solidFill>").Append(Color("888888")).Append("</a:solidFill>");
        sb.Append("     <a:prstDash val=\"solid\"/>").Append("     <a:round/>").Append("   </a:ln>").Append(" </c:spPr>").Append(" <c:txPr>");
        sb.Append("  <a:bodyPr/>").Append("  <a:lstStyle/>").Append("  <a:p>").Append("    <a:pPr>");
        sb.Append("      <a:defRPr sz=\"1000\" b=\"0\" i=\"0\" u=\"none\" strike=\"noStrike\">");
        sb.Append("        <a:solidFill>").Append(Color("000000")).Append("</a:solidFill>").Append("        <a:latin typeface=\"Aptos\"/>");
        sb.Append("      </a:defRPr>").Append("    </a:pPr>").Append("  <a:endParaRPr lang=\"vi-VN\"/>").Append("  </a:p>").Append(" </c:txPr>");
        sb.Append(" <c:crossAx val=\"").Append(crossId).Append("\"/>");
        sb.Append(e.CatAxisCrossesAt is { } crosses
            ? " <c:crosses val=\"" + crosses + "\"/>"
            : " <c:crosses val=\"" + (position is "r" or "t" ? "max" : "autoZero") + "\"/>");
        sb.Append(" <c:crossBetween val=\"").Append(e.Combo && e.ComboHasArea ? "midCat" : "between").Append("\"/>");
        sb.Append("</c:valAx>");
        return sb.ToString();
    }

    /// <summary>Tiêu đề trục giá trị (hàm <c>be</c>): chữ Aptos 10 pt, màu đen, không đậm.</summary>
    private static string AxisTitle(string title) =>
        "<c:title>\n      <c:tx>\n        <c:rich>\n          <a:bodyPr/>\n          <a:lstStyle/>\n          <a:p>\n            <a:pPr>\n"
        + "            <a:defRPr sz=\"1000\" b=\"0\" i=\"0\" u=\"none\" strike=\"noStrike\">\n"
        + "              <a:solidFill><a:srgbClr val=\"000000\"/></a:solidFill>\n              <a:latin typeface=\"Aptos\"/>\n"
        + "            </a:defRPr>\n          </a:pPr>\n          <a:r>\n"
        + "            <a:rPr sz=\"1000\" b=\"0\" i=\"0\" u=\"none\" strike=\"noStrike\">\n"
        + "              <a:solidFill><a:srgbClr val=\"000000\"/></a:solidFill>\n              <a:latin typeface=\"Aptos\"/>\n"
        + "            </a:rPr>\n            <a:t>" + O(title) + "</a:t>\n          </a:r>\n        </a:p>\n        </c:rich>\n      </c:tx>\n"
        + "      <c:layout/>\n      <c:overlay val=\"0\"/>\n    </c:title>";

    /// <summary>Tệp Excel nhúng của biểu đồ (hàm <c>ge</c>, nhánh biểu đồ thường, nhãn một cấp).</summary>
    private static IReadOnlyList<(string Path, byte[] Data)> Workbook(IReadOnlyList<Data> c, double createdUtcMs)
    {
        var labels = c[0].Labels;
        var levels = 1;
        var shared = new StringBuilder(XmlHeader);
        var count = c.Count + levels * labels.Count + levels;
        var unique = c.Count + levels * labels.Count + 1;
        shared.Append("<sst xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" count=\"").Append(count).Append("\" uniqueCount=\"").Append(unique).Append("\">");
        shared.Append("<si><t xml:space=\"preserve\"></t></si>");
        foreach (var e in c)
        {
            var name = JsNode.Truthy(e.Name) ? JsNode.Str(e.Name) : " ";
            shared.Append("<si><t>").Append(O(ReplaceFirst(name, "X-Axis", "X-Values"))).Append("</t></si>");
        }

        foreach (var label in labels.Where(l => l.Length > 0))
        {
            shared.Append("<si><t>").Append(O(label)).Append("</t></si>");
        }

        shared.Append("</sst>\n");

        var table = new StringBuilder(XmlHeader);
        table.Append("<table xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" id=\"1\" name=\"Table1\" displayName=\"Table1\" ref=\"A1:");
        table.Append(Column(c.Count + levels)).Append(labels.Count + 1).Append("'\" totalsRowShown=\"0\">");
        table.Append("<tableColumns count=\"").Append(c.Count + levels).Append("\">");
        for (var t = 0; t < levels; t++)
        {
            table.Append("<tableColumn id=\"").Append(t + 1).Append("\" name=\"Column").Append(t + 1).Append("\"/>");
        }

        for (var t = 0; t < c.Count; t++)
        {
            table.Append("<tableColumn id=\"").Append(t + levels + 1).Append("\" name=\"").Append(O(c[t].Name)).Append("\"/>");
        }

        table.Append("</tableColumns>").Append("<tableStyleInfo showFirstColumn=\"0\" showLastColumn=\"0\" showRowStripes=\"1\" showColumnStripes=\"0\"/>").Append("</table>");

        var sheet = new StringBuilder(XmlHeader);
        sheet.Append("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:mc=\"http://schemas.openxmlformats.org/markup-compatibility/2006\" mc:Ignorable=\"x14ac\" xmlns:x14ac=\"http://schemas.microsoft.com/office/spreadsheetml/2009/9/ac\">");
        sheet.Append("<dimension ref=\"A1:").Append(Column(c.Count + 1)).Append(c[0].Values.Count + 1).Append("\"/>");
        sheet.Append("<sheetViews><sheetView tabSelected=\"1\" workbookViewId=\"0\"><selection activeCell=\"B1\" sqref=\"B1\"/></sheetView></sheetViews>");
        sheet.Append("<sheetFormatPr baseColWidth=\"10\" defaultRowHeight=\"16\"/>").Append("<sheetData>");
        sheet.Append("<row r=\"1\" spans=\"1:").Append(c.Count + levels).Append("\">");
        for (var t = 0; t < levels; t++)
        {
            sheet.Append("<c r=\"").Append(Column(t + 1)).Append("1\" t=\"s\"><v>0</v></c>");
        }

        for (var e = 0; e < c.Count; e++)
        {
            sheet.Append("<c r=\"").Append(Column(e + 1 + levels)).Append("1\" t=\"s\"><v>").Append(e + 1).Append("</v></c>");
        }

        sheet.Append("</row>");
        for (var t = 0; t < labels.Count; t++)
        {
            sheet.Append("<row r=\"").Append(t + 2).Append("\" spans=\"1:").Append(c.Count + levels).Append("\">");
            for (var e = levels - 1; e >= 0; e--)
            {
                sheet.Append("<c r=\"").Append(Column(levels - e)).Append(t + 2).Append("\" t=\"s\">").Append("<v>").Append(c.Count + t + 1).Append("</v>").Append("</c>");
            }

            for (var e = 0; e < c.Count; e++)
            {
                var value = t < c[e].Values.Count ? c[e].Values[t] : null;
                sheet.Append("<c r=\"").Append(Column(levels + e + 1)).Append(t + 2).Append("\"><v>")
                    .Append(value is { } v && v != 0 && !double.IsNaN(v) ? Num(v) : "").Append("</v></c>");
            }

            sheet.Append("</row>");
        }

        sheet.Append("</sheetData>").Append("<pageMargins left=\"0.7\" right=\"0.7\" top=\"0.75\" bottom=\"0.75\" header=\"0.3\" footer=\"0.3\"/>").Append("</worksheet>\n");

        var core = XmlHeader + "<cp:coreProperties xmlns:cp=\"http://schemas.openxmlformats.org/package/2006/metadata/core-properties\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:dcterms=\"http://purl.org/dc/terms/\" xmlns:dcmitype=\"http://purl.org/dc/dcmitype/\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\"><dc:creator>PptxGenJS</dc:creator><cp:lastModifiedBy>PptxGenJS</cp:lastModifiedBy><dcterms:created xsi:type=\"dcterms:W3CDTF\">"
            + IsoTime(createdUtcMs, true) + "</dcterms:created><dcterms:modified xsi:type=\"dcterms:W3CDTF\">" + IsoTime(createdUtcMs, true) + "</dcterms:modified></cp:coreProperties>";
        static byte[] U(string s) => Encoding.UTF8.GetBytes(s);
        return
        [
            ("_rels/", []), ("docProps/", []), ("xl/", []), ("xl/_rels/", []), ("xl/tables/", []), ("xl/theme/", []), ("xl/worksheets/", []), ("xl/worksheets/_rels/", []),
            ("[Content_Types].xml", SlideDeck.Part("xlsx-content-types.xml")),
            ("_rels/.rels", SlideDeck.Part("xlsx-rels.xml")),
            ("docProps/app.xml", SlideDeck.Part("xlsx-app.xml")),
            ("docProps/core.xml", U(core)),
            ("xl/_rels/workbook.xml.rels", SlideDeck.Part("xlsx-workbook.rels.xml")),
            ("xl/styles.xml", SlideDeck.Part("xlsx-styles.xml")),
            ("xl/theme/theme1.xml", SlideDeck.Part("xlsx-theme1.xml")),
            ("xl/workbook.xml", SlideDeck.Part("xlsx-workbook.xml")),
            ("xl/worksheets/_rels/sheet1.xml.rels", SlideDeck.Part("xlsx-sheet1.rels.xml")),
            ("xl/sharedStrings.xml", U(shared.ToString())),
            ("xl/tables/table1.xml", U(table.ToString())),
            ("xl/worksheets/sheet1.xml", U(sheet.ToString())),
        ];
    }

    /// <summary>Các chỉnh sửa của <c>writeChartPptx</c> trên XML biểu đồ của PptxGenJS.</summary>
    private static string Correct(string xml, JsonObject spec)
    {
        var type = JsNode.StrOrEmpty(spec["type"]);
        var specSeries = JsNode.Items(spec["series"]);
        var corrected = JsReplaceFirst(xml, "<c:date1904 val=\"0\"/>", "$&<c:lang val=\"vi-VN\"/>");
        corrected = corrected.Replace("lang=\"en-US\"", "lang=\"vi-VN\"", StringComparison.Ordinal);
        corrected = GroupRegex().Replace(corrected, m =>
        {
            var kind = m.Groups[1].Value;
            var axisCount = 0;
            var fixedGroup = AxisRegex().Replace(m.Value, axis => ++axisCount <= 2 ? axis.Value : "");
            if (kind == "line")
            {
                fixedGroup = JsReplaceFirst(fixedGroup, "<c:lineChart>", "<c:lineChart><c:grouping val=\"standard\"/>");
            }

            return SeriesRegex().Replace(fixedGroup, s =>
            {
                var series = s.Value;
                var seriesIndex = int.Parse(IndexRegex().Match(series).Groups[1].Value, CultureInfo.InvariantCulture);
                var labels = seriesIndex < specSeries.Count ? JsNode.Items(JsNode.Get(specSeries[seriesIndex], "labels")) : [];
                var custom = kind == "bar" && type is not ("stack" or "stacked" or "stack100" or "pyramid")
                    ? string.Concat(labels.Select((label, point) => JsNode.Truthy(label) ? LabelXml(JsNode.Str(label), point, "outEnd") : ""))
                    : "";
                var labelMatch = LabelsRegex().Match(series);
                var dataLabels = labelMatch.Success ? labelMatch.Value : "";
                var withLabels = JsReplaceFirst(
                    JsReplaceFirst(series, dataLabels, ""),
                    "<c:cat>",
                    JsReplaceFirst(dataLabels, "<c:dLbls>", "<c:dLbls>" + custom) + "<c:cat>");
                return kind == "bar" ? withLabels : withLabels.Replace("<c:invertIfNegative val=\"0\"/>", "", StringComparison.Ordinal);
            });
        });
        return CacheRegex().Replace(corrected, m => EmptyPointRegex().Replace(m.Value, ""));
    }

    /// <summary>Nhãn dữ liệu riêng của một cột (<c>chartExportLabelXml</c>).</summary>
    private static string LabelXml(string label, int index, string position) =>
        "<c:dLbl><c:idx val=\"" + index.ToString(CultureInfo.InvariantCulture) + "\"/><c:tx><c:rich><a:bodyPr/><a:lstStyle/>"
        + "<a:p><a:r><a:rPr lang=\"vi-VN\"><a:latin typeface=\"Aptos\"/></a:rPr><a:t xml:space=\"preserve\">"
        + ChartText.Xml(label) + "</a:t></a:r></a:p></c:rich></c:tx>"
        + "<c:dLblPos val=\"" + position + "\"/><c:showLegendKey val=\"0\"/><c:showVal val=\"0\"/>"
        + "<c:showCatName val=\"0\"/><c:showSerName val=\"0\"/><c:showPercent val=\"0\"/><c:showBubbleSize val=\"0\"/></c:dLbl>";

    /// <summary><c>String.prototype.replace</c> với mẫu là chuỗi: thay lần xuất hiện đầu, chuỗi thay thế hiểu $$, $&amp;, $`, $'.</summary>
    internal static string JsReplaceFirst(string s, string find, string replacement)
    {
        var at = s.IndexOf(find, StringComparison.Ordinal);
        if (at < 0)
        {
            return s;
        }

        var sb = new StringBuilder();
        for (var i = 0; i < replacement.Length; i++)
        {
            var c = replacement[i];
            if (c == '$' && i + 1 < replacement.Length)
            {
                var next = replacement[i + 1];
                var handled = next switch
                {
                    '$' => "$",
                    '&' => find,
                    '`' => s[..at],
                    '\'' => s[(at + find.Length)..],
                    _ => null,
                };
                if (handled is not null)
                {
                    sb.Append(handled);
                    i++;
                    continue;
                }
            }

            sb.Append(c);
        }

        return s[..at] + sb + s[(at + find.Length)..];
    }

    private static string ReplaceFirst(string s, string find, string with)
    {
        var at = s.IndexOf(find, StringComparison.Ordinal);
        return at < 0 ? s : s[..at] + with + s[(at + find.Length)..];
    }

    /// <summary>Hàm <c>j</c>: màu RGB 6 chữ số hex (viết hoa) hoặc màu theo chủ đề; màu không hợp lệ thành đen.</summary>
    private static string Color(string? color)
    {
        var r = ReplaceFirst(color ?? "", "#", "");
        if (!IsHex(r) && !SchemeColors.Contains(r))
        {
            r = "000000";
        }

        return IsHex(r) ? $"<a:srgbClr val=\"{r.ToUpperInvariant()}\"/>" : $"<a:schemeClr val=\"{r}\"/>";
    }

    private static bool IsHex(string s) => s.Length == 6 && s.All(char.IsAsciiHexDigit);

    /// <summary>Hàm <c>O</c> của PptxGenJS: chuỗi rỗng cho null, thoát &amp; &lt; &gt; " '.</summary>
    internal static string O(string? s) => s is null
        ? ""
        : s.Replace("&", "&amp;", StringComparison.Ordinal).Replace("<", "&lt;", StringComparison.Ordinal).Replace(">", "&gt;", StringComparison.Ordinal)
            .Replace("\"", "&quot;", StringComparison.Ordinal).Replace("'", "&apos;", StringComparison.Ordinal);

    private static string O(JsonNode? n) => n is null ? "" : O(JsNode.Str(n));

    /// <summary>Hàm <c>E</c>: tên cột Excel (1 → A, 27 → AA).</summary>
    private static string Column(int n)
    {
        const string letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        var e = n - 1;
        return e <= 25 ? letters[e].ToString() : letters[(int)Math.Floor(e / 26.0 - 1)].ToString() + letters[e % 26];
    }

    private static string Value(double? v) => v is { } d ? Num(d) : "";

    private static string Num(double d) => JsNumber.ToString(d);

    /// <summary>Hàm <c>z</c>: điểm (pt) sang EMU.</summary>
    private static string Points(double pt) => Num(JsNumber.Round(pt * 12700));

    /// <summary>Hàm <c>U</c>: độ sang đơn vị 1/60000 độ.</summary>
    private static double Rotation(double degrees) => JsNumber.Round(6e4 * (360 < degrees ? degrees - 360 : degrees));

    /// <summary><c>new Date(ms).toISOString()</c>, có hoặc không phần nghìn giây.</summary>
    internal static string IsoTime(double utcMs, bool milliseconds)
    {
        var t = DateTimeOffset.FromUnixTimeMilliseconds((long)utcMs).UtcDateTime;
        return t.ToString(milliseconds ? "yyyy-MM-dd'T'HH:mm:ss.fff'Z'" : "yyyy-MM-dd'T'HH:mm:ss'Z'", CultureInfo.InvariantCulture);
    }

    [GeneratedRegex("<c:(bar|line|area)Chart>[\\s\\S]*?</c:\\1Chart>")]
    private static partial Regex GroupRegex();

    [GeneratedRegex("<c:axId val=\"\\d+\"/>")]
    private static partial Regex AxisRegex();

    [GeneratedRegex("<c:ser>[\\s\\S]*?</c:ser>")]
    private static partial Regex SeriesRegex();

    [GeneratedRegex("<c:idx val=\"(\\d+)\"/>")]
    private static partial Regex IndexRegex();

    [GeneratedRegex("<c:dLbls>[\\s\\S]*?</c:dLbls>")]
    private static partial Regex LabelsRegex();

    [GeneratedRegex("<c:numCache>[\\s\\S]*?</c:numCache>")]
    private static partial Regex CacheRegex();

    [GeneratedRegex("<c:pt idx=\"\\d+\"><c:v></c:v></c:pt>")]
    private static partial Regex EmptyPointRegex();
}
