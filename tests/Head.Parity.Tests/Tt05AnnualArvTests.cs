using System.IO.Compression;
using System.Xml.Linq;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

public sealed class Tt05AnnualArvTests
{
    private const string Code = "B4-06b";
    private static readonly Tt05Workbook Sample = Tt05Fixture.Read("loi/B4-06b.xlsx");
    private static readonly Tt05Span Year = new(2026, 1, 4);

    private static Tt05Source Source(int id = 1, int omit = 0, bool facility = false, Action<int, double?[]>? change = null)
    {
        var sheet = Sample.Sheet("Bảng 4")!;
        var blocks = sheet.Blocks.Where(b => b.Period!.Value.Quarter != omit).Select(b =>
        {
            var row = b.Rows.Single() with { Numbers = b.Rows.Single().Numbers.ToArray() };
            change?.Invoke(b.Period!.Value.Quarter, row.Numbers);
            return b with { Rows = facility ? [row, row with { Name = "Cơ sở giả A", Row = row.Row + 1 }] : [row] };
        });
        return new(id, $"test-{id}.xlsx", Sample with { Sheets = [sheet with { Blocks = [.. blocks] }] });
    }

    [Fact]
    public void FourPassingQuartersCanFailOnceInTheYear()
    {
        var report = new Tt05Checks([Source()]).Run(1);
        Assert.Equal(4, report.Coverage["B4-06"].Ran);
        Assert.DoesNotContain(report.Findings, f => f.Code == "B4-06");
        var annual = Assert.Single(report.Findings, f => f.Code == Code);
        Assert.Equal((Tt05Level.R, "Năm 2026"), (annual.Level, annual.Period));
        Assert.Contains("600 kết quả, giới hạn 540", Assert.Single(annual.Details), StringComparison.Ordinal);
        Assert.Null(Tt05RuleSet.Default.ForCommune(true).Rule(Code));
        Assert.Null(Tt05RuleSet.Default.Rule(Code)!.Threshold);
    }

    [Theory]
    [InlineData(135, false)]
    [InlineData(136, true)]
    public void CountTheOpeningBalanceOnlyOnceAndIncludeTransfers(int tests, bool expected)
    {
        var source = Source(change: (q, v) =>
        {
            v[86] = tests;
            (v[23], v[30], v[37]) = (2, 3, 5);
            if (q > 1) v[9] = null;
        });
        var report = new Tt05Checks([source]).Run(1);
        Assert.Equal(1, report.Coverage[Code].Ran);
        Assert.Equal(expected, report.Findings.Any(f => f.Code == Code));
    }

    [Fact]
    public void EveryRequiredCellMustBeNumeric()
    {
        foreach (var at in Year.Quarters)
        foreach (var col in new[] { 9, 23, 30, 37, 86 })
        {
            if (col == 9 && at.Quarter != 1) continue;
            var source = Source(change: (q, v) => { if (q == at.Quarter) v[col] = null; });
            var report = new Tt05Checks([source]).Run(1);
            Assert.DoesNotContain(report.Findings, f => f.Code == Code);
            Assert.Equal(0, report.Coverage[Code].Ran);
            Assert.Contains($"cột {col}", Assert.Single(report.Coverage[Code].Reasons).Key, StringComparison.Ordinal);
        }
    }

    [Theory]
    [InlineData(1, "I")]
    [InlineData(2, "II")]
    [InlineData(3, "III")]
    [InlineData(4, "IV")]
    public void AGapSkipsTheYearEvenWhenThreeQuartersAlreadyExceedTheLimit(int quarter, string roman)
    {
        var report = new Tt05Checks([Source(omit: quarter, change: (_, v) => v[86] = 200)]).Run(1);
        Assert.DoesNotContain(report.Findings, f => f.Code == Code);
        Assert.Equal(0, report.Coverage[Code].Ran);
        Assert.Contains($"quý {roman}/2026", Assert.Single(report.Coverage[Code].Reasons).Key, StringComparison.Ordinal);
    }

    [Fact]
    public void SplitFilesAndReplacementUseOneResultPerUnit()
    {
        var checks = new Tt05Checks([Source(1, 4, true), Source(2, 1, true), Source(3, 1, true)]);
        var hits = Enumerable.Range(1, 3).SelectMany(i => checks.Run(i).Findings).Where(f => f.Code == Code).ToList();
        Assert.Single(hits, f => !f.IsFacility);
        Assert.Single(hits, f => f.IsFacility);
        Assert.All(hits, f => Assert.Contains("test-1.xlsx", f.Sources));
        var corrected = new Tt05Checks([Source(), Source(2, 4, change: (_, v) => v[86] = 100)]);
        Assert.DoesNotContain(corrected.Run(1).Findings, f => f.Code == Code);
    }

    [Theory]
    [InlineData("B4-06b", "Bảng 4", "năm 2026", 4, 1)]
    [InlineData("B7-05", "Bảng 7", "năm 2026", 4, 0)]
    [InlineData("B9-02", "Bảng 9", "quý II/2026", 2, 0)]
    public void ReportCountsMatchTheCheckPeriod(string code, string sheet, string period, int first, int facilities)
    {
        var source = code == Code ? Source(facility: true) : new Tt05Source(1, "test.xlsx", Tt05Fixture.Read($"loi/{code}.xlsx"));
        var series = new Tt05Series([source]);
        var flags = new Tt05Flags([source], series, [(1, new Tt05Checks([source]).Run(1).Findings.Where(f => f.Code == code).ToList())]);
        var institute = TierRegistry.Institutes.Single(i => i.Provinces.Any(p => p.Name == "Hà Nội"));
        var heading = RegionHeading.Of(institute);
        foreach (var q in Year.Quarters.Where(q => first == 4 || q.Quarter != first))
            Assert.Empty(flags.Issues("Hà Nội", false, [q], new HashSet<string>(StringComparer.Ordinal)));
        foreach (var span in Enumerable.Range(1, 4).Select(to => Tt05Span.FromStart(Year.Year, to)))
        {
            var input = new Tt05RegionInput
            {
                Quarterly = new(series, (_, _, _) => default), Flags = flags, Now = span, Cut = new(2026, span.To * 3, 14),
                Provinces = [new("Hà Nội", "Thành phố Hà Nội", "01")],
            };
            var figures = new Tt05RegionFigures(input);
            Assert.Equal(span.To >= first ? 1 : 0, Assert.Single(figures.Issues).Review);
            Assert.Equal(span.To >= first ? facilities : 0, figures.FacilityIssues.Count);
            if (span != Year) continue;
            var xlsx = new ReportWorkbook(input, figures, heading).Render(ReportWorkbookTests.Created);
            var page = ReportWorkbookTests.Read(xlsx).Single(p => p.Name == "Cần rà soát");
            Assert.Equal(1 + facilities, page.Cells.Values.Count(c => c.Text == code));
            Assert.Equal(1 + facilities, page.Cells.Values.Count(c => string.Equals(c.Text, period, StringComparison.OrdinalIgnoreCase)));
            var pptx = new ReportDeck(input, figures, heading).Render(ReportWorkbookTests.Created);
            Assert.Contains(ReportDeckTests.Read(pptx), s => s.All.Contains($"{sheet}, {period}", StringComparison.Ordinal));
            using var doc = new ZipArchive(new MemoryStream(new RegionReport(input, heading).Render(ReportWorkbookTests.Created)));
            using var xml = doc.GetEntry("word/document.xml")!.Open();
            Assert.Contains($"{sheet}, {period}", XDocument.Load(xml).Root!.Value, StringComparison.Ordinal);
        }
    }
}
