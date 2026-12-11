using System.Globalization;

namespace Head.Engine.Text;

/// <summary>
/// Thứ tự so sánh chuỗi của HEAD 1.0 (<c>rt</c>: <c>localeCompare(…, "vi", { numeric: true })</c>): bộ so sánh ICU
/// tiếng Việt, số trong chuỗi so theo giá trị.
/// </summary>
public sealed class ViCollation : IComparer<string>
{
    private static readonly CompareInfo Vi = CultureInfo.GetCultureInfo("vi-VN").CompareInfo;

    /// <summary>Bộ so sánh dùng chung.</summary>
    public static readonly ViCollation Instance = new();

    private ViCollation()
    {
    }

    /// <inheritdoc/>
    public int Compare(string? x, string? y) => Vi.Compare(x ?? "", y ?? "", CompareOptions.NumericOrdering);
}
