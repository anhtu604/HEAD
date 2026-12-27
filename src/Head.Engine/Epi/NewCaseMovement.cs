using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Records;

namespace Head.Engine.Epi;

/// <summary>Ca mới của một nhóm ở hai năm cuối kỳ.</summary>
/// <param name="Unknown">Nhóm không rõ, chưa xác định: đứng cuối, không nêu là nhóm nổi bật.</param>
public sealed record MovementRow(string Label, int Before, int After, bool Unknown);

/// <param name="Id">risk, age, route hoặc area.</param>
public sealed record MovementGroup(string Id, string Label, IReadOnlyList<MovementRow> Rows);

/// <summary>
/// Thẻ "Ca mới tăng, giảm ở nhóm nào": ca mới của hai năm cuối kỳ theo từng cách chia. Lấy thẳng số theo năm của
/// <see cref="EpiAggregate"/>, cùng quy tắc cùng kỳ hoặc cả năm với biểu đồ "Hai năm cuối kỳ", nên tổng các nhóm bằng tổng ca mới.
/// </summary>
/// <param name="Comparable">False khi so cả năm mà năm cuối chưa đủ 12 tháng; khi đó <paramref name="Groups"/> rỗng.</param>
public sealed record NewCaseMovement(
    string Previous, string Year, int Before, int After, bool Comparable, IReadOnlyList<MovementGroup> Groups)
{
    /// <summary>Cách chia theo địa bàn: không có (tuyến Xã), theo xã (tuyến Tỉnh) hoặc theo tỉnh (Viện, Trung ương).</summary>
    public enum Area
    {
        None,
        Commune,
        Province,
    }

    public static NewCaseMovement? Compute(EpiAggregate a, IReadOnlyList<string> years, bool comparable, Area area)
    {
        if (years.Count < 2)
        {
            return null;
        }

        var (previous, year) = (years[^2], years[^1]);
        List<MovementGroup> groups = [];
        if (comparable)
        {
            groups.Add(new("risk", "Nhóm đối tượng", ByYear(a.NewByRisk, previous, year)));
            groups.Add(new("age", "Nhóm tuổi", ByYear(a.NewByAge, previous, year, HivClassifier.AgeGroups)));
            groups.Add(new("route", "Đường lây", ByYear(a.NewByRoute, previous, year)));
            if (area != Area.None)
            {
                groups.Add(new("area", area == Area.Province ? "Tỉnh, thành phố" : "Xã, phường",
                    ByArea(area == Area.Province ? a.NewByProvince : a.NewByCommune, previous, year)));
            }
        }

        return new(previous, year, a.NewCases.Get(previous), a.NewCases.Get(year), comparable, groups);
    }

    // Năm rồi tới nhóm. order: giữ thứ tự nhóm tuổi; không có thì xếp theo mức tăng, giảm.
    private static List<MovementRow> ByYear(JsObject<JsObject<int>> source, string previous, string year, IReadOnlyList<string>? order = null)
    {
        var before = source.TryGetValue(previous, out var b) ? b : null;
        var after = source.TryGetValue(year, out var c) ? c : null;
        var labels = (order ?? []).Concat(before?.Keys ?? []).Concat(after?.Keys ?? []).Distinct(StringComparer.Ordinal);
        var rows = labels.Select(l => new MovementRow(l, before?.Get(l) ?? 0, after?.Get(l) ?? 0, l == HivClassifier.Unknown));
        return order is null ? Sort(rows) : [.. rows.Where(r => r.Before + r.After > 0).OrderBy(r => r.Unknown)];
    }

    // Địa bàn rồi tới năm. Xã trùng tên ở hai tỉnh cũ là hai dòng; mọi khóa không rõ địa bàn gộp một dòng.
    private static List<MovementRow> ByArea(JsObject<JsObject<int>> source, string previous, string year)
    {
        List<MovementRow> rows = [];
        var (unknownBefore, unknownAfter) = (0, 0);
        foreach (var key in source.Keys)
        {
            var counts = source.TryGetValue(key, out var v) ? v : null;
            var (before, after) = (counts?.Get(previous) ?? 0, counts?.Get(year) ?? 0);
            var name = key[(key.IndexOf('|', StringComparison.Ordinal) + 1)..];
            if (name.Length == 0 || name == RecordNormalizer.UnknownPlace)
            {
                unknownBefore += before;
                unknownAfter += after;
            }
            else
            {
                rows.Add(new(name, before, after, false));
            }
        }

        rows.Add(new("Chưa xác định địa bàn", unknownBefore, unknownAfter, true));
        return Sort(rows);
    }

    private static List<MovementRow> Sort(IEnumerable<MovementRow> rows) =>
        [.. rows.Where(r => r.Before + r.After > 0).OrderBy(r => r.Unknown).ThenByDescending(r => r.After - r.Before)
            .ThenByDescending(r => r.After).ThenBy(r => r.Label, StringComparer.Ordinal)];
}
