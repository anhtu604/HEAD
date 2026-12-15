using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Columns;
using Head.Engine.Intake;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp rà soát và gỡ gộp trùng với HEAD 1.0 (oracle/dedup-decision-probes.cjs → dedup-decisions.oracle.json): che định
/// danh, cặp loại trừ khi chọn gỡ, gộp trùng lại và số bản ghi đã gỡ, tệp quyết định gỡ trùng (xuất, nạp). Riêng phần áp
/// lại quyết định đã lưu theo Mã bệnh nhân (<see cref="DedupResolution.Resolve"/>, HEAD 2.0 mới có) phải cho cùng kết quả
/// gộp trùng với HEAD 1.0 khi nạp tệp quyết định.
/// </summary>
public sealed partial class IntakeParityTests
{
    private static JsonElement DecisionRoot => Oracle.Load("dedup-decisions.oracle.json");

    private static JsonArray ShowPairs(IEnumerable<DedupPair> pairs) =>
        new(pairs.Select(p => (JsonNode?)new JsonObject { ["step"] = p.Step, ["srcA"] = p.SrcA, ["srcB"] = p.SrcB }).ToArray());

    private static DedupPair[] Pairs(JsonElement e) =>
        [.. e.EnumerateArray().Select(x => new DedupPair(x.GetProperty("step").GetString()!, x.GetProperty("srcA").GetInt32(), x.GetProperty("srcB").GetInt32()))];

    [Fact]
    public void Dedup_masks()
    {
        var miss = new Mismatches("maskName, maskIdNumber, maskPatientCode, formatPatientCode");
        foreach (var pair in DecisionRoot.GetProperty("masks").EnumerateArray())
        {
            var input = pair[0].ValueKind switch
            {
                JsonValueKind.String => pair[0].GetString(),
                JsonValueKind.Number => pair[0].GetRawText(),
                _ => null,
            };
            var want = pair[1];
            var where = $"\"{input}\"";
            Check(miss, where, "name", DedupMask.Name(input), want.GetProperty("name").GetString()!);
            Check(miss, where, "id", DedupMask.IdNumber(input), want.GetProperty("id").GetString()!);
            Check(miss, where, "code", DedupMask.PatientCode(input), want.GetProperty("code").GetString()!);
            Check(miss, where, "codeAllowed", DedupMask.FormatPatientCode(input, true), want.GetProperty("codeAllowed").GetString()!);
            Check(miss, where, "codeMasked", DedupMask.FormatPatientCode(input, false), want.GetProperty("codeMasked").GetString()!);
        }

        miss.AssertNone();
    }

