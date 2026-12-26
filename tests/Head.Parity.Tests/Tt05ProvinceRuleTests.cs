using Head.Engine.Tt05;

namespace Head.Parity.Tests;

public sealed class Tt05ProvinceRuleTests
{
    private static Tt05Source Sample(int table, int year, params (int Quarter, double? Third, double? Fifth)[] values)
    {
        var book = Tt05Fixture.Read(table == 7 ? "loi/B7-05.xlsx" : "loi/B9-02.xlsx");
        var sheet = book.Sheet($"Bảng {table}")!;
        var block = sheet.Blocks[0];
        var blocks = values.Select(v =>
        {
            var row = block.Rows[0] with { Numbers = block.Rows[0].Numbers.ToArray() };
            row.Numbers[table == 7 ? 3 : 4] = v.Third;
            if (table == 7) row.Numbers[5] = v.Fifth;
            return block with { Label = new Tt05Period(year, v.Quarter).Label,
                Rows = [row, row with { Name = "Cơ sở giả", Row = row.Row + 1 }] };
        });
        return new(1, "test.xlsx", book with { Sheets = [sheet with { Blocks = [.. blocks] }] });
    }

    [Theory]
    [InlineData(50, 1, 1)]
    [InlineData(19, 1, 0)]
    [InlineData(20, 1, 1)]
    [InlineData(101, 2, 0)]
    public void PcrUsesRawRateAndOnlyProvince(int tested, int positive, int count)
    {
        var source = Sample(7, 2026, (1, tested, positive));
        var report = new Tt05Checks([source]).Run(1);
        Assert.Equal(count, report.Findings.Count(f => f.Code == "B7-05"));
        Assert.DoesNotContain(report.Findings, f => f.Code == "B7-05" && f.IsFacility);
    }

    [Fact]
    public void PcrCombinesPairsAcrossFilesAndOnlyCountsInYear()
    {
        var a = Sample(7, 2026, (1, 10, 1), (2, 200, null));
        var b = Sample(7, 2026, (3, 15, 0), (4, null, 40)) with { Id = 2 };
        var checks = new Tt05Checks([a, b]);
        Assert.DoesNotContain(checks.Run(1).Findings, f => f.Code == "B7-05");
        var hit = Assert.Single(checks.Run(2).Findings, f => f.Code == "B7-05");
        Assert.Equal("Năm 2026", hit.Period);
        foreach (var text in new[] { "1/25 trẻ", "quý II/2026", "quý IV/2026" })
            Assert.Contains(text, Assert.Single(hit.Details), StringComparison.Ordinal);

        var early = Sample(7, 2026, (1, 25, 1), (2, 25, 0));
        var finding = Assert.Single(new Tt05Checks([early]).Run(1).Findings, f => f.Code == "B7-05");
        var flags = new Tt05Flags([early], new([early]), [(1, [finding])]);
        for (var q = 1; q <= 4; q++)
            Assert.Equal(q == 4 ? 1 : 0, flags.Issues("Hà Nội", false, Tt05Span.FromStart(2026, q).Quarters, new HashSet<string>(StringComparer.Ordinal)).Count);
    }

    private static Tt05External People(string name, int n) =>
        Tt05Outside.PopulationSource(new Dictionary<string, double>(StringComparer.Ordinal) { [name] = n });

    [Fact]
    public void PopulationUsesQuarterAndStrictBoundary()
    {
        var sample = Sample(9, 2026, (1, 60, null), (2, 61, null));
        var report = new Tt05Checks([sample], People("Hà Nội", 20)).Run(1);
        var hit = Assert.Single(report.Findings, f => f.Code == "B9-02");
        Assert.False(hit.IsFacility);
        Assert.Equal("Quý 2 - Năm 2026", hit.Period);
        Assert.Contains("20 người. Dân số do đơn vị nhập ở màn Báo cáo", Assert.Single(hit.Details), StringComparison.Ordinal);
        Assert.DoesNotContain(new Tt05Checks([sample], People("Hà Nội", 19)).Run(1).Findings, f => f.Code == "B9-02");
        var missing = new Tt05Checks([sample], (_, _, _) => default).Run(1);
        Assert.DoesNotContain(missing.Findings, f => f.Code == "B9-02");
        Assert.Contains("Chưa có dân số của tỉnh", missing.Coverage["B9-02"].Reasons.Keys);
        var fallback = new Tt05Checks([Sample(9, 2026, (1, 50000000, null))]).Run(1);
        Assert.Contains("Dân số trung bình năm 2025", Assert.Single(Assert.Single(fallback.Findings, f => f.Code == "B9-02").Details), StringComparison.Ordinal);
    }

    [Fact]
    public void AFormerProvinceAloneIsNotTheWholeProvince()
    {
        var source = Sample(9, 2024, (1, 500, null));
        var sheet = source.Workbook.Sheets.Single();
        var block = sheet.Blocks.Single();
        var partial = block with { Rows = [block.Rows[0] with { Name = "Tỉnh Kiên Giang" }] };
        var book = source.Workbook with { Sheets = [sheet with { Blocks = [partial] }] };
        var report = new Tt05Checks([source with { Workbook = book }], People("An Giang", 100)).Run(1);
        Assert.DoesNotContain(report.Findings, f => f.Code == "B9-02");
        Assert.Contains("thiếu số của 1 trong 2 tỉnh", Assert.Single(report.Coverage["B9-02"].Reasons).Key, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(2024, false, false)]
    [InlineData(2024, true, true)]
    [InlineData(2026, false, true)]
    public void AnGiangNeedsCurrentBoundary(int year, bool both, bool expected)
    {
        var sample = Sample(9, year, (1, both ? 160 : 320, null));
        var sheet = sample.Workbook.Sheets.Single();
        var block = sheet.Blocks.Single();
        var row = block.Rows[0] with { Name = "Tỉnh An Giang" };
        var data = block with { Rows = both ? [row, row with { Name = "Tỉnh Kiên Giang", Row = row.Row + 1 }] : [row] };
        var book = sample.Workbook with { Sheets = [sheet with { Blocks = [data] }] };
        var report = new Tt05Checks([sample with { Workbook = book }], People("An Giang", 100)).Run(1);
        Assert.Equal(expected ? 1 : 0, report.Findings.Count(f => f.Code == "B9-02"));
        if (!expected) Assert.NotEmpty(report.Coverage["B9-02"].Reasons);
    }
}
