using System.Text.Json.Nodes;
using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Records;
using Head.Engine.Text;
using Head.Engine.Tiers;

namespace Head.Engine.Reports;

/// <summary>Số liệu biểu đồ: kết quả tổng hợp, bộ lọc, tuyến và khối so sánh của lần phân tích.</summary>
/// <param name="Analysis">Tổng hợp dữ liệu phân tích (<c>mn().A</c>).</param>
/// <param name="Bench">Tổng hợp dữ liệu so sánh (<c>mn().bench</c>), chỉ có ở bản VIỆN và tuyến xã.</param>
/// <param name="Vien">Bản VIỆN (<c>ht</c>).</param>
public sealed record ChartInputs(
    EpiAggregate Analysis,
    EpiAggregate? Bench,
    FilteredRecords Records,
    Tier? Tier,
    bool Vien,
    CompareInfo Compare,
    KvpnComparison Kvpn,
    EpiReportContext Context,
    ColumnMap Map);

/// <summary>Một slide biểu đồ của trình chiếu: tiêu đề kèm kỳ, dòng cảnh báo, số liệu đã chuẩn hóa.</summary>
public sealed record ChartSlide(string Title, string? Warn, JsonObject Spec);

/// <summary>
/// Biểu đồ của tab Tình hình dịch và Chất lượng (legacy/src/app.js: <c>ri</c>, <c>Sn</c>, <c>monthlyPeriodSpec</c>,
/// <c>buildKvpnChartSpec</c>) và phần chuẩn hóa khi xuất (<c>chartExportSpec</c>, <c>chartExcelFromSpec</c>,
/// <c>chartExcelSpecs</c>; slide biểu đồ của <c>ua</c>). Mỗi biểu đồ là đối tượng JSON như của HEAD 1.0: <c>id</c>,
/// <c>type</c>, <c>labels</c>, <c>series</c> (<c>name</c>, <c>color</c>, <c>data</c>, có thể có <c>labels</c>, <c>colors</c>,
/// <c>y2</c>, <c>line</c>), tiêu đề trục, ghi chú kỳ.
/// </summary>
public static partial class EpiCharts
{
    public const string EpiTab = "Tình hình dịch";
    public const string QualityTab = "Chất lượng dữ liệu";
    public const string QualityTitle = "Tình hình thực hiện XNNM (ca mới sau loại trùng)";
    public const string QualityChartId = "qualityRecentChart";
    public const string EpiMapId = "mapSvg";
    public const string QualityMapId = "qmapSvg";
    public const string NewSexPeriodId = "newSexPeriod";
    public const string NewAgePeriodId = "newAgePeriod";
    public const string NewRoutePeriodId = "newRoutePeriod";

    /// <summary><c>Yn</c>: các nhóm biểu đồ của tab Tình hình dịch theo thứ tự hiển thị.</summary>
    public static readonly IReadOnlyList<(string Group, string[] Ids)> Groups =
    [
        ("Tình hình chung", ["overviewChart", "kvpnChart", "regionChart", "periodCompare", "trend", "monthlyPeriod", "riskTrend", "topHigh", "topLow"]),
        ("Đặc điểm ca nhiễm HIV mới phát hiện", ["communeTrend", "sexNew", "ageChart", "riskTrend2", "routeChart", "riskChart"]),
        ("Đặc điểm ca nhiễm HIV còn sống", ["aliveAgeSex", "aliveEthnicity", "aliveRisk"]),
        ("Đặc điểm ca nhiễm HIV tử vong", ["deadAge", "deadRisk", "deadCause"]),
    ];

    /// <summary>Tập 22 mã biểu đồ hợp lệ (21 mã của <see cref="Groups"/> và <see cref="QualityChartId"/>).</summary>
    public static readonly IReadOnlySet<string> ValidChartIds =
        new HashSet<string>(Groups.SelectMany(g => g.Ids).Append(QualityChartId), StringComparer.Ordinal);

    /// <summary>Tập 24 mã <c>only</c> hợp lệ của <c>analysis.exportCharts</c> (22 biểu đồ và 2 bản đồ).</summary>
    public static readonly IReadOnlySet<string> ValidExportIds =
        new HashSet<string>(ValidChartIds.Concat([EpiMapId, QualityMapId]), StringComparer.Ordinal);

    /// <summary>Mã xuất riêng của thẻ "Ca mới tăng, giảm ở nhóm nào"; không thuộc bộ biểu đồ chung của HEAD 1.0.</summary>
    public const string MovementId = "newMovement";

    /// <summary>Ba mã xuất riêng cho 3 thẻ "Ca mới phát hiện" ở chế độ "Trong kỳ" (tách riêng khỏi <see cref="ValidExportIds"/>).</summary>
    public static readonly IReadOnlySet<string> PeriodCardIds =
        new HashSet<string>([NewSexPeriodId, NewAgePeriodId, NewRoutePeriodId], StringComparer.Ordinal);

    /// <summary><c>O</c> (giao diện sáng).</summary>
    private static class O
    {
        public const string Blue = "#2a78d6";
        public const string Orange = "#eb6834";
        public const string Aqua = "#1baf7a";
        public const string Magenta = "#e87ba4";
        public const string Violet = "#6250d6";
        public const string Grey = "#c3cad3";
        public const string Pale = "#b7d3f6";
        public const string Navy = "#173d66";
        public const string CmpNational = "#6f7e91";
        public const string CmpRegion = "#157f8c";
        public const string CmpLocal = "#2a78d6";
    }

    private const string Total = O.Blue;
    private const string Alive = O.Aqua;
    private const string Dead = O.Orange;

    private static readonly Dictionary<string, string> RouteColors = new(StringComparer.Ordinal)
    {
        ["Tình dục"] = O.Blue,
        ["Đường máu"] = O.Orange,
        ["Mẹ truyền sang con"] = O.Aqua,
        ["Không rõ"] = O.Grey,
    };

