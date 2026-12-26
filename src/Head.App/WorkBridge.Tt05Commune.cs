using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Session;

namespace Head.App;

/// <summary>Các tệp đã đọc của tuyến xã: tệp đúng xã để lưu ngay, tệp phải hỏi lại người dùng.</summary>
internal sealed record Tt05CommunePlan(HmedImportPlan Ready, IReadOnlyList<DocumentSet> Asking, string Area);

/// <summary>
/// Nạp tệp Thông tư 05 của tài khoản xã (G10b). Tên xã trong tệp phải khớp địa bàn đang chọn; khác tên, hoặc tỉnh khác cũng có xã tên
/// này, thì hỏi lại trước khi lưu. Tệp lưu ở loại riêng <see cref="DatasetKinds.Tt05Commune"/> kèm mã địa bàn, nên đổi tuyến hay đổi xã
/// không làm số lẫn sang nơi khác.
/// </summary>
internal sealed partial class WorkBridge
{
    private sealed record PendingCommune(string Id, Tt05CommunePlan Plan, bool Replace, DateTimeOffset Expires);

    private readonly SessionCache<PendingCommune> pendingCommune = new(SessionScope.For(session));

    /// <summary>Loại lưu của lệnh nạp TT05 theo tuyến; báo lỗi khi tuyến không dùng loại tệp này.</summary>
    public string Tt05ImportKind(string kind)
    {
        if (kind == DatasetKinds.Tt05 && CurrentTier()?.Id == TierIds.Commune) return DatasetKinds.Tt05Commune;
        EnsureTt05Tier();
        return kind;
    }

    /// <summary>Mã địa bàn xã ghi kèm tệp: mã tỉnh và mã xã.</summary>
    internal static string AreaCode(TierArea area) => $"{area.ProvinceCode}/{area.CommuneCode}";

    /// <summary>Đọc các tệp đã chọn ở tuyến xã; không ghi gì.</summary>
    public Tt05CommunePlan PrepareTt05CommuneImport(SessionToken token, IReadOnlyList<string> paths, bool replace, IReadOnlyList<HmedKnownFile> known)
    {
        var stored = SessionScope.For(session).Read(token, r => r.Settings.Get(TierSettingKey));
        if (TierOf(stored) is not { Id: TierIds.Commune } tier)
        {
            throw new BridgeException("data.forbidden", "Chưa chọn xã ở Tuyến và địa bàn.");
        }

        var plan = PrepareFiles(
            paths,
            replace,
            known,
            "Tệp lớn hơn 300 MB, không phải tệp TT05.",
            "Không đọc được tệp. Cần tệp .xlsx \"Xuất theo biểu\" của báo cáo Thông tư 05.",
            (workbook, name, _) =>
            {
                try
                {
                    var parsed = Tt05Parser.Parse(workbook, name);
                    if (parsed.Commune is not { } commune)
                    {
                        throw new FileRejectedException(parsed.Sheets.SelectMany(s => s.Blocks).SelectMany(b => b.Rows).FirstOrDefault(r => Tt05Units.IsProvince(r.Name)) is { } province
                            ? $"Đây là tệp có số liệu của tỉnh ({province.Name}). Tuyến xã cần tệp xuất từ tài khoản xã."
                            : "Tệp không có tên xã ở đầu mỗi quý. Tuyến xã cần tệp \"Xuất theo biểu\" xuất từ tài khoản xã.");
                    }

                    return (size, hash, exportDate) =>
                    {
                        var set = Tt05Documents(parsed, name, size, hash, exportDate, national: false);
                        var summary = JsonNode.Parse(set.Summary!)!.AsObject();
                        summary["commune"] = commune;
                        summary["area"] = AreaCode(tier.Area);
                        summary["match"] = Tt05Communes.Match(commune, tier.Area).ToString();
                        return set with { Summary = summary.ToJsonString() };
                    };
                }
                catch (Tt05ParseException ex)
                {
                    throw new FileRejectedException(ex.Message);
                }
            }) with { Kind = DatasetKinds.Tt05Commune };
        var asking = plan.Accepted.Where(s => MatchOf(s) != nameof(Tt05CommuneMatch.Same)).ToList();
        return new(plan with { Accepted = [.. plan.Accepted.Except(asking)] }, asking, AreaCode(tier.Area));
    }

