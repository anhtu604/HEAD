using System.Text.Json;
using Head.Engine.Linkage;
using Head.Import.Xlsx;
using static Head.Parity.Tests.LinkageParityTests;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp phần Sổ A6, đối soát tử vong và chuỗi 95-95-95 với HEAD 1.0 (<c>oracle/linkage-probes.cjs</c>): đọc từng tệp Sổ
/// A6 giả (<see cref="A6Register"/>, kể cả tệp lỗi), gộp các tệp của mỗi lượt, đối soát tử vong TH1–TH6
/// (<see cref="DeathReconciler"/>), ánh xạ nguyên nhân tử vong (<see cref="DeathCause"/>), quần thể và chuỗi 95-95-95 theo
/// các bộ lọc, cả nguồn TT05 với bản ghi của app (<see cref="Cascade"/>).
/// </summary>
public sealed class DeathParityTests
{
    private static readonly Lazy<Dictionary<string, (List<A6Row>? Rows, string? Error)>> A6Files = new(() =>
    {
        var result = new Dictionary<string, (List<A6Row>?, string?)>(StringComparer.Ordinal);
        foreach (var file in Root.GetProperty("a6Files").EnumerateArray())
        {
            var name = file.GetProperty("name").GetString()!;
            try
            {
                result[name] = (A6Register.Parse(XlsxReader.ReadAll(File.ReadAllBytes(Path.Combine(DataDirectory, name))), CurrentYear), null);
            }
            catch (A6ParseException ex)
            {
                result[name] = (null, ex.Message);
            }
        }

        return result;
    });

    private static JsonNodeComparer Compare => new();

    // Như parseFiles của worker: lỗi của một tệp dừng cả lệnh, thông báo kèm số thứ tự tệp.
    private static (List<A6Row> Rows, string? Error) Merged(JsonElement job)
    {
        if (!job.GetProperty("includeA6").GetBoolean())
        {
            return ([], null);
        }

        var sources = new List<List<A6Row>>();
        var i = 0;
        foreach (var f in job.GetProperty("a6Files").EnumerateArray())
        {
            i++;
            var (rows, error) = A6Files.Value[f.GetString()!];
            if (rows is null)
            {
                return ([], "Sổ A6 (tệp " + i + "): " + error);
            }

            sources.Add(rows);
        }

        return (A6Register.Merge(sources), null);
    }

    private static DeathSummary Deaths(JsonElement job, List<A6Row> a6)
    {
        var deaths = DeathReconciler.Reconcile(Hiv.Value.Records, Hmed.Value.Patients, a6, Link.Value, job.GetProperty("cutoff").GetString(),
            Hmed.Value.MaxVisitDate, CurrentYear);
        DeathReconciler.AddViews(deaths, Hiv.Value.Records, Hmed.Value.Patients, a6);
        return deaths;
    }

    [Fact]
    public void ParseA6_matches_head10_for_every_file()
    {
        var miss = new Mismatches("parseA6");
        foreach (var file in Root.GetProperty("a6Files").EnumerateArray())
        {
            var name = file.GetProperty("name").GetString()!;
            var (rows, error) = A6Files.Value[name];
            if (file.TryGetProperty("error", out var expectedError))
            {
                miss.Check(error == expectedError.GetString(), () => $"{name}: lỗi {Oracle.Show(expectedError.GetString())}, C# {Oracle.Show(error)}");
                continue;
            }

            miss.Check(rows is not null, () => $"{name}: C# báo lỗi {Oracle.Show(error)}");
            var d = Compare.Diff(file.GetProperty("rows"), rows);
            miss.Check(d is null, () => $"{name}: {d}");
        }

        miss.AssertNone();
    }

