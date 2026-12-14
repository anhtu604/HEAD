using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Hmed;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Linkage;

/// <summary>
/// Các trường định danh dùng để ghép (<c>keysFor</c> của HEAD 1.0 đọc từ hồ sơ HIV INFO, bệnh nhân HMED hoặc dòng Sổ A6).
/// Giá trị null là trường không có trong đối tượng JS.
/// </summary>
public readonly record struct LinkIdentity(
    object? Name,
    object? BirthYear,
    object? BirthDate,
    object? Sex,
    object? Cccd,
    object? Cmnd,
    object? Id,
    object? Bhyt,
    object? DxDate,
    object? PermProvince,
    object? PermCommune,
    object? CurProvince,
    object? CurCommune)
{
    public static LinkIdentity Of(HivLinkRecord r) => new(
        r.Name, r.BirthYear, r.BirthDate, r.Sex, r.Cccd, r.Cmnd, null, r.Bhyt, r.DxDate,
        r.PermProvince, r.PermCommune, r.CurProvince, r.CurCommune);

    public static LinkIdentity Of(HmedPatient p) => new(
        p.Name, p.BirthYear, null, p.Sex, p.Cccd, p.Cmnd, p.Id, p.Bhyt, p.DxDate,
        p.PermProvince, p.PermCommune, p.CurProvince, p.CurCommune);
}

/// <summary>Một cặp HIV INFO – HMED khớp ở một tầng (một hồ sơ mỗi bên).</summary>
public sealed record LinkPair(int HivIdx, int HmedIdx, int Tier, string TierLabel, string MatchType);

/// <summary>Một nhóm khớp nhiều ở một tầng: các hồ sơ của hai bên nối với nhau qua khóa chung (chỉ số tăng dần).</summary>
public sealed record LinkAmbiguous(IReadOnlyList<int> HivIdxs, IReadOnlyList<int> HmedIdxs, int Tier, string TierLabel, string Label);

/// <summary>Kết quả <c>linkRecords</c>: cặp, nhóm khớp nhiều, chỉ số chưa ghép của hai bên (tăng dần).</summary>
public sealed record LinkResult(
    IReadOnlyList<LinkPair> Pairs,
    IReadOnlyList<LinkAmbiguous> Ambiguous,
    IReadOnlyList<int> UnmatchedHiv,
    IReadOnlyList<int> UnmatchedHmed);

/// <summary>
/// Ghép HIV INFO với HMED như <c>keysFor</c>, <c>linkRecords</c> của HEAD 1.0: năm tầng (CCCD/CMND, ngày XNKĐ, BHYT, địa
/// chỉ thường trú, địa chỉ hiện tại), mỗi tầng trên nền họ tên + năm sinh + giới. Ở mỗi tầng, các hồ sơ chưa ghép nối với
/// nhau qua khóa chung thành từng thành phần liên thông; thành phần có đúng một hồ sơ mỗi bên là một cặp, còn lại là khớp
/// nhiều. Hồ sơ đã vào cặp hoặc nhóm khớp nhiều không xét ở tầng sau.
/// </summary>
public static class Linker
{
    public const string AmbiguousLabel = "Khớp nhiều – cần xác minh";

    /// <summary>Tên năm tầng ghép (<c>TIER_LABELS</c>).</summary>
    public static readonly string[] TierLabels = ["CCCD/CMND", "Ngày XNKĐ", "BHYT", "Địa chỉ thường trú", "Địa chỉ tạm trú/hiện tại"];

    private static readonly Regex BhytText = JsRegex.Create("^[A-Z0-9]+$");

    /// <summary>
    /// <c>keysFor(record)</c>: khóa của năm tầng. Thiếu họ tên, năm sinh hoặc giới thì không có khóa nào. Tầng 1 lấy mọi
    /// CMND 9 số và CCCD 12 số hợp lệ (không có cờ) trong CCCD, CMND, số giấy tờ.
    /// </summary>
    public static List<string>[] KeysFor(in LinkIdentity record, int currentYear)
    {
        var name = IsUnknown(record.Name) ? "" : Key(record.Name);
        var year = NormalizeBirthYear(record.BirthYear, record.BirthDate, currentYear);
        var sex = CountrySex(record.Sex);
        if (name.Length == 0 || year is null || sex.Length == 0)
        {
            return [[], [], [], [], []];
        }

        // JSON.stringify([...base, ...parts]): chỉ cần bằng nhau khi mọi phần bằng nhau.
        var prefix = name + "\u001f" + JsNumber.ToString(year.Value) + "\u001f" + sex;
        List<string> Build(params string[] parts) =>
            parts.All(p => p.Length > 0) ? [prefix + "\u001f" + string.Join("\u001f", parts)] : [];

        var ids = new List<string>();
        foreach (var id in new[] { NormalizeId(record.Cccd), NormalizeId(record.Cmnd), NormalizeId(record.Id) }.Distinct(StringComparer.Ordinal))
        {
            var check = ValidateIdOpc(id, sex, year, currentYear);
            if (check.Kind == "CMND9" || (check.Kind == "CCCD12" && check.Flags.Count == 0))
            {
                ids.AddRange(Build(id));
            }
        }

        var bhyt = NormalizeId(record.Bhyt);
        return
        [
            ids,
            Build(NormalizeDate(record.DxDate)),
            Build(BhytText.IsMatch(bhyt) ? bhyt : ""),
            Build(NormalizeAddress(record.PermProvince), NormalizeAddress(record.PermCommune)),
            Build(NormalizeAddress(record.CurProvince), NormalizeAddress(record.CurCommune)),
        ];
    }

