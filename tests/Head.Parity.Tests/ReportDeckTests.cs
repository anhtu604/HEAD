using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using System.Xml.Linq;
using Head.Engine.Tt05;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

// Trình chiếu báo cáo TT05 ba tuyến (4b): đọc lại tệp đã ghi, so tiêu đề, thẻ số, bảng, biểu đồ và sổ nhúng với cách tính thứ hai ở
// oracle/tt05-region.cjs.
public sealed class ReportDeckTests
{
    private static readonly XNamespace A = "http://schemas.openxmlformats.org/drawingml/2006/main", P = "http://schemas.openxmlformats.org/presentationml/2006/main",
        C = "http://schemas.openxmlformats.org/drawingml/2006/chart", X = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";

    public static TheoryData<string> Cases => ReportWorkbookTests.Cases;

    internal sealed record Chart(IReadOnlyList<string> Categories, IReadOnlyList<double?> Values, IReadOnlyList<string> Marks, IReadOnlyList<string> Suffixes, IReadOnlyList<IReadOnlyList<object?>> Sheet);
    internal sealed record Slide(string Title, IReadOnlyList<string> Texts, IReadOnlyList<IReadOnlyList<string>> Table, IReadOnlyList<Chart> Charts)
    {
        public string All => string.Join("\n", Texts);
    }

    internal static byte[] Deck(string id, Func<string, Tt05Period?, string?, Tt05Row, Tt05Row>? edit = null)
    {
        var (input, figures, heading, own) = ReportWorkbookTests.Parts(id, edit);
        return new ReportDeck(input, figures, heading, own).Render(ReportWorkbookTests.Created);
    }

    private static string Join(XElement parent) => string.Concat(parent.Descendants(A + "t").Select(t => t.Value));

