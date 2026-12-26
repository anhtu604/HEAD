using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Session;

namespace Head.App;

/// <summary>
/// Số ước tính quần thể nhập tay (QĐ-T63): <c>tt05.estimates</c> { province, year } cho bảng nhập, <c>tt05.setEstimates</c>
/// { province, year, rows: [{ group, value, source }] } lưu cả bảng của một tỉnh, một năm. Không dùng chung với
/// <c>plhiv.estimates</c> (số ước tính người nhiễm HIV cho 95 thứ nhất).
/// </summary>
internal sealed partial class Tt05Bridge
{
    /// <summary>Danh sách <see cref="Tt05TypedEstimate"/> dạng JSON. Tệp Excel mẫu (G13) sau này ghi vào cùng chỗ này.</summary>
    internal const string EstimatesKey = "tt05.estimates";

    /// <summary>Bỏ qua dòng hỏng, để một dòng sai không làm mất các số khác.</summary>
    internal static List<Tt05TypedEstimate> ReadEstimates(HeadDatabase db)
    {
        if (db.Settings.Get(EstimatesKey) is not { } json) return [];
        try
        {
            return (JsonSerializer.Deserialize(json, Tt05Json.Default.ListTt05TypedEstimate) ?? [])
                .Where(e => e is { Province: not null, Group: not null, Date: not null, Source: not null, Value: > 0 } && Math.Floor(e.Value) == e.Value && Tt05Estimates.Groups.Any(g => g.Id == e.Group))
                .GroupBy(e => (e.Province, e.Year, e.Group)).Select(g => g.Last()).ToList();
        }
        catch (JsonException)
        {
            return [];
        }
    }

    /// <summary>Tỉnh được nhập, sau khi kiểm quyền của tuyến. Tuyến Tỉnh không cần chọn; tuyến khác chưa chọn thì null.</summary>
    private static string? EstimateProvince(JsonNode? p, Reach reach)
    {
        var name = Field(p, "province");
        if (name.Length == 0) return reach.Provinces.Count == 1 ? reach.Provinces[0] : null;
        return reach.Provinces.Contains(name) ? name : throw new BridgeException("data.forbidden", "Địa bàn này không thuộc tuyến đang dùng.");
    }

    private static int EstimateYear(JsonNode? p) => p?["year"] is JsonValue v && v.TryGetValue<int>(out var y) && y is >= 2000 and <= 2100
        ? y : throw new BridgeException("invalid_params", "Năm không hợp lệ.");

    private Func<JsonNode?> PrepareEstimates(SessionToken token, HeadDatabase db, JsonNode? p, Tier tier)
    {
        var reach = ReachOf(tier);
        var province = EstimateProvince(p, reach);
        var year = EstimateYear(p);
        var load = PrepareModel(token, db, tier.Id == "TW", allowEmpty: true);
        return () =>
        {
            var model = load();
            var used = model.Estimates;
            return new JsonObject
            {
                ["province"] = province ?? "",
                ["provinces"] = Strings(reach.Provinces),
                ["year"] = year,
                ["years"] = new JsonArray(model.Periods.Select(q => q.Year).Append(year).Distinct().OrderDescending().Select(y => (JsonNode?)y).ToArray()),
                ["scope"] = province is null ? null : Tt05Estimates.Scope(province),
                ["note"] = province is null ? null : used.FileNote(year, province),
                ["rows"] = new JsonArray(province is null ? [] : Tt05Estimates.Groups.Select(g =>
                {
                    var file = used.InFile(year, province, g.Id);
                    var own = used.Typed(year, province, g.Id);
                    return (JsonNode?)new JsonObject
                    {
                        ["group"] = g.Id,
                        ["name"] = g.Name,
                        ["file"] = file.Text,
                        ["hasFile"] = file.Value is not null,
                        ["value"] = own is null ? "" : Tt05Text.Number(own.Value),
                        ["source"] = own?.Source ?? "",
                        ["status"] = own is null ? (file.Value is null ? "" : "Đang dùng số trong tệp.")
                            : $"Nhập ngày {own.Day}." + (file.Value is { } f && f != own.Value ? " Khác số trong tệp." : ""),
                    };
                }).ToArray()),
            };
        };
    }

    /// <summary>
    /// Kiểm hết các hàng rồi mới ghi một lần, nên một ô sai thì không số nào được lưu. Hàng trống cả số và nguồn là xóa số đã lưu.
    /// Hàng không đổi giữ ngày nhập cũ.
    /// </summary>
    private void SaveEstimates(HeadDatabase db, JsonNode? p, Tier tier)
    {
        var province = EstimateProvince(p, ReachOf(tier)) ?? throw new BridgeException("invalid_params", "Chọn tỉnh trước khi nhập.");
        var code = Tt05Units.CurrentProvince(province)!.Code;
        var year = EstimateYear(p);
        if (p?["rows"] is not JsonArray { Count: > 0 } rows) throw new BridgeException("invalid_params", "Thiếu số ước tính cần lưu.");
        var today = time.GetUtcNow().AddHours(7).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var saved = ReadEstimates(db);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows)
        {
            var group = Tt05Estimates.Groups.FirstOrDefault(g => g.Id == Field(row, "group"));
            if (group.Id is null || !seen.Add(group.Id)) throw new BridgeException("invalid_params", "Nhóm không hợp lệ.");
            var source = string.Join(' ', Field(row, "source").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
            // Giá trị phải là chữ người dùng gõ: thiếu hay sai kiểu không được hiểu thành ô trống, vì ô trống là xóa.
            if (row?["value"] is not JsonValue cell || !cell.TryGetValue<string>(out var text) || !Tt05Estimates.TryRead(text, out var value)) throw new BridgeException("invalid_params", $"{group.Name}: {Tt05Estimates.NotANumber}");
            if (value is null && source.Length > 0) throw new BridgeException("invalid_params", $"{group.Name}: {Tt05Estimates.SourceOnly}");
            if (source.Length > Tt05Estimates.MaxSource) throw new BridgeException("invalid_params", $"{group.Name}: nguồn dài quá {Tt05Estimates.MaxSource} ký tự.");
            var old = saved.Find(e => e.Province == code && e.Year == year && e.Group == group.Id);
            if (old is not null && value == old.Value && source == old.Source) continue;
            if (old is not null) saved.Remove(old);
            if (value is { } n) saved.Add(new(code, year, group.Id, n, today, source));
        }

        WriteEstimates(db, saved);
    }

    private void WriteEstimates(HeadDatabase db, List<Tt05TypedEstimate> saved)
    {
        if (saved.Count == 0) db.Settings.Remove(EstimatesKey);
        else db.Settings.Set(EstimatesKey, JsonSerializer.Serialize(saved.OrderBy(e => e.Province, StringComparer.Ordinal).ThenBy(e => e.Year).ThenBy(e => e.Group, StringComparer.Ordinal).ToList(),
            Tt05Json.Default.ListTt05TypedEstimate), time.GetUtcNow());
    }
}
