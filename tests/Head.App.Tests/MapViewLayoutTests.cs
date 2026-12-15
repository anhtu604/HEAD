using Head.Engine.Geo;

namespace Head.App.Tests;

/// <summary>
/// Bố cục bản đồ của giao diện (<see cref="MapLayout.CreateView"/>, duyệt 15/12/2026): đảo xa vào khung riêng chỉ khi làm
/// bản đồ co lại; toàn quốc vẽ mọi đảo đúng chỗ và có tên Hoàng Sa, Trường Sa, Biển Đông; thứ tự xã như bố cục HEAD 1.0.
/// </summary>
public sealed class MapViewLayoutTests
{
    private static IReadOnlyList<ShapeProvince> Provinces(params string[] codes) =>
        codes.Length == 0
            ? CommuneShapes.Default.Provinces
            : codes.Select(c => CommuneShapes.Default.Provinces.First(p => p.Code == c)).ToList();

    [Fact]
    public void National_map_draws_every_island_in_place_with_names()
    {
        var layout = MapLayout.CreateView(Provinces());
        Assert.Empty(layout.Insets);
        Assert.False(layout.HasIsland);
        Assert.DoesNotContain(layout.Units, u => u.IsIsland);
        Assert.Equal(
            new[] { "Biển Đông", "Quần đảo Hoàng Sa", "Quần đảo Trường Sa" }.Order(StringComparer.Ordinal),
            layout.Labels.Select(l => l.Text).Order(StringComparer.Ordinal));
        Assert.Equal("(Đà Nẵng)", layout.Labels.Single(l => l.Text == "Quần đảo Hoàng Sa").Sub);
        Assert.Equal("(Khánh Hòa)", layout.Labels.Single(l => l.Text == "Quần đảo Trường Sa").Sub);

        // Tên nằm trong khung bản đồ 730 × 610 tại (28, 70).
        Assert.All(layout.Labels, l => Assert.InRange(l.X, 28, 758));
        Assert.All(layout.Labels, l => Assert.InRange(l.Y, 70, 680));
    }

    [Theory]
    [InlineData("56", MapLayout.TruongSaCode, "Quần đảo Trường Sa")]
    [InlineData("48", MapLayout.HoangSaCode, "Quần đảo Hoàng Sa")]
    [InlineData("79", MapLayout.IslandCode, "Côn Đảo")]
    public void Far_island_of_one_province_goes_into_its_own_box(string province, string code, string title)
    {
        var layout = MapLayout.CreateView(Provinces(province));
        var inset = Assert.Single(layout.Insets);
        Assert.Equal((code, title), (inset.Code, inset.Title));
        Assert.InRange(inset.X, 28, 758 - inset.W);
        Assert.InRange(inset.Y, 70, 680 - inset.H);

        // Khung đặt ở chỗ trống: không điểm nào của đất liền nằm trong khung.
        var land = layout.Units.Where(u => !u.IsIsland).SelectMany(u => Points(u.Path));
        Assert.DoesNotContain(land, pt => pt.X > inset.X && pt.X < inset.X + inset.W && pt.Y > inset.Y && pt.Y < inset.Y + inset.H);
        Assert.True(layout.HasIsland);
        Assert.Empty(layout.Labels);
        var unit = Assert.Single(layout.Units, u => u.IsIsland);
        Assert.Equal(code, unit.Commune.Code);

        // Đảo nằm gọn trong khung riêng.
        var box = MapLayout.PathBox(unit.Path);
        Assert.InRange(box[0], inset.X, inset.X + inset.W);
        Assert.InRange(box[2], inset.X, inset.X + inset.W);
        Assert.InRange(box[1], inset.Y, inset.Y + inset.H);
        Assert.InRange(box[3], inset.Y, inset.Y + inset.H);
    }

    private static IEnumerable<(double X, double Y)> Points(string path) =>
        path.Split('Z', StringSplitOptions.RemoveEmptyEntries)
            .SelectMany(ring => ring[1..].Split('L'))
            .Select(pt => pt.Split(','))
            .Select(xy => (double.Parse(xy[0], System.Globalization.CultureInfo.InvariantCulture), double.Parse(xy[1], System.Globalization.CultureInfo.InvariantCulture)));

    [Theory]
    [InlineData("01")]
    [InlineData("56")]
    [InlineData("")]
    public void Commune_order_matches_the_head_1_layout(string province)
    {
        var provinces = province.Length == 0 ? Provinces() : Provinces(province);
        var view = MapLayout.CreateView(provinces);
        var head1 = MapLayout.Create(provinces);
        Assert.Equal(head1.Key, view.Key);
        Assert.Equal(head1.Units.Select(u => u.Commune.Code), view.Units.Select(u => u.Commune.Code));
    }

    [Fact]
    public void Province_without_far_islands_matches_the_head_1_layout()
    {
        var provinces = Provinces("01");
        Assert.Equal(MapLayout.Create(provinces).Units.Select(u => u.Path), MapLayout.CreateView(provinces).Units.Select(u => u.Path));
    }
}
