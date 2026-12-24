using Head.Engine.Geo;
using Head.Engine.Tt05;
using System.Globalization;

namespace Head.Parity.Tests;

public sealed class Tt05ExplanationTests
{
    [Fact]
    public void AllExplanationsMatchThePublishedGuide()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(dir.FullName, "Head.slnx"))) dir = dir.Parent!;
        var guide = File.ReadAllText(Path.Combine(dir.FullName, "docs/ke-hoach/2.1.0/QUY_TAC_TT05_02.md"));
        var all = Tt05RuleSet.Default.Rules.Select(r => (r.Code, r.Explanation))
            .Concat(Tt05Sources.Rules.Select(r => (r.Code, r.Explanation))).ToDictionary();
        Assert.Equal(73, all.Count);
        foreach (var (code, e) in all)
        {
            string[] fields = [code, e.Label, e.Name, e.Checks, e.Example, e.MayBeValid, e.Action];
            Assert.DoesNotContain(fields, string.IsNullOrWhiteSpace);
            Assert.Contains("| " + string.Join(" | ", fields) + " |", guide, StringComparison.Ordinal);
        }
        var changed = Tt05RuleSet.Default.Rule("B2-08")! with { Threshold = 0.08, MinDenominator = 55 };
        Assert.Contains("8%", changed.Explanation.Checks, StringComparison.Ordinal);
        Assert.Contains("55", changed.Explanation.Checks, StringComparison.Ordinal);
        Assert.Contains("8%", changed.Explanation.MayBeValid, StringComparison.Ordinal);
    }

    [Fact]
    public void PublishedExamplesTriggerTheChecks()
    {
        var wb = Tt05Fixture.Read("g06c/multi.xlsx");
        var tested = new HashSet<string>();
        void Example(string code, int table, params (int Lag, int Column, int Value)[] cells)
        {
            tested.Add(code);
            var example = Tt05RuleSet.Default.Rule(code)!.Explanation.Example;
            var sheet = wb.Sheet("Bảng " + table)!;
            var block = sheet.Blocks.Single();
            var blocks = cells.GroupBy(c => c.Lag).Select(g =>
            {
                Tt05Row Row(string name, int i)
                {
                    var values = new double?[block.Rows.Single().Numbers.Length];
                    foreach (var c in g)
                    {
                        if (c.Value != 0) Assert.Contains(c.Value.ToString(CultureInfo.InvariantCulture), example, StringComparison.Ordinal);
                        values[c.Column] = i == 0 ? c.Value : 0;
                    }
                    return new(name, 10 + i, i + 1, values, null);
                }
                var names = AreaCatalog.Default.Provinces.Select(p => p.Name);
                return block with { Label = new Tt05Period(2026, 4).Back(g.Key).Label,
                    Rows = names.Take(code == "B4-10" ? 34 : 1).Select(Row).ToArray() };
            }).ToArray();
            var input = wb with { Sheets = [sheet with { Blocks = blocks }] };
            Assert.Contains(code, Tt05Checker.Check(input, Tt05RuleSet.Default, national: true).Select(f => f.Code));
        }
        Example("B2-08", 2, (0, 63, 200), (0, 66, 3));
        Example("B3-06", 3, (0, 3, 100), (0, 24, 12));
        Example("B4-05", 4, (2, 23, 20), (0, 72, 32));
        Example("B4-08", 4, (0, 72, 200), (0, 86, 0), (0, 79, 170), (0, 93, 0));
        Example("B4-09", 4, (0, 9, 300), (0, 51, 10), (0, 58, 2));
        Example("B4-10", 4, (0, 37, 500), (0, 44, 430));
        Example("B7-04", 6, (0, 4, 40), (0, 5, 0), (0, 6, 0), (0, 7, 33));
        foreach (var n in new[] { 120, 150 }) Example("B8-03", 8, (1, 15, 100), (0, 3, 30), (0, 9, n));
        Example("B8-04", 8, (0, 9, 200), (0, 15, 120));
        Example("K-01", 4, (1, 23, 40), (0, 23, 70));
        Example("K-02", 4, (4, 23, 100), (0, 23, 45));
        Example("K-03", 4, (1, 65, 400), (0, 65, 340));
        Assert.Equal(Tt05RuleSet.Default.Rules.Count(r => r.Threshold.HasValue), tested.Count);
        foreach (var rule in Tt05Sources.Rules.Where(r => r.Limit.HasValue))
        {
            var (tt, count) = rule.Code switch
            {
                "X-01" => (200, 180), "X-02" => (30, 25), "X-04a" => (150, 120), "X-04b" => (140, 115),
                _ => throw new InvalidOperationException(),
            };
            Assert.Contains($"TT05 {tt}, HMED {count}", rule.Explanation.Example, StringComparison.Ordinal);
            Assert.Equal("Cần rà soát", Tt05Sources.Status(rule, tt, count));
        }
    }
}
