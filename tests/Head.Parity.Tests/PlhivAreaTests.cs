using Head.Engine.Geo;
using Head.Engine.Tt05;

namespace Head.Parity.Tests;

/// <summary>Quy tắc nhận số người nhiễm ước tính theo địa bàn và chọn số trong một năm.</summary>
public sealed class PlhivAreaTests
{
    [Theory]
    // 1. Mọi tên là cách viết của tên tỉnh hiện nay.
    [InlineData("Hồ Chí Minh", "Thành phố Hồ Chí Minh")]
    [InlineData("TP. Hồ Chí Minh", "Thành phố Hồ Chí Minh")]
    [InlineData("Hồ Chí Minh|Thành phố Hồ Chí Minh", "Thành phố Hồ Chí Minh")]
    [InlineData("Tỉnh Hà Tĩnh", "Tỉnh Hà Tĩnh")]
    [InlineData("Hà Tĩnh|Tỉnh Hà Tĩnh", "Tỉnh Hà Tĩnh")]
    [InlineData("Thừa Thiên Huế", "Thành phố Huế")]
    // 2. Đủ mọi tỉnh trước sáp nhập, thứ tự và cách viết nào cũng được.
    [InlineData("Bà Rịa - Vũng Tàu|Bình Dương|Hồ Chí Minh", "Thành phố Hồ Chí Minh")]
    [InlineData("TP. Hồ Chí Minh|Tỉnh Bình Dương|Bình Dương|Tỉnh Bà Rịa - Vũng Tàu", "Thành phố Hồ Chí Minh")]
    // 3. Còn lại không đại diện tỉnh nào.
    [InlineData("Bình Dương", null)]
    [InlineData("Bình Dương|Hồ Chí Minh", null)]
    [InlineData("Bình Dương|Bà Rịa - Vũng Tàu", null)]
    [InlineData("Hà Tĩnh|Nghệ An", null)]
    [InlineData("Bà Rịa - Vũng Tàu|Bình Dương|Hồ Chí Minh|Hà Tĩnh", null)]
    [InlineData("dia-ban:0A1B", null)]
    [InlineData("Hà Tĩnh|", null)]
    [InlineData("", null)]
    public void WholeProvinceOfAKey(string area, string? expected) => Assert.Equal(expected, PlhivArea.Whole(area)?.Name);

    [Fact]
    public void EveryMergedProvinceNeedsAllItsFormerProvincesUnlessItsOwnNameStandsAlone()
    {
        var merged = 0;
        foreach (var p in AreaCatalog.Default.Provinces)
        {
            var former = AreaCatalog.Default.FormerProvinces.Where(f => f.Value == p.Code).Select(f => f.Key).ToList();
            Assert.Equal(p.Code, PlhivArea.Whole(p.Name)?.Code);
            Assert.Equal(p.Code, PlhivArea.Whole(string.Join('|', former))?.Code);
            if (former.Count < 2) continue;
            merged++;
            foreach (var lacking in former)
            {
                var rest = string.Join('|', former.Where(f => f != lacking));
                var own = Tt05Units.IsFormerProvince(rest) || rest.Contains('|') ? null : p.Code;
                Assert.Equal(own, PlhivArea.Whole(rest)?.Code);
                Assert.Equal(own is null, PlhivArea.IsPartOf(rest, p.Code));
            }
        }

        Assert.Equal(23, merged);
    }

    [Fact]
    public void KeysThatStandForNoProvinceOnlyMatchThemselves()
    {
        Assert.True(PlhivArea.Same("Bình Dương", "Bình Dương"));
        Assert.True(PlhivArea.Same("dia-ban:0A", "dia-ban:0A"));
        Assert.True(PlhivArea.Same("Hồ Chí Minh", "TP. Hồ Chí Minh|Hồ Chí Minh"));
        foreach (var (a, b) in new[] { ("Bình Dương", "Tỉnh Bình Dương"), ("Bình Dương", "Hồ Chí Minh"), ("dia-ban:0A", "dia-ban:0B"), ("Hà Tĩnh", "Nghệ An") })
        {
            Assert.False(PlhivArea.Same(a, b));
            Assert.False(PlhivArea.Same(b, a));
        }

        Assert.False(PlhivArea.IsPartOf("Bình Dương|Hà Tĩnh", AreaCatalog.Default.FormerProvinces["Bình Dương"]));
    }

    [Fact]
    public void TwoDifferentNumbersOfAYearAreNeverChosenBetween()
    {
        PlhivEstimate E(int? year, double value, string source = "", string date = "") => new(year, value, source, date);
        var clash = PlhivEstimate.For([E(2025, 70), E(2026, 60_500), E(2026, 61_000), E(null, 50)], 2026);
        Assert.Null(clash.Number); // không lùi về 2025
        Assert.Equal("Số người nhiễm ước tính năm 2026 có hai số khác nhau (60.500 và 61.000), cần giữ lại một số.", clash.Reason);
        Assert.Equal(70, PlhivEstimate.For([E(2025, 70), E(2026, 1), E(2026, 2)], 2025).Number!.Value);
        Assert.Equal("Số người nhiễm ước tính chưa ghi năm có 3 số khác nhau (1, 2 và 3), cần giữ lại một số.", PlhivEstimate.For([E(null, 3), E(null, 1), E(null, 2), E(null, 2)], 2026).Reason);

        // Bằng nhau là một số; giữ số có ghi nguồn.
        var same = PlhivEstimate.For([E(2026, 9, "", "2026-12-02"), E(2026, 9, "Nguồn giả", "2026-12-01")], 2026);
        Assert.Equal(("Nguồn giả", ""), (same.Number!.Source, same.Reason));
        Assert.Equal((null, ""), (PlhivEstimate.For([E(2027, 5)], 2026).Number, PlhivEstimate.For([], 2026).Reason));
    }
}
