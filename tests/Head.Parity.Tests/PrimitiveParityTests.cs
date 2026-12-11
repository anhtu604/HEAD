using System.Text.Json;
using Head.Engine.Classification;
using Head.Engine.Dates;
using Head.Engine.Geo;
using Head.Engine.Text;

namespace Head.Parity.Tests;

/// <summary>So khớp từng hàm cơ bản của Head.Engine với HEAD 1.0 (oracle/probes.cjs → primitives.oracle.json).</summary>
public sealed class PrimitiveParityTests
{
    private static JsonElement Root => Oracle.Load("primitives.oracle.json");

    private static void StringFunction(string name, Func<string, string> port)
    {
        var miss = new Mismatches(name);
        foreach (var (input, expected) in Oracle.Pairs(Root, name))
        {
            var s = input.GetString()!;
            var want = expected.GetString();
            var got = port(s);
            miss.Check(got == want, () => $"  {Oracle.Show(s)} → C# {Oracle.Show(got)}, JS {Oracle.Show(want)}");
        }

        miss.AssertNone();
    }

    private static void BoolFunction(string name, Func<string, bool> port)
    {
        var miss = new Mismatches(name);
        foreach (var (input, expected) in Oracle.Pairs(Root, name))
        {
            var s = input.GetString()!;
            var want = expected.GetBoolean();
            var got = port(s);
            miss.Check(got == want, () => $"  {Oracle.Show(s)} → C# {got}, JS {want}");
        }

        miss.AssertNone();
    }

    [Fact] public void Clean() => StringFunction("clean", TextNormalizer.Clean);

    [Fact] public void ProvinceKey() => StringFunction("provinceKey", TextNormalizer.ProvinceKey);

    [Fact] public void AlnumKey() => StringFunction("alnumKey", TextNormalizer.AlnumKey);

    [Fact] public void ToneLast() => StringFunction("toneLast", TextNormalizer.ToneLast);

    [Fact] public void HeaderKey() => StringFunction("headerKey", TextNormalizer.HeaderKey);

    [Fact] public void StripProvincePrefix() => StringFunction("stripProvincePrefix", TextNormalizer.StripProvincePrefix);

    [Fact] public void RiskGroup() => StringFunction("riskGroup", HivClassifier.RiskGroup);

    [Fact] public void RiskRaw() => StringFunction("riskRaw", HivClassifier.RiskRaw);

    [Fact] public void RouteGroup() => StringFunction("routeGroup", HivClassifier.RouteGroup);

    [Fact] public void IsMsm() => BoolFunction("isMsm", HivClassifier.IsMsm);

    [Fact] public void IsAlive() => BoolFunction("isAlive", HivClassifier.IsAlive);

    [Fact] public void IsDead() => BoolFunction("isDead", HivClassifier.IsDead);

    [Fact] public void IsOnArt() => BoolFunction("isOnArt", HivClassifier.IsOnArt);

    [Fact] public void IsSecondaryCase() => BoolFunction("isSecondary", ViDateParser.IsSecondaryCase);

    [Fact]
    public void CommuneKeys()
    {
        var miss = new Mismatches("communeKeys");
        foreach (var (input, expected) in Oracle.Pairs(Root, "communeKeys"))
        {
            var s = input.GetString()!;
            var want = expected.EnumerateArray().Select(e => e.GetString()!).ToArray();
            var got = TextNormalizer.CommuneKeys(s);
            miss.Check(got.SequenceEqual(want), () => $"  {Oracle.Show(s)} → C# [{string.Join(", ", got.Select(Oracle.Show))}], JS [{string.Join(", ", want.Select(Oracle.Show))}]");
        }

        miss.AssertNone();
    }

    [Theory]
    [InlineData("parseDate", false)]
    [InlineData("parseDate1904", true)]
    public void ParseDate(string name, bool date1904)
    {
        var miss = new Mismatches(name);
        foreach (var (input, expected) in Oracle.Pairs(Root, name))
        {
            var s = input.GetString()!;
            var want = Oracle.Date(expected);
            var got = ViDateParser.Parse(s, date1904);
            miss.Check(got == want, () => $"  {Oracle.Show(s)} → C# {got?.ToString("O") ?? "null"}, JS {want?.ToString("O") ?? "null"}");
        }

        miss.AssertNone();
    }

