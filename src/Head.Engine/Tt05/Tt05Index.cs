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
        internal bool Old;
        internal bool Unknown;
    }

    internal Tt05Source Source { get; }

    internal Tt05Index(Tt05Source source)
    {
        Source = source;
        foreach (var sheet in source.Workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
        foreach (var block in sheet.Blocks)
        {
            if (block.Period is not { } period) continue;
            var k = (sheet.Name, period);
            if (!slices.TryGetValue(k, out var slice)) slices[k] = slice = new Slice();
            foreach (var (key, row) in Tt05Units.Entries(block))
            {
                var normalized = Normalize(key);
                if (!slice.Rows.TryAdd(normalized, row)) slice.Rows[normalized] = null;
                if (key.Facility is not null) continue;
                if (!Tt05Units.IsProvince(row.Name)) slice.Unknown = true;
                if (Tt05Units.IsFormerProvince(row.Name)) slice.Old = true;
            }
            // Ưu tiên danh sách đầy đủ, nếu không dùng mốc chuyển địa giới quý III năm 2025.
            var count = slice.Rows.Keys.Count(u => u.Facility is null);
            slice.Old |= count != 34 && period.CompareTo(new(2025, 3)) < 0;
        }
    }

    internal Slice? Get(string sheet, Tt05Period period) => slices.GetValueOrDefault((sheet, period));

    internal const string Duplicate = "trùng tên", Boundary = "khác địa giới", Missing = "thiếu đơn vị";

    internal static IReadOnlyList<Tt05Row> Lookup(Tt05Index current, IReadOnlyList<Tt05Index> others,
        string sheet, Tt05Period period, Tt05UnitKey key, string target, int lag, ISet<string> files, out string? reason)
    {
        var own = current.Get(sheet, period)!;
        var unit = Normalize(key);
        reason = null;
        if (own.Rows[unit] is null) { reason = Duplicate; return []; }
        var when = period.Back(lag);
        var available = false;
        foreach (var index in others.Prepend(current))
        {
            if (lag == 0 && index != current) break;
            if (index.Get(target, when) is not { } slice) continue;
            available = true;
            if (lag > 0 && (slice.Unknown || own.Unknown))
            {
                reason = Boundary;
                return [];
            }

            if (lag > 0 && slice.Old != own.Old)
            {
                if (own.Old || Tt05Units.CurrentProvince(key.Province) is not { } province)
                {
                    reason = Boundary;
                    return [];
                }

                var parts = Parts[province.Code];
                if (parts.Length > 1)
                {
                    if (unit.Facility is not null) { reason = Boundary; return []; }
                    var values = new List<Tt05Row>();
                    foreach (var part in parts)
                    {
                        var component = new Tt05UnitKey(part, null);
                        var holder = others.Prepend(current).FirstOrDefault(i =>
                            i.Get(target, when) is { Old: true, Unknown: false } s && s.Rows.ContainsKey(component));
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
