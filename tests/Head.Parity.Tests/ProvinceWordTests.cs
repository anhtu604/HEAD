using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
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
        Matches(doc, text, full);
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
            var chart = Read(zip.GetEntry($"word/charts/chart{i + 1}.xml")!);
            Matches(chart, Expected.GetProperty(full ? "full" : "tt05").GetProperty("charts")[i]);
            XNamespace a = "http://schemas.openxmlformats.org/drawingml/2006/main";
            var series = chart.Descendants(c + "ser").ToArray();
            var fills = chart.Descendants(c + "barChart").Elements(c + "ser").Concat(chart.Descendants(c + "dPt"))
                .Select(el => el.Element(c + "spPr")!).ToArray();
            // Biểu đồ một chuỗi cột tô một màu đặc. Nhiều chuỗi hoặc lát: khác màu nền và khác họa tiết để in đen trắng vẫn phân biệt.
            if (series.Length == 1 && !chart.Descendants(c + "pieChart").Any()) Assert.All(fills, f => Assert.NotNull(f.Element(a + "solidFill")));
            else
            {
                Assert.Distinct(fills.Select(f => f.Element(a + "pattFill")!.Attribute("prst")!.Value));
                Assert.Distinct(fills.Select(f => f.Element(a + "pattFill")!.Element(a + "bgClr")!.Elements().Single().Attribute("val")!.Value));
            }

            var lines = chart.Descendants(c + "lineChart").Elements(c + "ser").ToArray();
            Assert.Distinct(lines.Select(el => el.Descendants(a + "prstDash").Single().Attribute("val")!.Value));
            Assert.Distinct(lines.Select(el => el.Descendants(c + "symbol").Single().Attribute("val")!.Value));
            // Đường nối thẳng: c:smooth nằm trong từng chuỗi, ngay sau c:val, và không ở chỗ khác.
            Assert.All(lines, el => Assert.Equal("0", Assert.IsType<XElement>(el.Element(c + "val")!.NextNode).Attribute("val")!.Value));
            Assert.All(lines, el => Assert.Equal(c + "smooth", ((XElement)el.Element(c + "val")!.NextNode!).Name));
            Assert.Equal(lines.Length, chart.Descendants(c + "smooth").Count());
            foreach (var axis in chart.Descendants(c + "valAx"))
            {
                var shown = axis.Element(c + "scaling")!.ElementsAfterSelf().First();
                Assert.Equal((c + "delete", "0"), (shown.Name, shown.Attribute("val")!.Value));
            }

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
        private readonly double population;
        private readonly List<CaseRecord> people = [];
        private readonly EpiAggregator aggregator;
        private readonly QualityContext context = QualityContext.Create(Cut, new(Year - 4, Year, 1, Cut.Month), Cut);

        public Sample(bool full)
        {
            this.full = full;
            var fixture = Tt05IndicatorTests.Load("tinh");
            annual = full ? fixture.Annual : new([]);
            var code = Tt05Units.CurrentProvince(Key)!.Code;
            var input = Expected.GetProperty("inputs");
            estimates = new(annual, full ? [.. input.GetProperty("typed").EnumerateArray().Select(t =>
                new Tt05TypedEstimate(code, t[0].GetInt32(), t[1].GetString()!, t[2].GetInt32(), t[3].GetString()!, "Khảo sát giả"))] : []);
            data = new(fixture.Tt05.Series, (key, _, at) => estimates.Value(at.Year, Key, key));
            string[] columns = [.. input.GetProperty("columns").EnumerateArray().Select(c => c.GetString()!)];
            var map = ColumnMap.Detect(columns);
            aggregator = new(columns, map, false);
            if (!full) return;
            foreach (var t in input.GetProperty("targets").EnumerateObject())
                targets[int.Parse(t.Name, Vi)] = [.. t.Value.EnumerateArray().Select(v => v.GetInt32())];
            plhiv = input.GetProperty("plhiv").GetInt32();
            population = input.GetProperty("population").GetDouble();
            var normalizer = new RecordNormalizer(columns, map, CommuneLookup.Default);
            people.AddRange(input.GetProperty("people").EnumerateArray().Select((r, i) =>
                normalizer.Normalize(new([.. r.EnumerateArray().Select(v => v.GetString())], null), i)));
            epi = aggregator.Compute(people, context);
            Assert.True(epi.NewCases.Get($"{Year - 1}") > 0);
            Assert.Equal(people.Count(New), epi.NewCases.Get($"{Year}"));
            Assert.True(people.Select(r => r.Route).Distinct().Count() > 1);
        }

        private int? NewCount => epi?.NewCases.Get($"{Year}");
        private static string N(double? n) => n?.ToString("N0", Vi) ?? "";
        private static string Pct(double? ratio) => ProvinceWord.Percent(ratio);
        private static string Rate(Tt05Result r) => r.SmallDenominator && r.Den > 0 ? $"{N(r.Num)}/{N(r.Den)}" : Pct(r.Value);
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
