using Head.Engine.Geo;
using Head.Engine.Text;

namespace Head.Engine.Tt05;

/// <summary>Một tỉnh trong một khối kỳ và các cơ sở liệt kê ngay sau nó (tệp "liệt kê"; tệp thường thì không có cơ sở).</summary>
public sealed record Tt05ProvinceRows(Tt05Row Province, IReadOnlyList<Tt05Row> Facilities);

/// <summary>
/// Hai cơ sở có số liệu giống hệt nhau ở mọi biểu trong cùng kỳ (S-05), thường là một cơ sở mang tên cũ và tên mới sau sáp nhập.
/// HEAD gợi ý ghép <see cref="OldName"/> vào <see cref="NewName"/>; người dùng tuyến Tỉnh xác nhận (QĐ-T12).
/// </summary>
public sealed record Tt05FacilityMerge(string Province, string OldName, string NewName);

/// <summary>
/// Cấu trúc đơn vị của tệp TT05: dòng nào là tỉnh, dòng nào là cơ sở. Dòng có tên trùng một tỉnh trong danh mục hành chính là
/// dòng tỉnh; các dòng sau nó (đến tỉnh kế tiếp) là cơ sở của tỉnh đó. Tệp "theo biểu" cấp tỉnh, Viện, TW chỉ có dòng tỉnh.
/// </summary>
public readonly record struct Tt05UnitKey(string Province, string? Facility)
{
    public string Display => Facility is null ? Province : $"{Facility} ({Province})";
}

public static class Tt05Units
{
    /// <summary>Khóa tên tỉnh (bỏ dấu, tiền tố, dấu câu) → tỉnh hiện nay. Gồm 34 tỉnh sau sáp nhập 2025 và 63 tỉnh trước đó.</summary>
    private static readonly Lazy<Dictionary<string, CatalogProvince>> ProvinceKeys = new(() =>
    {
        var catalog = AreaCatalog.Default;
        var keys = new Dictionary<string, CatalogProvince>(StringComparer.Ordinal);
        foreach (var (name, code) in catalog.FormerProvinces)
        {
            keys.TryAdd(TextNormalizer.HeaderKey(name), catalog.FindProvince(code)!);
        }

        // Tên cũ đầy đủ mà danh mục khu vực ghi gọn.
        if (catalog.FormerProvinces.TryGetValue("Huế", out var hue))
        {
            keys.TryAdd(TextNormalizer.HeaderKey("Thừa Thiên Huế"), catalog.FindProvince(hue)!);
        }

        foreach (var p in catalog.Provinces)
        {
            keys[TextNormalizer.HeaderKey(p.Name)] = p;
        }

        return keys;
    });

    /// <summary>Tên đơn vị là tên một tỉnh, hiện nay hoặc trước sáp nhập 2025 (tệp TT05 cũ ghi tên tỉnh cũ).</summary>
    public static bool Invalid(string name) => string.IsNullOrWhiteSpace(name) || name.All(c => char.IsDigit(c) || char.IsWhiteSpace(c));

    public static IEnumerable<(Tt05UnitKey Key, Tt05Row Row)> Entries(Tt05Block block)
    {
        foreach (var group in Group(block))
        {
            yield return (new(group.Province.Name, null), group.Province);
            foreach (var row in group.Facilities)
            {
                yield return (new(group.Province.Name, row.Name), row);
            }
        }
    }

    public static bool IsProvince(string name) => ProvinceKeys.Value.ContainsKey(TextNormalizer.HeaderKey(name));

    /// <summary>Tỉnh hiện nay của một tên tỉnh (cũ hoặc mới); không phải tên tỉnh thì null. Dùng để gộp theo khu vực sau sáp nhập.</summary>
    public static CatalogProvince? CurrentProvince(string name) => ProvinceKeys.Value.GetValueOrDefault(TextNormalizer.HeaderKey(name));

    /// <summary>Tên là tên tỉnh trước sáp nhập 2025, không còn là tên tỉnh hiện nay.</summary>
    public static bool IsFormerProvince(string name) =>
        CurrentProvince(name) is { } p && TextNormalizer.HeaderKey(p.Name) != TextNormalizer.HeaderKey(name);

