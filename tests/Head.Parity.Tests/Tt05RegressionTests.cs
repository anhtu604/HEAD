using Head.Import;
using Head.Engine.Tt05;
using Head.Export.Tt05;
using System.IO.Compression;
using System.Xml.Linq;

namespace Head.Parity.Tests;

public sealed class Tt05RegressionTests
{
    [Fact]
    public void MergingDoesNotDropDifferentRowsOrMixProvinces()
    {
        var wb = Tt05Fixture.Read("g06c/mixed.xlsx");
        var data = Tt05Combined.Combine([new(1, "mixed.xlsx", wb)]);
        var q = Assert.Single(data.Periods);
        var first = new Tt05UnitKey(data.Provinces[0], "Điểm giả A");
        var second = new Tt05UnitKey(data.Provinces[1], "Điểm giả A");
        Assert.Equal(12, data.Row("Bảng 4", q, first)!.Numbers[9]);
        Assert.Equal(40, data.Row("Bảng 4", q, second)!.Numbers[9]);
        Assert.Null(data.Row("Bảng 9", q, second));
        Assert.Empty(Tt05Units.SuggestMergePairs(wb));
        var merged = Tt05Units.ApplyMerges(wb, [new(first.Province, "Điểm giả B", "Điểm giả A")]);
        foreach (var sheet in wb.Sheets)
        {
            var after = merged.Sheet(sheet.Name)!.Blocks.Single().Rows;
            Assert.Equal(sheet.Blocks.Single().Rows.Select(r => r.Numbers), after.Select(r => r.Numbers));
        }
    }

    [Theory]
    [InlineData(20, 22, false)]
    [InlineData(20, 18, false)]
    [InlineData(20, 17, true)]
    [InlineData(20, 23, true)]
    [InlineData(19, 26, false)]
    public void BirthsAgainstMothers(int mothers, int children, bool alert)
    {
        var wb = Tt05Parser.Parse(SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes("g06c/multi.xlsx")), "multi.xlsx");
        var values = wb.Sheet("Bảng 6")!.Blocks.Single().Rows.Single().Numbers;
        values[4] = mothers - 2;
        values[7] = children;
        Assert.Equal(alert, Tt05Checker.Check(wb).Any(f => f.Code == "B7-04"));
    }

    [Fact]
    public void TextUsesBothActiveLimits()
    {
        var rules = Tt05RuleSet.Default.WithThresholds(new Dictionary<string, (double?, double?)> { ["B7-04"] = (0.12, 25) });
        Assert.Contains("12%", rules.Rule("B7-04")!.Condition, StringComparison.Ordinal);
        Assert.Contains("25 mẹ", rules.Rule("B7-04")!.Advice, StringComparison.Ordinal);
    }

    [Fact]
    public void CrossCheckUsesParsedQuarterAndShowsBothSides()
    {
        var a = Tt05Fixture.Read("g06c/q2.xlsx");
        var b = Tt05Parser.Parse(SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes("g06c/q2.xlsx")), "b.xlsx");
        b = b with { Sheets = b.Sheets.Select(s => s with
            { Blocks = [s.Blocks.Single() with { Label = "Quý 2 năm 2026" }] }).ToArray() };
        b.Sheet("Bảng 4")!.Blocks.Single().Rows.Single().Numbers[9] = 125;
        var report = new Tt05Checks([new(1, "a", a), new(2, "b", b)]).Run(1, compareId: 2);
        Assert.Equal(9, report.ComparedRows);
        var detail = Assert.Single(Assert.Single(report.Findings, f => f.Code == "C-01").Details);
        Assert.Contains("120", detail, StringComparison.Ordinal);
        Assert.Contains("125", detail, StringComparison.Ordinal);
    }

    [Fact]
    public void NationalCheckRecognizesFullFormerListButNotPartial()
    {
        var wb = Tt05Fixture.Read("g06c/multi.xlsx");
        var sheet = wb.Sheet("Bảng 4")!;
        var block = sheet.Blocks.Single();
        var rows = Head.Engine.Geo.AreaCatalog.Default.FormerProvinces.Keys.Select((name, i) =>
            block.Rows.Single() with { Name = name, Row = 10 + i }).ToArray();
        Assert.Equal(63, rows.Length);
        Tt05Report Run(int count)
        {
            var old = sheet with { Blocks = [block with { Label = "Quý 2 - Năm 2025", Rows = rows[..count] }] };
            var input = wb with { Sheets = wb.Sheets.Select(s => s == sheet ? old : s).ToList() };
            return new Tt05Checks([new(1, "old", input)]).Run(1, national: true);
        }
        Assert.Contains(Run(63).Findings, f => f.Code == "B4-10");
        var partial = Run(62);
        Assert.Equal(0, partial.Coverage["B4-10"].Ran);
        Assert.Contains("62 tỉnh", Assert.Single(partial.Coverage["B4-10"].Reasons).Key, StringComparison.Ordinal);
    }

    [Fact]
    public void EmptyAfterPreviousQuarterIsDifferentFromZero()
    {
        var reports = new Tt05Checks([new(1, "q1", Tt05Fixture.Read("g06c/q1.xlsx")),
            new(2, "empty", Tt05Fixture.Read("g06c/empty.xlsx")), new(3, "zero", Tt05Fixture.Read("g06c/zero.xlsx"))]);
        Assert.Contains("q1", Assert.Single(reports.Run(2).Findings, f => f.Code == "S-07").Sources);
        var zero = reports.Run(3);
        Assert.DoesNotContain(zero.Findings, f => f.Code == "S-07");
        Assert.Contains(zero.Notices, n => n.Contains("tất cả bằng 0", StringComparison.Ordinal));
    }

    [Fact]
    public void WorkbookAppliesHighestDisplayGroupEvenOnBlankCells()
    {
        var wb = Tt05Fixture.Read("g06c/empty.xlsx");
        Tt05Finding Mark(Tt05Level level, params string[] cells) => new(level switch { Tt05Level.L => "S-06", Tt05Level.R => "B5-02", _ => "S-04" }, level, "Bảng 1", "", "", cells);
        var bytes = Tt05CheckWorkbook.Build(wb, [Mark(Tt05Level.T, "C10", "D10", "E10"), Mark(Tt05Level.L, "C10"), Mark(Tt05Level.R, "C10", "D10")], "test.xlsx");
        using var zip = new ZipArchive(new MemoryStream(bytes));
        XElement[] Read(string name, string tag)
        {
            using var stream = zip.GetEntry("xl/" + name + ".xml")!.Open();
            return XDocument.Load(stream).Descendants().Where(e => e.Name.LocalName == tag).ToArray();
        }
        var cells = Read("worksheets/sheet2", "c");
        var formats = Read("styles", "cellXfs").Single().Elements().ToArray();
        var fills = Read("styles", "fill");
        string Color(string addr)
        {
            var cell = cells.Single(c => (string?)c.Attribute("r") == addr);
            var style = formats[(int)cell.Attribute("s")!];
            return (string)fills[(int)style.Attribute("fillId")!].Descendants().Single(x => x.Name.LocalName == "fgColor").Attribute("rgb")!;
        }
        Assert.Equal("FFFFE8B3", Color("D10"));
        Assert.Equal("FFDCEEFF", Color("E10"));
        Assert.Equal("FFF8D7DA", Color("C10"));
        Assert.NotEqual(Color("D10"), Color("C10"));
        Assert.NotEqual(Color("E10"), Color("C10"));
    }
}
