using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Head.Engine.Classification;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

// So từng bảng, từng biểu đồ và các câu nêu số trong Word với oracle/tt05-word.cjs, là bộ tính viết riêng bằng JS.
public sealed partial class ProvinceWordTests
{
    private static readonly JsonElement Expected = JsonDocument.Parse(Tt05Fixture.Bytes("indicators/word.json")).RootElement;

    private static void Matches(XDocument doc, string text, bool full)
    {
        XNamespace w = Nd30Word.NsW, c = Nd30Word.NsC;
        var want = Expected.GetProperty(full ? "full" : "tt05");
        static string Join(IEnumerable<string> cells) => string.Join(" | ", cells);

        // Mọi bảng có số đều phải có trong bộ tính JS; bảng còn lại không được chứa số nào ngoài cột đầu.
        var seen = new List<string>();
        foreach (var table in doc.Descendants(w + "tbl"))
        {
            var caption = Regex.Match(((XElement?)table.PreviousNode)?.Value ?? "", @"^Bảng \d+\. (.+)$").Groups[1].Value;
            if (caption.Length == 0) continue;
            var rows = table.Elements(w + "tr").Where(r => !r.Descendants(w + "tblHeader").Any())
                .Select(r => r.Elements(w + "tc").Select(cell => cell.Value).ToArray()).ToArray();
            if (!want.GetProperty("tables").TryGetProperty(caption, out var expected))
            {
                Assert.All(rows, r => Assert.DoesNotMatch(@"\d", string.Concat(r.Skip(1))));
                continue;
            }

            seen.Add(caption);
            Assert.Equal(expected.EnumerateArray().Select(r => caption + ": " + Join(r.EnumerateArray().Select(v => v.GetString()!))), rows.Select(r => caption + ": " + Join(r)));
        }

        Assert.Equal(want.GetProperty("tables").EnumerateObject().Select(t => t.Name).Order(StringComparer.Ordinal), seen.Order(StringComparer.Ordinal));

        var titles = doc.Descendants(w + "p").Select(p => Regex.Match(p.Value, @"^Biểu đồ \d+\. (.+)$")).Where(m => m.Success).Select(m => m.Groups[1].Value).ToArray();
        Assert.Equal(want.GetProperty("charts").EnumerateArray().Select(x => x.GetProperty("title").GetString()), titles);
        Assert.All(want.GetProperty("texts").EnumerateArray(), t => Assert.Contains(t.GetString()!, text));
    }

    private static void Matches(XDocument chart, JsonElement want)
    {
        XNamespace c = Nd30Word.NsC;
        var title = want.GetProperty("title").GetString();
        var names = want.GetProperty("categories").EnumerateArray().Select(v => v.GetString()).ToArray();
        var series = chart.Descendants(c + "ser").ToArray();
        Assert.Equal(want.GetProperty("series").EnumerateArray().Select(s => title + ": " + s.GetProperty("name").GetString()),
            series.Select(s => title + ": " + s.Element(c + "tx")!.Descendants(c + "v").Single().Value));
        foreach (var (got, expected) in series.Zip(want.GetProperty("series").EnumerateArray()))
        {
            var seen = got.Element(c + "cat")!.Descendants(c + "v").Select(v => v.Value).ToArray();
            Assert.Equal(names, seen);
            var values = got.Element(c + "val")!.Descendants(c + "pt").ToDictionary(p => (int)p.Attribute("idx")!, p => (double)p.Element(c + "v")!);
            var i = 0;
            foreach (var value in expected.GetProperty("values").EnumerateArray())
            {
                var label = $"{title}, {expected.GetProperty("name").GetString()}, {names[i]}: ";
                Assert.Equal(label + (value.ValueKind == JsonValueKind.Null ? "trống" : value.GetDouble().ToString("R", CultureInfo.InvariantCulture)),
                    label + (values.TryGetValue(i, out var v) ? v.ToString("R", CultureInfo.InvariantCulture) : "trống"));
                i++;
            }
        }
    }

