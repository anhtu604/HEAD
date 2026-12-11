namespace Head.Domain.Tables;

/// <summary>
/// Một dòng dữ liệu như <c>sheet_to_json</c> của HEAD 1.0 trả về. <see cref="Values"/> theo thứ tự
/// <see cref="ImportedTable.Columns"/>; null là chữ rỗng của JS <c>null</c> (ô lỗi #NULL!). <see cref="Missing"/> đánh
/// dấu khóa không có trong đối tượng JS (undefined), null khi dòng có đủ khóa.
/// </summary>
public sealed record ImportedRow(string?[] Values, bool[]? Missing)
{
    /// <summary>Giá trị ô ở cột <paramref name="index"/>; null khi ô là JS null, khóa không có hoặc cột không tồn tại (-1).</summary>
    public string? Get(int index) => index < 0 || (Missing is { } m && m[index]) ? null : Values[index];

    /// <summary>Đối tượng JS có khóa của cột <paramref name="index"/> (kể cả khi giá trị là null).</summary>
    public bool Has(int index) => index >= 0 && !(Missing is { } m && m[index]);
}

/// <summary>Bảng đọc từ tệp: tên sheet đã chọn, khóa cột theo thứ tự Object.keys, các dòng không rỗng.</summary>
public sealed record ImportedTable(string? SheetName, IReadOnlyList<string> Columns, IReadOnlyList<ImportedRow> Rows)
{
    public static readonly ImportedTable Empty = new(null, [], []);
}