    /// <summary>
    /// Chia các dòng của một khối kỳ theo tỉnh. Khối không có dòng nào là tên tỉnh (tệp của một đơn vị lạ) thì mỗi dòng là một
    /// đơn vị cấp trên cùng. Dòng cơ sở đứng trước tỉnh đầu tiên cũng là đơn vị cấp trên cùng. Tệp xã: xem <see cref="Tt05Communes"/>.
    /// </summary>
    public static IReadOnlyList<Tt05ProvinceRows> Group(Tt05Block block)
    {
        if (block.Commune is not null) return Tt05Communes.Group(block);
        var result = new List<Tt05ProvinceRows>();
        Tt05Row? province = null;
        var facilities = new List<Tt05Row>();
        foreach (var row in block.Rows)
        {
            if (Invalid(row.Name)) continue;
            if (IsProvince(row.Name))
            {
                Flush();
                province = row;
            }
            else if (province is null)
            {
                result.Add(new Tt05ProvinceRows(row, []));
            }
            else
            {
                facilities.Add(row);
            }
        }

        Flush();
        return result;

        void Flush()
        {
            if (province is not null)
            {
                result.Add(new Tt05ProvinceRows(province, facilities));
            }

            province = null;
            facilities = [];
        }
    }

    /// <summary>Tệp có dòng cơ sở (tệp "liệt kê").</summary>
    public static bool HasFacilities(Tt05Workbook workbook) =>
        workbook.Sheets.SelectMany(s => s.Blocks).Any(b => Group(b).Any(g => g.Facilities.Count > 0));

    /// <summary>
    /// Các cặp cơ sở có số liệu giống hệt (S-05): trong cùng tỉnh, cùng kỳ, hai cơ sở khác tên có cùng số liệu ở mọi biểu đọc
    /// được, và có ít nhất một số khác 0. Theo thứ tự kỳ trong tệp rồi thứ tự dòng.
    /// </summary>
    public static IReadOnlyList<(string Label, string Province, string First, string Second)> SuggestMergePairs(Tt05Workbook workbook, Action? compared = null)
    {
        var result = new List<(string, string, string, string)>();
        foreach (var (label, provinces) in FacilityFingerprints(workbook))
        {
            var quarterly = Tt05Period.Parse(label) is not null;
            foreach (var (province, facs) in provinces)
            {
                for (var i = 0; i < facs.Count; i++)
                {
                    for (var j = i + 1; j < facs.Count; j++)
                    {
                        if (quarterly) compared?.Invoke();
                        if (facs[i].Nonzero && facs[i].Name != facs[j].Name && facs[i].Fingerprint == facs[j].Fingerprint)
                        {
                            result.Add((label, province, facs[i].Name, facs[j].Name));
                        }
                    }
                }
            }
        }

        return result;
    }

    /// <summary>
    /// Gợi ý ghép cơ sở từ các cặp S-05. Tên chỉ xuất hiện ở kỳ sớm hơn là tên cũ; không phân biệt được thì tên đứng sau là
    /// tên cũ (HIV-INFO liệt kê cơ sở theo tên hiện hành trước).
    /// </summary>
    public static IReadOnlyList<Tt05FacilityMerge> SuggestMerges(Tt05Workbook workbook)
    {
        var lastSeen = LastPeriodByName(workbook);
        var result = new List<Tt05FacilityMerge>();
        var seen = new HashSet<(string, string, string)>();
        foreach (var (_, province, a, b) in SuggestMergePairs(workbook))
        {
            var la = lastSeen.GetValueOrDefault((province, a));
            var lb = lastSeen.GetValueOrDefault((province, b));
            var (oldName, newName) = la is { } pa && lb is { } pb && pa.CompareTo(pb) < 0 ? (a, b) : (b, a);
            if (seen.Add((province, oldName, newName)))
            {
                result.Add(new Tt05FacilityMerge(province, oldName, newName));
            }
        }

        return result;
    }

