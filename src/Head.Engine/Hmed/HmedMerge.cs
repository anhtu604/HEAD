using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Hmed;

/// <summary>Một tệp HMED đã đọc, kèm tên tệp lúc nạp (<c>{...parsed, fileName}</c>).</summary>
public sealed record HmedSource(HmedParsedFile Parsed, string FileName);

/// <summary>
/// Gộp nhiều tệp HMED như <c>mergeHmed</c> của HEAD 1.0: bước 1 gộp trong cùng OPC (UUID, hoặc cơ sở và mã bệnh án), bước 2
/// nối ca chuyển OPC theo CCCD, CMND, BHYT, họ tên + năm sinh + giới + ngày XNKĐ (sai lệch mốc tối đa 30 ngày), bước 3 đếm
/// nhóm nghi trùng (không gộp). Kèm dòng tóm tắt <c>formatHmedSummary</c>.
/// </summary>
public static partial class HmedMerge
{
    private const double TransferToleranceDays = 30;

    private static readonly (string Id, string Label)[] TransferKeyOrder =
    [
        ("cccd", "CCCD"), ("cmnd", "CMND"), ("bhyt", "BHYT"), ("demoDx", "HT+NS+Giới+XNKĐ"),
    ];

    public static readonly string[] SuspectedReasonOrder =
    [
        "khớp nhiều hồ sơ", "mâu thuẫn thông tin", "đợt điều trị chồng lấn", "cùng cơ sở", "thiếu thông tin cơ sở",
        "thiếu mốc thời gian", "khớp mơ hồ theo địa chỉ",
    ];

    [GeneratedRegex("chuyen di")]
    private static partial Regex TransferOut();

    [GeneratedRegex("^benh nhan moi$")]
    private static partial Regex NewPatient();

    [GeneratedRegex("^[0-9]{12}$")]
    private static partial Regex Twelve();

    [GeneratedRegex("^[0-9]{9}$")]
    private static partial Regex Nine();

    [GeneratedRegex("^([0-9])\\1{11}$")]
    private static partial Regex SameTwelve();

    [GeneratedRegex("^([0-9])\\1{8}$")]
    private static partial Regex SameNine();

    [GeneratedRegex("^[A-Z0-9]+$")]
    private static partial Regex Alnum();

    [GeneratedRegex("[0-9]")]
    private static partial Regex Digit();

    [GeneratedRegex("^(.)\\1+$", RegexOptions.Singleline)]
    private static partial Regex Repeated();

    /// <summary><c>validBhytOf</c>: số thẻ BHYT đã chuẩn hóa nếu hợp lệ (từ 8 ký tự chữ số, có chữ số, không lặp một ký tự).</summary>
    public static string ValidBhytOf(object? value)
    {
        var bhyt = NormalizeId(value);
        if (bhyt.Length < 8 || !Alnum().IsMatch(bhyt) || !Digit().IsMatch(bhyt) || Repeated().IsMatch(bhyt))
        {
            return "";
        }

        return bhyt;
    }

    // Các trường của một đợt điều trị mà episodeRank và describeOpcCluster đọc; dùng cho cả đợt và dòng bệnh nhân. Trường
    // không có trong đối tượng JS là "" (chỉ dùng để xét đúng sai, chuẩn hóa ngày).
    private readonly record struct Ep(
        bool? HasEpisode, string PatientType, string StartDate, string TransferFromDate, string ArvDate, string FirstArvDate,
        string EndDate, string EndReason, string LastVisitDate)
    {
        public static Ep Of(HmedEpisode e) =>
            new(null, e.PatientType, e.StartDate, e.TransferFromDate, "", e.FirstArvDate, e.EndDate, e.EndReason, e.LastVisitDate);

        public static Ep Of(HmedPatient p) =>
            new(p.HasEpisode, p.PatientType, "", p.TransferFromDate, p.ArvDate, p.FirstArvDate, p.EndDate, p.EndReason, p.LastVisitDate);
    }

    private static string Or(params string?[] values)
    {
        foreach (var v in values)
        {
            if (!string.IsNullOrEmpty(v))
            {
                return v;
            }
        }

        return values.Length > 0 ? values[^1] ?? "" : "";
    }

    /// <summary><c>episodeRank</c> của một đợt điều trị (để chọn đợt gần nhất tại ngày chốt).</summary>
    internal static string EpisodeRankOf(HmedEpisode episode) => EpisodeRank(Ep.Of(episode));

    // episodeRank(item)
    private static string EpisodeRank(Ep item)
    {
        var hasEp = item.HasEpisode ?? (Or(item.PatientType, item.StartDate, item.TransferFromDate, item.ArvDate, item.EndDate,
            item.EndReason, item.LastVisitDate, item.FirstArvDate).Length > 0);
        var begin = NormalizeDate(Or(item.TransferFromDate, item.StartDate, item.ArvDate, item.FirstArvDate));
        if (begin.Length == 0)
        {
            begin = NormalizeDate(Or(item.LastVisitDate, item.EndDate));
        }

        var activity = IsoMax([NormalizeDate(item.LastVisitDate), NormalizeDate(item.EndDate), begin]);
        var notTransferOut = TransferOut().IsMatch(Fold(item.EndReason)) ? "0" : "1";
        var hasEndReason = item.EndReason.Length > 0 ? "1" : "0";
        return (hasEp ? "1" : "0") + "|" + begin + "|" + activity + "|" + notTransferOut + "|" + hasEndReason;
    }

    // Tập giữ thứ tự thêm vào như Set của JS.
    private sealed class OrderedSet<T> : IEnumerable<T>
        where T : notnull
    {
        private readonly HashSet<T> set = [];
        private readonly List<T> order = [];

        public int Count => order.Count;

        public void Add(T item)
        {
            if (set.Add(item))
            {
                order.Add(item);
            }
        }

        public bool Contains(T item) => set.Contains(item);

        public IEnumerator<T> GetEnumerator() => order.GetEnumerator();

        System.Collections.IEnumerator System.Collections.IEnumerable.GetEnumerator() => GetEnumerator();
    }

