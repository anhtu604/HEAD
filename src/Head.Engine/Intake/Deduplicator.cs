using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Dates;
using Head.Engine.Text;

namespace Head.Engine.Intake;

/// <summary>Quyết định gỡ trùng của người dùng: hai dòng (theo số dòng nguồn) không được gộp ở bước <paramref name="Step"/>.</summary>
public sealed record DedupPair(string Step, int SrcA, int SrcB);

/// <summary>Khóa hiển thị của một nhóm trùng, lấy từ dòng giữ lại sau khi bổ sung ô trống.</summary>
public sealed record DedupKeyParts(string Name, string Sex, string Birth, string StepValue);

/// <summary>Một nhóm trùng đã gộp (<c>auditEntry</c> của HEAD 1.0).</summary>
/// <param name="Step">Bước gộp: CCCD, CMND hoặc XNKĐ.</param>
/// <param name="Key">Khóa so trùng đã chuẩn hóa (họ tên|giới|năm sinh|giá trị bước).</param>
/// <param name="KeyParts">Khóa hiển thị.</param>
/// <param name="Master">Dòng nguồn được giữ.</param>
/// <param name="Members">Dòng giữ và các dòng bị gộp ở bước này.</param>
/// <param name="Rows">Mọi dòng nguồn đã dồn vào dòng giữ, kể cả từ bước trước.</param>
/// <param name="Removed">Các dòng bị gộp ở bước này.</param>
/// <param name="Filled">Ô trống của dòng giữ được bổ sung: cột và dòng nguồn lấy giá trị, theo thứ tự khóa của đối tượng JS.</param>
public sealed record DedupGroup(
    string Step,
    string Key,
    DedupKeyParts KeyParts,
    int Master,
    IReadOnlyList<int> Members,
    IReadOnlyList<int> Rows,
    IReadOnlyList<int> Removed,
    IReadOnlyList<KeyValuePair<string, int>> Filled);

/// <summary>Kết quả gộp trùng: các dòng còn lại (đã bổ sung ô trống), số dòng nguồn của chúng và các nhóm đã gộp.</summary>
public sealed record DedupResult(IReadOnlyList<ImportedRow> Rows, IReadOnlyList<int> Srcs, IReadOnlyList<DedupGroup> Audit);

/// <summary>
/// Gộp trùng 3 bước của HEAD 1.0 (legacy/src/app.js, khối <c>@dedup-engine</c>, hàm <c>dedupRows</c> gọi qua <c>wi</c>):
/// lần lượt theo CCCD, CMND, Ngày XNKĐ, mỗi bước so trùng theo họ tên + giới + năm sinh + giá trị bước đã chuẩn hóa.
/// Dòng giữ là dòng có Ngày XNKĐ sớm nhất (không có thì dòng đứng trước); ô trống của dòng giữ lấy từ dòng có Ngày XNKĐ
/// muộn nhất có giá trị.
/// </summary>
public static class Deduplicator
{
    public const string StepCccd = "CCCD";
    public const string StepCmnd = "CMND";
    public const string StepDx = "XNKĐ";

    private static readonly string[] Steps = [StepCccd, StepCmnd, StepDx];

    /// <summary>Một dòng đang xét. Ngày XNKĐ được đọc một lần rồi giữ nguyên (<c>r._dx</c>), kể cả khi ô sau đó được bổ sung.</summary>
    private sealed class Item(string?[] values, bool[]? missing, int src)
    {
        public readonly string?[] Values = values;
        public readonly bool[]? Missing = missing;
        public readonly int Src = src;
        public readonly List<int> Merged = [src];
        public bool DxRead;
        public DateOnly? Dx;

        /// <summary>
        /// Phần họ tên|giới|năm sinh của khóa so trùng ("" khi thiếu một phần), tính ở bước đầu rồi dùng lại. Ba ô này không
        /// đổi qua các bước: chỉ ô trống của dòng giữ được bổ sung (Clean rỗng), mà dòng giữ thuộc một nhóm nên ba ô đều có
        /// AlnumKey khác rỗng, tức Clean khác rỗng.
        /// </summary>
        public string? Person;

        public string? Get(int col) => col < 0 || (Missing is { } m && m[col]) ? null : Values[col];

        public void Set(int col, string? value)
        {
            Values[col] = value;
            if (Missing is { } m)
            {
                m[col] = false;
            }
        }
    }

    private readonly record struct Entry(Item Z, int I);

