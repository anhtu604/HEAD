using Head.Engine.Geo;
using Head.Engine.Text;

namespace Head.Engine.Tt05;

// Một chỉ mục cho mỗi tệp. Không chọn dòng đầu tiên nếu khóa lặp.
internal sealed class Tt05Index
{
    private readonly Dictionary<(string, Tt05Period), Slice> slices = [];
    private static readonly Dictionary<string, string[]> Parts = AreaCatalog.Default.FormerProvinces
        .GroupBy(p => p.Value).ToDictionary(g => g.Key, g => g.Select(p => TextNormalizer.HeaderKey(p.Key)).ToArray());

    internal static string Province(string name)
    {
        var key = TextNormalizer.HeaderKey(name);
        return key == "thuathienhue" ? "hue" : key;
    }

    internal static Tt05UnitKey Normalize(Tt05UnitKey key) => key with { Province = Province(key.Province) };

    internal sealed class Slice
    {
        internal readonly Dictionary<Tt05UnitKey, Tt05Row?> Rows = [];
        internal readonly Dictionary<Tt05UnitKey, Geography> Areas = [];
    }

    internal enum Geography { Unknown, Former, Current }

    internal static Geography Classify(Tt05Block block) => Classify(
        Tt05Units.Group(block).Select(g => g.Province.Name).ToList(), block.Period is { } p && AfterMerge(p));

    private static bool AfterMerge(Tt05Period period) => period.CompareTo(new(2025, 3)) >= 0;

    /// <param name="afterMerge">Số liệu chốt từ Quý 3/2025 trở đi.</param>
    internal static Geography Classify(IReadOnlyCollection<string> names, bool afterMerge)
    {
        if (names.Any(Tt05Units.IsFormerProvince)) return Geography.Former;
        if (afterMerge ||
            names.Select(Province).ToHashSet().SetEquals(AreaCatalog.Default.Provinces.Select(p => Province(p.Name))))
            return Geography.Current;
        return Geography.Unknown;
    }

    internal static string[] Components(string name) =>
        Tt05Units.CurrentProvince(name) is { } p ? Parts[p.Code] : [];

    internal Tt05Source Source { get; }

    private readonly bool commune;

    /// <param name="read">Đọc ô Tổng của Bảng 1 như trên màn hình (<see cref="Tt05HarmTotals"/>); bộ kiểm tra để false để dùng ô gốc.</param>
    internal Tt05Index(Tt05Source source, bool read = false)
    {
        Source = source;
        commune = source.Workbook.Commune is not null;
        foreach (var sheet in source.Workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
        foreach (var block in sheet.Blocks)
        {
            if (block.Period is not { } period) continue;
            var k = (sheet.Name, period);
            if (!slices.TryGetValue(k, out var slice)) slices[k] = slice = new Slice();
            var area = Classify(block);
            foreach (var (key, raw) in Tt05Units.Entries(block))
            {
                var row = read ? Tt05HarmTotals.Read(sheet.Name, raw) : raw;
                var normalized = Normalize(key);
                if (!slice.Rows.TryAdd(normalized, row)) slice.Rows[normalized] = null;
                slice.Areas[normalized] = area;
            }
        }
    }

    private Dictionary<double?[], (Tt05Sheet Sheet, Tt05Block Block)>? places;

    /// <summary>Dòng này nằm ở biểu và khối nào của tệp; không thuộc tệp thì null. So theo mảng số của dòng (dòng xã được đổi tên nhưng giữ mảng), không theo nội dung.</summary>
    internal (Tt05Sheet Sheet, Tt05Block Block)? Place(Tt05Row row)
    {
        if (places is null)
        {
            places = new(ReferenceEqualityComparer.Instance);
            foreach (var sheet in Source.Workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
            foreach (var block in sheet.Blocks)
            foreach (var r in block.Rows) places[r.Numbers] = (sheet, block);
        }

        return places.TryGetValue(row.Numbers, out var at) ? at : null;
    }

    internal IEnumerable<Tt05UnitKey> Units() => slices.Values.SelectMany(s => s.Rows.Keys).Distinct();

    internal bool Has(Tt05Period period) => slices.Keys.Any(k => k.Item2 == period);

    internal Slice? Get(string sheet, Tt05Period period) => slices.GetValueOrDefault((sheet, period));

    internal const string Duplicate = "trùng tên", Boundary = "khác địa giới", Missing = "thiếu đơn vị";

    internal static string CommuneBoundary(Tt05Period when) => $"Khác địa giới xã với Quý {when.Quarter} năm {when.Year}";

    internal static IReadOnlyList<Tt05Row> Lookup(Tt05Index current, IReadOnlyList<Tt05Index> others,
        string sheet, Tt05Period period, Tt05UnitKey key, string target, int lag, ISet<string> files, out string? reason, bool cross = false, IReadOnlyList<Tt05Index>? ordered = null)
    {
        var own = current.Get(sheet, period)!;
        var unit = Normalize(key);
        reason = null;
        if (own.Rows[unit] is null) { reason = Duplicate; return []; }
        var when = period.Back(lag);
        // Tên xã giữ nguyên qua đợt sáp nhập 7/2025 chưa chắc là cùng địa giới, nên không so hai bên mốc này. Xét trước khi tìm tệp: nạp
        // thêm tệp cũ cũng không so được.
        if (current.commune && AfterMerge(period) != AfterMerge(when)) { reason = CommuneBoundary(when); return []; }
        var available = false;
        var candidates = lag > 0 && ordered is not null ? ordered : cross ? others : others.Prepend(current);
        foreach (var index in candidates)
        {
            if (!cross && lag == 0 && index != current) break;
            if (index.Get(target, when) is not { } slice) continue;
            available = true;
            if (!current.commune && (lag > 0 || cross))
            {
                var parts = Components(key.Province);
                var provinceKey = unit with { Facility = null };
                if (!slice.Areas.TryGetValue(provinceKey, out var previous))
                {
                    if (parts.Length < 2 || !parts.Any(p => slice.Areas.ContainsKey(new(p, null)))) continue;
                    previous = Geography.Former;
                }
                var now = own.Areas[unit];
                if (parts.Length == 0) { reason = Boundary; return []; }
                if (parts.Length > 1 && now != previous)
                {
                    if (now != Geography.Current || previous != Geography.Former || unit.Facility is not null)
                    {
                        reason = Boundary;
                        return [];
                    }
                    var values = new List<Tt05Row>();
                    foreach (var part in parts)
                    {
                        var component = new Tt05UnitKey(part, null);
                        var holder = candidates.FirstOrDefault(i =>
                            i.Get(target, when)?.Areas.GetValueOrDefault(component) == Geography.Former);
                        if (holder is null) { reason = Boundary; return []; }
                        var row = holder.Get(target, when)!.Rows[component];
                        if (row is null) { reason = Duplicate; return []; }
                        if (holder != current) files.Add(holder.Source.FileName);
                        values.Add(row);
                    }
                    return values;
                }
            }

            if (!slice.Rows.TryGetValue(unit, out var found)) continue;
            if (found is null) { reason = Duplicate; return []; }
            if (index != current) files.Add(index.Source.FileName);
            return [found];
        }
        reason = !available && lag > 0 ? $"Thiếu kỳ báo cáo Quý {when.Quarter} năm {when.Year}" : Missing;
        return [];
    }
}
