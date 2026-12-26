using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Hmed;
using Head.Import.Xlsx;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp phần đọc, gộp HMED với HEAD 1.0 (<c>oracle/hmed-probes.cjs</c>, bước H1): 11 tệp HMED giả của
/// <c>make-synth-hmed.cjs</c> (5 tệp hợp lệ với tiêu đề hai, ba tầng, sheet đổi tên, hệ ngày 1904, thiếu sheet; 6 tệp lỗi)
/// đọc bằng <see cref="XlsxReader.ReadAll(byte[])"/> và <see cref="HmedParser"/>; 9 kịch bản nạp nhiều tệp gộp bằng
/// <see cref="HmedMerge"/>, kèm dòng tóm tắt. Phần phân tích (bước H3): ở mỗi kịch bản và mỗi ngày chốt, trạng thái từng
/// bệnh nhân (<see cref="HmedStatus"/>), <see cref="HmedAnalyzer"/>, bản ghi đã chuẩn bị và báo cáo theo 18 bộ lọc
/// (<see cref="HmedReporter"/>, kèm nhận định). Năm hiện tại của oracle là 2026.
/// </summary>
public sealed class HmedParityTests
{
    private const int CurrentYear = 2026;

    private static JsonElement Root => Oracle.Load("hmed.oracle.json");

    private static string DataDirectory => Path.Combine(Oracle.OutDirectory(), "hmed");

    private static readonly Lazy<Dictionary<string, (HmedParsedFile? Parsed, string? Error)>> Parsed = new(() =>
    {
        var result = new Dictionary<string, (HmedParsedFile?, string?)>(StringComparer.Ordinal);
        foreach (var file in Root.GetProperty("files").EnumerateArray())
        {
            var name = file.GetProperty("name").GetString()!;
            try
            {
                var workbook = XlsxReader.ReadAll(File.ReadAllBytes(Path.Combine(DataDirectory, name)));
                result[name] = (HmedParser.Parse(workbook, name, CurrentYear), null);
            }
            catch (Exception ex) when (ex is HmedParseException or SpreadsheetReadException)
            {
                result[name] = (null, ex.Message);
            }
        }

        return result;
    });

