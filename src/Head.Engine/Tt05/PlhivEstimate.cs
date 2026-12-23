using System.Globalization;

namespace Head.Engine.Tt05;

/// <summary>
/// Số người nhiễm HIV ước tính của một tỉnh, mẫu số của 95 thứ nhất. <paramref name="Year"/> null là số nhập từ trước HEAD 2.1.0, khi
/// ô nhập chưa hỏi năm.
/// </summary>
/// <param name="Date">Ngày nhập, yyyy-MM-dd; rỗng khi không biết.</param>
public sealed record PlhivEstimate(int? Year, double Value, string Source, string Date)
{
    /// <summary>Số dùng cho một năm: đúng năm, rồi đến năm gần nhất trước đó, sau cùng là số chưa ghi năm.</summary>
    public static PlhivEstimate? For(IEnumerable<PlhivEstimate> all, int year) =>
        all.Where(e => e.Year is null || e.Year <= year).OrderByDescending(e => e.Year ?? int.MinValue).FirstOrDefault();

    public string YearText => Year?.ToString(CultureInfo.InvariantCulture) ?? "Chưa ghi năm";

    public string SourceText => Source.Length > 0 ? Source : "Nhập tay, chưa ghi nguồn";
}
