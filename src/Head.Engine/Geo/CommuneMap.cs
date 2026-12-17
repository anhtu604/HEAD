using System.Globalization;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Geo;

/// <summary>Cách hiển thị số của một chỉ số bản đồ: đếm ca, tỷ lệ phần trăm, tỷ lệ chất lượng.</summary>
public enum MapValueKind
{
    Count,
    Percent,
    QualityPercent,
}

/// <summary>Một chỉ số của bản đồ dịch tễ (<c>On</c>).</summary>
public sealed record MapMetric(string Id, string Label, MapValueKind Kind);

/// <summary>Một chỉ số của bản đồ chất lượng (ô chọn <c>qualityMapField</c>).</summary>
public sealed record MapQualityField(string Id, string Label);

/// <summary>Tập ngày của các chỉ số theo thời gian (đối tượng <c>v</c> trong <c>St</c>).</summary>
/// <param name="Latest">Tháng đánh giá: ngày tính còn sống, không có thì Ngày XNKĐ muộn nhất, không có nữa thì hôm nay.</param>
/// <param name="LifeCutoff">Ngày tính còn sống, tử vong (<c>reportLifeCutoff</c>).</param>
/// <param name="DataCutoff">Ngày chốt dữ liệu (<c>z</c>).</param>
/// <param name="PeriodNew">Ca mới trong kỳ báo cáo (<c>Ae</c>).</param>
public sealed record MapMetricContext(DateOnly Latest, DateOnly? LifeCutoff, DateOnly? DataCutoff, IReadOnlySet<CaseRecord> PeriodNew)
{
    public DateOnly Start12 { get; } = Quality.QualityContext.PriorYearDate(Latest, 1);

    public DateOnly YtdStart { get; } = new(Latest.Year, 1, 1);

    public DateOnly PrevStart { get; } = new(Latest.Year - 1, 1, 1);

    public DateOnly PrevEnd { get; } = Quality.QualityContext.PriorYearDate(Latest, 0);
}

/// <summary>
/// Hồ sơ đã ghép vào các xã của bản đồ (phần tính số của hàm <c>St</c>): xã trong bộ lọc địa bàn, số hồ sơ không ghép
/// được, mã xã của hồ sơ trong từng xã.
/// </summary>
public sealed class MapAssignment
{
    internal MapAssignment(
        MapLayout layout,
        IReadOnlyList<ShapeProvince> provinces,
        List<CaseRecord>[] rows,
        bool[] inFilter,
        int unmatched,
        string[][] keys,
        Func<CaseRecord, int> match)
    {
        Layout = layout;
        Provinces = provinces;
        Rows = rows;
        InFilter = inFilter;
        Unmatched = unmatched;
        CommuneKeys = keys;
        Match = match;
    }

    public MapLayout Layout { get; }

    /// <summary>Các tỉnh của bản đồ, cùng thứ tự với các xã trong <see cref="Layout"/>.</summary>
    public IReadOnlyList<ShapeProvince> Provinces { get; }

    /// <summary>Hồ sơ của từng xã, theo thứ tự đầu vào.</summary>
    public IReadOnlyList<CaseRecord>[] Rows { get; }

    /// <summary>Xã thuộc bộ lọc địa bàn (ngoài bộ lọc thì tô gạch chéo, không có số).</summary>
    public bool[] InFilter { get; }

    /// <summary>Số hồ sơ không ghép được vào ranh giới xã.</summary>
    public int Unmatched { get; }

    /// <summary>Các khóa "Tỉnh|Xã" của hồ sơ ghép vào từng xã, theo thứ tự gặp (bấm xã để lọc theo xã).</summary>
    public string[][] CommuneKeys { get; }

    /// <summary>Chỉ số xã của một hồ sơ, −1 khi không ghép được.</summary>
    public Func<CaseRecord, int> Match { get; }
}