    // Từ điển giữ thứ tự thêm vào như Map của JS (xóa khóa thì bỏ khỏi thứ tự, gán lại khóa cũ giữ chỗ cũ).
    private sealed class OrderedMap<TKey, TValue>
        where TKey : notnull
    {
        private readonly Dictionary<TKey, TValue> values = [];
        private readonly List<TKey> order = [];

        public bool TryGetValue(TKey key, out TValue value) => values.TryGetValue(key, out value!);

        public TValue? GetValueOrDefault(TKey key) => values.GetValueOrDefault(key);

        public void Set(TKey key, TValue value)
        {
            if (!values.ContainsKey(key))
            {
                order.Add(key);
            }

            values[key] = value;
        }

        public void Delete(TKey key)
        {
            if (values.Remove(key))
            {
                order.Remove(key);
            }
        }

        public List<KeyValuePair<TKey, TValue>> Entries() => [.. order.Select(k => KeyValuePair.Create(k, values[k]))];

        public IEnumerable<TValue> Values() => order.Select(k => values[k]);
    }

    // describeOpcCluster(list)
    private sealed class Stint
    {
        public string Facility = "";
        public readonly HashSet<string> Names = [];
        public readonly HashSet<string> Sexes = [];
        public readonly HashSet<int> Years = [];
        public readonly OrderedSet<string> ValidCccds = new();
        public readonly OrderedSet<string> ValidCmnds = new();
        public readonly OrderedSet<string> ValidBhyts = new();
        public readonly OrderedSet<string> DemoDxKeys = new();
        public bool HasEpisode;
        public string BeginDate = "";
        public string EndDate = "";
        public bool IsTransferOut;

        public OrderedSet<string> Values(string pass) => pass switch
        {
            "cccd" => ValidCccds,
            "cmnd" => ValidCmnds,
            "bhyt" => ValidBhyts,
            _ => DemoDxKeys,
        };
    }

    private readonly record struct Entry(HmedPatient Row, int SrcIdx, string FileName);

    private static Stint DescribeOpcCluster(List<Entry> list, int currentYear)
    {
        var s = new Stint();
        var facSet = new HashSet<string>(StringComparer.Ordinal);
        var epStarts = new List<string>();
        var firstArvDates = new List<string>();
        var endDates = new List<string>();
        var visitDates = new List<string>();
        Ep? latestEp = null;
        var latestEpRank = "";

        void AddIf(List<string> target, string date)
        {
            if (date.Length > 0)
            {
                target.Add(date);
            }
        }

        foreach (var (row, _, _) in list)
        {
            var fk = Key(row.Facility);
            if (fk.Length > 0)
            {
                facSet.Add(fk);
            }

            var nk = IsUnknown(row.Name) ? "" : Key(row.Name);
            if (nk.Length > 0)
            {
                s.Names.Add(nk);
            }

            var sx = CountrySex(row.Sex);
            if (sx.Length > 0)
            {
                s.Sexes.Add(sx);
            }

            var by = NormalizeBirthYear(row.BirthYear, null, currentYear);
            if (by is { } year)
            {
                s.Years.Add(year);
            }

            var candidates = new OrderedSet<string>();
            foreach (var raw in new[] { row.Cccd, row.Cmnd, row.Id })
            {
                var id = NormalizeId(raw);
                if (id.Length > 0)
                {
                    candidates.Add(id);
                }
            }

            foreach (var id in candidates)
            {
                if (Twelve().IsMatch(id) && !SameTwelve().IsMatch(id))
                {
                    var chk = row.Id == id ? row.IdCheck : ValidateIdOpc(id, sx, by, currentYear);
                    if (chk.Kind == "CCCD12" && chk.Flags.Count == 0)
                    {
                        s.ValidCccds.Add(id);
                    }
                    else
                    {
                        s.ValidCmnds.Add(id);
                    }
                }
                else if (Nine().IsMatch(id) && !SameNine().IsMatch(id))
                {
                    s.ValidCmnds.Add(id);
                }
            }

            var bhyt = ValidBhytOf(row.Bhyt);
            if (bhyt.Length > 0)
            {
                s.ValidBhyts.Add(bhyt);
            }

            var dx = NormalizeDate(row.DxDate);
            if (nk.Length > 0 && by is not null && sx.Length > 0 && dx.Length > 0)
            {
                s.DemoDxKeys.Add(nk + "\u0000" + JsNumber.ToString(by.Value) + "\u0000" + sx + "\u0000" + dx);
            }

            var self = Ep.Of(row);
            List<Ep> eps = row.EpisodeHistory.Count > 0
                ? [.. row.EpisodeHistory.Select(Ep.Of)]
                : row.HasEpisode || Or(row.PatientType, row.ArvDate, row.TransferFromDate, row.EndDate, row.EndReason, row.LastVisitDate,
                    row.FirstArvDate).Length > 0
                    ? [self]
                    : [];
            if (eps.Count > 0 || row.HasEpisode)
            {
                s.HasEpisode = true;
            }

            foreach (var ep in eps)
            {
                var rnk = EpisodeRank(ep);
                if (latestEp is null || JsCollator.Compare(rnk, latestEpRank) > 0)
                {
                    latestEp = ep;
                    latestEpRank = rnk;
                }

                AddIf(epStarts, NormalizeDate(Or(ep.TransferFromDate, ep.StartDate, ep.ArvDate)));
                AddIf(firstArvDates, NormalizeDate(ep.FirstArvDate));
                AddIf(endDates, NormalizeDate(ep.EndDate));
                AddIf(visitDates, NormalizeDate(ep.LastVisitDate));
            }

            AddIf(epStarts, NormalizeDate(Or(row.TransferFromDate, row.ArvDate)));
            AddIf(firstArvDates, NormalizeDate(row.FirstArvDate));
            AddIf(endDates, NormalizeDate(row.EndDate));
            AddIf(visitDates, NormalizeDate(row.LastVisitDate));
            foreach (var vd in row.VisitDates)
            {
                AddIf(visitDates, NormalizeDate(vd));
            }

            foreach (var v in row.Visits)
            {
                AddIf(visitDates, NormalizeDate(v.Date));
            }
        }

        s.Facility = facSet.Count == 1 ? facSet.First() : "";
        s.BeginDate = Or(IsoMin(epStarts), IsoMin(firstArvDates), IsoMin(visitDates), IsoMin(endDates));
        var latestEndReason = latestEp is { } le ? Clean(le.EndReason) : "";
        s.IsTransferOut = TransferOut().IsMatch(Fold(latestEndReason));
        var latestEndDate = latestEp is { } le2 ? NormalizeDate(le2.EndDate) : "";
        var latestVisitDate = IsoMax(visitDates);
        s.EndDate = Or(IsoMax([latestEndDate, .. endDates, latestVisitDate]), s.BeginDate);
        return s;
    }

