namespace Head.Engine.Tt05;

/// <summary>Phát hiện "Cần sửa" liên quan đến một số trên màn hình, đủ để mở đúng dòng ở tab Kiểm tra số liệu.</summary>
/// <param name="Count">Tổng số phát hiện liên quan; các trường khác là của phát hiện đầu tiên.</param>
public sealed record Tt05Flag(long File, string Code, string Sheet, string Period, string Unit, int Count);

/// <summary>Một phát hiện của số đang được dùng, nhóm "Cần sửa" hoặc "Nên xem lại".</summary>
/// <param name="Name">Tên dễ đọc của quy tắc.</param>
/// <param name="Sheet">Biểu có phát hiện; "*" là mọi biểu.</param>
/// <param name="Unit">Tên cơ sở; phát hiện trên số của cả tỉnh thì null.</param>
/// <param name="Detail">Chi tiết ở ô đầu tiên.</param>
/// <param name="Cells">Số ô có cùng phát hiện.</param>
public sealed record Tt05Issue(string Code, bool Fix, string Name, string Sheet, Tt05Span Span, string? Unit, string Detail, int Cells)
{
    public string PeriodText => Span.Single ? Tt05RegionFigures.Quarters([Span.End]) : $"năm {Span.Year}";
}

/// <summary>
/// Tra phát hiện nhóm "Cần sửa" theo ô số liệu. Chỉ tính phát hiện của tệp đang được dùng số (tệp nạp sau thắng). Phát hiện không
/// ẩn số và không đổi phép tính.
/// </summary>
public sealed class Tt05Flags
{
    private sealed record Entry(long File, string Code, string Sheet, string Unit, HashSet<int>? Columns);

    private readonly Dictionary<(Tt05Period, Tt05UnitKey), List<Entry>> map = [];
    private readonly Dictionary<string, List<(Tt05UnitKey Unit, Tt05Issue Issue)>> issues = new(StringComparer.Ordinal);

    public Tt05Flags(IReadOnlyList<Tt05Source> sources, Tt05Series series, IEnumerable<(long File, IReadOnlyList<Tt05Finding> Findings)> reports)
    {
        var groups = Tt05RuleSet.Default.Rules.Where(r => r.Explanation.Group is "fix" or "review").ToDictionary(r => r.Code, r => r.Explanation, StringComparer.Ordinal);
        var seen = new HashSet<(string, string?, string, Tt05Period, Tt05UnitKey)>();
        foreach (var (id, findings) in reports)
        {
            var source = sources.Single(s => s.Id == id);
            var units = new Dictionary<string, Tt05UnitKey>(StringComparer.Ordinal);
            foreach (var key in source.Workbook.Sheets.SelectMany(s => s.Blocks).SelectMany(Tt05Units.Entries).Select(e => e.Key))
                units.TryAdd(key.Display, Tt05Index.Normalize(key));
            foreach (var f in findings.Where(f => groups.ContainsKey(f.Code)))
            {
                if (f.Unit is null || !units.TryGetValue(f.Unit, out var unit)) continue;
                var span = f.AnnualYear is { } year ? Tt05Span.FromStart(year, 4)
                    : Tt05Period.Parse(f.Period) is { } q ? Tt05Span.OfQuarter(q.Year, q.Quarter) : (Tt05Span?)null;
                if (span is not { } range) continue;
                var period = f.SourcePeriod ?? range.End;
                var sheet = source.Workbook.Sheet(f.Sheet);
                if (sheet is not null && series.Holder(f.Sheet, period, unit) != id) continue;
                var (fix, name) = (groups[f.Code].Group == "fix", f.Part ?? groups[f.Code].Name);
                // Phát hiện chung cho mọi biểu có thể lặp ở hai tệp cùng quý: đếm một lần.
                if (seen.Add((f.Code, f.Part, f.Sheet, period, unit)))
                {
                    if (!issues.TryGetValue(unit.Province, out var own)) issues[unit.Province] = own = [];
                    own.Add((unit, new(f.Code, fix, name, f.Sheet, range, unit.Facility, f.Details.FirstOrDefault() ?? "", Math.Max(1, f.Cells.Count))));
                }

                if (!fix) continue;
                var columns = sheet is null || f.Cells.Count == 0 ? null : f.Cells.Select(c => Column(sheet, c)).ToHashSet();
                if (!map.TryGetValue((period, unit), out var list)) map[(period, unit)] = list = [];
                list.Add(new(id, f.Code, f.Sheet, f.Unit, columns));
            }
        }
    }

