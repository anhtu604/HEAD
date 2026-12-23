using System.Xml.Linq;
using Head.Export.Nd30;
using static Head.Export.Nd30.Nd30Word;

namespace Head.Export.Tt05;

/// <summary>Một bản Word tuyến tỉnh. Số thứ tự và các sổ nhúng chỉ thuộc lần xuất này.</summary>
public sealed class ProvinceWord
{
    private readonly List<string> parts = [];
    private readonly List<WordChart> charts = [];
    private int tables;

    public void Header(string province, string period) =>
        parts.AddRange(HeaderParts(["SỞ Y TẾ " + province.ToUpperInvariant()], ["TRUNG TÂM KIỂM SOÁT", "BỆNH TẬT"],
            "Số:       /BC-KSBT", $"{province}, ngày     tháng     năm     ",
            $"Công tác phòng, chống HIV/AIDS tỉnh {province} · {period}", 22, 22));

    public void Page(string heading) => parts.Add(Heading(heading).Replace("<w:keepNext/>", "<w:keepNext/><w:pageBreakBefore/>", StringComparison.Ordinal));
    public void H(string text) => parts.Add(SubHeading(text));
    public void Text(string text) => parts.Add(P(Run(text, 24), new ParaStyle(After: 65, Line: 248)));
    public void Note(string text) => parts.Add(P(Run(text, 21, italic: true), new ParaStyle(Before: 40, After: 75, Line: 240)));
    public void Space(int lines = 2) => parts.Add(BlankBox(lines));

    public void Comment(string text)
    {
        Text(text);
        Space();
    }

    private void Caption(string text) => parts.Add(P(Run(text, 23, bold: true), new ParaStyle("center", 100, 65, 240, true)));

    public void Grid(string title, string source, int[] weights, string[] header, IEnumerable<string[]> rows)
    {
        Caption($"Bảng {++tables}. {title}");
        int[] widths = [.. weights.Select(w => 9070 * w / weights.Sum())];
        string Row(string[] cells, bool head)
        {
            if (cells.Length != widths.Length) throw new ArgumentException(title, nameof(cells));
            return Tr(cells.Select((v, i) => Cell(P(Run(v, 21, head || cells[0].StartsWith("Tổng", StringComparison.Ordinal)),
                new ParaStyle(head ? "center" : i == 0 || v.Any(char.IsLetter) ? "left" : "right", 0, 0, 240)),
                widths[i], head ? "DDEAF1" : null)), head);
        }

        parts.Add(Table(widths, rows.Select(r => Row(r, false)).Prepend(Row(header, true)), cellPadV: 52, cellPadH: 64));
        Note(source);
    }

    public void Chart(string title, string source, string kind, string[] categories, ChartSeries[] series,
        bool percent = false, double cm = 6.4)
    {
        if (series.Any(s => s.Data.Count != categories.Length))
            throw new ArgumentException("Số điểm không khớp số nhóm.", nameof(series));
        var available = series.Where(s => s.Data.Any(double.IsFinite)).ToArray();
        if (available.Length == 0) return;
        var keep = Enumerable.Range(0, categories.Length).Where(i => available.Any(s => double.IsFinite(s.Data[i]))).ToArray();
        if (keep.Length == 0) return;
        if (kind == "column-line")
        {
            if (!available.Contains(series[^1])) kind = "column";
            else if (available.Length == 1) { kind = "line"; percent = true; }
        }
        var spec = new ChartSpec(title, kind, "Nhóm / kỳ", [.. keep.Select(i => categories[i])],
            [.. available.Select(s => s with { Data = [.. keep.Select(i => s.Data[i])] })], percent);
        var id = "rId" + (charts.Count + 4);
        charts.Add(new(id, spec));
        Caption($"Biểu đồ {charts.Count}. {title}");
        var width = kind == "pie" ? Math.Min(5700000, cm * 540000) : 5700000;
        parts.Add(ChartParagraph(id, charts.Count, title, width, cm * 360000)
            .Replace("<w:pPr>", "<w:pPr><w:keepNext/>", StringComparison.Ordinal));
        Note(source);
    }

    public byte[] Build(string title, double utcMs)
    {
        // Thứ tự thuộc tính bảng theo CT_TblPr và CT_TblCellMar. Không thay XML của NĐ30.
        XNamespace w = NsW;
        var doc = XDocument.Parse(Document(parts, charts.Count > 0));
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