    /// <summary>JSON với khóa của mọi đối tượng sắp theo thứ tự chữ (thứ tự khóa của JS không ảnh hưởng kết quả).</summary>
    internal static JsonNode? Canon(JsonNode? n) => n switch
    {
        JsonObject o => new JsonObject(o.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => KeyValuePair.Create(p.Key, Canon(p.Value)))),
        JsonArray a => new JsonArray([.. a.Select(Canon)]),
        null => null,
        _ => JsonNode.Parse(n.ToJsonString()),
    };

    internal static JsonNode? Node(JsonElement e) => Canon(JsonNode.Parse(e.GetRawText()));

    internal static JsonNode? Node<T>(T value) => Canon(JsonSerializer.SerializeToNode(value, typeof(T), HmedJson.Default));

    /// <summary>Bệnh nhân C# bỏ đúng hai trường mà HEAD 1.0 không có (<c>tbStarts</c>, <c>tbStartsPartial</c>, G07e, kiểm ở <see cref="HmedTbStartTests"/>).</summary>
    private static JsonNode? Head10(HmedPatient patient)
    {
        var node = Node(patient)!.AsObject();
        Assert.True(node.Remove("tbStarts"));
        node.Remove("tbStartsPartial");
        return node;
    }

    /// <summary>Đường dẫn tới chỗ lệch đầu tiên giữa hai JSON (null khi giống nhau), kèm hai giá trị.</summary>
    internal static string? Diff(JsonNode? expected, JsonNode? actual, string path = "$")
    {
        switch (expected, actual)
        {
            case (null, null):
                return null;
            case (JsonObject e, JsonObject a):
                foreach (var key in e.Select(p => p.Key).Union(a.Select(p => p.Key)))
                {
                    if (!e.ContainsKey(key) || !a.ContainsKey(key))
                    {
                        return $"{path}.{key}: {(e.ContainsKey(key) ? "C# thiếu khóa" : "C# thừa khóa")} ({(e.ContainsKey(key) ? e[key]?.ToJsonString() : a[key]?.ToJsonString())})";
                    }

                    if (Diff(e[key], a[key], path + "." + key) is { } d)
                    {
                        return d;
                    }
                }

                return null;
            case (JsonArray e, JsonArray a):
                for (var i = 0; i < Math.Min(e.Count, a.Count); i++)
                {
                    if (Diff(e[i], a[i], $"{path}[{i}]") is { } d)
                    {
                        return d;
                    }
                }

                return e.Count == a.Count ? null : $"{path}: độ dài {e.Count} ≠ {a.Count}";
            default:
                var ej = expected?.ToJsonString() ?? "null";
                var aj = actual?.ToJsonString() ?? "null";
                return ej == aj ? null : $"{path}: HEAD 1.0 {ej}, C# {aj}";
        }
    }

    [Fact]
    public void Parse_matches_head10_for_every_file()
    {
        var mismatches = new Mismatches("parseHmed");
        foreach (var file in Root.GetProperty("files").EnumerateArray())
        {
            var name = file.GetProperty("name").GetString()!;
            var (parsed, error) = Parsed.Value[name];
            if (file.TryGetProperty("error", out var expectedError))
            {
                mismatches.Check(error == expectedError.GetString(), () => $"{name}: lỗi {Oracle.Show(expectedError.GetString())}, C# {Oracle.Show(error)}");
                continue;
            }

            mismatches.Check(parsed is not null, () => $"{name}: C# báo lỗi {Oracle.Show(error)}");
            if (parsed is null)
            {
                continue;
            }

            var patients = file.GetProperty("patients");
            mismatches.Check(patients.GetArrayLength() == parsed.Patients.Count,
                () => $"{name}: {patients.GetArrayLength()} bệnh nhân, C# {parsed.Patients.Count}");
            for (var i = 0; i < Math.Min(patients.GetArrayLength(), parsed.Patients.Count); i++)
            {
                var d = Diff(Node(patients[i]), Head10(parsed.Patients[i]));
                mismatches.Check(d is null, () => $"{name} bệnh nhân {i}: {d}");
            }

            var meta = Diff(Node(file.GetProperty("meta")), Node(parsed.Meta));
            mismatches.Check(meta is null, () => $"{name} meta: {meta}");
            mismatches.Check(file.GetProperty("maxVisitDate").GetString() == parsed.Meta.MaxVisitDate,
                () => $"{name} maxVisitDate: {file.GetProperty("maxVisitDate")} ≠ {parsed.Meta.MaxVisitDate}");
        }

        mismatches.AssertNone();
    }

    [Fact]
    public void Merge_matches_head10_for_every_scenario()
    {
        var mismatches = new Mismatches("mergeHmed");
        foreach (var scenario in Root.GetProperty("scenarios").EnumerateArray())
        {
            var name = scenario.GetProperty("name").GetString()!;
            var sources = scenario.GetProperty("files").EnumerateArray()
                .Select(f => f.GetString()!)
                .Where(f => Parsed.Value.TryGetValue(f, out var p) && p.Parsed is not null)
                .Select(f => new HmedSource(Parsed.Value[f].Parsed!, f))
                .ToList();
            var merged = HmedMerge.Merge(sources, CurrentYear);
            var expected = scenario.GetProperty("merged");
            var patients = expected.GetProperty("patients");
            mismatches.Check(patients.GetArrayLength() == merged.Patients.Count,
                () => $"{name}: {patients.GetArrayLength()} bệnh nhân, C# {merged.Patients.Count}");
            for (var i = 0; i < Math.Min(patients.GetArrayLength(), merged.Patients.Count); i++)
            {
                var d = Diff(Node(patients[i]), Head10(merged.Patients[i]));
                mismatches.Check(d is null, () => $"{name} bệnh nhân {i}: {d}");
            }

            var meta = Diff(Node(expected.GetProperty("meta")), Node(merged.Meta));
            mismatches.Check(meta is null, () => $"{name} meta: {meta}");
            var max = expected.GetProperty("maxVisitDate");
            mismatches.Check((max.ValueKind == JsonValueKind.String ? max.GetString() : "") == merged.MaxVisitDate,
                () => $"{name} maxVisitDate: {max} ≠ {merged.MaxVisitDate}");
            var summary = HmedMerge.Summary(merged.Meta, merged.Patients.Count, sources.Count);
            mismatches.Check(scenario.GetProperty("summaryLine").GetString() == summary,
                () => $"{name} tóm tắt: {Oracle.Show(scenario.GetProperty("summaryLine").GetString())} ≠ {Oracle.Show(summary)}");
        }

        mismatches.AssertNone();
    }

    /// <summary>Ngày giờ cố định của oracle (01/12/2026): ngày chốt khi không có ngày chốt và không có lần khám.</summary>
    internal static readonly DateOnly OracleToday = new(2026, 12, 1);

    internal static IEnumerable<(string Name, HmedMerged Merged, JsonElement Run)> Runs()
    {
        foreach (var scenario in Root.GetProperty("scenarios").EnumerateArray())
        {
            var name = scenario.GetProperty("name").GetString()!;
            var sources = scenario.GetProperty("files").EnumerateArray()
                .Select(f => f.GetString()!)
                .Where(f => Parsed.Value.TryGetValue(f, out var p) && p.Parsed is not null)
                .Select(f => new HmedSource(Parsed.Value[f].Parsed!, f))
                .ToList();
            var merged = HmedMerge.Merge(sources, CurrentYear);
            foreach (var run in scenario.GetProperty("runs").EnumerateArray())
            {
                yield return ($"{name} @{run.GetProperty("cutoff").GetString()}", merged, run);
            }
        }
    }

    [Fact]
    public void Classify_and_analyze_match_head10_for_every_cutoff()
    {
        var mismatches = new Mismatches("classifyHmed/analyzeHmed");
        foreach (var (name, merged, run) in Runs())
        {
            var cutoff = run.GetProperty("cutoff").GetString()!;
            var statuses = merged.Patients.Select(p => HmedStatus.Classify(p, cutoff)).ToList();
            var d = Diff(Node(run.GetProperty("statuses")), Node(statuses));
            mismatches.Check(d is null, () => $"{name} trạng thái: {d}");
            var analysis = HmedAnalyzer.Analyze(merged.Patients, cutoff, merged.MaxVisitDate);
            var a = Diff(Node(run.GetProperty("analyze")), Node(analysis));
            mismatches.Check(a is null, () => $"{name} analyze: {a}");
        }

        mismatches.AssertNone();
    }

    [Fact]
    public void Prepare_and_reports_match_head10_for_every_filter()
    {
        var mismatches = new Mismatches("prepareRecords/computeReport");
        foreach (var (name, merged, run) in Runs())
        {
            var prepared = HmedReporter.Prepare(merged.Patients, run.GetProperty("cutoff").GetString(), OracleToday);
            var expected = run.GetProperty("prepared");
            var actual = new JsonObject
            {
                ["cutoff"] = prepared.Cutoff,
                ["start12m"] = prepared.Start12m,
                ["localProvKey"] = prepared.LocalProvKey,
                ["localProvSet"] = new JsonArray([.. prepared.OpcProvs.Select(kv => (JsonNode?)JsonValue.Create(kv.Key))]),
                ["opcProvs"] = new JsonArray([.. prepared.OpcProvs.Select(kv => (JsonNode?)new JsonArray(kv.Key, kv.Value))]),
                ["items"] = new JsonArray([.. prepared.Items.Select(Node)]),
            };
            var d = Diff(Node(expected), Canon(actual));
            mismatches.Check(d is null, () => $"{name} prepared: {d}");
            foreach (var entry in run.GetProperty("reports").EnumerateArray())
            {
                var filter = entry.GetProperty("filter");
                var report = HmedReporter.Compute(prepared, Filters(filter));
                var r = Diff(Node(entry.GetProperty("report")), Node(report));
                mismatches.Check(r is null, () => $"{name} [{filter.GetProperty("name").GetString()}]: {r}");
            }
        }

        mismatches.AssertNone();
    }

    internal static HmedFilters Filters(JsonElement set)
    {
        IReadOnlySet<string>? Set(string key) => set.TryGetProperty(key, out var v)
            ? v.EnumerateArray().Select(x => x.GetString()!).ToHashSet(StringComparer.Ordinal)
            : null;
        string Text(string key) => set.TryGetProperty(key, out var v) ? v.GetString()! : "";
        return new HmedFilters(Set("facilities"), Set("provinces"), Set("communes"), Set("sexes"), Set("ages"), Set("risks"), Text("arvFrom"), Text("arvTo"));
    }
}