/// <summary>
/// Bản đồ theo xã của HEAD 1.0 (legacy/src/app.js: <c>_e</c>, <c>Ve</c>, <c>je</c>, <c>Qi</c>, phần tính số của <c>St</c>).
/// Chưa gồm chế độ cảnh báo dịch (PHCR).
/// </summary>
public static partial class CommuneMap
{
    /// <summary>Các chỉ số của bản đồ dịch tễ, đúng thứ tự và nhãn của HEAD 1.0.</summary>
    public static readonly IReadOnlyList<MapMetric> Metrics =
    [
        new("cumulative", "Lũy tích", MapValueKind.Count),
        new("alive", "Còn sống", MapValueKind.Count),
        new("dead", "Tử vong", MapValueKind.Count),
        new("period", "Ca mới trong kỳ báo cáo (Bộ lọc chung)", MapValueKind.Count),
        new("new12", "Ca mới 12 tháng gần nhất", MapValueKind.Count),
        new("ytd", "Ca mới từ đầu năm", MapValueKind.Count),
        new("prevYtd", "Ca mới cùng kỳ năm trước", MapValueKind.Count),
        new("aliveArt", "Còn sống đang điều trị ARV", MapValueKind.Count),
        new("arvPct", "Tỷ lệ điều trị ARV trên người còn sống", MapValueKind.Percent),
        new("vlSuppressed", "Có tải lượng virus dưới 1.000", MapValueKind.Count),
        new("late12", "Chẩn đoán muộn trong 12 tháng gần nhất", MapValueKind.Count),
    ];

    /// <summary>Các chỉ số của bản đồ chất lượng.</summary>
    public static readonly IReadOnlyList<MapQualityField> QualityFields =
    [
        new("missId", "Thiếu cả CCCD/CMND"),
        new("missRoute", "Thiếu/không rõ hoặc không hợp lý đường lây"),
        new("resReview", "HTCT cần rà soát"),
        new("flag", "Có cờ lỗi logic hoặc trùng"),
    ];

    /// <summary>Khu vực của xã chưa có trong danh mục.</summary>
    public const string Unmapped = "Chưa mapping";

    /// <summary>
    /// <c>_e</c>: các tỉnh vẽ trên bản đồ, theo bộ lọc tỉnh (nếu có) hoặc theo thứ tự gặp trong hồ sơ; tỉnh không tìm thấy
    /// theo tên thì tìm theo mã của hồ sơ đầu tiên (trong <paramref name="deduped"/>) cùng tên có mã tỉnh.
    /// </summary>
    public static IReadOnlyList<ShapeProvince> Provinces(
        CommuneShapes shapes, IEnumerable<CaseRecord> rows, IReadOnlySet<string>? selectedProvinces, IReadOnlyList<CaseRecord> deduped)
    {
        var names = selectedProvinces is not null ? (IEnumerable<string>)selectedProvinces : rows.Select(r => r.Province).Distinct(StringComparer.Ordinal);
        var result = new List<ShapeProvince>();
        foreach (var name in names)
        {
            if (name == RecordNormalizer.UnknownPlace)
            {
                continue;
            }

            if (!shapes.ByName.TryGetValue(TextNormalizer.ProvinceKey(name), out var province))
            {
                var withCode = deduped.FirstOrDefault(r => r.Province == name && r.ProvinceCode.Length > 0);
                if (withCode is not null)
                {
                    shapes.ByCode.TryGetValue(withCode.ProvinceCode.PadLeft(2, '0'), out province);
                }
            }

            if (province is not null && !result.Contains(province))
            {
                result.Add(province);
            }
        }

        return result;
    }

    /// <summary>
    /// <c>Ve</c>: hàm ghép một hồ sơ vào xã. Tỉnh theo tên rồi theo mã đệm hai chữ số; xã theo mã đệm năm chữ số (trong mọi
    /// tỉnh của bản đồ) rồi theo tên (ba mức khóa, bỏ khóa nhập nhằng); xã tìm được phải thuộc đúng tỉnh đó.
    /// </summary>
    public static Func<CaseRecord, int> Matcher(MapLayout layout, IReadOnlyList<ShapeProvince> provinces)
    {
        var findProvince = ProvinceMatcher(provinces);
        var byCode = new Dictionary<string, int>(StringComparer.Ordinal);
        var byName = new NameIndex();
        for (var i = 0; i < layout.Units.Count; i++)
        {
            var u = layout.Units[i];
            byCode[u.Commune.Code] = i;
            byName.Add(TextNormalizer.ProvinceKey(u.Province.Name), u.Commune.Name, i);
        }

        return r =>
        {
            var p = findProvince(r);
            if (p < 0)
            {
                return -1;
            }

            var province = provinces[p];
            var index = -1;
            if (r.CommuneCode.Length > 0 && byCode.TryGetValue(r.CommuneCode.PadLeft(5, '0'), out var coded))
            {
                index = coded;
            }
            else
            {
                index = byName.Find(TextNormalizer.ProvinceKey(province.Name), r.Commune);
            }

            return index >= 0 && ReferenceEquals(layout.Units[index].Province, province) ? index : -1;
        };
    }

