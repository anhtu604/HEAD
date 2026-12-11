using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Text;

namespace Head.Engine.Intake;

/// <summary>Chi tiết trùng CCCD khác người của một dòng: các dòng cùng số CCCD khác người và các trường khác nhau.</summary>
/// <param name="Partners">Các dòng nguồn cùng CCCD có khóa người khác, tăng dần.</param>
/// <param name="DiffFields">Trường khác nhau: "Họ tên", "Giới tính", "Năm sinh" (theo thứ tự này).</param>
public sealed record CccdConflict(IReadOnlyList<int> Partners, IReadOnlyList<string> DiffFields);

/// <summary>
/// Trùng CCCD nhưng khác người của HEAD 1.0 (legacy/src/app.js: <c>Oi</c> và <c>zzBuildCccdConflictMap</c>), tính trên
/// dữ liệu thô sau khi loại ca phụ: nhóm các dòng theo số CCCD (bỏ mọi khoảng trắng); nhóm có từ hai khóa
/// Họ tên|Giới tính|Năm sinh (bỏ dấu, chỉ giữ chữ và số) trở lên thì mọi dòng của nhóm bị đánh dấu.
/// </summary>
/// <param name="Same">Các dòng bị đánh dấu (tập <c>Mn</c>), theo thứ tự thêm của HEAD 1.0.</param>
/// <param name="BySrc">Chi tiết của từng dòng (<c>zzCccdConflict</c>), theo thứ tự thêm của HEAD 1.0.</param>
public sealed partial record CccdConflicts(IReadOnlyList<int> Same, IReadOnlyList<KeyValuePair<int, CccdConflict>> BySrc)
{
    private const string FieldName = "Họ tên";
    private const string FieldSex = "Giới tính";
    private const string FieldBirth = "Năm sinh";

    [GeneratedRegex(JsString.Ws + "+", RegexOptions.CultureInvariant)]
    private static partial Regex Whitespace();

    private readonly record struct Rec(int Src, string Name, string Sex, string Birth)
    {
        public string Sig => Name + "|" + Sex + "|" + Birth;
    }

    /// <param name="columns">Cột của bảng, theo chỉ số của <see cref="ImportedRow.Values"/>.</param>
    /// <param name="rows">Các dòng thô (đã loại ca phụ, chưa gộp trùng).</param>
    /// <param name="srcs">Số dòng nguồn của từng dòng.</param>
    /// <param name="map">Cột nhận diện được.</param>
    public static CccdConflicts Find(IReadOnlyList<string> columns, IReadOnlyList<ImportedRow> rows, IReadOnlyList<int> srcs, ColumnMap map)
    {
        var table = new TableColumns(columns);

        // N(t, field): không nhận diện được cột thì undefined, J/at cho "".
        string Cell(ImportedRow row, string colName) => colName.Length > 0 ? table.Get(row, colName) ?? "" : "";

        var groups = new Dictionary<string, List<Rec>>(StringComparer.Ordinal);
        var order = new List<string>();
        for (var i = 0; i < rows.Count; i++)
        {
            var s = Whitespace().Replace(TextNormalizer.Clean(Cell(rows[i], map.Cccd)), "");
            if (s.Length == 0)
            {
                continue;
            }

            var rec = new Rec(
                srcs[i],
                TextNormalizer.AlnumKey(Cell(rows[i], map.Name)),
                TextNormalizer.AlnumKey(Cell(rows[i], map.Sex)),
                TextNormalizer.AlnumKey(Cell(rows[i], map.Birth)));
            if (groups.TryGetValue(s, out var list))
            {
                list.Add(rec);
            }
            else
            {
                groups[s] = [rec];
                order.Add(s);
            }
        }

        var same = new List<int>();
        var sameSet = new HashSet<int>();
        var bySrc = new List<KeyValuePair<int, CccdConflict>>();
        var position = new Dictionary<int, int>();
        foreach (var key in order)
        {
            var grp = groups[key];
            if (grp.Count < 2 || grp.Select(r => r.Sig).Distinct(StringComparer.Ordinal).Count() <= 1)
            {
                continue;
            }

            foreach (var a in grp)
            {
                if (sameSet.Add(a.Src))
                {
                    same.Add(a.Src);
                }

                var diffRows = grp.Where(b => b.Src != a.Src && b.Sig != a.Sig).ToList();
                var partners = (diffRows.Count > 0 ? diffRows : grp.Where(b => b.Src != a.Src))
                    .Select(b => b.Src)
                    .OrderBy(x => x)
                    .ToArray();
                var diffFields = new List<string>();
                if (diffRows.Any(b => b.Name != a.Name))
                {
                    diffFields.Add(FieldName);
                }

                if (diffRows.Any(b => b.Sex != a.Sex))
                {
                    diffFields.Add(FieldSex);
                }

                if (diffRows.Any(b => b.Birth != a.Birth))
                {
                    diffFields.Add(FieldBirth);
                }

                var info = new CccdConflict(partners, diffFields.Count > 0 ? diffFields : [FieldName, FieldSex, FieldBirth]);
                if (position.TryGetValue(a.Src, out var at))
                {
                    bySrc[at] = new(a.Src, info);
                }
                else
                {
                    position[a.Src] = bySrc.Count;
                    bySrc.Add(new(a.Src, info));
                }
            }
        }

        return new CccdConflicts(same, bySrc);
    }
}
