namespace Head.Engine.Tt05;

/// <summary>Một tệp TT05 đã nạp, theo thứ tự nạp (<see cref="Id"/> tăng dần).</summary>
public sealed record Tt05Source(long Id, string FileName, Tt05Workbook Workbook);

/// <summary>
/// Cùng đơn vị, cùng kỳ có ở nhiều tệp (ví dụ nạp lại sau khi tỉnh sửa số). Số của tệp nạp sau được dùng (CH-T7).
/// <see cref="SameValues"/>: mọi tệp có cùng số ở mọi biểu.
/// </summary>
public sealed record Tt05Conflict(string Period, string Unit, IReadOnlyList<string> Files, string UsedFile, bool SameValues);

/// <summary>
/// Gộp các tệp TT05 đang dùng thành một bộ số liệu theo (biểu, kỳ, đơn vị): cùng đơn vị, cùng kỳ ở nhiều tệp thì lấy tệp nạp
/// sau và ghi vào <see cref="Conflicts"/>. Chỉ lấy kỳ có nhãn hợp lệ và biểu đọc được. Đơn vị là dòng tỉnh hoặc cơ sở, gọi theo
/// tên như trong tệp (đã áp dụng ghép cơ sở nếu có).
/// </summary>
public sealed class Tt05Combined
{
    private readonly Dictionary<(string Sheet, Tt05Period Period, Tt05UnitKey Unit), (Tt05Row? Row, long Source)> rows;

    private Tt05Combined(
        Dictionary<(string, Tt05Period, Tt05UnitKey), (Tt05Row?, long)> rows,
        IReadOnlyList<Tt05Period> periods,
        IReadOnlyList<string> provinces,
        IReadOnlyDictionary<string, IReadOnlyList<string>> facilities,
        IReadOnlyList<Tt05Conflict> conflicts)
    {
        this.rows = rows;
        Periods = periods;
        Provinces = provinces;
        Facilities = facilities;
        Conflicts = conflicts;
    }

    /// <summary>Các kỳ có số liệu, theo thời gian.</summary>
    public IReadOnlyList<Tt05Period> Periods { get; }

    /// <summary>Các tỉnh (và đơn vị cấp trên cùng không phải tên tỉnh), theo thứ tự gặp đầu tiên.</summary>
    public IReadOnlyList<string> Provinces { get; }

    /// <summary>Cơ sở theo tỉnh, theo thứ tự gặp đầu tiên.</summary>
    public IReadOnlyDictionary<string, IReadOnlyList<string>> Facilities { get; }

    public IReadOnlyList<Tt05Conflict> Conflicts { get; }

    /// <summary>Dòng số liệu của đơn vị ở một biểu, một kỳ; không có thì null.</summary>
    public Tt05Row? Row(string sheet, Tt05Period period, string unit) =>
        Row(sheet, period, new Tt05UnitKey(unit, null));

    public Tt05Row? Row(string sheet, Tt05Period period, Tt05UnitKey unit) =>
        rows.TryGetValue((sheet, period, unit), out var r) ? r.Row : null;

    /// <summary>Giá trị một ô; trống hoặc không có thì null.</summary>
    public double? Value(string sheet, Tt05Period period, string unit, int col) => Row(sheet, period, unit)?.Numbers[col];

    public static Tt05Combined Combine(IReadOnlyList<Tt05Source> sources)
    {
        var rows = new Dictionary<(string, Tt05Period, Tt05UnitKey), (Tt05Row?, long)>();
        var versionsBySource = new Dictionary<(long, string, Tt05Period, Tt05UnitKey), Tt05Row?>();
        var periods = new SortedSet<Tt05Period>();
        var provinces = new List<string>();
        var facilities = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        var holders = new Dictionary<(Tt05Period, Tt05UnitKey), List<long>>();
        var names = sources.ToDictionary(s => s.Id, s => s.FileName);

        foreach (var source in sources.OrderBy(s => s.Id))
        {
            var seenHere = new HashSet<(Tt05Period, Tt05UnitKey)>();
            foreach (var sheet in source.Workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
            {
                foreach (var block in sheet.Blocks)
                {
                    if (block.Period is not { } period)
                    {
                        continue;
                    }

                    periods.Add(period);
                    foreach (var group in Tt05Units.Group(block))
                    {
                        var province = group.Province.Name;
                        if (!facilities.ContainsKey(province))
                        {
                            provinces.Add(province);
                            facilities[province] = [];
                        }

                        Put(sheet.Name, period, new(province, null), group.Province);
                        foreach (var f in group.Facilities)
                        {
                            if (!facilities[province].Contains(f.Name, StringComparer.Ordinal))
                            {
                                facilities[province].Add(f.Name);
                            }

                            Put(sheet.Name, period, new(province, f.Name), f);
                        }
                    }
                }
            }

            void Put(string sheet, Tt05Period period, Tt05UnitKey key, Tt05Row row)
            {
                var k = (sheet, period, key);
                rows[k] = (rows.TryGetValue(k, out var prev) && prev.Item2 == source.Id ? null : row, source.Id);
                versionsBySource[(source.Id, sheet, period, key)] = rows[k].Item1;
                if (seenHere.Add((period, key)))
                {
                    if (!holders.TryGetValue((period, key), out var list))
                    {
                        holders[(period, key)] = list = [];
                    }

                    list.Add(source.Id);
                }
            }
        }

        var conflicts = new List<Tt05Conflict>();
        foreach (var ((period, unit), ids) in holders.Where(h => h.Value.Count > 1).OrderBy(h => h.Key.Item1).ThenBy(h => h.Key.Item2.Display, StringComparer.Ordinal))
        {
            var bySource = sources.Where(s => ids.Contains(s.Id)).ToList();
            var same = true;
            foreach (var sheet in Tt05Catalog.Default.Sheets)
            {
                var versions = bySource
                    .Select(s => versionsBySource.GetValueOrDefault((s.Id, sheet.Name, period, unit)))
                    .ToList();
                if (versions.All(v => v is null))
                {
                    continue;
                }

                if (versions.Any(v => v is null) || versions.Skip(1).Any(v => !SameRow(v!, versions[0]!)))
                {
                    same = false;
                    break;
                }
            }

            conflicts.Add(new Tt05Conflict(period.Label, unit.Display, ids.Select(i => names[i]).ToList(), names[ids[^1]], same));
        }

        return new Tt05Combined(
            rows,
            [.. periods],
            provinces,
            facilities.ToDictionary(p => p.Key, p => (IReadOnlyList<string>)p.Value, StringComparer.Ordinal),
            conflicts);
    }

    internal static bool SameRow(Tt05Row a, Tt05Row b)
    {
        if (a.Numbers.Length != b.Numbers.Length)
        {
            return false;
        }

        for (var c = Tt05Catalog.FirstValueCol; c < a.Numbers.Length; c++)
        {
            if (a.Numbers[c] != b.Numbers[c] || a.Text(c) != b.Text(c))
            {
                return false;
            }
        }

        return true;
    }
}
