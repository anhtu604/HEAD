using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Reports;
using Head.Export.Xlsx;

namespace Head.Export.Pptx;

/// <summary>Tám thẻ của slide "Tổng quan" (số đếm định dạng như <c>w()</c>, các tỷ lệ là chữ đã định dạng).</summary>
public sealed record DeckKpi(double Total, double Alive, double Dead, string Ratio, string ArtPercent, string Rate, double Communes, double Duplicates);

/// <summary>Ảnh bản đồ của slide bản đồ: tên chỉ số, ảnh PNG, tỷ lệ cao/rộng.</summary>
public sealed record DeckMap(string Metric, byte[] Png, double Ratio);

/// <summary>Một slide biểu đồ: tiêu đề (kèm kỳ), cảnh báo, số liệu biểu đồ như <see cref="EpiCharts.Slides"/>.</summary>
public sealed record DeckSlide(string Title, string? Warn, JsonObject Spec);

/// <summary>Đầu vào của tệp trình chiếu.</summary>
/// <param name="FullLabel">Tên đầy đủ của tuyến/địa bàn.</param>
/// <param name="ShortLabel">Tên ngắn của tuyến.</param>
/// <param name="Filters">Các bộ lọc (nhãn, giá trị) ghi ở chân slide.</param>
/// <param name="LifeCutoff">Ngày tính còn sống/tử vong (dd/mm/yyyy).</param>
/// <param name="Cutoff">Ngày chốt dữ liệu (dd/mm/yyyy hoặc "—").</param>
/// <param name="Version">Phiên bản HEAD.</param>
/// <param name="Today">Ngày xuất (dd/mm/yyyy).</param>
/// <param name="Kpi">Các thẻ Tổng quan.</param>
/// <param name="KpiNotes">Ghi chú dưới các thẻ (rỗng nếu không có).</param>
/// <param name="Map">Ảnh bản đồ, nếu có.</param>
/// <param name="Slides">Các slide biểu đồ theo thứ tự.</param>
public sealed record DeckInput(
    string FullLabel,
    string ShortLabel,
    IReadOnlyList<(string Label, string Value)> Filters,
    string LifeCutoff,
    string Cutoff,
    string Version,
    string Today,
    DeckKpi Kpi,
    string KpiNotes,
    DeckMap? Map,
    IReadOnlyList<DeckSlide> Slides);

/// <summary>
/// Tệp trình chiếu Trinh_chieu_HIV (legacy/src/app.js: hàm <c>ua</c>, <c>addPptChartSlide</c>, <c>writeChartPptx</c>) như
/// PptxGenJS 4.0.1 ghi: bìa, Tổng quan (8 thẻ), bản đồ (ảnh), mỗi biểu đồ có số liệu một slide có biểu đồ gốc của PowerPoint.
/// Các phần cố định của PptxGenJS nằm trong Pptx/Parts; các phần còn lại dựng theo cùng khuôn và cùng thứ tự trong tệp zip.
/// </summary>
public static partial class SlideDeck
{
    private const string XmlHeader = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>";
    private const string Crlf = "\r\n";
    private const string OfficeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private const string PackageRel = "http://schemas.openxmlformats.org/package/2006/relationships";
    private const string Navy = "0F2A4A";
    private const double Emu = 914400;

    private static readonly string[] Folders =
    [
        "_rels/", "docProps/", "ppt/", "ppt/_rels/", "ppt/charts/", "ppt/charts/_rels/", "ppt/embeddings/", "ppt/media/",
        "ppt/slideLayouts/", "ppt/slideLayouts/_rels/", "ppt/slideMasters/", "ppt/slideMasters/_rels/", "ppt/slides/",
        "ppt/slides/_rels/", "ppt/theme/", "ppt/notesMasters/", "ppt/notesMasters/_rels/", "ppt/notesSlides/", "ppt/notesSlides/_rels/",
    ];

    internal abstract record Shape(double X, double Y, double W, double H);

    /// <summary>Khung chữ (<c>addText</c>): cỡ chữ theo điểm, màu, chữ đậm, <c>lang: "vi-VN"</c>, canh trên (<c>valign: "top"</c>).</summary>
    internal sealed record TextBox(double X, double Y, double W, double H, string Text, double Size, bool Bold, string Color, bool Lang, bool Top = false)
        : Shape(X, Y, W, H)
    {
        /// <summary>Phông chữ (<c>fontFace</c>).</summary>
        public string Font { get; init; } = "Aptos";
    }

    /// <summary>Hình chữ nhật (<c>addShape(rect)</c>): màu nền, màu viền 1 pt (null là không khai báo viền).</summary>
    internal sealed record Rect(double X, double Y, double W, double H, string Fill, string? Line) : Shape(X, Y, W, H);

    internal sealed record Picture(double X, double Y, double W, double H) : Shape(X, Y, W, H);

    internal sealed record ChartFrame(double X, double Y, double W, double H) : Shape(X, Y, W, H);

    /// <summary>
    /// Bảng (<c>addTable</c> không tự sang trang, không đặt chiều cao, độ rộng cột chia đều): mọi ô cùng cỡ chữ, phông, màu chữ,
    /// viền bốn cạnh và màu nền.
    /// </summary>
    internal sealed record Table(double X, double Y, double W, IReadOnlyList<IReadOnlyList<string>> Rows, double Size, string Font, string Color, double BorderPt, string Border, string Fill)
        : Shape(X, Y, W, 0);

