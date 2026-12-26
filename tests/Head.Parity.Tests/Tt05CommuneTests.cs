using System.Text.Json;
using Head.Engine.Geo;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Tt05;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>
/// G10b: tệp "Xuất theo biểu" của tài khoản xã. Số đúng và phát hiện mong đợi lấy từ <c>oracle/out/tt05/xa/manifest.json</c>, do bộ sinh
/// tính thẳng từ số giả, không đọc lại tệp.
/// </summary>
public sealed class Tt05CommuneTests
{
    private static readonly JsonElement Manifest = JsonDocument.Parse(Tt05Fixture.Bytes("xa/manifest.json")).RootElement;
    private static readonly string Commune = Text("commune"), Station = Text("station"), Hospital = Text("hospital");
    private static readonly Tt05Period Q1 = new(2026, 1), Q2 = new(2026, 2), Q3 = new(2026, 3);

    private static string Text(string name) => Manifest.GetProperty(name).GetString()!;

    private static JsonElement Entry(string file) => Manifest.GetProperty("files").EnumerateArray().Single(f => f.GetProperty("file").GetString() == file);

    private static Tt05Workbook Read(string file) => Tt05Fixture.Read("xa/" + file);

    private static Tt05Combined Combine(params string[] files) =>
        Tt05Combined.Combine([.. files.Select((f, i) => new Tt05Source(i + 1, f, Read(f)))]);

    public static TheoryData<string> Files() => [.. Manifest.GetProperty("files").EnumerateArray().Select(f => f.GetProperty("file").GetString()!)];

    /// <summary>Các tệp có ghi sẵn phát hiện mong đợi.</summary>
    public static TheoryData<string> CheckedFiles() => [.. Files().Select(f => f.Data).Where(f => Entry(f).GetProperty("expect").ValueKind == JsonValueKind.Array)];

