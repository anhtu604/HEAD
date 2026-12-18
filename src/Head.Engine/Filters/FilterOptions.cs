using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Filters;

/// <summary>Một lựa chọn của bộ lọc xã: khóa "Tỉnh|Xã", tên xã, tên tỉnh (chỉ ghi khi có nhiều tỉnh).</summary>
public sealed record CommuneOption(string Key, string Name, string Province);

/// <summary>Bộ lọc nâng cao: có hiện không (tệp có cột liên quan) và các giá trị lựa chọn.</summary>
public sealed record AdvancedFilterOptions(bool Available, IReadOnlyList<string> Values);

/// <summary>
/// Danh sách lựa chọn của các bộ lọc, theo thứ tự hiển thị của HEAD 1.0 (<c>_i</c>, <c>In</c>,
/// <c>advancedFilterDefinitions</c>). Danh sách lấy từ dữ liệu đã gộp trùng; bộ lọc nâng cao lấy cả dữ liệu thô.
/// </summary>
public static class FilterOptions
{
    private const string UnmappedRegion = "Chưa mapping";

    private static int Rt(string a, string b) => ViCollation.Instance.Compare(a, b);

    /// <summary><c>_t</c>: các giá trị khác nhau theo thứ tự xuất hiện.</summary>
    private static List<string> Distinct(IEnumerable<CaseRecord> rows, Func<CaseRecord, string> key) =>
        [.. rows.Select(key).Distinct(StringComparer.Ordinal)];

    /// <summary>Sắp xếp ổn định như Array.prototype.sort.</summary>
    private static List<T> Sort<T>(IEnumerable<T> items, Comparison<T> compare) =>
        [.. items.Order(Comparer<T>.Create(compare))];

    /// <summary>Tỉnh/TP: "Không xác định" cuối cùng.</summary>
    public static IReadOnlyList<string> Provinces(IEnumerable<CaseRecord> deduped) =>
        Sort(Distinct(deduped, r => r.Province), (s, a) =>
            (s == RecordNormalizer.UnknownPlace ? 1 : 0) - (a == RecordNormalizer.UnknownPlace ? 1 : 0) is var d and not 0 ? d : Rt(s, a));

    private static IEnumerable<CaseRecord> InSelection(IEnumerable<CaseRecord> rows, IReadOnlySet<string>? selected, Func<CaseRecord, string> key) =>
        selected is null ? rows : rows.Where(r => selected.Contains(key(r)));

    /// <summary>Khu vực của các tỉnh đang chọn: "Chưa mapping" cuối cùng.</summary>
    public static IReadOnlyList<string> Regions(IEnumerable<CaseRecord> deduped, IReadOnlySet<string>? provinces) =>
        Sort(Distinct(InSelection(deduped, provinces, r => r.Province), r => r.Region), (a, r) =>
            (a == UnmappedRegion ? 1 : 0) - (r == UnmappedRegion ? 1 : 0) is var d and not 0 ? d : Rt(a, r));

    /// <summary>Xã của các tỉnh và khu vực đang chọn: "Không xác định" cuối cùng, theo tên xã rồi tên tỉnh.</summary>
    public static IReadOnlyList<CommuneOption> Communes(
        IEnumerable<CaseRecord> deduped, IReadOnlySet<string>? provinces, IReadOnlySet<string>? regions)
    {
        var rows = InSelection(InSelection(deduped, provinces, r => r.Province), regions, r => r.Region).ToList();
        var multi = rows.Select(r => r.Province).Distinct(StringComparer.Ordinal).Skip(1).Any();
        var first = new Dictionary<string, CaseRecord>(StringComparer.Ordinal);
        var order = new List<CaseRecord>();
        foreach (var r in rows)
        {
            if (first.TryAdd(r.CommuneKey, r))
            {
                order.Add(r);
            }
        }

        return [.. Sort(order, (a, r) =>
            (a.Commune == RecordNormalizer.UnknownPlace ? 1 : 0) - (r.Commune == RecordNormalizer.UnknownPlace ? 1 : 0) is var d and not 0
                ? d
                : Rt(a.Commune, r.Commune) is var c and not 0 ? c : Rt(a.Province, r.Province))
            .Select(r => new CommuneOption(r.CommuneKey, r.Commune, multi ? r.Province : ""))];
    }

    /// <summary>Giới tính.</summary>
    public static IReadOnlyList<string> Sexes(IEnumerable<CaseRecord> deduped) => Sort(Distinct(deduped, r => r.Sex), Rt);