    /// <summary><c>kt</c>: thang xanh của các năm.</summary>
    private static readonly string[] Blues = ["#9ec5f4", "#6da7ec", "#3987e5", "#256abf", "#184f95", "#0d366b"];

    private static readonly string[] DeathAgeGroups = ["<18", "18–29", "30–44", "45–59", "60–74", "75+"];

    private const string OtherRisks = "Các đối tượng khác";

    // ---------- Trợ giúp ----------

    private static int Rt(string a, string b) => ViCollation.Instance.Compare(a, b);

    private static string AfterBar(string key) => key.IndexOf('|') is var i and >= 0 ? key[(i + 1)..] : key;

    /// <summary><c>R</c>: một chữ số thập phân, dấu phẩy.</summary>
    private static string R(double x) => JsNumber.ToFixed(x, 1).Replace('.', ',');

    /// <summary><c>w</c>: <c>Number(x || 0).toLocaleString("vi-VN")</c>.</summary>
    public static string W(double x) => ViLocale.Number(x);

    /// <summary>Số của JSON như <c>JSON.stringify</c>: không hữu hạn là null, -0 là 0.</summary>
    private static JsonNode? N(double? x) => x is { } v && double.IsFinite(v) ? JsonValue.Create(v == 0 ? 0.0 : v) : null;

    private static JsonArray Nums(IEnumerable<double?> xs) => [.. xs.Select(N)];

    private static JsonArray Nums(IEnumerable<int> xs) => [.. xs.Select(x => N(x))];

    private static JsonArray Strs(IEnumerable<string> xs) => [.. xs.Select(x => (JsonNode?)JsonValue.Create(x))];

    /// <summary><c>vt</c>: các cặp theo số giảm dần, rồi theo khóa.</summary>
    private static List<KeyValuePair<string, int>> ByCount(IEnumerable<KeyValuePair<string, int>> counts) =>
        [.. counts.Order(Comparer<KeyValuePair<string, int>>.Create((e, n) => n.Value - e.Value is var d and not 0 ? d : Rt(e.Key, n.Key)))];

    private static int Get(JsObject<int>? o, string key) => o.Get(key);

    private static int Get(JsObject<JsObject<int>>? o, string outer, string inner) =>
        o is not null && o.TryGetValue(outer, out var x) ? x.Get(inner) : 0;

    /// <summary><c>xn</c>, <c>Qe</c>: pha hai màu.</summary>
    private static string Mix(string a, string b, double t)
    {
        static int[] Rgb(string c)
        {
            var e = Convert.ToInt32(c[1..7], 16);
            return [(e >> 16) & 255, (e >> 8) & 255, e & 255];
        }

        var i = Rgb(a);
        var s = Rgb(b);
        return "#" + string.Concat(i.Select((x, r) => ((int)JsNumber.Round(x + ((s[r] - x) * t))).ToString("x2", System.Globalization.CultureInfo.InvariantCulture)));
    }

    /// <summary><c>Et</c>: <paramref name="n"/> màu xanh từ nhạt đến đậm.</summary>
    public static IReadOnlyList<string> Scale(int n)
    {
        if (n <= 1)
        {
            return [O.Blue];
        }

        var e = new List<string>();
        if (n <= Blues.Length)
        {
            for (var i = 0; i < n; i++)
            {
                e.Add(Blues[(int)JsNumber.Round(i * (Blues.Length - 1.0) / (n - 1))]);
            }

            return e;
        }

        for (var i = 0; i < n; i++)
        {
            var x = (double)i / (n - 1) * (Blues.Length - 1);
            var s = Math.Min(Blues.Length - 2, (int)Math.Floor(x));
            e.Add(Mix(Blues[s], Blues[s + 1], x - s));
        }

        return e;
    }

    /// <summary><c>se</c>: màu thứ <paramref name="index"/> của thang đảo (đậm trước).</summary>
    private static string Shade(int index, int count) => Scale(Math.Max(count, 2)).Reverse().ElementAt(index);

    private static JsonObject Series(string name, string color, JsonArray data) => new() { ["name"] = name, ["color"] = color, ["data"] = data };

    /// <summary><c>wn</c>: "1.234 (12,3%)" cho từng số.</summary>
    private static JsonArray WithShare(IReadOnlyList<int> values)
    {
        var total = values.Sum();
        return Strs(values.Select(n => $"{W(n)} ({(total != 0 ? R(100.0 * n / total) : "0,0")}%)"));
    }

    /// <summary><c>Jt</c>: cột lũy tích, còn sống, tử vong.</summary>
    private static JsonObject Triple(string id, IReadOnlyList<(string Key, string Label)> items, Func<string, int[]> values) => new()
    {
        ["id"] = id,
        ["type"] = "bar",
        ["yTitle"] = "Số ca",
        ["labels"] = Strs(items.Select(x => x.Label)),
        ["series"] = new JsonArray(
            Series("Lũy tích", Total, Nums(items.Select(x => values(x.Key)[0]))),
            Series("Còn sống", Alive, Nums(items.Select(x => values(x.Key)[1]))),
            Series("Tử vong", Dead, Nums(items.Select(x => values(x.Key) is { Length: > 2 } v ? v[2] : 0)))),
    };

    /// <summary><c>Zt</c>: tỷ trọng (%) theo năm của từng nhóm.</summary>
    private static JsonObject Shares(string id, JsObject<JsObject<int>> byYear, IReadOnlyList<string> years, IReadOnlyList<string> groups, IReadOnlyList<string> colors) => new()
    {
        ["id"] = id,
        ["type"] = "stack100",
        ["pct"] = true,
        ["yTitle"] = "Tỷ trọng (%)",
        ["labels"] = Strs(years),
        ["series"] = new JsonArray([.. groups.Select((a, r) => (JsonNode)Series(a, colors[r], Nums(years.Select(o =>
        {
            byYear.TryGetValue(o, out var l);
            var c = l?.Sum(x => x.Value) ?? 0;
            return c != 0 ? 100.0 * l.Get(a) / c : 0;
        }).Select(x => (double?)x))))]),
    };

