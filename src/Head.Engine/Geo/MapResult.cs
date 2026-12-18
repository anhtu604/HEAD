using Head.Engine.Filters;
using Head.Engine.Quality;
using Head.Engine.Records;

namespace Head.Engine.Geo;

/// <summary>Tỷ lệ chất lượng của một xã: phần trăm (null khi không tính được), số hồ sơ còn sống, số hồ sơ có vấn đề.</summary>
public readonly record struct MapQualityValue(double? Percent, int Denominator, int Bad);

/// <summary>
/// Số liệu một bản đồ theo xã (phần tính số của <c>St</c>). Không có dòng hồ sơ: chỉ số đếm, tỷ lệ và tên địa bàn.
/// </summary>
/// <param name="Layout">Các xã đã chiếu của tập tỉnh.</param>
/// <param name="Assignment">Xã trong bộ lọc địa bàn, số hồ sơ không ghép được, mã xã của hồ sơ.</param>
/// <param name="Latest">Tháng đánh giá; null khi không có ngày chốt, không có Ngày XNKĐ (HEAD 1.0 lấy hôm nay).</param>
/// <param name="Metrics">Bản đồ dịch tễ: giá trị của từng chỉ số theo xã (null ngoài bộ lọc địa bàn).</param>
/// <param name="Quality">Bản đồ chất lượng: giá trị của từng chỉ số theo xã (null ngoài bộ lọc địa bàn).</param>
/// <param name="ProvinceLayer">Lớp tỉnh: chỉ có khi bản đồ gồm từ 2 tỉnh.</param>
public sealed record MapResult(
    MapLayout Layout,
    MapAssignment Assignment,
    DateOnly? Latest,
    IReadOnlyDictionary<string, double?[]>? Metrics,
    IReadOnlyDictionary<string, MapQualityValue?[]>? Quality,
    MapProvinceLayer? ProvinceLayer = null);

/// <summary>
/// Lớp tỉnh của bản đồ nhiều tỉnh (HEAD 2.0, concept docs/concept/BanDoTinh.html, duyệt 17/12/2026; HEAD 1.0 không có).
/// Hồ sơ tính theo Tỉnh/TP của chính nó (<see cref="CommuneMap.ProvinceMatcher"/>), kể cả hồ sơ không ghép được xã; tỷ lệ
/// tính lại từ hồ sơ của tỉnh. Mọi mảng theo thứ tự <see cref="Provinces"/>.
/// </summary>
/// <param name="Provinces">Các tỉnh của bản đồ.</param>
/// <param name="InFilter">Tỉnh có ít nhất một xã trong bộ lọc địa bàn.</param>
/// <param name="Unknown">Số hồ sơ không xác định được tỉnh nào của bản đồ.</param>
/// <param name="FilterValues">Giá trị Tỉnh/TP (như trong Bộ lọc chung) của hồ sơ từng tỉnh: bấm tỉnh để lọc theo tỉnh.</param>
/// <param name="Metrics">Bản đồ dịch tễ: giá trị từng chỉ số theo tỉnh (null ngoài bộ lọc địa bàn).</param>
/// <param name="Quality">Bản đồ chất lượng: giá trị từng chỉ số theo tỉnh (null ngoài bộ lọc địa bàn).</param>
public sealed record MapProvinceLayer(
    IReadOnlyList<ShapeProvince> Provinces,
    bool[] InFilter,
    int Unknown,
    string[][] FilterValues,
    IReadOnlyDictionary<string, double?[]>? Metrics,
    IReadOnlyDictionary<string, MapQualityValue?[]>? Quality);

public static partial class CommuneMap
{
    private static readonly object CacheGate = new();
    private static readonly Dictionary<string, MapLayout> Layouts = new(StringComparer.Ordinal);

