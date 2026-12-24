using System.Globalization;
using System.Xml.Linq;
using Head.Domain.Js;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using static Head.Export.Nd30.Nd30Word;

namespace Head.Export.Tt05;

/// <summary>Một bản Word công tác phòng, chống HIV/AIDS, dùng chung cho tuyến Tỉnh, Viện và Trung ương. Số thứ tự và các sổ nhúng chỉ thuộc lần xuất này.</summary>
public sealed class ProvinceWord
{
    private readonly List<string> parts = [];
    private readonly List<WordChart> charts = [];
    private int tables;

    /// <summary>Bề rộng vùng in của mục đang viết (dxa).</summary>
    private int width = Upright;
    private bool turned, fresh;
    private const int Upright = 9070, Sideways = 15278;

    /// <param name="place">"tỉnh" hoặc "thành phố".</param>
    public void Header(string place, string province, string period) =>
        parts.AddRange(HeaderParts(["SỞ Y TẾ " + province.ToUpperInvariant()], ["TRUNG TÂM KIỂM SOÁT", "BỆNH TẬT"],
            "Số:       /BC-KSBT", $"{province}, ngày     tháng     năm     ",
            $"Công tác phòng, chống HIV/AIDS {place} {province} · {period}", 22, 22));

    /// <summary>Thể thức của xã, Viện và Cục. Ngày ký để trống cả năm: báo cáo kỳ này có thể ký vào năm sau.</summary>
    public void Header(string[] parent, string[] unit, string number, string place, string subject) =>
        parts.AddRange(HeaderParts(parent, unit, number, $"{place}, ngày     tháng     năm     ", subject, 22, 22));

    public void Signature(string title) => parts.AddRange(SignatureParts(["- ………;", "- Lưu: VT."], title));

    /// <summary>Hết phần trang dọc hoặc trang ngang đang viết; phần sau sang trang mới, đổi hướng giấy.</summary>
    public void Turn()
    {
        parts.Add($"""<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>{Section(first: !turned)}</w:pPr></w:p>""");
        (width, turned) = (width == Upright ? Sideways : Upright, true);
    }

    private string Section(bool first) => width == Upright
        ? first ? SectPr : SectPr.Replace("<w:titlePg/>", "", StringComparison.Ordinal).Replace("<w:headerReference w:type=\"first\" r:id=\"rId3\"/>", "", StringComparison.Ordinal)
        : """<w:sectPr><w:headerReference w:type="default" r:id="rId2"/><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="1020" w:right="780" w:bottom="600" w:left="780" w:header="480" w:footer="400" w:gutter="0"/></w:sectPr>""";

    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    /// <summary>Làm tròn như màn hình (<c>toLocaleString</c>): theo dạng thập phân ngắn nhất của số, nửa thì tròn xa số 0.</summary>
    public static decimal Round(double x, int digits) =>
        Math.Round(decimal.Parse(JsNumber.ToString(x), NumberStyles.Float, CultureInfo.InvariantCulture), digits, MidpointRounding.AwayFromZero);

    /// <summary>"28,8%" từ 23 và 80 (QĐ-T68); trống khi chưa có số hoặc mẫu số bằng 0.</summary>
    public static string Percent(double? num, double? den) => Tt05Round.Percent(num, den)?.ToString("N1", Vi) is { } text ? text + "%" : "";

    /// <summary>Số tiền (đồng) theo triệu đồng, tối đa một chữ số thập phân. Số nhỏ hơn 0,1 triệu giữ nguyên đồng và ghi đơn vị.</summary>
    public static string Millions(double? dong) => dong switch
    {
        null => "",
        > 0 and < 100_000 => dong.Value.ToString("N0", Vi) + " đồng",
        _ => Round(dong.Value / 1_000_000, 1).ToString("#,##0.#", Vi)
    };

    /// <summary>Câu có "trong đó": số con lớn hơn số mẹ thì nêu hai số riêng và nhắc xem lại.</summary>
    public static string PartOf(double? part, double? whole, string nested, string apart) =>
        part > whole ? apart + " Hai số này cần xem lại." : nested;

    /// <summary>Số chênh giữa tổng các cơ sở và dòng tỉnh; null khi bằng nhau hoặc không so được.</summary>
    public static string? Gap(string name, double? province, IEnumerable<double?> facilities)
    {
        var known = facilities.Where(v => v.HasValue).ToList();
        return province is not { } p || known.Count == 0 || known.Sum() is not { } sum || sum == p ? null
            : $"{name}: tổng các cơ sở là {sum.ToString("N0", Vi)}, dòng tỉnh là {p.ToString("N0", Vi)}, chênh {Math.Abs(sum - p).ToString("N0", Vi)}";
    }