    // ---------- ri ----------

    /// <summary><c>ri(A, {...En(bench, A), bench})</c> cùng <c>monthlyPeriodSpec()</c>: biểu đồ của tab Tình hình dịch theo id.</summary>
    public static Dictionary<string, JsonObject> Epidemic(ChartInputs input)
    {
        var t = input.Analysis;
        var e = input.Context;
        var tierId = input.Tier?.Id ?? (input.Vien ? TierIds.Institute : TierIds.Province);
        var instituteId = input.Tier?.Area.Institute ?? "";
        var bench = input.Bench;
        var i = e.Years;
        var n = new Dictionary<string, JsonObject>(StringComparer.Ordinal)
        {
            ["kvpnChart"] = KvpnChart(input.Kvpn, t.Alive, t.Dead),
            ["overviewChart"] = new JsonObject
            {
                ["id"] = "overviewChart",
                ["type"] = "bar",
                ["labels"] = Strs(["Lũy tích", "Còn sống", "Tử vong"]),
                ["series"] = new JsonArray(new JsonObject
                {
                    ["name"] = "Số ca",
                    ["color"] = Total,
                    ["colors"] = Strs([Total, Alive, Dead]),
                    ["data"] = Nums([t.Total, t.Alive, t.Dead]),
                }),
            },
        };

        {
            var h = input.Vien ? t.Provinces : tierId == TierIds.Commune && bench is not null ? bench.Regions : t.Regions;
            var d = h.Keys.Where(u => !input.Vien || u != RecordNormalizer.UnknownPlace)
                .Order(Comparer<string>.Create((u, g) => h[g][0] - h[u][0] is var x and not 0 ? x : Rt(u, g))).ToList();
            n["regionChart"] = Triple("regionChart", [.. d.Select(u => (u, input.Vien ? TextNormalizer.StripProvincePrefix(u) : u))], k => h[k]);
        }

        var partialYear = ReportPeriods.PartialCutoffYear(input.Records.Cutoff);
        var fullYear = input.Records.Period.Comparison == PeriodComparison.Full;
        {
            var years = i.Skip(Math.Max(0, i.Count - 2)).ToList();
            var counts = years.Select(y => new[] { t.NewCases.Get(y), t.Deaths.Get(y) }).ToList();
            var comparable = years.Count == 2 && !(fullYear && years[1] == partialYear);
            string Change(int value, int previous) =>
                previous != 0 ? $" ({(value >= previous ? "+" : "")}{R(100.0 * (value - previous) / previous)}%)" : "";
            n["periodCompare"] = new JsonObject
            {
                ["id"] = "periodCompare",
                ["type"] = "bar",
                ["yTitle"] = "Số ca",
                ["labels"] = Strs(["Số HIV mới phát hiện", "Tử vong"]),
                ["series"] = new JsonArray([.. years.Select((year, index) =>
                {
                    var s = Series(e.YearLabel(year), index == years.Count - 1 ? O.Blue : O.Pale, Nums(counts[index]));
                    if (index == 1 && comparable)
                    {
                        s["labels"] = Strs(counts[index].Select((value, metric) => W(value) + Change(value, counts[0][metric])));
                    }

                    return (JsonNode)s;
                })]),
            };
        }

        {
            var h = i.Select(u => t.NewCases.Get(u)).ToList();
            var d = i.Select(u => t.Deaths.Get(u)).ToList();
            n["trend"] = new JsonObject
            {
                ["id"] = "trend",
                ["type"] = "bar",
                ["yTitle"] = "Số ca",
                ["y2Title"] = "TV/MPH (%)",
                ["labels"] = Strs(i),
                ["series"] = new JsonArray(
                    Series("Mới phát hiện", Total, Nums(h)),
                    Series("Tử vong", Dead, Nums(d)),
                    new JsonObject
                    {
                        ["name"] = "Tỷ lệ tử vong/mới phát hiện (%)",
                        ["color"] = O.Violet,
                        ["y2"] = 1,
                        ["data"] = Nums(h.Select((u, g) => u != 0 ? 100.0 * d[g] / u : (double?)null)),
                    }),
            };
        }

        {
            var h = i.Select(g => t.NewCases.Get(g)).ToList();
            var d = i.Select(g => t.NewHeterosexual.Get(g)).ToList();
            var u = i.Select(g => t.NewMsm.Get(g)).ToList();
            JsonObject Line(string name, string color, JsonArray data) => new() { ["name"] = name, ["color"] = color, ["line"] = 1, ["data"] = data };
            n["riskTrend"] = new JsonObject
            {
                ["id"] = "riskTrend",
                ["type"] = "combo",
                ["yTitle"] = "Số ca",
                ["labels"] = Strs(i),
                ["series"] = new JsonArray(
                    Series("Tổng số MPH", O.Pale, Nums(h)),
                    Line("Tình dục khác giới", O.Orange, Nums(d)),
                    Line("MSM", O.Aqua, Nums(u)),
                    Line("Các nhóm còn lại", O.Violet, Nums(h.Select((g, p) => Math.Max(0, g - d[p] - u[p]))))),
            };
        }

        if (input.Vien)
        {
            if (tierId == TierIds.Institute && (instituteId.Length == 0 || instituteId == "IPHCM"))
            {
                var d = (bench ?? t).Provinces;
                JsonObject Pick(string id, string[] names)
                {
                    var v = names.Select(name => d.Keys.FirstOrDefault(b => TextNormalizer.ProvinceKey(b) == TextNormalizer.ProvinceKey(name)))
                        .Where(k => !string.IsNullOrEmpty(k)).Select(k => k!).ToList();
                    return Triple(id, [.. v.Select(k => (k, TextNormalizer.StripProvincePrefix(k)))], k => d[k]);
                }

                n["topHigh"] = Pick("topHigh", ["TP. Hồ Chí Minh", "Đồng Nai", "Tây Ninh"]);
                n["topLow"] = Pick("topLow", ["Cần Thơ", "An Giang", "Cà Mau", "Đồng Tháp", "Vĩnh Long"]);
            }
            else
            {
                var d = t.Provinces;
                var h = d.Keys.Where(g => g != RecordNormalizer.UnknownPlace && d[g][0] > 0).ToList();
                var top = h.Order(Comparer<string>.Create((g, p) => d[p][0] - d[g][0] is var x and not 0 ? x : Rt(g, p))).Take(5);
                var low = h.Order(Comparer<string>.Create((g, p) => d[g][0] - d[p][0] is var x and not 0 ? x : Rt(g, p))).Take(5);
                n["topHigh"] = Triple("topHigh", [.. top.Select(g => (g, TextNormalizer.StripProvincePrefix(g)))], k => d[k]);
                n["topLow"] = Triple("topLow", [.. low.Select(g => (g, TextNormalizer.StripProvincePrefix(g)))], k => d[k]);
            }
        }
        else
        {
            var peer = tierId == TierIds.Commune && bench is not null ? bench.Communes : t.Communes;
            var h = peer.Keys.Where(g => AfterBar(g) != RecordNormalizer.UnknownPlace && peer[g][0] > 0).ToList();
            var d = h.Order(Comparer<string>.Create((g, p) => peer[p][0] - peer[g][0] is var x and not 0 ? x : Rt(g, p))).Take(5);
            var u = h.Order(Comparer<string>.Create((g, p) => peer[g][0] - peer[p][0] is var x and not 0 ? x : Rt(g, p))).Take(5);
            n["topHigh"] = Triple("topHigh", [.. d.Select(g => (g, AfterBar(g)))], k => peer[k]);
            n["topLow"] = Triple("topLow", [.. u.Select(g => (g, AfterBar(g)))], k => peer[k]);
        }

        {
            var src = tierId == TierIds.Commune && bench is not null ? bench : t;
            var h = input.Vien ? t.NewByProvince : src.NewByCommune;
            var d = new JsObject<int>();
            foreach (var p in h.Keys)
            {
                if (!i.Any(year => Get(h, p, year) != 0) || AfterBar(p) == RecordNormalizer.UnknownPlace || p == RecordNormalizer.UnknownPlace)
                {
                    continue;
                }

                var row = input.Vien ? (t.Provinces.TryGetValue(p, out var pr) ? pr : null) : (src.Communes.TryGetValue(p, out var cr) ? cr : null);
                d.Add(p, row?[0] ?? 0);
            }

            var u = ByCount(d).Select(p => p.Key).Take(input.Vien ? 99 : 5).ToList();
            var g = Scale(i.Count);
            n["communeTrend"] = new JsonObject
            {
                ["id"] = "communeTrend",
                ["type"] = "bar",
                ["yTitle"] = "Số ca",
                ["labels"] = Strs(u.Select(p => input.Vien ? TextNormalizer.StripProvincePrefix(p) : AfterBar(p))),
                ["series"] = new JsonArray([.. i.Select((p, v) => (JsonNode)Series(e.YearLabel(p), g[v], Nums(u.Select(x => Get(h, x, p)))))]),
            };
        }

        n["sexNew"] = Shares("sexNew", t.NewBySex, i, ["Nam", "Nữ"], [O.Blue, O.Magenta]);
        n["ageChart"] = Shares("ageChart", t.NewByAge, i, HivClassifier.AgeGroups, Scale(HivClassifier.AgeGroups.Count));
        {
            var h = Shares("routeChart", t.NewByRoute, i, HivClassifier.RouteGroups, [.. HivClassifier.RouteGroups.Select(d => RouteColors[d])]);
            h["type"] = "area100";
            n["routeChart"] = h;
        }

        var r = SumYears(t.NewByRisk, i);
        var periodRisk = new JsObject<int>();
        foreach (var row in input.Records.PeriodNew)
        {
            periodRisk.Add(row.Risk);
        }

        n["riskChart"] = new JsonObject
        {
            ["id"] = "riskChart",
            ["type"] = "treemap",
            ["title"] = "Số HIV mới phát hiện theo nhóm đối tượng" + (i.Count > 0 ? $" ({ReportPeriods.YearRange(i)})" : ""),
            ["periodNote"] = "Kỳ báo cáo " + ReportPeriods.PeriodLabel(input.Records.Period, input.Records.Cutoff),
            ["items"] = new JsonArray([.. ByCount(periodRisk).Where(h => h.Value > 0)
                .Select(h => (JsonNode)new JsonArray(JsonValue.Create(HivClassifier.RiskGroup(h.Key)), N(h.Value)))]),
            ["labels"] = new JsonArray(),
            ["series"] = new JsonArray(),
        };

        {
            var h = ByCount(r).Take(5).Select(g => g.Key).ToList();
            List<string> d = [.. h, OtherRisks];
            var u = Scale(i.Count);
            n["riskTrend2"] = new JsonObject
            {
                ["id"] = "riskTrend2",
                ["type"] = "bar",
                ["yTitle"] = "Số ca",
                ["wrap"] = 12,
                ["labels"] = Strs(d.Select(g => g == OtherRisks ? g : HivClassifier.RiskGroup(g))),
                ["series"] = new JsonArray([.. i.Select((g, p) => (JsonNode)Series(e.YearLabel(g), u[p], Nums(d.Select(v =>
                    v == OtherRisks
                        ? (t.NewByRisk.TryGetValue(g, out var inner) ? inner.Where(x => !h.Contains(x.Key)).Sum(x => x.Value) : 0)
                        : Get(t.NewByRisk, g, v)))))]),
            };
        }

        n["aliveAgeSex"] = new JsonObject
        {
            ["id"] = "aliveAgeSex",
            ["type"] = "pyramid",
            ["labels"] = Strs(DeathAgeGroups),
            ["series"] = new JsonArray(
                Series("Nữ", O.Magenta, Nums(DeathAgeGroups.Select(h => Get(t.AlivePyramid, h + "|F")))),
                Series("Nam", O.Blue, Nums(DeathAgeGroups.Select(h => Get(t.AlivePyramid, h + "|M"))))),
        };
        {
            var h = ByCount(t.AliveEthnicity).Take(12).ToList();
            n["aliveEthnicity"] = new JsonObject
            {
                ["id"] = "aliveEthnicity",
                ["type"] = "bar",
                ["labels"] = Strs(h.Select(d => d.Key)),
                ["series"] = new JsonArray(Series("Còn sống", Alive, Nums(h.Select(d => d.Value)))),
            };
        }

        n["aliveRisk"] = CountBars("aliveRisk", "Còn sống", Alive, ByCount(t.AliveRisk), HivClassifier.RiskGroup);
        n["deadAge"] = Shares("deadAge", t.DeathsByAge, i, DeathAgeGroups, Scale(DeathAgeGroups.Length));
        n["deadRisk"] = CountBars("deadRisk", "Tử vong", Dead, ByCount(t.DeadRisk), HivClassifier.RiskGroup);
        {
            var h = ByCount(t.DeathCauses);
            if (h.Count > 10)
            {
                var u = h.Skip(9).Sum(g => g.Value);
                h = [.. h.Take(9), new KeyValuePair<string, int>("Nguyên nhân khác", u)];
            }

            var d = e.HasDeathCause;
            var values = h.Select(u => u.Value).ToList();
            n["deadCause"] = new JsonObject
            {
                ["id"] = "deadCause",
                ["type"] = "hbar",
                ["note"] = d ? "" : "Không có trường Nguyên nhân tử vong trong file HIV INFO",
                ["labels"] = d ? Strs(h.Select(u => u.Key)) : new JsonArray(),
                ["series"] = new JsonArray(new JsonObject
                {
                    ["name"] = "Tử vong",
                    ["color"] = Dead,
                    ["data"] = d ? Nums(values) : new JsonArray(),
                    ["labels"] = d ? WithShare(values) : new JsonArray(),
                }),
            };
        }

        foreach (var id in (string[])["kvpnChart", "overviewChart", "regionChart", "topHigh", "topLow", "aliveAgeSex", "aliveEthnicity", "aliveRisk", "deadRisk", "deadCause"])
        {
            n[id]["periodNote"] = "Tính tại " + e.LifeDate;
        }

        if (!input.Kvpn.Missing)
        {
            if (input.Kvpn.PeriodNote.Length > 0)
            {
                n["kvpnChart"]["periodNote"] = input.Kvpn.PeriodNote;
            }

            if (input.Kvpn.WarnNote.Length > 0)
            {
                n["kvpnChart"]["warnNote"] = input.Kvpn.WarnNote;
            }
        }

        foreach (var id in (string[])["periodCompare", "trend", "riskTrend", "communeTrend", "sexNew", "ageChart", "routeChart", "riskTrend2", "deadAge"])
        {
            n[id]["labels"] = Strs(n[id]["labels"]!.AsArray().Select(x => e.YearLabel(x!.GetValue<string>())));
            n[id]["periodNote"] = e.ComparisonLabel;
        }

        n["monthlyPeriod"] = Monthly(input.Records);
        return n;
    }

