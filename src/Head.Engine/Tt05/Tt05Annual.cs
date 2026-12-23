using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Head.Domain.Tables;
using Head.Engine.Text;

namespace Head.Engine.Tt05;

/// <summary>Một cột của báo cáo năm: khóa, tên và từ khóa (bỏ dấu, bỏ khoảng trắng) phải có hoặc không được có trong tiêu đề.</summary>
public sealed record Tt05AnnualColumn(string Key, string Label, IReadOnlyList<string> All, IReadOnlyList<string> None, IReadOnlyList<string> Leaf)
{
    internal bool Matches(string path)
    {
        var parts = path.Split(" > ").Select(TextNormalizer.HeaderKey).ToList();
        var whole = string.Concat(parts);
        return All.All(k => whole.Contains(k, StringComparison.Ordinal)) &&
            !None.Any(k => whole.Contains(k, StringComparison.Ordinal)) &&
            (Leaf.Count == 0 || Leaf.Contains(parts[^1], StringComparer.Ordinal));
    }
}

public sealed record Tt05AnnualTable(int Number, string Name, IReadOnlyList<string> Title, IReadOnlyList<Tt05AnnualColumn> Columns);

/// <summary>Trạng thái một biểu của báo cáo năm. <see cref="Problems"/>: tên cột không nhận ra hoặc nhận ra ở nhiều chỗ.</summary>
public sealed record Tt05AnnualSheet(int Number, string Name, Tt05SheetStatus Status, IReadOnlyList<string> Problems);

/// <summary>
/// Báo cáo năm Phụ lục 5 (G05a), theo (năm, tỉnh, khóa cột). Số quản lý (<c>managed.*</c>) và số ước tính (<c>estimate.*</c>) là
/// hai khóa riêng. Chỉ số ước tính được dùng cho độ bao phủ (QĐ-T34).
/// </summary>
public sealed class Tt05AnnualReport
{
    private readonly Dictionary<(int Year, string Province, string Key), double?> values;

    internal Tt05AnnualReport(IReadOnlyList<Tt05AnnualSheet> sheets, Dictionary<(int Year, string Province, string Key), double?> values)
    {
        Sheets = sheets;
        this.values = values;
        Years = values.Keys.Select(k => k.Year).Distinct().Order().ToList();
    }

    public IReadOnlyList<Tt05AnnualSheet> Sheets { get; }

    public IReadOnlyList<int> Years { get; }

    /// <summary>Số như trong tệp; ô trống hoặc tỉnh ghi hai dòng thì null.</summary>
    public double? Value(int year, string province, string key) =>
        values.GetValueOrDefault((year, Tt05Index.Province(province), key));

    /// <summary>
    /// Số ước tính của một nhóm (NCMT, MSM, PNBD, TG). Thông tư 05, Phụ lục 5, Bảng 3 quy định ghi 0 khi không làm ước tính, nên
    /// 0 được trả về là không có số.
    /// </summary>
    public double? Estimate(int year, string province, string group) =>
        Value(year, province, "estimate." + group) is { } n and > 0 ? n : null;
}

/// <summary>
/// Đọc tệp báo cáo năm Phụ lục 5: cùng kiểu trình bày với tệp quý (cột A là STT, cột B là đơn vị), dòng nhãn "Năm - yyyy". Biểu và
/// cột được nhận theo từ khóa trong tiêu đề. Cột nào không khớp đúng một chỗ thì cả biểu ở trạng thái Mismatch và không lấy số.
/// </summary>
public static partial class Tt05AnnualParser
{
    private static readonly Lazy<IReadOnlyList<Tt05AnnualTable>> Embedded = new(Load);

    public static IReadOnlyList<Tt05AnnualTable> Tables => Embedded.Value;

    /// <summary>Tệp có ít nhất một nhãn "Năm - yyyy" ở cột B.</summary>
    public static bool Recognizes(RawWorkbook workbook) => workbook.Sheets.Values.Any(HasYear);

    public static Tt05AnnualReport Parse(RawWorkbook workbook)
    {
        var values = new Dictionary<(int Year, string Province, string Key), double?>();
        var sheets = new List<Tt05AnnualSheet>();
        var candidates = workbook.SheetNames.Select(workbook.Sheet).OfType<RawSheet>().Where(HasYear).ToList();
        foreach (var table in Tables)
        {
            var found = candidates.Select(s => (Sheet: s, Columns: Match(s, table, out var problems), Problems: problems)).ToList();
            var ok = found.Where(f => f.Problems.Count == 0).ToList();
            if (ok.Count == 1)
            {
                Read(ok[0].Sheet, table, ok[0].Columns, values);
                sheets.Add(new(table.Number, table.Name, Tt05SheetStatus.Ok, []));
                continue;
            }

            var named = found.FirstOrDefault(f => HasTitle(f.Sheet, table));
            sheets.Add(ok.Count > 1
                ? new(table.Number, table.Name, Tt05SheetStatus.Mismatch, ["Có nhiều hơn một biểu cùng mẫu"])
                : named.Sheet is null
                    ? new(table.Number, table.Name, Tt05SheetStatus.Missing, [])
                    : new(table.Number, table.Name, Tt05SheetStatus.Mismatch, named.Problems));
        }

        if (sheets.All(s => s.Status != Tt05SheetStatus.Ok))
        {
            throw new Tt05ParseException("Không nhận ra báo cáo năm TT05. Cần tệp có nhãn \"Năm - yyyy\" và các biểu theo Phụ lục 5.");
        }

        return new Tt05AnnualReport(sheets, values);
    }

