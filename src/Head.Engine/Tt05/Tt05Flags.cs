namespace Head.Engine.Tt05;

/// <summary>Phát hiện "Cần sửa" liên quan đến một số trên màn hình, đủ để mở đúng dòng ở tab Kiểm tra số liệu.</summary>
/// <param name="Count">Tổng số phát hiện liên quan; các trường khác là của phát hiện đầu tiên.</param>
public sealed record Tt05Flag(long File, string Code, string Sheet, string Period, string Unit, int Count);

/// <summary>
/// Tra phát hiện nhóm "Cần sửa" theo ô số liệu. Chỉ tính phát hiện của tệp đang được dùng số (tệp nạp sau thắng). Phát hiện không
/// ẩn số và không đổi phép tính.
/// </summary>
public sealed class Tt05Flags
{
    private sealed record Entry(long File, string Code, string Sheet, string Unit, HashSet<int>? Columns);

    private readonly Dictionary<(Tt05Period, Tt05UnitKey), List<Entry>> map = [];

    public Tt05Flags(IReadOnlyList<Tt05Source> sources, Tt05Series series, IEnumerable<(long File, IReadOnlyList<Tt05Finding> Findings)> reports)
    {
        var groups = Tt05RuleSet.Default.Rules.Where(r => r.Explanation.Group == "fix").Select(r => r.Code).ToHashSet(StringComparer.Ordinal);
        foreach (var (id, findings) in reports)
        {
            var source = sources.Single(s => s.Id == id);
            var units = new Dictionary<string, Tt05UnitKey>(StringComparer.Ordinal);
            foreach (var key in source.Workbook.Sheets.SelectMany(s => s.Blocks).SelectMany(Tt05Units.Entries).Select(e => e.Key))
                units.TryAdd(key.Display, Tt05Index.Normalize(key));
            foreach (var f in findings.Where(f => groups.Contains(f.Code)))
            {
                if (f.Unit is null || !units.TryGetValue(f.Unit, out var unit) || Tt05Period.Parse(f.Period) is not { } period) continue;
                var sheet = source.Workbook.Sheet(f.Sheet);
                if (sheet is not null && series.Holder(f.Sheet, period, unit) != id) continue;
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
            foreach (var e in list.Where(e => !hidden.Contains(e.Code) && wanted.Any(c => e.Columns is null ? e.Sheet == "*" || e.Sheet == c.Sheet : e.Sheet == c.Sheet && e.Columns.Contains(c.Col))))
            {
                count++;
                first ??= new(e.File, e.Code, e.Sheet, period.Label, e.Unit, 0);
            }
        }

        return first is null ? null : first with { Count = count };
    }

    private static int Column(Tt05Sheet sheet, string cell)
    {
        var col = 0;
        foreach (var c in cell.TakeWhile(char.IsAsciiLetterUpper)) col = (col * 26) + (c - 'A' + 1);
        var at = Array.IndexOf(sheet.FileColumns, col);
        return at > 0 ? at : col;
    }
}