    private static JsObject<int> SumYears(JsObject<JsObject<int>> byYear, IReadOnlyList<string> years)
    {
        var sum = new JsObject<int>();
        foreach (var y in years)
        {
            if (byYear.TryGetValue(y, out var inner))
            {
                foreach (var (k, v) in inner)
                {
                    sum.Add(k, v);
                }
            }
        }

        return sum;
    }

    private static JsonObject CountBars(string id, string name, string color, List<KeyValuePair<string, int>> h, Func<string, string> label)
    {
        var values = h.Select(d => d.Value).ToList();
        return new JsonObject
        {
            ["id"] = id,
            ["type"] = "hbar",
            ["labels"] = Strs(h.Select(d => label(d.Key))),
            ["series"] = new JsonArray(new JsonObject { ["name"] = name, ["color"] = color, ["data"] = Nums(values), ["labels"] = WithShare(values) }),
        };
    }

    /// <summary><c>monthlyPeriodSpec</c>: ca mới và tử vong theo tháng của kỳ.</summary>
    private static JsonObject Monthly(FilteredRecords records)
    {
        var months = ReportPeriods.Months(records.Period);
        var newCases = records.PeriodNew.Where(r => r.Month is not null).GroupBy(r => r.Month!.Value).ToDictionary(g => g.Key, g => g.Count());
        var deaths = records.PeriodDeaths.Where(r => r.DeathMonth is not null).GroupBy(r => r.DeathMonth!.Value).ToDictionary(g => g.Key, g => g.Count());
        return new JsonObject
        {
            ["id"] = "monthlyPeriod",
            ["type"] = "bar",
            ["periodNote"] = "Kỳ báo cáo " + ReportPeriods.PeriodLabel(records.Period, records.Cutoff),
            ["yTitle"] = "Số ca",
            ["labels"] = Strs(months.Select(m => "Tháng " + JsNumber.Int(m))),
            ["series"] = new JsonArray(
                Series("Mới phát hiện", Total, Nums(months.Select(m => newCases.GetValueOrDefault(m)))),
                Series("Tử vong", Dead, Nums(months.Select(m => deaths.GetValueOrDefault(m))))),
        };
    }

