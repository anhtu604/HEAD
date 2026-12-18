using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Quality;
using Head.Engine.Records;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp bản đồ theo xã với HEAD 1.0 (oracle/epi-probes.cjs → epi.oracle.json, mục <c>map</c> của mỗi lượt và
/// <c>geo</c>, <c>scales</c>): địa giới đã chiếu (<c>Be</c>, <c>Xe</c>), đường rút gọn và khung bao (<c>ea</c>), khu vực
/// của xã (<c>je</c>), ghép hồ sơ (<c>_e</c>, <c>Ve</c>), xã trong bộ lọc địa bàn, 11 chỉ số dịch tễ (<c>Qi</c>), 4 chỉ số
/// chất lượng, thang màu đếm ca (<c>ti</c>).
/// </summary>
public sealed partial class IntakeParityTests
{
    private static string Sha256(IEnumerable<string> parts) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join("\n", parts))));

    private static JsonNode? Number(double? v) => v is { } x ? JsonValue.Create(x) : null;

    [Fact]
    public void MapGeometry()
    {
        var miss = new Mismatches("Be, Xe, ea, je (địa giới)");
        var shapes = CommuneShapes.Default;
        var lookup = CommuneLookup.Default;
        var n = 0;
        foreach (var entry in EpiRoot.GetProperty("geo").EnumerateObject())
        {
            var provinces = entry.Name.Split(',').Select(code => shapes.Provinces.First(p => p.Code == code)).ToList();
            var layout = MapLayout.Create(provinces);
            var want = entry.Value;
            var at = "tỉnh " + entry.Name;
            Check(miss, at, "khóa", layout.Key, entry.Name);
            Check(miss, at, "Côn Đảo", layout.HasIsland.ToString(), want.GetProperty("island").GetBoolean().ToString());
            var compact = layout.Units.Select(u => MapLayout.Compact(u.Path)).ToList();
            Check(miss, at, "đường (SHA-256)", Sha256(layout.Units.Select(u => u.Path)), want.GetProperty("paths").GetString()!);
            Check(miss, at, "đường rút gọn (SHA-256)", Sha256(compact), want.GetProperty("compact").GetString()!);
            var units = new JsonArray();
            for (var i = 0; i < layout.Units.Count; i++)
            {
                var u = layout.Units[i];
                var o = new JsonObject
                {
                    ["province"] = u.Province.Code,
                    ["code"] = u.Commune.Code,
                    ["name"] = u.Commune.Name,
                    ["short"] = u.Commune.Short,
                    ["provinceName"] = u.Province.Name,
                };
                if (provinces.Count == 1)
                {
                    o["d"] = u.Path;
                    o["compact"] = compact[i];
                }

                o["box"] = u.IsIsland ? null : Ints(MapLayout.PathBox(u.Path));
                o["region"] = CommuneMap.Region(u, lookup);
                units.Add(o);
            }

            Check(miss, at, "xã", Text(units), Text(want.GetProperty("units")));
            n++;
        }

        Assert.True(n >= 10, $"epi.oracle.json chỉ có {n} tập tỉnh");
        miss.AssertNone();
    }

    [Fact]
    public void MapCountScale()
    {
        var miss = new Mismatches("ti (thang màu đếm ca)");
        foreach (var s in EpiRoot.GetProperty("scales").EnumerateArray())
        {
            var max = s[0].GetDouble();
            var scale = MapScale.ForMax(max);
            var got = new JsonArray(
                JsonValue.Create(max),
                JsonValue.Create(scale.Step),
                scale.Labels.Count,
                Strings(scale.Labels),
                Ints(scale.Palette),
                Ints(new[] { 0, 1, max / 2, max }.Select(scale.ClassOf)));
            Check(miss, "lớn nhất " + max, "thang", Text(got), Text(s));
        }

        miss.AssertNone();
    }

    /// <summary>Bản đồ dịch tễ và chất lượng của một lượt (mục <c>map</c> của oracle).</summary>
    private static void CompareMap(
        Mismatches miss,
        string at,
        JsonElement run,
        FilteredRecords records,
        IReadOnlyList<CaseRecord> deduped,
        QualityAggregator quality,
        DuplicateState state,
        DateOnly today)
    {
        var selection = run.GetProperty("selection").EnumerateObject()
            .ToDictionary(p => p.Name, p => (IReadOnlySet<string>)Names(p.Value).ToHashSet(StringComparer.Ordinal), StringComparer.Ordinal);
        var want = run.GetProperty("map");
        var epi = CommuneMap.Epidemic(records, selection, deduped, CommuneShapes.Default, CommuneLookup.Default, today);
        Check(miss, at, "bản đồ dịch tễ", Text(ShowMap(epi, metrics: true)), Text(want.GetProperty("epi")));
        var q = CommuneMap.Quality(records, selection, deduped, CommuneShapes.Default, CommuneLookup.Default, quality, state);
        Check(miss, at, "bản đồ chất lượng", Text(ShowMap(q, metrics: false)), Text(want.GetProperty("quality")));
        CheckProvinceLayer(miss, at, epi, records.Analysis);
        CheckProvinceLayer(miss, at, q, records.Raw);

        // Tuyến Trung ương, Viện chưa lọc tỉnh: đủ 34 tỉnh của địa giới, số liệu vẫn đúng các bất biến trên.
        if (!selection.ContainsKey(FilterKeys.Province))
        {
            var all = CommuneMap.Epidemic(records, selection, deduped, CommuneShapes.Default, CommuneLookup.Default, today, allProvinces: true);
            miss.Check(all?.Assignment.Provinces.Count == CommuneShapes.Default.Provinces.Count, () => $"{at} · đủ tỉnh: {all?.Assignment.Provinces.Count}");
            CheckProvinceLayer(miss, at + " (đủ tỉnh)", all, records.Analysis);
            CheckProvinceLayer(
                miss, at + " (đủ tỉnh)",
                CommuneMap.Quality(records, selection, deduped, CommuneShapes.Default, CommuneLookup.Default, quality, state, allProvinces: true),
                records.Raw);
        }
    }

    /// <summary>
    /// Lớp tỉnh (HEAD 2.0, không có oracle): có đúng khi bản đồ từ 2 tỉnh; hồ sơ chia hết vào các tỉnh và nhóm chưa rõ tỉnh;
    /// số của tỉnh không nhỏ hơn tổng các xã của tỉnh và bằng tổng đó khi mọi hồ sơ của tỉnh đều ghép được xã; tỷ lệ ARV,
    /// tỷ lệ chất lượng khớp với số đếm của tỉnh.
    /// </summary>
    private static void CheckProvinceLayer(Mismatches miss, string at, MapResult? m, IReadOnlyList<CaseRecord> rows)
    {
        if (m is null)
        {
            return;
        }

        var a = m.Assignment;
        var layer = m.ProvinceLayer;
        if ((a.Provinces.Count >= 2) != (layer is not null))
        {
            miss.Check(false, () => $"{at} · lớp tỉnh: {a.Provinces.Count} tỉnh nhưng lớp tỉnh {(layer is null ? "không có" : "có")}");
            return;
        }

        if (layer is null)
        {
            return;
        }

        var find = CommuneMap.ProvinceMatcher(a.Provinces);
        var perProvince = new int[a.Provinces.Count];
        var unmatchedCommune = new int[a.Provinces.Count];
        var unknown = 0;
        foreach (var r in rows)
        {
            var p = find(r);
            if (p < 0)
            {
                unknown++;
                continue;
            }

            perProvince[p]++;
            if (a.Match(r) < 0)
            {
                unmatchedCommune[p]++;
            }
        }

        if (unknown != layer.Unknown)
        {
            miss.Check(false, () => $"{at} · lớp tỉnh: chưa rõ tỉnh {layer.Unknown}, đếm lại {unknown}");
        }

        if (unknown + perProvince.Sum() != rows.Count)
        {
            miss.Check(false, () => $"{at} · lớp tỉnh: {unknown} + {perProvince.Sum()} khác {rows.Count} hồ sơ");
        }

        var units = a.Layout.Units;
        for (var p = 0; p < a.Provinces.Count; p++)
        {
            var province = a.Provinces[p];
            var inFilter = Enumerable.Range(0, units.Count).Any(i => a.InFilter[i] && ReferenceEquals(units[i].Province, province));
            if (inFilter != layer.InFilter[p])
            {
                miss.Check(false, () => $"{at} · lớp tỉnh {province.Name}: trong bộ lọc {layer.InFilter[p]}, mong đợi {inFilter}");
            }

            if (perProvince[p] > 0 && layer.FilterValues[p].Length == 0)
            {
                miss.Check(false, () => $"{at} · lớp tỉnh {province.Name}: thiếu giá trị Tỉnh/TP để lọc");
            }

            if (!layer.InFilter[p])
            {
                continue;
            }

            var unitsOf = Enumerable.Range(0, units.Count).Where(i => ReferenceEquals(units[i].Province, province)).ToArray();
            if (layer.Metrics is { } metrics)
            {
                foreach (var metric in CommuneMap.Metrics.Where(x => x.Kind == MapValueKind.Count))
                {
                    var own = metrics[metric.Id][p] ?? 0;
                    var communes = unitsOf.Sum(i => m.Metrics![metric.Id][i] ?? 0);
                    if (own < communes || (unmatchedCommune[p] == 0 && own != communes))
                    {
                        miss.Check(false, () => $"{at} · lớp tỉnh {province.Name} {metric.Id}: {own}, tổng các xã {communes}, chưa ghép xã {unmatchedCommune[p]}");
                    }
                }

                var alive = metrics["alive"][p] ?? 0;
                var art = metrics["aliveArt"][p] ?? 0;
                var pct = metrics["arvPct"][p];
                if (alive > 0 ? pct is not { } x || Math.Abs(x - (100.0 * art / alive)) > 1e-9 : pct is not null)
                {
                    miss.Check(false, () => $"{at} · lớp tỉnh {province.Name}: tỷ lệ ARV {pct}, đếm {art}/{alive}");
                }
            }

            if (layer.Quality is { } fields)
            {
                foreach (var field in CommuneMap.QualityFields)
                {
                    if (fields[field.Id][p] is not { } v)
                    {
                        miss.Check(false, () => $"{at} · lớp tỉnh {province.Name} {field.Id}: thiếu số trong bộ lọc");
                        continue;
                    }

                    var communes = unitsOf.Sum(i => m.Quality![field.Id][i]?.Denominator ?? 0);
                    if (v.Denominator < communes || v.Bad > v.Denominator
                        || (v.Percent is { } x && Math.Abs(x - (100.0 * v.Bad / v.Denominator)) > 1e-9))
                    {
                        miss.Check(false, () => $"{at} · lớp tỉnh {province.Name} {field.Id}: {v.Bad}/{v.Denominator}, tổng mẫu các xã {communes}");
                    }
                }
            }
        }
    }

    private static JsonObject? ShowMap(MapResult? m, bool metrics)
    {
        if (m is null)
        {
            return null;
        }

        var a = m.Assignment;
        var o = new JsonObject
        {
            ["key"] = m.Layout.Key,
            ["unmatched"] = a.Unmatched,
            ["latest"] = m.Latest is { } d ? new JsonObject { ["$date"] = d.ToString("yyyy-MM-dd") + "T00:00:00.000" } : null,
            ["inF"] = new JsonArray([.. a.InFilter.Select(x => (JsonNode?)x)]),
            ["keys"] = new JsonArray([.. a.CommuneKeys.Select(k => (JsonNode?)Strings(k))]),
        };
        if (metrics)
        {
            var values = new JsonObject();
            foreach (var metric in CommuneMap.Metrics)
            {
                values[metric.Id] = new JsonArray([.. m.Metrics![metric.Id].Select(Number)]);
            }

            o["metrics"] = values;
        }
        else
        {
            var fields = new JsonObject();
            foreach (var field in CommuneMap.QualityFields)
            {
                fields[field.Id] = new JsonArray([.. m.Quality![field.Id].Select(v => v is { } x
                    ? (JsonNode?)new JsonArray(Number(x.Percent), x.Denominator, x.Bad)
                    : null)]);
            }

            o["fields"] = fields;
        }

        return o;
    }
}
