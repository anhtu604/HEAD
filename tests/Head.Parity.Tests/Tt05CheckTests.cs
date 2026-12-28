using System.Text.Json;
using Head.Domain.Tables;
using Head.Engine.Geo;
using Head.Engine.Tt05;
using Head.Export.Tt05;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>
/// G04 của kế hoạch 2.1.0: bộ quy tắc TT05 từ dữ liệu và bộ kiểm tra. Mỗi tệp giả phải cho đúng các phát hiện trong
/// <c>manifest.json</c> (quy tắc, biểu, kỳ, đơn vị và ô), không thừa không thiếu: tệp sạch không có phát hiện nào, mỗi tệp lỗi
/// chỉ vi phạm quy tắc đã cài.
/// </summary>
public sealed class Tt05CheckTests
{
    public static TheoryData<string> FileNames()
    {
        var data = new TheoryData<string>();
        foreach (var f in Tt05Fixture.Files)
        {
            data.Add(f.GetProperty("file").GetString()!);
        }

        return data;
    }

    [Theory]
    [MemberData(nameof(FileNames))]
    public void FindingsMatchManifest(string file)
    {
        var entry = Tt05Fixture.Files.Single(f => f.GetProperty("file").GetString() == file);
        var wb = Tt05Fixture.Read(file);
        var found = Tt05Checker.Check(wb, Tt05RuleSet.Default, national: Str(entry, "kind") == "tw").ToList();
        if (entry.TryGetProperty("compareWith", out var other))
        {
            found.AddRange(Tt05Checker.CrossCheck(wb, Tt05Fixture.Read(other.GetString()!)));
        }

        var want = entry.GetProperty("expect").EnumerateArray()
            .Select(e => Key(Str(e, "rule"), Str(e, "sheet"), Str(e, "period"), Str(e, "unit"), Cells(e)))
            .Order(StringComparer.Ordinal)
            .ToList();
        var got = found.Select(f => Key(f.Code, f.Sheet, f.Period, f.Unit, f.Cells)).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(want, got);
    }

    [Fact]
    public void EveryCellRuleHasADefectFile()
    {
        var rules = Tt05RuleSet.Default;
        var covered = Tt05Fixture.Files
            .SelectMany(f => f.GetProperty("expect").EnumerateArray())
            .Select(e => Str(e, "rule"))
            .ToHashSet(StringComparer.Ordinal);
        Assert.All(rules.Rules, r => Assert.Contains(r.Code, covered));
        Assert.Equal("0.2", rules.Version);
        Assert.Equal(65, rules.Rules.Count);
    }

    [Fact]
    public void RuleExpressionsExpandToColumns()
    {
        var rules = Tt05RuleSet.Default;
        var b402 = Assert.Single(rules.Rule("B4-02")!.Comparisons);
        Assert.Equal([(65, 1)], b402.Lhs.Select(t => (t.Col, t.Sign)));
        Assert.Equal([(9, 1), (23, 1), (30, 1), (37, 1), (44, -1), (51, -1), (58, -1)], b402.Rhs.Select(t => (t.Col, t.Sign)));

        var b301 = rules.Rule("B3-01")!.Comparisons;
        Assert.Equal(8, b301.Count);
        Assert.Equal(new Tt05Term(24, 1), b301[7].Lhs[0]); // "3+3*k", k = 7
        Assert.Equal(15 * 4, rules.Rule("B2-01")!.Comparisons.Count);
        Assert.Equal(Tt05Op.Zero, rules.Rule("B2-06")!.Comparisons[0].Op);
    }

    [Fact]
    public void LinkedTermsExpandAndReportTheLocalCell()
    {
        var rules = Tt05RuleSet.Default;
        Assert.Equal(new Tt05Term(19, 1, "Bảng 4"), rules.Rule("B5-02")!.Comparisons[2].Rhs[0]);
        Assert.Equal(new Tt05Term(61, 1, null, 1), rules.Rule("B4-03")!.Comparisons[2].Rhs[0]);
        var prep = rules.Rule("B8-03")!.Comparisons[2];
        Assert.True(prep.ReportRhs);
        Assert.Equal(11, prep.ReportCol);
        Assert.Equal(5, Assert.Single(rules.Rule("B6-05")!.Comparisons).ReportCol);
    }

    [Theory]
    [InlineData("eq", "3@0")]
    [InlineData("eq", "3@+1")]
    [InlineData("eq", "3@-x")]
    [InlineData("ratio", "3")]
    public void InvalidLagOrMissingThresholdIsRejected(string op, string term)
    {
        var check = new { op, lhs = new[] { term }, rhs = new[] { "4" } };
        var rule = new { code = "A", level = "R", kind = "cells", sheet = "Bảng 1", title = "t", checks = new[] { check } };
        using var input = new MemoryStream(JsonSerializer.SerializeToUtf8Bytes(new { version = "x", rules = new[] { rule } }));
        Assert.Throws<FormatException>(() => Tt05RuleSet.Load(input));
    }

