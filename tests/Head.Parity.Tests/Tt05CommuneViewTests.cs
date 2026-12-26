using System.Text.Json;
using Head.Engine.Tt05;

namespace Head.Parity.Tests;

/// <summary>Màn Thông tư 05 của tuyến xã (G10b). Số mong đợi lấy từ manifest của bộ sinh, không đọc lại tệp.</summary>
public sealed class Tt05CommuneViewTests
{
    private const string Commune = "Xã Giả Định", Station = "Trạm Y tế Giả Định", Hospital = "Bệnh viện Giả 01";
    private static readonly Tt05Period Q1 = new(2026, 1), Q2 = new(2026, 2), Q3 = new(2026, 3);
    private static readonly JsonElement Manifest = JsonDocument.Parse(Tt05Fixture.Bytes("xa/manifest.json")).RootElement;
    private static readonly string[] Services = ["Bơm kim tiêm", "Bao cao su", "Chất bôi trơn"];

    private static double? Want(string file, string sheet, Tt05Period period, int col)
    {
        var v = Manifest.GetProperty("files").EnumerateArray().Single(f => f.GetProperty("file").GetString() == file)
            .GetProperty("values").GetProperty(period.Label).GetProperty(sheet)[col - 3];
        return v.ValueKind == JsonValueKind.Null ? null : v.GetDouble();
    }

    private static Tt05Source Source(string file, long id = 1, int back = 0)
    {
        var wb = Tt05Fixture.Read("xa/" + file);
        return new(id, file, back == 0 ? wb : wb with { Sheets = [.. wb.Sheets.Select(s => s with { Blocks = [.. s.Blocks.Select(b => b with { Label = b.Period!.Value.Back(back).Label })] })] });
    }

    private static Tt05CommuneReport View(Tt05Period? period, params Tt05Source[] sources) => Tt05CommuneView.Build(sources, new HashSet<Tt05Period>(), Commune, period);

    private static Tt05Source Without(Tt05Source source, string sheet, Tt05Period period) => source with
    {
        Workbook = new([.. source.Workbook.Sheets.Select(s => s.Name != sheet ? s : s with
        {
            Blocks = [.. s.Blocks.Select(b => b.Period != period ? b : b with { Rows = [.. b.Rows.Select(r => r with { Numbers = new double?[r.Numbers.Length] })] })],
        })]),
    };

    [Fact]
    public void ThreeStatesOfATableAreKeptApart()
    {
        var zero = View(Q2, Source("xa-trang-thai.xlsx"));
        Assert.Equal("2 bảng có số khác 0, 6 bảng ghi 0", zero.Summary);
        Assert.Equal(["Bảng 1", "Bảng 8"], zero.Tables.Where(t => t.State == "number").Select(t => t.Sheet));
        Assert.Equal(["Bảng 2", "Bảng 3", "Bảng 4", "Bảng 5", "Bảng 6", "Bảng 7"], zero.Tables.Where(t => t.State == "zero").Select(t => t.Sheet));
        // Ghi 0 thì thẻ vẫn hiện số 0, không coi là thiếu số.
        Assert.Equal(0, zero.Cards.Single(c => c.Id == "test").Value);
        Assert.Empty(zero.MissingCards);
        Assert.Empty(zero.Groups!.Bars);
        Assert.Equal(12, zero.Groups.Zero.Count);
        Assert.Equal("Xã và các đơn vị đều ghi 0.", zero.Parts.Single(p => p.Title == "Xét nghiệm HIV").Quiet);

        var blank = View(Q1, Source("xa-trang-thai.xlsx"));
        Assert.Equal("2 bảng có số khác 0, 1 bảng ghi 0, 5 bảng chưa có số", blank.Summary);
        Assert.Equal(["Bảng 3", "Bảng 4", "Bảng 5", "Bảng 6", "Bảng 7"], blank.Tables.Where(t => t.State == "blank").Select(t => t.Sheet));
        Assert.Equal(["Bảng 8"], blank.Tables.Where(t => t.State == "zero").Select(t => t.Sheet));
        Assert.DoesNotContain(blank.Tables, t => t.Name.StartsWith("Chẩn đoán sớm", StringComparison.Ordinal));
    }