    /// <summary>Bản đồ của tập tỉnh, giữ lại theo khóa như <c>Xe</c> (địa giới, không phải dữ liệu hồ sơ; giữ tối đa 8 tập).</summary>
    public static MapLayout Layout(IReadOnlyList<ShapeProvince> provinces)
    {
        var key = MapLayout.KeyOf(provinces);
        lock (CacheGate)
        {
            if (Layouts.TryGetValue(key, out var hit))
            {
                return hit;
            }
        }

        var layout = MapLayout.Create(provinces);
        lock (CacheGate)
        {
            if (Layouts.Count >= 8)
            {
                Layouts.Clear();
            }

            Layouts[key] = layout;
        }

        return layout;
    }

    /// <summary>
    /// Bản đồ dịch tễ: hồ sơ phân tích (<c>At</c>) ghép vào xã, 11 chỉ số theo xã. Null khi không ghép được tỉnh nào.
    /// </summary>
    /// <param name="records">Dữ liệu đã lọc theo bộ lọc chung, kỳ báo cáo, ngày chốt.</param>
    /// <param name="selection">Bộ lọc chung đang áp dụng (tỉnh, khu vực, xã).</param>
    /// <param name="deduped">Toàn bộ hồ sơ đã gộp trùng (<c>j</c>).</param>
    /// <param name="today">Ngày hiện tại theo giờ Việt Nam: tháng đánh giá khi không có ngày chốt, không có Ngày XNKĐ.</param>
    /// <param name="allProvinces">Chưa lọc tỉnh thì vẽ đủ các tỉnh của địa giới (tuyến Trung ương, Viện; HEAD 2.0, xem
    /// <see cref="Prepare"/>); mặc định như HEAD 1.0 chỉ vẽ tỉnh có hồ sơ.</param>
    public static MapResult? Epidemic(
        FilteredRecords records,
        IReadOnlyDictionary<string, IReadOnlySet<string>> selection,
        IReadOnlyList<CaseRecord> deduped,
        CommuneShapes shapes,
        CommuneLookup lookup,
        DateOnly today,
        bool allProvinces = false)
    {
        var rows = records.Analysis;
        var assignment = Prepare(rows, selection, deduped, shapes, lookup, allProvinces);
        if (assignment is null)
        {
            return null;
        }

        var latest = LatestOrNull(records.LifeCutoff, rows);
        var context = new MapMetricContext(
            latest ?? today, records.LifeCutoff, records.Cutoff,
            new HashSet<CaseRecord>(records.PeriodNew, ReferenceEqualityComparer.Instance));
        var n = assignment.Layout.Units.Count;
        var metrics = new Dictionary<string, double?[]>(StringComparer.Ordinal);
        foreach (var metric in Metrics)
        {
            var values = new double?[n];
            for (var i = 0; i < n; i++)
            {
                values[i] = assignment.InFilter[i] ? Value(metric.Id, assignment.Rows[i], context) : null;
            }

            metrics[metric.Id] = values;
        }

        MapProvinceLayer? layer = null;
        if (assignment.Provinces.Count >= 2)
        {
            var groups = GroupByProvince(assignment, rows, _ => true);
            var byProvince = new Dictionary<string, double?[]>(StringComparer.Ordinal);
            foreach (var metric in Metrics)
            {
                byProvince[metric.Id] = [.. groups.Rows.Select((list, p) => groups.InFilter[p] ? Value(metric.Id, list, context) : null)];
            }

            layer = new MapProvinceLayer(assignment.Provinces, groups.InFilter, groups.Unknown, groups.FilterValues, byProvince, null);
        }

        return new MapResult(assignment.Layout, assignment, latest, metrics, null, layer);
    }