    private static int[] Match(RawSheet raw, Tt05AnnualTable table, out List<string> problems)
    {
        var range = raw.Range!.Value;
        var cols = range.EndCol + 1;
        var first = Enumerable.Range(0, range.EndRow + 1).First(r => Year(raw, r) is not null);
        var merges = raw.Merges.Select(m => (m.StartRow + 1, m.StartCol + 1, m.EndRow + 1, m.EndCol + 1));
        var paths = Tt05Catalog.HeaderPaths(cols, (r, c) => raw.Cell(r - 1, c - 1) as string, merges, first);
        var result = new int[table.Columns.Count];
        problems = [];
        for (var i = 0; i < result.Length; i++)
        {
            var hits = Enumerable.Range(Tt05Catalog.FirstValueCol, Math.Max(0, cols - 2)).Where(c => table.Columns[i].Matches(paths[c])).ToList();
            if (hits.Count == 1) result[i] = hits[0];
            else problems.Add(table.Columns[i].Label + (hits.Count == 0 ? "" : " (có nhiều cột giống nhau)"));
        }

        if (problems.Count == 0 && result.Distinct().Count() != result.Length) problems.Add("Hai số liệu trỏ vào cùng một cột");
        return result;
    }

    private static void Read(RawSheet raw, Tt05AnnualTable table, int[] columns, Dictionary<(int Year, string Province, string Key), double?> values)
    {
        int? year = null;
        for (var r = 0; r <= raw.Range!.Value.EndRow; r++)
        {
            if (Year(raw, r) is { } y)
            {
                year = y;
                continue;
            }

            // Dòng nhãn kỳ khác (ví dụ "Quý 1 - Năm 2026") không thuộc năm đang đọc.
            if (Blank(raw.Cell(r, 0)))
            {
                if (!Blank(raw.Cell(r, 1))) year = null;
                continue;
            }

            if (year is not { } now || raw.Cell(r, 1) is not string name || !Tt05Units.IsProvince(name)) continue;
            for (var i = 0; i < columns.Length; i++)
            {
                double? value = raw.Cell(r, columns[i] - 1) is double d ? d : null;
                var key = (now, Tt05Index.Province(name), table.Columns[i].Key);
                if (!values.TryAdd(key, value)) values[key] = null; // tỉnh ghi hai dòng: không chọn dòng nào
            }
        }
    }

    private static bool HasYear(RawSheet sheet) =>
        sheet.Range is { } range && Enumerable.Range(0, range.EndRow + 1).Any(r => Year(sheet, r) is not null);

    private static bool HasTitle(RawSheet sheet, Tt05AnnualTable table) =>
        Enumerable.Range(0, 2).SelectMany(r => Enumerable.Range(0, sheet.Range!.Value.EndCol + 1).Select(c => sheet.Cell(r, c) as string))
            .Select(TextNormalizer.HeaderKey).Any(t => table.Title.Any(k => t.Contains(k, StringComparison.Ordinal)));

    private static int? Year(RawSheet sheet, int row) =>
        Blank(sheet.Cell(row, 0)) && sheet.Cell(row, 1) is string s && Label().Match(Tt05Catalog.Normalize(s) ?? "") is { Success: true } m
            ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture)
            : null;

    private static bool Blank(object? v) => v is null || (v is string s && s.Trim().Length == 0);

    private static IReadOnlyList<Tt05AnnualTable> Load()
    {
        using var stream = Tt05Catalog.Resource("tt05-annual.json");
        using var doc = JsonDocument.Parse(stream);
        static List<string> Strings(JsonElement e, string name) =>
            e.TryGetProperty(name, out var list) ? list.EnumerateArray().Select(x => x.GetString()!).ToList() : [];
        return doc.RootElement.GetProperty("tables").EnumerateArray().Select(t => new Tt05AnnualTable(
            t.GetProperty("number").GetInt32(), t.GetProperty("name").GetString()!, Strings(t, "title"),
            t.GetProperty("columns").EnumerateArray().Select(c => new Tt05AnnualColumn(
                c.GetProperty("key").GetString()!, c.GetProperty("label").GetString()!, Strings(c, "all"), Strings(c, "none"), Strings(c, "leaf"))).ToList())).ToList();
    }

    [GeneratedRegex(@"^Năm\s*-?\s*(\d{4})$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex Label();
}