    /// <param name="columns">Cột của bảng, theo chỉ số của <see cref="ImportedRow.Values"/>.</param>
    /// <param name="keys">Các cột được bổ sung ô trống (<c>Object.keys</c> của dòng đầu).</param>
    /// <param name="rows">Các dòng (đã loại ca phụ).</param>
    /// <param name="map">Cột nhận diện được.</param>
    /// <param name="srcs">Số dòng nguồn của từng dòng.</param>
    /// <param name="exclusions">Quyết định gỡ trùng.</param>
    public static DedupResult Run(
        IReadOnlyList<string> columns,
        IReadOnlyList<string> keys,
        IReadOnlyList<ImportedRow> rows,
        ColumnMap map,
        IReadOnlyList<int> srcs,
        IEnumerable<DedupPair>? exclusions = null)
    {
        var table = new TableColumns(columns);
        var exclSet = NormalizeExclusions(exclusions);
        var keyCols = keys.Select(table.IndexOf).ToArray();
        var nameCol = table.IndexOf(map.Name);
        var sexCol = table.IndexOf(map.Sex);
        var birthCol = table.IndexOf(map.Birth);
        var dxCol = table.IndexOf(map.Dx);

        var items = new List<Item>(rows.Count);
        for (var o = 0; o < rows.Count; o++)
        {
            items.Add(new Item((string?[])rows[o].Values.Clone(), (bool[]?)rows[o].Missing?.Clone(), srcs[o]));
        }

        var audit = new List<DedupGroup>();

        DateOnly? DxOf(Item r)
        {
            if (map.Dx.Length == 0)
            {
                return null;
            }

            if (!r.DxRead)
            {
                r.Dx = ViDateParser.Parse(r.Get(dxCol));
                r.DxRead = true;
            }

            return r.Dx;
        }

        int CompareMaster(Entry v, Entry w)
        {
            var b = DxOf(v.Z);
            var t = DxOf(w.Z);
            return b is { } bd && t is { } td ? bd.CompareTo(td) : b is not null ? -1 : t is not null ? 1 : v.Z.Src.CompareTo(w.Z.Src);
        }

        double LatestKey(Entry v) => DxOf(v.Z) is { } d ? JsLocalTime.FromLocal(d.Year, d.Month - 1, d.Day) : 0;

        (List<int> RemovedIdxs, DedupGroup Entry)? MergeCluster(string step, int keyCol, string keyNorm, List<Entry> d)
        {
            if (d.Count < 2)
            {
                return null;
            }

            var u = d[0].Z;
            var g = d.OrderByDescending(LatestKey).ToList();
            var filled = new List<KeyValuePair<string, int>>();
            for (var k = 0; k < keys.Count; k++)
            {
                var col = keyCols[k];
                if (TextNormalizer.Clean(u.Get(col)).Length != 0)
                {
                    continue;
                }

                foreach (var b in g)
                {
                    if (TextNormalizer.Clean(b.Z.Get(col)).Length != 0)
                    {
                        if (col >= 0)
                        {
                            u.Set(col, b.Z.Get(col));
                        }

                        filled.Add(new(keys[k], b.Z.Src));
                        break;
                    }
                }
            }

            var removedIdxs = new List<int>();
            var removed = new List<int>();
            var members = new List<int> { u.Src };
            foreach (var v in d.Skip(1))
            {
                removedIdxs.Add(v.I);
                removed.Add(v.Z.Src);
                members.Add(v.Z.Src);
                u.Merged.AddRange(v.Z.Merged);
            }

            var stepDate = step == StepDx ? ViDateParser.Parse(u.Get(keyCol)) : null;
            var keyParts = new DedupKeyParts(
                map.Name.Length > 0 ? TextNormalizer.Clean(u.Get(nameCol)) : "",
                map.Sex.Length > 0 ? TextNormalizer.Clean(u.Get(sexCol)) : "",
                map.Birth.Length > 0 ? TextNormalizer.Clean(u.Get(birthCol)) : "",
                step == StepDx && stepDate is { } sd ? FormatVi(sd) : TextNormalizer.Clean(u.Get(keyCol)));
            return (removedIdxs, new DedupGroup(
                step, keyNorm, keyParts, u.Src, members, u.Merged.Distinct().ToArray(), removed, JsKeyOrder(filled)));
        }

        foreach (var (step, colName) in new[] { (StepCccd, map.Cccd), (StepCmnd, map.Cmnd), (StepDx, map.Dx) })
        {
            if (colName.Length == 0)
            {
                continue;
            }

            var col = table.IndexOf(colName);
            var groups = new Dictionary<string, List<int>>(StringComparer.Ordinal);
            var order = new List<string>();

            // Khóa của từng dòng chỉ phụ thuộc dòng đó nên tính song song; gom nhóm vẫn theo thứ tự dòng.
            var stepKeys = Concurrent.Map(items, (h, _) =>
            {
                if (h.Person is null)
                {
                    var u = TextNormalizer.AlnumKey(h.Get(nameCol));
                    var g = TextNormalizer.AlnumKey(h.Get(sexCol));
                    var p = TextNormalizer.AlnumKey(h.Get(birthCol));
                    h.Person = u.Length > 0 && g.Length > 0 && p.Length > 0 ? u + "|" + g + "|" + p : "";
                }

                if (h.Person.Length == 0)
                {
                    return null;
                }

                var v = step == StepDx
                    ? ViDateParser.Parse(h.Get(col)) is { } date ? FormatIso(date) : ""
                    : TextNormalizer.AlnumKey(h.Get(col));
                return v.Length > 0 ? h.Person + "|" + v : null;
            });

            for (var d = 0; d < items.Count; d++)
            {
                if (stepKeys[d] is { } key)
                {
                    if (groups.TryGetValue(key, out var list))
                    {
                        list.Add(d);
                    }
                    else
                    {
                        groups[key] = [d];
                        order.Add(key);
                    }
                }
            }

            var drop = new HashSet<int>();
            foreach (var keyNorm in order)
            {
                var h = groups[keyNorm];
                if (h.Count < 2)
                {
                    continue;
                }

                var sorted = h.Select(v => new Entry(items[v], v)).OrderBy(x => x, Comparer<Entry>.Create(CompareMaster)).ToList();
                List<List<Entry>> clusters;
                if (exclSet.Count == 0)
                {
                    clusters = [sorted];
                }
                else
                {
                    clusters = [];
                    foreach (var item in sorted)
                    {
                        var placed = false;
                        foreach (var cluster in clusters)
                        {
                            if (!cluster.Any(existing => HasPairConflict(step, existing.Z.Merged, item.Z.Merged, exclSet)))
                            {
                                cluster.Add(item);
                                placed = true;
                                break;
                            }
                        }

                        if (!placed)
                        {
                            clusters.Add([item]);
                        }
                    }
                }

                foreach (var cluster in clusters)
                {
                    if (MergeCluster(step, col, keyNorm, cluster) is { } res)
                    {
                        drop.UnionWith(res.RemovedIdxs);
                        audit.Add(res.Entry);
                    }
                }
            }

            items = items.Where((_, d) => !drop.Contains(d)).ToList();
        }

        return new DedupResult(
            items.Select(r => new ImportedRow(r.Values, r.Missing)).ToArray(),
            items.Select(r => r.Src).ToArray(),
            audit);
    }

