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

/// <summary>
/// Tổng HEAD tự cộng từ <paramref name="Of"/>. <paramref name="Side"/>: cột "Tổng" trong tệp đứng ngay trước ("before") hoặc ngay sau
/// ("after") các cột thành phần, chỉ dùng để so với tổng tự cộng. Rỗng là không có cột tổng dùng được (Bảng 2).
/// </summary>
public sealed record Tt05AnnualTotal(string Key, string Label, IReadOnlyList<string> Of, string Side);

public sealed record Tt05AnnualTable(
    int Number, string Name, IReadOnlyList<string> Title, IReadOnlyList<Tt05AnnualColumn> Columns, IReadOnlyList<Tt05AnnualTotal> Totals);

/// <summary>Số của một dòng tỉnh: các cột đọc được và các tổng tự cộng. Khóa không có trong từ điển là chưa có số.</summary>
public sealed record Tt05AnnualRow(string Name, int Row, IReadOnlyDictionary<string, double> Values);

public sealed record Tt05AnnualBlock(int Year, IReadOnlyList<Tt05AnnualRow> Rows);

/// <summary>Cột "Tổng" trong tệp khác tổng các cột thành phần.</summary>
public sealed record Tt05AnnualDifference(int Table, int Year, string Province, string Cell, string Label, double Written, double Computed);

/// <summary>Trạng thái một biểu của báo cáo năm. <see cref="Problems"/>: tên cột không nhận ra hoặc nhận ra ở nhiều chỗ.</summary>
public sealed record Tt05AnnualSheet(
    int Number, string Name, Tt05SheetStatus Status, IReadOnlyList<string> Problems, IReadOnlyList<Tt05AnnualBlock> Blocks, IReadOnlyList<Tt05AnnualDifference> Differences);

/// <summary>Một tệp báo cáo năm Phụ lục 5 (G05a).</summary>
public sealed record Tt05AnnualReport(IReadOnlyList<Tt05AnnualSheet> Sheets)
{
    public IReadOnlyList<int> Years() => Sheets.SelectMany(s => s.Blocks).Select(b => b.Year).Distinct().Order().ToList();
}

/// <summary>Số ngoài tệp quý. <paramref name="Reason"/>: vì sao không có số. <paramref name="Note"/>: ghi chú kèm số (ngày, năm của số).</summary>
public readonly record struct Tt05Figure(double? Value, string? Reason = null, string? Note = null)
{
    /// <summary>Số do người dùng nhập tay (QĐ-T63).</summary>
    public bool Typed { get; init; }

    /// <summary>Số tỉnh trước sáp nhập còn thiếu số, trên tổng số tỉnh cũ của tỉnh hiện nay.</summary>
    public (int Missing, int Of)? Lacking { get; init; }

    public static implicit operator Tt05Figure(double? value) => new(value);
}

/// <summary>Cách đọc hai cột "Số ước tính" của PNBD và MSM trong bản gộp HIV INFO.</summary>
public enum Tt05EstimateReading { Unconfirmed, Header, Swapped }

/// <summary>
/// Cách đọc hai cột ước tính PNBD và MSM theo năm (QĐ-T62), lấy từ <c>tt05-annual.json</c>. Tệp được lưu theo đúng tiêu đề
/// (<c>column.PNBD</c>, <c>column.MSM</c>); việc đổi chỗ chỉ làm khi tra số, nên đổi danh sách năm không phải nạp lại tệp.
/// </summary>
public sealed record Tt05EstimateColumns(IReadOnlyDictionary<int, Tt05EstimateReading> Years, Tt05EstimateReading Other, string Swapped, string Unconfirmed)
{
    internal static readonly string[] Keys = ["column.PNBD", "column.MSM"];

    private static readonly Lazy<Tt05EstimateColumns> Embedded = new(Load);

    public static Tt05EstimateColumns Default => Embedded.Value;

    public Tt05EstimateReading Of(int year) => Years.TryGetValue(year, out var reading) ? reading : Other;

    public string SwappedNote(int year) => string.Format(CultureInfo.InvariantCulture, Swapped, year);

    public string UnconfirmedReason(int year) => string.Format(CultureInfo.InvariantCulture, Unconfirmed, year);

    /// <summary>Cột mang tiêu đề của nhóm kia; null với số không thuộc hai cột này.</summary>
    internal static string? Partner(string key) => key switch { "estimate.PNBD" => "column.MSM", "estimate.MSM" => "column.PNBD", _ => null };