    /// <summary>
    /// <c>linkRecords(hivRecords, hmedPatients, opts)</c>. <paramref name="a6"/>: bên trái là Sổ A6, tầng 4 gộp khóa địa
    /// chỉ thường trú và hiện tại (dòng A6 chỉ có một địa chỉ, không rõ loại).
    /// </summary>
    public static LinkResult Link(IReadOnlyList<LinkIdentity> left, IReadOnlyList<LinkIdentity> right, int currentYear, bool a6 = false) =>
        Link(
            [.. left.Select(r => KeysFor(r, currentYear)).Select(keys => a6 && keys[4].Count > 0
                ? new List<string>[] { keys[0], keys[1], keys[2], [.. keys[3].Concat(keys[4]).Distinct(StringComparer.Ordinal)], keys[4] }
                : keys)],
            [.. right.Select(r => KeysFor(r, currentYear))]);

    /// <summary>Phần ghép của <c>linkRecords</c> trên khóa đã tính của hai bên.</summary>
    public static LinkResult Link(IReadOnlyList<List<string>[]> keysLeft, IReadOnlyList<List<string>[]> keysRight)
    {
        var leftTaken = new bool[keysLeft.Count];
        var rightTaken = new bool[keysRight.Count];
        var pairs = new List<LinkPair>();
        var ambiguous = new List<LinkAmbiguous>();
        for (var t = 0; t < TierLabels.Length; t++)
        {
            var tier = t + 1;
            var leftKeys = Index(keysLeft, leftTaken, t);
            var rightKeys = Index(keysRight, rightTaken, t);
            var seen = new HashSet<string>(StringComparer.Ordinal);
            foreach (var candidate in leftKeys.Order)
            {
                if (seen.Contains(candidate) || !rightKeys.Map.ContainsKey(candidate))
                {
                    continue;
                }

                var queue = new List<string> { candidate };
                seen.Add(candidate);
                var hivIdxs = new List<int>();
                var hmedIdxs = new List<int>();
                void Enqueue(List<string> aliases)
                {
                    foreach (var alias in aliases)
                    {
                        if (seen.Contains(alias) || !leftKeys.Map.ContainsKey(alias) || !rightKeys.Map.ContainsKey(alias))
                        {
                            continue;
                        }

                        queue.Add(alias);
                        seen.Add(alias);
                    }
                }

                for (var cursor = 0; cursor < queue.Count; cursor++)
                {
                    var matchKey = queue[cursor];
                    foreach (var i in leftKeys.Map[matchKey])
                    {
                        if (!leftTaken[i])
                        {
                            leftTaken[i] = true;
                            hivIdxs.Add(i);
                            Enqueue(keysLeft[i][t]);
                        }
                    }

                    foreach (var j in rightKeys.Map[matchKey])
                    {
                        if (!rightTaken[j])
                        {
                            rightTaken[j] = true;
                            hmedIdxs.Add(j);
                            Enqueue(keysRight[j][t]);
                        }
                    }
                }

                if (hivIdxs.Count == 1 && hmedIdxs.Count == 1)
                {
                    pairs.Add(new LinkPair(hivIdxs[0], hmedIdxs[0], tier, TierLabels[t], tier == 1 ? "Trùng hoàn toàn" : "Nghi trùng"));
                }
                else
                {
                    hivIdxs.Sort();
                    hmedIdxs.Sort();
                    ambiguous.Add(new LinkAmbiguous(hivIdxs, hmedIdxs, tier, TierLabels[t], AmbiguousLabel));
                }
            }
        }

        return new LinkResult(
            pairs,
            ambiguous,
            [.. Enumerable.Range(0, keysLeft.Count).Where(i => !leftTaken[i])],
            [.. Enumerable.Range(0, keysRight.Count).Where(j => !rightTaken[j])]);
    }

    // Khóa của tầng → các chỉ số chưa ghép có khóa đó, theo thứ tự thêm vào của Map trong JS.
    private sealed record TierIndex(List<string> Order, Dictionary<string, List<int>> Map);

    private static TierIndex Index(IReadOnlyList<List<string>[]> keys, bool[] taken, int tier)
    {
        var order = new List<string>();
        var map = new Dictionary<string, List<int>>(StringComparer.Ordinal);
        for (var i = 0; i < keys.Count; i++)
        {
            if (taken[i])
            {
                continue;
            }

            foreach (var candidate in keys[i][tier])
            {
                if (!map.TryGetValue(candidate, out var list))
                {
                    map[candidate] = list = [];
                    order.Add(candidate);
                }

                list.Add(i);
            }
        }

        return new TierIndex(order, map);
    }
}
