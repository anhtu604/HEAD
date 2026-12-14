using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Domain.Tables;
using Head.Engine.Hmed;
using Head.Engine.Intake;
using Head.Engine.Linkage;
using Head.Import;
using Head.Import.Xlsx;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp phần ghép HIV INFO – HMED với HEAD 1.0 (<c>oracle/linkage-probes.cjs</c>, bước G1): tệp HIV INFO giả nạp bằng
/// <see cref="CaseIntake"/>, dòng gốc đã gộp trùng đọc bằng <see cref="HivLinkRecord.Map"/>; sáu tệp HMED giả đọc, gộp bằng
/// <see cref="HmedParser"/>, <see cref="HmedMerge"/>; ở mỗi lượt của tuyến xã và tuyến tỉnh: kết quả ghép 5 tầng
/// (<see cref="Linker"/>), bảng so sánh song song và đối soát từng cặp (<see cref="LinkCheck"/>), bộ dữ liệu chung và
/// bảng đếm (<see cref="CombinedSet"/>).
/// </summary>
public sealed class LinkageParityTests
{
    internal const int CurrentYear = 2026;

    private static readonly DateOnly ExportDate = new(2026, 12, 1);

    internal static JsonElement Root => Oracle.Load("linkage.oracle.json");

    internal static string DataDirectory => Path.Combine(Oracle.OutDirectory(), "linkage");

    internal sealed record HivData(IntakeResult Intake, ImportedTable Table, List<HivLinkRecord> Records);

    internal static readonly Lazy<HivData> Hiv = new(() =>
    {
        var name = Root.GetProperty("hiv").GetProperty("file").GetString()!;
        var table = SpreadsheetImport.Read(File.ReadAllBytes(Path.Combine(DataDirectory, name)), name);
        var intake = CaseIntake.Prepare(table, new IntakeOptions(ExportDate, CurrentYear));
        return new HivData(intake, table, [.. intake.DedupedRecords.Select(r => HivLinkRecord.Map(table.Columns, r.Raw, CurrentYear))]);
    });

    internal static readonly Lazy<HmedMerged> Hmed = new(() =>
    {
        var sources = Root.GetProperty("hmed").GetProperty("files").EnumerateArray()
            .Select(f => f.GetString()!)
            .Select(f => new HmedSource(HmedParser.Parse(XlsxReader.ReadAll(File.ReadAllBytes(Path.Combine(DataDirectory, f))), f, CurrentYear), f))
            .ToList();
        return HmedMerge.Merge(sources, CurrentYear);
    });

    internal static readonly Lazy<LinkResult> Link = new(() =>
        Linker.Link([.. Hiv.Value.Records.Select(LinkIdentity.Of)], [.. Hmed.Value.Patients.Select(LinkIdentity.Of)], CurrentYear));

    internal static JsonNode? Node<T>(T value) => HmedParityTests.Canon(JsonSerializer.SerializeToNode(value, typeof(T), LinkJson.Default));

    internal static IEnumerable<(string Name, JsonElement Job, JsonElement Result)> Runs() =>
        Root.GetProperty("runs").EnumerateArray()
            .Where(r => !r.TryGetProperty("error", out _))
            .Select(r => (r.GetProperty("name").GetString()!, r.GetProperty("job"), r.GetProperty("result")));

    [Fact]
    public void Inputs_match_head10()
    {
        var miss = new Mismatches("dữ liệu đầu vào ghép nối");
        var hiv = Root.GetProperty("hiv");
        var intake = Hiv.Value.Intake;
        miss.Check(hiv.GetProperty("rows").GetInt32() == Hiv.Value.Table.Rows.Count, () => $"số dòng HIV INFO {hiv.GetProperty("rows")} ≠ {Hiv.Value.Table.Rows.Count}");
        miss.Check(hiv.GetProperty("kept").GetInt32() == intake.KeptRows.Count, () => $"sau loại ca phụ {hiv.GetProperty("kept")} ≠ {intake.KeptRows.Count}");
        miss.Check(hiv.GetProperty("deduped").GetInt32() == intake.DedupedRecords.Count, () => $"sau gộp trùng {hiv.GetProperty("deduped")} ≠ {intake.DedupedRecords.Count}");
        var cutoff = intake.DefaultCutoff?.ToString("yyyy-MM-dd") ?? "";
        miss.Check(hiv.GetProperty("dataCutoff").GetString() == cutoff, () => $"ngày dữ liệu HIV INFO {hiv.GetProperty("dataCutoff")} ≠ {cutoff}");
        var hmed = Root.GetProperty("hmed");
        miss.Check(hmed.GetProperty("patients").GetInt32() == Hmed.Value.Patients.Count, () => $"bệnh nhân HMED {hmed.GetProperty("patients")} ≠ {Hmed.Value.Patients.Count}");
        miss.Check(hmed.GetProperty("maxVisitDate").GetString() == Hmed.Value.MaxVisitDate, () => $"ngày khám mới nhất HMED {hmed.GetProperty("maxVisitDate")} ≠ {Hmed.Value.MaxVisitDate}");
        miss.AssertNone();
    }

