using System.Globalization;
using Head.Domain.Js;
using Head.Domain.Tables;

namespace Head.Import.Xlsx;

/// <summary>
/// <c>XLSX.utils.sheet_to_json(sheet, {defval: "", raw: false})</c> của SheetJS 0.18.5: hàng đầu của vùng !ref là tiêu
/// đề (trùng thì thêm _1, _2…), ô thiếu lấy "", chỉ giữ dòng có ít nhất một ô có giá trị.
/// </summary>
internal static class SheetJson
{
    // LECH-21: mặc định đổi ô ngày định dạng tháng-trước-ngày sang dd/mm/yyyy; kiểm thử so khớp SheetJS truyền false.
    public static ImportedTable Read(byte[] data, bool normalizeMonthFirstDates = true)
    {
        var (sheet, name, _) = XlsxReader.Read(data, parallelMinRows: 64, normalizeMonthFirstDates: normalizeMonthFirstDates);
        return Convert(sheet, name);
    }

    public static ImportedTable Convert(XSheet? sheet, string? sheetName)
    {
        if (sheet?.Ref is null)
        {
            return ImportedTable.Empty with { SheetName = sheetName };
        }

        var o = Address.DecodeRange(sheet.Ref);
        var headerRow = RowText(o.SR);
        var letters = new Dictionary<double, string>();
        var keys = new Dictionary<double, string?>();
        var seen = new Dictionary<string, double>(StringComparer.Ordinal);
        for (var b = o.SC; b <= o.EC; ++b)
        {
            letters[b] = Address.EncodeCol(b);
            var t = Lookup(sheet, o.SR, b, letters[b], headerRow);
            var s = t is null ? "__EMPTY" : t.Value.Text;
            var name = s ?? "undefined";
            var p = seen.GetValueOrDefault(name);
            string? f = s;
            if (p == 0)
            {
                seen[name] = 1;
            }
            else
            {
                do
                {
                    f = name + "_" + JsNumber.ToString(p++);
                }
                while (seen.GetValueOrDefault(f) != 0);

                seen[name] = p;
                seen[f] = 1;
            }

            keys[b] = f;
        }

        // Khóa sinh ra luôn khác nhau; cột có tiêu đề undefined (lần đầu) bị bỏ. Thứ tự khóa của đối tượng JS: khóa dạng
        // chỉ số mảng tăng dần, rồi các khóa khác theo thứ tự chèn.
        var columns = keys.Where(p => p.Value is not null).Select(p => p.Key).ToList();
        var ordered = columns
            .Select((b, i) => (b, i, k: keys[b]!))
            .OrderBy(x => IsArrayIndex(x.k) ? 0 : 1)
            .ThenBy(x => IsArrayIndex(x.k) ? double.Parse(x.k, CultureInfo.InvariantCulture) : 0)
            .ThenBy(x => x.i)
            .ToList();
        var slot = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < ordered.Count; i++)
        {
            slot[ordered[i].k] = i;
        }

        var rows = new List<ImportedRow>();
        for (var m = o.SR + 1; m <= o.ER; ++m)
        {
            var rowText = RowText(m);
            var values = new string?[ordered.Count];
            var present = new bool[ordered.Count];
            var empty = true;
            for (var v = o.SC; v <= o.EC; ++v)
            {
                var key = keys[v];
                var p = Lookup(sheet, m, v, letters[v], rowText);
                if (p is null)
                {
                    if (key is not null)
                    {
                        Set(key, "");
                    }

                    continue;
                }

                // Nhánh theo kiểu ô xét trước khóa: ô "z" có giá trị bị bỏ qua, kiểu lạ ném lỗi kể cả ở cột không có khóa.
                var cell = p.Value;
                switch (cell.Kind)
                {
                    case CellKind.Skip:
                        continue;
                    case CellKind.Bad:
                        throw new SpreadsheetReadException("unrecognized type " + cell.Type);
                }

                if (key is null)
                {
                    continue;
                }

                switch (cell.Kind)
                {
                    case CellKind.Null:
                        Set(key, null);
                        break;
                    case CellKind.Value:
                        Set(key, cell.Text);
                        empty = false;
                        break;
                    default:
                        Set(key, "");
                        break;
                }
            }

            if (!empty)
            {
                var missing = present.All(x => x) ? null : present.Select(x => !x).ToArray();
                rows.Add(new ImportedRow(values, missing));
            }

            void Set(string key, string? value)
            {
                values[slot[key]] = value;
                present[slot[key]] = true;
            }
        }

        return new ImportedTable(sheetName, ordered.Select(x => x.k).ToList(), rows);
    }

    private static string RowText(double r) => JsNumber.ToString(r + 1);

    // Ô (r, c): lưới của sheet khi được, không thì tra bằng chuỗi địa chỉ như sheet_to_json.
    private static CellEntry? Lookup(XSheet sheet, double r, double c, string column, string rowText) =>
        sheet.TryGet(r, c, out var entry) ? entry : sheet.Get(column + rowText);

    private static bool IsArrayIndex(string s)
    {
        if (s.Length == 0 || s.Length > 10 || (s.Length > 1 && s[0] == '0'))
        {
            return false;
        }

        double n = 0;
        foreach (var ch in s)
        {
            if (ch is < '0' or > '9')
            {
                return false;
            }

            n = (n * 10) + (ch - '0');
        }

        return n < 4294967295;
    }
}