    private static Tt05EstimateColumns Load()
    {
        using var stream = Tt05Catalog.Resource("tt05-annual.json");
        using var doc = JsonDocument.Parse(stream);
        var e = doc.RootElement.GetProperty("estimateColumns");
        static Tt05EstimateReading Read(JsonElement x) => x.GetString() switch
        {
            "swapped" => Tt05EstimateReading.Swapped,
            "header" => Tt05EstimateReading.Header,
            "unconfirmed" => Tt05EstimateReading.Unconfirmed,
            var other => throw new InvalidDataException($"tt05-annual.json: cách đọc '{other}' không hợp lệ."),
        };
        return new(e.GetProperty("years").EnumerateObject().ToDictionary(p => int.Parse(p.Name, CultureInfo.InvariantCulture), p => Read(p.Value)),
            Read(e.GetProperty("otherYears")), e.GetProperty("swapped").GetString()!, e.GetProperty("unconfirmed").GetString()!);
    }
}

/// <summary>
/// Số của các báo cáo năm, tra theo tỉnh hiện nay như <see cref="Tt05Series"/>: có dòng tỉnh theo địa giới mới thì dùng dòng này; tệp
/// theo địa giới cũ thì cộng đủ các tỉnh cũ. Một tỉnh cũ thiếu số thì không cộng. Tệp nạp sau được dùng trước. Số quản lý
/// (<c>managed.*</c>) và số ước tính (<c>estimate.*</c>) là hai khóa riêng. Chỉ số ước tính được dùng cho độ bao phủ (QĐ-T34).
/// </summary>
public sealed class Tt05AnnualSeries
{
    private readonly Tt05EstimateColumns columns;
    private sealed record Slice(Tt05Index.Geography Area, Dictionary<string, Tt05AnnualRow?> Rows);

    private readonly List<Dictionary<(int Year, int Table), Slice>> newest;

    public Tt05AnnualSeries(IReadOnlyList<(long Id, Tt05AnnualReport Report)> files, Tt05EstimateColumns? columns = null)
    {
        this.columns = columns ?? Tt05EstimateColumns.Default;
        newest = files.OrderByDescending(f => f.Id).Select(f => Index(f.Report)).ToList();
        Years = files.SelectMany(f => f.Report.Years()).Distinct().Order().ToList();
    }

    public IReadOnlyList<int> Years { get; }

    /// <summary>Địa giới xét chung cho mọi biểu cùng năm của một tệp, vì một biểu có thể chỉ có dòng của tỉnh trùng tên.</summary>
    private static Dictionary<(int, int), Slice> Index(Tt05AnnualReport report)
    {
        var areas = report.Sheets.SelectMany(s => s.Blocks).GroupBy(b => b.Year)
            .ToDictionary(g => g.Key, g => Tt05Index.Classify(g.SelectMany(b => b.Rows).Select(r => r.Name).ToList(), g.Key >= 2025));
        var result = new Dictionary<(int, int), Slice>();
        foreach (var sheet in report.Sheets)
        foreach (var block in sheet.Blocks)
        {
            if (!result.TryGetValue((block.Year, sheet.Number), out var slice)) result[(block.Year, sheet.Number)] = slice = new(areas[block.Year], []);
            foreach (var row in block.Rows)
                if (!slice.Rows.TryAdd(Tt05Index.Province(row.Name), row)) slice.Rows[Tt05Index.Province(row.Name)] = null; // hai dòng cùng tên: không chọn dòng nào
        }

        return result;
    }

    /// <summary>Số của một tỉnh hiện nay; không có thì kèm lý do.</summary>
    public Tt05Figure Value(int year, string province, string key)
    {
        if (Tt05EstimateColumns.Partner(key) is not { } partner) return Find(year, province, key, null);
        var own = "column." + key["estimate.".Length..];
        if (Unlabelled(year, province)) return new(null, $"Nạp lại tệp báo cáo năm {year}: tệp được đọc bằng bản HEAD cũ");
        return columns.Of(year) switch
        {
            Tt05EstimateReading.Swapped => Find(year, province, partner, columns.SwappedNote(year)),
            Tt05EstimateReading.Header => Find(year, province, own, null),
            _ => HasUnconfirmed(year, province) ? new(null, columns.UnconfirmedReason(year)) : Find(year, province, own, null),
        };
    }

    /// <summary>Tệp có số ở một trong hai cột ước tính PNBD, MSM của năm chưa xác nhận đúng cột (QĐ-T62).</summary>
    public bool HasUnconfirmed(int year, string province) => columns.Of(year) == Tt05EstimateReading.Unconfirmed &&
        RiskRows(year, province).Any(r => Tt05EstimateColumns.Keys.Any(k => r.Values.GetValueOrDefault(k) > 0));

    /// <summary>Tệp nạp trước khi HEAD lưu cột theo tiêu đề: không biết số nằm ở cột nào.</summary>
    private bool Unlabelled(int year, string province) =>
        RiskRows(year, province).Any(r => r.Values.ContainsKey("estimate.PNBD") || r.Values.ContainsKey("estimate.MSM"));

