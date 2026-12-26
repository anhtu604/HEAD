using System.Globalization;
using System.Text;
using Head.Export.Nd30;
using Head.Export.Pptx;
using Head.Export.Xlsx;

namespace Head.Export.Tt05;

/// <summary>Một phần của trang chiếu, vị trí tính bằng inch trên khổ 13,33 × 7,5.</summary>
internal abstract record DeckItem(double X, double Y, double W, double H);

/// <param name="Lines">Mỗi phần tử là một đoạn.</param>
internal sealed record DeckText(double X, double Y, double W, double H, IReadOnlyList<string> Lines, double Size, string Color, bool Bold = false, bool Right = false, bool Bottom = false) : DeckItem(X, Y, W, H);

internal sealed record DeckLine(double X, double Y, double W) : DeckItem(X, Y, W, 0);

internal sealed record DeckChart(double X, double Y, double W, double H, ChartSpec Spec) : DeckItem(X, Y, W, H);

/// <param name="Widths">Độ rộng từng cột theo inch.</param>
/// <param name="Left">Số cột chữ ở đầu, canh trái; các cột sau canh phải.</param>
/// <param name="LeftToo">Cột cuối cũng là chữ, canh trái.</param>
/// <param name="Total">Dòng cuối là dòng chung, in đậm.</param>
internal sealed record DeckTable(double X, double Y, double RowHeight, IReadOnlyList<double> Widths, IReadOnlyList<string> Head, IReadOnlyList<IReadOnlyList<string>> Rows, bool LeftToo = false, bool Total = false)
    : DeckItem(X, Y, Widths.Sum(), (RowHeight * (Rows.Count + 1)) + (LeftToo ? Rows.Sum(r => Grown(r[^1], Widths[^1], RowHeight)) : 0))
{
    /// <summary>Chữ ở cột cuối dài hơn một dòng thì PowerPoint tự nâng dòng: ước phần cao thêm để ghi chú bên dưới không bị đè.</summary>
    private static double Grown(string text, double width, double height) => Math.Max(0, (Math.Ceiling(text.Length * 0.085 / (width - 0.33)) * 0.24) + 0.06 - height);
}

internal sealed record DeckPage(string Title, string Subtitle, IReadOnlyList<DeckItem> Items, string Source, bool Cover = false);

/// <summary>
/// Ghi tệp PowerPoint của báo cáo TT05. Khổ 16:9, tiêu đề là khung tiêu đề của trang để hiện ở chế độ dàn ý và đọc được bằng máy đọc màn hình.
/// Biểu đồ là biểu đồ của PowerPoint, có sổ Excel nhúng để "Sửa dữ liệu".
/// </summary>
internal static class DeckBook
{
    public const string Blue = "005EAA", Navy = "003B6F", Ink = "1F2937", Grey = "51606F", Rule = "CBD5DF", Alert = "BB4D00";
    private const string Font = "Calibri", Head = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n", NsP = "http://schemas.openxmlformats.org/presentationml/2006/main";
    private const string Office = "application/vnd.openxmlformats-officedocument.", Rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";
    private const double ChartScale = 1.3;

    private static string E(double inch) => Math.Round(inch * 914400).ToString("0", CultureInfo.InvariantCulture);
    private static string Fill(string color) => $"""<a:solidFill><a:srgbClr val="{color}"/></a:solidFill>""";
    private static string Box(double x, double y, double w, double h) => $"""<a:off x="{E(x)}" y="{E(y)}"/><a:ext cx="{E(w)}" cy="{E(h)}"/>""";
    private static string Run(string text, double size, string color, bool bold) =>
        $"""<a:r><a:rPr lang="vi-VN" sz="{size * 100:0}" b="{(bold ? 1 : 0)}" dirty="0">{Fill(color)}<a:latin typeface="{Font}"/><a:cs typeface="{Font}"/></a:rPr><a:t>{XlsxWriter.Escape(text)}</a:t></a:r>""";

