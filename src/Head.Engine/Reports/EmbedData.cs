using System.Globalization;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Text;
using Head.Engine.Tiers;

namespace Head.Engine.Reports;

/// <summary>Phần của trang HTML nhúng người dùng chọn (bốn ô đánh dấu của hộp thoại Xuất HTML ở HEAD 1.0).</summary>
public sealed record EmbedOptions(bool Kpi = true, bool Map = true, bool Charts = true, bool Quality = false);

/// <summary>Đầu vào của số liệu trang HTML nhúng.</summary>
/// <param name="Records">Dữ liệu theo bộ lọc chung, kỳ, ngày chốt (<c>At</c>, <c>dn</c>, <c>Le</c>, <c>j</c>).</param>
/// <param name="AllRaw">Toàn bộ hồ sơ thô (<c>dt</c>), cho phần kiểm tra định danh.</param>
/// <param name="Context">Ngữ cảnh ngày chốt (<c>Ee()</c>).</param>
/// <param name="Institute">Bản VIỆN (<c>ht</c>).</param>
/// <param name="Filters">Bộ lọc chung đang áp dụng (<c>un(false)</c>).</param>
/// <param name="Selection">Lựa chọn của bộ lọc chung (tỉnh, khu vực, xã của bản đồ).</param>
/// <param name="PopulationOverrides">Dân số người dùng đã nhập theo khóa tập tỉnh (<c>zzPopOv</c>).</param>
/// <param name="Unmerged">Số bản ghi đã gỡ khỏi gộp trùng (HEAD 2.0 chưa có chức năng gỡ: 0).</param>
/// <param name="Version">Phiên bản ghi ở dòng nguồn.</param>
/// <param name="FullLabel">Nhãn đầy đủ của tuyến (<c>getTierMeta().fullLabel</c>).</param>
/// <param name="Today">Ngày hiện tại theo giờ Việt Nam (ngày chốt mặc định của phần so sánh khi chưa có ngày chốt).</param>
/// <param name="CreatedUtcMs">Thời điểm tạo trang (ghi "Tạo lúc").</param>
public sealed record EmbedInputs(
    FilteredRecords Records,
    IReadOnlyList<CaseRecord> AllRaw,
    EpiAggregator Epi,
    QualityAggregator Quality,
    DuplicateState State,
    QualityContext Context,
    ColumnMap Map,
    Tier? Tier,
    bool Institute,
    KvpnComparison Kvpn,
    IReadOnlyList<(string Label, string Value)> Filters,
    IReadOnlyDictionary<string, IReadOnlySet<string>> Selection,
    IReadOnlyDictionary<string, double> PopulationOverrides,
    int Unmerged,
    string Version,
    string FullLabel,
    DateOnly Today,
    double CreatedUtcMs);

/// <summary>
/// Số liệu của trang HTML nhúng (hàm <c>fa</c> của HEAD 1.0): số tổng hợp theo ô xã × cư trú × giới × nhóm tuổi × đối tượng
/// (tổng hợp dịch tễ theo tháng, đến cùng ngày, chất lượng dữ liệu), danh mục xã, bản đồ rút gọn, số tham chiếu và dòng nguồn.
/// Không có dòng từng ca; <see cref="IdentityScan"/> (hàm <c>ya</c>) chặn trang khi số liệu lỡ mang họ tên hay số giấy tờ.
/// </summary>
public static partial class EmbedData
{
    /// <summary>Tiêu đề mặc định khi ô tiêu đề để trống.</summary>
    public const string DefaultTitle = "Tình hình dịch HIV";

    // Gn: bốn chiều của ô (cư trú, giới, nhóm tuổi, đối tượng).
    private static readonly (string Key, Func<CaseRecord, string> Get)[] Dims =
    [
        ("r", r => r.Residence),
        ("s", r => r.Sex),
        ("a", r => r.Age),
        ("o", r => r.Risk),
    ];

    // Một ô: xã và chỉ số của bốn chiều; hồ sơ đã gộp trùng và hồ sơ thô của ô.
    private sealed class Cell(int commune, int[] d)
    {
        public int Commune { get; } = commune;

        public int[] D { get; } = d;

        public List<CaseRecord> Rows { get; } = [];

