using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using System.Xml.Linq;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

/// <summary>Word tuyến xã trên tệp giả. Số mong đợi lấy từ manifest của bộ sinh, không lấy từ phần tính của HEAD.</summary>
public sealed class CommuneWordTests
{
    private const string Commune = "Xã Giả Định";
    private static readonly XNamespace W = Nd30Word.NsW, C = Nd30Word.NsC;
    private static readonly Tt05Period Q1 = new(2026, 1), Q2 = new(2026, 2), Q3 = new(2026, 3);
    private static readonly JsonElement Manifest = JsonDocument.Parse(Tt05Fixture.Bytes("xa/manifest.json")).RootElement;

    private static double? Want(string file, string sheet, Tt05Period period, int col)
    {
        var v = Manifest.GetProperty("files").EnumerateArray().Single(f => f.GetProperty("file").GetString() == file)
            .GetProperty("values").GetProperty(period.Label).GetProperty(sheet)[col - 3];
        return v.ValueKind == JsonValueKind.Null ? null : v.GetDouble();
    }

    private static string N(double? v) => v?.ToString("#,0.####", CultureInfo.GetCultureInfo("vi-VN")) ?? "Chưa có số";

    private sealed record Doc(string Text, string[][][] Tables, int Charts, byte[] Bytes)
    {
        public string[] Row(string first) => Tables.SelectMany(t => t).First(r => r[0] == first);
    }

    private static Tt05Source Source(string file, Func<Tt05Row, string, Tt05Row>? change = null)
    {
        var wb = Tt05Fixture.Read("xa/" + file);
        return new(1, file, change is null ? wb : wb with { Sheets = [.. wb.Sheets.Select(s => s with { Blocks = [.. s.Blocks.Select(b => b with { Rows = [.. b.Rows.Select(r => change(r, s.Name))] })] })] });
    }

    private static Doc Word(Tt05Period period, Tt05Source source, string? preview = null)
    {
        var bytes = new CommuneReport(Tt05CommuneView.Build([source], new HashSet<Tt05Period>(), Commune, period), "BẢN THỬ · DỮ LIỆU GIẢ").Render(0);
        if (preview is not null && Environment.GetEnvironmentVariable("HEAD_PREVIEW_DIR") is { } dir) File.WriteAllBytes(Path.Combine(dir, preview), bytes);
        using var zip = new ZipArchive(new MemoryStream(bytes));
        using var stream = zip.GetEntry("word/document.xml")!.Open();
        var doc = XDocument.Load(stream);
        var text = string.Join("\n", doc.Descendants(W + "p").Select(p => string.Concat(p.Descendants(W + "t").Select(t => t.Value))));
        Assert.DoesNotMatch(@"\p{L}  \p{L}| [,.;](?!\.)|\(\)|\( |NaN|[\p{L}\d%)]\.\.(?!\.)", text);
        return new(text, [.. doc.Descendants(W + "tbl").Select(t => t.Elements(W + "tr").Select(r => r.Elements(W + "tc").Select(c => c.Value).ToArray()).ToArray())], doc.Descendants(C + "chart").Count(), bytes);
    }

    [Fact]
    public void MainNumbersComeFromTheCommuneRow()
    {
        foreach (var (period, preview) in new[] { (Q1, "Xa-quy-1.docx"), (Q2, "Xa-quy-2.docx"), (Q3, "Xa-quy-3.docx") })
        {
            var word = Word(period, Source("xa-2.xlsx"), preview);
            Assert.Equal(N(Want("xa-2.xlsx", "Bảng 2", period, 171)), word.Row("Lượt xét nghiệm HIV")[1]);
            Assert.Equal(N(Want("xa-2.xlsx", "Bảng 2", period, 174)), word.Row("Lượt dương tính")[1]);
            Assert.Equal(N(Want("xa-2.xlsx", "Bảng 2", period, 63)), word.Row("Lượt xét nghiệm HIV cho phụ nữ mang thai")[1]);
            Assert.Equal(N(Want("xa-2.xlsx", "Bảng 9", period, 4)), word.Row("Lượt người được truyền thông")[1]);
            Assert.Contains($"Quý {period.Quarter}/2026", word.Text, StringComparison.Ordinal);
            Assert.DoesNotContain("%", word.Text, StringComparison.Ordinal);
        }
    }

    /// <summary>Mọi ô dương tính theo nhóm, giới đổi thành số dễ nhận: không số nào được xuất hiện trong Word, trên màn hình thì có.</summary>
    [Fact]
    public void OnlyTheTotalPositiveCountIsWritten()
    {
        const double mark = 987_654;
        // Bốn cột một cụm: lượt, người, dương tính... cột dương tính là +3, +4, +5 của từng nhóm; tổng của xã là 174.
        var file = Source("xa-2.xlsx", (row, sheet) =>
        {
            if (sheet != "Bảng 2") return row;
            var numbers = row.Numbers.ToArray();
            for (var c = 3; c < numbers.Length; c++) if ((c - 3) % 12 is >= 3 and <= 5 && c != 174 && numbers[c] is not null) numbers[c] = mark;
            return row with { Numbers = numbers };
        });
        Assert.Contains(N(mark), string.Join(" ", Tt05CommuneView.Build([file], new HashSet<Tt05Period>(), Commune, Q2).Cards.Select(c => c.More)), StringComparison.Ordinal);
        var word = Word(Q2, file);
        Assert.Equal(Word(Q2, Source("xa-2.xlsx")).Bytes, word.Bytes);
        Assert.Single(word.Tables.SelectMany(t => t), r => r[0].Contains("dương tính", StringComparison.Ordinal));
    }