    private IEnumerable<Tt05AnnualRow> RiskRows(int year, string province)
    {
        var names = Tt05Index.Components(province).Append(Tt05Index.Province(province)).Distinct(StringComparer.Ordinal).ToList();
        return newest.Select(f => f.GetValueOrDefault((year, Tt05AnnualParser.TableOf("column.MSM")))).OfType<Slice>()
            .SelectMany(s => names.Select(n => s.Rows.GetValueOrDefault(n))).OfType<Tt05AnnualRow>();
    }

    private Tt05Figure Find(int year, string province, string key, string? remark)
    {
        var table = Tt05AnnualParser.TableOf(key);
        var estimate = key.StartsWith("estimate.", StringComparison.Ordinal) || key.StartsWith("column.", StringComparison.Ordinal);
        var what = estimate ? "số ước tính" : "số";
        var none = $"Chưa có {what} năm {year}";

        // Thông tư 05, Phụ lục 5, Bảng 3: ghi 0 khi không làm ước tính.
        double? Read(Tt05AnnualRow? row) => row is not null && row.Values.TryGetValue(key, out var v) && !(estimate && v <= 0) ? v : null;
        var slices = newest.Select(f => f.GetValueOrDefault((year, table))).OfType<Slice>().ToList();
        var parts = Tt05Index.Components(province);
        var whole = Tt05Index.Province(province);
        var unclear = false;
        foreach (var slice in slices)
        {
            if (!slice.Rows.TryGetValue(whole, out var row) || (parts.Length > 1 && slice.Area == Tt05Index.Geography.Former)) continue;
            if (parts.Length > 1 && slice.Area == Tt05Index.Geography.Unknown)
            {
                unclear = true;
                continue;
            }

            return row is null ? new(null, $"Báo cáo năm {year} có hai dòng cùng tên tỉnh") : Read(row) is { } v ? new(v, Note: remark) : new(null, none);
        }

        if (parts.Length > 1 && slices.Where(s => s.Area == Tt05Index.Geography.Former).ToList() is { Count: > 0 } former && parts.Any(p => former.Any(s => s.Rows.ContainsKey(p))))
        {
            var found = parts.Select(p => Read(former.FirstOrDefault(s => s.Rows.ContainsKey(p))?.Rows[p])).ToList();
            var missing = found.Count(v => v is null);
            return missing == 0
                ? new(found.Sum(), Note: $"{char.ToUpperInvariant(what[0])}{what[1..]} cộng từ {parts.Length} tỉnh trước sáp nhập" + (remark is null ? "" : ". " + remark))
                : new(null, $"Chưa có {what} của {missing} trong {parts.Length} tỉnh trước sáp nhập") { Lacking = (missing, parts.Length) };
        }

        // Một dòng trùng tên cũ và mới, tệp không cho biết theo địa giới nào: dùng nhầm thì mẫu số chỉ là một phần của tỉnh.
        return new(null, unclear ? $"Chưa rõ {what} năm {year} theo địa giới trước hay sau sáp nhập" : none);
    }

    public Tt05Figure Estimate(int year, string province, string group) => Value(year, province, "estimate." + group);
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
        var sheets = new List<Tt05AnnualSheet>();
        var candidates = workbook.SheetNames.Select(workbook.Sheet).OfType<RawSheet>().Where(HasYear).ToList();
        foreach (var table in Tables)
        {
            var found = candidates.Select(s => (Sheet: s, Columns: Match(s, table, out var problems), Problems: problems)).ToList();
            var ok = found.Where(f => f.Problems.Count == 0).ToList();
            if (ok.Count == 1)
            {
                sheets.Add(Read(ok[0].Sheet, table, ok[0].Columns));
                continue;
            }

            var named = found.FirstOrDefault(f => HasTitle(f.Sheet, table));
            sheets.Add(ok.Count > 1
                ? new(table.Number, table.Name, Tt05SheetStatus.Mismatch, ["Có nhiều hơn một biểu cùng mẫu"], [], [])
                : named.Sheet is null
                    ? new(table.Number, table.Name, Tt05SheetStatus.Missing, [], [], [])
                    : new(table.Number, table.Name, Tt05SheetStatus.Mismatch, named.Problems, [], []));
        }

        if (sheets.All(s => s.Status != Tt05SheetStatus.Ok))
        {
            throw new Tt05ParseException("Không nhận ra báo cáo năm TT05. Cần tệp có nhãn \"Năm - yyyy\" và các biểu theo Phụ lục 5.");
        }