    /// <summary><c>mergeHmed(sources)</c> với <c>dedupWithinFile = true</c> (mặc định của HEAD 1.0).</summary>
    public static HmedMerged Merge(IReadOnlyList<HmedSource> sources, int currentYear, bool dedupWithinFile = true) =>
        new Merger(sources, currentYear, dedupWithinFile).Run();

    private sealed class Merger(IReadOnlyList<HmedSource> sourceList, int currentYear, bool dedupWithinFile)
    {
        private readonly List<Entry> entries = [];
        private int[] parent = [];
        private List<HashSet<int>> srcSets = [];
        private List<HashSet<string>> facSets = [];

        private int Root(int index)
        {
            while (parent[index] != index)
            {
                parent[index] = parent[parent[index]];
                index = parent[index];
            }

            return index;
        }

        private static bool Disjoint(HashSet<int> a, HashSet<int> b) => !a.Overlaps(b);

        private bool SameOpcCompatible(int ra, int rb)
        {
            if (facSets[ra].Count == 0 || facSets[rb].Count == 0)
            {
                return true;
            }

            foreach (var f in facSets[ra])
            {
                if (!facSets[rb].Contains(f))
                {
                    return false;
                }
            }

            return facSets[ra].Count == facSets[rb].Count;
        }

        private bool Unite(int a, int b, bool allowSameFile, bool requireSameOpc)
        {
            var ra = Root(a);
            var rb = Root(b);
            if (ra == rb)
            {
                return false;
            }

            if (!allowSameFile && !Disjoint(srcSets[ra], srcSets[rb]))
            {
                return false;
            }

            if (requireSameOpc && !SameOpcCompatible(ra, rb))
            {
                return false;
            }

            parent[rb] = ra;
            srcSets[ra].UnionWith(srcSets[rb]);
            facSets[ra].UnionWith(facSets[rb]);
            return true;
        }

        private static string StintSortKey(Stint s) =>
            (s.HasEpisode ? "1" : "0") + "|" + s.BeginDate + "|" + s.EndDate + "|" + (s.IsTransferOut ? "0" : "1");

        private static bool ValidStintPair(Stint oldS, Stint newS)
        {
            if (!oldS.HasEpisode && !newS.HasEpisode)
            {
                return false;
            }

            if (!oldS.HasEpisode && oldS.BeginDate.Length == 0 && oldS.EndDate.Length == 0)
            {
                return true;
            }

            if (oldS.BeginDate.Length == 0 || oldS.EndDate.Length == 0 || newS.BeginDate.Length == 0 || newS.EndDate.Length == 0)
            {
                return false;
            }

            var endVsStart = OrZero(DaysBetween(newS.BeginDate, oldS.EndDate));
            var startVsStart = OrZero(DaysBetween(newS.BeginDate, oldS.BeginDate));
            var endVsEnd = OrZero(DaysBetween(newS.EndDate, oldS.EndDate));
            return endVsStart <= TransferToleranceDays && startVsStart <= TransferToleranceDays && endVsEnd <= TransferToleranceDays;
        }

        // validateTransferGroup(roots, allStints): null là hợp lệ, không thì lý do từ chối.
        private string? ValidateTransferGroup(List<int> roots, List<Stint> allStints)
        {
            if (!dedupWithinFile)
            {
                var seenSrc = new HashSet<int>();
                foreach (var r in roots)
                {
                    foreach (var s in srcSets[r])
                    {
                        if (!seenSrc.Add(s))
                        {
                            return roots.Count >= 3 ? "khớp nhiều hồ sơ" : "cùng cơ sở";
                        }
                    }
                }
            }

            var names = new HashSet<string>(StringComparer.Ordinal);
            var sexes = new HashSet<string>(StringComparer.Ordinal);
            var years = new HashSet<int>();
            var cccds = new HashSet<string>(StringComparer.Ordinal);
            var bhyts = new HashSet<string>(StringComparer.Ordinal);
            foreach (var s in allStints)
            {
                names.UnionWith(s.Names);
                sexes.UnionWith(s.Sexes);
                years.UnionWith(s.Years);
                cccds.UnionWith(s.ValidCccds);
                bhyts.UnionWith(s.ValidBhyts);
            }

            var hasConflict = names.Count > 1 || sexes.Count > 1 || years.Count > 1 || cccds.Count > 1 || bhyts.Count > 1;

            var facs = new HashSet<string>(StringComparer.Ordinal);
            var missingFac = false;
            var duplicateFac = false;
            foreach (var s in allStints)
            {
                if (s.Facility.Length == 0)
                {
                    missingFac = true;
                    continue;
                }

                if (!facs.Add(s.Facility))
                {
                    duplicateFac = true;
                }
            }

            if (allStints.Count >= 3)
            {
                if (hasConflict)
                {
                    return "mâu thuẫn thông tin";
                }

                if (duplicateFac || missingFac)
                {
                    return "khớp nhiều hồ sơ";
                }

                var ordered = JsArray.Sorted(allStints, (a, b) => JsCollator.Compare(StintSortKey(a), StintSortKey(b)));
                for (var i = 0; i < ordered.Count; i++)
                {
                    var cur = ordered[i];
                    if (!cur.HasEpisode || cur.BeginDate.Length == 0 || cur.EndDate.Length == 0)
                    {
                        return "khớp nhiều hồ sơ";
                    }

                    if (i < ordered.Count - 1)
                    {
                        var nxt = ordered[i + 1];
                        if (!cur.IsTransferOut || !(string.CompareOrdinal(cur.BeginDate, nxt.BeginDate) < 0) ||
                            OrZero(DaysBetween(nxt.BeginDate, cur.EndDate)) > TransferToleranceDays ||
                            string.CompareOrdinal(cur.EndDate, nxt.EndDate) > 0)
                        {
                            return "khớp nhiều hồ sơ";
                        }
                    }
                }

                return null;
            }

            if (hasConflict)
            {
                return "mâu thuẫn thông tin";
            }

            if (duplicateFac)
            {
                return "cùng cơ sở";
            }

            if (missingFac)
            {
                return "thiếu thông tin cơ sở";
            }

            var s0 = allStints[0];
            var s1 = allStints[1];
            if (!s0.HasEpisode && !s1.HasEpisode)
            {
                return "thiếu mốc thời gian";
            }

            if ((s0.HasEpisode && (s0.BeginDate.Length == 0 || s0.EndDate.Length == 0)) ||
                (s1.HasEpisode && (s1.BeginDate.Length == 0 || s1.EndDate.Length == 0)))
            {
                return "thiếu mốc thời gian";
            }

            return ValidStintPair(s0, s1) || ValidStintPair(s1, s0) ? null : "đợt điều trị chồng lấn";
        }

