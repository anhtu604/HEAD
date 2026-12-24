using System.Text.Json;
using System.Text.Json.Nodes;

namespace Head.Engine.Tt05;

/// <summary>
/// Ngưỡng người dùng đã chỉnh, lưu trong cài đặt của máy: <c>{"B4-08":{"percent":95}}</c>. Chỉ sáu ngưỡng của QĐ-T55 được chỉnh
/// (QĐ-T81). Chỉ lưu ngưỡng khác mặc định, nên đổi về đúng mặc định cũng là xóa.
/// </summary>
public static class Tt05Thresholds
{
    public const decimal Least = 0.1m, Most = 100;

    /// <summary>Các ngưỡng được chỉnh, theo thứ tự trên màn Cài đặt.</summary>
    public static readonly IReadOnlyList<string> Codes = ["B4-08", "B4-09", "B3-06", "B2-08", "B8-04", "K-01"];

    /// <summary>Đọc ngưỡng đã lưu. Mục hỏng hoặc ngoài giới hạn thì dùng mặc định và nêu trong <c>Problems</c>, không báo lỗi.</summary>
    public static (IReadOnlyDictionary<string, decimal> Percents, IReadOnlyList<string> Problems) Read(string? json)
    {
        var kept = new Dictionary<string, decimal>(StringComparer.Ordinal);
        if (string.IsNullOrEmpty(json)) return (kept, []);
        JsonObject? saved;
        try
        {
            saved = JsonNode.Parse(json) as JsonObject;
            // Tên trùng chỉ bị phát hiện khi đọc từng mục.
            _ = saved?.Count;
        }
        catch (Exception e) when (e is JsonException or ArgumentException)
        {
            saved = null;
        }

        if (saved is null) return (kept, ["Không đọc được ngưỡng đã lưu trên máy này. HEAD đang dùng ngưỡng mặc định."]);
        var wrong = new List<string>();
        foreach (var code in Codes)
        {
            if (!saved.TryGetPropertyValue(code, out var entry)) continue;
            if ((entry as JsonObject)?["percent"] is JsonValue value && value.TryGetValue<decimal>(out var percent) && Valid(percent)) kept[code] = percent;
            else wrong.Add(code);
        }

        return (kept, wrong.Count == 0 ? [] : [$"Ngưỡng đã lưu của {string.Join(", ", wrong)} không hợp lệ. HEAD đang dùng ngưỡng mặc định cho {(wrong.Count == 1 ? "quy tắc này" : "các quy tắc này")}."]);
    }

    /// <summary>Trong giới hạn và tối đa hai chữ số lẻ, để mức hiện trên màn hình đúng là mức đang dùng.</summary>
    public static bool Valid(decimal percent) => percent is >= Least and <= Most && decimal.Round(percent, 2) == percent;

    public static string Write(IReadOnlyDictionary<string, decimal> percents) =>
        new JsonObject(Codes.Where(c => percents.TryGetValue(c, out var p) && p != Default(c))
            .Select(c => KeyValuePair.Create(c, (JsonNode?)new JsonObject { ["percent"] = percents[c] }))).ToJsonString();

    public static decimal Default(string code) => (decimal)Tt05RuleSet.Default.Rule(code)!.DefaultThreshold!.Value * 100;

    /// <summary>Bộ quy tắc với các ngưỡng này. Không chỉnh gì thì trả đúng bộ quy tắc gốc.</summary>
    public static Tt05RuleSet Apply(IReadOnlyDictionary<string, decimal> percents) => percents.Count == 0 ? Tt05RuleSet.Default
        : Tt05RuleSet.Default.WithThresholds(percents.ToDictionary(p => p.Key, p => ((double?)(double)(p.Value / 100), (double?)null), StringComparer.Ordinal));
}
