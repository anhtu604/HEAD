using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Reports;
using Head.Engine.Tiers;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp số liệu hai báo cáo theo NĐ30 với HEAD 1.0 (trường <c>nd30</c> của mỗi lượt trong epi.oracle.json):
/// <c>collectXaReportPayload</c> và <c>collectTierReportPayload</c>. Bộ lọc đang áp dụng (<c>info.filters</c>) so ở
/// FilterSummaryTests nên bỏ ra; lượt không có ngày chốt thì HEAD 1.0 báo lỗi, C# không dựng được.
/// </summary>
public sealed partial class IntakeParityTests
{
    /// <summary>Tên tệp HIV INFO của lượt, như ND30_SOURCES của oracle/epi-probes.cjs.</summary>
    private static readonly string[] Nd30Sources = ["HIVINFO_tong_hop.xlsx", "", "Danh sach <HIV> & 'AIDS'.xlsx"];

    private static KvpnInputs KvpnInputsOf(JsonElement run)
    {
        var ki = run.GetProperty("kvpnInputs");
        var auto = run.GetProperty("kvpnAuto");
        return new KvpnInputs(
            ki.GetProperty("natAlive").GetString()!, ki.GetProperty("natDead").GetString()!, ki.GetProperty("natDate").GetString()!,
            ki.GetProperty("kvpnAlive").GetString()!, ki.GetProperty("kvpnDead").GetString()!, ki.GetProperty("kvpnDate").GetString()!,
            auto.GetProperty("nat").GetString()!, auto.GetProperty("reg").GetString()!);
    }

    private static void CompareNd30(Mismatches miss, string at, JsonElement run, Nd30Inputs input)
    {
        var want = run.GetProperty("nd30");
        void One(string name, JsonObject? got)
        {
            var w = JsonNode.Parse(want.GetProperty(name).GetRawText())!.AsObject();
            if (w["error"] is { } error)
            {
                Check(miss, at, "NĐ30 " + name, got is null ? "lỗi" : "có số liệu", "lỗi");
                return;
            }

            if (got is null)
            {
                Check(miss, at, "NĐ30 " + name, "lỗi", "có số liệu");
                return;
            }

            (w["info"] as JsonObject)?.Remove("filters");
            (got["info"] as JsonObject)?.Remove("filters");
            Check(miss, at, "NĐ30 " + name, Text(Canon(got)), Text(Canon(w)));
        }

        One("xa", Nd30Payload.Xa(input));
        One("tier", Nd30Payload.Tier(input));
    }
}