    [Fact]
    public void MapHivRecord_matches_head10()
    {
        var miss = new Mismatches("mapHivRecord");
        var expected = Root.GetProperty("hiv").GetProperty("mapped");
        var actual = Hiv.Value.Records;
        miss.Check(expected.GetArrayLength() == actual.Count, () => $"{expected.GetArrayLength()} hồ sơ, C# {actual.Count}");
        for (var i = 0; i < Math.Min(expected.GetArrayLength(), actual.Count); i++)
        {
            var d = HmedParityTests.Diff(HmedParityTests.Node(expected[i]), Node(actual[i]));
            miss.Check(d is null, () => $"hồ sơ {i}: {d}");
        }

        var k = 0;
        foreach (var c in Root.GetProperty("hiv").GetProperty("mapCases").EnumerateArray())
        {
            var row = c.GetProperty("row");
            var columns = row.EnumerateObject().Select(p => p.Name).ToList();
            var values = row.EnumerateObject().Select(p => p.Value.GetString()).ToArray();
            var mapped = HivLinkRecord.Map(columns, new ImportedRow(values, null), CurrentYear);
            var d = HmedParityTests.Diff(HmedParityTests.Node(c.GetProperty("result")), Node(mapped));
            var index = k++;
            miss.Check(d is null, () => $"dòng tự dựng {index}: {d}");
        }

        miss.AssertNone();
    }

    [Fact]
    public void LinkRecords_matches_head10()
    {
        var miss = new Mismatches("linkRecords");
        var actual = Node(Link.Value);
        foreach (var (name, _, result) in Runs())
        {
            var d = HmedParityTests.Diff(HmedParityTests.Node(result.GetProperty("link")), actual);
            miss.Check(d is null, () => $"{name}: {d}");
        }

        miss.AssertNone();
    }

    [Fact]
    public void Comparisons_match_head10()
    {
        var miss = new Mismatches("crossCheck, so sánh song song");
        foreach (var (name, job, result) in Runs())
        {
            var actual = LinkCheck.Comparisons(Hiv.Value.Records, Hmed.Value.Patients, Link.Value, job.GetProperty("cutoff").GetString());
            var expected = result.GetProperty("comparisons");
            miss.Check(expected.GetArrayLength() == actual.Count, () => $"{name}: {expected.GetArrayLength()} cặp, C# {actual.Count}");
            for (var i = 0; i < Math.Min(expected.GetArrayLength(), actual.Count); i++)
            {
                var d = HmedParityTests.Diff(HmedParityTests.Node(expected[i]), Node(actual[i]));
                var index = i;
                miss.Check(d is null, () => $"{name} cặp {index}: {d}");
            }
        }

        miss.AssertNone();
    }

    [Fact]
    public void Combined_matches_head10()
    {
        var miss = new Mismatches("buildCombined, summarizeCombined");
        foreach (var (name, job, result) in Runs())
        {
            var rows = CombinedSet.Build(Hiv.Value.Records, Hmed.Value.Patients, Link.Value, job.GetProperty("cutoff").GetString(),
                job.GetProperty("localProvince").GetString(), Hmed.Value.MaxVisitDate);
            var expected = result.GetProperty("combined");
            miss.Check(expected.GetArrayLength() == rows.Count, () => $"{name}: {expected.GetArrayLength()} dòng, C# {rows.Count}");
            for (var i = 0; i < Math.Min(expected.GetArrayLength(), rows.Count); i++)
            {
                var d = HmedParityTests.Diff(HmedParityTests.Node(expected[i]), Node(rows[i]));
                var index = i;
                miss.Check(d is null, () => $"{name} dòng {index}: {d}");
            }

            var summary = HmedParityTests.Diff(HmedParityTests.Node(result.GetProperty("combinedSummary")), Node(CombinedSet.Summarize(rows)));
            miss.Check(summary is null, () => $"{name} bảng đếm: {summary}");
        }

        miss.AssertNone();
    }

    internal static object? Value(JsonElement e) => e.ValueKind switch
    {
        JsonValueKind.String => e.GetString(),
        JsonValueKind.Number => e.GetDouble(),
        JsonValueKind.True => true,
        JsonValueKind.False => false,
        _ => null,
    };

    // Dòng tự dựng bên HIV INFO (giá trị là chữ như dòng gốc), qua mapHivRecord.
    internal static HivLinkRecord MapRow(JsonElement row) => HivLinkRecord.Map(
        [.. row.EnumerateObject().Select(p => p.Name)],
        new ImportedRow([.. row.EnumerateObject().Select(p => p.Value.GetString())], null),
        CurrentYear);

    private static LinkIdentity Identity(JsonElement o)
    {
        object? F(string name) => o.TryGetProperty(name, out var v) ? Value(v) : null;
        return new LinkIdentity(F("name"), F("birthYear"), F("birthDate"), F("sex"), F("cccd"), F("cmnd"), F("id"), F("bhyt"),
            F("dxDate"), F("permProvince"), F("permCommune"), F("curProvince"), F("curCommune"));
    }

