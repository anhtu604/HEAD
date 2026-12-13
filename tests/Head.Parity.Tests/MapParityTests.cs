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