    /// <summary>Nơi cư trú.</summary>
    public static IReadOnlyList<string> Residences(IEnumerable<CaseRecord> deduped) => Sort(Distinct(deduped, r => r.Residence), Rt);

    /// <summary>Nhóm tuổi theo thứ tự <c>Kt</c>; giá trị ngoài danh sách đứng trước.</summary>
    public static IReadOnlyList<string> Ages(IEnumerable<CaseRecord> deduped) =>
        Sort(Distinct(deduped, r => r.Age), (s, a) => IndexOf(HivClassifier.AgeGroups, s) - IndexOf(HivClassifier.AgeGroups, a));

    /// <summary>Đối tượng theo thứ tự nhóm (<c>Zn</c>), giá trị ngoài danh sách cuối cùng.</summary>
    public static IReadOnlyList<string> Risks(IEnumerable<CaseRecord> deduped) =>
        Sort(Distinct(deduped, r => r.Risk), (s, a) => RiskOrder(s) - RiskOrder(a) is var d and not 0 ? d : Rt(s, a));

    private static int IndexOf(IReadOnlyList<string> list, string value)
    {
        for (var i = 0; i < list.Count; i++)
        {
            if (list[i] == value)
            {
                return i;
            }
        }

        return -1;
    }

    private static int RiskOrder(string risk) => IndexOf(HivClassifier.RiskGroups, risk) is var i and >= 0 ? i : 99;

    /// <summary><c>advancedValues</c>: giá trị của dữ liệu đã gộp trùng rồi dữ liệu thô, sắp xếp.</summary>
    private static List<string> Values(IEnumerable<CaseRecord> deduped, IEnumerable<CaseRecord> raw, Func<CaseRecord, string> value) =>
        Sort(deduped.Concat(raw).Select(value).Distinct(StringComparer.Ordinal), Rt);

    private static List<string> ProvincesOf(IEnumerable<CaseRecord> rows, Func<CaseRecord, string> key) =>
        Sort(Distinct(rows, key), (s, a) =>
            (s == RecordNormalizer.UnknownPlace ? 1 : 0) - (a == RecordNormalizer.UnknownPlace ? 1 : 0) is var d and not 0 ? d : Rt(s, a));

    /// <summary>Bộ lọc nâng cao theo thứ tự hiển thị (<see cref="FilterKeys.Advanced"/>).</summary>
    public static IReadOnlyDictionary<string, AdvancedFilterOptions> Advanced(
        IReadOnlyList<CaseRecord> deduped, IReadOnlyList<CaseRecord> raw, ColumnMap map, bool includeScreening = true)
    {
        static bool Any(params string[] columns) => columns.Any(c => c.Length > 0);
        AdvancedFilterOptions Make(bool available, Func<IReadOnlyList<string>> values) => new(available, available ? values() : []);
        var options = new Dictionary<string, AdvancedFilterOptions>(StringComparer.Ordinal)
        {
            [FilterKeys.Route] = Make(Any(map.Route), () => HivClassifier.RouteGroups),
            [FilterKeys.Ethnicity] = Make(Any(map.Ethnicity), () =>
                ["Kinh", FilterKeys.MinorityOption, .. Values(deduped, raw, r => r.FilterEthnicity)
                    .Where(v => v != "Kinh" && v != FilterKeys.MinorityOption)]),
            [FilterKeys.LifeStatus] = Make(Any(map.Status, map.Death), () => FilterKeys.LifeStatusValues),
            [FilterKeys.ArtStatus] = Make(Any(map.ArtStatus), () =>
                Values(deduped, raw, r => CaseFilter.Value(FilterKeys.ArtStatus, r, null)!)),
            [FilterKeys.Aids] = Make(Any(map.AidsStatus, map.AidsDate), () => ["Có AIDS", "Không ghi nhận AIDS"]),
            [FilterKeys.DiagnosisFacility] = Make(Any(map.DiagnosisFacility, map.DetectionSite), () =>
                Values(deduped, raw, r => r.DiagnosisFacility)),
            [FilterKeys.TreatmentFacility] = Make(Any(map.TreatmentFacility), () => Values(deduped, raw, r => r.TreatmentFacility)),
        };
        if (includeScreening)
        {
            options[FilterKeys.ScreeningFacility] = Make(Any(map.ScreeningFacility), () => Values(deduped, raw, r => r.ScreeningFacility));
            options[FilterKeys.ScreeningProvince] = Make(map.HasScreeningProvince, () => ProvincesOf(deduped.Concat(raw), r => r.ScreeningProvince));
        }

        return options;
    }
}