    private static List<int> Ints(JsonElement a) => [.. a.EnumerateArray().Select(x => x.GetInt32())];

    private static LinkResult LinkOf(JsonElement e) => new(
        [.. e.GetProperty("pairs").EnumerateArray().Select(p =>
            new LinkPair(p.GetProperty("hivIdx").GetInt32(), p.GetProperty("hmedIdx").GetInt32(), p.GetProperty("tier").GetInt32(), "", ""))],
        [.. e.GetProperty("ambiguous").EnumerateArray().Select(a =>
            new LinkAmbiguous(Ints(a.GetProperty("hivIdxs")), Ints(a.GetProperty("hmedIdxs")), a.GetProperty("tier").GetInt32(), "", ""))],
        Ints(e.GetProperty("unmatchedHiv")),
        Ints(e.GetProperty("unmatchedHmed")));

    // Hồ sơ HIV INFO đổi vài trường (giá trị đã chuẩn hóa nên mapHivRecord lại cho cùng kết quả).
    private static HivLinkRecord Apply(HivLinkRecord r, JsonElement variant)
    {
        foreach (var p in variant.EnumerateObject())
        {
            r = p.Name switch
            {
                "status" => r with { Status = p.Value.GetString()! },
                "treatStatus" => r with { TreatStatus = p.Value.GetString()! },
                "deathDate" => r with { DeathDate = p.Value.GetString()! },
                "deathDateInvalid" => r with { DeathDateInvalid = p.Value.GetBoolean() },
                "dxDate" => r with { DxDate = p.Value.GetString()! },
                "arvDate" => r with { ArvDate = p.Value.GetString()! },
                "cmnd" => r with { Cmnd = p.Value.GetString()! },
                "risk" => r with { Risk = p.Value.GetString()! },
                "permProvince" => r with { PermProvince = p.Value.GetString()! },
                "curCommune" => r with { CurCommune = p.Value.GetString()! },
                _ => throw new InvalidOperationException("Trường chưa hỗ trợ: " + p.Name),
            };
        }

        return r;
    }

    [Fact]
    public void Edge_cases_match_head10()
    {
        var miss = new Mismatches("ghép nối, dữ liệu tự dựng");
        var edges = Root.GetProperty("edges");
        foreach (var c in edges.GetProperty("linkCases").EnumerateArray())
        {
            var name = c.GetProperty("name").GetString();
            var left = c.GetProperty("left").EnumerateArray().Select(r => LinkIdentity.Of(MapRow(r))).ToList();
            var right = c.GetProperty("right").EnumerateArray().Select(Identity).ToList();
            var actual = Linker.Link(left, right, CurrentYear, c.GetProperty("a6").GetBoolean());
            var d = HmedParityTests.Diff(HmedParityTests.Node(c.GetProperty("result")), Node(actual));
            miss.Check(d is null, () => $"linkRecords {name}: {d}");
        }

        var checks = 0;
        foreach (var c in edges.GetProperty("checkCases").EnumerateArray())
        {
            var hiv = Apply(Hiv.Value.Records[c.GetProperty("hivIdx").GetInt32()], c.GetProperty("variant"));
            var actual = LinkCheck.CrossCheck(hiv, Hmed.Value.Patients[c.GetProperty("hmedIdx").GetInt32()], c.GetProperty("cutoff").GetString());
            var d = HmedParityTests.Diff(HmedParityTests.Node(c.GetProperty("result")), Node(actual));
            miss.Check(d is null, () => $"crossCheck {c.GetProperty("hivIdx")}/{c.GetProperty("hmedIdx")} {c.GetProperty("variant")} @{c.GetProperty("cutoff")}: {d}");
            checks++;
        }

        var hivRows = edges.GetProperty("combinedHiv").EnumerateArray().Select(MapRow).ToList();
        foreach (var c in edges.GetProperty("combinedCases").EnumerateArray())
        {
            var name = c.GetProperty("name").GetString();
            var patients = c.GetProperty("patients").EnumerateArray()
                .Select(p => JsonSerializer.Deserialize(p.GetRawText(), HmedJson.Default.HmedPatient)!)
                .ToList();
            var rows = CombinedSet.Build(hivRows, patients, LinkOf(c.GetProperty("link")), c.GetProperty("cutoff").GetString(),
                c.GetProperty("localProvince").GetString(), null);
            var d = HmedParityTests.Diff(HmedParityTests.Node(c.GetProperty("combined")), Node(rows));
            miss.Check(d is null, () => $"buildCombined {name}: {d}");
            var s = HmedParityTests.Diff(HmedParityTests.Node(c.GetProperty("summary")), Node(CombinedSet.Summarize(rows)));
            miss.Check(s is null, () => $"summarizeCombined {name}: {s}");
        }

        Assert.True(checks >= 100, $"chỉ có {checks} trường hợp đối soát");
        miss.AssertNone();
    }
}