    internal static IReadOnlyList<Slide> Read(byte[] bytes)
    {
        using var zip = new ZipArchive(new MemoryStream(bytes));
        XElement Xml(string name)
        {
            using var stream = zip.GetEntry(name)!.Open();
            return XDocument.Load(stream).Root!;
        }

        Dictionary<string, string> Links(string name) => Xml(name).Elements().ToDictionary(e => (string)e.Attribute("Id")!, e => ((string)e.Attribute("Target")!).Replace("..", "ppt", StringComparison.Ordinal));
        Chart Plot(string path)
        {
            var xml = Xml(path);
            var links = Links(path.Replace("charts/", "charts/_rels/", StringComparison.Ordinal) + ".rels");
            var ser = Assert.Single(xml.Descendants(C + "ser"));
            var n = (int)ser.Element(C + "val")!.Descendants(C + "ptCount").Single().Attribute("val")!;
            var values = new double?[n];
            foreach (var pt in ser.Element(C + "val")!.Descendants(C + "pt")) values[(int)pt.Attribute("idx")!] = double.Parse(pt.Value, CultureInfo.InvariantCulture);
            var suffixes = Enumerable.Repeat("", n).ToArray();
            foreach (var label in ser.Descendants(C + "dLbl")) suffixes[(int)label.Element(C + "idx")!.Attribute("val")!] = ((string)label.Element(C + "numFmt")!.Attribute("formatCode")!).Replace("0.0%", "", StringComparison.Ordinal).Trim('"');
            var external = (string)xml.Element(C + "externalData")!.Attribute(XName.Get("id", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"))!;
            using var book = new ZipArchive(zip.GetEntry(links[external])!.Open());
            XElement Part(string name)
            {
                using var stream = book.GetEntry(name)!.Open();
                return XDocument.Load(stream).Root!;
            }

            var shared = book.GetEntry("xl/sharedStrings.xml") is null ? [] : Part("xl/sharedStrings.xml").Elements(X + "si").Select(e => e.Value).ToList();
            object? Value(XElement c) => !c.HasElements ? null : c.Element(X + "is") is { } text ? text.Value
                : (string?)c.Attribute("t") is { } kind ? kind == "s" ? shared[(int)c.Element(X + "v")!] : c.Element(X + "v")!.Value : double.Parse(c.Element(X + "v")!.Value, CultureInfo.InvariantCulture);
            var sheet = Part("xl/worksheets/sheet1.xml").Descendants(X + "row").Select(r => (IReadOnlyList<object?>)[.. r.Elements(X + "c").Select(Value)]).ToList();
            var marks = links.Values.FirstOrDefault(l => l.Contains("drawing", StringComparison.Ordinal)) is { } d ? Xml(d).Descendants(A + "p").Select(Join).Where(t => t.Length > 0).ToList() : [];
            return new([.. ser.Element(C + "cat")!.Descendants(C + "pt").Select(v => v.Value)], values, marks, suffixes, sheet);
        }

        return [.. Enumerable.Range(1, zip.Entries.Count(e => e.FullName.StartsWith("ppt/slides/slide", StringComparison.Ordinal))).Select(i =>
        {
            var xml = Xml($"ppt/slides/slide{i}.xml");
            var links = Links($"ppt/slides/_rels/slide{i}.xml.rels");
            var title = Join(xml.Descendants(P + "sp").Single(s => (string?)s.Descendants(P + "ph").FirstOrDefault()?.Attribute("type") == "title"));
            return new Slide(title, [.. xml.Descendants(A + "p").Select(Join)], [.. xml.Descendants(A + "tr").Skip(1).Select(r => (IReadOnlyList<string>)[.. r.Elements(A + "tc").Select(Join)])],
                [.. xml.Descendants(C + "chart").Select(c => Plot(links[(string)c.Attributes().Single(a => a.Name.LocalName == "id")]))]);
        })];
    }

    private static List<List<string>> Rows(JsonElement e) => [.. e.EnumerateArray().Select(r => r.EnumerateArray().Select(c => c.GetString()!).ToList())];

    [Theory]
    [MemberData(nameof(Cases))]
    public void EverySlideMatchesTheSecondCalculation(string id)
    {
        var bytes = Deck(id);
        if (Environment.GetEnvironmentVariable("HEAD_PREVIEW_DIR") is { } dir) File.WriteAllBytes(Path.Combine(dir, id + ".pptx"), bytes);
        Assert.Equal("", string.Join("\n", Schema.Errors(bytes)));
        var (slides, wanted) = (Read(bytes), RegionWordTests.Expected.GetProperty("cases").GetProperty(id).GetProperty("deck").EnumerateArray().ToList());
        Assert.StartsWith(wanted[0].GetProperty("title").GetString()!, slides[0].Title, StringComparison.Ordinal);
        Assert.Equal(wanted.Skip(1).Select(w => w.GetProperty("title").GetString()), slides.Skip(1).Select(s => s.Title));
        if (id is "thieuCuoi" or "trungUongThieuCuoi" or "tinhThieuCuoi") Assert.All(slides.Take(6), s => Assert.True(!s.All.Contains("14/09/2026", StringComparison.Ordinal) && s.All.Contains("chưa có quý III/2026", StringComparison.Ordinal)));
        for (var i = 0; i < slides.Count; i++)
        {
            var (s, w) = (slides[i], wanted[i]);
            Assert.DoesNotMatch("NaN|\\(\\)|  |;;|\\.\\.|: \\.|∞", s.All);
            if (w.TryGetProperty("cards", out var cards))
                Assert.Equal(cards.EnumerateArray().SelectMany(c => c.EnumerateArray().Select(x => x.GetString()).OfType<string>()), s.Texts.Skip(2).Where(t => t == "Chưa có số" || t.EndsWith("so cùng kỳ", StringComparison.Ordinal) || char.IsAsciiDigit(t[0]) && !t.Contains(' ')).SkipLast(1));
            if (w.TryGetProperty("table", out var table)) Assert.Equal(Rows(table), s.Table);
            if (w.TryGetProperty("goals", out var goals)) Assert.Equal(Rows(goals), s.Table.Select(r => r.Skip(1).Take(3)));
            if (w.TryGetProperty("counts", out var counts))
            {
                var got = s.Table.Select(r => r.Take(3).ToList()).ToList();
                Assert.Equal(Rows(counts).OrderBy(r => string.Join('|', r), StringComparer.Ordinal), got.OrderBy(r => string.Join('|', r), StringComparer.Ordinal));
                var order = got.Where(r => r[0] != "Số cả tỉnh").Select(r => (Fix: int.Parse(r[1], CultureInfo.InvariantCulture), Review: int.Parse(r[2], CultureInfo.InvariantCulture))).ToList();
                Assert.Equal(order.OrderByDescending(x => x.Fix).ThenByDescending(x => x.Review), order);
                Assert.All(s.Table, r => Assert.Equal(r[1] == "0" && r[2] == "0", r[3].Length == 0));
                var lacking = w.GetProperty("lacking").EnumerateArray().Select(x => x.GetString()!).ToList();
                if (lacking.Count is > 0 and <= 12 && s.Table.Count > 0 && got[0][0] != "Số cả tỉnh") Assert.All(lacking, p => Assert.Contains($"{p}: thiếu quý", s.All, StringComparison.Ordinal));
                if (lacking.Count > 0) Assert.Contains("Chưa đủ báo cáo quý", s.All, StringComparison.Ordinal);
            }

            if (w.TryGetProperty("skipped", out var skipped))
                foreach (var x in skipped.EnumerateArray().Select(x => x.EnumerateArray().Select(y => y.GetString()!).ToList()))
                    if (!s.All.Contains("Tên tỉnh và lý do", StringComparison.Ordinal)) Assert.Contains(x[0] + (x[1].Length > 0 ? " " + x[1] : ""), s.All, StringComparison.Ordinal);
            if (w.TryGetProperty("used", out var used) && used.GetString() is { } note) Assert.Contains(note, s.All, StringComparison.Ordinal);
            if (w.TryGetProperty("missing", out var missing))
                Assert.Contains(string.Join(", ", missing.EnumerateArray().Select(q => q.GetString())) is { Length: > 0 } q ? "Chưa có số quý " + q[..1] : "Chưa vẽ được biểu đồ", s.All, StringComparison.Ordinal);

            var charts = w.TryGetProperty("charts", out var list) ? list.EnumerateArray().ToList() : [];
            Assert.Equal(charts.Count, s.Charts.Count);
            foreach (var (want, got) in charts.Zip(s.Charts))
            {
                Assert.Equal(want.GetProperty("categories").EnumerateArray().Select(c => c.GetString()!), got.Categories);
                Assert.Equal(want.GetProperty("values").EnumerateArray().Select(v => v.ValueKind == JsonValueKind.Null ? (double?)null : v.GetDouble()), got.Values);
                Assert.Equal(want.GetProperty("marks").EnumerateArray().Select(m => m.GetString()!).Order(StringComparer.Ordinal), got.Marks.Order(StringComparer.Ordinal));
                if (want.TryGetProperty("suffixes", out var suffixes)) Assert.Equal(suffixes.EnumerateArray().Select(m => m.GetString()!), got.Suffixes);
                // Sổ nhúng mở bằng "Sửa dữ liệu" phải đúng số của hình.
                Assert.Equal(got.Categories, got.Sheet.Skip(1).Select(r => r[0]));
                Assert.Equal(got.Values, got.Sheet.Skip(1).Select(r => r.Count > 1 ? (double?)r[1] : null));
            }

            // Có dấu thì phải có câu giải thích dấu.
            var numbers = string.Join('\n', s.Table.SelectMany(r => r).Concat(s.Charts.SelectMany(c => c.Suffixes.Concat(c.Marks)))) + string.Join('\n', s.Texts.Where(t => t.Length < 14));
            if (numbers.Contains('*', StringComparison.Ordinal)) Assert.Contains("(*)", s.All, StringComparison.Ordinal);
            if (numbers.Contains('†', StringComparison.Ordinal)) Assert.Contains("(†)", s.All, StringComparison.Ordinal);
        }
    }

    /// <summary>Tiêu đề so quý III năm nay với quý III năm trước trên đúng số đã vẽ: tăng, giảm, không đổi.</summary>
    [Theory]
    [InlineData(1, 1, "PrEP và Methadone đều tăng so với quý III/2025")]
    [InlineData(-1, -1, "PrEP và Methadone đều giảm so với quý III/2025")]
    [InlineData(1, -1, "PrEP tăng, Methadone giảm so với quý III/2025")]
    [InlineData(-1, 0, "PrEP giảm, Methadone không đổi so với quý III/2025")]
    [InlineData(0, 0, "PrEP và Methadone không đổi so với quý III/2025")]
    public void TrendTitlesFollowTheNumbers(int prep, int methadone, string title)
    {
        var slides = Read(Deck("tinh", (sheet, at, province, row) =>
        {
            if (sheet is not ("Bảng 8" or "Bảng 3" or "Bảng 4") || province?.EndsWith("Nghệ An", StringComparison.Ordinal) != true || at is not { } q) return row;
            var numbers = row.Numbers.ToArray();
            // Quý ở giữa cao hơn hẳn: tiêu đề chỉ so hai đầu.
            double Of(int trend) => q == new Tt05Period(2025, 3) ? 1000 : q == new Tt05Period(2026, 3) ? 1000 + trend : 5000;
            if (sheet == "Bảng 8") numbers[15] = Of(prep);
            else if (sheet == "Bảng 3") numbers[3] = Of(methadone);
            else numbers[65] = Of(prep);
            return row with { Numbers = numbers };
        }));
        Assert.Equal(title, slides[3].Title);
        Assert.Equal($"Người đang điều trị ARV {(prep > 0 ? "tăng" : prep < 0 ? "giảm" : "không đổi")} so với quý III/2025", slides[4].Title);
    }

    /// <summary>94,99% hiện là 95,0% nhưng chưa đạt mục tiêu.</summary>
    [Theory]
    [InlineData(9499, "0/3 mục tiêu đạt 95%")]
    [InlineData(9500, "1/3 mục tiêu đạt 95%")]
    public void ReachingTheGoalIsNotDecidedByTheRoundedNumber(int low, string title)
    {
        var slides = Read(Deck("tinh", (sheet, at, province, row) =>
        {
            if (sheet != "Bảng 4" || province?.EndsWith("Nghệ An", StringComparison.Ordinal) != true || at?.Year != 2026) return row;
            var numbers = row.Numbers.ToArray();
            (numbers[72], numbers[86], numbers[79], numbers[93]) = at.Value.Quarter == 3 ? (10000, 0, low, 0) : (0, 0, 0, 0);
            return row with { Numbers = numbers };
        }));
        Assert.Equal((title, "95,0%"), (slides[2].Title, slides[2].Table[2][3]));
    }

    /// <summary>Chữ nào cũng nằm gọn trong trang: không ghi chú nào dài quá chỗ dành cho nó.</summary>
    [Theory]
    [MemberData(nameof(Cases))]
    public void NotesFitTheSlide(string id)
    {
        var (input, figures, heading, own) = ReportWorkbookTests.Parts(id);
        foreach (var page in new ReportDeck(input, figures, heading, own).Pages())
        {
            foreach (var t in page.Items.OfType<DeckText>()) Assert.True(t.Lines.Sum(l => Math.Ceiling(l.Length * t.Size * 0.0058 / t.W)) * t.Size * 0.0175 <= t.H + 0.1, $"{page.Title}: {t.Y} {string.Join(" | ", t.Lines.Select(l => l.Length))}");
            // Chữ nằm dưới bảng thì phải bắt đầu sau khi bảng kết thúc, kể cả khi dòng dài làm bảng cao thêm.
            foreach (var table in page.Items.OfType<DeckTable>()) Assert.All(page.Items.OfType<DeckText>().Where(t => t.Y > table.Y), t => Assert.True(t.Y >= table.Y + table.H, page.Title));
            Assert.All(page.Items, i => Assert.True(i.Y + i.H <= 6.9 && i.X + i.W <= 12.7, $"{page.Title}: {i.GetType().Name}"));
        }
    }
}
