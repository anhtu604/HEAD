using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

/// <summary>QĐ-T84: ô Tổng của Bảng 1 trống mà cả sáu nhóm ghi 0 thì đọc là 0, ở tuyến Tỉnh, Viện, Trung ương như tuyến Xã.</summary>
public sealed class Tt05HarmTotalTests
{
    private static readonly Tt05Period Q3 = new(2026, 3);
    private static readonly Tt05Span Span = Tt05Span.OfQuarter(2026, 3);
    private static readonly int[] Groups = [3, 6, 9, 12, 15, 18];
    private static readonly string[] Totals = ["1.21", "1.22", "1.23"];

    /// <summary>Sửa Bảng 1, Quý 3/2026 của các dòng được chọn: mọi nhóm bằng <paramref name="group"/>, ô Tổng bằng <paramref name="total"/>.</summary>
    private static List<Tt05Source> Edit(IEnumerable<Tt05Source> sources, Func<string, bool> row, double? group, double? total, Action<double?[]>? more = null) =>
        [.. sources.Select(s => s with { Workbook = s.Workbook with { Sheets = [.. s.Workbook.Sheets.Select(x => x.Name != "Bảng 1" ? x : x with { Blocks =
            [.. x.Blocks.Select(b => b.Period != Q3 ? b : b with { Rows = [.. b.Rows.Select(r => row(r.Name) ? Change(r, group, total, more) : r)] })] })] } })];

    private static Tt05Row Change(Tt05Row row, double? group, double? total, Action<double?[]>? more)
    {
        var numbers = row.Numbers.ToArray();
        for (var i = 0; i < 3; i++)
        {
            foreach (var g in Groups) numbers[g + i] = group;
            numbers[21 + i] = total;
        }

        more?.Invoke(numbers);
        return row with { Numbers = numbers };
    }

    private static double?[] Read(IReadOnlyList<Tt05Source> sources, Tt05UnitKey unit) => [.. Totals.Select(c => new Tt05Analytics(new(sources)).Measure(c, Span, [unit]).Value)];

    [Fact]
    public void ABlankTotalIsZeroOnlyWhenAllSixGroupsAreZero()
    {
        var files = Tt05IndicatorTests.Sources("tinh");
        var facility = new Tt05Series(files).Facilities("Hà Tĩnh")[0];
        foreach (var unit in new[] { new Tt05UnitKey("Hà Tĩnh", null), facility })
        {
            double?[] With(double? group, double? total, Action<double?[]>? more = null) => Read(Edit(files, n => n == (unit.Facility ?? unit.Province), group, total, more), unit);
            Assert.Equal([0, 0, 0], With(0, null));
            // Có nhóm khác 0: không tự cộng, chỉ dịch vụ đó chưa có số.
            Assert.Equal([null, 0, 0], With(0, null, n => n[3] = 5));
            // Có nhóm để trống: vẫn chưa có số.
            Assert.Equal([0, null, 0], With(0, null, n => n[19] = null));
            Assert.Equal([null, null, null], With(null, null));
            // Tệp ghi Tổng khác 0 trong khi cả sáu nhóm bằng 0: giữ đúng số tệp ghi, để bộ kiểm tra báo.
            Assert.Equal([7, 7, 7], With(0, 7));
            Assert.Equal([0, 0, 0], With(0, 0));
        }
    }

    [Fact]
    public void ScreensOfAllTiersCountTheProvinceAndShowZero()
    {
        var files = Edit(Files, n => n == "Hà Nội", 0, null);
        var board = new Tt05Dashboard(new(new Tt05Series(files)));
        Tt05Figures[] Row(Tt05Area area) => [.. board.View(Span, area).Topics.Single(t => t.Id == "harm").Tables.Single(t => t.Id == "harm.table").Rows.Single(r => r.Label == "Tổng").Cells];
        var own = new Tt05Area("Hà Nội", [new("Hà Nội", null)]);
        Assert.All(Row(own), f => Assert.Equal(0d, f.Value));
        Assert.Equal("Đến hết Quý 3/2026, có 0 người nhận bơm kim tiêm, 0 người nhận bao cao su, 0 người nhận chất bôi trơn.", board.View(Span, own).Topics.Single(t => t.Id == "harm").Comment);
        foreach (var case_ in new[] { "vienDu", "trungUongDu" })
        {
            var input = RegionWordTests.Input(case_);
            var units = input.Provinces.Select(p => new Tt05UnitKey(p.Name, null)).ToList();
            Assert.Equal(case_ == "vienDu" ? 18 : 34, units.Count);
            Assert.All(Row(new("Cả vùng", units)), f => Assert.Equal((units.Count, units.Count), (f.Used, f.Total)));
        }
    }

