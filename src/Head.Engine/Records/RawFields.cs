using Head.Engine.Columns;
using Head.Engine.Text;

namespace Head.Engine.Records;

/// <summary>Đọc ô gốc của bản ghi theo trường (<c>E(field)</c>, <c>N(t, field)</c>, <c>J(N(t, field))</c>).</summary>
public sealed class RawFields(IReadOnlyList<string> columns, ColumnMap map)
{
    private readonly Dictionary<string, int> index = columns
        .Select((c, i) => (c, i))
        .GroupBy(x => x.c, StringComparer.Ordinal)
        .ToDictionary(g => g.Key, g => g.First().i, StringComparer.Ordinal);

    /// <summary><c>E(field)</c>: trường có cột trong tệp.</summary>
    public bool Has(string field) => map[field].Length > 0;

    /// <summary><c>N(t, field)</c>: ô gốc; null khi trường không có cột, khóa không có hoặc ô null.</summary>
    public string? Get(CaseRecord t, string field) =>
        map[field] is { Length: > 0 } col && index.TryGetValue(col, out var i) ? t.Raw.Get(i) : null;

    /// <summary><c>J(N(t, field))</c>: ô gốc đã làm sạch, rỗng khi không có.</summary>
    public string Text(CaseRecord t, string field) => TextNormalizer.Clean(Get(t, field));
}