    [Fact]
    public void CardsUseTheCommuneRowAndCompareWithTheQuarterBefore()
    {
        var view = View(Q2, Source("xa-2.xlsx"));
        var test = view.Cards.Single(c => c.Id == "test");
        double now = Want("xa-2.xlsx", "Bảng 2", Q2, 171)!.Value, before = Want("xa-2.xlsx", "Bảng 2", Q1, 171)!.Value;
        Assert.Equal(now, test.Value);
        Assert.NotEqual(now, before);
        Assert.StartsWith((now > before ? "Tăng " : "Giảm ") + Math.Abs(now - before), test.Text, StringComparison.Ordinal);
        Assert.Contains("Quý 1/2026", test.Text, StringComparison.Ordinal);
        Assert.Equal(["test", "pregnant", "media"], view.Cards.Select(c => c.Id));
        Assert.Equal([Q1.Label, Q2.Label, Q3.Label], view.Periods.Select(p => p.Id));
        Assert.Equal("Quý 3/2026", View(null, Source("xa-2.xlsx")).Label);
        Assert.Equal("Chưa so được vì chưa có số Quý 4/2025", View(Q1, Source("xa-2.xlsx")).Cards[0].Text);
        // Phụ nữ mang thai chỉ tính một lần, không cộng hai thời kỳ.
        Assert.Equal(Want("xa-2.xlsx", "Bảng 2", Q2, 63), view.Cards.Single(c => c.Id == "pregnant").Value);
    }

    [Fact]
    public void NewPeopleIsTheDifferenceWithinTheYear()
    {
        const string file = "xa-2.xlsx";
        var first = View(Q1, Source(file)).Harm!;
        var second = View(Q2, Source(file)).Harm!;
        for (var i = 0; i < 3; i++)
        {
            Assert.Equal(Services[i], second.Items[i].Name);
            Assert.Equal(Want(file, "Bảng 1", Q1, 21 + i), first.Items[i].Added.Value);
            Assert.Equal(Want(file, "Bảng 1", Q2, 21 + i) - Want(file, "Bảng 1", Q1, 21 + i), second.Items[i].Added.Value);
            Assert.Equal(Want(file, "Bảng 1", Q2, 21 + i), second.Items[i].Value);
        }
    }

    [Fact]
    public void NewPeopleSaysWhyItCannotBeCounted()
    {
        // Quý trước trống.
        var gap = View(Q2, Without(Source("xa-2.xlsx"), "Bảng 1", Q1)).Harm!;
        Assert.All(gap.Items, i => Assert.Equal((null, "Chưa tính được vì chưa có số Quý 1", false), (i.Added.Value, i.Added.Reason, i.Added.Wrong)));
        // Chưa nạp quý trước.
        Assert.Equal("Chưa tính được vì chưa có số Quý 1", View(Q2, Source("xa-don-vi-khac.xlsx") with { Workbook = Only("xa-don-vi-khac.xlsx", Q2) }).Harm!.Items[0].Added.Reason);
        // Quý trước đang chờ chọn tệp.
        var open = Tt05CommuneView.Build([Source("xa-2.xlsx") with { Workbook = Only("xa-2.xlsx", Q2) }], new HashSet<Tt05Period> { Q1 }, Commune, Q2);
        Assert.Equal("Chưa tính được vì chưa chọn tệp cho Quý 1", open.Harm!.Items[0].Added.Reason);
        Assert.Equal("Chưa so được vì chưa chọn tệp cho Quý 1/2026", open.Cards[0].Text);
        // Số cộng dồn giảm: không hiện số âm.
        var down = View(Q3, Source("xa-trang-thai.xlsx")).Harm!.Items;
        Assert.Equal((null, "Số cộng dồn thấp hơn quý trước, cần xem lại", true), (down[0].Added.Value, down[0].Added.Reason, down[0].Added.Wrong));
        Assert.Equal(0, down[1].Added.Value);
        // Quý 3/2025 cộng dồn qua hai địa giới.
        Assert.Equal("Không tính được vì địa giới xã đã đổi từ Quý 3", View(Q3.Back(4), Source("xa-2.xlsx", back: 4)).Harm!.Items[0].Added.Reason);

        static Tt05Workbook Only(string file, Tt05Period period) => new([.. Tt05Fixture.Read("xa/" + file).Sheets.Select(s => s with { Blocks = [.. s.Blocks.Where(b => b.Period == period)] })]);
    }

    [Fact]
    public void HarmReductionIsShortWhenAllThreeNumbersAreZero()
    {
        var source = Source("xa-2.xlsx");
        var zero = source with { Workbook = new([.. source.Workbook.Sheets.Select(s => s.Name != "Bảng 1" ? s : s with { Blocks = [.. s.Blocks.Select(b => b with { Rows = [.. b.Rows.Select(r => r with { Numbers = [.. r.Numbers.Select((_, c) => c < 3 ? (double?)null : 0)] })] })] })]) };
        var harm = View(Q1, zero).Harm!;
        Assert.True(harm.Zero);
        Assert.Empty(harm.Groups);
        // Hai số bằng 0, một số để trống mà có nhóm (cột 3) cũng trống: chưa đủ để nói xã ghi 0 người. Cột 21 là tổng số người nhận bơm kim tiêm.
        var partly = zero with { Workbook = new([.. zero.Workbook.Sheets.Select(s => s.Name != "Bảng 1" ? s : s with { Blocks = [.. s.Blocks.Select(b => b with { Rows = [.. b.Rows.Select(r => r with { Numbers = [.. r.Numbers.Select((n, i) => i is 3 or 21 ? null : n)] })] })] })]) };
        harm = View(Q1, partly).Harm!;
        Assert.False(harm.Zero);
        Assert.Equal([null, 0, 0], harm.Items.Select(i => i.Value));
        Assert.False(View(Q1, source).Harm!.Zero);
        Assert.Null(View(Q1, Without(source, "Bảng 1", Q1)).Harm);
        Assert.Contains("Can thiệp giảm hại", View(Q1, Without(source, "Bảng 1", Q1)).MissingCards);
    }

