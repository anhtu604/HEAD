using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Text;

namespace Head.Engine.Intake;

/// <summary>Một hồ sơ trong nhóm nghi trùng: số dòng nguồn và Mã bệnh nhân (đã cắt khoảng trắng).</summary>
public sealed record SuspectMember(int Src, string PatientCode);

/// <summary>Nhóm nghi trùng: các hồ sơ cùng Họ tên + Năm sinh + Giới tính sau gộp trùng 3 bước.</summary>
public sealed record SuspectGroup(int GroupId, string Key, IReadOnlyList<SuspectMember> Members)
{
    /// <summary>Các hồ sơ khác trong nhóm của dòng <paramref name="src"/>.</summary>
    public IReadOnlyList<SuspectMember> PartnersOf(int src) => Members.Where(m => m.Src != src).ToArray();
}

/// <summary>Kết quả <c>findSuspectHtnsg</c>: các nhóm theo dòng nguồn nhỏ nhất, và nhóm của từng dòng theo thứ tự đó.</summary>
public sealed record SuspectHtnsg(IReadOnlyList<SuspectGroup> Groups, IReadOnlyList<KeyValuePair<int, SuspectGroup>> BySrc)
{
    public int GroupCount => Groups.Count;

    public int RecordCount => BySrc.Count;

    /// <summary>
    /// <c>findSuspectHtnsg</c> của HEAD 1.0 (khối <c>@dedup-engine</c>): trên dữ liệu đã gộp trùng, nhóm các hồ sơ có cùng
    /// khóa Họ tên|Năm sinh|Giới tính (bỏ dấu, chỉ giữ chữ và số); bỏ qua hồ sơ có một trong ba ô trống hoặc "không rõ".
    /// </summary>
    public static SuspectHtnsg Find(IReadOnlyList<string> columns, IReadOnlyList<ImportedRow> rows, IReadOnlyList<int> srcs, ColumnMap map)
    {
        if (rows.Count < 2 || map.Name.Length == 0 || map.Birth.Length == 0 || map.Sex.Length == 0)
        {
            return new SuspectHtnsg([], []);
        }

        var table = new TableColumns(columns);
        int nameCol = table.IndexOf(map.Name), birthCol = table.IndexOf(map.Birth), sexCol = table.IndexOf(map.Sex);
        var codeCol = table.IndexOf(map.PatientCode);
        var buckets = new Dictionary<string, List<SuspectMember>>(StringComparer.Ordinal);
        var order = new List<string>();
        for (var idx = 0; idx < rows.Count; idx++)
        {
            var r = rows[idx];
            var rawName = r.Get(nameCol);
            var rawBirth = r.Get(birthCol);
            var rawSex = r.Get(sexCol);
            if (IsMissing(rawName) || IsMissing(rawBirth) || IsMissing(rawSex))
            {
                continue;
            }

            var u = TextNormalizer.AlnumKey(rawName);
            var p = TextNormalizer.AlnumKey(rawBirth);
            var g = TextNormalizer.AlnumKey(rawSex);
            if (u.Length == 0 || p.Length == 0 || g.Length == 0)
            {
                continue;
            }

            var k = u + "|" + p + "|" + g;
            var member = new SuspectMember(srcs[idx], map.PatientCode.Length > 0 ? TextNormalizer.Clean(r.Get(codeCol)) : "");
            if (buckets.TryGetValue(k, out var list))
            {
                list.Add(member);
            }
            else
            {
                buckets[k] = [member];
                order.Add(k);
            }
        }

        var pending = new List<(string Key, SuspectMember[] Members)>();
        foreach (var key in order)
        {
            var members = buckets[key];
            if (members.Count >= 2)
            {
                pending.Add((key, members.OrderBy(m => m.Src).ToArray()));
            }
        }

        var groups = pending.OrderBy(x => x.Members[0].Src).Select((x, i) => new SuspectGroup(i + 1, x.Key, x.Members)).ToArray();
        var bySrc = new List<KeyValuePair<int, SuspectGroup>>();
        var position = new Dictionary<int, int>();
        foreach (var grp in groups)
        {
            foreach (var m in grp.Members)
            {
                if (position.TryGetValue(m.Src, out var at))
                {
                    bySrc[at] = new(m.Src, grp);
                }
                else
                {
                    position[m.Src] = bySrc.Count;
                    bySrc.Add(new(m.Src, grp));
                }
            }
        }

        return new SuspectHtnsg(groups, bySrc);
    }

    private static readonly HashSet<string> MissingValues =
        new(["không rõ", "chưa rõ", "không xác định", "chưa xác định", "không có thông tin", "na", "n/a"], StringComparer.Ordinal);

    /// <summary><c>isMissingSuspectValue</c>.</summary>
    private static bool IsMissing(string? value)
    {
        var s = JsString.ToLower(TextNormalizer.Clean(value));
        return s.Length == 0 || MissingValues.Contains(s);
    }
}