    [Theory]
    [MemberData(nameof(CheckedFiles))]
    public void FindingsMatchManifest(string file)
    {
        static string Key(string code, string sheet, string? period, string? unit, IEnumerable<string> cells) =>
            $"{code}|{sheet}|{period}|{unit}|{string.Join(",", cells.Order(StringComparer.Ordinal))}";
        var want = Entry(file).GetProperty("expect").EnumerateArray().Select(e => Key(e.GetProperty("rule").GetString()!, e.GetProperty("sheet").GetString()!,
            e.GetProperty("period").GetString(), e.GetProperty("unit").GetString(), e.GetProperty("cells").EnumerateArray().Select(c => c.GetString()!)));
        var got = Tt05Checker.Check(Read(file)).Select(f => Key(f.Code, f.Shown, f.Period, f.Unit, f.Cells));
        Assert.Equal(want.Order(StringComparer.Ordinal), got.Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("xa-1.xlsx")]
    [InlineData("xa-2.xlsx")]
    [InlineData("xa-ba-dong.xlsx")]
    [InlineData("xa-1.xlsx", "xa-2.xlsx")]
    [InlineData("xa-2.xlsx", "xa-1.xlsx")]
    public void CommuneNumbersComeFromTheFirstCommuneRow(params string[] files)
    {
        var combined = Combine(files);
        var series = new Tt05Series([.. files.Select((f, i) => new Tt05Source(i + 1, f, Read(f)))]);
        var periods = Entry(files[0]).GetProperty("values").EnumerateObject().ToList();
        Assert.Equal([Q1, Q2, Q3], combined.Periods);
        Assert.Equal([Commune], combined.Provinces);
        var compared = 0;
        foreach (var period in periods)
        foreach (var sheet in period.Value.EnumerateObject())
        {
            var at = Tt05Period.Parse(period.Name)!.Value;
            var want = sheet.Value.EnumerateArray().Select(v => v.ValueKind == JsonValueKind.Null ? (double?)null : v.GetDouble()).ToArray();
            Assert.Equal(want, combined.Row(sheet.Name, at, Commune)!.Numbers[3..]);
            var number = sheet.Name[^1];
            for (var c = 0; c < want.Length; c++) Assert.Equal(want[c], series.Value(new(Commune, null), at, $"{number}.{c + 3}"));
            compared++;
        }

        Assert.Equal(3 * 8, compared);
    }

    [Fact]
    public void RenumberedSheetsAreRecognisedByHeaderAndReportedByFileName()
    {
        var wb = Read("xa-2.xlsx");
        Assert.Equal(Commune, wb.Commune);
        Assert.Equal(8, wb.ReadableSheets);
        Assert.Equal(("Bảng 7", "Bảng 8"), (wb.Sheet("Bảng 8")!.Shown, wb.Sheet("Bảng 9")!.Shown));
        Assert.Equal(Tt05SheetStatus.Missing, wb.Sheet("Bảng 7")!.Status);
        var report = new Tt05Checks([new(1, "", wb)]).Run(1);
        Assert.Contains(Tt05Communes.NoEarlyDiagnosis, report.Notices);
        Assert.DoesNotContain(report.Findings, f => f.Code == "S-01");

        // Tệp tỉnh cũng nhận theo tiêu đề, nhưng thiếu Bảng 7 vẫn là thiếu biểu.
        var province = Read("tinh-thieu-7.xlsx");
        Assert.Null(province.Commune);
        Assert.Equal("Bảng 7", province.Sheet("Bảng 8")!.Shown);
        Assert.Equal("Bảng 7", Assert.Single(Tt05Checker.Check(province)).Sheet);
    }

    [Fact]
    public void NoTemplateMatchesTheHeaderOfAnother()
    {
        // Nhận biểu theo tiêu đề chỉ an toàn khi không biểu nào chứa trọn các cột của biểu khác.
        var sheets = Tt05Catalog.Default.Sheets;
        foreach (var a in sheets)
        foreach (var b in sheets.Where(b => b != a))
            Assert.NotEmpty(a.Columns.Select(c => (c.Path, c.Occurrence)).Except(b.Columns.Select(c => (c.Path, c.Occurrence))));
    }

    [Fact]
    public void DifferenceNamesEveryUnitAndKeepsBlankApartFromZero()
    {
        var findings = Tt05Checker.Check(Read("xa-2.xlsx")).Where(f => f.Code == "XA-01").ToList();
        Assert.All(findings, f => Assert.Equal(Tt05Level.R, f.Level));
        string Media(Tt05Period q) => findings.Single(f => f.Sheet == "Bảng 9" && f.Period == q.Label).Details[0];
        Assert.EndsWith($"Xã 4, các đơn vị cộng 0 ({Station} 0), chênh 4. HEAD dùng số của dòng xã", Media(Q2), StringComparison.Ordinal);
        Assert.EndsWith($"Xã 0, các đơn vị cộng 3 ({Station} 3), chênh 3. HEAD dùng số của dòng xã", Media(Q1), StringComparison.Ordinal);
        Assert.EndsWith($"Xã 5, đơn vị chưa có số ({Station} chưa có số). HEAD dùng số của dòng xã", Media(Q3), StringComparison.Ordinal);
        // Bệnh viện có số, trạm trống: nêu rõ trạm chưa có số.
        var tests = findings.Single(f => f.Sheet == "Bảng 2" && f.Period == Q3.Label);
        Assert.All(tests.Details, d => Assert.Contains($"{Station} chưa có số; {Hospital} ", d, StringComparison.Ordinal));
    }

    [Fact]
    public void SecondRowWithTheCommuneNameIsKeptApart()
    {
        var wb = Read("xa-2.xlsx");
        var block = wb.Sheet("Bảng 2")!.Blocks.Single(b => b.Period == Q2);
        var second = Assert.Single(Tt05Communes.Extras(block));
        Assert.Equal([Station, Hospital], Tt05Units.Entries(block).Where(e => e.Key.Facility is not null).Select(e => e.Key.Facility));
        Assert.DoesNotContain(Tt05Units.Entries(block), e => e.Row.Row == second.Row);
        var found = Assert.Single(Tt05Checker.Check(wb), f => f.Code == "XA-02");
        Assert.Equal((Tt05Level.R, Commune, "Bảng 2", Q2.Label), (found.Level, found.Unit, found.Shown, found.Period));
        Assert.Equal($"FO{second.Row} · Tổng · Số lượt người được xét nghiệm HIV · Tổng số: Dòng thứ hai trùng tên xã ghi {second.Numbers[171]}. HEAD chưa dùng số này", found.Details.Single(d => d.StartsWith("FO", StringComparison.Ordinal)));
        Assert.DoesNotContain(Tt05Checker.Check(wb), f => f.Code == "S-03");
        // Ba dòng: báo S-03, dòng đầu vẫn là số của xã.
        Assert.Contains(Tt05Checker.Check(Read("xa-ba-dong.xlsx")), f => f.Code == "S-03" && f.Unit == Commune && f.Details[0] == "Bảng 2 · tên xã có 3 dòng");
    }

    [Fact]
    public void BlankCellsStayBlank()
    {
        var wb = Read("xa-2.xlsx");
        Assert.All(wb.Sheet("Bảng 4")!.Blocks.SelectMany(b => b.Rows), r => Assert.True(r.AllBlank));
        Assert.Null(Combine("xa-2.xlsx").Value("Bảng 4", Q2, Commune, 65));
        // Trạm trống cả quý 3; quý 2 có số 0 thật ở biểu truyền thông.
        var unit = new Tt05UnitKey(Commune, Station);
        Assert.Null(Combine("xa-2.xlsx").Row("Bảng 9", Q3, unit)!.Numbers[3]);
        Assert.Equal(0d, Combine("xa-2.xlsx").Row("Bảng 9", Q2, unit)!.Numbers[3]);
    }

    [Fact]
    public void QuarterComparisonsRunForACommuneButNotAcrossTheMerge()
    {
        var wb = Read("xa-1.xlsx");
        var report = new Tt05Checks([new(1, "", wb)]).Run(1);
        Assert.True(report.Coverage["B8-03"].Ran > 0);
        Assert.DoesNotContain(report.Coverage["B8-03"].Reasons.Keys, k => k.Contains("địa giới", StringComparison.Ordinal));
        // Chuyển ba quý về hai bên mốc 1/7/2025.
        var moved = wb with { Sheets = [.. wb.Sheets.Select(s => s with { Blocks = [.. s.Blocks.Select(b => b with { Label = b.Period!.Value.Back(3).Label })] })] };
        Assert.Contains("Khác địa giới xã với Quý 2 năm 2025", new Tt05Checks([new(1, "", moved)]).Run(1).Coverage["B8-03"].Reasons.Keys);
    }

    [Fact]
    public void CommuneRulesReplaceProvinceOnlyRules()
    {
        var province = Read("tinh-thieu-7.xlsx");
        Assert.Same(Tt05RuleSet.Default, Tt05RuleSet.Default.For(province));
        var rules = Tt05RuleSet.Default.For(Read("xa-1.xlsx"));
        var codes = rules.Rules.Select(r => r.Code).ToList();
        Assert.Equal(["XA-01", "XA-02"], codes.Except(Tt05RuleSet.Default.Rules.Select(r => r.Code)));
        Assert.Equal(["B4-06b", "B4-10", "B6-04", "B7-01", "B7-02", "B7-03", "B7-05", "B9-02", "S-04", "S-08"], Tt05RuleSet.Default.Rules.Select(r => r.Code).Except(codes).Order(StringComparer.Ordinal));
        foreach (var r in rules.Rules)
        {
            var e = r.Explanation;
            Assert.DoesNotContain([e.Name, e.Checks, e.Example, e.MayBeValid, e.Action, r.Condition, r.Advice, r.Title], string.IsNullOrWhiteSpace);
            // Tệp xã đánh số khác, nên lời giải thích không nhắc Bảng 7, 8, 9 của mẫu.
            Assert.DoesNotMatch("Bảng [789]", string.Join(" ", e.Name, e.Checks, e.Example, e.Action, r.Condition));
        }

        Assert.NotEmpty(rules.Rule("B8-01")!.Comparisons);
    }

    [Fact]
    public void AreaIsMatchedWithDiacriticsAndProvince()
    {
        TierArea Area(string name) => new("92", "Thành phố Cần Thơ", "1", name);
        Assert.Equal(Tt05CommuneMatch.Same, Tt05Communes.Match(Commune, Area(Commune)));
        Assert.Equal(Tt05CommuneMatch.Same, Tt05Communes.Match(Commune.ToUpperInvariant() + " ", Area(Commune)));
        Assert.Equal(Tt05CommuneMatch.Different, Tt05Communes.Match(Text("other"), Area(Commune)));
        var names = AreaCatalog.Default.Provinces.SelectMany(p => p.Communes.Select(c => c.Name)).GroupBy(n => n).ToList();
        Assert.Equal(Tt05CommuneMatch.Same, Tt05Communes.Match(names.First(g => g.Count() == 1).Key, Area(names.First(g => g.Count() == 1).Key)));
        var twice = names.First(g => g.Count() > 1).Key;
        Assert.Equal(Tt05CommuneMatch.Ambiguous, Tt05Communes.Match(twice, Area(twice)));
        Assert.True(Tt05Communes.Provinces(twice).Count > 1);
    }

    [Fact]
    public void SameQuarterInTwoFilesIsAskedOnlyWhenNumbersDiffer()
    {
        Tt05Source S(long id, string file) => new(id, file, Read(file));
        Assert.Empty(Tt05CommuneFiles.Resolve([S(1, "xa-1.xlsx"), S(2, "xa-2.xlsx")], []).Choices);

        Tt05Source[] files = [S(1, "xa-2.xlsx"), S(2, "xa-1-khac-so.xlsx")];
        var open = Tt05CommuneFiles.Resolve(files, []);
        var ask = Assert.Single(open.Choices);
        Assert.Equal((Q2, null), (ask.Period, ask.Chosen));
        double? People(IReadOnlyList<Tt05Source> used) => Tt05Combined.Combine(used).Value("Bảng 9", Q2, Commune, 4);
        Assert.Null(People(open.Used));
        Assert.Equal([Q1, Q3], Tt05Combined.Combine(open.Used).Periods);
        Assert.Equal(60, People(Tt05CommuneFiles.Resolve(files, [new(Q2.Label, 1, [1, 2])]).Used));
        Assert.Equal(61, People(Tt05CommuneFiles.Resolve(files, [new(Q2.Label, 2, [1, 2])]).Used));
        // Có thêm tệp sau khi chọn thì hỏi lại.
        Assert.Null(Assert.Single(Tt05CommuneFiles.Resolve([.. files, S(3, "xa-1.xlsx")], [new(Q2.Label, 1, [1, 2])]).Choices).Chosen);
    }

    [Fact]
    public void CheckWorkbookKeepsFileSheetNamesAndRows()
    {
        var wb = Read("xa-2.xlsx");
        var report = new Tt05Checks([new(1, "", wb)]).Run(1);
        var bytes = Tt05CheckWorkbook.Build(wb, report.Findings, "xa-2.xlsx", Tt05Catalog.Default, Tt05RuleSet.Default, report);
        var book = SpreadsheetImport.ReadWorkbook(bytes);
        Assert.Equal([Tt05CheckWorkbook.SummarySheet, .. Enumerable.Range(1, 8).Select(i => "Bảng " + i)], book.SheetNames);
        var source = SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes("xa/xa-2.xlsx"));
        for (var r = 8; r <= source.Sheet("Bảng 8")!.Range!.Value.EndRow; r++)
        for (var c = 1; c < 4; c++)
            Assert.Equal(Blank(source.Sheet("Bảng 8")!.Cell(r, c)), Blank(book.Sheet("Bảng 8")!.Cell(r, c)));
        var rows = Enumerable.Range(3, report.Findings.Count).Select(r => (Code: book.Sheet(Tt05CheckWorkbook.SummarySheet)!.Cell(r, 0), Sheet: book.Sheet(Tt05CheckWorkbook.SummarySheet)!.Cell(r, 2))).ToList();
        Assert.Contains((Code: (object?)"XA-01", Sheet: (object?)"Bảng 7"), rows);
        Assert.DoesNotContain((Code: (object?)"XA-01", Sheet: (object?)"Bảng 9"), rows);

        static object? Blank(object? v) => v is "" ? null : v;
    }

    [Fact]
    public void ProvinceJsonIsUnchanged()
    {
        // Hồ sơ đã lưu và tệp tỉnh không có trường mới.
        var json = JsonSerializer.Serialize(Tt05Fixture.Read("tw.xlsx"), Tt05Json.Default.Tt05Workbook);
        Assert.DoesNotContain("\"commune\"", json, StringComparison.Ordinal);
        Assert.DoesNotContain("\"fileName\"", json, StringComparison.Ordinal);
        var commune = Read("xa-2.xlsx");
        var back = JsonSerializer.Deserialize(JsonSerializer.Serialize(commune, Tt05Json.Default.Tt05Workbook), Tt05Json.Default.Tt05Workbook)!;
        Assert.Equal((Commune, "Bảng 7"), (back.Commune, back.Sheet("Bảng 8")!.Shown));
    }
}
