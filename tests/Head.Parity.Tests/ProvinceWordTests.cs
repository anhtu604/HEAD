using System.Globalization;
using System.IO.Compression;
using System.Xml.Linq;
using Head.Domain.Js;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

// Bản duyệt 3A, chỉ dùng dữ liệu giả. Chưa nối lệnh xuất hoặc kho chỉ tiêu.
public sealed partial class ProvinceWordTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Preview(bool full)
    {
        var bytes = new Sample(full).Render();
        using var zip = new ZipArchive(new MemoryStream(bytes));
        XDocument Read(ZipArchiveEntry e)
        {
            using var stream = e.Open();
            return XDocument.Load(stream);
        }
        var doc = Read(zip.GetEntry("word/document.xml")!);
        XNamespace w = Nd30Word.NsW, c = Nd30Word.NsC;
        var text = string.Join(" ", doc.Descendants(w + "t").Select(t => t.Value));
        Assert.Contains("3.3. Báo cáo", text);
        Assert.Contains("V. Các tồn tại", text);
        Assert.DoesNotContain("N/A", text);
        Assert.Equal(full, text.Contains("Khảo sát giả", StringComparison.Ordinal));
        var goals = doc.Descendants(w + "tbl").Single(t => t.Value.Contains("So với mục tiêu", StringComparison.Ordinal));
        var results = goals.Elements(w + "tr").Skip(1).First().Elements(w + "tc").Select(cell => cell.Value).ToArray();
        Assert.Equal(full ? "2.649 / 2.960" : "", results[1]);
        Assert.Equal(full ? "2.281 / 2.649" : "", results[2]);
        Assert.Equal("1.348 / 1.366", results[3]);
        var charts = zip.Entries.Where(e => e.FullName.StartsWith("word/charts/chart", StringComparison.Ordinal)).ToArray();
        Assert.Equal(doc.Descendants(c + "chart").Count(), charts.Length);
        Assert.Contains(charts, e => Read(e).Descendants(c + "valAx").Count() == 2);
        Assert.Contains(charts, e => Read(e).Descendants(c + "pieChart").Any());
        for (var i = 0; i < charts.Length; i++)
        {
            using var book = new ZipArchive(zip.GetEntry($"word/embeddings/Microsoft_Excel_Worksheet{i + 1}.xlsx")!.Open());
            XNamespace x = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
            var cells = Read(book.GetEntry("xl/worksheets/sheet1.xml")!).Descendants(x + "c")
                .ToDictionary(cell => cell.Attribute("r")!.Value, cell => cell.Element(x + "v")?.Value);
            var chart = Read(charts[i]);
            XNamespace a = "http://schemas.openxmlformats.org/drawingml/2006/main";
            var fills = chart.Descendants(c + "barChart").Elements(c + "ser")
                .Concat(chart.Descendants(c + "dPt"))
                .Select(el => el.Element(c + "spPr")!.Element(a + "pattFill")!.Attribute("prst")!.Value).ToArray();
            Assert.Distinct(fills);
            var lines = chart.Descendants(c + "lineChart").Elements(c + "ser").ToArray();
            Assert.Distinct(lines.Select(el => el.Descendants(a + "prstDash").Single().Attribute("val")!.Value));
            Assert.Distinct(lines.Select(el => el.Descendants(c + "symbol").Single().Attribute("val")!.Value));
            foreach (var val in chart.Descendants(c + "val"))
            {
                var col = val.Descendants(c + "f").Single().Value.Split('$')[1];
                var points = val.Descendants(c + "pt").ToArray();
                Assert.NotEmpty(points);
                foreach (var pt in points)
                    Assert.Equal((double)pt.Element(c + "v")!, double.Parse(cells[col + ((int)pt.Attribute("idx")! + 2)]!, CultureInfo.InvariantCulture));
            }
        }
        if (Environment.GetEnvironmentVariable("HEAD_PREVIEW_DIR") is { } dir)
            File.WriteAllBytes(Path.Combine(dir, full ? "Tinh-du-nguon.docx" : "Tinh-chi-TT05-quy.docx"), bytes);
    }

    private sealed partial class Sample
    {
        private const string Province = "An Hòa";
        private const string Key = "Hà Tĩnh"; // Khóa trong bộ tệp giả "tinh" do JS sinh.
        private const int Year = 2026, Quarter = 3;
        private const int AnnualYear = Year - 1;
        private static readonly DateOnly Cut = new(Year, Quarter * 3, 30);
        private static readonly string Period = $"{Quarter * 3} tháng/{Year}";
        private static readonly string Hiv = $"Nguồn HIV INFO · chốt {Cut:dd/MM/yyyy}.";
        private static readonly string Tt = $"Nguồn TT05 quý · {Period}, đến 14/{Quarter * 3:00}/{Year}.";
        private static readonly string Both = $"{Tt} HIV INFO chốt {Cut:dd/MM/yyyy}.";
        private static readonly Tt05Span Now = new(Year, 1, Quarter);
        private static readonly Tt05Span[] Years = [new(Year - 2, 1, 4), new(Year - 1, 1, 4), Now];
        private static readonly Tt05UnitKey Unit = new(Key, null);
        private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
        private readonly ProvinceWord d = new();
        private readonly bool full;
        private readonly Tt05Analytics data;
        private readonly Tt05AnnualSeries annual;
        private readonly Tt05Estimates estimates;
        private readonly Dictionary<int, int[]> targets = [];
        private readonly EpiAggregate? epi;
        private readonly int? plhiv;
        private readonly List<CaseRecord> people = [];
        private readonly EpiAggregator aggregator;
        private readonly QualityContext context = QualityContext.Create(Cut, new(Year - 4, Year, 1, Cut.Month), Cut);

        public Sample(bool full)
        {
            this.full = full;
            var fixture = Tt05IndicatorTests.Load("tinh");
            annual = full ? fixture.Annual : new([]);
            var code = Tt05Units.CurrentProvince(Key)!.Code;
            estimates = new(annual, full ? [
                new(code, AnnualYear, "PNBD", 980, "2026-02-15", "Khảo sát giả"),
                new(code, AnnualYear, "TG", 420, "2026-02-15", "Khảo sát giả"),
                .. Tt05Estimates.Groups.Select((g,i) => new Tt05TypedEstimate(code, Year, g.Id,
                    new[] { 1190, 1060, 730, 515 }[i], "2026-08-20", "Khảo sát giả"))
            ] : []);
            data = new(fixture.Tt05.Series, (key, _, at) => estimates.Value(at.Year, Key, key));
            string[] columns = ["Tỉnh HT", "Xã HT", "Ngày XNKĐ", "Giới", "Năm sinh", "Đối tượng", "Đường lây", "Ngày tử vong", "Trạng thái người nhiễm"];
            var map = ColumnMap.Detect(columns);
            aggregator = new(columns, map, false);
            if (!full) return;
            targets[Year] = [4250, 3100, 3650, 525, 1050, 205, 24500, 2400, 1860, 1750, 2300];
            targets[Year - 1] = [0, 0, 0, 0, 950];
            targets[Year - 2] = [0, 0, 0, 0, 800];
            plhiv = 2960;
            var normalizer = new RecordNormalizer(columns, map, CommuneLookup.Default);
            var rng = new Random(20261223);
            string[] communes = ["An Bình", "Bình Minh", "Hoà Lạc", "Phú Lâm", "Tân Thành", "Minh Tâm", "Xuân An", "Hải Sơn", "Trung An", "Nam Hà", "Hòa Phú", "Đông Hải"];
            for (int i = 0; i < 3150; i++)
            {
                var dx = new DateOnly(2010, 1, 1).AddDays(rng.Next(Cut.DayNumber - new DateOnly(2010, 1, 1).DayNumber));
                var death = rng.Next(6) == 0 ? dx.AddDays(rng.Next(Cut.DayNumber - dx.DayNumber)) : (DateOnly?)null;
                var route = rng.Next(10);
                people.Add(normalizer.Normalize(new([Province, "Xã " + communes[rng.Next(communes.Length)], dx.ToString("dd/MM/yyyy", Vi),
                    rng.Next(4) == 0 ? "Nữ" : "Nam", (dx.Year - rng.Next(17,61)).ToString(Vi),
                    route < 2 ? "Nghiện chích ma túy" : route < 6 ? "Nam quan hệ tình dục đồng giới" : "Đối tượng khác",
                    route < 2 ? "Lây qua đường máu" : route < 9 ? "Lây qua đường tình dục" : "Không rõ", death?.ToString("dd/MM/yyyy", Vi),
                    death.HasValue ? "Tử vong" : "Còn sống"], null), i));
            }
            epi = aggregator.Compute(people, context);
            Assert.True(epi.NewCases.Get($"{Year - 1}") > 0);
            Assert.Equal(people.Count(New), epi.NewCases.Get($"{Year}"));
            Assert.True(people.Select(r => r.Route).Distinct().Count() > 1);
        }

        private int? NewCount => epi?.NewCases.Get($"{Year}");
        private static string N(double? n) => n?.ToString("N0", Vi) ?? "";
        private static string Pct(double? ratio) => ratio.HasValue ? (100 * ratio.Value).ToString("N1", Vi) + "%" : "";
        private static string Rate(Tt05Result r) => r.Den is > 0 and < 20 ? $"{N(r.Num)}/{N(r.Den)}" : Pct(r.Value);
        private static string Label(Tt05Span span) => span.Single ? $"Q{span.To}/{span.Year}" : span.IsYear ? $"{span.Year}" : $"{3 * span.To}T/{span.Year}";
        private static Tt05Span[] Last(int count) => [.. Enumerable.Range(0, count).Reverse().Select(i => Now.End.Back(i)).Select(p => Tt05Span.OfQuarter(p.Year, p.Quarter))];
        private double? M(string col, Tt05Span span) => data.Measure(col, span, [Unit]).Value;
        private Tt05Result I(string id, Tt05Span span, string? variant = null) => data.Indicator(id, span, [Unit], variant);
        private double? Annual(string key) => annual.Value(AnnualYear, Key, key).Value;
        private static ChartSeries S(string name, IEnumerable<double?> values, string? color = null) =>
            new(name, color, [.. values.Select(v => v ?? double.NaN)]);
        private static string Need(string what) => "Chưa có số liệu: cần " + what + ".";
        private static readonly string AnnualSource = $"Nguồn báo cáo năm TT05 · {AnnualYear}.";
        private void Empty(string title, string reason, string[] names, params string[] columns) =>
            d.Grid(title, Need(reason) + " Kỳ báo cáo " + Period + ".", [48, .. columns.Select(_ => 18)], ["Nội dung", .. columns],
                names.Select(n => columns.Select(_ => "").Prepend(n).ToArray()));

        public byte[] Render()
        {
            d.Header(Province, Period);
            d.Note("BẢN THỬ · DỮ LIỆU GIẢ · Toàn tỉnh " + Province);
            Epidemic();
            Activities();
            Goals();
            return d.Build($"Báo cáo {Province} · {Period}", new DateTimeOffset(Year, 10, 1, 0, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds());
        }
    }
}