        private static HmedMergedMeta EmptyMeta(List<string> fileNames, int fileCount) => new()
        {
            FileCount = fileCount,
            Files = fileNames,
            TransferMergedByKey = EmptyTransferByKey(),
        };

        private static Dictionary<string, int> EmptyTransferByKey() => new(StringComparer.Ordinal)
        {
            ["cccd"] = 0, ["cmnd"] = 0, ["bhyt"] = 0, ["demoDx"] = 0,
        };

        private static string FileNameOf(HmedSource source, int si)
        {
            var meta = source.Parsed.Meta;
            var name = Clean(Or(source.FileName, meta.FileName, meta.Files.Count > 0 ? meta.Files[0] : "", ""));
            return name.Length > 0 ? name : "File " + JsNumber.ToString(si + 1);
        }

        public HmedMerged Run()
        {
            var fileNames = sourceList.Select(FileNameOf).ToList();
            for (var si = 0; si < sourceList.Count; si++)
            {
                foreach (var row in sourceList[si].Parsed.Patients)
                {
                    entries.Add(new Entry(row, si, fileNames[si]));
                }
            }

            if (entries.Count == 0)
            {
                return new HmedMerged { Patients = [], Meta = EmptyMeta(fileNames, sourceList.Count) };
            }

            parent = [.. Enumerable.Range(0, entries.Count)];
            srcSets = [.. entries.Select(e => new HashSet<int> { e.SrcIdx })];
            facSets = [.. entries.Select(e =>
            {
                var fk = Key(e.Row.Facility);
                return fk.Length > 0 ? new HashSet<string>(StringComparer.Ordinal) { fk } : new HashSet<string>(StringComparer.Ordinal);
            })];

            // Bước 1: gộp trong cùng một OPC: UUID (cùng OPC) hoặc (cơ sở + mã bệnh án).
            var byKey = new Dictionary<string, List<int>>(StringComparer.Ordinal);
            for (var i = 0; i < entries.Count; i++)
            {
                var row = entries[i].Row;
                var facKey = Key(row.Facility);
                var keys = new List<string>();
                if (row.Uuid.Length > 0)
                {
                    keys.Add("u:" + UuidKey(row.Uuid));
                }

                if (row.CaseCode.Length > 0 && facKey.Length > 0)
                {
                    keys.Add("c:" + facKey + "\u0000" + JsString.ToUpper(Clean(row.CaseCode)));
                }

                foreach (var id in keys)
                {
                    if (!byKey.TryGetValue(id, out var list))
                    {
                        byKey[id] = list = [];
                    }

                    foreach (var prev in list)
                    {
                        if (Unite(prev, i, dedupWithinFile, true))
                        {
                            break;
                        }
                    }

                    list.Add(i);
                }
            }

            // Bước 2: nối ca chuyển OPC theo thứ tự khóa CCCD, CMND, BHYT, họ tên + năm sinh + giới + ngày XNKĐ.
            var baseGroups = new OrderedMap<int, List<Entry>>();
            for (var i = 0; i < entries.Count; i++)
            {
                var r = Root(i);
                if (!baseGroups.TryGetValue(r, out var list))
                {
                    baseGroups.Set(r, list = []);
                }

                list.Add(entries[i]);
            }

            var groupStints = new OrderedMap<int, List<Stint>>();
            foreach (var (r, list) in baseGroups.Entries())
            {
                groupStints.Set(r, [DescribeOpcCluster(list, currentYear)]);
            }

            var groupTransferKey = new Dictionary<int, string>();
            var blockedPairs = new HashSet<(int, int)>();
            var rejectedCandidates = new List<(List<int> MemberRoots, string Reason)>();
            static (int, int) PairId(int a, int b) => a < b ? (a, b) : (b, a);

            foreach (var pass in new[] { "cccd", "cmnd", "bhyt", "demoDx" })
            {
                var byVal = new OrderedMap<string, OrderedSet<int>>();
                foreach (var (r, stints) in groupStints.Entries())
                {
                    var live = Root(r);
                    if (live != r)
                    {
                        continue;
                    }

                    var vals = new OrderedSet<string>();
                    foreach (var s in stints)
                    {
                        foreach (var v in s.Values(pass))
                        {
                            vals.Add(v);
                        }
                    }

                    foreach (var v in vals)
                    {
                        if (!byVal.TryGetValue(v, out var set))
                        {
                            byVal.Set(v, set = new OrderedSet<int>());
                        }

                        set.Add(live);
                    }
                }

                foreach (var rootSet in byVal.Values())
                {
                    var roots = rootSet.Select(Root).Distinct().ToList();
                    JsArray.Sort(roots, (a, b) => a.CompareTo(b));
                    if (roots.Count < 2)
                    {
                        continue;
                    }

                    if (!dedupWithinFile)
                    {
                        var allSrc = new HashSet<int>();
                        foreach (var r in roots)
                        {
                            allSrc.UnionWith(srcSets[r]);
                        }

                        if (allSrc.Count < 2)
                        {
                            continue;
                        }
                    }

                    var blocked = false;
                    for (var i = 0; i < roots.Count && !blocked; i++)
                    {
                        for (var j = i + 1; j < roots.Count; j++)
                        {
                            if (blockedPairs.Contains(PairId(roots[i], roots[j])))
                            {
                                blocked = true;
                                break;
                            }
                        }
                    }

                    if (blocked)
                    {
                        continue;
                    }

                    var allStints = roots.SelectMany(r => groupStints.GetValueOrDefault(r) ?? []).ToList();
                    var reason = ValidateTransferGroup(roots, allStints);
                    if (reason is not null)
                    {
                        for (var i = 0; i < roots.Count; i++)
                        {
                            for (var j = i + 1; j < roots.Count; j++)
                            {
                                blockedPairs.Add(PairId(roots[i], roots[j]));
                            }
                        }

                        rejectedCandidates.Add((roots, reason));
                        continue;
                    }

                    var existingKey = roots.Select(r => groupTransferKey.GetValueOrDefault(r)).FirstOrDefault(k => !string.IsNullOrEmpty(k)) ?? pass;
                    var anchor = roots[0];
                    for (var k = 1; k < roots.Count; k++)
                    {
                        var target = Root(roots[k]);
                        anchor = Root(anchor);
                        if (anchor == target)
                        {
                            continue;
                        }

                        List<Stint> mergedStints = [.. groupStints.GetValueOrDefault(anchor) ?? [], .. groupStints.GetValueOrDefault(target) ?? []];
                        parent[target] = anchor;
                        srcSets[anchor].UnionWith(srcSets[target]);
                        facSets[anchor].UnionWith(facSets[target]);
                        groupStints.Set(anchor, mergedStints);
                        groupStints.Delete(target);
                        groupTransferKey.Remove(target);
                    }

                    groupTransferKey[Root(anchor)] = existingKey;
                }
            }

            var groups = new OrderedMap<int, List<Entry>>();
            for (var i = 0; i < entries.Count; i++)
            {
                var id = Root(i);
                if (!groups.TryGetValue(id, out var list))
                {
                    groups.Set(id, list = []);
                }

                list.Add(entries[i]);
            }

            var patientSrcSets = new List<HashSet<int>>();
            var rootToPatientIdx = new Dictionary<int, int>();
            var mergedPatientsCount = 0;
            var withinFileDuplicateRows = 0;
            var crossFileDuplicateRows = 0;
            var transferMergedCount = 0;
            var transferMergedByKey = EmptyTransferByKey();
            var patients = new List<HmedPatient>();
            foreach (var (compRoot, group) in groups.Entries())
            {
                var idx = patients.Count;
                rootToPatientIdx[compRoot] = idx;
                var transferKey = groupTransferKey.GetValueOrDefault(compRoot) ?? "";
                if (transferKey.Length > 0)
                {
                    transferMergedCount++;
                    transferMergedByKey[transferKey] = transferMergedByKey.GetValueOrDefault(transferKey) + 1;
                }

                var srcIdxSet = new HashSet<int>(group.Select(g => g.SrcIdx));
                patientSrcSets.Add(srcIdxSet);
                var bySrcCount = new Dictionary<int, int>();
                foreach (var g in group)
                {
                    bySrcCount[g.SrcIdx] = bySrcCount.GetValueOrDefault(g.SrcIdx) + 1;
                }

                foreach (var c in bySrcCount.Values)
                {
                    if (c > 1)
                    {
                        withinFileDuplicateRows += c - 1;
                    }
                }

                if (srcIdxSet.Count >= 2)
                {
                    mergedPatientsCount++;
                    crossFileDuplicateRows += srcIdxSet.Count - 1;
                }

                patients.Add(MergeGroup(group, idx, transferKey, bySrcCount.Values.Any(c => c > 1)));
            }

            var (suspectedGroups, suspectedByReason) = Suspected(patients, patientSrcSets, rootToPatientIdx, rejectedCandidates);

            List<string> Union(Func<HmedFileMeta, List<string>> field) =>
                JsArray.SortedStrings(sourceList.SelectMany(s => field(s.Parsed.Meta)).Distinct());

            var fileDates = sourceList.Select(s => NormalizeDate(s.Parsed.Meta.MaxVisitDate)).Where(d => d.Length > 0).ToList();
            var maxVisitDate = IsoMax(fileDates);
            var minMaxVisitDate = IsoMin(fileDates);
            var maxDateSpreadDays = minMaxVisitDate.Length > 0 && maxVisitDate.Length > 0 ? DaysBetween(minMaxVisitDate, maxVisitDate)!.Value : 0;
            return new HmedMerged
            {
                Patients = patients,
                Meta = new HmedMergedMeta
                {
                    Facilities = Union(m => m.Facilities),
                    Provinces = Union(m => m.Provinces),
                    SheetsFound = Union(m => m.SheetsFound),
                    MaxVisitDate = maxVisitDate,
                    MinMaxVisitDate = minMaxVisitDate,
                    MaxDateSpreadDays = maxDateSpreadDays,
                    DateSpreadWarning = fileDates.Count >= 2 && maxDateSpreadDays > 30,
                    FileCount = sourceList.Count,
                    Files = fileNames,
                    DuplicateRows = entries.Count - patients.Count,
                    WithinFileDuplicateRows = withinFileDuplicateRows,
                    MergedPatientsCount = mergedPatientsCount,
                    CrossFileDuplicateRows = crossFileDuplicateRows,
                    TransferMergedCount = transferMergedCount,
                    TransferMergedByKey = transferMergedByKey,
                    SuspectedDuplicates = suspectedGroups.Count,
                    SuspectedByReason = suspectedByReason,
                    SuspectedGroups = suspectedGroups,
                },
            };
        }