    public void Page(string heading) => parts.Add(Heading(heading).Replace("<w:keepNext/>", "<w:keepNext/><w:pageBreakBefore/>", StringComparison.Ordinal));
    /// <summary>Tên mục lớn, không sang trang mới.</summary>
    public void Part(string heading) => parts.Add(Heading(heading));
    public void H(string text) => parts.Add(SubHeading(text));
    // Dòng chữ luôn đi cùng ô viết hoặc dòng kế tiếp, không nằm lẻ ở cuối trang.
    public void Text(string text) => parts.Add(P(Run(text, 24), new ParaStyle(After: 65, Line: 248, KeepNext: true)));
    public void Note(string text, int size = 21) => parts.Add(P(Run(text, size, italic: true), new ParaStyle(Before: 40, After: 75, Line: 240)));
    public void Space(int lines = 2) => parts.Add(BlankBox(lines));

    public void Comment(string text)
    {
        Text(text);
        Space();
    }

    /// <summary>Câu nằm trong khung, thay cho biểu đồ hoặc bảng chưa có số.</summary>
    public void Box(string text) => parts.Add(Table([width], [Tr([Cell(P(Run(text, 23), new ParaStyle(After: 0, Line: 260)), width)])], cellPadV: 90, cellPadH: 120));

    /// <summary>Bảng hoặc biểu đồ viết tiếp theo sang trang mới.</summary>
    public void Break() => fresh = true;

    private void Caption(string text)
    {
        var xml = P(Run(text, 23, bold: true), new ParaStyle("center", 100, 65, 240, true));
        parts.Add(fresh ? xml.Replace("<w:keepNext/>", "<w:keepNext/><w:pageBreakBefore/>", StringComparison.Ordinal) : xml);
        fresh = false;
    }

    /// <param name="years">Dòng tiêu đề trên: mỗi năm gộp số cột đã ghi; cột đầu gộp dọc hai dòng. Khi có, <paramref name="header"/> là dòng dưới.</param>
    /// <param name="look">Cỡ chữ và dòng in đậm; mặc định như báo cáo tuyến Tỉnh. Dòng chỉ có một ô là tên nhóm, chiếm cả bề ngang.</param>
    public void Grid(string title, string source, int[] weights, string[] header, IEnumerable<string[]> rows, (string Text, int Span)[]? years = null, GridLook? look = null)
    {
        var custom = look is not null;
        look ??= new();
        Caption($"Bảng {++tables}. {title}");
        int[] widths = [.. weights.Select(w => width * w / weights.Sum())];
        const string fill = "DDEAF1";
        var body = rows.ToList();
        // Bảng ngắn không bị cắt đôi khi bỏ ngắt trang cứng.
        var together = look.Together ?? body.Count <= 14;
        ParaStyle Style(string align, bool keep) => new(align, 0, 0, 240, keep);
        // Ô trống không có chữ thì chiều cao dòng theo cỡ chữ mặc định; ghi cỡ chữ cho dấu đoạn để dòng không cao hơn các dòng khác.
        string Small(string v, string p) => v.Length > 0 || !custom ? p
            : p.Replace("</w:pPr>", $"""<w:rPr><w:sz w:val="{look.Size}"/></w:rPr></w:pPr>""", StringComparison.Ordinal);
        string Row(string[] cells, bool head, bool keep)
        {
            if (cells.Length == 1 && !head) return Tr([Cell(P(Run(cells[0], look.Size, true), Style("left", keep)), widths.Sum(), "F3F7FA", colSpan: widths.Length)]);
            var strong = cells[0].StartsWith("Tổng", StringComparison.Ordinal) || look.Total is { } total && cells[0] == total;
            if (cells.Length != widths.Length) throw new ArgumentException(title, nameof(cells));
            return Tr(cells.Select((v, i) => Cell(Small(v, P(Run(v, look.Size, head || strong),
                Style(head ? "center" : i == 0 || v.Any(char.IsLetter) ? "left" : "right", keep))),
                widths[i], head ? fill : strong && look.Total is not null ? "F3F7FA" : null)), head);
        }

        List<string> xml = [];
        if (years is null) xml.Add(Row(header, true, true));
        else
        {
            if (years.Sum(y => y.Span) + 1 != widths.Length) throw new ArgumentException(title, nameof(years));
            var at = 1;
            string Merge(string text, string mark) => Cell(P(Run(text, 21, true), Style("center", true)), widths[0], fill)
                .Replace("<w:shd ", mark + "<w:shd ", StringComparison.Ordinal);
            List<string> top = [Merge(header[0], """<w:vMerge w:val="restart"/>""")];
            foreach (var (text, span) in years)
            {
                top.Add(Cell(P(Run(text, 21, true), Style("center", true)), widths.Skip(at).Take(span).Sum(), fill, colSpan: span));
                at += span;
            }

            xml.Add(Tr(top, true));
            xml.Add(Tr(header.Skip(1).Select((v, i) => Cell(P(Run(v, 19, true), Style("center", true)), widths[i + 1], fill))
                .Prepend(Merge("", "<w:vMerge/>")), true));
        }

        xml.AddRange(body.Select(r => Row(r, false, together)));
        parts.Add(Table(widths, xml, cellPadV: look.Pad, cellPadH: years is null ? 64 : 40));
        if (source.Length > 0) Note(source, look.Note);
    }

