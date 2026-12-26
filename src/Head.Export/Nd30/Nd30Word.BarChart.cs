using System.Globalization;
using Head.Domain.Js;

namespace Head.Export.Nd30;

/// <summary>Vạch đứng trên biểu đồ thanh ngang, ví dụ số của cả khu vực hoặc mục tiêu.</summary>
/// <param name="Value">Vị trí trên trục, từ 0 đến 1.</param>
/// <param name="Text">Chữ ghi trên đầu vạch.</param>
/// <param name="Goal">Vạch mục tiêu (nét đứt, màu mực); không thì là số chung (nét liền, màu cam).</param>
public sealed record ChartMark(double Value, string Text, bool Goal);

public static partial class Nd30Word
{
    private const string RelUserShapes = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartUserShapes";
    private const string CtUserShapes = "application/vnd.openxmlformats-officedocument.drawingml.chartshapes+xml";

    // Vùng vẽ đặt cố định theo phần của khung, để vạch vẽ chồng lên đúng chỗ. Cột kết quả nằm bên phải mốc lớn nhất của trục.
    private const double BarRight = 0.86;
    private static double BarLeft(ChartSpec spec) => spec.Categories.Any(c => c.Length > 18) ? 0.3 : 0.235;

    /// <summary>Phần chiều cao dành cho chữ trên đầu vạch.</summary>
    private static double BarTop(ChartSpec spec) => Math.Min(0.3, 0.75 / (spec.Categories.Count + 0.75));

    private static double BarMax(ChartSpec spec) => Math.Max(1, Math.Ceiling(10 * spec.Series[0].Data.Where(double.IsFinite).DefaultIfEmpty(0).Max()) / 10);

    private static bool HasMarks(ChartSpec spec) => spec.Kind == "bar" && spec.Marks is { Count: > 0 };

    /// <summary>
    /// Thanh ngang một chuỗi tỷ lệ, dòng đầu ở trên cùng. Nhãn là số của ô, dời sang một cột thẳng bên phải để không đè lên vạch. Thanh
    /// không có số vẫn giữ dòng, nhãn trống.
    /// </summary>
    private static string BarChart(ChartSpec spec)
    {
        var data = spec.Series[0].Data;
        int n = spec.Categories.Count;
        if (n == 0 || spec.Series.Count != 1 || data.Count != n || !data.Any(double.IsFinite)) throw new ArgumentException("Thiếu dữ liệu biểu đồ.", nameof(spec));
        var max = BarMax(spec);
        var top = BarTop(spec);
        var left = BarLeft(spec);
        var width = BarRight - left;
        static string X(double v) => v.ToString("0.#####", CultureInfo.InvariantCulture);
        const string shows = """<c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/>""";
        var style = TxPr(1000, true, "1F2937");
        var labels = string.Concat(data.Select((v, i) => !double.IsFinite(v) ? "" : $"""
            <c:dLbl><c:idx val="{i}"/><c:layout><c:manualLayout><c:x val="{X((max - v) / max * width)}"/><c:y val="0"/></c:manualLayout></c:layout>
            <c:numFmt formatCode="{Esc("0.0%" + (spec.LabelSuffixes?[i] is { Length: > 0 } mark ? $"\"{mark}\"" : ""))}" sourceLinked="0"/>{style}<c:dLblPos val="outEnd"/>{shows}</c:dLbl>
            """));
        return XmlHead + $"""
            <c:chartSpace xmlns:c="{NsC}" xmlns:a="{NsA}" xmlns:r="{NsR}"><c:lang val="vi-VN"/>
            <c:chart><c:autoTitleDeleted val="1"/><c:plotArea>
            <c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/><c:x val="{X(left)}"/><c:y val="{X(top)}"/><c:w val="{X(width)}"/><c:h val="{X(0.985 - top)}"/></c:manualLayout></c:layout>
            <c:barChart><c:barDir val="bar"/><c:grouping val="clustered"/><c:varyColors val="0"/>
            <c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>Sheet1!$B$1</c:f>{StrCache([spec.Series[0].Name])}</c:strRef></c:tx>
            <c:spPr><a:solidFill><a:srgbClr val="005EAA"/></a:solidFill></c:spPr><c:invertIfNegative val="0"/>
            <c:dLbls>{labels}<c:numFmt formatCode="0.0%" sourceLinked="0"/>{style}<c:dLblPos val="outEnd"/>{shows}
            <c:extLst><c:ext uri="{"{CE6537A1-D6FC-4f65-9D91-7224C49458BB}"}" xmlns:c15="http://schemas.microsoft.com/office/drawing/2012/chart"><c15:showLeaderLines val="0"/></c:ext></c:extLst></c:dLbls>
            <c:cat><c:strRef><c:f>Sheet1!$A$2:$A${n + 1}</c:f>{StrCache(spec.Categories)}</c:strRef></c:cat>
            <c:val><c:numRef><c:f>Sheet1!$B$2:$B${n + 1}</c:f>{NumCache(data, "0.0%")}</c:numRef></c:val></c:ser>
            <c:gapWidth val="45"/><c:axId val="1"/><c:axId val="2"/></c:barChart>
            <c:catAx><c:axId val="1"/><c:scaling><c:orientation val="maxMin"/></c:scaling><c:delete val="0"/><c:axPos val="l"/>
            <c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="low"/><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="93A3B3"/></a:solidFill></a:ln></c:spPr>
            {TxPr(1000, false, "000000")}<c:crossAx val="2"/><c:crosses val="autoZero"/><c:lblAlgn val="ctr"/></c:catAx>
            <c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/><c:max val="{JsNumber.ToString(max)}"/><c:min val="0"/></c:scaling>
            <c:delete val="1"/><c:axPos val="t"/><c:numFmt formatCode="0%" sourceLinked="0"/><c:tickLblPos val="none"/><c:crossAx val="1"/><c:crosses val="autoZero"/>
            <c:crossBetween val="between"/></c:valAx></c:plotArea>
            <c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>
            <c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData>{(HasMarks(spec) ? """<c:userShapes r:id="rId2"/>""" : "")}</c:chartSpace>
            """;
    }

