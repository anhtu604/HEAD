using Head.Domain.Js;
using Head.Export.Xlsx;

namespace Head.Export.Nd30;

public static partial class Nd30Word
{
    // Tách khỏi XML NĐ30 cũ để giữ nguyên từng byte. Với biểu đồ kết hợp,
    // các chuỗi cuối (RateLines) là tỷ lệ (0..1) trên trục phải. NaN là ô trống trong sổ nhúng.
    private static bool IsReportChart(ChartSpec spec) => spec.Kind is "column" or "line" or "lines" or "column-line" or "pie" or "bar";

    private static string ReportChart(ChartSpec spec)
    {
        if (spec.Kind == "bar") return BarChart(spec);
        int n = spec.Categories.Count, count = spec.Series.Count;
        var pie = spec.Kind == "pie";
        // "lines": các đường ngang hàng, mỗi đường một màu và có nhãn. "line": từ đường thứ hai là mục tiêu.
        var peers = spec.Kind == "lines";
        var combo = spec.Kind == "column-line";
        var bars = combo ? count - spec.RateLines : peers || spec.Kind == "line" ? 0 : count;
        if (n == 0 || count == 0 || (pie && count != 1) || (combo && (spec.RateLines < 1 || bars < 1))
            || spec.Series.Any(s => s.Data.Count != n || !s.Data.Any(double.IsFinite)))
            throw new ArgumentException("Thiếu dữ liệu biểu đồ.", nameof(spec));

        // Nền màu HEAD đậm nhạt xen kẽ, họa tiết khác nhau để in đen trắng vẫn phân biệt. Một chuỗi thì tô đặc.
        (string Pattern, string Ink, string Ground)[] fills = [
            ("wdUpDiag", "5E9FD3", "005EAA"), ("pct20", "005EAA", "88C3EA"), ("dashHorz", "007B91", "D7F1FF"),
            ("dotDmnd", "C0E9FF", "007B91"), ("lgGrid", "88C3EA", "FFFFFF")];
        const string edge = "003B6F", rate = "BB4D00", goal = "29434E";
        static string Solid(string hex) => $"""<a:solidFill><a:srgbClr val="{hex}"/></a:solidFill>""";
        string Fill(int index)
        {
            var (pattern, ink, ground) = fills[index % fills.Length];
            var fill = count == 1 && !pie ? Solid(ground)
                : $"""<a:pattFill prst="{pattern}"><a:fgClr><a:srgbClr val="{ink}"/></a:fgClr><a:bgClr><a:srgbClr val="{ground}"/></a:bgClr></a:pattFill>""";
            return $"""{fill}<a:ln w="9525">{Solid(edge)}</a:ln>""";
        }
        string Series(int i, bool line)
        {
            var s = spec.Series[i];
            var col = XlsxWriter.ColumnName(i + 1);
            var fmt = spec.IsPercent || (line && combo) ? "0.0%" : "#,##0";
            var second = line && !peers && i > bars; // đường mục tiêu: nét đứt, không ghi nhãn từng điểm
            var color = second ? goal : combo || (peers && i > 0) ? rate : "005EAA";
            var shape = line
                ? $"""<a:ln w="28575">{Solid(color)}<a:prstDash val="{(second ? "dash" : peers && i > 0 ? "sysDash" : "solid")}"/></a:ln>"""
                : Fill(i);
            var symbol = line
                ? $"""<c:marker><c:symbol val="{(second || (peers && i > 0) ? "diamond" : "circle")}"/><c:size val="6"/><c:spPr>{Solid(color)}</c:spPr></c:marker>"""
                : "";
            var slices = pie ? string.Concat(Enumerable.Range(0, n).Select(k =>
                $"""<c:dPt><c:idx val="{k}"/><c:spPr>{Fill(k)}</c:spPr></c:dPt>""")) : "";
            // Nhãn tỷ lệ có nền trắng để đọc được khi điểm nằm trên cột; có đường mục tiêu thì ghi dưới điểm.
            var back = line && combo ? $"<c:spPr>{Solid("FFFFFF")}</c:spPr>" : "";
            var labels = bars > 3 || second ? "" :
                $"""<c:dLbls><c:numFmt formatCode="{fmt}" sourceLinked="0"/>{back}{TxPr(900, true, line && combo ? rate : "000000")}<c:dLblPos val="{(!line ? "outEnd" : (combo && spec.RateLines > 1) || (peers && Lower(i)) ? "b" : "t")}"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>""";
            return $"""
                <c:ser><c:idx val="{i}"/><c:order val="{i}"/>
                <c:tx><c:strRef><c:f>Sheet1!${col}$1</c:f>{StrCache([s.Name])}</c:strRef></c:tx>
                <c:spPr>{shape}</c:spPr>{symbol}{slices}{labels}
                <c:cat><c:strRef><c:f>Sheet1!$A$2:$A${n + 1}</c:f>{StrCache(spec.Categories)}</c:strRef></c:cat>
                <c:val><c:numRef><c:f>Sheet1!${col}$2:${col}${n + 1}</c:f>{NumCache(s.Data, fmt)}</c:numRef></c:val>{(line ? """<c:smooth val="0"/>""" : "")}</c:ser>
                """;
        }

        // Hai đường ngang hàng: nhãn của đường thấp hơn đặt ở dưới để không đè nhau.
        bool Lower(int i) => spec.Series[i].Data.Where(double.IsFinite).Sum() < spec.Series.Max(s => s.Data.Where(double.IsFinite).Sum());

        // Biểu đồ kết hợp: cột chiếm khoảng 2/3 chiều cao để nhãn số người không đè lên đường tỷ lệ.
        double? Max(bool secondary)
        {
            if (!combo) return null;
            var values = (secondary ? spec.Series.Skip(bars) : spec.Series.Take(bars)).SelectMany(s => s.Data).Where(double.IsFinite).DefaultIfEmpty(0);
            var high = values.Max();
            if (secondary) return high <= 0 ? 0.1 : high is > 0.5 and <= 1 ? 1 : null;
            if (high <= 0) return null;
            var unit = Math.Pow(10, Math.Floor(Math.Log10(1.5 * high)));
            return Math.Max(4, new[] { 1, 2, 3, 4, 5, 6, 8, 10 }.First(k => k * unit >= 1.5 * high) * unit);
        }

        string Axes(int id, bool secondary)
        {
            var fmt = secondary ? "0.0%" : spec.IsPercent ? "0%" : "#,##0";
            var max = Max(secondary) is { } top ? $"""<c:max val="{JsNumber.ToString(top)}"/>""" : "";
            return $"""
                <c:catAx><c:axId val="{id}"/><c:scaling><c:orientation val="minMax"/></c:scaling>
                <c:delete val="{(secondary ? 1 : 0)}"/><c:axPos val="b"/><c:tickLblPos val="{(secondary ? "none" : "low")}"/>
                {TxPr(920, false, "000000")}<c:crossAx val="{id + 1}"/><c:crosses val="autoZero"/><c:lblAlgn val="ctr"/></c:catAx>
                <c:valAx><c:axId val="{id + 1}"/><c:scaling><c:orientation val="minMax"/>{max}<c:min val="0"/></c:scaling>
                <c:delete val="0"/><c:axPos val="{(secondary ? "r" : "l")}"/><c:numFmt formatCode="{fmt}" sourceLinked="0"/>
                <c:tickLblPos val="nextTo"/>{TxPr(900, false, "000000")}<c:crossAx val="{id}"/><c:crosses val="{(secondary ? "max" : "autoZero")}"/>
                <c:crossBetween val="between"/></c:valAx>
                """;
        }

        var primary = string.Concat(Enumerable.Range(0, combo ? bars : count).Select(i => Series(i, peers || spec.Kind == "line")));
        const string ids = """<c:axId val="1"/><c:axId val="2"/>""";
        var plot = spec.Kind switch
        {
            "pie" => $"""<c:pieChart><c:varyColors val="1"/>{primary}</c:pieChart>""",
            "line" or "lines" => $"""<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>{primary}<c:marker val="1"/>{ids}</c:lineChart>""",
            _ => $"""<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>{primary}<c:gapWidth val="65"/>{ids}</c:barChart>"""
        };
        if (combo) plot += $"""<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>{string.Concat(Enumerable.Range(bars, count - bars).Select(i => Series(i, true)))}<c:marker val="1"/><c:axId val="3"/><c:axId val="4"/></c:lineChart>""";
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