    /// <summary><c>formatIso</c> (hàm <c>me</c>): yyyy-mm-dd.</summary>
    private static string FormatIso(DateOnly d) => $"{d.Year}-{d.Month:D2}-{d.Day:D2}";

    /// <summary><c>formatViDate</c>: dd/mm/yyyy.</summary>
    private static string FormatVi(DateOnly d) => $"{d.Day:D2}/{d.Month:D2}/{d.Year}";

    private static string PairKey(string step, int a, int b) => a < b ? $"{step}|{a}|{b}" : $"{step}|{b}|{a}";

    /// <summary><c>normalizeExclusionSet</c>: bỏ cặp sai bước hoặc trùng một dòng.</summary>
    private static HashSet<string> NormalizeExclusions(IEnumerable<DedupPair>? exclusions)
    {
        var set = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in exclusions ?? [])
        {
            if (Array.IndexOf(Steps, item.Step) >= 0 && item.SrcA != item.SrcB)
            {
                set.Add(PairKey(item.Step, item.SrcA, item.SrcB));
            }
        }

        return set;
    }

    private static bool HasPairConflict(string step, List<int> srcsA, List<int> srcsB, HashSet<string> exclSet)
    {
        foreach (var a in srcsA)
        {
            foreach (var b in srcsB)
            {
                if (a != b && exclSet.Contains(PairKey(step, a, b)))
                {
                    return true;
                }
            }
        }

        return false;
    }

    /// <summary>Thứ tự khóa của đối tượng JS: khóa là chỉ số mảng (số nguyên 0…2³²−2 dạng chuẩn) xếp tăng trước, còn lại theo thứ tự thêm.</summary>
    private static KeyValuePair<string, int>[] JsKeyOrder(List<KeyValuePair<string, int>> entries) =>
        entries.OrderBy(e => IsArrayIndex(e.Key, out var n) ? n : uint.MaxValue).ToArray();

    private static bool IsArrayIndex(string s, out uint value)
    {
        value = 0;
        if (s.Length is 0 or > 10 || (s.Length > 1 && s[0] == '0'))
        {
            return false;
        }

        ulong n = 0;
        foreach (var c in s)
        {
            if (c is < '0' or > '9')
            {
                return false;
            }

            n = (n * 10) + (uint)(c - '0');
        }

        if (n >= uint.MaxValue)
        {
            return false;
        }

        value = (uint)n;
        return true;
    }
}
