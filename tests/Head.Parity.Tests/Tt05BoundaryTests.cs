using Head.Engine.Tt05;

namespace Head.Parity.Tests;

public sealed class Tt05BoundaryTests
{
    private static Tt05Report Compare(string file, string prior) =>
        new Tt05Checks([new(1, prior, Tt05Fixture.Read($"boundary/{prior}.xlsx")),
            new(2, file, Tt05Fixture.Read($"boundary/{file}.xlsx"))]).Run(2, compareId: 1);

    [Fact]
    public void UnknownAreaCanCompareOnlyWithSameArea()
    {
        Assert.Contains("khác địa giới", Compare("a", "old").Coverage["C-01"].Reasons.Keys);
        Assert.Equal(0, Compare("a", "old").ComparedRows);
        Assert.Contains("khác địa giới", Compare("b", "old").Coverage["B4-03"].Reasons.Keys);
        Assert.Contains("khác địa giới", Compare("blank", "old").Coverage["S-07"].Reasons.Keys);
        Assert.Contains(Compare("b", "a").Findings, f => f.Code == "B4-03");
        Assert.Contains(Compare("blank", "a").Findings, f => f.Code == "S-07");
        Assert.Equal(9, Compare("a", "a").ComparedRows);
    }

    [Fact]
    public void InvalidUnitAffectsOnlyItsParentAndBlock()
    {
        var report = Compare("invalid", "a");
        Assert.Contains(report.Findings, f => f.Code == "S-10");
        Assert.DoesNotContain(report.Findings, f => f.Code == "S-04");
        Assert.Equal("Hà Nội", Assert.Single(report.Findings, f => f.Code == "S-08").Unit);
        foreach (var code in new[] { "S-04", "S-08" })
            Assert.Contains("có dòng không rõ đơn vị", report.Coverage[code].Reasons.Keys);
    }
}
