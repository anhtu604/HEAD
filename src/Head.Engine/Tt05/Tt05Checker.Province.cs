using Head.Engine.Text;

namespace Head.Engine.Tt05;

public static partial class Tt05Checker
{
    private static void ProvinceChecks(Tt05Index current, IReadOnlyList<Tt05Index> others, Collector output, Tt05External external)
    {
        if (current.Source.Workbook.Commune is not null) return;
        var files = others.Prepend(current).OrderByDescending(i => i.Source.Id).ToArray();
        foreach (var (code, name) in new[] { ("B7-05", "Bảng 7"), ("B9-02", "Bảng 9") })
        {
            if (!output.Coverage.ContainsKey(code)) continue;
            if (current.Source.Workbook.Sheet(name) is not { Status: Tt05SheetStatus.Ok } sheet)
            {
                output.Skip(code, "thiếu biểu hoặc sai tiêu đề");
                continue;
            }

            var years = from block in sheet.Blocks
                        where block.Period.HasValue
                        from item in Tt05Units.Group(block)
                        let province = Tt05Units.CurrentProvince(item.Province.Name)
                        where province is not null
                        select (province!.Name, block.Period!.Value.Year);
            foreach (var (province, year) in years.Distinct())
            {
                var unit = new Tt05UnitKey(TextNormalizer.StripProvincePrefix(province), null);
                double tested = 0, positive = 0;
                var used = new List<Tt05Row>();
                var missing = new List<string>();
                var sources = new HashSet<string>(StringComparer.Ordinal);
                (Tt05Period Period, Tt05Row Row, bool Here)? anchor = null;
                foreach (var period in Tt05Span.FromStart(year, 4).Quarters)
                {
                    var lookup = Tt05Series.Find(files, name, period, unit);
                    var q = Tt05RegionFigures.Quarters([period]);
                    if (lookup.Rows is not { } rows || lookup.BoundaryUnclear)
                    {
                        var reason = lookup.BoundaryUnclear ? "chưa rõ địa giới trước hay sau sáp nhập" : lookup.Reason ?? "thiếu số";
                        if (code == "B7-05") missing.Add($"{q}: {reason}");
                        else if (current.Get(name, period) is not null) output.Skip(code, $"{q}: {reason}");
                        continue;
                    }

                    Tt05Index Owner(Tt05Row row) => files.First(i => ReferenceEquals(
                        i.Get(name, period)?.Rows.GetValueOrDefault(new(Tt05Index.Province(row.Name), null)), row));
                    var first = rows[0];
                    var here = Owner(first) == current;
                    if (code == "B7-05")
                    {
                        // Một phát hiện năm thuộc tệp giữ quý mới nhất, kể cả khi quý ấy thiếu ô.
                        anchor = (period, first, here);
                        if (rows.Any(r => r.Numbers[3] is null || r.Numbers[5] is null))
                        {
                            missing.Add($"{q}: thiếu số cột 3 hoặc 5");
                            continue;
                        }
                        tested += rows.Sum(r => r.Numbers[3]!.Value);
                        positive += rows.Sum(r => r.Numbers[5]!.Value);
                        used.AddRange(rows);
                        foreach (var row in rows) sources.Add(Owner(row).Source.FileName);
                        continue;
                    }

                    if (!here) continue;
                    if (rows.Any(r => r.Numbers[4] is null)) { output.Skip(code, Blank); continue; }
                    var population = external("population", unit, period);
                    if (population.Value is not > 0) { output.Skip(code, "Chưa có dân số của tỉnh"); continue; }
                    var people = population.Value.Value;
                    if (people < 20) { output.Skip(code, Small); continue; }
                    output.Ran(code);
                    var visits = rows.Sum(r => r.Numbers[4]!.Value);
                    if (visits > 3 * people)
                        output.Add(code, name, period.Label, new(first.Name, null), sheet.Address(4, first.Row),
                            $"{N(visits)} lượt, dân số {unit.Province} là {N(people)} người. {population.Note}",
                            rows.Select(r => Owner(r).Source.FileName),
                            pair: words => new Tt05Pair(">", visits, 3 * people, words.Must, () => ([.. rows.Select(r => CellOf(files, current, r, 4))], []))
                            {
                                Say = $"Gấp {Tt05Pair.Number(visits / people)} lần dân số.", RightName = "3 lần dân số tỉnh",
                                Source = $"Dân số {unit.Province}: {Tt05Pair.Number(people)} người. {population.Note}",
                            });
                }

                if (code != "B7-05") continue;
                foreach (var reason in missing) output.Skip(code, reason);
                if (anchor is not { Here: true } last) continue;
                if (tested < 20) { output.Skip(code, Small); continue; }
                output.Ran(code);
                if (positive * 50 >= tested)
                    output.Add(code, name, $"Năm {year}", new(last.Row.Name, null), sheet.Address(5, last.Row.Row),
                        $"{N(positive)}/{N(tested)} trẻ dương tính PCR lần 1." +
                        (missing.Count == 0 ? "" : " Bỏ qua " + string.Join("; ", missing)), sources, year, last.Period,
                        pair: words => new Tt05Pair("≥", 100 * positive / tested, 2, words.Must, () => (
                            [.. used.Select(r => CellOf(files, current, r, 5))], [.. used.Select(r => CellOf(files, current, r, 3))]))
                        {
                            Percent = true, Say = $"{Tt05Pair.Number(positive)} trong {Tt05Pair.Number(tested)} trẻ có PCR lần 1 dương tính.",
                            LeftName = "Tỷ lệ trong tệp", RightName = "Mức theo dõi",
                        });
            }
        }
    }
}