    /// <summary>Hồ sơ chia theo tỉnh của bản đồ (chỉ lấy hồ sơ thỏa <paramref name="keep"/>), tỉnh trong bộ lọc địa bàn.</summary>
    private static (List<CaseRecord>[] Rows, bool[] InFilter, int Unknown, string[][] FilterValues) GroupByProvince(
        MapAssignment assignment, IReadOnlyList<CaseRecord> rows, Func<CaseRecord, bool> keep)
    {
        var provinces = assignment.Provinces;
        var find = ProvinceMatcher(provinces);
        var n = provinces.Count;
        var groups = new List<CaseRecord>[n];
        var names = new List<string>[n];
        var seen = new HashSet<string>[n];
        for (var p = 0; p < n; p++)
        {
            groups[p] = [];
            names[p] = [];
            seen[p] = new HashSet<string>(StringComparer.Ordinal);
        }

        var unknown = 0;
        foreach (var r in rows)
        {
            var p = find(r);
            if (p < 0)
            {
                unknown++;
                continue;
            }

            if (seen[p].Add(r.Province))
            {
                names[p].Add(r.Province);
            }

            if (keep(r))
            {
                groups[p].Add(r);
            }
        }

        var index = new Dictionary<ShapeProvince, int>(ReferenceEqualityComparer.Instance);
        for (var p = 0; p < n; p++)
        {
            index[provinces[p]] = p;
        }

        var inFilter = new bool[n];
        var units = assignment.Layout.Units;
        for (var i = 0; i < units.Count; i++)
        {
            if (assignment.InFilter[i] && index.TryGetValue(units[i].Province, out var p))
            {
                inFilter[p] = true;
            }
        }

        return (groups, inFilter, unknown, [.. names.Select(x => x.ToArray())]);
    }

    /// <summary>
    /// Bản đồ chất lượng: dữ liệu thô lọc theo bộ lọc chung và ngày tính còn sống (<c>dn</c>), tỷ lệ hồ sơ có vấn đề trên
    /// hồ sơ còn sống tại ngày tính còn sống, theo xã. Null khi không ghép được tỉnh nào.
    /// </summary>
    public static MapResult? Quality(
        FilteredRecords records,
        IReadOnlyDictionary<string, IReadOnlySet<string>> selection,
        IReadOnlyList<CaseRecord> deduped,
        CommuneShapes shapes,
        CommuneLookup lookup,
        QualityAggregator quality,
        DuplicateState state,
        bool allProvinces = false)
    {
        var rows = records.Raw;
        var cutoff = records.LifeCutoff;
        var assignment = Prepare(rows, selection, deduped, shapes, lookup, allProvinces);
        if (assignment is null)
        {
            return null;
        }

        var n = assignment.Layout.Units.Count;
        var alive = new List<CaseRecord>[n];
        for (var i = 0; i < n; i++)
        {
            alive[i] = [];
        }

        foreach (var r in rows)
        {
            if (CaseLife.AtCutoff(r, cutoff) == LifeState.Alive && assignment.Match(r) is var i and >= 0)
            {
                alive[i].Add(r);
            }
        }

        var fields = new Dictionary<string, MapQualityValue?[]>(StringComparer.Ordinal);
        foreach (var field in QualityFields)
        {
            var available = quality.MapFieldAvailable(field.Id);
            var values = new MapQualityValue?[n];
            for (var i = 0; i < n; i++)
            {
                if (!assignment.InFilter[i])
                {
                    continue;
                }

                var list = alive[i];
                var bad = 0;
                foreach (var r in list)
                {
                    if (quality.MapIssue(field.Id, r, state))
                    {
                        bad++;
                    }
                }

                values[i] = new MapQualityValue(available && list.Count > 0 ? 100.0 * bad / list.Count : null, list.Count, bad);
            }

            fields[field.Id] = values;
        }

        MapProvinceLayer? layer = null;
        if (assignment.Provinces.Count >= 2)
        {
            var groups = GroupByProvince(assignment, rows, r => CaseLife.AtCutoff(r, cutoff) == LifeState.Alive);
            var byProvince = new Dictionary<string, MapQualityValue?[]>(StringComparer.Ordinal);
            foreach (var field in QualityFields)
            {
                var available = quality.MapFieldAvailable(field.Id);
                byProvince[field.Id] = [.. groups.Rows.Select((list, p) =>
                {
                    if (!groups.InFilter[p])
                    {
                        return (MapQualityValue?)null;
                    }

                    var bad = list.Count(r => quality.MapIssue(field.Id, r, state));
                    return new MapQualityValue(available && list.Count > 0 ? 100.0 * bad / list.Count : null, list.Count, bad);
                })];
            }

            layer = new MapProvinceLayer(assignment.Provinces, groups.InFilter, groups.Unknown, groups.FilterValues, null, byProvince);
        }

        return new MapResult(assignment.Layout, assignment, LatestOrNull(cutoff, rows), null, fields, layer);
    }

