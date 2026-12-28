using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tt05;

namespace Head.App;

// Cài đặt ngưỡng của các quy tắc "Nên xem lại". Lưu riêng từng máy; mọi màn, số phát hiện và tệp xuất dùng cùng một bộ quy tắc.
internal sealed partial class Tt05Bridge
{
    internal const string ThresholdsKey = "tt05.thresholds";

    private sealed record Limits(Tt05RuleSet Rules, IReadOnlyList<string> Problems)
    {
        /// <summary>Ngưỡng đã lưu bị hỏng thì nói ngay trong kết quả kiểm tra, trên màn hình và trong tệp Excel.</summary>
        public Tt05Report Told(Tt05Report report) => Problems.Count == 0 ? report : report with { Notices = [.. Problems, .. report.Notices], Alerts = [.. Problems, .. report.Alerts] };
    }

    private static Limits ReadLimits(HeadDatabase db)
    {
        var (percents, problems) = Tt05Thresholds.Read(db.Settings.Get(ThresholdsKey));
        return new(Tt05Thresholds.Apply(percents), problems);
    }

    /// <summary><c>tt05.setThresholds</c> { reset: true } hoặc { values: { mã: phần trăm } }. Một số sai thì không lưu gì.</summary>
    private void SaveThresholds(HeadDatabase db, JsonNode? p)
    {
        Dictionary<string, decimal> next = [];
        if (!(p?["reset"] is JsonValue flag && flag.TryGetValue<bool>(out var reset) && reset))
        {
            if (p?["values"] is not JsonObject values || values.Count == 0) throw new BridgeException("invalid_params", "Thiếu ngưỡng cần lưu.");
            next = new(Tt05Thresholds.Read(db.Settings.Get(ThresholdsKey)).Percents, StringComparer.Ordinal);
            foreach (var (code, node) in values)
            {
                if (!Tt05Thresholds.Codes.Contains(code)) throw new BridgeException("invalid_params", $"Ngưỡng của {code} không chỉnh được.");
                if (node is not JsonValue v || !v.TryGetValue<decimal>(out var percent) || !Tt05Thresholds.Valid(percent))
                    throw new BridgeException("invalid_params", $"Ngưỡng của {code} phải từ 0,1 đến 100, tối đa hai chữ số lẻ.");
                next[code] = percent;
            }
        }

        db.Settings.Set(ThresholdsKey, Tt05Thresholds.Write(next), time.GetUtcNow());
    }

    private static JsonObject ThresholdsJson(HeadDatabase db)
    {
        var limits = ReadLimits(db);
        return new()
        {
            ["rows"] = new JsonArray(Tt05Thresholds.Codes.Select(limits.Rules.Rule).Select(r => (JsonNode?)new JsonObject
            {
                ["code"] = r!.Code,
                ["name"] = r.Explanation.Name,
                ["compare"] = r.Comparisons[0].Op == Tt05Op.Change ? "change" : r.Comparisons[0].Above ? "above" : "below",
                ["percent"] = (decimal)r.Threshold!.Value * 100,
                ["defaultPercent"] = Tt05Thresholds.Default(r.Code),
                ["minimum"] = r.MinDenominator,
                ["changed"] = r.ThresholdChanged,
            }).ToArray()),
            ["problems"] = Strings(limits.Problems),
        };
    }
}
