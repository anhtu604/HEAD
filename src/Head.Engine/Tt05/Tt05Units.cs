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
    public static bool IsProvince(string name) => ProvinceKeys.Value.ContainsKey(TextNormalizer.HeaderKey(name));

    /// <summary>Tỉnh hiện nay của một tên tỉnh (cũ hoặc mới); không phải tên tỉnh thì null. Dùng để gộp theo khu vực sau sáp nhập.</summary>
    public static CatalogProvince? CurrentProvince(string name) => ProvinceKeys.Value.GetValueOrDefault(TextNormalizer.HeaderKey(name));

    /// <summary>Tên là tên tỉnh trước sáp nhập 2025, không còn là tên tỉnh hiện nay.</summary>
    public static bool IsFormerProvince(string name) =>
        CurrentProvince(name) is { } p && TextNormalizer.HeaderKey(p.Name) != TextNormalizer.HeaderKey(name);

    /// <summary>
    /// Chia các dòng của một khối kỳ theo tỉnh. Khối không có dòng nào là tên tỉnh (tệp của một đơn vị lạ) thì mỗi dòng là một
    /// đơn vị cấp trên cùng. Dòng cơ sở đứng trước tỉnh đầu tiên cũng là đơn vị cấp trên cùng.
    /// </summary>
    public static IReadOnlyList<Tt05ProvinceRows> Group(Tt05Block block)
    {
        var result = new List<Tt05ProvinceRows>();
        Tt05Row? province = null;
        var facilities = new List<Tt05Row>();
        foreach (var row in block.Rows)
        {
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
    public static IReadOnlyList<(string Label, string Province, string First, string Second)> SuggestMergePairs(Tt05Workbook workbook)
    {
        var result = new List<(string, string, string, string)>();
        foreach (var (label, provinces) in FacilityFingerprints(workbook))
        {
            foreach (var (province, facs) in provinces)
            {
                for (var i = 0; i < facs.Count; i++)
                {
                    for (var j = i + 1; j < facs.Count; j++)
                    {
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
            .ToDictionary(g => g.Key, g => g.ToDictionary(m => m.OldName, m => m.NewName, StringComparer.Ordinal), StringComparer.Ordinal);

        // Dòng bỏ (theo nhãn kỳ, dòng tệp): xác định trên mọi biểu cùng lúc để biểu nào cũng bỏ cùng dòng.
        var drop = new HashSet<(string, string)>();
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
                        drop.Add((label, name));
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
                var dropped = new HashSet<string>(StringComparer.Ordinal);
                foreach (var row in block.Rows)
                {
                    if (IsProvince(row.Name))
                    {
                        names = map.GetValueOrDefault(TextNormalizer.ProvinceKey(row.Name));
                        rows.Add(row);
                        continue;
                    }

                    if (drop.Contains((block.Label, row.Name)) && dropped.Add(row.Name))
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

    /// <summary>
    /// Theo nhãn kỳ, theo tỉnh: các cơ sở theo thứ tự dòng, kèm chuỗi số liệu của mọi biểu đọc được (để so giống hệt) và cờ có
    /// số khác 0. Thứ tự cơ sở lấy theo biểu đọc được đầu tiên; các biểu của một tệp HIV-INFO có cùng danh sách dòng.
    /// </summary>
    private static List<(string Label, List<(string Province, List<(string Name, string Fingerprint, bool Nonzero)> Facilities)>)>
        FacilityFingerprints(Tt05Workbook workbook)
    {
        var byLabel = new Dictionary<string, List<(string Province, List<(string Name, System.Text.StringBuilder Key, bool Nonzero)> Facilities)>>(StringComparer.Ordinal);
        var order = new List<string>();
        foreach (var sheet in workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
        {
            foreach (var block in sheet.Blocks)
            {
                var groups = Group(block);
                if (!byLabel.TryGetValue(block.Label, out var list))
                {
                    list = groups.Select(g => (g.Province.Name, g.Facilities.Select(f => (f.Name, new System.Text.StringBuilder(), false)).ToList())).ToList();
                    byLabel[block.Label] = list;
                    order.Add(block.Label);
                }

                for (var g = 0; g < groups.Count && g < list.Count; g++)
                {
                    var facs = groups[g].Facilities;
                    for (var f = 0; f < facs.Count && f < list[g].Facilities.Count; f++)
                    {
                        var (name, key, nonzero) = list[g].Facilities[f];
                        var row = facs[f];
                        key.Append(sheet.Name).Append(':');
                        for (var c = Tt05Catalog.FirstValueCol; c < row.Numbers.Length; c++)
                        {
                            key.Append(row.Numbers[c]?.ToString("R", System.Globalization.CultureInfo.InvariantCulture) ?? row.Text(c) ?? "_").Append(',');
                            nonzero |= row.Numbers[c] is { } n && n != 0;
                        }

                        list[g].Facilities[f] = (name, key, nonzero);
                    }
                }
            }
        }

        return order.Select(label => (label, byLabel[label]
            .Select(p => (p.Province, p.Facilities.Select(f => (f.Name, f.Key.ToString(), f.Nonzero)).ToList()))
            .ToList())).ToList();
    }

    /// <summary>Kỳ muộn nhất mà mỗi cơ sở (theo tỉnh) có mặt.</summary>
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
