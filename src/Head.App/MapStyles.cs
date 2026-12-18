using System.Text.Json;
using System.Text.Json.Nodes;

namespace Head.App;

/// <summary>
/// Màu và thang đo của bản đồ do người dùng chọn (D11, 2.0.3), lưu theo tài khoản ở <c>prefs</c> (CSDL mã hóa): ba khóa cho
/// bản đồ dịch tễ (chỉ số đếm ca, chỉ số tỷ lệ) và bản đồ chất lượng. Giao diện gửi chuỗi JSON
/// <c>{ palette, method, levels, thresholds }</c>; C# kiểm cùng quy tắc với <c>web/app/src/work/mapStyle.ts</c> (<c>styleError</c>)
/// rồi lưu dạng chuẩn. Chế độ Cảnh báo dịch (PHCR) không có kiểu: màu đỏ, vàng, xám mang nghĩa nghiệp vụ.
/// </summary>
internal static class MapStyles
{
    public const int MinLevels = 4;
    public const int MaxLevels = 7;

    /// <summary>Chuỗi JSON tối đa 400 ký tự (6 ngưỡng).</summary>
    private const int MaxLength = 400;

    private static readonly string[] Methods = ["default", "equal", "quantile", "custom"];

    /// <summary>Khóa prefs → bảng màu chọn được (bảng đầu là mặc định) và thang là tỷ lệ phần trăm hay không.</summary>
    private static readonly Dictionary<string, (string[] Palettes, bool Percent)> Keys = new(StringComparer.Ordinal)
    {
        ["ui.mapStyle.epiCount"] = (["blue", "green", "orange", "purple"], false),
        ["ui.mapStyle.epiPercent"] = (["blue", "green", "orange", "purple"], true),
        ["ui.mapStyle.quality"] = (["traffic", "orange", "purple", "blue"], true),
    };

    public static bool Handles(string key) => Keys.ContainsKey(key);

    /// <summary>Kiểu dạng chuẩn để lưu; sai thì <see cref="BridgeException"/> <c>invalid_params</c> kèm lý do.</summary>
    public static JsonObject Normalize(string key, string value)
    {
        var (palettes, percent) = Keys[key];
        static BridgeException Bad(string why) => new("invalid_params", why);
        JsonObject o;
        try
        {
            o = value.Length <= MaxLength && JsonNode.Parse(value) is JsonObject parsed ? parsed : throw Bad("Kiểu bản đồ không hợp lệ.");
        }
        catch (JsonException)
        {
            throw Bad("Kiểu bản đồ không hợp lệ.");
        }

        string Text(string name) =>
            o[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : throw Bad("Kiểu bản đồ không hợp lệ.");
        var palette = Text("palette");
        if (!palettes.Contains(palette, StringComparer.Ordinal))
        {
            throw Bad("Bảng màu không hợp lệ.");
        }

        var method = Text("method");
        if (!Methods.Contains(method, StringComparer.Ordinal))
        {
            throw Bad("Cách chia thang không hợp lệ.");
        }

        if (o["levels"] is not JsonValue lv || !lv.TryGetValue<double>(out var levelsRaw) || levelsRaw != Math.Floor(levelsRaw)
            || levelsRaw is < MinLevels or > MaxLevels)
        {
            throw Bad($"Số mức phải từ {MinLevels} đến {MaxLevels}.");
        }

        var levels = (int)levelsRaw;
        if (o["thresholds"] is not JsonArray list)
        {
            throw Bad("Kiểu bản đồ không hợp lệ.");
        }

        var thresholds = new List<double>();
        foreach (var t in list)
        {
            thresholds.Add(t is JsonValue tv && tv.TryGetValue<double>(out var x) ? x : double.NaN);
        }

        if (method != "custom")
        {
            if (thresholds.Count > 0)
            {
                throw Bad("Chỉ nhập ngưỡng khi chọn Tự nhập.");
            }
        }
        else
        {
            if (thresholds.Count != levels - 1)
            {
                throw Bad($"Cần đủ {levels - 1} ngưỡng cho {levels} mức.");
            }

            if (thresholds.Any(t => !double.IsFinite(t) || t < 0))
            {
                throw Bad("Ngưỡng phải là số không âm.");
            }

            if (percent && thresholds.Any(t => t > 100))
            {
                throw Bad("Ngưỡng tỷ lệ không quá 100%.");
            }

            for (var i = 1; i < thresholds.Count; i++)
            {
                if (!(thresholds[i] > thresholds[i - 1]))
                {
                    throw Bad("Các ngưỡng phải tăng dần.");
                }
            }
        }

        return new JsonObject
        {
            ["palette"] = palette,
            ["method"] = method,
            ["levels"] = levels,
            ["thresholds"] = new JsonArray([.. thresholds.Select(t => (JsonNode?)JsonValue.Create(t))]),
        };
    }
}