        public List<CaseRecord> Raw { get; } = [];
    }

    /// <summary>Số liệu của trang; <paramref name="title"/> là ô tiêu đề (để trống thì dùng tiêu đề mặc định).</summary>
    /// <param name="head10Map">
    /// Bản đồ đúng như HEAD 1.0 (bố cục <see cref="MapLayout.Create"/>, không khung riêng cho đảo xa, không tên quần đảo): chỉ
    /// phép thử so khớp HEAD 1.0 dùng. Mặc định là bố cục của giao diện (<see cref="MapLayout.CreateView"/>, duyệt 15/12/2026).
    /// </param>
    public static JsonObject Build(EmbedInputs x, string title, EmbedOptions opt, CommuneShapes shapes, CommuneLookup lookup, bool head10Map = false)
    {
        var records = x.Records;
        var rows = records.Analysis;
        var dims = Dims.Select(_ => new List<string>()).ToArray();
        var dimIndex = Dims.Select(_ => new Dictionary<string, int>(StringComparer.Ordinal)).ToArray();
        int[] DimOf(CaseRecord r)
        {
            var k = new int[Dims.Length];
            for (var i = 0; i < Dims.Length; i++)
            {
                var v = Dims[i].Get(r);
                if (!dimIndex[i].TryGetValue(v, out var at))
                {
                    at = dims[i].Count;
                    dims[i].Add(v);
                    dimIndex[i][v] = at;
                }

                k[i] = at;
            }

            return k;
        }

        var communeIndex = new Dictionary<string, int>(StringComparer.Ordinal);
        var communes = new JsonArray();
        var communeKeys = new List<string>();
        var cells = new List<Cell>();
        var cellIndex = new Dictionary<string, Cell>(StringComparer.Ordinal);
        Cell CellOf(CaseRecord m)
        {
            if (!communeIndex.TryGetValue(m.CommuneKey, out var c))
            {
                c = communeKeys.Count;
                communeIndex[m.CommuneKey] = c;
                communeKeys.Add(m.CommuneKey);
                communes.Add(new JsonObject
                {
                    ["k"] = m.CommuneKey,
                    ["p"] = m.Province,
                    ["rg"] = m.Region,
                    ["rk"] = x.Institute ? m.Region : m.Commune == RecordNormalizer.UnknownPlace ? RecordNormalizer.UnknownPlace : m.Region,
                });
            }

            var k = DimOf(m);
            var key = c.ToString(CultureInfo.InvariantCulture) + ":" + string.Join(",", k);
            if (!cellIndex.TryGetValue(key, out var cell))
            {
                cell = new Cell(c, k);
                cellIndex[key] = cell;
                cells.Add(cell);
            }

            return cell;
        }

        foreach (var m in rows)
        {
            CellOf(m).Rows.Add(m);
        }

        foreach (var m in records.Raw)
        {
            CellOf(m).Raw.Add(m);
        }

        // Ngày chốt không phải ngày cuối tháng: thêm số "đến cùng ngày" của tháng ngày chốt cho phần so sánh cả năm.
        var e = x.Context;
        var sameDay = e.Cutoff is { } cut && cut.Day < DateTime.DaysInMonth(cut.Year, cut.Month);
        var units = new JsonArray();
        foreach (var m in cells)
        {
            var a = x.Epi.Compute(m.Rows, e, monthly: true);
            var same = sameDay ? x.Epi.Compute(m.Rows, e, monthly: true, exportSameDay: true) : null;
            var q = x.Quality.Compute(m.Raw, e, x.State);
            var unit = new JsonObject
            {
                ["c"] = m.Commune,
                ["d"] = Ints(m.D),
                ["A"] = Prune(EpiJson(a)) ?? new JsonObject(),
                ["same"] = same is null ? null : new JsonObject
                {
                    ["ny"] = Counts(same.NewCases),
                    ["dy"] = Counts(same.Deaths),
                    ["rt"] = Nested(same.NewByRoute),
                    ["da"] = Nested(same.DeathsByAge),
                },
                ["Q"] = Prune(QualityJson(q)) ?? new JsonObject(),
            };
            var cq = q.Communes.FirstOrDefault(c => c.CommuneKey == communeKeys[m.Commune]);
            if (cq is not null)
            {
                unit["cq"] = Ints([cq.Alive, cq.NoIdNumber, cq.RouteIssue, cq.ResidenceUnknown, cq.AnyIssue]);
            }

            units.Add(unit);
        }

        var compare = TierScope.Compare(x.Tier, x.Institute);
        var sections = new JsonArray();
        foreach (var (group, ids) in EpiCharts.Groups)
        {
            var list = new JsonArray();
            foreach (var id in ids)
            {
                var heading = EpiCharts.Heading(id, x.Tier, compare);
                list.Add(new JsonArray(id, heading.Length > 0 ? heading : id));
            }

            sections.Add(new JsonArray(group, list));
        }

        JsonObject? map = null;
        if (opt.Map && CommuneMap.Epidemic(records, x.Selection, records.Deduped, shapes, lookup, x.Today) is { } epiMap)
        {
            map = MapJson(epiMap, lookup, head10Map ? null : MapLayout.CreateView(MapProvinces(epiMap.Layout, shapes)));
        }

        // Bản VIỆN: ô so sánh theo tỉnh × bốn chiều (tổng, còn sống, tử vong) trên dữ liệu so sánh.
        JsonObject? bench = null;
        if (x.Institute)
        {
            var benchCells = new List<JsonArray>();
            var byKey = new Dictionary<string, JsonArray>(StringComparer.Ordinal);
            foreach (var r in records.Bench)
            {
                var k = DimOf(r);
                var key = r.Province + "\u0001" + string.Join(",", k);
                var life = CaseLife.AtCutoff(r, records.LifeCutoff);
                if (life == LifeState.Out)
                {
                    continue;
                }

                if (!byKey.TryGetValue(key, out var cell))
                {
                    cell = new JsonArray(r.Province, k[0], k[1], k[2], k[3], 0, 0, 0);
                    byKey[key] = cell;
                    benchCells.Add(cell);
                }

                cell[5] = cell[5]!.GetValue<int>() + 1;
                cell[6] = cell[6]!.GetValue<int>() + (life == LifeState.Alive ? 1 : 0);
                cell[7] = cell[7]!.GetValue<int>() + (life == LifeState.Dead ? 1 : 0);
            }

            bench = new JsonObject { ["cells"] = new JsonArray([.. benchCells]) };
        }

        var period = records.Period;
        var cutoff = records.Cutoff;
        var dataYears = ReportPeriods.DataYears(records.Deduped);
        var years = new JsonArray();
        if (dataYears.Count > 0)
        {
            for (var y = dataYears[0]; y <= Math.Max(period.Y2, dataYears[^1]); y++)
            {
                years.Add(y);
            }
        }
        else
        {
            foreach (var y in ReportPeriods.Years(period, cutoff))
            {
                years.Add(int.Parse(y, CultureInfo.InvariantCulture));
            }
        }

        var regions = new JsonObject();
        foreach (var r in rows)
        {
            if (!regions.ContainsKey(r.CommuneKey))
            {
                regions[r.CommuneKey] = r.Region;
            }
        }

        var data = new JsonObject
        {
            ["title"] = title.Trim().Length > 0 ? title.Trim() : DefaultTitle,
            ["vien"] = x.Institute,
            ["cutoff"] = cutoff is null ? "–" : Kvpn.DateLabel(cutoff),
            ["lifeDate"] = Kvpn.DateLabel(records.LifeCutoff),
            ["opt"] = new JsonObject { ["kpi"] = opt.Kpi, ["map"] = opt.Map, ["charts"] = opt.Charts, ["quality"] = opt.Quality },
            ["years"] = years,
            ["comparison"] = period.Comparison == PeriodComparison.Full ? "full" : "same",
            ["y1"] = period.Y1,
            ["y2"] = period.Y2,
            ["m1"] = period.M1,
            ["m2"] = period.M2,
            ["fixedAll"] = new JsonArray([.. x.Filters.Select(f => (JsonNode)new JsonArray(f.Label, f.Value))]),
            ["dims"] = new JsonObject(Dims.Select((d, i) => KeyValuePair.Create(d.Key, (JsonNode?)new JsonArray([.. dims[i].Select(v => (JsonNode)v)])))),
            ["cm"] = communes,
            ["has"] = new JsonObject(x.Map.Entries().Select(f => KeyValuePair.Create(f.Key, (JsonNode?)(f.Value is string s ? s.Length > 0 : true)))),
            ["kvpn"] = KvpnJson(x.Kvpn),
            ["pop"] = PopulationJson(records.Deduped, x.PopulationOverrides),
            ["pc"] = PeriodCutoff(cutoff ?? x.Today, cutoff),
            ["bench"] = bench,
            ["nm"] = regions,
            ["sections"] = sections,
            ["units"] = units,
            ["map"] = map,
        };
        if (x.Unmerged > 0)
        {
            data["dedupUnmerged"] = x.Unmerged;
        }

        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(x.CreatedUtcMs));
        var created = string.Create(CultureInfo.InvariantCulture, $"{f.Day:00}/{f.Month + 1:00}/{f.Year} {f.Hour:00}:{f.Minute:00}");
        data["foot"] = $"Nguồn: HIV INFO, xử lý bằng HIV Surveillance Dashboard v{x.Version} ({x.FullLabel}). Chỉ chứa số liệu tổng hợp theo "
            + "xã/phường × cư trú × giới × nhóm tuổi × đối tượng; không chứa dữ liệu từng ca bệnh hay thông tin định danh."
            + (x.Unmerged > 0 ? $" Đã gỡ {Kpi.Number(x.Unmerged)} bản ghi khỏi gộp trùng theo quyết định người dùng." : "")
            + $" Tạo lúc {created}.";
        return data;
    }

    /// <summary>
    /// <c>En().pc</c>: tháng, ngày, năm của ngày chốt (chưa có thì hôm nay), tháng chưa trọn; năm chưa trọn chỉ xét ngày chốt
    /// thật (<c>partialCutoffYear</c>).
    /// </summary>
    private static JsonObject PeriodCutoff(DateOnly n, DateOnly? cutoff) => new()
    {
        ["cm"] = n.Month,
        ["day"] = n.Day,
        ["cy"] = n.Year,
        ["partial"] = !string.IsNullOrEmpty(ReportPeriods.PartialCutoffYear(cutoff)),
        ["partialMonth"] = n.Day < DateTime.DaysInMonth(n.Year, n.Month),
        ["date"] = Kvpn.DateLabel(n),
    };

    /// <summary><c>zzPopExport</c>: dân số mặc định của các tỉnh có trong dữ liệu và số người dùng đã nhập.</summary>
    private static JsonObject PopulationJson(IEnumerable<CaseRecord> deduped, IReadOnlyDictionary<string, double> overrides)
    {
        var d = new JsonObject();
        foreach (var p in deduped.Select(r => r.Province).Distinct(StringComparer.Ordinal))
        {
            var v = Population.Of(p);
            if (v != 0 && !d.ContainsKey(p))
            {
                d[p] = Number(v);
            }
        }

        return new JsonObject
        {
            ["d"] = d,
            ["ov"] = new JsonObject(overrides.Select(o => KeyValuePair.Create(o.Key, (JsonNode?)Number(o.Value)))),
        };
    }

    /// <summary>Các tỉnh của bản đồ theo khóa (mã tỉnh nối bằng dấu phẩy).</summary>
    private static List<ShapeProvince> MapProvinces(MapLayout layout, CommuneShapes shapes) =>
        layout.Key.Split(',').Select(code => shapes.Provinces.First(p => p.Code == code)).ToList();

    /// <summary>
    /// Bản đồ rút gọn (<c>ea</c>): đường làm tròn, tên xã, tên ngắn, tỉnh, khu vực, khung bao, khóa xã có hồ sơ. Có bố cục của
    /// giao diện (view) thì đường, khung bao lấy từ đó (cùng thứ tự xã) và thêm khung riêng của đảo xa, tên quần đảo, vùng biển;
    /// mã chạy của trang vẽ chúng nhờ phần vá trong EmbedPage.
    /// </summary>
    private static JsonObject MapJson(MapResult m, CommuneLookup lookup, MapLayout? view)
    {
        var units = new JsonArray();
        var provinces = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < m.Layout.Units.Count; i++)
        {
            var u = m.Layout.Units[i];
            var drawn = view?.Units[i] ?? u;
            provinces.Add(u.Province.Name);
            units.Add(new JsonObject
            {
                ["d"] = MapLayout.Compact(drawn.Path),
                ["n"] = u.Commune.Name,
                ["s"] = u.Commune.Short,
                ["p"] = u.Province.Name,
                ["rg"] = CommuneMap.Region(u, lookup),
                ["b"] = drawn.IsIsland ? null : Ints(MapLayout.PathBox(drawn.Path)),
                ["k"] = new JsonArray([.. m.Assignment.CommuneKeys[i].Select(k => (JsonNode)k)]),
            });
        }

        var map = new JsonObject { ["island"] = (view ?? m.Layout).HasIsland, ["units"] = units, ["multi"] = provinces.Count > 1 };
        if (view is not null)
        {
            map["insets"] = new JsonArray([.. view.Insets.Select(b => (JsonNode)new JsonObject
            {
                ["title"] = b.Title,
                ["x"] = b.X,
                ["y"] = b.Y,
                ["w"] = b.W,
                ["h"] = b.H,
            })]);
            map["labels"] = new JsonArray([.. view.Labels.Select(l => (JsonNode)new JsonObject
            {
                ["kind"] = l.Kind,
                ["text"] = l.Text,
                ["sub"] = l.Sub,
                ["x"] = l.X,
                ["y"] = l.Y,
            })]);
        }

        return map;
    }

    /// <summary>Khối so sánh với số tham chiếu (<c>En().kvpn</c>).</summary>
    public static JsonObject KvpnJson(KvpnComparison k) => new()
    {
        ["mode"] = k.Mode,
        ["title"] = k.Title,
        ["name"] = k.Name,
        ["localName"] = k.LocalName,
        ["national"] = k.National is null ? null : LevelJson(k.National),
        ["region"] = k.Region is null ? null : LevelJson(k.Region),
        ["activeLevels"] = new JsonArray([.. k.ActiveLevels.Select(l => (JsonNode)LevelJson(l))]),
        ["ka"] = Number(k.Ka),
        ["kd"] = Number(k.Kd),
        ["missing"] = k.Missing,
        ["missingNote"] = k.MissingNote,
        ["refDate"] = k.RefDate,
        ["refDateLabel"] = k.RefDateLabel,
        ["periodNote"] = k.PeriodNote,
        ["warnNote"] = k.WarnNote,
        ["diffDays"] = k.DiffDays,
        ["stale"] = k.Stale,
        ["staleLevels"] = new JsonArray([.. k.StaleLevels.Select(s => (JsonNode)s)]),
    };

    private static JsonObject LevelJson(KvpnLevel l) => new()
    {
        ["label"] = l.Label,
        ["noteName"] = l.NoteName,
        ["hasData"] = l.HasData,
        ["alive"] = Number(l.Alive),
        ["dead"] = Number(l.Dead),
        ["refDate"] = l.Date.RefDate,
        ["refDateLabel"] = l.Date.RefDateLabel,
        ["diffDays"] = l.Date.DiffDays,
        ["stale"] = l.Date.Stale,
        ["periodNote"] = l.Date.PeriodNote,
        ["warnNote"] = l.Date.WarnNote,
    };

    /// <summary>Kết quả <c>Kn</c> (theo tháng) bỏ các khóa theo xã, tỉnh, khu vực và các bảng chỉ dùng trong phần mềm.</summary>
    private static JsonObject EpiJson(EpiAggregate a) => new()
    {
        ["t"] = a.Total,
        ["a"] = a.Alive,
        ["d"] = a.Dead,
        ["unknown"] = a.UnknownDeath,
        ["missingDx"] = a.MissingDx,
        ["artUnknown"] = a.ArtUnknown,
        ["missingArvStart"] = a.MissingArvStart,
        ["connected"] = a.Connected,
        ["unm"] = a.Unmapped,
        ["ny"] = Counts(a.NewCases),
        ["dy"] = Counts(a.Deaths),
        ["rt"] = Nested(a.NewByRoute),
        ["da"] = Nested(a.DeathsByAge),
        ["py"] = Counts(a.AlivePyramid),
        ["eth"] = Counts(a.AliveEthnicity),
        ["ar"] = Counts(a.AliveRisk),
        ["dr"] = Counts(a.DeadRisk),
        ["dc"] = Counts(a.DeathCauses),
        ["art"] = a.OnArt,
        ["cas"] = Ints(a.Cascade),
        ["casY"] = Arrays(a.CascadeByYear),
        ["xn"] = Ints(a.RecentTesting),
    };

    /// <summary>Kết quả <c>Re</c> bỏ phần theo xã (<c>cq</c>); khóa nơi lấy máu là "nơi\u0001năm" như HEAD 1.0.</summary>
    private static JsonObject QualityJson(QualitySummary s)
    {
        var sites = new JsonObject();
        foreach (var site in s.Sites)
        {
            sites[site.Site + "\u0001" + site.Year] = site.Count;
        }

        return new JsonObject
        {
            ["n"] = s.Records,
            ["al"] = s.Alive,
            ["dup"] = Ints(s.Dedup),
            ["conf"] = s.CccdConflict,
            ["suspHtnsg"] = s.SuspectHtnsg,
            ["suspHtnsgGroups"] = s.SuspectHtnsgGroups,
            ["susp"] = s.SuspectFlag,
            ["anyF"] = s.AnyIssue,
            ["alAnyF"] = s.AliveAnyIssue,
            ["miss"] = Ints(s.Missing),
            ["cin"] = s.CccdInvalid,
            ["cpres"] = s.CccdPresent,
            ["lg"] = Ints(s.Logic),
            ["lgT"] = Ints(s.LogicTotal),
            ["lgAny"] = s.LogicAny,
            ["tb"] = s.TbOrAids,
            ["tbc"] = s.TbOrAidsConsent,
            ["sites"] = sites,
            ["dl"] = Ints(s.TransferDelay),
            ["dln"] = s.TransferBase,
        };
    }

    /// <summary>
    /// <c>zn</c>: bỏ số 0, mảng không có phần tử "đúng" và đối tượng rỗng (sau khi bỏ); null là đã bỏ hẳn (undefined của JS).
    /// </summary>
    internal static JsonNode? Prune(JsonNode? t)
    {
        return Walk(t, out var keep) && keep is not null ? keep : null;

        static bool Walk(JsonNode? n, out JsonNode? result)
        {
            switch (n)
            {
                case JsonArray a:
                    result = a.Any(Truthy) ? a.DeepClone() : null;
                    return result is not null;
                case JsonObject o:
                    var e = new JsonObject();
                    foreach (var (k, v) in o)
                    {
                        if (Walk(v, out var child))
                        {
                            e[k] = child;
                        }
                    }

                    result = e.Count > 0 ? e : null;
                    return result is not null;
                case JsonValue v when AsNumber(v, out var d) && d == 0:
                    result = null;
                    return false;
                default:
                    // null của JSON và các giá trị khác được giữ.
                    result = n?.DeepClone();
                    return true;
            }
        }
    }

    private static bool Truthy(JsonNode? n) => n switch
    {
        null => false,
        JsonValue v when AsNumber(v, out var d) => d != 0 && !double.IsNaN(d),
        JsonValue v when v.TryGetValue<bool>(out var b) => b,
        JsonValue v when v.TryGetValue<string>(out var s) => s.Length > 0,
        _ => true,
    };

    /// <summary>Giá trị số của nút JSON, dù nút mang kiểu int, long hay double.</summary>
    private static bool AsNumber(JsonValue v, out double d)
    {
        if (v.TryGetValue<int>(out var i))
        {
            d = i;
            return true;
        }

        if (v.TryGetValue<long>(out var l))
        {
            d = l;
            return true;
        }

        return v.TryGetValue(out d);
    }

    private static JsonNode? Number(double? v) => v switch
    {
        null => null,
        { } d when d == Math.Floor(d) && Math.Abs(d) < 9e15 => JsonValue.Create((long)d),
        { } d => JsonValue.Create(d),
    };

    private static JsonArray Ints(IEnumerable<int> values) => new([.. values.Select(v => (JsonNode)v)]);

    private static JsonObject Counts(JsObject<int> counts)
    {
        var o = new JsonObject();
        foreach (var (k, v) in counts)
        {
            o[k] = v;
        }

        return o;
    }

    private static JsonObject Nested(JsObject<JsObject<int>> counts)
    {
        var o = new JsonObject();
        foreach (var (k, v) in counts)
        {
            o[k] = Counts(v);
        }

        return o;
    }

    private static JsonObject Arrays(JsObject<int[]> counts)
    {
        var o = new JsonObject();
        foreach (var (k, v) in counts)
        {
            o[k] = Ints(v);
        }

        return o;
    }

    // --- Kiểm tra định danh (ya) ---

    // va: họ tên giữ chỗ ("không rõ", "chưa có tên", "N/A", "bệnh nhân"…) không tính là họ tên thật.
    [GeneratedRegex(@"^(không|chưa|ko|k)\s*(rõ|ro|xác định|xac dinh|có|co|tên|ten)|^(n/?a|null|undefined|vô danh|ẩn danh|bệnh nhân|bn)(?![0-9A-Za-z_])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Placeholder();

    [GeneratedRegex("[^0-9a-z]+")]
    private static partial Regex NonToken();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    [GeneratedRegex(@"\d{6,}")]
    private static partial Regex LongDigits();

    /// <summary>
    /// <c>ya</c>: tìm trong mọi chuỗi và tên khóa của số liệu (trừ tên xã, tỉnh, khu vực và đường vẽ của bản đồ) và tiêu đề
    /// một số CCCD, CMND, BHYT hay họ tên của hồ sơ thô. Trả loại thông tin tìm thấy ("CCCD", "CMND", "BHYT", "họ tên");
    /// rỗng là không có.
    /// </summary>
    public static IReadOnlyList<string> IdentityScan(JsonObject data, string title, IReadOnlyList<CaseRecord> allRaw, QualityAggregator quality)
    {
        var strings = new HashSet<string>(StringComparer.Ordinal);
        var tokens = new HashSet<string>(StringComparer.Ordinal);
        void Add(string? c)
        {
            var h = TextNormalizer.Clean(c).ToLowerInvariant();
            if (h.Length == 0)
            {
                return;
            }

            strings.Add(h);
            foreach (var d in NonToken().Split(h))
            {
                if (d.Length >= 6)
                {
                    tokens.Add(d);
                }
            }
        }

        var mapNode = data["map"];
        void Walk(JsonNode? c, bool skipGeoUnit)
        {
            switch (c)
            {
                case JsonValue v when v.TryGetValue<string>(out var s):
                    Add(s);
                    break;
                case JsonArray a:
                    foreach (var item in a)
                    {
                        Walk(item, skipGeoUnit);
                    }

                    break;
                case JsonObject o:
                    foreach (var (h, value) in o)
                    {
                        if (skipGeoUnit && h is "d" or "n" or "s" or "p" or "rg")
                        {
                            continue;
                        }

                        Add(h);
                        Walk(value, h == "units" && mapNode is not null && ReferenceEquals(o, mapNode));
                    }

                    break;
            }
        }

        Walk(data, false);
        Add(title);
        var r = TextNormalizer.Clean(title).ToLowerInvariant();
        var map = quality.Map;
        string Field(CaseRecord c, string key) => TextNormalizer.Clean(quality.Cell(c, map[key])).ToLowerInvariant();
        var nameCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var c in allRaw)
        {
            var h = Field(c, "name");
            if (h.Length > 0)
            {
                nameCounts[h] = nameCounts.GetValueOrDefault(h) + 1;
            }
        }

        bool RealName(string c) =>
            c.Length >= 5 && c.Any(char.IsWhiteSpace) && c.Any(char.IsLetter) && !Placeholder().IsMatch(c) && nameCounts.GetValueOrDefault(c) <= 2;
        foreach (var c in allRaw)
        {
            foreach (var d in (string[])["cccd", "cmnd", "bhyt"])
            {
                var u = Spaces().Replace(Field(c, d), "");
                if (u.Length >= 9 && LongDigits().IsMatch(u) && tokens.Contains(u))
                {
                    return [d.ToUpperInvariant()];
                }
            }

            var name = Field(c, "name");
            if (RealName(name) && (strings.Contains(name) || r.Contains(name, StringComparison.Ordinal)))
            {
                return ["họ tên"];
            }
        }

        return [];
    }
}