        // compareRankedRows
        private static int CompareRankedRows((string Rank, HmedPatient Row) a, (string Rank, HmedPatient Row) b)
        {
            var outA = TransferOut().IsMatch(Fold(a.Row.EndReason));
            var outB = TransferOut().IsMatch(Fold(b.Row.EndReason));
            if (outA != outB)
            {
                static string Activity(HmedPatient r) =>
                    IsoMax([NormalizeDate(r.LastVisitDate), NormalizeDate(r.EndDate), NormalizeDate(Or(r.TransferFromDate, r.ArvDate))]);
                var actA = Activity(a.Row);
                var actB = Activity(b.Row);
                if (outA && !outB && actB.Length > 0 && (actA.Length == 0 || string.CompareOrdinal(actB, actA) >= 0))
                {
                    return 1;
                }

                if (outB && !outA && actA.Length > 0 && (actB.Length == 0 || string.CompareOrdinal(actA, actB) >= 0))
                {
                    return -1;
                }
            }

            return JsCollator.Compare(b.Rank, a.Rank);
        }

        private static List<T> DedupBy<T>(IEnumerable<T> items, Func<T, string> sig)
        {
            var seen = new HashSet<string>(StringComparer.Ordinal);
            var result = new List<T>();
            foreach (var item in items)
            {
                if (item is not null && seen.Add(sig(item)))
                {
                    result.Add(item);
                }
            }

            return result;
        }

        private int IdPriority(HmedPatient p, HmedPatient row)
        {
            var val = NormalizeId(Or(p.Id, p.Cccd, p.Cmnd));
            if (val.Length == 0)
            {
                return 0;
            }

            var chk = ValidateIdOpc(val, Or(p.Sex, row.Sex), p.BirthYear is { } y && y != 0 ? y : row.BirthYear, currentYear);
            if (chk.Kind == "CCCD12" && chk.Flags.Count == 0)
            {
                return 3;
            }

            return chk.Kind == "CMND9" ? 2 : 1;
        }

        private static string Fill(string current, string other) => current.Length == 0 && other.Length > 0 ? other : current;