    [Fact]
    public void BlankTotalIsZeroOnlyWhenAllSixGroupsAreZero()
    {
        const string file = "xa-tong-trong.xlsx";
        var source = Source(file);
        Assert.All([21, 22, 23], c => Assert.Null(Want(file, "Bảng 1", Q1, c)));
        var first = View(Q1, source);
        Assert.True(first.Harm!.Zero);
        Assert.Empty(first.Harm.Groups);
        Assert.Equal(6, first.Harm.ZeroGroups.Count);
        Assert.DoesNotContain("Can thiệp giảm hại", first.MissingCards);
        Assert.Equal("zero", first.Tables.Single(t => t.Sheet == "Bảng 1").State);
        // Theo đơn vị: xã và trạm cùng đọc là 0.
        var part = first.Parts.Single(p => p.Title == "Can thiệp giảm hại");
        Assert.All(part.Lines, l => Assert.Equal((0d, 0d, "same"), (l.Own.Value, l.Units.Single(u => u.State != "norow").Value, l.Kind)));
        Assert.Equal("Xã và các đơn vị đều ghi 0.", part.Quiet);

        // Quý 1 trống kiểu này, quý 2 có 8 thì người mới là 8. Một nhóm trống thì vẫn chưa có số.
        var second = View(Q2, source).Harm!;
        Assert.Equal((8d, 8d), (second.Items[0].Value, second.Items[0].Added.Value));
        Assert.Equal((null, "Chưa có số"), (second.Items[1].Value, second.Items[1].Added.Reason));
        Assert.Equal((0d, 0d), (second.Items[2].Value, second.Items[2].Added.Value));
        Assert.False(second.Zero);
        Assert.Null(View(Q2, source).Parts.Single(p => p.Title == "Can thiệp giảm hại").Lines[1].Own.Value);

        // Có nhóm khác 0 mà Tổng trống: không tự cộng.
        var third = View(Q3, source).Harm!;
        Assert.Equal((null, "Chưa có số"), (third.Items[0].Value, third.Items[0].Added.Reason));
        Assert.False(third.Zero);

        // Số đã đọc từ tệp và Excel góp ý giữ ô gốc.
        Assert.All(source.Workbook.Sheet("Bảng 1")!.Blocks.Single(b => b.Period == Q1).Rows, r => Assert.True(r.IsBlank(21)));
    }

    [Fact]
    public void UnitsAreComparedButNeverAdded()
    {
        var view = View(Q2, Source("xa-2.xlsx"));
        Assert.Equal([Station, Hospital], view.Units);
        var media = view.Parts.Single(p => p.Title == "Truyền thông").Lines[1];
        Assert.Equal((60.0, 0.0, "diff", "Xã nhiều hơn 60"), (media.Own.Value, media.Sum, media.Kind, media.Text));
        Assert.Equal(["value", "norow"], media.Units.Select(u => u.State));
        Assert.Equal("Khác số của đơn vị", view.Cards.Single(c => c.Id == "media").Flag);
        var test = view.Parts.Single(p => p.Title == "Xét nghiệm HIV").Lines[0];
        Assert.Equal((test.Sum, "same", "Khớp"), (test.Own.Value, test.Kind, test.Text));

        // Trạm trống cả quý: "chưa có số", không phải 0.
        var blank = View(Q3, Source("xa-2.xlsx")).Parts.Single(p => p.Title == "Truyền thông").Lines[1];
        Assert.Equal((null, "diff", "Đơn vị chưa có số", "blank"), (blank.Sum, blank.Kind, blank.Text, blank.Units[0].State));
        // Tệp chỉ có xã: không có phần theo đơn vị.
        Assert.Empty(View(Q2, Source("xa-1.xlsx")).Parts);
        // Nạp cả hai kiểu, theo thứ tự nào cũng ra cùng số và vẫn xem được theo đơn vị.
        foreach (var both in new[] { View(Q2, Source("xa-1.xlsx"), Source("xa-2.xlsx", 2)), View(Q2, Source("xa-2.xlsx"), Source("xa-1.xlsx", 2)) })
        {
            Assert.Equal(view.Units, both.Units);
            Assert.Equal(JsonSerializer.Serialize(view.Cards), JsonSerializer.Serialize(both.Cards));
            Assert.Equal(JsonSerializer.Serialize(view.Parts), JsonSerializer.Serialize(both.Parts));
        }
    }

