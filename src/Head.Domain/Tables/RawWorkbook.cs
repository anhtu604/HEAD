namespace Head.Domain.Tables;

/// <summary>Giá trị <c>null</c> của JS trong ô (ô lỗi #NULL!), khác với ô trống (chuỗi rỗng).</summary>
public sealed class JsNull
{
    public static readonly JsNull Value = new();

    private JsNull()
    {
    }

    public override string ToString() => "null";
}

/// <summary>Ô có kiểu lạ: <c>sheet_to_json</c> của SheetJS ném lỗi "unrecognized type …" khi đọc tới ô này.</summary>
public sealed record BadCell(string Type);

/// <summary>Vùng ô theo chỉ số từ 0 (dòng, cột đầu và cuối), như <c>decode_range</c> của SheetJS.</summary>
public readonly record struct SheetRange(int StartRow, int StartCol, int EndRow, int EndCol);

/// <summary>
/// Một sheet đọc như SheetJS 0.18.5 với <c>{dense: true}</c>, không đổi ô ngày thành Date (HMED, Sổ A6): giá trị thô của
/// từng ô (<see cref="string"/>, <see cref="double"/>, <see cref="bool"/>, <see cref="JsNull"/> hoặc <see cref="BadCell"/>),
/// vùng <c>!ref</c> và các vùng gộp ô <c>!merges</c>.
/// </summary>
public sealed class RawSheet(SheetRange? range, IReadOnlyList<SheetRange> merges, IReadOnlyDictionary<int, object?[]> rows,
    IReadOnlyDictionary<(int Row, int Col), string>? faults = null)
{
    /// <summary>Chữ thay cho kết quả của công thức mà tệp chưa lưu kết quả.</summary>
    public const string NoResult = "Công thức chưa lưu kết quả";

    /// <summary>
    /// Ô lỗi Excel (mã lỗi, ví dụ "#DIV/0!") hoặc công thức chưa lưu kết quả (<see cref="NoResult"/>); ô thường thì null. <see cref="Cell"/>
    /// vẫn trả như SheetJS, nên nơi nào không hỏi hàm này thì đọc như cũ.
    /// </summary>
    public string? Fault(int row, int col) => faults?.GetValueOrDefault((row, col));

    /// <summary>Vùng <c>!ref</c>; null khi sheet không có ô nào.</summary>
    public SheetRange? Range { get; } = range;

    public IReadOnlyList<SheetRange> Merges { get; } = merges;

    /// <summary>Giá trị ô (dòng, cột từ 0); null khi không có ô hoặc ô không mang giá trị (chuỗi rỗng theo defval).</summary>
    public object? Cell(int row, int col) =>
        col >= 0 && rows.TryGetValue(row, out var cells) && col < cells.Length ? cells[col] : null;
}

/// <summary>Sổ tính đọc đủ mọi sheet: tên sheet theo thứ tự trong tệp, sheet đọc được theo tên, cờ hệ ngày 1904.</summary>
public sealed record RawWorkbook(IReadOnlyList<string> SheetNames, IReadOnlyDictionary<string, RawSheet> Sheets, bool Date1904)
{
    /// <summary>Sheet theo tên; null khi không có hoặc SheetJS bỏ sheet vì lỗi đọc.</summary>
    public RawSheet? Sheet(string name) => Sheets.TryGetValue(name, out var sheet) ? sheet : null;
}
