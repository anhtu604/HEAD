using Head.Domain.Tables;
using Head.Engine.Text;

namespace Head.Engine.Columns;

public sealed record ColumnAssignment(string Column, string Field);

public static class ManualColumns
{
    public static IReadOnlyDictionary<string, string[]> Names { get; } = ColumnMap.Fields.Concat(
    [
        ("arvEnd", ColumnMap.ArvEndNames),
        ("provinceDx", ColumnMap.ProvinceDxNames),
        ("dataEntryDate", ColumnMap.DataEntryDateNames),
        ("recentTestDate", ColumnMap.RecentTestDateNames),
        ("screeningFacility", ColumnMap.ScreeningFacilityNames),
        ("screeningProvince", ColumnMap.ProvinceXnslNames),
        ("provinceNlm", ColumnMap.ProvinceNlmNames),
        ("districtScreening", ColumnMap.DistrictScreeningNames),
        ("provinceXnslCode", ColumnMap.ProvinceXnslCodeNames),
        ("provinceDxCode", ColumnMap.ProvinceDxCodeNames),
    ]).ToDictionary(f => f.Item1, f => f.Item2, StringComparer.Ordinal);

    public static string Detected(ColumnMap map, string field) => map[field == "screeningProvince" ? "provinceXnsl" : field];

    public static ImportedTable Apply(ImportedTable table, IReadOnlyList<ColumnAssignment> manual)
    {
        if (manual.Count == 0)
        {
            return table;
        }

        var columns = table.Columns.ToArray();
        var indices = columns.Select((name, index) => (name, index)).ToDictionary(x => x.name, x => x.index);
        var assigned = new Dictionary<int, string>();
        foreach (var group in manual.GroupBy(x => x.Field))
        {
            var names = Names[group.Key];
            foreach (var (entry, i) in group.Select((entry, i) => (entry, i)))
            {
                assigned.Add(indices[entry.Column], names[i]);
            }
        }

        var used = columns.Select(TextNormalizer.HeaderKey).Concat(assigned.Values.Select(TextNormalizer.HeaderKey)).ToHashSet();
        var replaced = assigned.Values.Select(TextNormalizer.HeaderKey).ToHashSet();
        if (manual.Any(m => m.Field == "arvEnd"))
        {
            replaced.UnionWith(ColumnMap.ArvEndNames.Select(TextNormalizer.HeaderKey));
        }
        var automatic = ColumnMap.Detect(table.Columns);
        foreach (var field in manual.Select(m => m.Field).Distinct().Where(f => f != "arvEnd"))
        {
            var old = Detected(automatic, field);
            if (old.Length != 0)
            {
                replaced.Add(TextNormalizer.HeaderKey(old));
            }
        }

        for (var i = 0; i < columns.Length; i++)
        {
            if (assigned.TryGetValue(i, out var name))
            {
                columns[i] = name;
            }
            else if (replaced.Contains(TextNormalizer.HeaderKey(columns[i])))
            {
                var original = columns[i];
                var renamed = original + " (gốc)";
                for (var suffix = 2; !used.Add(TextNormalizer.HeaderKey(renamed)); suffix++)
                {
                    renamed = original + $" (gốc {suffix})";
                }

                columns[i] = renamed;
            }
        }

        return table with { Columns = columns };
    }
}