    /// <summary>Không vẽ và trả về false khi không có số nào.</summary>
    public bool Chart(string title, string source, string kind, string[] categories, ChartSeries[] series,
        bool percent = false, double cm = 6.4, int rates = 1, IReadOnlyList<ChartMark>? marks = null, IReadOnlyList<string>? suffixes = null)
    {
        if (series.Any(s => s.Data.Count != categories.Length))
            throw new ArgumentException("Số điểm không khớp số nhóm.", nameof(series));
        var available = series.Where(s => s.Data.Any(double.IsFinite)).ToArray();
        if (available.Length == 0) return false;
        var keep = Enumerable.Range(0, categories.Length).Where(i => kind == "bar" || available.Any(s => double.IsFinite(s.Data[i]))).ToArray();
        if (keep.Length == 0) return false;
        if (kind == "column-line")
        {
            var bars = available.Count(s => Array.IndexOf(series, s) < series.Length - rates);
            rates = available.Length - bars;
            if (rates == 0) kind = "column";
            else if (bars == 0) { kind = "line"; percent = true; }
        }
        var spec = new ChartSpec(title, kind, "Nhóm / kỳ", [.. keep.Select(i => categories[i])],
            [.. available.Select(s => s with { Data = [.. keep.Select(i => s.Data[i])] })], percent, RateLines: Math.Max(1, rates),
            Marks: marks, LabelSuffixes: suffixes is null ? null : [.. keep.Select(i => suffixes[i])]);
        var id = "rId" + (charts.Count + 4);
        charts.Add(new(id, spec));
        Caption($"Biểu đồ {charts.Count}. {title}");
        var across = kind == "pie" ? Math.Min(5700000, cm * 540000) : 5700000;
        parts.Add(ChartParagraph(id, charts.Count, title, across, cm * 360000)
            .Replace("<w:pPr>", "<w:pPr><w:keepNext/>", StringComparison.Ordinal));
        if (source.Length > 0) Note(source);
        return true;
    }

    public byte[] Build(string title, double utcMs)
    {
        // Thứ tự thuộc tính bảng theo CT_TblPr và CT_TblCellMar. Không thay XML của NĐ30.
        XNamespace w = NsW;
        var xml = Document(parts, charts.Count > 0);
        if (turned) xml = string.Concat(xml.AsSpan(0, xml.LastIndexOf(SectPr, StringComparison.Ordinal)), Section(first: false), "</w:body></w:document>");
        var doc = XDocument.Parse(xml);
        foreach (var table in doc.Descendants(w + "tblPr"))
        {
            var borders = table.Element(w + "tblBorders")!;
            borders.Remove();
            table.Element(w + "tblLayout")!.AddBeforeSelf(borders);
            var margins = table.Element(w + "tblCellMar")!;
            var left = margins.Element(w + "left")!;
            left.Remove();
            margins.Element(w + "bottom")!.AddBeforeSelf(left);
        }
        return PackDocx(doc.ToString(SaveOptions.DisableFormatting), title, "HEAD", utcMs, charts);
    }
}

/// <summary>Cách trình bày một bảng.</summary>
/// <param name="Total">Tên dòng tổng, in đậm và có nền; null thì chỉ in đậm dòng bắt đầu bằng "Tổng".</param>
/// <param name="Together">Giữ cả bảng trên một trang; null thì tự chọn theo số dòng.</param>
public sealed record GridLook(int Size = 21, int Pad = 52, int Note = 21, string? Total = null, bool? Together = null);
