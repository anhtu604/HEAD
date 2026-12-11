using Head.Domain.Tables;

namespace Head.Engine.Intake;

/// <summary>Tra chỉ số cột theo tên, để đọc ô như <c>row[colName]</c> của HEAD 1.0.</summary>
internal sealed class TableColumns
{
    private readonly Dictionary<string, int> index;

    public TableColumns(IReadOnlyList<string> columns)
    {
        index = new Dictionary<string, int>(columns.Count, StringComparer.Ordinal);
        for (var i = 0; i < columns.Count; i++)
        {
            index.TryAdd(columns[i], i);
        }
    }

    /// <summary>Chỉ số của cột <paramref name="name"/>, -1 khi bảng không có cột đó.</summary>
    public int IndexOf(string name) => index.TryGetValue(name, out var i) ? i : -1;

    /// <summary><c>row[name]</c>: null khi ô là null, khóa không có hoặc bảng không có cột.</summary>
    public string? Get(ImportedRow row, string name) => row.Get(IndexOf(name));
}