    [Fact]
    public void CommentsSayWhichNumberIsMissingInsteadOfRepeatingIt()
    {
        string Comment(Action<double?[]> more) => new Tt05Dashboard(new(new Tt05Series(Edit(Files, n => n == "Hà Nội", 0, null, more)))).View(Span, new("Hà Nội", [new("Hà Nội", null)]))
            .Topics.Single(t => t.Id == "harm").Comment;
        Assert.Equal("Đến hết Quý 3/2026, có 0 người nhận bao cao su, 0 người nhận chất bôi trơn. Chưa có số người nhận bơm kim tiêm.", Comment(n => n[3] = 5));
        Assert.Equal("Chưa có số người nhận bơm kim tiêm, người nhận bao cao su, người nhận chất bôi trơn.", Comment(n => n[3] = n[4] = n[5] = 5));
    }

    /// <summary>Ba báo cáo Word không dùng ô Tổng của Bảng 1: để trống hay ghi 0 đều ra cùng một tệp.</summary>
    [Fact]
    public void WordReportsAreByteIdentical()
    {
        foreach (var id in new[] { "vienDu", "trungUongDu" })
        {
            byte[] Word(double? total)
            {
                var input = RegionWordTests.Input(id) with { Quarterly = new(new(Edit(Files, n => n == "Hà Nội", 0, total))) };
                return new RegionReport(input, RegionHeading.Of(id == "vienDu" ? TierRegistry.FindInstitute("NIHE") : null), new Tt05RegionFigures(input)).Render(0);
            }

            Assert.Equal(Word(0), Word(null));
        }

        byte[] Own(double? total) => new ProvinceReport(new()
        {
            Province = "Hà Nội", Key = "Hà Nội", Now = new(2026, 1, 3), Cut = new(2026, 9, 30), Quarterly = new(new(Edit(Files, n => n == "Hà Nội", 0, total))),
            Annual = new([]), Estimates = new(new([]), []), Targets = new Dictionary<int, double?[]>(), Plhiv = [], Regions = [],
        }).Render(0);
        Assert.Equal(Own(0), Own(null));
    }

    /// <summary>Bộ kiểm tra và Excel góp ý dùng ô gốc: ô trống không thành số 0, số phát hiện như trước.</summary>
    [Fact]
    public void TheCheckerKeepsTheOriginalCells()
    {
        var files = Edit(Files, n => n == "Hà Nội", 0, null);
        var before = files.SelectMany(f => f.Workbook.Sheet("Bảng 1")!.Blocks).SelectMany(b => b.Rows).Select(r => string.Join('|', r.Numbers)).ToList();
        _ = Read(files, new("Hà Nội", null));
        Assert.Equal(before, files.SelectMany(f => f.Workbook.Sheet("Bảng 1")!.Blocks).SelectMany(b => b.Rows).Select(r => string.Join('|', r.Numbers)));
        // Nếu ô trống bị đọc là 0 thì B1-03 (số cộng dồn giảm so với quý trước) sẽ báo thêm ở cột 21, 22, 23.
        int Falls(IReadOnlyList<Tt05Source> s) => new Tt05Checks(s).Run(s[0].Id, true).Findings.Where(f => f.Code == "B1-03" && f.Unit == "Hà Nội").Sum(f => f.Cells.Count);
        var (blank, zero) = (Falls(files), Falls(Edit(Files, n => n == "Hà Nội", 0, 0)));
        Assert.True(zero > blank, $"{zero} và {blank}");
        // So hai tệp: ô trống và ô ghi 0 vẫn là khác nhau.
        int Differ(double? other) => new Tt05Checks([files[0], Edit(Files, n => n == "Hà Nội", 0, other)[0] with { Id = 2 }]).Run(1, true, compareId: 2)
            .Findings.Where(f => f.Sheet == "Bảng 1" && f.Unit == "Hà Nội").Sum(f => f.Cells.Count);
        Assert.Equal(Differ(null) + 3, Differ(0));
    }

    private static IReadOnlyList<Tt05Source> Files => [new(1, "ca-nuoc.xlsx", Tt05Fixture.Read("region/ca-nuoc.xlsx"))];
}
