using System.Text.Json;
using System.Text.Json.Nodes;

namespace Head.Engine.Tiers;

/// <summary>Một tỉnh/TP trong danh sách phân công của Viện.</summary>
public sealed record InstituteProvince(string Code, string Name);

/// <summary>Một Viện khu vực và các tỉnh/TP được phân công (QĐ 1108/QĐ-BYT).</summary>
/// <param name="ShortName">Tên ngắn (<c>shortName</c>, không có thì tên đầy đủ).</param>
/// <param name="RegionLabel">Nhãn khu vực (<c>regionLabel</c>, có thể rỗng).</param>
/// <param name="ShortNameRaw">Giá trị <c>shortName</c> gốc (rỗng khi không khai báo).</param>
public sealed record Institute(
    string Id, string Name, string ShortName, string RegionLabel, IReadOnlyList<InstituteProvince> Provinces, string ShortNameRaw);

/// <summary>Phần cấu hình của một tuyến mà lõi dữ liệu dùng.</summary>
/// <param name="CompareUnitLabel">Nhãn đơn vị so sánh (<c>scope.compareUnitLabel</c>).</param>
/// <param name="LegacyVariant">Bản dựng tương ứng của HEAD 1.0 (<c>scope.legacyVariant</c>: TINH hoặc VIEN).</param>
/// <param name="AllowIdentified">
/// Được xem và xuất danh sách có định danh (<c>isIdentifiedExportAllowed</c>: <c>allowIdentifiedExports !== false</c>).
/// </param>
/// <param name="Thresholds">
/// Ngưỡng cảnh báo của tab Vấn đề theo mã loại cảnh báo (<c>config.thresholds</c>, đọc qua <c>getTierThreshold</c>); null khi
/// tuyến không khai báo.
/// </param>
public sealed record TierConfig(
    string Id, string Label, string ShortLabel, string CompareUnitLabel, string? LegacyVariant, bool AllowIdentified = true,
    JsonObject? Thresholds = null);

/// <summary>Cấu hình tuyến và phân công Viện nhúng trong Head.Engine (<c>tiers.json</c>, <c>getAllInstitutes</c>).</summary>
public static class TierRegistry
{
    private static readonly Lazy<(IReadOnlyList<Institute> Institutes, IReadOnlyDictionary<string, TierConfig> Tiers)> Data = new(Load);

    /// <summary>Bốn Viện theo thứ tự trong tệp.</summary>
    public static IReadOnlyList<Institute> Institutes => Data.Value.Institutes;

    /// <summary>Cấu hình theo mã tuyến (XA, TINH, VIEN, TW).</summary>
    public static IReadOnlyDictionary<string, TierConfig> Tiers => Data.Value.Tiers;

    /// <summary>Viện theo mã; không có thì null.</summary>
    public static Institute? FindInstitute(string? id) => Institutes.FirstOrDefault(x => x.Id == id);

    /// <summary>Nội dung gốc của <c>tiers.json</c> nhúng.</summary>
    public static Stream OpenJson() =>
        typeof(TierRegistry).Assembly.GetManifestResourceStream("Head.Engine.Data.tiers.json")
        ?? throw new InvalidOperationException("Thiếu cấu hình tuyến nhúng Head.Engine.Data.tiers.json");

    private static (IReadOnlyList<Institute>, IReadOnlyDictionary<string, TierConfig>) Load()
    {
        using var stream = OpenJson();
        using var doc = JsonDocument.Parse(stream);
        var root = doc.RootElement;
        static string Str(JsonElement e, string name) =>
            e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";

        var institutes = new List<Institute>();
        if (root.TryGetProperty("institutes", out var inst) && inst.TryGetProperty("list", out var list) && list.ValueKind == JsonValueKind.Array)
        {
            foreach (var i in list.EnumerateArray())
            {
                var provinces = i.TryGetProperty("provinces", out var ps) && ps.ValueKind == JsonValueKind.Array
                    ? ps.EnumerateArray().Select(p => new InstituteProvince(Str(p, "code"), Str(p, "name"))).ToList()
                    : [];
                var name = Str(i, "name");
                var shortName = Str(i, "shortName");
                institutes.Add(new Institute(Str(i, "id"), name, shortName.Length > 0 ? shortName : name, Str(i, "regionLabel"), provinces, shortName));
            }
        }

        var tiers = new Dictionary<string, TierConfig>(StringComparer.Ordinal);
        foreach (var t in root.GetProperty("tiers").EnumerateObject())
        {
            var scope = t.Value.TryGetProperty("scope", out var s) ? s : default;
            var legacy = scope.ValueKind == JsonValueKind.Object ? Str(scope, "legacyVariant") : "";
            tiers[t.Name] = new TierConfig(
                Str(t.Value, "id"),
                Str(t.Value, "label"),
                Str(t.Value, "shortLabel"),
                scope.ValueKind == JsonValueKind.Object ? Str(scope, "compareUnitLabel") : "",
                legacy.Length > 0 ? legacy : null,
                !(t.Value.TryGetProperty("allowIdentifiedExports", out var allow) && allow.ValueKind == JsonValueKind.False),
                t.Value.TryGetProperty("thresholds", out var th) && th.ValueKind == JsonValueKind.Object
                    ? JsonNode.Parse(th.GetRawText()) as JsonObject
                    : null);
        }

        return (institutes, tiers);
    }
}