        return new Tt05AnnualReport(sheets);
    }

    private static readonly Lazy<Dictionary<string, int>> TableByKey = new(() => Tables
        .SelectMany(t => t.Columns.Select(c => c.Key).Concat(t.Totals.Select(x => x.Key)).Select(k => (k, t.Number))).ToDictionary(x => x.k, x => x.Number));

    internal static int TableOf(string key) => TableByKey.Value[key];

    private static string[] Paths(RawSheet raw)
    {
        var first = Enumerable.Range(0, raw.Range!.Value.EndRow + 1).First(r => Year(raw, r) is not null);
        var merges = raw.Merges.Select(m => (m.StartRow + 1, m.StartCol + 1, m.EndRow + 1, m.EndCol + 1));
        return Tt05Catalog.HeaderPaths(raw.Range.Value.EndCol + 1, (r, c) => raw.Cell(r - 1, c - 1) as string, merges, first);
    }

    private static int[] Match(RawSheet raw, Tt05AnnualTable table, out List<string> problems)
    {
        var paths = Paths(raw);
        var cols = paths.Length - 1;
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

    private static Tt05AnnualSheet Read(RawSheet raw, Tt05AnnualTable table, int[] columns)
    {
        var paths = Paths(raw);
        var position = table.Columns.Select((c, i) => (c.Key, Col: columns[i])).ToDictionary(x => x.Key, x => x.Col);

        // Cột "Tổng" ghi sẵn: ngay trước cột thành phần đầu tiên hoặc ngay sau cột thành phần cuối cùng, kể cả cột chi tiết của nhóm.
        int Written(Tt05AnnualTotal total)
        {
            var group = total.Key[..(total.Key.LastIndexOf('.') + 1)];
            var own = position.Where(p => p.Key.StartsWith(group, StringComparison.Ordinal)).Select(p => p.Value).ToList();
            var col = total.Side == "before" ? own.Min() - 1 : total.Side == "after" ? own.Max() + 1 : 0;
            return col >= Tt05Catalog.FirstValueCol && col < paths.Length &&
                TextNormalizer.HeaderKey(paths[col].Split(" > ")[^1]) is "tong" or "tongso" ? col : 0;
        }

        var written = table.Totals.Select(Written).ToList();
        var blocks = new List<Tt05AnnualBlock>();
        var differences = new List<Tt05AnnualDifference>();
        List<Tt05AnnualRow>? rows = null;
        var year = 0;
        for (var r = 0; r <= raw.Range!.Value.EndRow; r++)
        {
            if (Year(raw, r) is { } y)
            {
                blocks.Add(new(year = y, rows = []));
                continue;
            }

            // Dòng nhãn kỳ khác (ví dụ "Quý 1 - Năm 2026") không thuộc năm đang đọc.
            if (Blank(raw.Cell(r, 0)))
            {
                if (!Blank(raw.Cell(r, 1))) rows = null;
                continue;
            }

            if (rows is null || raw.Cell(r, 1) is not string name || !Tt05Units.IsProvince(name)) continue;
            var values = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (var (key, col) in position)
                if (raw.Cell(r, col - 1) is double d) values[key] = d;
            for (var i = 0; i < table.Totals.Count; i++)
            {
                var total = table.Totals[i];
                if (!total.Of.All(values.ContainsKey)) continue; // thành phần trống thì tổng trống
                var sum = values[total.Key] = total.Of.Sum(k => values[k]);
                if (written[i] > 0 && raw.Cell(r, written[i] - 1) is double w && Math.Abs(w - sum) > 1e-6)
                    differences.Add(new(table.Number, year, name.Trim(), Cell(written[i], r + 1), total.Label, w, sum));
            }

            rows.Add(new(name.Trim(), r + 1, values));
        }

        return new(table.Number, table.Name, Tt05SheetStatus.Ok, [], blocks, differences);
    }

    private static string Cell(int col, int row)
    {
        var name = "";
        for (; col > 0; col = (col - 1) / 26) name = (char)('A' + (col - 1) % 26) + name;
        return name + row.ToString(CultureInfo.InvariantCulture);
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
                c.GetProperty("key").GetString()!, c.GetProperty("label").GetString()!, Strings(c, "all"), Strings(c, "none"), Strings(c, "leaf"))).ToList(),
            t.TryGetProperty("totals", out var totals) ? totals.EnumerateArray().Select(x => new Tt05AnnualTotal(
                x.GetProperty("key").GetString()!, x.GetProperty("label").GetString()!, Strings(x, "of"),
                x.TryGetProperty("side", out var side) ? side.GetString()! : "")).ToList() : [])).ToList();
    }

    [GeneratedRegex(@"^Năm\s*-?\s*(\d{4})$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex Label();
}