    [Fact]
    public void SecondRowIsShownApart()
    {
        var second = Assert.Single(View(Q2, Source("xa-2.xlsx")).Second);
        Assert.Equal(("Bảng 2", 4), (second.Sheet, second.Cells));
        Assert.Contains(second.Lines, l => l.Name == "Lượt xét nghiệm" && l.Own == Want("xa-2.xlsx", "Bảng 2", Q2, 171) && l.Second is > 0);
        Assert.Empty(View(Q1, Source("xa-2.xlsx")).Second);
        Assert.Empty(View(Q3, Source("xa-2.xlsx")).Second);
    }

    [Fact]
    public void TrendStopsAtTheMerge()
    {
        var full = View(Q3, Source("xa-1.xlsx"));
        Assert.Equal(["Quý 1/2026", "Quý 2/2026", "Quý 3/2026"], full.Trend.Select(p => p.Label));
        Assert.Equal("", full.TrendNote);
        var cut = View(Q3.Back(4), Source("xa-1.xlsx", back: 4));
        Assert.Equal(["Quý 3/2025"], cut.Trend.Select(p => p.Label));
        Assert.Equal("Không vẽ các quý trước Quý 3/2025 vì địa giới xã đã đổi.", cut.TrendNote);
        Assert.Equal("Không so với Quý 2/2025 vì địa giới xã đã đổi", cut.Cards[0].Text);
    }

    [Fact]
    public void LastYearAcrossTheMergeIsNeverReportedAsAMissingFile()
    {
        string[] Missing(params Tt05Source[] files) => [.. new Tt05Checks(files).Run(files[0].Id).Coverage.Values.SelectMany(c => c.MissingComparisons).Distinct()];
        // Chưa nạp tệp 2025 và đã nạp tệp 2025 đều ra cùng một câu.
        var alone = Missing(Source("xa-khong-nam-truoc.xlsx"));
        Assert.Contains("Không so với năm 2025 vì địa giới xã đã đổi", alone);
        Assert.DoesNotContain(alone, m => m.Contains("chưa nạp Quý 1/2025", StringComparison.Ordinal) || m.Contains("chưa nạp Quý 2/2025", StringComparison.Ordinal));
        Assert.Contains("Không so với năm 2025 vì địa giới xã đã đổi", Missing(Source("xa-khong-nam-truoc.xlsx"), Source("xa-1.xlsx", 2, back: 4)));
        // Quý 3/2026 so với Quý 3/2025 là cùng địa giới: thiếu tệp thì vẫn nhắc.
        Assert.Contains("Chưa so được với cùng quý năm trước vì chưa nạp Quý 3/2025", Missing(Source("xa-1.xlsx")));
    }

    [Fact]
    public void DifferencesNameTheUnitAndTheColumn()
    {
        Tt05Source[] files = [Source("xa-2.xlsx"), Source("xa-don-vi-khac.xlsx", 2), Source("xa-1.xlsx", 3)];
        var (used, choices) = Tt05CommuneFiles.Resolve(files, []);
        var choice = Assert.Single(choices);
        var rows = Tt05CommuneFiles.Differences(files, choice);
        Assert.Equal(["Số lượt truyền thông về HIV/AIDS (các hình thức)", "Số lượt người được truyền thông về HIV/AIDS"], rows.Select(r => r.Name));
        Assert.All(rows, r => Assert.Equal(("Bảng 8", Station), (r.Sheet, r.Unit)));
        Assert.Equal([["0", "2", "Không có dòng"], ["0", "10", "Không có dòng"]], rows.Select(r => r.Values));
        Assert.Equal([true, true, false], files.Select(f => Tt05CommuneFiles.HasUnits(f, Q2)));
        Assert.True(Tt05CommuneView.Build(used, choices.Select(c => c.Period).ToHashSet(), Commune, Q2).Open);

        Tt05Source[] own = [Source("xa-1.xlsx"), Source("xa-1-khac-so.xlsx", 2)];
        var total = Assert.Single(Tt05CommuneFiles.Differences(own, Assert.Single(Tt05CommuneFiles.Resolve(own, []).Choices)));
        Assert.Equal(("", "60", "61"), (total.Unit, total.Values[0], total.Values[1]));
    }

    [Fact]
    public void DuplicateRowNamesDoNotBreakTheComparison()
    {
        Tt05Source[] files = [Source("xa-ba-dong.xlsx"), Source("xa-don-vi-khac.xlsx", 2)];
        Assert.NotEmpty(Tt05CommuneFiles.Differences(files, Assert.Single(Tt05CommuneFiles.Resolve(files, []).Choices)));
    }
}