        private HmedPatient MergeGroup(List<Entry> group, int idx, string transferKey, bool sameFileMerged)
        {
            var sourceFile = new OrderedSet<string>();
            foreach (var g in JsArray.Sorted(group, (a, b) => a.SrcIdx.CompareTo(b.SrcIdx)))
            {
                foreach (var f in g.Row.SourceFile.Count > 0 ? g.Row.SourceFile : [g.FileName])
                {
                    if (f.Length > 0)
                    {
                        sourceFile.Add(f);
                    }
                }
            }

            var ranked = group.Select(g => (Rank: EpisodeRank(Ep.Of(g.Row)), g.Row)).ToList();
            JsArray.Sort(ranked, CompareRankedRows);
            var row = ranked[0].Row.Copy();
            row.Idx = idx;
            row.DuplicateUuid = group.Any(g => g.Row.DuplicateUuid) || (transferKey.Length == 0 && sameFileMerged);
            row.SourceFile = [.. sourceFile];

            // Ưu tiên giấy tờ hợp lệ nhất (CCCD 12 số hợp lệ > CMND 9 số > giá trị khác).
            var bestIdPri = IdPriority(row, row);
            foreach (var (_, other) in ranked.Skip(1))
            {
                var pri = IdPriority(other, row);
                if (pri > bestIdPri)
                {
                    row.Id = NormalizeId(Or(other.Id, other.Cccd, other.Cmnd));
                    bestIdPri = pri;
                }

                row.Uuid = Fill(row.Uuid, other.Uuid);
                row.CaseCode = Fill(row.CaseCode, other.CaseCode);
                row.Name = Fill(row.Name, other.Name);
                row.Sex = Fill(row.Sex, other.Sex);
                if ((row.BirthYear ?? 0) == 0 && (other.BirthYear ?? 0) != 0)
                {
                    row.BirthYear = other.BirthYear;
                }

                row.Bhyt = Fill(row.Bhyt, other.Bhyt);
                row.BhytExpiry = Fill(row.BhytExpiry, other.BhytExpiry);
                row.DxDate = Fill(row.DxDate, other.DxDate);
                row.DxFacility = Fill(row.DxFacility, other.DxFacility);
                row.Risk = Fill(row.Risk, other.Risk);
                row.PermProvince = Fill(row.PermProvince, other.PermProvince);
                row.PermCommune = Fill(row.PermCommune, other.PermCommune);
                row.PermAddress = Fill(row.PermAddress, other.PermAddress);
                row.CurProvince = Fill(row.CurProvince, other.CurProvince);
                row.CurCommune = Fill(row.CurCommune, other.CurCommune);
                row.CurAddress = Fill(row.CurAddress, other.CurAddress);
            }

            row.IdCheck = ValidateIdOpc(row.Id, row.Sex, row.BirthYear, currentYear);
            row.Cccd = row.IdCheck.Kind == "CCCD12" ? row.Id : "";
            row.Cmnd = row.IdCheck.Kind == "CMND9" ? row.Id : "";

            // Gộp và khử trùng lịch sử đợt điều trị, lần khám và TLVR.
            var rawEpisodes = group.SelectMany(g =>
            {
                var r = g.Row;
                if (r.EpisodeHistory.Count > 0)
                {
                    return r.EpisodeHistory;
                }

                return r.HasEpisode
                    ? [new HmedEpisode
                    {
                        PatientType = r.PatientType,
                        StartDate = Or(r.ArvDate, r.FirstArvDate, ""),
                        FirstArvDate = r.FirstArvDate,
                        EndDate = r.EndDate,
                        EndReason = r.EndReason,
                        LastVisitDate = r.LastVisitDate,
                        NextVisitDate = r.NextVisitDate,
                        TransferFromDate = r.TransferFromDate,
                        TransferToFacility = r.TransferToFacility,
                        Facility = r.Facility,
                        Province = r.Province,
                        Regimen = r.Regimen,
                        Vl = r.Vl,
                        VlDate = r.VlDate,
                        DxDate = r.DxDate,
                    }]
                    : new List<HmedEpisode>();
            });
            row.EpisodeHistory = JsArray.Sorted(
                DedupBy(rawEpisodes, e => string.Join("|",
                    NormalizeDate(e.StartDate), NormalizeDate(e.TransferFromDate), NormalizeDate(e.EndDate), Fold(e.EndReason),
                    NormalizeDate(e.LastVisitDate), NormalizeDate(e.NextVisitDate), Key(e.Facility), Fold(e.PatientType))),
                (a, b) => JsCollator.Compare(EpisodeRank(Ep.Of(a)), EpisodeRank(Ep.Of(b))));

            var visitMap = new OrderedMap<string, HmedVisit>();
            foreach (var g in group)
            {
                foreach (var v in g.Row.Visits)
                {
                    var sig = string.Join("|", NormalizeDate(v.Date), NormalizeDate(v.StartDate), NormalizeDate(v.NextDate), Fold(v.Regimen));
                    if (!visitMap.TryGetValue(sig, out var prev))
                    {
                        visitMap.Set(sig, v.Copy());
                    }
                    else if (v.Screened)
                    {
                        prev.Screened = true;
                    }
                }
            }

            row.Visits = JsArray.Sorted(visitMap.Values(), (a, b) => JsCollator.Compare(a.Date, b.Date));
            row.VisitDates = JsArray.SortedStrings(
                group.SelectMany(g => g.Row.VisitDates).Concat(row.Visits.Select(v => v.Date)).Where(d => d.Length > 0).Distinct());

            // Cập nhật ngày khám, hẹn mới nhất cho đợt đang chọn từ danh sách lần khám đã gộp.
            var winBegin = NormalizeDate(Or(row.TransferFromDate, row.ArvDate, row.FirstArvDate));
            var winVisits = row.Visits.Where(v => v.Date.Length > 0 && (winBegin.Length == 0 || string.CompareOrdinal(v.Date, winBegin) >= 0) &&
                (v.StartDate.Length == 0 || row.ArvDate.Length == 0 || v.StartDate == row.ArvDate || v.StartDate == winBegin)).ToList();
            var latestWinVisit = winVisits.Count > 0 ? winVisits[^1] : null;
            if (latestWinVisit is not null && string.CompareOrdinal(latestWinVisit.Date, row.LastVisitDate) > 0)
            {
                row.LastVisitDate = latestWinVisit.Date;
                if (latestWinVisit.NextDate.Length > 0)
                {
                    row.NextVisitDate = latestWinVisit.NextDate;
                }

                if (latestWinVisit.Regimen.Length > 0)
                {
                    row.Regimen = latestWinVisit.Regimen;
                }
            }
            else if (latestWinVisit is not null && latestWinVisit.Date == row.LastVisitDate && row.NextVisitDate.Length == 0 &&
                latestWinVisit.NextDate.Length > 0)
            {
                row.NextVisitDate = latestWinVisit.NextDate;
            }

            row.FirstArvDate = IsoMin([.. group.Select(g => g.Row.FirstArvDate), .. row.EpisodeHistory.Select(e => Or(e.FirstArvDate, e.StartDate))]);
            var earliestEp = row.EpisodeHistory.FirstOrDefault(e => e.StartDate == row.FirstArvDate);
            var newFirst = group.Where(g => g.Row.FirstArvDate == row.FirstArvDate &&
                NewPatient().IsMatch(Fold(Or(g.Row.FirstPatientType, g.Row.PatientType)))).Select(g => g.Row).FirstOrDefault();
            row.FirstPatientType = newFirst is not null
                ? Or(newFirst.FirstPatientType, newFirst.PatientType)
                : Or(earliestEp?.PatientType, ranked[^1].Row.FirstPatientType, row.FirstPatientType, row.PatientType);

            row.ViralLoads = DedupBy(group.SelectMany(g => g.Row.ViralLoads),
                lab => string.Join("|", NormalizeDate(lab.Date), Clean(lab.Result), Clean(lab.Detail)));
            HmedLab? last = null;
            foreach (var lab in row.ViralLoads)
            {
                if (last is null || string.CompareOrdinal(lab.Date, last.Date) > 0)
                {
                    last = lab;
                }
            }

            row.LastVL = last;
            row.TbScreened = group.Any(g => g.Row.TbScreened);
            row.TbTreated = group.Any(g => g.Row.TbTreated);
            row.TbStarts = group.All(g => g.Row.TbStarts is null)
                ? null
                : HmedTbStart.Sorted(group.SelectMany(g => g.Row.TbStarts ?? []));
            row.TbStartsPartial = row.TbStarts is not null && group.Any(g => !g.Row.TbStartsComplete);
            if (group.Any(g => g.Row.LtbiTreated == true))
            {
                row.LtbiTreated = true;
            }

            if (group.Any(g => g.Row.LtbiCompleted == true))
            {
                row.LtbiCompleted = true;
            }

            return row;
        }

