using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Epi;
using Head.Engine.Records;
using Head.Engine.Tiers;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp phần tuyến với HEAD 1.0 (các lượt của oracle/epi-probes.cjs có chọn tuyến): phạm vi tuyến và phạm vi so sánh,
/// bản dựng theo tuyến, nhãn, thông tin so sánh, khối số tham chiếu KVPN và ô nhập sau khi tự điền, dòng so sánh 4 Viện.
/// </summary>
public sealed partial class IntakeParityTests
{
    private static string? Opt(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    /// <summary>Tuyến của lượt: <c>{ id, area, selectedInstitute }</c> (mã Viện ghi trong cấu hình).</summary>
    private static Tier? TierOf(JsonElement e)
    {
        if (e.ValueKind == JsonValueKind.Null)
        {
            return null;
        }

        var a = e.GetProperty("area");
        var area = new TierArea(Opt(a, "provinceCode"), Opt(a, "provinceName"), Opt(a, "communeCode"), Opt(a, "communeName"), Opt(a, "institute"));
        return new Tier(e.GetProperty("id").GetString()!, area, TierRegistry.FindInstitute(Opt(e, "selectedInstitute")));
    }

    /// <summary>JSON với khóa của mọi đối tượng sắp theo thứ tự chữ (khối KVPN dựng khóa theo thứ tự khác nhau giữa các nhánh).</summary>
    private static JsonNode? Canon(JsonNode? n) => n switch
    {
        JsonObject o => new JsonObject(o.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => KeyValuePair.Create(p.Key, Canon(p.Value)))),
        JsonArray a => new JsonArray([.. a.Select(Canon)]),
        null => null,
        _ => n.DeepClone(),
    };

    private static JsonNode? Num(double? x) => x is { } v ? JsonValue.Create(v) : null;

    private static JsonObject ShowLevel(KvpnLevel l) => new()
    {
        ["label"] = l.Label,
        ["noteName"] = l.NoteName,
        ["hasData"] = l.HasData,
        ["alive"] = Num(l.Alive),
        ["dead"] = Num(l.Dead),
        ["refDate"] = l.Date.RefDate,
        ["refDateLabel"] = l.Date.RefDateLabel,
        ["diffDays"] = l.Date.DiffDays,
        ["stale"] = l.Date.Stale,
        ["periodNote"] = l.Date.PeriodNote,
        ["warnNote"] = l.Date.WarnNote,
    };

    private static JsonObject ShowKvpn(KvpnComparison k) => new()
    {
        ["mode"] = k.Mode,
        ["title"] = k.Title,
        ["name"] = k.Name,
        ["localName"] = k.LocalName,
        ["national"] = k.National is null ? null : ShowLevel(k.National),
        ["region"] = k.Region is null ? null : ShowLevel(k.Region),
        ["activeLevels"] = new JsonArray([.. k.ActiveLevels.Select(l => (JsonNode)ShowLevel(l))]),
        ["ka"] = Num(k.Ka),
        ["kd"] = Num(k.Kd),
        ["missing"] = k.Missing,
        ["missingNote"] = k.MissingNote,
        ["refDate"] = k.RefDate,
        ["refDateLabel"] = k.RefDateLabel,
        ["periodNote"] = k.PeriodNote,
        ["warnNote"] = k.WarnNote,
        ["diffDays"] = k.DiffDays,
        ["stale"] = k.Stale,
        ["staleLevels"] = Strings(k.StaleLevels),
    };

    private static JsonObject ShowKvpnInputs(KvpnInputs i) => new()
    {
        ["auto"] = new JsonObject { ["reg"] = i.RegAuto, ["nat"] = i.NatAuto },
        ["inputs"] = new JsonObject
        {
            ["natAlive"] = i.NatAlive,
            ["natDead"] = i.NatDead,
            ["natDate"] = i.NatDate,
            ["kvpnAlive"] = i.RegAlive,
            ["kvpnDead"] = i.RegDead,
            ["kvpnDate"] = i.RegDate,
        },
    };

    private static JsonObject ShowMeta(TierMeta m) => new()
    {
        ["id"] = m.Id,
        ["label"] = m.Label,
        ["shortLabel"] = m.ShortLabel,
        ["areaLabel"] = m.AreaLabel,
        ["fullLabel"] = m.FullLabel,
        ["compareLabel"] = m.CompareLabel,
    };

    private static JsonObject ShowCompare(CompareInfo c) => new()
    {
        ["mode"] = c.Mode,
        ["key"] = c.Key,
        ["title"] = c.Title,
        ["regionLabel"] = c.RegionLabel,
        ["localName"] = c.LocalName,
        ["isIphcm"] = c.IsIphcm,
        ["inst"] = c.Institute?.Id,
    };

    private static JsonNode? ShowInstituteRows(IReadOnlyList<InstituteRow>? rows) =>
        rows is null
            ? null
            : new JsonArray([.. rows.Select(r => (JsonNode)new JsonObject
            {
                ["id"] = r.Id,
                ["name"] = r.Name,
                ["shortName"] = r.ShortName,
                ["regionLabel"] = r.RegionLabel,
                ["assignedProvinces"] = r.AssignedProvinces,
                ["activeProvinces"] = r.ActiveProvinces,
                ["total"] = r.Total,
                ["alive"] = r.Alive,
                ["dead"] = r.Dead,
            })]);