    private static string MatchOf(DocumentSet set) => JsonNode.Parse(set.Summary!)!["match"]!.GetValue<string>();

    /// <summary>Lưu tệp đúng xã; tệp phải hỏi được giữ lại chờ <c>data.importConfirm</c>.</summary>
    public JsonObject CommitTt05Commune(SessionToken token, Tt05CommunePlan plan)
    {
        var tier = CurrentTier();
        if (tier?.Id != TierIds.Commune || AreaCode(tier.Area) != plan.Area)
        {
            throw new BridgeException("tier.area", "Địa bàn đã đổi trong lúc đọc tệp. Chọn lại tệp.");
        }

        var result = CommitHmedImport(plan.Ready);
        if (plan.Asking.Count == 0) return result;
        var id = Guid.NewGuid().ToString("N");
        pendingCommune.SetOrThrow(token, new(id, plan, plan.Ready.Replace && plan.Ready.Accepted.Count == 0, time.GetUtcNow() + PendingLifetime));
        result["pending"] = id;
        result["questions"] = new JsonArray(plan.Asking.Select((set, i) =>
        {
            var name = JsonNode.Parse(set.Summary!)!["commune"]!.GetValue<string>();
            var same = MatchOf(set) == nameof(Tt05CommuneMatch.Ambiguous);
            return (JsonNode?)new JsonObject
            {
                ["index"] = i,
                ["name"] = set.FileName,
                ["commune"] = name,
                ["selected"] = tier.Area.CommuneName,
                ["province"] = tier.Area.ProvinceName,
                ["kind"] = same ? "ambiguous" : "different",
                ["provinces"] = Strings(Tt05Communes.Provinces(name)),
                ["reason"] = same
                    ? $"Tệp ghi {name}. Có {Tt05Communes.Provinces(name).Count} nơi cùng tên này và tệp không ghi tỉnh. Địa bàn đang chọn là {tier.Area.CommuneName}, {tier.Area.ProvinceName}."
                    : $"Tệp ghi {name}, địa bàn đang chọn là {tier.Area.CommuneName}, {tier.Area.ProvinceName}.",
            };
        }).ToArray());
        return result;
    }

    /// <summary><c>data.importConfirm</c> {pending, files: [index]}: lưu các tệp người dùng xác nhận là của xã đang chọn, bỏ các tệp còn lại.</summary>
    private JsonObject ConfirmTt05Commune(JsonNode? p)
    {
        var token = SessionScope.For(session).Capture();
        var id = Required(p, "pending");
        var current = pendingCommune.GetOrDefault(token);
        if (current?.Id != id || current.Expires <= time.GetUtcNow())
        {
            throw new BridgeException("data.pendingGone", "Tệp đang chờ đã hết hạn hoặc đã bị bỏ. Chọn lại tệp.");
        }

        var chosen = (p?["files"] as JsonArray)?.Select(n => n is JsonValue v && v.TryGetValue<int>(out var i) ? i : -1).Distinct().ToList() ?? [];
        if (chosen.Any(i => i < 0 || i >= current.Plan.Asking.Count))
        {
            throw new BridgeException("invalid_params", "Danh sách tệp không hợp lệ.");
        }

        if (CurrentTier() is not { Id: TierIds.Commune } tier || AreaCode(tier.Area) != current.Plan.Area)
        {
            pendingCommune.Clear();
            throw new BridgeException("tier.area", "Địa bàn đã đổi trong lúc chờ xác nhận. Chọn lại tệp.");
        }

        var result = CommitHmedImport(new(current.Replace, [.. chosen.Select(i => current.Plan.Asking[i])], [], []) { Kind = DatasetKinds.Tt05Commune });
        pendingCommune.Clear();
        return result;
    }
}