        // Khóa ghép nhiều chuỗi, không lẫn giữa các bộ khác nhau (thay cho JSON.stringify của HEAD 1.0).
        private static string Join(params string[] parts)
        {
            var sb = new StringBuilder();
            foreach (var p in parts)
            {
                sb.Append(p.Replace("\\", "\\\\", StringComparison.Ordinal).Replace("|", "\\|", StringComparison.Ordinal)).Append('|');
            }

            return sb.ToString();
        }

        // Bước 3: nghi trùng (không tự gộp, chỉ đếm và ghi lý do theo nhóm).
        private (List<HmedSuspectedGroup> Groups, Dictionary<string, int> ByReason) Suspected(
            List<HmedPatient> patients, List<HashSet<int>> patientSrcSets, Dictionary<int, int> rootToPatientIdx,
            List<(List<int> MemberRoots, string Reason)> rejectedCandidates)
        {
            var suspectedGroups = new List<HmedSuspectedGroup>();
            var suspectedByReason = new Dictionary<string, int>(StringComparer.Ordinal);
            if (patients.Count < 2 || !(dedupWithinFile || sourceList.Count >= 2))
            {
                return (suspectedGroups, suspectedByReason);
            }

            var suspParent = Enumerable.Range(0, patients.Count).ToArray();
            int SuspRoot(int x)
            {
                while (suspParent[x] != x)
                {
                    suspParent[x] = suspParent[suspParent[x]];
                    x = suspParent[x];
                }

                return x;
            }

            var suspReasons = new Dictionary<int, OrderedSet<string>>();
            void LinkSuspected(List<int> idxs, string reason)
            {
                if (idxs.Count < 2)
                {
                    return;
                }

                var anchor = SuspRoot(idxs[0]);
                if (!suspReasons.ContainsKey(anchor))
                {
                    suspReasons[anchor] = new OrderedSet<string>();
                }

                for (var k = 1; k < idxs.Count; k++)
                {
                    var rb = SuspRoot(idxs[k]);
                    anchor = SuspRoot(anchor);
                    if (anchor != rb)
                    {
                        suspParent[rb] = anchor;
                        if (suspReasons.TryGetValue(rb, out var moved))
                        {
                            foreach (var r in moved)
                            {
                                suspReasons[anchor].Add(r);
                            }
                        }
                    }
                }

                suspReasons[SuspRoot(anchor)].Add(reason);
            }

            bool FromOneFile(IEnumerable<int> idxs)
            {
                var allSrc = new HashSet<int>();
                foreach (var pi in idxs)
                {
                    allSrc.UnionWith(patientSrcSets[pi]);
                }

                return allSrc.Count < 2;
            }

            // 3a. Các nhóm bị từ chối ở bước nối ca chuyển OPC.
            foreach (var (memberRoots, reason) in rejectedCandidates)
            {
                var pIdxs = new OrderedSet<int>();
                foreach (var r in memberRoots)
                {
                    if (rootToPatientIdx.TryGetValue(Root(r), out var pi))
                    {
                        pIdxs.Add(pi);
                    }
                }

                if (pIdxs.Count < 2 || (!dedupWithinFile && FromOneFile(pIdxs)))
                {
                    continue;
                }

                LinkSuspected([.. pIdxs], reason);
            }

            // 3b. Trùng số 9/12 chữ số, và khớp mơ hồ theo họ tên + năm sinh + giới + địa chỉ.
            var rawIdBuckets = new OrderedMap<string, List<int>>();
            var addrBuckets = new OrderedMap<string, List<int>>();
            static void PushBucket(OrderedMap<string, List<int>> map, string k, int pIdx)
            {
                if (!map.TryGetValue(k, out var list))
                {
                    map.Set(k, list = []);
                }

                list.Add(pIdx);
            }

            for (var i = 0; i < patients.Count; i++)
            {
                var p = patients[i];
                var id = NormalizeId(Or(p.Id, p.Cccd, p.Cmnd));
                if ((Nine().IsMatch(id) && !SameNine().IsMatch(id)) || (Twelve().IsMatch(id) && !SameTwelve().IsMatch(id)))
                {
                    PushBucket(rawIdBuckets, id, i);
                }

                var nk = IsUnknown(p.Name) ? "" : Key(p.Name);
                var sx = CountrySex(p.Sex);
                if (nk.Length > 0 && sx.Length > 0 && p.BirthYear is { } by && by != 0)
                {
                    var year = JsNumber.ToString(by);
                    var pp = NormalizeAddress(p.PermProvince);
                    var pc = NormalizeAddress(p.PermCommune);
                    if (pp.Length > 0 && pc.Length > 0)
                    {
                        PushBucket(addrBuckets, "perm:" + Join(nk, year, sx, pp, pc), i);
                    }

                    var cp = NormalizeAddress(p.CurProvince);
                    var cc = NormalizeAddress(p.CurCommune);
                    if (cp.Length > 0 && cc.Length > 0)
                    {
                        PushBucket(addrBuckets, "cur:" + Join(nk, year, sx, cp, cc), i);
                    }
                }
            }

            static string ValidCccd(HmedPatient p) => p.IdCheck.Kind == "CCCD12" && p.IdCheck.Flags.Count == 0 ? p.Cccd : "";

            foreach (var idxs in rawIdBuckets.Values())
            {
                if (idxs.Count < 2 || (!dedupWithinFile && FromOneFile(idxs)))
                {
                    continue;
                }

                if (idxs.All(pi => SuspRoot(pi) == SuspRoot(idxs[0])))
                {
                    continue;
                }

                var names = idxs.Select(pi => IsUnknown(patients[pi].Name) ? "" : Key(patients[pi].Name)).Where(n => n.Length > 0).ToHashSet();
                var sexes = idxs.Select(pi => CountrySex(patients[pi].Sex)).Where(s => s.Length > 0).ToHashSet();
                var years = idxs.Select(pi => patients[pi].BirthYear ?? 0).Where(y => y != 0).ToHashSet();
                var facs = idxs.Select(pi => Key(patients[pi].Facility)).Where(f => f.Length > 0).ToList();
                var reason = "khớp nhiều hồ sơ";
                var conflict = names.Count > 1 || sexes.Count > 1 || years.Count > 1;
                if (idxs.Count == 2)
                {
                    reason = conflict ? "mâu thuẫn thông tin" : facs.Count == 2 && facs[0] == facs[1] ? "cùng cơ sở" : "đợt điều trị chồng lấn";
                }
                else if (conflict)
                {
                    reason = "mâu thuẫn thông tin";
                }

                LinkSuspected(idxs, reason);
            }

            foreach (var idxs in addrBuckets.Values())
            {
                if (idxs.Count < 2)
                {
                    continue;
                }

                for (var a = 0; a < idxs.Count; a++)
                {
                    for (var b = a + 1; b < idxs.Count; b++)
                    {
                        var ia = idxs[a];
                        var ib = idxs[b];
                        if (SuspRoot(ia) == SuspRoot(ib))
                        {
                            continue;
                        }

                        if (!dedupWithinFile && patientSrcSets[ia].Overlaps(patientSrcSets[ib]))
                        {
                            continue;
                        }

                        var ca = ValidCccd(patients[ia]);
                        var cb = ValidCccd(patients[ib]);
                        if (ca.Length > 0 && cb.Length > 0 && ca != cb)
                        {
                            continue;
                        }

                        var ba = ValidBhytOf(patients[ia].Bhyt);
                        var bb = ValidBhytOf(patients[ib].Bhyt);
                        if (ba.Length > 0 && bb.Length > 0 && ba != bb)
                        {
                            continue;
                        }

                        LinkSuspected([ia, ib], "khớp mơ hồ theo địa chỉ");
                    }
                }
            }

            var comp = new OrderedMap<int, List<int>>();
            for (var i = 0; i < patients.Count; i++)
            {
                var r = SuspRoot(i);
                if (!comp.TryGetValue(r, out var members))
                {
                    comp.Set(r, members = []);
                }

                members.Add(i);
            }

            foreach (var (r, members) in comp.Entries())
            {
                if (members.Count < 2)
                {
                    continue;
                }

                var reasons = suspReasons.TryGetValue(r, out var set) ? set.ToList() : [];
                var primary = SuspectedReasonOrder.FirstOrDefault(reasons.Contains) ?? (reasons.Count > 0 ? reasons[0] : "khớp nhiều hồ sơ");
                suspectedByReason[primary] = suspectedByReason.GetValueOrDefault(primary) + 1;
                members.Sort();
                suspectedGroups.Add(new HmedSuspectedGroup { PatientIdxs = members, Reason = primary, Reasons = reasons });
            }

            return (suspectedGroups, suspectedByReason);
        }
    }