    /// <summary>
    /// Áp dụng các cặp ghép đã xác nhận: đổi tên cũ thành tên mới trong tỉnh đó; trong cùng kỳ, hai dòng cùng tên mới có số liệu
    /// giống hệt thì bỏ dòng sau. Dòng cùng tên mà khác số thì giữ cả hai (S-03 sẽ báo).
    /// </summary>
    public static Tt05Workbook ApplyMerges(Tt05Workbook workbook, IReadOnlyCollection<Tt05FacilityMerge> merges)
    {
        if (merges.Count == 0)
        {
            return workbook;
        }

        var map = merges.GroupBy(m => TextNormalizer.ProvinceKey(m.Province))
            .ToDictionary(g => g.Key, g => g.GroupBy(m => m.OldName).Where(v => v.Count() == 1).ToDictionary(v => v.Key, v => v.Single().NewName, StringComparer.Ordinal), StringComparer.Ordinal);

        // Chỉ bỏ khi trùng kỳ, tỉnh, tên sau ghép và toàn bộ dữ liệu trên mọi biểu.
        var drop = new HashSet<(string, string, string)>();
        foreach (var (label, provinces) in FacilityFingerprints(workbook))
        {
            foreach (var (province, facs) in provinces)
            {
                if (!map.TryGetValue(TextNormalizer.ProvinceKey(province), out var names))
                {
                    continue;
                }

                var kept = new Dictionary<string, string>(StringComparer.Ordinal);
                foreach (var (name, fingerprint, _) in facs)
                {
                    var target = names.GetValueOrDefault(name, name);
                    if (kept.TryGetValue(target, out var other) && other == fingerprint)
                    {
                        drop.Add((label, province, name));
                    }
                    else
                    {
                        kept.TryAdd(target, fingerprint);
                    }
                }
            }
        }

        var sheets = workbook.Sheets.Select(sheet => sheet with
        {
            Blocks = sheet.Blocks.Select(block =>
            {
                var rows = new List<Tt05Row>();
                Dictionary<string, string>? names = null;
                string? province = null;
                foreach (var row in block.Rows)
                {
                    if (block.Commune is null ? IsProvince(row.Name) : Tt05Communes.Same(row.Name, block.Commune))
                    {
                        province = block.Commune ?? row.Name;
                        names = map.GetValueOrDefault(TextNormalizer.ProvinceKey(province));
                        rows.Add(row);
                        continue;
                    }

                    if (province is not null && drop.Contains((block.Period?.Label ?? block.Label, province, row.Name)))
                    {
                        continue;
                    }

                    rows.Add(names is not null && names.TryGetValue(row.Name, out var renamed) ? row with { Name = renamed } : row);
                }

                return block with { Rows = rows };
            }).ToList(),
        }).ToList();
        return workbook with { Sheets = sheets };
    }

    /// <summary>Vân tay theo kỳ, tỉnh và tên. Biểu thiếu dòng khác với dòng có số 0.</summary>
    private static IEnumerable<(string Label, IEnumerable<(string Province, List<(string Name, string Fingerprint, bool Nonzero)> Facilities)> Provinces)>
        FacilityFingerprints(Tt05Workbook workbook)
    {
        var rows = from sheet in workbook.Sheets where sheet.Status == Tt05SheetStatus.Ok
                   from block in sheet.Blocks
                   from item in Entries(block) where item.Key.Facility is not null
                   select (Label: block.Period?.Label ?? block.Label, Sheet: sheet.Name, item.Key, item.Row);
        foreach (var period in rows.GroupBy(x => x.Label))
        {
            yield return (period.Key, period.GroupBy(x => x.Key.Province).Select(province =>
            {
                var result = new List<(string, string, bool)>();
                foreach (var facility in province.GroupBy(x => x.Row.Name))
                {
                    // Không tự chọn dòng để bỏ khi tên lặp trong cùng biểu.
                    if (facility.GroupBy(x => x.Sheet).Any(g => g.Count() > 1)) continue;
                    var key = new System.Text.StringBuilder();
                    var nonzero = false;
                    foreach (var part in facility)
                    {
                        key.Append(part.Sheet).Append(':');
                        var row = part.Row;
                        for (var c = Tt05Catalog.FirstValueCol; c < row.Numbers.Length; c++)
                        {
                            var value = row.Numbers[c];
                            if (row.Text(c) is { } text) key.Append('s').Append(text.Length).Append(':').Append(text);
                            else key.Append(value?.ToString("R", System.Globalization.CultureInfo.InvariantCulture) ?? "_");
                            key.Append(',');
                            nonzero |= value is not null and not 0;
                        }
                    }
                    result.Add((facility.Key, key.ToString(), nonzero));
                }
                return (province.Key, result);
            }));
        }
    }

    private static Dictionary<(string, string), Tt05Period?> LastPeriodByName(Tt05Workbook workbook)
    {
        var last = new Dictionary<(string, string), Tt05Period?>();
        foreach (var block in workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok).SelectMany(s => s.Blocks))
        {
            foreach (var group in Group(block))
            {
                foreach (var f in group.Facilities)
                {
                    var key = (group.Province.Name, f.Name);
                    if (!last.TryGetValue(key, out var p) || (block.Period is { } q && (p is null || q.CompareTo(p.Value) > 0)))
                    {
                        last[key] = block.Period;
                    }
                }
            }
        }

        return last;
    }
}