    /// <summary>Các vạch của biểu đồ thanh ngang. Vạch lớn hơn ghi chữ sang phải, vạch nhỏ hơn ghi chữ sang trái, nên hai dòng chữ không đè nhau.</summary>
    private static string BarMarks(ChartSpec spec)
    {
        var (max, top, left) = (BarMax(spec), BarTop(spec), BarLeft(spec));
        static string X(double v) => Math.Clamp(v, 0, 1).ToString("0.#####", CultureInfo.InvariantCulture);
        string Anchor(double x1, double y1, double x2, double y2, string shape) =>
            $"<cdr:relSizeAnchor><cdr:from><cdr:x>{X(x1)}</cdr:x><cdr:y>{X(y1)}</cdr:y></cdr:from><cdr:to><cdr:x>{X(x2)}</cdr:x><cdr:y>{X(y2)}</cdr:y></cdr:to>{shape}</cdr:relSizeAnchor>";
        var marks = spec.Marks!.OrderBy(m => m.Value).ToList();
        var xml = marks.Select((m, i) =>
        {
            var x = left + ((BarRight - left) * Math.Min(1, m.Value / max));
            var color = m.Goal ? "1F2937" : "BB4D00";
            var right = i == marks.Count - 1 && (marks.Count > 1 || x < 0.6);
            var line = Anchor(x, top * 0.82, x, 0.985, $"""
                <cdr:cxnSp macro=""><cdr:nvCxnSpPr><cdr:cNvPr id="{2 * i + 2}" name="Vach{i + 1}"/><cdr:cNvCxnSpPr/></cdr:nvCxnSpPr><cdr:spPr><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="15875"><a:solidFill><a:srgbClr val="{color}"/></a:solidFill><a:prstDash val="{(m.Goal ? "dash" : "solid")}"/></a:ln></cdr:spPr></cdr:cxnSp>
                """);
            var text = Anchor(right ? x + 0.004 : x - 0.3, 0, right ? x + 0.3 : x - 0.004, top * 0.82, $"""
                <cdr:sp macro="" textlink=""><cdr:nvSpPr><cdr:cNvPr id="{2 * i + 3}" name="Chu{i + 1}"/><cdr:cNvSpPr txBox="1"/></cdr:nvSpPr><cdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></cdr:spPr><cdr:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="b"/><a:lstStyle/><a:p><a:pPr algn="{(right ? "l" : "r")}"/><a:r><a:rPr lang="vi-VN" sz="1000"><a:solidFill><a:srgbClr val="{color}"/></a:solidFill><a:latin typeface="{FontName}"/><a:cs typeface="{FontName}"/></a:rPr><a:t>{Esc(m.Text)}</a:t></a:r></a:p></cdr:txBody></cdr:sp>
                """);
            return line + text;
        });
        return XmlHead + $"""<c:userShapes xmlns:c="{NsC}" xmlns:a="{NsA}" xmlns:cdr="http://schemas.openxmlformats.org/drawingml/2006/chartDrawing">{string.Concat(xml)}</c:userShapes>""";
    }
}