    /// <summary>Tỷ lệ trong Word làm tròn như màn hình (JS toLocaleString): 5/80 là 6,3%, không phải 6,2%.</summary>
    [Fact]
    public void PercentagesRoundLikeTheScreen()
    {
        var pairs = Expected.GetProperty("rounding").EnumerateArray().ToList();
        Assert.True(pairs.Count > 10_000);
        foreach (var p in pairs) Assert.Equal($"{p[0]}/{p[1]} = {p[2]}", $"{p[0]}/{p[1]} = {ProvinceWord.Percent(p[0].GetDouble() / p[1].GetDouble())}");
        Assert.Equal("6,3%", ProvinceWord.Percent(5d / 80));
        Assert.Equal("", ProvinceWord.Percent(null));
        Assert.Equal("", ProvinceWord.Percent(double.NaN));
    }

    [Theory]
    [InlineData(1_858_937_500d, "1.858,9")]
    [InlineData(3_000_000d, "3")]
    [InlineData(100_000d, "0,1")]
    [InlineData(99_999d, "99.999 đồng")]
    [InlineData(3_450d, "3.450 đồng")]
    [InlineData(0d, "0")]
    public void MoneyKeepsOneDecimalOrTurnsToDong(double dong, string want) => Assert.Equal(want, ProvinceWord.Millions(dong));

    /// <summary>QĐ-T67: ranh giới 5 nhóm; thiếu năm sinh hoặc ngày thì "Không rõ".</summary>
    [Theory]
    [InlineData(2026d, "0–14")]
    [InlineData(2012d, "0–14")]
    [InlineData(2011d, "15–29")]
    [InlineData(1997d, "15–29")]
    [InlineData(1996d, "30–39")]
    [InlineData(1987d, "30–39")]
    [InlineData(1986d, "40–49")]
    [InlineData(1977d, "40–49")]
    [InlineData(1976d, "50+")]
    [InlineData(null, "Không rõ")]
    public void ReportAgesUseTheFiveGroupsOfTheTemplate(double? born, string want)
    {
        Assert.Equal(want, HivClassifier.ReportAgeGroup(born, new(2026, 9, 30)));
        Assert.Equal("Không rõ", HivClassifier.ReportAgeGroup(born, null));
    }

    [Fact]
    public void SentencesAndTotalsFlagNumbersThatDoNotAddUp()
    {
        const string nested = "Có 375 người, trong đó 120 người.", apart = "Có 375 người và 1.011 người.";
        Assert.Equal(nested, ProvinceWord.PartOf(120, 375, nested, apart));
        Assert.Equal(nested, ProvinceWord.PartOf(375, 375, nested, apart));
        Assert.Equal(apart + " Hai số này cần xem lại.", ProvinceWord.PartOf(1011, 375, nested, apart));
        Assert.Null(ProvinceWord.Gap("Đang ARV", 2281, [643, 846, 792, null]));
        Assert.Equal("Đang ARV: tổng các cơ sở là 2.281, dòng tỉnh là 2.300, chênh 19", ProvinceWord.Gap("Đang ARV", 2300, [643, 846, 792]));
        Assert.Null(ProvinceWord.Gap("Đang ARV", null, [643]));
        Assert.Null(ProvinceWord.Gap("Đang ARV", 5, [null]));
    }

    /// <summary>Cộng 4 quý bắc qua năm rồi mới chia. Thiếu một quý thì không tính.</summary>
    [Fact]
    public void LastFourQuartersAreAddedBeforeDividing()
    {
        var data = Tt05IndicatorTests.Load("tinh").Tt05;
        Tt05UnitKey[] unit = [new("Hà Tĩnh", null)];
        var four = data.LastQuarters("CS-01", new(2026, 3), 4, unit);
        var each = Enumerable.Range(0, 4).Select(i => new Tt05Period(2026, 3).Back(i)).Select(p => data.Indicator("CS-01", Tt05Span.OfQuarter(p.Year, p.Quarter), unit)).ToList();
        Assert.Equal((each.Sum(r => r.Num), each.Sum(r => r.Den)), (four.Num, four.Den));
        Assert.Equal(each.Sum(r => r.Num) / each.Sum(r => r.Den), four.Value);
        Assert.Null(data.LastQuarters("CS-01", new(2024, 2), 4, unit).Value);
        Assert.Throws<ArgumentException>(() => data.LastQuarters("CS-07", new(2026, 3), 4, unit));
    }
}