    /// <summary>Các mục tuyến của một lượt; trả về dòng so sánh 4 Viện để dựng bảng 12b.</summary>
    private static IReadOnlyList<InstituteRow>? CompareTier(
        Mismatches miss, string at, JsonElement run, Tier? tier, bool vien, IReadOnlyList<CaseRecord> deduped, DateOnly? lifeCutoff,
        AnalysisSummary summary)
    {
        Check(miss, at, "bản dựng", vien ? "VIEN" : "TINH", run.GetProperty("variant").GetString()!);
        Check(miss, at, "khóa tuyến", TierScope.Key(tier), run.GetProperty("tierKey").GetString()!);
        Check(miss, at, "nhãn tuyến", Text(ShowMeta(TierScope.Meta(tier, vien))), Text(run.GetProperty("meta")));
        var cmp = TierScope.Compare(tier, vien);
        Check(miss, at, "so sánh", Text(ShowCompare(cmp)), Text(run.GetProperty("compare")));
        Check(miss, at, "phạm vi", Text(Ints(deduped.Where(r => TierScope.InScope(r, tier)).Select(r => r.Src))), Text(run.GetProperty("scope")));
        Check(miss, at, "phạm vi so sánh", Text(Ints(deduped.Where(r => TierScope.InBenchScope(r, tier)).Select(r => r.Src))),
            Text(run.GetProperty("benchScope")));

        var ki = run.GetProperty("kvpnInputs");
        var auto = run.GetProperty("kvpnAuto");
        var inputs = new KvpnInputs(
            ki.GetProperty("natAlive").GetString()!, ki.GetProperty("natDead").GetString()!, ki.GetProperty("natDate").GetString()!,
            ki.GetProperty("kvpnAlive").GetString()!, ki.GetProperty("kvpnDead").GetString()!, ki.GetProperty("kvpnDate").GetString()!,
            auto.GetProperty("nat").GetString()!, auto.GetProperty("reg").GetString()!);
        var (kvpn, after) = Kvpn.Build(cmp, lifeCutoff, inputs, summary.Bench);
        Check(miss, at, "KVPN", Text(Canon(ShowKvpn(kvpn))), Text(Canon(JsonNode.Parse(run.GetProperty("kvpn").GetRawText()))));
        Check(miss, at, "ô nhập KVPN", Text(ShowKvpnInputs(after)), Text(run.GetProperty("kvpnAfter")));

        var rows = tier?.Id == TierIds.Central ? InstituteComparison.Rows(summary.Epi.Provinces) : null;
        Check(miss, at, "4 Viện", Text(ShowInstituteRows(rows)), Text(run.GetProperty("instituteRows")));
        return rows;
    }

    [Fact]
    public void TiersJsonEmbeddedUnchanged()
    {
        // LECH-22: giữ nguyên 100% cấu hình legacy/src/tiers/tiers.json ngoại trừ đúng 1 khóa tiers.TW.allowIdentifiedExports = true.
        using var stream = TierRegistry.OpenJson();
        var embedded = JsonNode.Parse(stream)!.AsObject();
        var legacy = JsonNode.Parse(File.ReadAllText(Path.Combine(Oracle.RepoRoot(), "legacy", "src", "tiers", "tiers.json")))!.AsObject();

        Assert.False(legacy["tiers"]!["TW"]!["allowIdentifiedExports"]!.GetValue<bool>());
        Assert.True(embedded["tiers"]!["TW"]!["allowIdentifiedExports"]!.GetValue<bool>());
        Assert.False(embedded["tiers"]!["VIEN"]!["allowIdentifiedExports"]!.GetValue<bool>());

        var normalized = embedded.DeepClone().AsObject();
        normalized["tiers"]!["TW"]!["allowIdentifiedExports"] = false;
        Assert.True(JsonNode.DeepEquals(legacy, normalized), "src/Head.Engine/Data/tiers.json khác legacy/src/tiers/tiers.json ngoài khóa LECH-22");
        Assert.Equal(4, TierRegistry.Institutes.Count);
        Assert.Equal(34, TierRegistry.Institutes.Sum(i => i.Provinces.Count));
    }

    [Fact]
    public void Lech22_CentralTierAllowsIdentifiedAndInstituteDenies()
    {
        // LECH-22: tuyến Trung ương (TW) được xem và xuất danh sách định danh; tuyến Viện (VIEN) giữ nguyên false.
        Assert.True(TierRegistry.Tiers[TierIds.Commune].AllowIdentified);
        Assert.True(TierRegistry.Tiers[TierIds.Province].AllowIdentified);
        Assert.True(TierRegistry.Tiers[TierIds.Central].AllowIdentified);
        Assert.False(TierRegistry.Tiers[TierIds.Institute].AllowIdentified);
    }
}