    private static string Shape(int id, string name, string kind, DeckText t, string? holder = null)
    {
        var align = t.Right ? """<a:pPr algn="r"/>""" : """<a:pPr algn="l"/>""";
        var lines = string.Concat(t.Lines.Select(l => $"<a:p>{align}{(kind == "number" ? $"""<a:fld id="{"{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}"}" type="slidenum">{Run(l, t.Size, t.Color, t.Bold)[5..^6]}</a:fld>""" : Run(l, t.Size, t.Color, t.Bold))}</a:p>"));
        return $"""
            <p:sp><p:nvSpPr><p:cNvPr id="{id}" name="{name}"/><p:cNvSpPr{(holder is null ? " txBox=\"1\"" : "")}/><p:nvPr>{holder}</p:nvPr></p:nvSpPr>
            <p:spPr><a:xfrm>{Box(t.X, t.Y, t.W, t.H)}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>
            <p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="{(t.Bottom ? "b" : "t")}"><a:normAutofit/></a:bodyPr><a:lstStyle/>{lines}</p:txBody></p:sp>
            """;
    }

    private static string Table(int id, DeckTable t)
    {
        const string none = """<a:ln{0} w="0"><a:noFill/></a:ln{0}>""";
        string Cell(string text, int col, bool head, bool bold)
        {
            var right = col > 0 && !(t.LeftToo && col == t.Widths.Count - 1);
            // Đánh dấu đúng thứ tự phần tử của lược đồ: bốn cạnh rồi đến nền.
            return $"""<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="{(right ? "r" : "l")}"/>{(text.Length > 0 ? Run(text, 14, head ? Grey : Ink, head || bold) : "")}<a:endParaRPr lang="vi-VN" sz="1400"/></a:p></a:txBody>"""
                + $"""<a:tcPr marL="{(t.LeftToo && col == t.Widths.Count - 1 ? 228600 : 73152)}" marR="73152" marT="27432" marB="27432" anchor="ctr">{string.Concat(new[] { "L", "R", "T" }.Select(s => none.Replace("{0}", s, StringComparison.Ordinal)))}<a:lnB w="9525">{Fill(Rule)}</a:lnB><a:noFill/></a:tcPr></a:tc>""";
        }

        string Row(IReadOnlyList<string> cells, bool head, bool bold) => $"""<a:tr h="{E(t.RowHeight)}">{string.Concat(cells.Select((c, i) => Cell(c, i, head, bold)))}</a:tr>""";
        return Frame(id, $"Bang{id}", string.Join(", ", t.Head), t, "table", $"""
            <a:tbl><a:tblPr firstRow="1"/><a:tblGrid>{string.Concat(t.Widths.Select(w => $"""<a:gridCol w="{E(w)}"/>"""))}</a:tblGrid>{Row(t.Head, true, false)}{string.Concat(t.Rows.Select((r, i) => Row(r, false, t.Total && i == t.Rows.Count - 1)))}</a:tbl>
            """);
    }

    private static string Frame(int id, string name, string about, DeckItem at, string kind, string body) => $"""
        <p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="{id}" name="{name}" descr="{XlsxWriter.Escape(about)}"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>
        <p:xfrm>{Box(at.X, at.Y, at.W, at.H)}</p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/{kind}">{body.Trim()}</a:graphicData></a:graphic></p:graphicFrame>
        """;

    private const string Group = """<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>""";

    private static string Slide(DeckPage page, int number, string? banner)
    {
        var id = 2;
        var xml = new StringBuilder();
        var white = page.Cover;
        var title = page.Cover ? new DeckText(1, 2.1, 11.3, 0.9, [page.Title], 36, "FFFFFF", true, Bottom: true) : new DeckText(0.7, 0.38, 11.93, 0.6, [page.Title], page.Title.Length > 70 ? 22 : 28, Navy, true, Bottom: true);
        xml.Append(Shape(id++, "Tiêu đề", "text", title, """<p:ph type="title"/>"""));
        if (page.Subtitle.Length > 0) xml.Append(Shape(id++, "Dòng phụ", "text", page.Cover ? new(1, 3.15, 11.3, 0.45, [page.Subtitle], 22, "FFFFFF") : new(0.7, 1.02, 11.93, 0.36, [page.Subtitle], 16, Grey)));
        foreach (var item in page.Items.Where(i => i is not DeckText { Lines.Count: 0 }))
        {
            xml.Append(item switch
            {
                DeckText t => Shape(id, $"Chu{id}", "text", t),
                DeckLine l => $"""<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="{id}" name="Ke{id}"/><p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr><a:xfrm>{Box(l.X, l.Y, l.W, 0)}</a:xfrm><a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="9525">{Fill(Rule)}</a:ln></p:spPr></p:cxnSp>""",
                DeckTable t => Table(id, t),
                DeckChart c => Frame(id, $"BieuDo{id}", c.Spec.Title, c, "chart", $"""<c:chart xmlns:c="{Nd30Word.NsC}" r:id="rId{2 + page.Items.OfType<DeckChart>().TakeWhile(x => !ReferenceEquals(x, c)).Count()}"/>"""),
                _ => throw new InvalidOperationException(),
            });
            id++;
        }

        xml.Append(Shape(id++, "Nguồn", "text", new(0.7, 6.95, banner is null ? 10.9 : 6.6, 0.28, [page.Source], 11, white ? "FFFFFF" : Grey, Bottom: true)));
        if (banner is not null) xml.Append(Shape(id++, "Số giả", "text", new(7.4, 6.95, white ? 5.23 : 4.6, 0.28, [banner], 11, white ? "FFFFFF" : Alert, true, true, true)));
        if (!page.Cover) xml.Append(Shape(id, "Số trang", "number", new(12.13, 6.95, 0.5, 0.28, [$"{number}"], 11, Grey, Right: true, Bottom: true)));
        return Head + $"""
            <p:sld xmlns:a="{Nd30Word.NsA}" xmlns:r="{Nd30Word.NsR}" xmlns:p="{NsP}"><p:cSld><p:bg><p:bgPr>{Fill(page.Cover ? Blue : "FFFFFF")}<a:effectLst/></p:bgPr></p:bg><p:spTree>{Group}{xml}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>
            """;
    }

    private static string Rels(IEnumerable<(string Type, string Target)> list) =>
        Head + $"""<Relationships xmlns="{Nd30Word.NsRels}">{string.Concat(list.Select((r, i) => $"""<Relationship Id="rId{i + 1}" Type="{(r.Type.Contains(':', StringComparison.Ordinal) ? r.Type : Rel + r.Type)}" Target="{r.Target}"/>"""))}</Relationships>""";

    public static byte[] Write(IReadOnlyList<DeckPage> pages, string title, string? banner, double createdUtcMs)
    {
        var parts = new List<(string Path, byte[] Data)>();
        var types = new StringBuilder();
        void Add(string path, string xml, string? type = null)
        {
            parts.Add((path, Encoding.UTF8.GetBytes(xml)));
            if (type is not null) types.Append($"""<Override PartName="/{path}" ContentType="{(type.Contains('/', StringComparison.Ordinal) ? type : Office + type)}"/>""");
        }

        var chart = 0;
        for (var i = 0; i < pages.Count; i++)
        {
            var charts = pages[i].Items.OfType<DeckChart>().ToList();
            Add($"ppt/slides/slide{i + 1}.xml", Slide(pages[i], i + 1, banner), "presentationml.slide+xml");
            Add($"ppt/slides/_rels/slide{i + 1}.xml.rels", Rels(charts.Select((_, k) => ("chart", $"../charts/chart{chart + k + 1}.xml")).Prepend(("slideLayout", "../slideLayouts/slideLayout1.xml"))));
            foreach (var c in charts)
            {
                var n = ++chart;
                var (xml, marks, book) = Nd30Word.DeckChart(c.Spec, Font, ChartScale);
                Add($"ppt/charts/chart{n}.xml", xml, "drawingml.chart+xml");
                List<(string, string)> links = [("package", $"../embeddings/Microsoft_Excel_Worksheet{n}.xlsx")];
                if (marks is not null)
                {
                    links.Add(("chartUserShapes", $"../drawings/drawing{n}.xml"));
                    Add($"ppt/drawings/drawing{n}.xml", marks, "drawingml.chartshapes+xml");
                }

                Add($"ppt/charts/_rels/chart{n}.xml.rels", Rels(links));
                parts.Add(($"ppt/embeddings/Microsoft_Excel_Worksheet{n}.xlsx", book));
            }
        }

        Add("ppt/slideMasters/slideMaster1.xml", SlideDeck.Text("slideMaster1.xml"), "presentationml.slideMaster+xml");
        Add("ppt/slideMasters/_rels/slideMaster1.xml.rels", SlideDeck.Text("slideMaster1.rels.xml"));
        // Bố cục có sẵn khung tiêu đề để tiêu đề mỗi trang là tiêu đề thật.
        var holder = $"""<p:sp><p:nvSpPr><p:cNvPr id="2" name="Tiêu đề"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm>{Box(0.7, 0.38, 11.93, 0.6)}</a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="vi-VN"/></a:p></p:txBody></p:sp>""";
        Add("ppt/slideLayouts/slideLayout1.xml", SlideDeck.Text("slideLayout1.xml").Replace("</p:spTree>", holder + "</p:spTree>", StringComparison.Ordinal), "presentationml.slideLayout+xml");
        Add("ppt/slideLayouts/_rels/slideLayout1.xml.rels", SlideDeck.Text("slideLayout1.rels.xml"));
        Add("ppt/theme/theme1.xml", SlideDeck.DefaultTheme(), "theme+xml");
        Add("ppt/presProps.xml", SlideDeck.Text("presProps.xml"), "presentationml.presProps+xml");
        Add("ppt/viewProps.xml", SlideDeck.Text("viewProps.xml"), "presentationml.viewProps+xml");
        Add("ppt/tableStyles.xml", SlideDeck.Text("tableStyles.xml"), "presentationml.tableStyles+xml");
        Add("ppt/presentation.xml", SlideDeck.Text("presentation-head.xml") + "<p:sldIdLst>" + string.Concat(pages.Select((_, i) => $"""<p:sldId id="{256 + i}" r:id="rId{i + 6}"/>""")) + "</p:sldIdLst>" + SlideDeck.Text("presentation-tail.xml"), "presentationml.presentation.main+xml");
        Add("ppt/_rels/presentation.xml.rels", Rels([("slideMaster", "slideMasters/slideMaster1.xml"), ("presProps", "presProps.xml"), ("viewProps", "viewProps.xml"), ("theme", "theme/theme1.xml"), ("tableStyles", "tableStyles.xml"),
            .. pages.Select((_, i) => ("slide", $"slides/slide{i + 1}.xml"))]));
        var time = PptxChart.IsoTime(createdUtcMs, false);
        Add("docProps/core.xml", Head + $"""
            <cp:coreProperties xmlns:cp="{Nd30Word.NsCp}" xmlns:dc="{Nd30Word.NsDc}" xmlns:dcterms="{Nd30Word.NsDcTerms}" xmlns:xsi="{Nd30Word.NsXsi}"><dc:title>{XlsxWriter.Escape(title)}</dc:title><dc:creator>HEAD</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">{time}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">{time}</dcterms:modified></cp:coreProperties>
            """, "application/vnd.openxmlformats-package.core-properties+xml");
        Add("_rels/.rels", Rels([("officeDocument", "ppt/presentation.xml"), (Nd30Word.RelCore, "docProps/core.xml")]));
        var content = Head + $"""<Types xmlns="{Nd30Word.NsCt}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="xlsx" ContentType="{Nd30Word.CtXlsx}"/>{types}</Types>""";
        return XlsxWriter.Pack(parts.Prepend(("[Content_Types].xml", Encoding.UTF8.GetBytes(content))));
    }
}
