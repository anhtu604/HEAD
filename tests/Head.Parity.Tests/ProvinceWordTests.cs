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

    /// <summary>Dữ liệu giả của bộ tính JS, đưa vào đúng mã dựng báo cáo của ứng dụng.</summary>
    private sealed class Sample(bool full)
    {
        private const string Province = "An Hòa";
        private const string Key = "Hà Tĩnh"; // Khóa trong bộ tệp giả "tinh" do JS sinh.
        private const int Year = 2026, Quarter = 3;
        private static readonly DateOnly Cut = new(Year, Quarter * 3, 30);
        private static readonly string[] Areas = ["Bắc An", "Nam Hòa"];
        private static string Area(CaseRecord r) => Areas[r.Commune is "Xã An Bình" or "Xã Bình Minh" or "Xã Hoà Lạc" or "Xã Phú Lâm" or "Xã Tân Thành" or "Xã Minh Tâm" ? 0 : 1];

        private ProvinceReportInput Input()
        {
            var fixture = Tt05IndicatorTests.Load("tinh");
            var annual = full ? fixture.Annual : new([]);
            var code = Tt05Units.CurrentProvince(Key)!.Code;
            var input = Expected.GetProperty("inputs");
            var estimates = new Tt05Estimates(annual, full ? [.. input.GetProperty("typed").EnumerateArray().Select(t =>
                new Tt05TypedEstimate(code, t[0].GetInt32(), t[1].GetString()!, t[2].GetInt32(), t[3].GetString()!, "Khảo sát giả"))] : []);
            string[] columns = [.. input.GetProperty("columns").EnumerateArray().Select(c => c.GetString()!)];
            var map = ColumnMap.Detect(columns);
            var normalizer = new RecordNormalizer(columns, map, CommuneLookup.Default);
            return new()
            {
                Province = Province, Key = Key, Now = new(Year, 1, Quarter), Cut = Cut, Full = full,
                Data = new(fixture.Tt05.Series, (key, _, at) => estimates.Value(at.Year, Key, key)), Annual = annual, Estimates = estimates,
                Targets = full ? input.GetProperty("targets").EnumerateObject().ToDictionary(t => int.Parse(t.Name, CultureInfo.InvariantCulture),
                    t => t.Value.EnumerateArray().Select(v => v.GetInt32()).ToArray()) : [],
                Aggregator = new(columns, map, false),
                People = full ? [.. input.GetProperty("people").EnumerateArray().Select((r, i) =>
                    normalizer.Normalize(new([.. r.EnumerateArray().Select(v => v.GetString())], null), i))] : [],
                Plhiv = full ? input.GetProperty("plhiv").GetInt32() : null,
                Population = full ? input.GetProperty("population").GetDouble() : 0,
                Areas = Areas, Area = Area,
                Banner = "BẢN THỬ · DỮ LIỆU GIẢ · Toàn tỉnh " + Province,
                PlhivSource = "Khảo sát giả toàn tỉnh", PlhivNote = $"Ước tính theo khảo sát giả năm {Year}.",
                TargetSource = $"Kế hoạch giả năm {Year}.", TargetNote = "Chỉ tiêu theo kế hoạch năm giả lập.",
            };
        }

        public byte[] Render() => new ProvinceReport(Input()).Render(new DateTimeOffset(Year, 10, 1, 0, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds());
    }
}
