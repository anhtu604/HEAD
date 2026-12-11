using System.Globalization;
using Head.Domain.Js;

namespace Head.Import.Xlsx;

/// <summary>
/// Một dòng dữ liệu như <c>sheet_to_json</c> của HEAD 1.0 trả về. <see cref="Values"/> theo thứ tự
/// <see cref="ImportedTable.Columns"/>; null là chữ rỗng của JS <c>null</c> (ô lỗi #NULL!). <see cref="Missing"/> đánh
/// dấu khóa không có trong đối tượng JS (undefined), null khi dòng có đủ khóa.
/// </summary>
public sealed record ImportedRow(string?[] Values, bool[]? Missing);

/// <summary>Bảng đọc từ tệp: tên sheet đã chọn, khóa cột theo thứ tự Object.keys, các dòng không rỗng.</summary>
public sealed record ImportedTable(string? SheetName, IReadOnlyList<string> Columns, IReadOnlyList<ImportedRow> Rows)
{
    public static readonly ImportedTable Empty = new(null, [], []);
}

/// <summary>
/// <c>XLSX.utils.sheet_to_json(sheet, {defval: "", raw: false})</c> của SheetJS 0.18.5: hàng đầu của vùng !ref là tiêu
/// đề (trùng thì thêm _1, _2…), ô thiếu lấy "", chỉ giữ dòng có ít nhất một ô có giá trị.
/// </summary>
internal static class SheetJson
{
    public static ImportedTable Read(byte[] data)
    {
        var (sheet, name, _) = XlsxReader.Read(data);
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
            var t = sheet.Get(letters[b] + headerRow);
            var s = t is null ? "__EMPTY" : Text(sheet, t, null);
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
                var p = sheet.Get(letters[v] + rowText);
                if (p is null)
                {
                    if (key is not null)
                    {
                        Set(key, "");
                    }

                    continue;
                }

                var g = p.V;
                var isNull = false;
                switch (p.T)
                {
                    case "z":
                        if (g is not null)
                        {
                            continue;
                        }

                        break;
                    case "e":
                        isNull = g is double code && code == 0;
                        g = null;
                        break;
                    case "s":
                    case "d":
                    case "b":
                    case "n":
                        break;
                    default:
                        throw new SpreadsheetReadException("unrecognized type " + p.T);
                }

                if (key is null)
                {
                    continue;
                }

                if (g is null)
                {
                    Set(key, isNull ? null : "");
                }
                else
                {
                    Set(key, Text(sheet, p, g));
                    empty = false;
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

    // Pa (format_cell): ô "z" là "", có w thì dùng w, ô lỗi dùng mã chữ, còn lại Fa.
    private static string? Text(XSheet sheet, XCell e, object? r)
    {
        if (e.T is null or "z")
        {
            return "";
        }

        if (e.W is not null)
        {
            return e.W;
        }

        if (e.T == "e")
        {
            return e.V is double code && XlsxReader.ErrorTexts.TryGetValue(code, out var text) ? text : e.V as string;
        }

        return XlsxReader.FormatFallback(sheet, e, r ?? e.V);
    }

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
