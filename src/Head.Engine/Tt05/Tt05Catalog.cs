using System.Text.Json;
using System.Text.RegularExpressions;

namespace Head.Engine.Tt05;

/// <summary>Một cột số liệu của biểu TT05: biểu, cột theo mẫu (từ 1, cột 1–2 là STT và Đơn vị) và đường dẫn tiêu đề.</summary>
/// <param name="Key">Khóa ổn định "số biểu.cột", ví dụ "4.17" (Bảng 4, cột Q).</param>
/// <param name="Occurrence">
/// Lần xuất hiện của đường dẫn trong biểu (từ 1). Mẫu HIV-INFO có một chỗ trùng: hai khối "Trong đó, số bệnh nhân có kết quả tải
/// lượng HIV dưới 1000 cp/ml" của Bảng 4 (mốc 6 tháng, cột 73–79, và hằng năm, cột 87–93) có cùng đường dẫn, vì chữ phân biệt
/// nằm ở khối đứng trước chứ không ở tiêu đề cha. Hai khối được nhận theo thứ tự xuất hiện.
/// </param>
public sealed record Tt05Column(string Sheet, int Col, string Path, string Key, int Occurrence = 1)
{
    /// <summary>Cách lấy số của kỳ nhiều quý (KE_HOACH.md mục 1a).</summary>
    public Tt05Accumulation Accumulation { get; init; }
}

/// <summary>Cách lấy số 6, 9, 12 tháng từ các quý (<c>Data/tt05-periods.json</c>).</summary>
public enum Tt05Accumulation
{
    /// <summary>Tiêu đề nhóm, không dùng làm số liệu (QĐ-T24).</summary>
    None,

    /// <summary>Tổng các quý.</summary>
    Sum,

    /// <summary>Quý mới nhất trong kỳ.</summary>
    Latest,

    /// <summary>Quý đầu tiên trong kỳ.</summary>
    First,
}

/// <summary>Mẫu một biểu: tên sheet, số cột, chữ tiêu đề dòng 1–8, ô gộp tiêu đề và các cột số liệu.</summary>
public sealed record Tt05SheetSpec(
    string Name,
    int Number,
    int Cols,
    IReadOnlyList<(int Row, int Col, string Text)> HeaderCells,
    IReadOnlyList<(int R1, int C1, int R2, int C2)> HeaderMerges,
    IReadOnlyList<Tt05Column> Columns)
{
    /// <summary>Cột theo số cột mẫu (3 đến <see cref="Cols"/>).</summary>
    public Tt05Column Column(int col) => Columns[col - Tt05Catalog.FirstValueCol];
}

/// <summary>
/// Danh mục 9 biểu "Xuất theo biểu" của HIV-INFO (Thông tư 05/2023/TT-BYT). Lấy từ <c>Data/tt05-layout.json</c>: chữ và ô gộp
/// của dòng tiêu đề, chép từ tệp xuất thật (không có số liệu), giống <c>oracle/lib/tt05-layout.json</c>. Mỗi cột số liệu được
/// nhận theo đường dẫn tiêu đề (chữ dòng 3–8, nối bằng " &gt; "), không theo vị trí, nên tệp đổi chỗ cột vẫn đọc đúng.
/// Cách lấy số của kỳ nhiều quý nằm ở <c>Data/tt05-periods.json</c> (G05).
/// </summary>
public sealed partial class Tt05Catalog
{
    public const int FirstHeaderRow = 3;
    public const int LastHeaderRow = 8;
    public const int FirstDataRow = 9;
    public const int FirstValueCol = 3;

    private static readonly Lazy<Tt05Catalog> Embedded = new(LoadDefault);

    private Tt05Catalog(IReadOnlyList<Tt05SheetSpec> sheets)
    {
        Sheets = sheets;
        byKey = new(() => sheets.SelectMany(s => s.Columns).ToDictionary(c => c.Key, StringComparer.Ordinal));
    }

    public static Tt05Catalog Default => Embedded.Value;

    public IReadOnlyList<Tt05SheetSpec> Sheets { get; }

    /// <summary>Cột theo khóa "4.65".</summary>
    public Tt05Column Column(string key) => byKey.Value[key];

    private readonly Lazy<Dictionary<string, Tt05Column>> byKey;

    public Tt05SheetSpec? Sheet(string name) => Sheets.FirstOrDefault(s => s.Name == name);

    public static Tt05Catalog Load(Stream json)
    {
        using var doc = JsonDocument.Parse(json);
        var sheets = new List<Tt05SheetSpec>();
        var accumulation = Accumulations();
        foreach (var s in doc.RootElement.GetProperty("sheets").EnumerateArray())
        {
            var name = s.GetProperty("name").GetString()!;
            var cols = s.GetProperty("cols").GetInt32();
            var cells = s.GetProperty("cells").EnumerateArray()
                .Select(c => (c[0].GetInt32(), c[1].GetInt32(), c[2].GetString()!))
                .ToList();
            var merges = s.GetProperty("merges").EnumerateArray().Select(m => DecodeRange(m.GetString()!)).ToList();
            var text = cells.ToDictionary(c => (c.Item1, c.Item2), c => c.Item3);
            var paths = HeaderPaths(cols, (r, c) => text.GetValueOrDefault((r, c)), merges);
            var number = int.Parse(SheetNumber().Match(name).Value, System.Globalization.CultureInfo.InvariantCulture);
            var counts = new Dictionary<string, int>(StringComparer.Ordinal);
            var columns = Enumerable.Range(FirstValueCol, cols - FirstValueCol + 1)
                .Select(c =>
                {
                    var n = counts[paths[c]] = counts.GetValueOrDefault(paths[c]) + 1;
                    return new Tt05Column(name, c, paths[c], $"{number}.{c}", n) { Accumulation = accumulation[$"{number}.{c}"] };
                })
                .ToList();
            sheets.Add(new Tt05SheetSpec(name, number, cols, cells, merges, columns));
        }

        return new Tt05Catalog(sheets);
    }