    internal sealed class Slide
    {
        public List<Shape> Shapes { get; } = [];

        public string? Background { get; set; }

        public byte[]? Png { get; set; }

        public JsonObject? Chart { get; set; }
    }

    /// <summary>Tên tệp như HEAD 1.0: Trinh_chieu_HIV_yyyymmdd.pptx (ngày giờ Việt Nam).</summary>
    public static string FileName(double createdUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(createdUtcMs));
        return $"Trinh_chieu_HIV_{f.Year:0000}{f.Month + 1:00}{f.Day:00}.pptx";
    }

    /// <summary>Nội dung tệp .pptx.</summary>
    public static byte[] Write(DeckInput input, double createdUtcMs) =>
        XlsxWriter.Pack(Parts(input, createdUtcMs).Select(p => (p.Path, p.Data)));

    /// <summary>Các phần của tệp theo thứ tự trong tệp zip (mục thư mục kết thúc bằng "/"); tệp Excel nhúng của mỗi biểu đồ là
    /// danh sách phần riêng (<see cref="DeckPart.Workbook"/>).</summary>
    public static IReadOnlyList<DeckPart> Parts(DeckInput input, double createdUtcMs)
    {
        ArgumentNullException.ThrowIfNull(input);
        return Package(BuildSlides(input), ChartText.Text("Tình hình dịch HIV — " + input.FullLabel), createdUtcMs);
    }

    /// <summary>Các phần của tệp PptxGenJS 4.0.1 (<c>LAYOUT_WIDE</c>) gồm các slide đã dựng, theo thứ tự trong tệp zip.</summary>
    /// <param name="slides">Các slide.</param>
    /// <param name="title">Tiêu đề tệp (<c>pptx.title</c>).</param>
    /// <param name="createdUtcMs">Lúc tạo.</param>
    /// <param name="aptosTheme">Chủ đề đặt phông Aptos (<c>pptx.theme = { headFontFace, bodyFontFace }</c>); không thì chủ đề mặc
    /// định của PptxGenJS (Calibri Light, Calibri).</param>
    internal static IReadOnlyList<DeckPart> Package(List<Slide> slides, string title, double createdUtcMs, bool aptosTheme = true)
    {
        var count = slides.Count;
        var parts = Folders.Select(f => new DeckPart(f, [])).ToList();
        void Add(string path, string content) => parts.Add(new DeckPart(path, Encoding.UTF8.GetBytes(content)));
        void AddPart(string path, string resource) => parts.Add(new DeckPart(path, Part(resource)));

        var charts = new List<(int Slide, JsonObject Spec)>();
        for (var i = 0; i < count; i++)
        {
            if (slides[i].Chart is { } chart)
            {
                charts.Add((i, chart));
            }
        }

        Add("[Content_Types].xml", ContentTypes(slides));
        AddPart("_rels/.rels", "rels.xml");
        Add("docProps/app.xml", AppXml(count));
        Add("docProps/core.xml", CoreXml(title, createdUtcMs));
        Add("ppt/_rels/presentation.xml.rels", PresentationRels(count));
        if (aptosTheme)
        {
            AddPart("ppt/theme/theme1.xml", "theme1.xml");
        }
        else
        {
            Add("ppt/theme/theme1.xml", DefaultTheme());
        }
        Add("ppt/presentation.xml", PresentationXml(count));
        AddPart("ppt/presProps.xml", "presProps.xml");
        AddPart("ppt/tableStyles.xml", "tableStyles.xml");
        AddPart("ppt/viewProps.xml", "viewProps.xml");
        AddPart("ppt/slideLayouts/slideLayout1.xml", "slideLayout1.xml");
        AddPart("ppt/slideLayouts/_rels/slideLayout1.xml.rels", "slideLayout1.rels.xml");
        var chartNumber = 0;
        for (var i = 0; i < count; i++)
        {
            var number = i + 1;
            var slide = slides[i];
            var chart = slide.Chart is null ? 0 : ++chartNumber;
            Add($"ppt/slides/slide{number}.xml", SlideXml(slide, number));
            Add($"ppt/slides/_rels/slide{number}.xml.rels", SlideRels(slide, number, chart));
            Add($"ppt/notesSlides/notesSlide{number}.xml", Text("notesSlide-head.xml") + number + Text("notesSlide-tail.xml"));
            Add($"ppt/notesSlides/_rels/notesSlide{number}.xml.rels", NotesRels(number));
        }

        AddPart("ppt/slideMasters/slideMaster1.xml", "slideMaster1.xml");
        AddPart("ppt/slideMasters/_rels/slideMaster1.xml.rels", "slideMaster1.rels.xml");
        AddPart("ppt/notesMasters/notesMaster1.xml", "notesMaster1.xml");
        AddPart("ppt/notesMasters/_rels/notesMaster1.xml.rels", "notesMaster1.rels.xml");
        for (var i = 0; i < count; i++)
        {
            if (slides[i].Png is { } png)
            {
                parts.Add(new DeckPart($"ppt/media/image-{i + 1}-1.png", png));
            }
        }

        for (var k = 0; k < charts.Count; k++)
        {
            var number = k + 1;
            var built = PptxChart.Build(charts[k].Spec, createdUtcMs);
            parts.Add(new DeckPart($"ppt/embeddings/Microsoft_Excel_Worksheet{number}.xlsx", XlsxWriter.Pack(built.Workbook), built.Workbook));
            Add(
                $"ppt/charts/_rels/chart{number}.xml.rels",
                XmlHeader + $"<Relationships xmlns=\"{PackageRel}\">"
                + $"<Relationship Id=\"rId1\" Type=\"{OfficeRel}/package\" Target=\"../embeddings/Microsoft_Excel_Worksheet{number}.xlsx\"/>"
                + "</Relationships>");
            Add($"ppt/charts/chart{number}.xml", built.Xml);
        }

        return parts;
    }

    /// <summary>Các slide của <c>ua()</c>: bìa, Tổng quan, bản đồ (nếu có ảnh), rồi một slide cho mỗi biểu đồ.</summary>
    private static List<Slide> BuildSlides(DeckInput input)
    {
        var filters = string.Join(" · ", input.Filters.Select(f => ChartText.Text($"{f.Label}: {f.Value}")));
        var footer = $"{input.FullLabel} · Tính tại {input.LifeCutoff} · Ngày chốt dữ liệu {input.Cutoff} · {filters}";
        var cover = new Slide { Background = Navy };
        cover.Shapes.Add(new TextBox(0.7, 2.0, 12, 0.95, "Tình hình dịch HIV", 40, true, "FFFFFF", false));
        cover.Shapes.Add(new TextBox(0.7, 2.95, 12, 0.55, ChartText.Text(input.FullLabel), 20, false, "E8EEF6", false));
        cover.Shapes.Add(new TextBox(0.7, 3.6, 12, 1.2, ChartText.Text(footer), 15, false, "C9D6E6", false, Top: true));
        cover.Shapes.Add(new TextBox(
            0.7, 6.6, 12, 0.4,
            $"Nguồn: HIV INFO · HIV Surveillance Dashboard v{input.Version} ({input.ShortLabel}) · {input.Today}",
            11, false, "9FB3CC", false));

        var overview = new Slide();
        overview.Shapes.Add(new TextBox(0.5, 0.3, 12.3, 0.6, "Tổng quan", 24, true, Navy, false));
        var kpi = input.Kpi;
        (string Label, string Value, string Color)[] cards =
        [
            ("Lũy tích", Count(kpi.Total), "2A78D6"),
            ("Còn sống", Count(kpi.Alive), "1BAF7A"),
            ("Tử vong", Count(kpi.Dead), "EB6834"),
            ("Tỷ số còn sống/tử vong", kpi.Ratio, "8795A6"),
            ("Tỷ lệ kết nối điều trị", kpi.ArtPercent, "173D66"),
            ("Tỷ lệ nhiễm HIV/100.000 dân", kpi.Rate, "6250D6"),
            ("Số xã/phường", Count(kpi.Communes), "8795A6"),
            ("Số bản ghi trùng đã gộp", Count(kpi.Duplicates), "8795A6"),
        ];
        for (var m = 0; m < cards.Length; m++)
        {
            var x = 0.5 + (m % 4) * 3.1;
            var y = 1.4 + Math.Floor(m / 4.0) * 2.4;
            overview.Shapes.Add(new Rect(x, y, 2.95, 2, "FFFFFF", "DDE3EA"));
            overview.Shapes.Add(new Rect(x, y, 0.12, 2, cards[m].Color, cards[m].Color));
            overview.Shapes.Add(new TextBox(x + 0.3, y + 0.25, 2.55, 0.5, cards[m].Label, 14, false, "46556A", false));
            overview.Shapes.Add(new TextBox(x + 0.3, y + 0.8, 2.55, 0.9, cards[m].Value, 32, true, "1B2733", false));
        }

        var note = string.Join(" · ", new[] { $"Tính tại {input.LifeCutoff}", input.KpiNotes }.Where(s => s.Length > 0));
        overview.Shapes.Add(new TextBox(0.5, 6.45, 12.3, 0.4, ChartText.Text(note), 10, false, "6B7889", false));

        var slides = new List<Slide> { cover, overview };
        if (input.Map is { } map)
        {
            slides.Add(ChartSlide("Bản đồ chỉ số HIV theo xã/phường — " + map.Metric, null, footer, null, map));
        }

        slides.AddRange(input.Slides.Select(s => ChartSlide(s.Title, s.Warn, footer, s.Spec, null)));
        return slides;
    }

    /// <summary><c>addPptChartSlide</c>: tiêu đề, cảnh báo, biểu đồ gốc hoặc ảnh, chân slide.</summary>
    private static Slide ChartSlide(string title, string? warn, string footer, JsonObject? spec, DeckMap? image)
    {
        var slide = new Slide();
        var text = ChartText.Text(title);
        slide.Shapes.Add(new TextBox(0.5, 0.25, 12.3, 0.6, text, text.Length > 78 ? 17 : 22, true, Navy, true));
        var below = spec?["type"]?.GetValue<string>() == "area" && !string.IsNullOrEmpty(warn);
        if (!string.IsNullOrEmpty(warn))
        {
            slide.Shapes.Add(new TextBox(0.5, below ? 6.55 : 0.85, 12.3, 0.3, ChartText.Text(warn), 11, true, "9A5A00", true));
        }

        var y = below || string.IsNullOrEmpty(warn) ? 1 : 1.18;
        var height = string.IsNullOrEmpty(warn) ? 5.75 : 5.55;
        if (image is not null)
        {
            var width = Math.Min(12.3, height / image.Ratio);
            slide.Shapes.Add(new Picture(0.5 + (12.3 - width) / 2, y, width, width * image.Ratio));
            slide.Png = image.Png;
        }
        else
        {
            slide.Shapes.Add(new ChartFrame(0.5, y, 12.3, height));
            slide.Chart = spec;
        }

        slide.Shapes.Add(new TextBox(0.5, 6.9, 12.3, 0.35, ChartText.Text(footer), 10, false, "6B7889", true));
        return slide;
    }

    /// <summary><c>w()</c>: <c>Number(x || 0).toLocaleString("vi-VN")</c>.</summary>
    private static string Count(double x) => ViLocale.Number(x == 0 || double.IsNaN(x) ? 0 : x);

    private static string E(double inches) => JsNumber.ToString(JsNumber.Round(Emu * inches));

    private static string SlideXml(Slide slide, int number)
    {
        var sb = new StringBuilder(XmlHeader).Append(Crlf);
        sb.Append("<p:sld xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\" xmlns:r=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships\" xmlns:p=\"http://schemas.openxmlformats.org/presentationml/2006/main\">");
        sb.Append("<p:cSld name=\"Slide ").Append(number).Append("\">");
        if (slide.Background is { } background)
        {
            sb.Append("<p:bg><p:bgPr><a:solidFill><a:srgbClr val=\"").Append(background).Append("\"/></a:solidFill></p:bgPr></p:bg>");
        }

        sb.Append("<p:spTree><p:nvGrpSpPr><p:cNvPr id=\"1\" name=\"\"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x=\"0\" y=\"0\"/><a:ext cx=\"0\" cy=\"0\"/><a:chOff x=\"0\" y=\"0\"/><a:chExt cx=\"0\" cy=\"0\"/></a:xfrm></p:grpSpPr>");
        int texts = 0, pictures = 0, frames = 0, tables = 0;
        for (var i = 0; i < slide.Shapes.Count; i++)
        {
            var id = i + 2;
            var shape = slide.Shapes[i];
            var xfrm = $"<a:off x=\"{E(shape.X)}\" y=\"{E(shape.Y)}\"/><a:ext cx=\"{E(shape.W)}\" cy=\"{E(shape.H)}\"/>";
            switch (shape)
            {
                case TextBox t:
                    sb.Append("<p:sp><p:nvSpPr><p:cNvPr id=\"").Append(id).Append("\" name=\"Text ").Append(texts++).Append("\"></p:cNvPr><p:cNvSpPr/><p:nvPr></p:nvPr></p:nvSpPr>");
                    sb.Append("<p:spPr><a:xfrm>").Append(xfrm).Append("</a:xfrm><a:prstGeom prst=\"rect\"><a:avLst></a:avLst></a:prstGeom><a:noFill/><a:ln></a:ln></p:spPr>");
                    sb.Append("<p:txBody><a:bodyPr wrap=\"square\" rtlCol=\"0\" anchor=\"").Append(t.Top ? "t" : "ctr").Append("\"></a:bodyPr><a:lstStyle/>");
                    AppendParagraphs(sb, t);
                    sb.Append("</p:txBody></p:sp>");
                    break;
                case Rect r:
                    sb.Append("<p:sp><p:nvSpPr><p:cNvPr id=\"").Append(id).Append("\" name=\"Shape ").Append(texts++).Append("\"></p:cNvPr><p:cNvSpPr/><p:nvPr></p:nvPr></p:nvSpPr>");
                    sb.Append("<p:spPr><a:xfrm>").Append(xfrm).Append("</a:xfrm><a:prstGeom prst=\"rect\"><a:avLst></a:avLst></a:prstGeom>");
                    sb.Append("<a:solidFill><a:srgbClr val=\"").Append(r.Fill).Append("\"/></a:solidFill>");
                    sb.Append(r.Line is null
                        ? "<a:ln></a:ln></p:spPr></p:sp>"
                        : "<a:ln w=\"12700\"><a:solidFill><a:srgbClr val=\"" + r.Line + "\"/></a:solidFill><a:prstDash val=\"solid\"/></a:ln></p:spPr></p:sp>");
                    break;
                case Table table:
                    AppendTable(sb, table, number + 1, tables++);
                    break;
                case Picture:
                    sb.Append("<p:pic>  <p:nvPicPr><p:cNvPr id=\"").Append(id).Append("\" name=\"Image ").Append(pictures++).Append("\" descr=\"preencoded.png\">    </p:cNvPr>");
                    sb.Append("    <p:cNvPicPr><a:picLocks noChangeAspect=\"1\"/></p:cNvPicPr>    <p:nvPr></p:nvPr>  </p:nvPicPr>");
                    sb.Append("<p:blipFill><a:blip r:embed=\"rId1\"></a:blip>  <a:stretch><a:fillRect/></a:stretch></p:blipFill>");
                    sb.Append("<p:spPr> <a:xfrm>  <a:off x=\"").Append(E(shape.X)).Append("\" y=\"").Append(E(shape.Y)).Append("\"/>  <a:ext cx=\"").Append(E(shape.W)).Append("\" cy=\"").Append(E(shape.H)).Append("\"/> </a:xfrm>");
                    sb.Append(" <a:prstGeom prst=\"rect\"><a:avLst/></a:prstGeom></p:spPr></p:pic>");
                    break;
                case ChartFrame:
                    sb.Append("<p:graphicFrame> <p:nvGraphicFramePr>   <p:cNvPr id=\"").Append(id).Append("\" name=\"Chart ").Append(frames++).Append("\" descr=\"\"/>");
                    sb.Append("   <p:cNvGraphicFramePr/>   <p:nvPr></p:nvPr> </p:nvGraphicFramePr> <p:xfrm>").Append(xfrm).Append("</p:xfrm>");
                    sb.Append(" <a:graphic xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\">  <a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/chart\">");
                    sb.Append("   <c:chart r:id=\"rId1\" xmlns:c=\"http://schemas.openxmlformats.org/drawingml/2006/chart\"/>  </a:graphicData> </a:graphic></p:graphicFrame>");
                    break;
            }
        }

        sb.Append("</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>");
        return sb.ToString();
    }

    /// <summary>Đoạn văn của khung chữ như PptxGenJS: xuống dòng thành CRLF; có xuống dòng mà không kết thúc bằng xuống dòng thì
    /// mỗi dòng một đoạn; dòng rỗng chỉ có dấu kết đoạn.</summary>
    private static void AppendParagraphs(StringBuilder sb, TextBox t)
    {
        var text = LineBreak().Replace(t.Text, Crlf);
        var pieces = text.Contains(Crlf, StringComparison.Ordinal) && !text.EndsWith('\n') ? text.Split(Crlf) : [text];
        var lang = t.Lang ? "vi-VN" : "en-US";
        var size = JsNumber.ToString(JsNumber.Round(100 * t.Size));
        foreach (var piece in pieces)
        {
            sb.Append("<a:p><a:pPr indent=\"0\" marL=\"0\"><a:buNone/></a:pPr>");
            if (piece.Length > 0)
            {
                sb.Append("<a:r><a:rPr lang=\"").Append(lang).Append('"').Append(t.Lang ? " altLang=\"en-US\"" : "");
                sb.Append(" sz=\"").Append(size).Append('"').Append(t.Bold ? " b=\"1\"" : "").Append(" dirty=\"0\">");
                sb.Append("<a:solidFill><a:srgbClr val=\"").Append(t.Color).Append("\"/></a:solidFill>");
                AppendFont(sb, t.Font).Append("</a:rPr>");
                sb.Append("<a:t>").Append(PptxChart.O(piece)).Append("</a:t></a:r>");
            }

            sb.Append("<a:endParaRPr lang=\"").Append(lang).Append("\" sz=\"").Append(size).Append("\" dirty=\"0\"/></a:p>");
        }
    }

    private static StringBuilder AppendFont(StringBuilder sb, string font) =>
        sb.Append("<a:latin typeface=\"").Append(font).Append("\" pitchFamily=\"34\" charset=\"0\"/><a:ea typeface=\"").Append(font)
            .Append("\" pitchFamily=\"34\" charset=\"-122\"/><a:cs typeface=\"").Append(font).Append("\" pitchFamily=\"34\" charset=\"-120\"/>");

    /// <summary>
    /// Bảng như PptxGenJS 4.0.1: khung mã số <c>slideNum + 1</c>, chiều cao khung mặc định 1 inch, cột chia đều độ rộng, hàng
    /// cao 0 (PowerPoint tự giãn), lề ô mặc định, viền bốn cạnh theo thứ tự trái, phải, trên, dưới.
    /// </summary>
    private static void AppendTable(StringBuilder sb, Table t, int id, int index)
    {
        var columns = t.Rows.Count > 0 ? t.Rows[0].Count : 0;
        var width = JsNumber.Round(Emu * t.W);
        sb.Append("<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id=\"").Append(id).Append("\" name=\"Table ").Append(index).Append("\"/>");
        sb.Append("<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp=\"1\"/></p:cNvGraphicFramePr>  <p:nvPr><p:extLst><p:ext uri=\"{D42A27DB-BD31-4B8C-83A1-F6EECF244321}\"><p14:modId xmlns:p14=\"http://schemas.microsoft.com/office/powerpoint/2010/main\" val=\"1579011935\"/></p:ext></p:extLst></p:nvPr></p:nvGraphicFramePr>");
        sb.Append("<p:xfrm><a:off x=\"").Append(E(t.X)).Append("\" y=\"").Append(E(t.Y)).Append("\"/><a:ext cx=\"").Append(JsNumber.ToString(width)).Append("\" cy=\"").Append(E(1)).Append("\"/></p:xfrm>");
        sb.Append("<a:graphic><a:graphicData uri=\"http://schemas.openxmlformats.org/drawingml/2006/table\"><a:tbl><a:tblPr/><a:tblGrid>");
        var col = JsNumber.ToString(JsNumber.Round(width / columns));
        for (var c = 0; c < columns; c++)
        {
            sb.Append("<a:gridCol w=\"").Append(col).Append("\"/>");
        }

        sb.Append("</a:tblGrid>");
        var size = JsNumber.ToString(JsNumber.Round(100 * t.Size));
        var line = "<a:solidFill><a:srgbClr val=\"" + t.Border + "\"/></a:solidFill><a:prstDash val=\"solid\"/><a:round/><a:headEnd type=\"none\" w=\"med\" len=\"med\"/><a:tailEnd type=\"none\" w=\"med\" len=\"med\"/>";
        var lineWidth = JsNumber.ToString(JsNumber.Round(12700 * t.BorderPt));
        foreach (var row in t.Rows)
        {
            sb.Append("<a:tr h=\"0\">");
            foreach (var cell in row)
            {
                sb.Append("<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr indent=\"0\" marL=\"0\"><a:buNone/></a:pPr>");
                if (cell.Length > 0)
                {
                    sb.Append("<a:r><a:rPr lang=\"en-US\" sz=\"").Append(size).Append("\" dirty=\"0\"><a:solidFill><a:srgbClr val=\"").Append(t.Color).Append("\"/></a:solidFill>");
                    AppendFont(sb, t.Font).Append("</a:rPr><a:t>").Append(PptxChart.O(cell)).Append("</a:t></a:r>");
                }

                sb.Append("<a:endParaRPr lang=\"en-US\" sz=\"").Append(size).Append("\" dirty=\"0\"><a:latin typeface=\"").Append(t.Font)
                    .Append("\" charset=\"0\"/><a:ea typeface=\"").Append(t.Font).Append("\" charset=\"0\"/><a:cs typeface=\"").Append(t.Font)
                    .Append("\" charset=\"0\"/></a:endParaRPr></a:p></a:txBody>");
                sb.Append("<a:tcPr marL=\"91440\" marR=\"91440\" marT=\"45720\" marB=\"45720\">");
                foreach (var side in new[] { "lnL", "lnR", "lnT", "lnB" })
                {
                    sb.Append("<a:").Append(side).Append(" w=\"").Append(lineWidth).Append("\" cap=\"flat\" cmpd=\"sng\" algn=\"ctr\">").Append(line).Append("</a:").Append(side).Append('>');
                }

                sb.Append("<a:solidFill><a:srgbClr val=\"").Append(t.Fill).Append("\"/></a:solidFill>  </a:tcPr> </a:tc>");
            }

            sb.Append("</a:tr>");
        }

        sb.Append("      </a:tbl>    </a:graphicData>  </a:graphic></p:graphicFrame>");
    }

    private static string SlideRels(Slide slide, int number, int chart)
    {
        var sb = new StringBuilder(XmlHeader).Append(Crlf).Append($"<Relationships xmlns=\"{PackageRel}\">");
        var id = 1;
        if (slide.Png is not null)
        {
            sb.Append($"<Relationship Id=\"rId{id++}\" Type=\"{OfficeRel}/image\" Target=\"../media/image-{number}-1.png\"/>");
        }

        if (chart > 0)
        {
            sb.Append($"<Relationship Id=\"rId{id++}\" Type=\"{OfficeRel}/chart\" Target=\"/ppt/charts/chart{chart}.xml\"/>");
        }

        sb.Append($"<Relationship Id=\"rId{id++}\" Type=\"{OfficeRel}/slideLayout\" Target=\"../slideLayouts/slideLayout1.xml\"/>");
        sb.Append($"<Relationship Id=\"rId{id}\" Type=\"{OfficeRel}/notesSlide\" Target=\"../notesSlides/notesSlide{number}.xml\"/>");
        return sb.Append("</Relationships>").ToString();
    }

    private static string NotesRels(int number) =>
        XmlHeader + $"\n\t\t<Relationships xmlns=\"{PackageRel}\">"
        + $"\n\t\t\t<Relationship Id=\"rId1\" Type=\"{OfficeRel}/notesMaster\" Target=\"../notesMasters/notesMaster1.xml\"/>"
        + $"\n\t\t\t<Relationship Id=\"rId2\" Type=\"{OfficeRel}/slide\" Target=\"../slides/slide{number}.xml\"/>"
        + "\n\t\t</Relationships>";

    private static string ContentTypes(List<Slide> slides)
    {
        const string prefix = "application/vnd.openxmlformats-officedocument.";
        var sb = new StringBuilder(XmlHeader).Append(Crlf);
        sb.Append("<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">");
        sb.Append("<Default Extension=\"xml\" ContentType=\"application/xml\"/>");
        sb.Append("<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>");
        sb.Append("<Default Extension=\"jpeg\" ContentType=\"image/jpeg\"/><Default Extension=\"jpg\" ContentType=\"image/jpg\"/>");
        sb.Append("<Default Extension=\"svg\" ContentType=\"image/svg+xml\"/><Default Extension=\"png\" ContentType=\"image/png\"/>");
        sb.Append("<Default Extension=\"gif\" ContentType=\"image/gif\"/><Default Extension=\"m4v\" ContentType=\"video/mp4\"/>");
        sb.Append("<Default Extension=\"mp4\" ContentType=\"video/mp4\"/>");
        sb.Append($"<Default Extension=\"vml\" ContentType=\"{prefix}vmlDrawing\"/>");
        sb.Append($"<Default Extension=\"xlsx\" ContentType=\"{prefix}spreadsheetml.sheet\"/>");
        sb.Append($"<Override PartName=\"/ppt/presentation.xml\" ContentType=\"{prefix}presentationml.presentation.main+xml\"/>");
        sb.Append($"<Override PartName=\"/ppt/notesMasters/notesMaster1.xml\" ContentType=\"{prefix}presentationml.notesMaster+xml\"/>");
        var chart = 0;
        for (var i = 0; i < slides.Count; i++)
        {
            sb.Append($"<Override PartName=\"/ppt/slideMasters/slideMaster{i + 1}.xml\" ContentType=\"{prefix}presentationml.slideMaster+xml\"/>");
            sb.Append($"<Override PartName=\"/ppt/slides/slide{i + 1}.xml\" ContentType=\"{prefix}presentationml.slide+xml\"/>");
            if (slides[i].Chart is not null)
            {
                sb.Append($"<Override PartName=\"/ppt/charts/chart{++chart}.xml\" ContentType=\"{prefix}drawingml.chart+xml\"/>");
            }
        }

        sb.Append($"<Override PartName=\"/ppt/presProps.xml\" ContentType=\"{prefix}presentationml.presProps+xml\"/>");
        sb.Append($"<Override PartName=\"/ppt/viewProps.xml\" ContentType=\"{prefix}presentationml.viewProps+xml\"/>");
        sb.Append($"<Override PartName=\"/ppt/theme/theme1.xml\" ContentType=\"{prefix}theme+xml\"/>");
        sb.Append($"<Override PartName=\"/ppt/tableStyles.xml\" ContentType=\"{prefix}presentationml.tableStyles+xml\"/>");
        sb.Append($"<Override PartName=\"/ppt/slideLayouts/slideLayout1.xml\" ContentType=\"{prefix}presentationml.slideLayout+xml\"/>");
        for (var i = 0; i < slides.Count; i++)
        {
            sb.Append($"<Override PartName=\"/ppt/notesSlides/notesSlide{i + 1}.xml\" ContentType=\"{prefix}presentationml.notesSlide+xml\"/>");
        }

        sb.Append(" <Override PartName=\"/docProps/core.xml\" ContentType=\"application/vnd.openxmlformats-package.core-properties+xml\"/>");
        sb.Append($" <Override PartName=\"/docProps/app.xml\" ContentType=\"{prefix}extended-properties+xml\"/>");
        return sb.Append("</Types>").ToString();
    }

    private static string AppXml(int count)
    {
        var titles = string.Concat(Enumerable.Range(1, count).Select(i => $"<vt:lpstr>Slide {i}</vt:lpstr>"));
        return XmlHeader + Crlf
            + "<Properties xmlns=\"http://schemas.openxmlformats.org/officeDocument/2006/extended-properties\" xmlns:vt=\"http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes\">\n"
            + "\t<TotalTime>0</TotalTime>\n\t<Words>0</Words>\n\t<Application>Microsoft Office PowerPoint</Application>\n"
            + "\t<PresentationFormat>On-screen Show (16:9)</PresentationFormat>\n\t<Paragraphs>0</Paragraphs>\n"
            + $"\t<Slides>{count}</Slides>\n\t<Notes>{count}</Notes>\n\t<HiddenSlides>0</HiddenSlides>\n\t<MMClips>0</MMClips>\n\t<ScaleCrop>false</ScaleCrop>\n"
            + "\t<HeadingPairs>\n\t\t<vt:vector size=\"6\" baseType=\"variant\">\n"
            + "\t\t\t<vt:variant><vt:lpstr>Fonts Used</vt:lpstr></vt:variant>\n\t\t\t<vt:variant><vt:i4>2</vt:i4></vt:variant>\n"
            + "\t\t\t<vt:variant><vt:lpstr>Theme</vt:lpstr></vt:variant>\n\t\t\t<vt:variant><vt:i4>1</vt:i4></vt:variant>\n"
            + "\t\t\t<vt:variant><vt:lpstr>Slide Titles</vt:lpstr></vt:variant>\n"
            + $"\t\t\t<vt:variant><vt:i4>{count}</vt:i4></vt:variant>\n\t\t</vt:vector>\n\t</HeadingPairs>\n"
            + $"\t<TitlesOfParts>\n\t\t<vt:vector size=\"{count + 3}\" baseType=\"lpstr\">\n"
            + "\t\t\t<vt:lpstr>Arial</vt:lpstr>\n\t\t\t<vt:lpstr>Calibri</vt:lpstr>\n\t\t\t<vt:lpstr>Office Theme</vt:lpstr>\n"
            + $"\t\t\t{titles}\n\t\t</vt:vector>\n\t</TitlesOfParts>\n"
            + "\t<Company>PptxGenJS</Company>\n\t<LinksUpToDate>false</LinksUpToDate>\n\t<SharedDoc>false</SharedDoc>\n"
            + "\t<HyperlinksChanged>false</HyperlinksChanged>\n\t<AppVersion>16.0000</AppVersion>\n\t</Properties>";
    }

    private static string CoreXml(string title, double createdUtcMs)
    {
        var time = PptxChart.IsoTime(createdUtcMs, false);
        return XmlHeader
            + "\n\t<cp:coreProperties xmlns:cp=\"http://schemas.openxmlformats.org/package/2006/metadata/core-properties\" xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:dcterms=\"http://purl.org/dc/terms/\" xmlns:dcmitype=\"http://purl.org/dc/dcmitype/\" xmlns:xsi=\"http://www.w3.org/2001/XMLSchema-instance\">\n"
            + $"\t\t<dc:title>{PptxChart.O(title)}</dc:title>\n\t\t<dc:subject>PptxGenJS Presentation</dc:subject>\n"
            + "\t\t<dc:creator>PptxGenJS</dc:creator>\n\t\t<cp:lastModifiedBy>PptxGenJS</cp:lastModifiedBy>\n\t\t<cp:revision>1</cp:revision>\n"
            + $"\t\t<dcterms:created xsi:type=\"dcterms:W3CDTF\">{time}</dcterms:created>\n"
            + $"\t\t<dcterms:modified xsi:type=\"dcterms:W3CDTF\">{time}</dcterms:modified>\n\t</cp:coreProperties>";
    }

    private static string PresentationXml(int count)
    {
        var sb = new StringBuilder(Text("presentation-head.xml")).Append("<p:sldIdLst>");
        for (var i = 1; i <= count; i++)
        {
            sb.Append("<p:sldId id=\"").Append(255 + i).Append("\" r:id=\"rId").Append(i + 1).Append("\"/>");
        }

        sb.Append("</p:sldIdLst><p:notesMasterIdLst><p:notesMasterId r:id=\"rId").Append(count + 2).Append("\"/></p:notesMasterIdLst>");
        return sb.Append(Text("presentation-tail.xml")).ToString();
    }

    private static string PresentationRels(int count)
    {
        var sb = new StringBuilder(XmlHeader).Append(Crlf).Append($"<Relationships xmlns=\"{PackageRel}\">");
        sb.Append($"<Relationship Id=\"rId1\" Type=\"{OfficeRel}/slideMaster\" Target=\"slideMasters/slideMaster1.xml\"/>");
        for (var i = 1; i <= count; i++)
        {
            sb.Append($"<Relationship Id=\"rId{i + 1}\" Type=\"{OfficeRel}/slide\" Target=\"slides/slide{i}.xml\"/>");
        }

        sb.Append($"<Relationship Id=\"rId{count + 2}\" Type=\"{OfficeRel}/notesMaster\" Target=\"notesMasters/notesMaster1.xml\"/>");
        sb.Append($"<Relationship Id=\"rId{count + 3}\" Type=\"{OfficeRel}/presProps\" Target=\"presProps.xml\"/>");
        sb.Append($"<Relationship Id=\"rId{count + 4}\" Type=\"{OfficeRel}/viewProps\" Target=\"viewProps.xml\"/>");
        sb.Append($"<Relationship Id=\"rId{count + 5}\" Type=\"{OfficeRel}/theme\" Target=\"theme/theme1.xml\"/>");
        sb.Append($"<Relationship Id=\"rId{count + 6}\" Type=\"{OfficeRel}/tableStyles\" Target=\"tableStyles.xml\"/>");
        return sb.Append("</Relationships>").ToString();
    }

    /// <summary>Chủ đề mặc định của PptxGenJS: phông tiêu đề Calibri Light, phông nội dung Calibri.</summary>
    internal static string DefaultTheme()
    {
        var theme = Text("theme1.xml");
        const string aptos = "<a:latin typeface=\"Aptos\"/>";
        foreach (var (group, font) in new[]
        {
            ("<a:majorFont>", "<a:latin typeface=\"Calibri Light\" panose=\"020F0302020204030204\"/>"),
            ("<a:minorFont>", "<a:latin typeface=\"Calibri\" panose=\"020F0502020204030204\"/>"),
        })
        {
            var at = theme.IndexOf(group + aptos, StringComparison.Ordinal);
            if (at < 0)
            {
                throw new InvalidOperationException("Chủ đề của tệp trình chiếu không có phông Aptos ở " + group);
            }

            theme = theme[..(at + group.Length)] + font + theme[(at + group.Length + aptos.Length)..];
        }

        return theme;
    }

    /// <summary>Phần cố định của PptxGenJS (tài nguyên nhúng Pptx/Parts), từng byte.</summary>
    internal static byte[] Part(string name)
    {
        using var stream = typeof(SlideDeck).Assembly.GetManifestResourceStream("Head.Export.Pptx.Parts." + name)
            ?? throw new InvalidOperationException("Thiếu phần cố định của tệp trình chiếu: " + name);
        using var copy = new MemoryStream();
        stream.CopyTo(copy);
        return copy.ToArray();
    }

    internal static string Text(string name) => Encoding.UTF8.GetString(Part(name));

    [GeneratedRegex("\r*\n")]
    private static partial Regex LineBreak();
}

/// <summary>Một phần của tệp .pptx; tệp Excel nhúng kèm các phần của nó (để so khớp).</summary>
public sealed record DeckPart(string Path, byte[] Data, IReadOnlyList<(string Path, byte[] Data)>? Workbook = null);
