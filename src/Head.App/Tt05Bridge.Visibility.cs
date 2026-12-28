using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tt05;

namespace Head.App;

internal sealed partial class Tt05Bridge
{
    private const string HiddenKey = "tt05.hiddenRules";
    private static readonly HashSet<string> KnownCodes = Tt05RuleSet.Default.Rules.Select(r => r.Code)
        .Concat(Tt05RuleSet.Default.ForCommune().Rules.Select(r => r.Code)).Concat(Tt05Sources.Rules.Select(r => r.Code)).ToHashSet(StringComparer.Ordinal);

    // Chỉ lưu các mã đã tắt. Không chuyển lựa chọn hiển thị vào bộ máy kiểm tra.
    private static HashSet<string> Hidden(HeadDatabase db) =>
        JsonNode.Parse(db.Settings.Get(HiddenKey) ?? "[]")!.AsArray().Select(n => n!.GetValue<string>())
            .Where(KnownCodes.Contains).ToHashSet(StringComparer.Ordinal);

    private void SetVisibility(HeadDatabase db, JsonNode? p, HashSet<string> hidden)
    {
        if (p?["reset"] is JsonValue reset && reset.TryGetValue<bool>(out var all) && all)
            hidden.Clear();
        else
        {
            var code = Field(p, "code");
            if (!KnownCodes.Contains(code) || p?["visible"] is not JsonValue flag || !flag.TryGetValue<bool>(out var visible))
                throw new BridgeException("invalid_params", "Chọn quy tắc và trạng thái hiển thị.");
            if (visible) hidden.Remove(code);
            else hidden.Add(code);
        }
        db.Settings.Set(HiddenKey, Strings(hidden.Order(StringComparer.Ordinal)).ToJsonString(), time.GetUtcNow());
    }

    private static JsonArray Guide(HashSet<string> hidden, Tt05RuleSet rules, bool commune = false)
    {
        var rows = new JsonArray();
        void Add(string code, string level, string section, Tt05Explanation e, string condition, string advice, double? limit, double min)
        {
            rows.Add(new JsonObject
            {
                ["code"] = code, ["level"] = level, ["section"] = section, ["visible"] = !hidden.Contains(code),
                ["group"] = e.Group, ["name"] = e.Name, ["checks"] = e.Checks, ["example"] = e.Example,
                ["short"] = e.Short, ["must"] = e.Must, ["step"] = e.Step, ["unless"] = e.Unless,
                ["mayBeValid"] = e.MayBeValid, ["action"] = e.Action, ["condition"] = condition, ["advice"] = advice,
                ["threshold"] = limit, ["minDen"] = min,
            });
        }
        foreach (var r in commune ? rules.ForCommune().Rules : rules.Rules)
            Add(r.Code, r.Level.ToString(), r.Sheet ?? (r.Code.StartsWith("K-", StringComparison.Ordinal)
                ? "So với quý trước" : "Cấu trúc và tệp"), r.ThresholdChanged ? r.Explanation with { Example = $"{r.Explanation.Example} Ví dụ theo ngưỡng mặc định {r.DefaultLimit}." } : r.Explanation, r.Condition, r.Advice, r.Threshold, r.MinDenominator);
        foreach (var r in commune ? [] : Tt05Sources.Rules)
            Add(r.Code, r.Level, "Đối chiếu nguồn", r.Explanation, r.Title, r.Note, r.Limit, r.Min);
        return rows;
    }
}
