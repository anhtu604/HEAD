using System.Globalization;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Head.Engine.Tt05;

/// <summary>Kỳ báo cáo quý của TT05.</summary>
public readonly partial record struct Tt05Period(int Year, int Quarter) : IComparable<Tt05Period>
{
    /// <summary>Nhãn như tệp HIV-INFO ghi: "Quý 2 - Năm 2026".</summary>
    public string Label => $"Quý {Quarter} - Năm {Year}";

    /// <summary>Kỳ ngay trước (quý 1 → quý 4 năm trước).</summary>
    public Tt05Period Previous => Quarter == 1 ? new(Year - 1, 4) : new(Year, Quarter - 1);

    /// <summary>Bản tự sinh in cả <see cref="Previous"/> nên gọi mãi không dừng.</summary>
    public override string ToString() => Label;

    /// <summary>Kỳ lùi <paramref name="quarters"/> quý (0 là chính kỳ này).</summary>
    public Tt05Period Back(int quarters)
    {
        var index = (Year * 4) + Quarter - 1 - quarters;
        return new Tt05Period(index / 4, (index % 4) + 1);
    }

    public int CompareTo(Tt05Period other) => Year != other.Year ? Year.CompareTo(other.Year) : Quarter.CompareTo(other.Quarter);

    /// <summary>Đọc nhãn kỳ "Quý x - Năm yyyy", "Quý x năm yyyy" hoặc "Quý x/yyyy" (x từ 1 đến 4); sai mẫu thì null (quy tắc S-02).</summary>
    public static Tt05Period? Parse(string? label)
    {
        var m = label is null ? null : LabelPattern().Match(label.Trim());
        return m is { Success: true }
            ? new Tt05Period(int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture), int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture))
            : null;
    }

    /// <summary>
    /// Kỳ đọc từ tên tệp, cho tệp xuất không có nhãn kỳ (NT-05): "q1.24", "q4.2025", "QuyII.2026", "Quý 1_2023", "Quy IV năm 2024".
    /// Năm hai chữ số là 20yy. Không nhận ra thì null.
    /// </summary>
    public static Tt05Period? FromFileName(string? fileName)
    {
        var stem = fileName is null ? "" : System.IO.Path.GetFileNameWithoutExtension(fileName).Normalize(System.Text.NormalizationForm.FormC);
        var m = FileNamePattern().Match(stem);
        if (!m.Success)
        {
            return null;
        }

        var q = m.Groups[1].Value.ToLowerInvariant() switch
        {
            "i" or "1" => 1,
            "ii" or "2" => 2,
            "iii" or "3" => 3,
            _ => 4,
        };
        var year = int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture);
        return new Tt05Period(year < 100 ? 2000 + year : year, q);
    }

    [GeneratedRegex(@"^Quý\s+([1-4])\s*(?:-?\s*Năm\s+|/\s*)(\d{4})$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex LabelPattern();

    [GeneratedRegex(@"(?:quý|quy|q)[\s._-]*(iv|i{1,3}|[1-4])(?![a-z0-9])[\s._-]*(?:năm|nam)?[\s._-]*(\d{4}|\d{2})(?!\d)", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex FileNamePattern();
}

/// <summary>
/// Một dòng đơn vị (tỉnh hoặc cơ sở) của một kỳ trong một biểu. <see cref="Numbers"/> đánh theo cột mẫu (chỉ số = cột, từ 1;
/// phần tử 0–2 không dùng): null là ô trống, không phải 0. Ô có chữ hoặc giá trị không phải số nằm ở <see cref="Texts"/>.
/// </summary>
/// <param name="Row">Dòng trong tệp (từ 1).</param>
/// <param name="Stt">Số thứ tự ở cột A.</param>
public sealed record Tt05Row(string Name, int Row, double? Stt, double?[] Numbers, Dictionary<int, string>? Texts)
{
    /// <summary>Ô không phải số (chữ, ô lỗi) ở cột mẫu <paramref name="col"/>; không có thì null.</summary>
    public string? Text(int col) => Texts?.GetValueOrDefault(col);

    /// <summary>Ô trống hoàn toàn (không số, không chữ).</summary>
    public bool IsBlank(int col) => Numbers[col] is null && Text(col) is null;

    /// <summary>Mọi ô số liệu của dòng đều trống.</summary>
    [JsonIgnore]
    public bool AllBlank => Texts is not { Count: > 0 } && Numbers.All(n => n is null);
}

/// <summary>
/// Một khối kỳ: dòng nhãn kỳ (cột A trống, cột B là nhãn) và các dòng đơn vị bên dưới. <see cref="Header"/> là giá trị lưu sẵn
/// của dòng nhãn (công thức SUM của HIV-INFO), chỉ để đối chiếu (S-04), không dùng làm số tổng. Tệp không có nhãn kỳ (NT-05) thì
/// <see cref="Label"/> lấy từ tên tệp khi nhận ra được (<see cref="LabelFromFileName"/>, quy tắc S-09), nếu không thì để trống (S-02).
/// </summary>
public sealed record Tt05Block(string Label, int Row, double?[] Header, IReadOnlyList<Tt05Row> Rows, bool LabelFromFileName = false)
{
    /// <summary>Tên xã, khi khối thuộc tệp của một xã (<see cref="Tt05Communes"/>). Tệp tỉnh, Viện, TW thì null và không ghi ra JSON.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Commune { get; init; }

    [JsonIgnore]
    public Tt05Period? Period => Tt05Period.Parse(Label);
}

public enum Tt05SheetStatus
{
    /// <summary>Đọc được: có đủ mọi cột của mẫu.</summary>
    Ok,

    /// <summary>Không có sheet này.</summary>
    Missing,

    /// <summary>Có sheet nhưng thiếu cột của mẫu (tiêu đề khác mẫu): không đọc, không kiểm (S-01, "Chưa kiểm tra").</summary>
    Mismatch,
}

/// <summary>Dòng đơn vị không thuộc khối quý nào (dòng tệp tính từ 1).</summary>
public sealed record Tt05LooseRow(string Name, int Row);

/// <summary>Kết quả đọc một biểu. <see cref="FileColumns"/>: cột trong tệp của từng cột mẫu (chỉ số = cột mẫu).</summary>
public sealed record Tt05Sheet(
    string Name, Tt05SheetStatus Status, IReadOnlyList<string> MissingColumns, int[] FileColumns, IReadOnlyList<Tt05Block> Blocks)
{
    /// <summary>
    /// Tên sheet trong tệp gốc khi khác tên biểu của mẫu, ví dụ "Bảng 7" của tệp xã là Bảng 8 của mẫu. Trùng tên thì null.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? FileName { get; init; }

    /// <summary>Dòng đơn vị nằm trước nhãn quý đầu tiên: không biết thuộc quý nào nên không dùng số, chỉ báo S-02. Không có thì null.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<Tt05LooseRow>? Loose { get; init; }

    /// <summary>Tên sheet để chỉ cho người dùng, luôn là tên trong tệp gốc.</summary>
    [JsonIgnore]
    public string Shown => FileName ?? Name;

    /// <summary>Địa chỉ ô trong tệp gốc của cột mẫu <paramref name="col"/> ở dòng <paramref name="row"/>.</summary>
    public string Address(int col, int row) =>
        Tt05Catalog.Address(col < FileColumns.Length && FileColumns[col] > 0 ? FileColumns[col] : col, row);
}

/// <summary>Kết quả đọc một tệp "Xuất theo biểu": 9 biểu theo thứ tự của mẫu.</summary>
public sealed record Tt05Workbook(IReadOnlyList<Tt05Sheet> Sheets)
{
    public Tt05Sheet? Sheet(string name) => Sheets.FirstOrDefault(s => s.Name == name);

    /// <summary>Tên xã, khi đây là tệp của một xã; không phải thì null.</summary>
    [JsonIgnore]
    public string? Commune => Sheets.SelectMany(s => s.Blocks).Select(b => b.Commune).FirstOrDefault(c => c is not null);

    /// <summary>Số biểu đọc được.</summary>
    [JsonIgnore]
    public int ReadableSheets => Sheets.Count(s => s.Status == Tt05SheetStatus.Ok);

    /// <summary>Các nhãn kỳ có trong tệp, theo thứ tự gặp đầu tiên.</summary>
    public IReadOnlyList<string> Labels() =>
        Sheets.SelectMany(s => s.Blocks).Select(b => b.Label).Distinct(StringComparer.Ordinal).ToList();
}

/// <summary>Đọc, ghi JSON của dữ liệu TT05 (lưu trong CSDL).</summary>
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(Tt05Sheet))]
[JsonSerializable(typeof(Tt05Workbook))]
[JsonSerializable(typeof(Tt05AnnualSheet))]
[JsonSerializable(typeof(List<Tt05FacilityMerge>))]
[JsonSerializable(typeof(List<Tt05TypedEstimate>))]
[JsonSerializable(typeof(List<Tt05Target>))]
[JsonSerializable(typeof(List<Tt05SavedChoice>))]
public sealed partial class Tt05Json : JsonSerializerContext;