    /// <summary><c>buildKvpnChartSpec</c>.</summary>
    private static JsonObject KvpnChart(KvpnComparison kvpn, int alive, int dead)
    {
        var o = new JsonObject { ["id"] = "kvpnChart", ["type"] = "bar" };
        if (kvpn.Title.Length > 0)
        {
            o["title"] = kvpn.Title;
        }

        o["yTitle"] = "Số ca";
        if (kvpn.Missing)
        {
            o["note"] = kvpn.MissingNote.Length > 0 ? kvpn.MissingNote : "Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh";
            o["labels"] = new JsonArray();
            o["series"] = new JsonArray();
            return o;
        }

        double[] loc = [alive, dead];
        static double? At(KvpnLevel? l, int d) => d == 0 ? l?.Alive : l?.Dead;
        static string Share(double val, double? of) => of is { } x && x != 0 && !double.IsNaN(x) ? R(100 * val / x) : "";
        var series = new JsonArray();
        JsonObject Ser(string name, string color, IEnumerable<double?> data) => new() { ["name"] = name, ["color"] = color, ["data"] = Nums(data) };
        var nat = kvpn.National;
        var reg = kvpn.Region;
        switch (kvpn.Mode)
        {
            case TierIds.Province:
            {
                var hasNat = nat?.HasData == true;
                var hasReg = reg?.HasData == true;
                if (hasNat)
                {
                    series.Add(Ser(Or(nat!.Label, "Cả nước"), O.CmpNational, [nat.Alive, nat.Dead]));
                }

                if (hasReg)
                {
                    var s = Ser(Or(reg!.Label, "Khu vực"), O.CmpRegion, [reg.Alive, reg.Dead]);
                    if (hasNat)
                    {
                        s["labels"] = Strs(new[] { reg.Alive, reg.Dead }.Select((val, d) =>
                            W(val ?? 0) + (Share(val ?? 0, At(nat, d)) is { Length: > 0 } p ? $" ({p}% cả nước)" : "")));
                    }

                    series.Add(s);
                }

                var local = Ser(Or(kvpn.LocalName, "Tỉnh (theo bộ lọc)"), O.CmpLocal, loc.Select(x => (double?)x));
                local["labels"] = Strs(loc.Select((val, d) =>
                {
                    var parts = new List<string>();
                    if (hasReg && Share(val, At(reg, d)) is { Length: > 0 } a)
                    {
                        parts.Add($"{a}% khu vực");
                    }

                    if (hasNat && Share(val, At(nat, d)) is { Length: > 0 } b)
                    {
                        parts.Add($"{b}% cả nước");
                    }

                    return W(val) + (parts.Count > 0 ? $" ({string.Join(" · ", parts)})" : "");
                }));
                series.Add(local);
                break;
            }

            case TierIds.Institute:
            case TierIds.Commune:
            default:
            {
                var xa = kvpn.Mode == TierIds.Commune;
                var refLevel = xa ? reg : nat;
                var name = kvpn.Mode switch
                {
                    TierIds.Institute => Or(nat?.Label, "Cả nước"),
                    TierIds.Commune => Or(reg?.Label, Or(kvpn.Name, "Toàn tỉnh")),
                    _ => Or(nat?.Label, Or(kvpn.Name, "Cả nước")),
                };
                series.Add(Ser(name, O.CmpNational, [refLevel?.Alive, refLevel?.Dead]));
                var local = Ser(
                    Or(kvpn.LocalName, kvpn.Mode == TierIds.Institute ? "Khu vực của Viện (theo bộ lọc)" : "Địa phương (theo bộ lọc)"),
                    O.CmpLocal,
                    loc.Select(x => (double?)x));
                local["labels"] = Strs(loc.Select((val, d) =>
                    W(val) + (Share(val, At(refLevel, d)) is { Length: > 0 } p ? (kvpn.Mode == TierIds.Institute ? $" ({p}% cả nước)" : $" ({p}%)") : "")));
                series.Add(local);
                break;
            }
        }

        o["labels"] = Strs(["Còn sống", "Tử vong"]);
        o["series"] = series;
        return o;
    }