    /// <summary>
    /// Tập tỉnh của bản đồ và ghép hồ sơ. <paramref name="allProvinces"/> (HEAD 2.0, duyệt 17/12/2026): khi chưa lọc tỉnh thì
    /// vẽ đủ các tỉnh của địa giới theo thứ tự trong <c>geo.json</c>, tỉnh không có hồ sơ có số 0; bản đồ quốc gia luôn đủ
    /// hình. HEAD 1.0 (<c>_e</c>) chỉ vẽ tỉnh có hồ sơ nên bản đồ ít tỉnh xa nhau thì nhỏ và trống.
    /// </summary>
    private static MapAssignment? Prepare(
        IReadOnlyList<CaseRecord> rows,
        IReadOnlyDictionary<string, IReadOnlySet<string>> selection,
        IReadOnlyList<CaseRecord> deduped,
        CommuneShapes shapes,
        CommuneLookup lookup,
        bool allProvinces)
    {
        var picked = selection.GetValueOrDefault(FilterKeys.Province);
        var provinces = allProvinces && (picked is null || picked.Count == 0)
            ? shapes.Provinces
            : Provinces(shapes, rows, picked, deduped);
        if (provinces.Count == 0)
        {
            return null;
        }

        return Assign(
            Layout(provinces), provinces, rows, deduped,
            selection.GetValueOrDefault(FilterKeys.Region), selection.GetValueOrDefault(FilterKeys.CommuneKey), lookup);
    }

    private static DateOnly? LatestOrNull(DateOnly? cutoff, IEnumerable<CaseRecord> rows)
    {
        if (cutoff is not null)
        {
            return cutoff;
        }

        DateOnly? latest = null;
        foreach (var r in rows)
        {
            if (r.DxDate is { } dx && (latest is null || dx > latest))
            {
                latest = dx;
            }
        }

        return latest;
    }
}

/// <summary>
/// Thang màu của bản đồ đếm ca (<c>ti</c>): bước tròn nhỏ nhất để có không quá 5 lớp, nhãn từng lớp, màu của từng lớp là
/// chỉ số trong bảng 5 mức (một lớp thì mức giữa; nhiều lớp thì trải đều từ nhạt tới đậm).
/// </summary>
/// <param name="Step">Độ rộng một lớp.</param>
/// <param name="Labels">Nhãn chú giải của từng lớp.</param>
/// <param name="Palette">Mức màu (0–4) của từng lớp.</param>
public sealed record MapScale(double Step, IReadOnlyList<string> Labels, IReadOnlyList<int> Palette)
{
    private static readonly double[] Steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1e3, 2e3, 2500, 5e3, 1e4, 2e4, 25e3, 5e4];

    /// <summary>Thang cho giá trị lớn nhất <paramref name="max"/> (0 khi không có xã nào có số).</summary>
    public static MapScale ForMax(double max)
    {
        var n = 0.0;
        foreach (var a in Steps)
        {
            if (Math.Ceiling(max / a) <= 5)
            {
                n = a;
                break;
            }
        }

        if (n == 0)
        {
            n = Math.Ceiling(max / 5);
        }

        var count = (int)Math.Max(1, Math.Ceiling(Math.Max(max, 1) / n));
        var labels = new string[count];
        var palette = new int[count];
        for (var r = 0; r < count; r++)
        {
            palette[r] = count == 1 ? 2 : (int)Math.Floor((r * 4.0 / (count - 1)) + 0.5);
            labels[r] = n == 1 ? $"{r + 1} ca" : $"{Epi.Kpi.Number((long)((r * n) + 1))}–{Epi.Kpi.Number((long)((r + 1) * n))} ca";
        }

        return new MapScale(n, labels, palette);
    }

    /// <summary>Lớp của một giá trị lớn hơn 0.</summary>
    public int ClassOf(double value) => (int)Math.Min(Labels.Count - 1, Math.Max(0, Math.Ceiling(value / Step) - 1));
}