    /// <summary>
    /// Tỉnh của một hồ sơ trong các tỉnh của bản đồ (bước đầu của <c>Ve</c>): theo tên rồi theo mã đệm hai chữ số. Trả về chỉ
    /// số trong <paramref name="provinces"/>, −1 khi không thuộc tỉnh nào. Lớp tỉnh dùng hàm này nên tính cả hồ sơ biết tỉnh
    /// mà không ghép được xã.
    /// </summary>
    public static Func<CaseRecord, int> ProvinceMatcher(IReadOnlyList<ShapeProvince> provinces)
    {
        var byName = new Dictionary<string, int>(StringComparer.Ordinal);
        var byCode = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < provinces.Count; i++)
        {
            byName[TextNormalizer.ProvinceKey(provinces[i].Name)] = i;
            byCode[provinces[i].Code.PadLeft(2, '0')] = i;
        }

        return r => byName.TryGetValue(TextNormalizer.ProvinceKey(r.Province), out var p)
            || byCode.TryGetValue(r.ProvinceCode.PadLeft(2, '0'), out p)
            ? p
            : -1;
    }

    /// <summary><c>je</c>: khu vực (tỉnh cũ) của một xã trên bản đồ.</summary>
    public static string Region(MapUnit unit, CommuneLookup lookup)
    {
        var p = unit.Province.Code;
        var c = unit.Commune.Code;
        var region = lookup.FindByCode(p.PadLeft(2, '0') + "|" + c.PadLeft(5, '0'));
        if (string.IsNullOrEmpty(region))
        {
            region = lookup.FindByCode(p + "|" + c);
        }

        if (string.IsNullOrEmpty(region))
        {
            region = lookup.Find(TextNormalizer.ProvinceKey(unit.Province.Name), unit.Commune.Name);
        }

        return string.IsNullOrEmpty(region) ? Unmapped : region;
    }

    /// <summary>
    /// Ghép <paramref name="rows"/> vào các xã của bản đồ và đánh dấu xã trong bộ lọc địa bàn: có bộ lọc xã thì chỉ các xã
    /// có hồ sơ (trong <paramref name="deduped"/>) thuộc khu vực, xã đã chọn; chỉ có bộ lọc khu vực thì thêm các xã thuộc
    /// khu vực đã chọn theo danh mục.
    /// </summary>
    public static MapAssignment Assign(
        MapLayout layout,
        IReadOnlyList<ShapeProvince> provinces,
        IReadOnlyList<CaseRecord> rows,
        IReadOnlyList<CaseRecord> deduped,
        IReadOnlySet<string>? regions,
        IReadOnlySet<string>? communeKeys,
        CommuneLookup lookup)
    {
        var match = Matcher(layout, provinces);
        var n = layout.Units.Count;
        var unitRows = new List<CaseRecord>[n];
        var keys = new List<string>[n];
        var seen = new HashSet<string>[n];
        for (var i = 0; i < n; i++)
        {
            unitRows[i] = [];
            keys[i] = [];
            seen[i] = new HashSet<string>(StringComparer.Ordinal);
        }

        var unmatched = 0;
        foreach (var r in rows)
        {
            var i = match(r);
            if (i < 0)
            {
                unmatched++;
                continue;
            }

            unitRows[i].Add(r);
            if (seen[i].Add(r.CommuneKey))
            {
                keys[i].Add(r.CommuneKey);
            }
        }

        var inFilter = new bool[n];
        if (regions is null && communeKeys is null)
        {
            Array.Fill(inFilter, true);
        }
        else
        {
            foreach (var q in deduped)
            {
                if ((regions is null || regions.Contains(q.Region)) && (communeKeys is null || communeKeys.Contains(q.CommuneKey)))
                {
                    var i = match(q);
                    if (i >= 0)
                    {
                        inFilter[i] = true;
                    }
                }
            }

            if (communeKeys is null)
            {
                for (var i = 0; i < n; i++)
                {
                    inFilter[i] = inFilter[i] || regions!.Contains(Region(layout.Units[i], lookup));
                }
            }
        }

        return new MapAssignment(layout, provinces, unitRows, inFilter, unmatched, [.. keys.Select(k => k.ToArray())], match);
    }

    /// <summary><c>Qi</c>: giá trị của chỉ số trên hồ sơ của một xã (tỷ lệ ARV là null khi không có người còn sống).</summary>
    public static double? Value(string metric, IReadOnlyList<CaseRecord> rows, MapMetricContext v)
    {
        var life = v.LifeCutoff;
        bool InRange(CaseRecord s, DateOnly from, DateOnly to) => s.DxDate is { } dx && dx >= from && dx <= to;
        bool Alive(CaseRecord s) => CaseLife.AtCutoff(s, life) == LifeState.Alive;
        bool ArvActive(CaseRecord s) =>
            life is { } lc && CaseLife.ArvAtCutoff(s, lc, v.DataCutoff, CaseLife.AtCutoff(s, lc)) == ArvState.Active;
        switch (metric)
        {
            case "cumulative":
                return rows.Count(s => CaseLife.AtCutoff(s, life) != LifeState.Out);
            case "alive":
                return rows.Count(Alive);
            case "dead":
                return rows.Count(s => CaseLife.AtCutoff(s, life) == LifeState.Dead);
            case "period":
                return rows.Count(v.PeriodNew.Contains);
            case "aliveArt":
                return rows.Count(ArvActive);
            case "arvPct":
                {
                    var alive = rows.Count(Alive);
                    return alive > 0 ? 100.0 * rows.Count(ArvActive) / alive : null;
                }

            case "vlSuppressed":
                return rows.Count(s => Alive(s) && s.VlDate is { } vd && life is { } lc && vd <= lc && Suppressed(s.Vl));
            case "new12":
                return rows.Count(s => InRange(s, v.Start12, v.Latest));
            case "ytd":
                return rows.Count(s => InRange(s, v.YtdStart, v.Latest));
            case "prevYtd":
                return rows.Count(s => InRange(s, v.PrevStart, v.PrevEnd));
            case "late12":
                return rows.Count(s => InRange(s, v.Start12, v.Latest) && LateDiagnosis(s));
            default:
                return 0;
        }
    }

    [GeneratedRegex("không phát hiện|khong phat hien|undetect|âm tính|am tinh", RegexOptions.CultureInvariant)]
    private static partial Regex Undetectable();

    // \d của JS chỉ là 0–9.
    [GeneratedRegex("-?[0-9]+(?:\\.[0-9]+)?", RegexOptions.CultureInvariant)]
    private static partial Regex NumberText();

    [GeneratedRegex("aids|muộn|muon", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex LateWords();

    /// <summary><c>Ji</c>: tải lượng virus dưới 1.000 (hoặc không phát hiện).</summary>
    public static bool Suppressed(string? vl)
    {
        var e = JsString.ToLower(JsString.Trim(vl ?? ""));
        if (e.Length == 0)
        {
            return false;
        }

        if (Undetectable().IsMatch(e))
        {
            return true;
        }

        var comma = e.Replace(".", "", StringComparison.Ordinal);
        var first = comma.IndexOf(',');
        if (first >= 0)
        {
            comma = comma[..first] + "." + comma[(first + 1)..];
        }

        var m = NumberText().Match(comma);
        return m.Success && double.Parse(m.Value, NumberStyles.Float, CultureInfo.InvariantCulture) < 1e3;
    }

    /// <summary><c>Zi</c>: chẩn đoán muộn: AIDS trong 0–90 ngày sau XNKĐ, hoặc tình trạng AIDS ghi "aids", "muộn".</summary>
    public static bool LateDiagnosis(CaseRecord t)
    {
        if (t.DxDate is not { } dx)
        {
            return false;
        }

        if (t.AidsDate is { } aids)
        {
            var days = aids.DayNumber - dx.DayNumber;
            return days is >= 0 and <= 90;
        }

        return LateWords().IsMatch(t.AidsStatus ?? "");
    }

    /// <summary>
    /// Tra xã theo tên (lớp <c>Dt</c> với giá trị là xã của bản đồ): ba mức khóa; một khóa trỏ tới hai xã khác nhau là
    /// nhập nhằng và bị bỏ qua.
    /// </summary>
    private sealed class NameIndex
    {
        private const int Ambiguous = -2;
        private readonly Dictionary<string, int>[] levels = [new(StringComparer.Ordinal), new(StringComparer.Ordinal), new(StringComparer.Ordinal)];

        public void Add(string provinceKey, string commune, int unit)
        {
            var keys = TextNormalizer.CommuneKeys(commune);
            for (var level = 0; level < 3; level++)
            {
                var key = provinceKey + "|" + keys[level];
                var map = levels[level];
                map[key] = map.TryGetValue(key, out var old) && old != unit ? Ambiguous : unit;
            }
        }

        public int Find(string provinceKey, string? commune)
        {
            var keys = TextNormalizer.CommuneKeys(commune);
            for (var level = 0; level < 3; level++)
            {
                if (levels[level].TryGetValue(provinceKey + "|" + keys[level], out var unit) && unit != Ambiguous)
                {
                    return unit;
                }
            }

            return -1;
        }
    }
}
