using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using System.Xml.Linq;
using Head.Engine.Columns;
using Head.Engine.Geo;
using Head.Engine.Records;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

// Báo cáo Word tuyến Tỉnh trên dữ liệu giả: mỗi trường hợp thiếu nguồn, thiếu quý, sáp nhập hay không đều so với bộ tính JS.
public sealed partial class ProvinceWordTests
{
    public static TheoryData<string> Cases => new(Expected.GetProperty("cases").EnumerateObject().Select(c => c.Name));

    [Theory]
    [MemberData(nameof(Cases))]
    public void ReportMatchesTheIndependentCalculation(string id)
    {
        var want = Expected.GetProperty("cases").GetProperty(id);
        var (hiv, quarterly) = (want.GetProperty("sources").GetProperty("hiv").GetBoolean(), want.GetProperty("sources").GetProperty("tt05").GetBoolean());
        var bytes = new Sample(want.GetProperty("sources")).Render();
        if (Environment.GetEnvironmentVariable("HEAD_PREVIEW_DIR") is { } dir)
            File.WriteAllBytes(Path.Combine(dir, FileNames[id]), bytes);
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
        // Câu thiếu số để lại hai dấu cách liền nhau hoặc dấu cách trước dấu câu.
        Assert.DoesNotMatch(@"\p{L}  \p{L}| [,.;](?!\.)|\(\)|\( |//", string.Join("\n", doc.Descendants(w + "p").Select(p => p.Value)));
        Matches(doc, text, want);
        var charts = zip.Entries.Where(e => e.FullName.StartsWith("word/charts/chart", StringComparison.Ordinal)).ToArray();
        Assert.Equal(doc.Descendants(c + "chart").Count(), charts.Length);
        Assert.Equal(quarterly, charts.Any(e => Read(e).Descendants(c + "valAx").Count() == 2));
        Assert.Equal(quarterly || hiv, charts.Any(e => Read(e).Descendants(c + "pieChart").Any()));
        for (var i = 0; i < charts.Length; i++)
        {
            using var book = new ZipArchive(zip.GetEntry($"word/embeddings/Microsoft_Excel_Worksheet{i + 1}.xlsx")!.Open());
            XNamespace x = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
            var cells = Read(book.GetEntry("xl/worksheets/sheet1.xml")!).Descendants(x + "c")
                .ToDictionary(cell => cell.Attribute("r")!.Value, cell => cell.Element(x + "v")?.Value);
            var chart = Read(zip.GetEntry($"word/charts/chart{i + 1}.xml")!);
            Matches(chart, want.GetProperty("charts")[i]);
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
    }

    private static readonly Dictionary<string, string> FileNames = new()
    {
        ["full"] = "Tinh-du-nguon.docx", ["tt05"] = "Tinh-chi-TT05-quy.docx", ["hiv"] = "Tinh-chi-HIV-INFO.docx", ["noAnnual"] = "Tinh-thieu-bao-cao-nam.docx",
        ["noTargets"] = "Tinh-thieu-chi-tieu.docx", ["noEstimates"] = "Tinh-thieu-so-uoc-tinh.docx", ["gap"] = "Tinh-thieu-quy-II.docx", ["lastGap"] = "Tinh-thieu-quy-cuoi.docx", ["unmerged"] = "Tinh-khong-sap-nhap.docx",
    };

    /// <summary>Dữ liệu giả của bộ tính JS, đưa vào đúng mã dựng báo cáo của ứng dụng.</summary>
    private sealed class Sample(JsonElement sources)
    {
        private const string Province = "An Hòa";
        private const string Key = "Hà Tĩnh"; // Khóa trong bộ tệp giả "tinh" do JS sinh.
        private const int Year = 2026;
        private static readonly string[] North = ["Xã An Bình", "Xã Bình Minh", "Xã Hoà Lạc", "Xã Phú Lâm", "Xã Tân Thành", "Xã Minh Tâm"];

        private bool On(string name) => sources.GetProperty(name).GetBoolean();

        private Tt05Series Series()
        {
            if (!On("tt05")) return new([]);
            if (!sources.TryGetProperty("drop", out var drop)) return Tt05IndicatorTests.Load("tinh").Tt05.Series;
            var at = drop.GetString()!.Split('|').Select(int.Parse).ToArray();
            return new([.. Tt05IndicatorTests.Sources("tinh").Select(s => s with { Workbook = s.Workbook with { Sheets =
                [.. s.Workbook.Sheets.Select(x => x with { Blocks = [.. x.Blocks.Where(b => b.Period != new Tt05Period(at[0], at[1]))] })] } })]);
        }

        public Tt05ProvinceInput Input()
        {
            var annual = On("annual") ? Tt05IndicatorTests.Load("tinh").Annual : new([]);
            var code = Tt05Units.CurrentProvince(Key)!.Code;
            var input = Expected.GetProperty("inputs");
            var estimates = new Tt05Estimates(annual, On("estimates") ? [.. input.GetProperty("typed").EnumerateArray().Select(t =>
                new Tt05TypedEstimate(code, t[0].GetInt32(), t[1].GetString()!, t[2].GetInt32(), t[3].GetString()!, "Khảo sát giả"))] : []);
            string[] columns = [.. input.GetProperty("columns").EnumerateArray().Select(c => c.GetString()!)];
            var map = ColumnMap.Detect(columns);
            var normalizer = new RecordNormalizer(columns, map, CommuneLookup.Default);
            return new()
            {
                Province = Province, Key = Key, Now = new(Year, 1, 3), Cut = new(Year, 9, 30),
                Quarterly = new(Series(), Tt05Outside.Of(estimates, null, new Dictionary<string, double>())), Annual = annual, Estimates = estimates,
                Targets = On("targets") ? input.GetProperty("targets").EnumerateObject().ToDictionary(t => int.Parse(t.Name, CultureInfo.InvariantCulture),
                    t => Enumerable.Range(0, 11).Select(i => i < t.Value.GetArrayLength() && t.Value[i].GetDouble() is > 0 and var v ? (double?)v : null).ToArray()) : [],
                Hiv = !On("hiv") ? null : new(new(columns, map, false), [.. input.GetProperty("people").EnumerateArray().Select((r, i) =>
                    normalizer.Normalize(new([.. r.EnumerateArray().Select(v => v.GetString())], null), i))], input.GetProperty("population").GetDouble(), "Dân số do đơn vị nhập"),
                Plhiv = On("estimates") ? [new(Year, input.GetProperty("plhiv").GetDouble(), "Khảo sát giả toàn tỉnh", "2026-08-20")] : [],
                Regions = sources.TryGetProperty("merged", out var merged) && !merged.GetBoolean() ? [] : ["Bắc An", "Nam Hòa"],
                Region = r => North.Contains(r.Commune) ? "Bắc An" : "Nam Hòa",
                Banner = "BẢN THỬ · DỮ LIỆU GIẢ · Toàn tỉnh " + Province,
            };
        }

        public byte[] Render() => new ProvinceReport(Input()).Render(new DateTimeOffset(Year, 10, 1, 0, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds());
    }
}