    [Fact]
    public void ThresholdOverridesChangeResultsAndAreVisibleInTheExport()
    {
        var original = Tt05RuleSet.Default;
        var rules = original.WithThresholds(new Dictionary<string, (double?, double?)>
        {
            ["B4-08"] = (0.85, null),
            ["K-01"] = (null, 31),
        });
        Assert.Empty(original.ChangedThresholds);
        Assert.True(rules.Rule("B4-08")!.ThresholdChanged);
        Assert.Equal(["B4-08", "K-01"], rules.ChangedThresholds.Select(r => r.Code));
        foreach (var code in new[] { "B4-08", "K-01" })
        {
            var wb = Tt05Fixture.Read($"loi/{code}.xlsx");
            Assert.Equal(code, Assert.Single(Tt05Checker.Check(wb, original)).Code);
            Assert.Empty(Tt05Checker.Check(wb, rules));
        }

        var clean = Tt05Fixture.Read("loi/B4-08-2.xlsx");
        var bytes = Tt05CheckWorkbook.Build(clean, Tt05Checker.Check(clean, rules), "test.xlsx", Tt05Catalog.Default, rules);
        var summary = SpreadsheetImport.ReadWorkbook(bytes).Sheet(Tt05CheckWorkbook.SummarySheet)!;
        Assert.Contains("0.2", (string)summary.Cell(1, 0)!, StringComparison.Ordinal);
        Assert.DoesNotContain("dự thảo", (string)summary.Cell(1, 0)!, StringComparison.Ordinal);
        for (var i = 0; i < rules.Rules.Count; i++)
        {
            var rule = rules.Rules[i];
            Assert.Equal(rule.Code, summary.Cell(i + 7, 0));
            if (rule.Threshold.HasValue)
            {
                Assert.Equal(rule.Threshold.Value, summary.Cell(i + 7, 3));
                Assert.Equal(rule.MinDenominator, summary.Cell(i + 7, 4));
                Assert.Equal(rule.ThresholdChanged ? "đã chỉnh, khác mặc định" : "Mặc định", summary.Cell(i + 7, 5));
            }
        }
    }

    /// <summary>QĐ-T91: hai mốc ức chế là hai phát hiện có tên riêng, ở kết quả kiểm tra, Excel góp ý và phần gửi sang Word, PowerPoint.</summary>
    [Fact]
    public void ViralSuppressionMilestonesAreSeparateFindings()
    {
        string[] names = ["Tỷ lệ ức chế tải lượng thấp ở mốc 6 tháng", "Tỷ lệ ức chế tải lượng thấp ở lần xét nghiệm hằng năm"];
        var wb = Tt05Fixture.Read("loi/B4-08-6.xlsx");
        var found = Tt05Checker.Check(wb);
        Assert.Equal(names, found.Select(f => f.Part));
        Assert.Equal(["CA10", "CO10"], found.Select(f => Assert.Single(f.Cells)));
        Assert.Equal(["CA10 · 17 so với 20, lệch -3, tỷ lệ 85%, ngưỡng 90%", "CO10 · 20 so với 40, lệch -20, tỷ lệ 50%, ngưỡng 90%"], found.Select(f => Assert.Single(f.Details)));

        var sheet = SpreadsheetImport.ReadWorkbook(Tt05CheckWorkbook.Build(wb, found, "x.xlsx", Tt05Catalog.Default, Tt05RuleSet.Default)).Sheet("Kết quả kiểm tra")!;
        Assert.Equal(names, Enumerable.Range(0, sheet.Range!.Value.EndRow + 1).SelectMany(r => Enumerable.Range(0, 15).Select(c => sheet.Cell(r, c) as string)).Where(names.Contains));

        var file = new Tt05Source(1, "x.xlsx", wb);
        var flags = new Tt05Flags([file], new Tt05Series([file]), [(1, found)]);
        var issues = flags.Issues(AreaCatalog.Default.Provinces.Select(p => p.Name).Single(p => p.EndsWith("Hà Nội", StringComparison.Ordinal)), facilities: false, [new(2026, 2)], new HashSet<string>());
        Assert.Equal(names, issues.Select(i => i.Name));
    }

