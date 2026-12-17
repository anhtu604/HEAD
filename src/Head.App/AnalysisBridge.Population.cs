using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Reports;

namespace Head.App;

/// <summary>
/// Dân số nhập tay theo khóa tập tỉnh (<c>zzPopOv</c>): <c>analysis.populationSet</c> lưu/xóa trong <c>db.Settings</c>
/// (<see cref="PopulationSettingKey"/>), đọc lại cho KPI, sổ báo cáo, biểu đồ/trình chiếu, NĐ30 và trang HTML nhúng.
/// </summary>
internal sealed partial class AnalysisBridge
{
    /// <summary>Khóa cài đặt lưu từ điển dân số nhập tay (<c>{ "Tỉnh A|Tỉnh B": 3500000 }</c>).</summary>
    internal const string PopulationSettingKey = "population.overrides";

    private const double MaxPopulation = 1_000_000_000_000d;

    /// <summary>Từ điển dân số người dùng đã nhập từ CSDL; chưa đặt hoặc hỏng thì rỗng.</summary>
    internal static Dictionary<string, double> ReadPopulationOverrides(HeadDatabase db)
    {
        var result = new Dictionary<string, double>(StringComparer.Ordinal);
        var stored = db.Settings.Get(PopulationSettingKey);
        if (string.IsNullOrWhiteSpace(stored))
        {
            return result;
        }

        try
        {
            if (JsonNode.Parse(stored) is not JsonObject obj)
            {
                return result;
            }

            foreach (var (key, node) in obj)
            {
                if (string.IsNullOrWhiteSpace(key) || key.Length > 500)
                {
                    continue;
                }

                if (TryPositivePopulation(node, out var value))
                {
                    result[key] = value;
                }
            }
        }
        catch (JsonException)
        {
            return [];
        }

        return result;
    }

    /// <summary>Đọc tham số của <c>analysis.populationSet</c>: <c>value</c> null/rỗng để xóa về mặc định; số dương để lưu.</summary>
    internal static (string Key, double? Value) ParsePopulationSet(JsonNode? p)
    {
        if (p is not JsonObject o)
        {
            throw new BridgeException("invalid_params", "Tham số dân số không hợp lệ.");
        }

        var key = o["key"] is JsonValue kv && kv.TryGetValue<string>(out var rawKey) ? rawKey : null;
        if (string.IsNullOrWhiteSpace(key) || key.Length > 500)
        {
            throw new BridgeException("invalid_params", "Khóa tập tỉnh của dân số không hợp lệ.");
        }

        var valueNode = o["value"];
        if (valueNode is null || (valueNode is JsonValue sv && sv.TryGetValue<string>(out var s) && string.IsNullOrWhiteSpace(s)))
        {
            return (key, null);
        }

        if (!TryPositivePopulation(valueNode, out var parsed))
        {
            throw new BridgeException("invalid_params", "Dân số phải là số nguyên dương.");
        }

        return (key, parsed);
    }

    private JsonObject SavePopulation(HeadDatabase db, JsonNode? p)
    {
        var (key, value) = ParsePopulationSet(p);
        var overrides = ReadPopulationOverrides(db);
        if (value is { } n)
        {
            overrides[key] = n;
        }
        else
        {
            overrides.Remove(key);
        }

        if (overrides.Count == 0)
        {
            db.Settings.Remove(PopulationSettingKey);
        }
        else
        {
            var json = new JsonObject();
            foreach (var (k, v) in overrides.OrderBy(e => e.Key, StringComparer.Ordinal))
            {
                json[k] = v;
            }

            db.Settings.Set(PopulationSettingKey, json.ToJsonString(), time.GetUtcNow());
        }

        return new JsonObject
        {
            ["key"] = key,
            ["value"] = value is { } saved ? JsonValue.Create(saved) : null,
        };
    }

    private static JsonObject PopulationMetaJson(PopulationEstimate estimate, bool subProvince) => new()
    {
        ["key"] = estimate.Key,
        ["default"] = estimate.Default,
        ["value"] = estimate.Value,
        ["overridden"] = estimate.Overridden,
        ["missing"] = Array(estimate.Missing.Select(m => (JsonNode?)m)),
        ["subProvince"] = subProvince,
    };

    private static bool TryPositivePopulation(JsonNode? node, out double rounded)
    {
        rounded = 0;
        if (node is not JsonValue v)
        {
            return false;
        }

        double raw;
        if (v.TryGetValue<double>(out var d))
        {
            raw = d;
        }
        else if (v.TryGetValue<long>(out var l))
        {
            raw = l;
        }
        else if (v.TryGetValue<int>(out var i))
        {
            raw = i;
        }
        else if (v.TryGetValue<string>(out var s))
        {
            var clean = s.Replace(".", "", StringComparison.Ordinal).Replace(" ", "", StringComparison.Ordinal).Trim();
            if (!double.TryParse(clean, NumberStyles.Float, CultureInfo.InvariantCulture, out raw))
            {
                return false;
            }
        }
        else
        {
            return false;
        }

        if (!double.IsFinite(raw) || raw <= 0 || raw > MaxPopulation)
        {
            return false;
        }

        rounded = Math.Round(raw, MidpointRounding.AwayFromZero);
        return rounded >= 1 && rounded <= MaxPopulation;
    }
}