    /// <summary>Phát hiện chạm vào các cột này, ở những đơn vị và quý này; quy tắc người dùng tắt thì bỏ qua.</summary>
    public Tt05Flag? Find(IEnumerable<string> columns, IEnumerable<Tt05UnitKey> units, IEnumerable<Tt05Period> periods, IReadOnlySet<string> hidden)
    {
        if (map.Count == 0) return null;
        var wanted = columns.Select(Tt05Catalog.Default.Column).ToList();
        Tt05Flag? first = null;
        var count = 0;
        foreach (var unit in units)
        foreach (var key in Tt05Index.Components(unit.Province).Prepend(Tt05Index.Province(unit.Province)).Distinct(StringComparer.Ordinal))
        foreach (var period in periods)
        {
            if (!map.TryGetValue((period, new(key, unit.Facility)), out var list)) continue;
            foreach (var e in list.Where(e => !hidden.Contains(e.Code) && wanted.Any(c => Touches(e, c.Sheet, c.Col))))
            {
                count++;
                first ??= new(e.File, e.Code, e.Sheet, period.Label, e.Unit, 0);
            }
        }

        return first is null ? null : first with { Count = count };
    }

    /// <summary>Đếm phát hiện ở các ô đã dùng, mỗi phát hiện một lần dù nhiều số cùng dùng ô đó.</summary>
    public Tt05Flag? Count(IEnumerable<(string Column, Tt05Period Period, Tt05UnitKey Unit)> cells, IReadOnlySet<string> hidden)
    {
        var seen = new HashSet<Entry>(ReferenceEqualityComparer.Instance);
        Tt05Flag? first = null;
        foreach (var group in cells.Distinct().GroupBy(c => (c.Period, c.Unit)))
        {
            var wanted = group.Select(c => Tt05Catalog.Default.Column(c.Column)).ToList();
            foreach (var key in Tt05Index.Components(group.Key.Unit.Province).Prepend(Tt05Index.Province(group.Key.Unit.Province)).Distinct(StringComparer.Ordinal))
            foreach (var e in map.GetValueOrDefault((group.Key.Period, new(key, group.Key.Unit.Facility))) ?? [])
            {
                if (hidden.Contains(e.Code) || !wanted.Any(c => Touches(e, c.Sheet, c.Col)) || !seen.Add(e)) continue;
                first ??= new(e.File, e.Code, e.Sheet, group.Key.Period.Label, e.Unit, 0);
            }
        }

        return first is null ? null : first with { Count = seen.Count };
    }

    /// <summary>
    /// Phát hiện của một tỉnh theo địa giới hiện nay, gồm cả các tỉnh trước sáp nhập, ở những quý này. <paramref name="facilities"/>: lấy
    /// phát hiện ở từng cơ sở thay cho phát hiện trên số của cả tỉnh.
    /// </summary>
    public IReadOnlyList<Tt05Issue> Issues(string province, bool facilities, IEnumerable<Tt05Period> periods, IReadOnlySet<string> hidden)
    {
        var wanted = periods.ToHashSet();
        return [.. Tt05Index.Components(province).Prepend(Tt05Index.Province(province)).Distinct(StringComparer.Ordinal)
            .SelectMany(key => issues.GetValueOrDefault(key) ?? [])
            .Where(x => x.Unit.Facility is not null == facilities && x.Issue.Span.Quarters.All(wanted.Contains) && !hidden.Contains(x.Issue.Code)).Select(x => x.Issue)];
    }

    private static bool Touches(Entry e, string sheet, int col) => e.Columns is null ? e.Sheet == "*" || e.Sheet == sheet : e.Sheet == sheet && e.Columns.Contains(col);

    private static int Column(Tt05Sheet sheet, string cell)
    {
        var col = 0;
        foreach (var c in cell.TakeWhile(char.IsAsciiLetterUpper)) col = (col * 26) + (c - 'A' + 1);
        var at = Array.IndexOf(sheet.FileColumns, col);
        return at > 0 ? at : col;
    }
}