    [Theory]
    [InlineData("parseSerial", false)]
    [InlineData("parseSerial1904", true)]
    public void ParseSerial(string name, bool date1904)
    {
        var miss = new Mismatches(name);
        foreach (var (input, expected) in Oracle.Pairs(Root, name))
        {
            var n = Oracle.Number(input);
            var want = Oracle.Date(expected);
            var got = ViDateParser.ParseSerial(n, date1904);
            miss.Check(got == want, () => $"  {n} → C# {got?.ToString("O") ?? "null"}, JS {want?.ToString("O") ?? "null"}");
        }

        miss.AssertNone();
    }

    [Fact]
    public void DateIssue()
    {
        var miss = new Mismatches("dateIssue");
        foreach (var (input, expected) in Oracle.Pairs(Root, "dateIssue"))
        {
            var s = input.GetString()!;
            var want = expected.ValueKind == JsonValueKind.Null ? null : expected.GetProperty("kind").GetString();
            var got = ViDateParser.DetectFormatIssue(s) switch
            {
                null => null,
                DateFormatIssue.MonthDay => "mmdd",
                DateFormatIssue.InvalidCalendar => "invalid_calendar",
                _ => "unrecognized",
            };
            miss.Check(got == want, () => $"  {Oracle.Show(s)} → C# {got ?? "null"}, JS {want ?? "null"}");
        }

        miss.AssertNone();
    }

    [Theory]
    [InlineData("ageGroupNew")]
    [InlineData("ageGroupAlive")]
    public void AgeGroups(string name)
    {
        var miss = new Mismatches(name);
        foreach (var (input, expected) in Oracle.Pairs(Root, name))
        {
            var birthEl = input[0];
            double? birth = birthEl.ValueKind == JsonValueKind.Null ? null : Oracle.Number(birthEl);
            var at = Oracle.Date(input[1]);
            var want = expected.GetString();
            var got = name == "ageGroupNew" ? HivClassifier.AgeGroupNew(birth, at) : HivClassifier.AgeGroupAlive(birth, at);
            miss.Check(got == want, () => $"  {birthEl.GetRawText()}, {at} → C# {got}, JS {want}");
        }

        miss.AssertNone();
    }

    [Fact]
    public void FindColumn()
    {
        var miss = new Mismatches("findColumn");
        foreach (var (input, expected) in Oracle.Pairs(Root, "findColumn"))
        {
            var headers = input[0].EnumerateArray().Select(e => e.GetString()!).ToList();
            var names = input[1].EnumerateArray().Select(e => e.GetString()!).ToList();
            var want = expected.GetString();
            var got = TextNormalizer.FindColumn(headers, names);
            miss.Check(got == want, () => $"  [{string.Join(", ", names)}] → C# {Oracle.Show(got)}, JS {Oracle.Show(want)}");
        }

        miss.AssertNone();
    }

    [Fact]
    public void CommuneLookupByName()
    {
        var lookup = CommuneLookup.LoadDefault();
        var miss = new Mismatches("communeLookup");
        foreach (var (input, expected) in Oracle.Pairs(Root, "communeLookup"))
        {
            var province = input[0].GetString()!;
            var commune = input[1].GetString()!;
            var want = expected.ValueKind == JsonValueKind.Null ? null : expected.GetString();
            var got = lookup.Find(TextNormalizer.ProvinceKey(province), commune);
            miss.Check(got == want, () => $"  {Oracle.Show(province)} / {Oracle.Show(commune)} → C# {got ?? "null"}, JS {want ?? "null"}");
        }

        miss.AssertNone();
    }

    [Fact]
    public void CommuneAmbiguousKeysAndCodes()
    {
        var lookup = CommuneLookup.LoadDefault();
        var want = Root.GetProperty("communeAmbiguousKeys").EnumerateArray()
            .Select(e => (e[0].GetInt32(), e[1].GetString()!)).OrderBy(x => x).ToList();
        var got = lookup.AmbiguousKeys().OrderBy(x => x).ToList();
        Assert.Equal(want, got);

        var miss = new Mismatches("communeByCode");
        foreach (var entry in Root.GetProperty("communeByCode").EnumerateArray())
        {
            var key = entry[0].GetString()!;
            var region = entry[1].GetString();
            var found = lookup.FindByCode(key);
            miss.Check(found == region, () => $"  {key} → C# {found ?? "null"}, JS {region}");
        }

        miss.AssertNone();
    }
}
