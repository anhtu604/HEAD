using System.Text.Json;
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
        var found = Tt05Checker.Check(wb).ToList();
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
        Assert.Equal("0.1", rules.Version);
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