    private static string Or(string? a, string b) => string.IsNullOrEmpty(a) ? b : a;

    /// <summary><c>Sn(A, pn(), null)</c>: chuỗi XNNM của tab Chất lượng (mọi năm phát hiện).</summary>
    public static JsonObject QualityCascade(EpiAggregate t, ColumnMap map)
    {
        var i = t.Cascade;
        bool[] s = [true, map.ConsentRecent.Length > 0, map.RapidRecent.Length > 0, map.RapidRecent.Length > 0, map.Recent.Length > 0];
        return new JsonObject
        {
            ["id"] = "qualityRecentChart",
            ["type"] = "bar",
            ["labels"] = Strs(["Mới phát hiện", "Đồng ý làm XNNM", "Được làm XNNM", "RTRI (+)", "RITA (+)"]),
            ["series"] = new JsonArray(new JsonObject
            {
                ["name"] = "Số ca",
                ["color"] = O.Navy,
                ["data"] = Nums(i.Select((a, r) => s[r] ? a : 0)),
                ["labels"] = Strs(i.Select((a, r) => s[r] ? W(a) : "Không có trường")),
            }),
        };
    }

    // ---------- Xuất ----------

    private static string Str(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";

    private static string? StrOrNull(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    /// <summary><c>chartExportSpec(spec, years)</c>: chữ đã chuẩn hóa; treemap thành cột ngang, tháp tuổi đặt Nữ bên trái số 0.</summary>
    public static JsonObject ExportSpec(JsonObject spec, IReadOnlyList<string> years)
    {
        var yearLabel = ChartText.Years(years);
        var labels = spec["labels"] is JsonArray la ? la.Select(Str).ToList() : [];
        var series = spec["series"] is JsonArray sa ? sa.Select(x => (JsonObject)x!.DeepClone()).ToList() : [];
        var type = Str(spec["type"]);
        if (type == "treemap")
        {
            var items = spec["items"]!.AsArray();
            var ranked = items.Select((item, index) => (Label: Str(item![0]), Value: item[1]!.GetValue<double>(), Color: Shade(index, items.Count)))
                .Where(x => x.Value > 0).OrderByDescending(x => x.Value).ToList();
            type = "hbar";
            labels = [.. ranked.Select(x => x.Label)];
            series = [new JsonObject { ["name"] = "Số ca", ["data"] = Nums(ranked.Select(x => (double?)x.Value)), ["colors"] = Strs(ranked.Select(x => x.Color)) }];
        }
        else if (type == "pyramid")
        {
            if (series.Count > 0)
            {
                // Số 0 thành -0 như -Math.abs(0) của JS.
                series[0]["data"] = new JsonArray([.. series[0]["data"]!.AsArray().Select(v =>
                    v is JsonValue x && x.TryGetValue<double>(out var d) && double.IsFinite(d) ? JsonValue.Create(-Math.Abs(d)) : null)]);
            }
        }
        else if (Str(spec["id"]) == "monthlyPeriod" && yearLabel.Length > 0)
        {
            labels = [.. labels.Select(l => MonthlyLabel().Replace(l, m => "T" + m.Groups[1].Value + "/" + yearLabel))];
        }

        var o = (JsonObject)spec.DeepClone();
        o["type"] = type;
        o["title"] = ChartText.Text(StrOrNull(spec["title"]));
        o["note"] = ChartText.Text(StrOrNull(spec["note"]));
        o["yTitle"] = ChartText.Text(StrOrNull(spec["yTitle"]));
        o["y2Title"] = ChartText.Text(StrOrNull(spec["y2Title"]));
        o["labels"] = Strs(labels.Select(ChartText.Text));
        o["series"] = new JsonArray([.. series.Select(item =>
        {
            item["name"] = ChartText.Text(StrOrNull(item["name"]));
            if (item["labels"] is JsonArray l)
            {
                item["labels"] = Strs(l.Select(x => ChartText.Text(StrOrNull(x))));
            }

            return (JsonNode)item;
        })]);
        return o;
    }

    [System.Text.RegularExpressions.GeneratedRegex("^Tháng (\\d{1,2})$", System.Text.RegularExpressions.RegexOptions.IgnoreCase | System.Text.RegularExpressions.RegexOptions.CultureInvariant)]
    private static partial System.Text.RegularExpressions.Regex MonthlyLabel();

    /// <summary><c>chartExcelFromSpec</c>: nguyên nhân tử vong ghi tự do được thay bằng nhãn nhóm.</summary>
    public static JsonObject ExcelSpec(JsonObject spec, string tab, string title, string note, IReadOnlyList<string> years)
    {
        var s = (JsonObject)spec.DeepClone();
        if (Str(spec["id"]) == "deadCause")
        {
            var other = 0;
            s["labels"] = Strs(spec["labels"]!.AsArray().Select(x => Str(x)).Select(label =>
                HivClassifier.IsStandardDeathCauseLabel(label) ? label : "Nguyên nhân khác (" + JsNumber.Int(++other) + ")").ToList());
            if (other > 0)
            {
                note = "Các nguyên nhân ghi tự do được thay bằng nhãn nhóm.";
            }
        }

        s["title"] = title;
        s["tab"] = tab;
        s["note"] = note;
        return ExportSpec(s, years);
    }

    /// <summary>Tiêu đề thẻ biểu đồ của tab Tình hình dịch theo tuyến (head.html, <c>applyTierUiToShell</c>).</summary>
    public static string Heading(string id, Tier? tier, CompareInfo compare)
    {
        var t = tier?.Id;
        var iphcm = t == TierIds.Institute && (string.IsNullOrEmpty(tier!.Area.Institute) || tier.Area.Institute == "IPHCM");
        return id switch
        {
            "kvpnChart" => compare.Title,
            "regionChart" => t switch
            {
                TierIds.Commune => "Phân bố người nhiễm theo khu vực tỉnh cũ (toàn tỉnh)",
                TierIds.Institute => "Phân bố người nhiễm theo Tỉnh/thành phố",
                TierIds.Central => "Phân bố người nhiễm theo Tỉnh/thành phố (toàn quốc)",
                _ => "Phân bố người nhiễm theo khu vực tỉnh cũ",
            },
            "topHigh" => t switch
            {
                TierIds.Commune => "Top 5 xã, phường cao nhất trong tỉnh",
                TierIds.Institute => iphcm ? "Phân bố người nhiễm ở khu vực Đông Nam Bộ" : "Top 5 Tỉnh/TP có số ca nhiễm cao nhất trong khu vực",
                TierIds.Central => "Top 5 Tỉnh/TP có số ca nhiễm cao nhất toàn quốc",
                _ => "Xã, phường có số ca nhiễm cao nhất",
            },
            "topLow" => t switch
            {
                TierIds.Commune => "5 xã, phường thấp nhất trong tỉnh",
                TierIds.Institute => iphcm ? "Phân bố người nhiễm ở khu vực Tây Nam Bộ" : "5 Tỉnh/TP có số ca nhiễm thấp nhất trong khu vực",
                TierIds.Central => "5 Tỉnh/TP có số ca nhiễm thấp nhất toàn quốc",
                _ => "Xã, phường có số ca nhiễm thấp nhất",
            },
            "communeTrend" => t switch
            {
                TierIds.Commune => "Xu hướng số ca HIV mới phát hiện tại các xã, phường trọng điểm trong tỉnh",
                TierIds.Institute or TierIds.Central => "Xu hướng số ca HIV mới phát hiện tại tỉnh/thành phố",
                _ => "Xu hướng số ca HIV mới phát hiện tại các xã, phường trọng điểm",
            },
            "overviewChart" => "Số HIV lũy tích, còn sống và tử vong",
            "periodCompare" => "Số HIV mới phát hiện và tử vong giữa hai năm cuối kỳ",
            "trend" => "Xu hướng số ca HIV mới phát hiện và tử vong",
            "riskTrend" => "Xu hướng số ca HIV mới phát hiện theo nhóm đối tượng",
            "monthlyPeriod" => "Ca mới và tử vong theo tháng",
            "sexNew" => "Số HIV mới phát hiện theo giới tính",
            "ageChart" => "Số HIV mới phát hiện theo nhóm tuổi",
            "riskTrend2" => "Xu hướng số ca mới phát hiện theo nhóm đối tượng",
            "routeChart" => "Số HIV mới phát hiện theo đường lây",
            "riskChart" => "Số HIV mới phát hiện theo nhóm đối tượng",
            "aliveAgeSex" => "Phân bố ca nhiễm còn sống theo tuổi và giới tính",
            "aliveEthnicity" => "Số HIV còn sống theo dân tộc",
            "aliveRisk" => "Số HIV còn sống theo nhóm đối tượng",
            "deadAge" => "Phân bố ca tử vong theo nhóm tuổi",
            "deadRisk" => "Phân bố ca tử vong theo nhóm đối tượng",
            "deadCause" => "Phân bố ca tử vong theo nguyên nhân tử vong",
            _ => "",
        };
    }

    /// <summary>Dòng phụ của hai thẻ "cao nhất", "thấp nhất" (bản VIỆN dùng làm ghi chú khi xuất).</summary>
    private static string TopSub(Tier? tier) =>
        tier?.Id == TierIds.Commune
            ? "So sánh với toàn tỉnh và các xã/phường cùng tỉnh (không áp dụng khóa xã, có áp dụng lọc quần thể)."
            : tier?.Id == TierIds.Institute && (string.IsNullOrEmpty(tier.Area.Institute) || tier.Area.Institute == "IPHCM")
                ? "So sánh vùng: không áp dụng lọc địa bàn, có áp dụng lọc giới/tuổi/đối tượng/cư trú."
                : "";

    /// <summary><c>chartExcelSpecs()</c> không gồm hai bản đồ: các biểu đồ tab Tình hình dịch rồi chuỗi XNNM của tab Chất lượng.</summary>
    public static List<JsonObject> ExcelSpecs(ChartInputs input) => ExcelSpecs(input, only: null);

    /// <summary>
    /// <c>chartExcelSpecs(only)</c> không gồm hai bản đồ: các biểu đồ tab Tình hình dịch rồi chuỗi XNNM của tab Chất lượng;
    /// khi truyền <paramref name="only"/> chỉ dựng đúng biểu đồ đó (rỗng với <see cref="EpiMapId"/>, <see cref="QualityMapId"/>
    /// hoặc mã không tồn tại).
    /// </summary>
    public static List<JsonObject> ExcelSpecs(ChartInputs input, string? only, bool monthly = false)
    {
        var years = input.Context.Years;
        var cutoff = input.Records.Cutoff;
        var specs = new List<JsonObject>();
        if (only is EpiMapId or QualityMapId)
        {
            return specs;
        }

        if (only != QualityChartId)
        {
            var epi = monthly ? ForReport(input) : Epidemic(input);
            foreach (var (_, ids) in Groups)
            {
                foreach (var id in ids)
                {
                    if (!epi.TryGetValue(id, out var source) || (only is not null && id != only))
                    {
                        continue;
                    }

                    var title = Or(StrOrNull(source["title"]), Heading(id, input.Tier, input.Compare));
                    var note = input.Vien && id is "topHigh" or "topLow"
                        ? TopSub(input.Tier)
                        : string.Join(" · ", new[] { ChartText.PeriodText(StrOrNull(source["periodNote"]), years, cutoff), Str(source["type"]) == "area" ? null : StrOrNull(source["warnNote"]), StrOrNull(source["note"]) }
                            .Where(x => !string.IsNullOrEmpty(x)));
                    specs.Add(ExcelSpec(source, EpiTab, title, note, years));
                }
            }
        }

        if (only is null or QualityChartId)
        {
            var q = QualityCascade(input.Analysis, input.Map);
            var labels = q["labels"]!.AsArray().Select(Str).ToList();
            var marks = q["series"]![0]!["labels"]!.AsArray().Select(Str).ToList();
            var missing = labels.Where((_, i) => marks[i] == "Không có trường").ToList();
            var qNote = "Năm phát hiện dùng trong cascade XNNM: Tất cả" + (missing.Count > 0 ? ". Không có trường cho: " + string.Join(", ", missing) + "." : ".");
            specs.Add(ExcelSpec(q, QualityTab, QualityTitle, qNote, years));
        }

        return specs;
    }

    /// <summary>Slide biểu đồ của trình chiếu (<c>ua</c>): biểu đồ có số liệu của tab Tình hình dịch, tiêu đề kèm kỳ.</summary>
    public static List<ChartSlide> Slides(ChartInputs input, bool monthly = false)
    {
        var epi = monthly ? ForReport(input) : Epidemic(input);
        var years = input.Context.Years;
        var slides = new List<ChartSlide>();
        foreach (var (_, ids) in Groups)
        {
            foreach (var id in ids)
            {
                if (!epi.TryGetValue(id, out var source))
                {
                    continue;
                }

                var has = Str(source["type"]) == "treemap"
                    ? source["items"]!.AsArray().Any(x => x![1]!.GetValue<double>() > 0)
                    : source["labels"]!.AsArray().Count > 0;
                if (!has)
                {
                    continue;
                }

                var spec = ExportSpec(source, years);
                var periodNote = ChartText.PeriodText(StrOrNull(source["periodNote"]), years, input.Records.Cutoff);
                var title = Or(Str(spec["title"]), Or(Heading(id, input.Tier, input.Compare), id));
                slides.Add(new ChartSlide(title + (periodNote.Length > 0 ? " • " + periodNote : ""), StrOrNull(source["warnNote"]), spec));
            }
        }

        return slides;
    }
}
