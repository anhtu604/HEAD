using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Reports;
using Head.Engine.Filters;
using Head.Engine.Tiers;

namespace Head.App;

/// <summary>
/// Dân số nhập tay theo phạm vi địa bàn (<c>zzPopOv</c>): <c>analysis.populationSet</c> lưu/xóa trong <c>db.Settings</c>
/// (<see cref="PopulationSettingKey"/>), đọc lại cho KPI, sổ báo cáo, biểu đồ/trình chiếu, NĐ30 và trang HTML nhúng.
/// </summary>
internal sealed partial class AnalysisBridge
{
    /// <summary>Khóa cài đặt lưu từ điển dân số nhập tay (<c>{ "Tỉnh A|Tỉnh B": 3500000 }</c>).</summary>
    // Cùng từ điển cho khóa tập tỉnh cũ và khóa dia-ban: của xã, khu vực.
    internal const string PopulationSettingKey = "population.overrides";

    private const double MaxPopulation = 1_000_000_000_000d;

    /// <summary>
    /// Độ dài tối đa của khóa dân số. Khóa tập tỉnh nối tên mọi tỉnh bằng "|": ở tuyến Trung ương, toàn quốc, 34 tỉnh đã dài
    /// khoảng 530 ký tự, dữ liệu còn tên tỉnh cũ (63 tỉnh) thì gần 1.000. Giới hạn cũ 500 làm hỏng ô Dân số và Số ước tính ở
    /// phạm vi toàn quốc.
    /// </summary>
    internal const int MaxPopulationKeyLength = 8192;

    /// <summary>Từ điển dân số người dùng đã nhập từ CSDL; chưa đặt hoặc hỏng thì rỗng.</summary>
    internal static Dictionary<string, double> ReadPopulationOverrides(HeadDatabase db, string setting = PopulationSettingKey)
    {
        var result = new Dictionary<string, double>(StringComparer.Ordinal);
        var stored = db.Settings.Get(setting);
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
                if (string.IsNullOrWhiteSpace(key) || key.Length > MaxPopulationKeyLength)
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
        if (string.IsNullOrWhiteSpace(key) || key.Length > MaxPopulationKeyLength)
        {
            throw new BridgeException("invalid_params", "Khóa địa bàn của dân số không hợp lệ.");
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

    private JsonObject SavePopulation(HeadDatabase db, JsonNode? p, string setting)
    {
        var (key, value) = ParsePopulationSet(p);
        var overrides = ReadPopulationOverrides(db, setting);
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
            db.Settings.Remove(setting);
        }
        else
        {
            var json = new JsonObject();
            foreach (var (k, v) in overrides.OrderBy(e => e.Key, StringComparer.Ordinal))
            {
                json[k] = v;
            }

            db.Settings.Set(setting, json.ToJsonString(), time.GetUtcNow());
        }

        return new JsonObject
        {
            ["key"] = key,
            ["value"] = value is { } saved ? JsonValue.Create(saved) : null,
        };
    }

    private static (PopulationEstimate Estimate, bool SubProvince) PopulationFor(
        LoadedAnalysis data,
        IReadOnlyDictionary<string, IReadOnlySet<string>> selection,
        IReadOnlyDictionary<string, double>? overrides)
    {
        var provinces = Population.Provinces(selection.GetValueOrDefault(FilterKeys.Province), data.Scoped);
        var regions = selection.GetValueOrDefault(FilterKeys.Region);
        var communes = selection.GetValueOrDefault(FilterKeys.CommuneKey);
        var subProvince = data.Tier?.Id == TierIds.Commune || regions is not null || communes is not null;
        if (!subProvince)
        {
            var estimate = Population.Estimate(provinces, overrides);
            return (estimate.Overridden || estimate.Missing.Count == 0 ? estimate : estimate with { Value = 0 }, false);
        }

        var scope = JsonSerializer.SerializeToUtf8Bytes(new
        {
            Tier = TierScope.Key(data.Tier),
            Provinces = provinces,
            Regions = regions?.Order(StringComparer.Ordinal).ToArray(),
            Communes = communes?.Order(StringComparer.Ordinal).ToArray(),
        });
        var key = "dia-ban:" + Convert.ToHexString(SHA256.HashData(scope));
        var value = overrides?.GetValueOrDefault(key) ?? 0;
        return (new PopulationEstimate(provinces, key, 0, [], value > 0, value), true);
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