    [Fact]
    public void Runs_match_head10_for_a6_and_deaths()
    {
        var miss = new Mismatches("mergeA6, reconcileDeaths");
        var errors = 0;
        foreach (var run in Root.GetProperty("runs").EnumerateArray())
        {
            var name = run.GetProperty("name").GetString();
            var job = run.GetProperty("job");
            var (a6, error) = Merged(job);
            if (run.TryGetProperty("error", out var expectedError))
            {
                errors++;
                miss.Check(error == expectedError.GetString(), () => $"{name}: lỗi {Oracle.Show(expectedError.GetString())}, C# {Oracle.Show(error)}");
                continue;
            }

            miss.Check(error is null, () => $"{name}: C# báo lỗi {Oracle.Show(error)}");
            var rows = Compare.Diff(run.GetProperty("a6Rows"), a6);
            miss.Check(rows is null, () => $"{name} Sổ A6 đã gộp: {rows}");
            var deaths = Compare.Diff(run.GetProperty("result").GetProperty("a6Summary"), Deaths(job, a6));
            miss.Check(deaths is null, () => $"{name} đối soát tử vong: {deaths}");
        }

        Assert.True(errors >= 1, "oracle không có lượt lỗi Sổ A6");
        miss.AssertNone();
    }

    [Fact]
    public void MapDeathCause_matches_head10()
    {
        var miss = new Mismatches("mapDeathCause");
        var count = 0;
        foreach (var c in Root.GetProperty("deathCauses").EnumerateArray())
        {
            var icd = c.GetProperty("icd").GetString();
            var cause = c.GetProperty("cause").GetString();
            var d = Compare.Diff(c.GetProperty("result"), DeathCause.Map(icd, cause));
            miss.Check(d is null, () => $"{Oracle.Show(icd)} / {Oracle.Show(cause)}: {d}");
            count++;
        }

        Assert.True(count > 1000, $"chỉ có {count} cặp nguyên nhân tử vong");
        miss.AssertNone();
    }

    private static CascadeFilters Filters(JsonElement f)
    {
        string? S(string name) => f.TryGetProperty(name, out var v) ? v.GetString() : null;
        return new CascadeFilters(S("residence"), S("province"), S("commune"), S("sex"), S("ageGroup"));
    }

    private static Tt05Source Source(JsonElement s)
    {
        object? V(string name) => s.TryGetProperty(name, out var v) ? Value(v) : null;
        IReadOnlyList<string>? L(string name) =>
            s.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Array ? [.. v.EnumerateArray().Select(x => x.GetString()!)] : null;
        return new Tt05Source(V("endDate") as string, V("treated"), V("viralTested"), V("suppressed"), V("period") as string,
            V("periodLabel") as string, L("provinces"), L("missingProvinces"), L("units"));
    }

    [Fact]
    public void Cascade_matches_head10()
    {
        var miss = new Mismatches("cascadePopulation, cascade959595");
        var tt05Records = Hiv.Value.Intake.DedupedRecords.Select(r => HivLinkRecord.MapCase(Hiv.Value.Table.Columns, r, CurrentYear)).ToList();
        var cascades = 0;
        foreach (var run in Root.GetProperty("runs").EnumerateArray())
        {
            if (run.TryGetProperty("error", out _))
            {
                continue;
            }

            var name = run.GetProperty("name").GetString();
            var job = run.GetProperty("job");
            var expected = run.GetProperty("result").GetProperty("population");
            if (expected.ValueKind == JsonValueKind.Null)
            {
                continue;
            }

            var cutoff = job.GetProperty("cutoff").GetString();
            var (a6, _) = Merged(job);
            var population = Cascade.Population(Hiv.Value.Records, Hmed.Value.Patients, Link.Value, Deaths(job, a6), cutoff,
                job.GetProperty("dataCutoff").GetString(), Hmed.Value.MaxVisitDate);
            var d = Compare.Diff(expected, population);
            miss.Check(d is null, () => $"{name} quần thể: {d}");
            foreach (var c in run.GetProperty("cascades").EnumerateArray())
            {
                var actual = Cascade.Compute(population, cutoff, Filters(c.GetProperty("filters")), Value(c.GetProperty("estimate")));
                var r = Compare.Diff(c.GetProperty("result"), actual);
                miss.Check(r is null, () => $"{name} {c.GetProperty("name").GetString()}: {r}");
                cascades++;
            }

            var k = 0;
            foreach (var c in run.GetProperty("tt05").EnumerateArray())
            {
                var actual = Cascade.ComputeTt05(tt05Records, Source(c.GetProperty("source")), Filters(c.GetProperty("filters")), Value(c.GetProperty("estimate")));
                var r = Compare.Diff(c.GetProperty("result"), actual);
                var index = k++;
                miss.Check(r is null, () => $"{name} TT05 {index}: {r}");
                cascades++;
            }
        }

        Assert.True(cascades > 50, $"chỉ có {cascades} lượt 95-95-95");
        miss.AssertNone();
    }
}

