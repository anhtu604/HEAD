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

    [Fact]
    public void Labels_keep_CuTru_for_residence_and_include_seven_advanced_filters()
    {
        Assert.Contains(FilterSummary.Labels, x => x.Key == FilterKeys.Residence && x.Label == "Cư trú");
        var advanced = FilterSummary.Labels.Where(x => FilterKeys.Advanced.Contains(x.Key)).Select(x => x.Key).ToArray();
        Assert.Equal(FilterKeys.Advanced.ToArray(), advanced);
    }

    [Fact]
    public void Rows_include_advanced_filters_and_collapse_ethnicity_minority_group()
    {
        var options = new Dictionary<string, IReadOnlyList<FilterChoice>>
        {
            [FilterKeys.Residence] = Options("Đang cư trú", "Mất dấu"),
            [FilterKeys.Route] = Options("Tình dục", "Đường máu"),
            [FilterKeys.Ethnicity] =
            [
                new("Kinh", "Kinh"),
                new(FilterKeys.MinorityOption, FilterKeys.MinorityOption),
                new("Ba Na", "Ba Na"),
                new("Hoa", "Hoa"),
                new("Không rõ", "Không rõ"),
            ],
            [FilterKeys.TreatmentFacility] = Options("OPC An Lạc", "OPC Bình Minh"),
        };
        var selection = new Dictionary<string, IReadOnlySet<string>>
        {
            [FilterKeys.Residence] = Pick("Đang cư trú"),
            [FilterKeys.Route] = Pick("Đường máu"),
            [FilterKeys.Ethnicity] = new HashSet<string>([FilterKeys.MinorityOption, "Ba Na", "Hoa"], StringComparer.Ordinal),
            [FilterKeys.TreatmentFacility] = Pick("OPC An Lạc"),
        };

        var rows = FilterSummary.Rows(options, selection);
        Assert.Equal(
            [
                ("Cư trú", "Đang cư trú"),
                ("Đường lây", "Đường máu"),
                ("Dân tộc", FilterKeys.MinorityOption),
                ("Cơ sở điều trị hiện tại", "OPC An Lạc"),
            ],
            rows);

        // Bỏ chọn Hoa (còn Kinh, Ba Na, Không rõ) → "Loại ca Hoa" (bỏ qua mục gộp Dân tộc thiểu số).
        selection[FilterKeys.Ethnicity] = new HashSet<string>(["Kinh", "Ba Na", "Không rõ"], StringComparer.Ordinal);
        Assert.Equal(("Dân tộc", "Loại ca Hoa"), FilterSummary.Rows(options, selection).Single(r => r.Label == "Dân tộc"));
    }
}
