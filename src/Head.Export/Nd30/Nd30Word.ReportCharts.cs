using Head.Export.Xlsx;

namespace Head.Export.Nd30;

public static partial class Nd30Word
{
    // Tách khỏi XML NĐ30 cũ để giữ nguyên từng byte. Với biểu đồ kết hợp,
    // chuỗi cuối là tỷ lệ (0..1) trên trục phải. NaN là ô trống trong sổ nhúng.
    private static bool IsReportChart(ChartSpec spec) => spec.Kind is "column" or "line" or "column-line" or "pie";

    private static string ReportChart(ChartSpec spec)
    {
        int n = spec.Categories.Count, count = spec.Series.Count;
        var pie = spec.Kind == "pie";
        var combo = spec.Kind == "column-line";
        if (n == 0 || count == 0 || (pie && count != 1) || (combo && count < 2)
            || spec.Series.Any(s => s.Data.Count != n || !s.Data.Any(double.IsFinite)))
            throw new ArgumentException("Thiếu dữ liệu biểu đồ.", nameof(spec));

        // Phân biệt được cả khi in đen trắng, kể cả trong chú giải.
        string[] patterns = (pie, n) switch
        {
            (true, 2) => ["trellis", "pct20"],
            (true, _) => ["wave", "pct20", "dashVert", "dotDmnd", "smCheck"],
            _ => ["wdUpDiag", "smCheck", "dashHorz", "dotDmnd", "lgGrid"]
        };
        const string ink = """<a:solidFill><a:srgbClr val="000000"/></a:solidFill>""";
        string Pattern(int index) =>
            $"""<a:pattFill prst="{patterns[index % patterns.Length]}"><a:fgClr><a:srgbClr val="000000"/></a:fgClr><a:bgClr><a:srgbClr val="FFFFFF"/></a:bgClr></a:pattFill><a:ln w="9525">{ink}</a:ln>""";
        string Series(int i, bool line)
        {
            var s = spec.Series[i];
            var col = XlsxWriter.ColumnName(i + 1);
            var fmt = spec.IsPercent || (line && combo) ? "0.0%" : "#,##0";
            var shape = line
                ? $"""<a:ln w="28575">{ink}<a:prstDash val="{(i > 0 && !combo ? "dash" : "solid")}"/></a:ln>"""
                : Pattern(i);
            var symbol = line
                ? $"""<c:marker><c:symbol val="{(i > 0 && !combo ? "diamond" : "circle")}"/><c:size val="6"/><c:spPr>{ink}</c:spPr></c:marker>"""
                : "";
            var slices = pie ? string.Concat(Enumerable.Range(0, n).Select(k =>
                $"""<c:dPt><c:idx val="{k}"/><c:spPr>{Pattern(k)}</c:spPr></c:dPt>""")) : "";
            var labels = count > 3 || (combo && !line && i == 0) || (line && !combo && i > 0) ? "" :
                $"""<c:dLbls><c:numFmt formatCode="{fmt}" sourceLinked="0"/>{TxPr(900, true, "000000")}<c:dLblPos val="{(pie ? "outEnd" : line ? "t" : "outEnd")}"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>""";
            return $"""
                <c:ser><c:idx val="{i}"/><c:order val="{i}"/>
                <c:tx><c:strRef><c:f>Sheet1!${col}$1</c:f>{StrCache([s.Name])}</c:strRef></c:tx>
                <c:spPr>{shape}</c:spPr>{symbol}{slices}{labels}
                <c:cat><c:strRef><c:f>Sheet1!$A$2:$A${n + 1}</c:f>{StrCache(spec.Categories)}</c:strRef></c:cat>
                <c:val><c:numRef><c:f>Sheet1!${col}$2:${col}${n + 1}</c:f>{NumCache(s.Data, fmt)}</c:numRef></c:val></c:ser>
                """;
        }

        string Axes(int id, bool secondary)
        {
            var fmt = secondary ? "0.0%" : spec.IsPercent ? "0%" : "#,##0";
            return $"""
                <c:catAx><c:axId val="{id}"/><c:scaling><c:orientation val="minMax"/></c:scaling>
                <c:delete val="{(secondary ? 1 : 0)}"/><c:axPos val="b"/><c:tickLblPos val="{(secondary ? "none" : "low")}"/>
                {TxPr(920, false, "000000")}<c:crossAx val="{id + 1}"/><c:crosses val="autoZero"/><c:lblAlgn val="ctr"/></c:catAx>
                <c:valAx><c:axId val="{id + 1}"/><c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling>
                <c:axPos val="{(secondary ? "r" : "l")}"/><c:numFmt formatCode="{fmt}" sourceLinked="0"/>
                <c:tickLblPos val="nextTo"/>{TxPr(900, false, "000000")}<c:crossAx val="{id}"/><c:crosses val="{(secondary ? "max" : "autoZero")}"/>
                <c:crossBetween val="between"/></c:valAx>
                """;
        }

        var primary = string.Concat(Enumerable.Range(0, combo ? count - 1 : count).Select(i => Series(i, spec.Kind == "line")));
        const string ids = """<c:axId val="1"/><c:axId val="2"/>""";
        var plot = spec.Kind switch
        {
            "pie" => $"""<c:pieChart><c:varyColors val="1"/>{primary}</c:pieChart>""",
            "line" => $"""<c:lineChart><c:grouping val="standard"/>{primary}<c:smooth val="0"/>{ids}</c:lineChart>""",
            _ => $"""<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/>{primary}<c:gapWidth val="65"/>{ids}</c:barChart>"""
        };
        if (combo) plot += $"""<c:lineChart><c:grouping val="standard"/>{Series(count - 1, true)}<c:smooth val="0"/><c:axId val="3"/><c:axId val="4"/></c:lineChart>""";
        if (!pie) plot += Axes(1, false);
        if (combo) plot += Axes(3, true);
        var legend = count > 1 || pie ? $"""<c:legend><c:legendPos val="b"/><c:overlay val="0"/>{TxPr(960, false, "000000")}</c:legend>""" : "";
        return XmlHead + $"""
            <c:chartSpace xmlns:c="{NsC}" xmlns:a="{NsA}" xmlns:r="{NsR}"><c:lang val="vi-VN"/>
            <c:chart><c:autoTitleDeleted val="1"/><c:plotArea><c:layout/>{plot}</c:plotArea>{legend}
            <c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>
            <c:externalData r:id="rId1"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>
            """;
    }
}