public sealed class DeathEdgeParityTests
{
    private static JsonNodeComparer Compare => new();

    private static JsonElement Edges => Root.GetProperty("edges");

    private static List<A6Row> A6(JsonElement rows) => JsonSerializer.Deserialize(rows.GetRawText(), LinkJson.Default.ListA6Row)!;

    [Fact]
    public void MapHivRecord_on_app_records_matches_head10()
    {
        var miss = new Mismatches("mapHivRecord (bản ghi app)");
        var expected = Root.GetProperty("hiv").GetProperty("mappedApp");
        var records = Hiv.Value.Intake.DedupedRecords;
        miss.Check(expected.GetArrayLength() == records.Count, () => $"{expected.GetArrayLength()} hồ sơ, C# {records.Count}");
        for (var i = 0; i < Math.Min(expected.GetArrayLength(), records.Count); i++)
        {
            var d = Compare.Diff(expected[i], HivLinkRecord.MapCase(Hiv.Value.Table.Columns, records[i], CurrentYear));
            var index = i;
            miss.Check(d is null, () => $"hồ sơ {index}: {d}");
        }

        miss.AssertNone();
    }

    [Fact]
    public void Deaths_on_hand_built_records_match_head10()
    {
        var miss = new Mismatches("reconcileDeaths, mergeA6 (dữ liệu tự dựng)");
        var hiv = Edges.GetProperty("deathHiv").EnumerateArray().Select(MapRow).ToList();
        var patients = JsonSerializer.Deserialize(Edges.GetProperty("deathPatients").GetRawText(), Head.Engine.Hmed.HmedJson.Default.ListHmedPatient)!;
        var a6 = A6(Edges.GetProperty("deathA6"));
        var link = Linker.Link([.. hiv.Select(LinkIdentity.Of)], [.. patients.Select(LinkIdentity.Of)], CurrentYear);
        var l = Compare.Diff(Edges.GetProperty("deathLink"), link);
        miss.Check(l is null, () => $"linkRecords: {l}");
        foreach (var c in Edges.GetProperty("deathCases").EnumerateArray())
        {
            var cutoff = c.GetProperty("cutoff").GetString();
            var d = Compare.Diff(c.GetProperty("result"), DeathReconciler.Reconcile(hiv, patients, a6, link, cutoff, null, CurrentYear));
            miss.Check(d is null, () => $"reconcileDeaths @{cutoff}: {d}");
        }

        var merge = Edges.GetProperty("mergeCase");
        var sources = merge.GetProperty("sources").EnumerateArray().Select(A6).ToList();
        var m = Compare.Diff(merge.GetProperty("result"), A6Register.Merge(sources));
        miss.Check(m is null, () => $"mergeA6: {m}");
        miss.AssertNone();
    }
}

/// <summary>So một giá trị C# (ghi JSON bằng <see cref="LinkJson"/>) với JSON của oracle; trả về chỗ lệch đầu tiên.</summary>
internal sealed class JsonNodeComparer
{
    public string? Diff<T>(JsonElement expected, T actual) =>
        HmedParityTests.Diff(HmedParityTests.Node(expected), LinkageParityTests.Node(actual));
}