    /// <summary>Ô lỗi, công thức chưa lưu kết quả: báo S-06 đúng ô, không coi là trống, không đem đi so. Chuỗi rỗng do công thức vẫn là ô trống.</summary>
    [Fact]
    public void ErrorCellsAndUnsavedFormulasAreReportedAndNeverUsed()
    {
        var wb = Tt05Fixture.Read("loi/S-06-3.xlsx");
        var row = wb.Sheet("Bảng 9")!.Blocks[0].Rows[0];
        Assert.Equal((null, null, "#DIV/0!", "Công thức chưa lưu kết quả"), (row.Numbers[3], row.Numbers[4], row.Text(3), row.Text(4)));
        var empty = wb.Sheet("Bảng 8")!.Blocks[0].Rows[0];
        Assert.Equal((null, null), (empty.Numbers[3], empty.Text(3)));
        Assert.Equal(
            ["F10 · 9007199254740992, quá lớn nên không còn chính xác", "G10 · Số đang lưu dạng chữ", "C10 · Ô lỗi Excel #DIV/0!", "D10 · Công thức chưa lưu kết quả"],
            Tt05Checker.Check(wb).Where(f => f.Code == "S-06").SelectMany(f => f.Details));
        // Bộ đọc chung vẫn trả null cho hai ô đó, nên HIV INFO và HMED đọc như cũ.
        var raw = SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes("loi/S-06-3.xlsx")).Sheet("Bảng 9")!;
        Assert.Equal((null, null), (raw.Cell(9, 2), raw.Cell(9, 3)));
        Assert.Equal(("#DIV/0!", RawSheet.NoResult, null), (raw.Fault(9, 2), raw.Fault(9, 3), raw.Fault(9, 1)));
    }

    /// <summary>Dòng trước nhãn quý đầu tiên: báo S-02 đúng biểu và ô cột B, còn sau khi lưu và đọc lại hồ sơ.</summary>
    [Fact]
    public void RowsBeforeTheFirstQuarterLabelAreReported()
    {
        var wb = Tt05Fixture.Read("loi/S-02-3.xlsx");
        Assert.Equal([new Tt05LooseRow("Trạm Y tế Giả 09", 9)], wb.Sheet("Bảng 9")!.Loose!);
        var stored = JsonSerializer.Deserialize<Tt05Sheet>(JsonSerializer.Serialize(wb.Sheet("Bảng 9")))!;
        Assert.Equal(wb.Sheet("Bảng 9")!.Loose!, stored.Loose!);
        Assert.DoesNotContain("Loose", JsonSerializer.Serialize(wb.Sheet("Bảng 8")), StringComparison.Ordinal);
        var f = Assert.Single(Tt05Checker.Check(wb));
        Assert.Equal(("S-02", "Bảng 9", "B9"), (f.Code, f.Sheet, Assert.Single(f.Cells)));
    }

    [Theory]
    [InlineData("Quý 3/2026")]
    [InlineData("quý 3 / 2026")]
    [InlineData("Quý 3 năm 2026")]
    [InlineData("Quý 3 - Năm 2026")]
    public void QuarterLabelsAreAccepted(string label) => Assert.Equal(new Tt05Period(2026, 3), Tt05Period.Parse(label));

    [Theory]
    [InlineData("Quý 5/2026")]
    [InlineData("Quý 3/26")]
    [InlineData("Quý 3 2026")]
    [InlineData("Quý 32026")]
    public void OtherLabelsAreRejected(string label) => Assert.Null(Tt05Period.Parse(label));

    [Theory]
    [InlineData("B4-08")]
    [InlineData("K-01")]
    public void EqualityAndSmallDenominatorDoNotTrigger(string code)
    {
        Assert.Empty(Tt05Checker.Check(Tt05Fixture.Read($"loi/{code}-2.xlsx")));
        Assert.Empty(Tt05Checker.Check(Tt05Fixture.Read($"loi/{code}-3.xlsx")));
    }

    [Fact]
    public void BackCrossesYearsButCumulativeCountsResetInQuarterOne()
    {
        var q1 = new Tt05Period(2026, 1);
        Assert.Equal(new Tt05Period(2025, 4), q1.Back(1));
        Assert.Equal(new Tt05Period(2024, 4), q1.Back(5));
        var original = Tt05Fixture.Read("loi/B1-03.xlsx").Sheet("Bảng 1")!;
        var sheet = original with
        {
            Blocks = [original.Blocks[0] with { Label = q1.Label }, original.Blocks[1] with { Label = q1.Previous.Label }],
        };
        Assert.Single(Tt05Checker.Check(new Tt05Workbook([original])), f => f.Code == "B1-03");
        Assert.Empty(Tt05Checker.Check(new Tt05Workbook([sheet])));
    }

    [Fact]
    public void LevelAndEnabledComeFromData()
    {
        var wb = Tt05Fixture.Read("loi/B4-02.xlsx");
        var finding = Assert.Single(Tt05Checker.Check(wb));
        Assert.Equal(Tt05Level.L, finding.Level);

        var relaxed = Tt05RuleSet.Default.With(new Dictionary<string, (Tt05Level?, bool?)> { ["B4-02"] = (Tt05Level.R, null) });
        Assert.Equal(Tt05Level.R, Assert.Single(Tt05Checker.Check(wb, relaxed)).Level);

        var off = Tt05RuleSet.Default.With(new Dictionary<string, (Tt05Level?, bool?)> { ["B4-02"] = (null, false) });
        Assert.Empty(Tt05Checker.Check(wb, off));
    }

    [Fact]
    public void BadRuleDataIsRejected()
    {
        static Tt05RuleSet Load(string json) => Tt05RuleSet.Load(new MemoryStream(System.Text.Encoding.UTF8.GetBytes(json)));

        Assert.Throws<FormatException>(() => Load("""
            {"version":"x","rules":[{"code":"A","level":"L","kind":"cells","sheet":"Bảng 1","title":"t","checks":[{"op":"eq","lhs":["q+1"],"rhs":["3"]}]}]}
            """));
        Assert.Throws<FormatException>(() => Load("""
            {"version":"x","rules":[{"code":"A","level":"L","kind":"builtin","title":"t"},{"code":"A","level":"R","kind":"builtin","title":"t"}]}
            """));
        Assert.Throws<FormatException>(() => Load("""
            {"version":"x","rules":[{"code":"A","level":"L","kind":"cells","sheet":"Bảng 1","title":"t","checks":[{"op":"ne","lhs":["3"],"rhs":["4"]}]}]}
            """));
    }

    [Fact]
    public void CheckWorkbookHighlightsFindingCells()
    {
        var wb = Tt05Fixture.Read("loi/B1-01.xlsx");
        var findings = Tt05Checker.Check(wb);
        var bytes = Tt05CheckWorkbook.Build(wb, findings, "B1-01.xlsx");
        var back = SpreadsheetImport.ReadWorkbook(bytes);
        Assert.Equal(Tt05CheckWorkbook.SummarySheet, back.SheetNames[0]);
        Assert.Equal(10, back.SheetNames.Count);
        var summary = back.Sheet(Tt05CheckWorkbook.SummarySheet)!;
        Assert.Equal("B1-01", summary.Cell(3, 0));
        Assert.Equal("V10", summary.Cell(3, 5));

        // Biểu dựng lại đọc được như tệp gốc: cùng số liệu, nên cùng phát hiện.
        var reread = Tt05Parser.Parse(back);
        Assert.Empty(Tt05Checker.CrossCheck(reread, wb));
        Assert.Equal(findings.Select(f => (f.Code, f.Unit, f.Period)), Tt05Checker.Check(reread).Select(f => (f.Code, f.Unit, f.Period)));

        // Ô V10 của Bảng 1 được tô.
        var parts = new System.IO.Compression.ZipArchive(new MemoryStream(bytes));
        var sheetXml = new StreamReader(parts.GetEntry("xl/worksheets/sheet2.xml")!.Open()).ReadToEnd();
        var styled = System.Text.RegularExpressions.Regex.Match(sheetXml, "<c r=\"V10\"[^>]*s=\"(\\d+)\"");
        var plain = System.Text.RegularExpressions.Regex.Match(sheetXml, "<c r=\"U10\"[^>]*?(?: s=\"(\\d+)\")?[ />]");
        Assert.True(styled.Success, "V10 không có kiểu ô");
        Assert.NotEqual(styled.Groups[1].Value, plain.Groups[1].Value);
    }

    [Fact]
    public void UnreadableSheetIsExplainedInCheckWorkbook()
    {
        var wb = Tt05Fixture.Read("loi/S-01-2.xlsx");
        var back = SpreadsheetImport.ReadWorkbook(Tt05CheckWorkbook.Build(wb, Tt05Checker.Check(wb), "S-01-2.xlsx"));
        var b3 = back.Sheet("Bảng 3")!;
        Assert.StartsWith("Tiêu đề cột khác mẫu", (string)b3.Cell(0, 0)!, StringComparison.Ordinal);
        Assert.Equal("Số bệnh nhân HIV (+) > Tổng", b3.Cell(1, 0));
        Assert.Equal("S-01_kiem_tra.xlsx", Tt05CheckWorkbook.SuggestedName("S-01.xlsx"));
    }

    private static string Key(string code, string sheet, string? period, string? unit, IEnumerable<string> cells) =>
        $"{code}|{sheet}|{period ?? "null"}|{unit ?? "null"}|{string.Join(",", cells.Order(StringComparer.Ordinal))}";

    private static string Str(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "null";

    private static IEnumerable<string> Cells(JsonElement e) =>
        e.TryGetProperty("cells", out var c) ? c.EnumerateArray().Select(x => x.GetString()!) : [];
}