    /// <summary>
    /// Đường dẫn tiêu đề của từng cột (chỉ số = cột, từ 1): chữ ở dòng 3–8 theo thứ tự, ô gộp mang chữ của ô góc trên trái,
    /// bỏ chữ lặp liền kề, gom khoảng trắng (tệp HIV-INFO có "NCMT" kèm ký tự tab ở Bảng 8).
    /// </summary>
    public static string[] HeaderPaths(
        int cols, Func<int, int, string?> textAt, IEnumerable<(int R1, int C1, int R2, int C2)> merges, int lastRow = LastHeaderRow)
    {
        var grid = new Dictionary<(int, int), string>();
        for (var r = FirstHeaderRow; r <= lastRow; r++)
        {
            for (var c = 1; c <= cols; c++)
            {
                if (Normalize(textAt(r, c)) is { } t)
                {
                    grid[(r, c)] = t;
                }
            }
        }

        foreach (var (r1, c1, r2, c2) in merges)
        {
            if (Normalize(textAt(r1, c1)) is not { } t)
            {
                continue;
            }

            for (var r = Math.Max(r1, FirstHeaderRow); r <= Math.Min(r2, lastRow); r++)
            {
                for (var c = c1; c <= c2; c++)
                {
                    grid[(r, c)] = t;
                }
            }
        }

        var paths = new string[cols + 1];
        for (var c = 1; c <= cols; c++)
        {
            var parts = new List<string>();
            for (var r = FirstHeaderRow; r <= lastRow; r++)
            {
                if (grid.TryGetValue((r, c), out var t) && (parts.Count == 0 || parts[^1] != t))
                {
                    parts.Add(t);
                }
            }

            paths[c] = string.Join(" > ", parts);
        }

        return paths;
    }

    /// <summary>Chữ tiêu đề sau khi gom khoảng trắng; rỗng thì null.</summary>
    public static string? Normalize(string? text)
    {
        if (text is null)
        {
            return null;
        }

        var t = Whitespace().Replace(text, " ").Trim();
        return t.Length == 0 ? null : t;
    }

    /// <summary>Vùng "A1:B2" thành (dòng, cột) từ 1.</summary>
    public static (int R1, int C1, int R2, int C2) DecodeRange(string range)
    {
        var parts = range.Split(':');
        var (r1, c1) = DecodeCell(parts[0]);
        var (r2, c2) = parts.Length > 1 ? DecodeCell(parts[1]) : (r1, c1);
        return (r1, c1, r2, c2);
    }

    private static (int Row, int Col) DecodeCell(string cell)
    {
        var col = 0;
        var i = 0;
        for (; i < cell.Length && char.IsAsciiLetter(cell[i]); i++)
        {
            col = (col * 26) + (char.ToUpperInvariant(cell[i]) - 'A' + 1);
        }

        return (int.Parse(cell.AsSpan(i), System.Globalization.CultureInfo.InvariantCulture), col);
    }

    /// <summary>Tên cột Excel của cột từ 1 (1 → A, 27 → AA).</summary>
    public static string ColumnName(int col)
    {
        var name = "";
        for (var c = col; c > 0; c = (c - 1) / 26)
        {
            name = (char)('A' + ((c - 1) % 26)) + name;
        }

        return name;
    }

    /// <summary>Địa chỉ ô "C10" theo cột, dòng từ 1.</summary>
    public static string Address(int col, int row) => ColumnName(col) + row.ToString(System.Globalization.CultureInfo.InvariantCulture);

    private static Dictionary<string, Tt05Accumulation> Accumulations()
    {
        using var stream = Resource("tt05-periods.json");
        using var doc = JsonDocument.Parse(stream);
        var result = new Dictionary<string, Tt05Accumulation>(StringComparer.Ordinal);
        foreach (var table in doc.RootElement.GetProperty("tables").EnumerateObject())
        {
            foreach (var item in table.Value.EnumerateArray())
            {
                var range = item[0].GetString()!.Split('-').Select(x => int.Parse(x, System.Globalization.CultureInfo.InvariantCulture)).ToArray();
                for (var c = range[0]; c <= range[1]; c++)
                {
                    result.Add($"{table.Name}.{c}", Enum.Parse<Tt05Accumulation>(item[1].GetString()!, ignoreCase: true));
                }
            }
        }

        return result;
    }

    internal static Stream Resource(string file) =>
        typeof(Tt05Catalog).Assembly.GetManifestResourceStream("Head.Engine.Data." + file)
            ?? throw new InvalidOperationException($"Thiếu dữ liệu nhúng Head.Engine.Data.{file}");

    private static Tt05Catalog LoadDefault()
    {
        using var stream = typeof(Tt05Catalog).Assembly.GetManifestResourceStream("Head.Engine.Data.tt05-layout.json")
            ?? throw new InvalidOperationException("Thiếu mẫu biểu nhúng Head.Engine.Data.tt05-layout.json");
        return Load(stream);
    }

    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant)]
    private static partial Regex Whitespace();

    [GeneratedRegex(@"\d+", RegexOptions.CultureInvariant)]
    private static partial Regex SheetNumber();
}
