using Head.Engine.Filters;
using Head.Export.Reports;

namespace Head.Parity.Tests;

/// <summary>Dòng "Bộ lọc đang áp dụng" của trang "Bo loc" (hàm <c>mi</c> và mảng <c>ln</c> của legacy/src/app.js).</summary>
public sealed class FilterSummaryTests
{
    private static IReadOnlyList<FilterChoice> Options(params string[] labels) => [.. labels.Select(l => new FilterChoice("v" + l, l))];

    private static IReadOnlySet<string> Pick(params string[] labels) => labels.Select(l => "v" + l).ToHashSet(StringComparer.Ordinal);

    [Theory]
    [InlineData("A,B,C,D", "A,B,C", "Loại ca D")]
    [InlineData("A,B,C,D,E", "A,B,C", "Loại ca D, E")]
    [InlineData("A,B,C,D,E,F", "A,B,C", "A, B, C")]
    [InlineData("A,B", "A", "A")]
    [InlineData("A,B,C", "A,B", "Loại ca C")]
    [InlineData("A,B,C,D", "A,B", "A, B")]
    [InlineData("A,B,C,D,E,F", "A,B,C,D", "Loại ca E, F")]
    [InlineData("A,B,C,D,E,F,G,H,I,J", "B,C,D,E,F", "B, C, D và 2 mục khác")]
    [InlineData("A,B,C", "A,X", "A")]
    public void Row_follows_mi(string options, string selected, string expected)
    {
        var (label, value) = FilterSummary.Row("Nhãn", Options(options.Split(',')), Pick(selected.Split(',')));
        Assert.Equal("Nhãn", label);
        Assert.Equal(expected, value);
    }

    [Fact]
    public void Rows_keep_ln_order_and_skip_filters_without_choices()
    {
        var options = new Dictionary<string, IReadOnlyList<FilterChoice>>
        {
            [FilterKeys.Risk] = Options("MSM", "NCMT"),
            [FilterKeys.Sex] = Options("Nam", "Nữ"),
            [FilterKeys.Province] = [],
        };
        var selection = new Dictionary<string, IReadOnlySet<string>>
        {
            [FilterKeys.Risk] = Pick("NCMT"),
            [FilterKeys.Sex] = Pick("Nữ"),
            [FilterKeys.Province] = Pick("Tỉnh A"),
            [FilterKeys.Age] = Pick("<15"),
        };
        Assert.Equal([("Giới tính", "Nữ"), ("Đối tượng", "NCMT")], FilterSummary.Rows(options, selection));
    }
}