    [Fact]
    public void Dedup_unmerge_and_decision_files()
    {
        var miss = new Mismatches("buildPairsForRemoval, wi, serializeDecisions, resolveImportedDecisions");
        var exportedAt = DateTimeOffset.Parse(DecisionRoot.GetProperty("exportedAt").GetString()!, System.Globalization.CultureInfo.InvariantCulture);
        var n = 0;
        foreach (var pair in DecisionRoot.GetProperty("cases").EnumerateArray())
        {
            var input = pair[0];
            var want = pair[1];
            var where = "bảng " + n++;
            var columns = Names(input.GetProperty("columns"));
            var table = Table(columns, input.GetProperty("rows"));
            var srcs = input.GetProperty("srcs").EnumerateArray().Select(x => x.GetInt32()).ToArray();
            var map = ColumnMap.Detect(columns);
            DedupResult Run(IReadOnlyCollection<DedupPair>? ex) => Deduplicator.Run(columns, columns, table.Rows, map, srcs, ex);

            var baseline = Run(null);
            Check(miss, where, "baselineAudit", Text(ShowAudit(baseline.Audit)), Text(want.GetProperty("baselineAudit")));

            // Chọn gỡ: cặp loại trừ của từng nhóm, rồi gộp các cặp.
            var picks = input.GetProperty("picks").EnumerateArray().ToList();
            var built = picks.Select(p => DedupDecisions.PairsForRemoval(
                p.GetProperty("step").GetString()!,
                [.. p.GetProperty("members").EnumerateArray().Select(x => x.GetInt32())],
                p.GetProperty("chosen").EnumerateArray().Select(x => x.GetInt32()))).ToList();
            Check(miss, where, "pairs", Text(new JsonArray(built.Select(b => (JsonNode?)ShowPairs(b)).ToArray())), Text(want.GetProperty("pairs")));
            var extra = DedupDecisions.Merge(built.SelectMany(b => b).Concat(Pairs(input.GetProperty("caseExclusions"))));
            Check(miss, where, "exclusions", Text(ShowPairs(extra)), Text(want.GetProperty("exclusions")));

            // Quyết định theo số dòng (thiếu mã hoặc cùng mã): gộp lại, số đã gỡ, khóa che.
            var byRows = DedupResolution.Resolve(Run, columns, table.Rows, srcs, map, new DedupDecisions((_, _, _) => false, extra));
            Check(miss, where, "audit", Text(ShowAudit(byRows.Final.Audit)), Text(want.GetProperty("audit")));
            Check(miss, where, "unmerged", Text(Ints(byRows.Unmerged)), Text(want.GetProperty("unmerged")));
            Check(miss, where, "maskedKeys", Text(Strings(byRows.Final.Audit.Select(g => DedupMask.GroupKey(g, reveal: false)))),
                Text(want.GetProperty("maskedKeys")));

            // Xuất tệp quyết định.
            var codeCol = map.PatientCode.Length > 0 ? Array.IndexOf(columns, map.PatientCode) : -1;
            var codeBySrc = new Dictionary<int, string?>();
            for (var i = 0; i < srcs.Length; i++)
            {
                codeBySrc[srcs[i]] = codeCol < 0 ? null : table.Rows[i].Get(codeCol);
            }

            var (payload, skipped) = DedupDecisionFile.Serialize(extra, s => codeBySrc.GetValueOrDefault(s) ?? "", exportedAt);
            var wantSerialized = want.GetProperty("serialized");
            Check(miss, where, "payload", Text(payload), Text(wantSerialized.GetProperty("payload")));
            Check(miss, where, "skipped", skipped.ToString(System.Globalization.CultureInfo.InvariantCulture),
                wantSerialized.GetProperty("skippedMissingCode").GetRawText());
            Check(miss, where, "text", DedupDecisionFile.Text(payload), want.GetProperty("text").GetString()!);

            // Nạp tệp quyết định.
            var wantImported = want.GetProperty("imported");
            var codes = srcs.Select(s => codeBySrc[s]).ToArray();
            try
            {
                var imported = DedupDecisionFile.Resolve(DedupDecisionFile.Text(payload), codes, srcs, codeCol >= 0);
                Check(miss, where, "imported", Text(new JsonObject
                {
                    ["exclusions"] = ShowPairs(imported.Exclusions),
                    ["matched"] = imported.Matched,
                    ["unmatched"] = imported.Unmatched,
                    ["total"] = imported.Total,
                }), Text(StripAudit(wantImported)));

                // Áp lại quyết định đã lưu theo cặp Mã bệnh nhân: cùng kết quả gộp trùng như HEAD 1.0 sau khi nạp tệp.
                var stored = payload["decisions"]!.AsArray()
                    .Select(d => $"{d!["step"]}|{DedupDecisions.NormCode((string?)d["patientCodeA"])}|{DedupDecisions.NormCode((string?)d["patientCodeB"])}")
                    .ToHashSet(StringComparer.Ordinal);
                var byCodes = DedupResolution.Resolve(
                    Run, columns, table.Rows, srcs, map, new DedupDecisions((step, a, b) => stored.Contains($"{step}|{a}|{b}"), []));
                Check(miss, where, "reapplied", Text(ShowAudit(byCodes.Final.Audit)), Text(wantImported.GetProperty("audit")));
            }
            catch (DedupDecisionFileException e)
            {
                Check(miss, where, "imported", e.Message, wantImported.TryGetProperty("error", out var err) ? err.GetString()! : "<không lỗi>");
            }
        }

        miss.AssertNone();
    }

    [Fact]
    public void Dedup_decision_file_errors()
    {
        var miss = new Mismatches("resolveImportedDecisions");
        string?[] codes = ["BN-1", "7", "bn-1", null];
        int[] srcs = [2, 3, 4, 5];
        foreach (var pair in DecisionRoot.GetProperty("bad").EnumerateArray())
        {
            var input = pair[0];
            var want = pair[1];
            var text = input.GetProperty("payload").GetRawText();
            var where = text;
            string got;
            try
            {
                var r = DedupDecisionFile.Resolve(text, codes, srcs, input.GetProperty("hasCol").GetBoolean());
                got = Text(new JsonObject
                {
                    ["exclusions"] = ShowPairs(r.Exclusions),
                    ["matched"] = r.Matched,
                    ["unmatched"] = r.Unmatched,
                    ["total"] = r.Total,
                });
            }
            catch (DedupDecisionFileException e)
            {
                got = Text(new JsonObject { ["error"] = e.Message });
            }

            Check(miss, where, "result", got, Text(want));
        }

        miss.AssertNone();
    }

    private static JsonNode? StripAudit(JsonElement e)
    {
        var o = JsonNode.Parse(e.GetRawText())!.AsObject();
        o.Remove("audit");
        return o;
    }
}