    [Fact]
    public void NewPeopleAreTheDifferenceWithTheQuarterBefore()
    {
        var word = Word(Q2, Source("xa-2.xlsx"));
        var total = word.Row("Tổng");
        for (var i = 0; i < 3; i++)
        {
            double? now = Want("xa-2.xlsx", "Bảng 1", Q2, 21 + i), before = Want("xa-2.xlsx", "Bảng 1", Q1, 21 + i);
            Assert.Equal((N(now), N(now - before)), (total[1 + 2 * i], total[2 + 2 * i]));
        }

        Assert.Contains("Người mới là người lần đầu nhận trong năm", word.Text, StringComparison.Ordinal);
        // Quý 1 chỉ có một cột cho mỗi loại.
        Assert.Equal(4, Word(Q1, Source("xa-2.xlsx")).Row("Tổng").Length);
    }

    [Fact]
    public void ZeroAndBlankTablesAreWrittenDifferently()
    {
        var zero = Word(Q2, Source("xa-trang-thai.xlsx"), "Xa-6-bang-ghi-0.docx");
        Assert.Equal("0", zero.Row("Lượt xét nghiệm HIV")[1]);
        Assert.Contains("6 bảng ghi 0, nghĩa là không có hoạt động: Xét nghiệm HIV; ", zero.Text, StringComparison.Ordinal);
        Assert.DoesNotContain("bảng chưa có số", zero.Text, StringComparison.Ordinal);

        var blank = Word(Q1, Source("xa-trang-thai.xlsx"), "Xa-5-bang-trong.docx");
        Assert.Contains("5 bảng chưa có số: Điều trị Methadone; ", blank.Text, StringComparison.Ordinal);

        // Bảng 2 trống: ghi chưa có số, không thành 0 và không vẽ biểu đồ.
        var gone = Word(Q3, Source("xa-2.xlsx", (row, sheet) => sheet == "Bảng 2" ? row with { Numbers = new double?[row.Numbers.Length] } : row), "Xa-thieu-xet-nghiem.docx");
        Assert.Equal(["Lượt xét nghiệm HIV", "Chưa có số", ""], gone.Row("Lượt xét nghiệm HIV"));
        Assert.Contains("Chưa có số về xét nghiệm HIV trong Quý 3/2026.", gone.Text, StringComparison.Ordinal);
        Assert.Equal(0, gone.Charts);
    }

    /// <summary>Thể thức như báo cáo Nghị định 30 của xã. Ngày ký để trống cả năm, vì báo cáo Quý 4 thường ký vào năm sau.</summary>
    [Fact]
    public void TheHeaderNamesTheStationAndLeavesTheSigningDateOpen()
    {
        var word = Word(Q2, Source("xa-2.xlsx"));
        var head = word.Text.Split('\n').Select(t => t.Trim()).ToList();
        Assert.Equal(["ỦY BAN NHÂN DÂN", "XÃ GIẢ ĐỊNH", "TRẠM Y TẾ", "XÃ GIẢ ĐỊNH"], head.Where(t => t is "ỦY BAN NHÂN DÂN" or "XÃ GIẢ ĐỊNH" or "TRẠM Y TẾ"));
        Assert.Contains("Số:       /BC-TYT", head);
        Assert.Contains("……, ngày     tháng     năm", head);
        Assert.Contains("TRƯỞNG TRẠM", head);
        Assert.Contains("- ………;", head);
    }

    [Fact]
    public void WhatTheReportLeavesOutIsSaid()
    {
        var word = Word(Q2, Source("xa-2.xlsx"));
        Assert.Contains("Báo cáo này chưa nêu số của ", word.Text, StringComparison.Ordinal);
        Assert.Contains("Tệp có thêm một dòng cũng ghi Xã Giả Định và có số khác 0. Chưa rõ là số của nơi nào nên báo cáo không dùng dòng này.", word.Text, StringComparison.Ordinal);
        // Tệp không có dòng thứ hai thì không có câu này.
        Assert.DoesNotContain("Tệp có thêm một dòng", Word(Q2, Source("xa-1.xlsx")).Text, StringComparison.Ordinal);
    }

    [Fact]
    public void WhyNewPeopleCannotBeCountedIsSaid()
    {
        // Không có Bảng 1 của Quý 1: chỉ còn cột "từ đầu năm" và một câu nói lý do.
        var source = Source("xa-1.xlsx");
        var gone = source with { Workbook = source.Workbook with { Sheets = [.. source.Workbook.Sheets.Select(s => s.Name == "Bảng 1" ? s with { Blocks = [.. s.Blocks.Where(b => b.Period != Q1)] } : s)] } };
        var word = Word(Q2, gone);
        Assert.Contains("Người mới trong Quý 2: chưa tính được vì chưa có số Quý 1.", word.Text, StringComparison.Ordinal);
        Assert.Equal(4, word.Row("Tổng").Length);
        // Số cộng dồn giảm: ô người mới để trống, không ghi số âm, và nói lý do.
        var less = Word(Q3, Source("xa-trang-thai.xlsx"));
        Assert.Contains("Người mới trong Quý 3, ô trống: số cộng dồn thấp hơn quý trước, cần xem lại.", less.Text, StringComparison.Ordinal);
        Assert.Equal("", less.Row("Tổng")[2]);
    }

    [Fact]
    public void AQuarterWithoutAChosenFileIsRefused() =>
        Assert.Throws<InvalidOperationException>(() => new CommuneReport(Tt05CommuneView.Build([], new HashSet<Tt05Period> { Q1 }, Commune)).Render(0));
}