    /// <summary>
    /// <c>formatHmedSummary(meta, totalPatients, fileCount)</c>: "Đã nạp … file · … bệnh nhân · gộp … · nối … ca chuyển OPC
    /// (…) · … nghi trùng (…)".
    /// </summary>
    public static string Summary(HmedMergedMeta meta, int totalPatients, int fileCount)
    {
        static string Fmt(double v) => ViLocale.Number(JsNumber.Round(v));
        var keyParts = TransferKeyOrder
            .Where(k => meta.TransferMergedByKey.GetValueOrDefault(k.Id) > 0)
            .Select(k => k.Label + " " + Fmt(meta.TransferMergedByKey[k.Id]))
            .ToList();
        var transferPart = "nối " + Fmt(meta.TransferMergedCount) + " ca chuyển OPC" + (keyParts.Count > 0 ? " (" + string.Join(" · ", keyParts) + ")" : "");
        var known = new HashSet<string>(SuspectedReasonOrder, StringComparer.Ordinal);
        var orderedReasons = SuspectedReasonOrder.Concat(JsArray.SortedStrings(meta.SuspectedByReason.Keys.Where(r => !known.Contains(r))));
        var reasonParts = orderedReasons
            .Where(r => meta.SuspectedByReason.GetValueOrDefault(r) > 0)
            .Select(r => r + " " + Fmt(meta.SuspectedByReason[r]))
            .ToList();
        var suspectedPart = Fmt(meta.SuspectedDuplicates) + " nghi trùng" + (reasonParts.Count > 0 ? " (" + string.Join(" · ", reasonParts) + ")" : "");
        return "Đã nạp " + Fmt(fileCount) + " file · " + Fmt(totalPatients) + " bệnh nhân · gộp " + Fmt(meta.MergedPatientsCount) +
            " bệnh nhân trùng giữa các file · " + transferPart + " · " + suspectedPart;
    }
}
