using System.Text.Json;
using Head.Domain.Tables;
using Head.Engine.Tt05;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>
/// 54 ca của trang kiểm tra cũ (<c>tests/tt05-54-ca</c>), dùng để tìm chỗ HEAD bỏ sót. Quy tắc của HEAD theo KE_HOACH.md có hiệu lực cao hơn trang cũ,
/// nên chỗ khác có chủ đích nằm trong <see cref="Differences"/> kèm lý do; ngoài bảng đó thì hai bên phải giống nhau. Không sửa <c>cases.json</c>.
/// Tệp gốc không có ô gộp ở tiêu đề và dùng tên đơn vị giả, nên kiểm thử thêm ô gộp của mẫu và thay tên bằng tên tỉnh trước khi đọc; bộ đọc giữ nguyên.
/// </summary>
public sealed class Tt05LegacyCaseTests
{
    private static readonly string Folder = Path.Combine(Oracle.RepoRoot(), "tests", "tt05-54-ca");
    private static readonly JsonElement[] Cases = [.. JsonDocument.Parse(File.ReadAllBytes(Path.Combine(Folder, "cases.json"))).RootElement.EnumerateArray()];
    private static readonly Dictionary<string, SheetRange[]> Merges = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(Oracle.RepoRoot(), "oracle", "lib", "tt05-layout.json")))
        .RootElement.GetProperty("sheets").EnumerateArray().ToDictionary(s => s.GetProperty("name").GetString()!, s => s.GetProperty("merges").EnumerateArray().Select(m => Area(m.GetString()!)).ToArray());

    /// <summary>
    /// Khác có chủ đích, theo số thứ tự ca. "thiếu": trang cũ báo mà HEAD không báo. "thêm": HEAD báo mà trang cũ không báo. "mức": cùng ô, khác mức.
    /// </summary>
    private static readonly Dictionary<int, (string Reason, string[] Items)> Differences = new()
    {
        [5] = ("Trang cũ tự đổi chữ \" 1e2 \" thành số 100. HEAD báo số đang lưu dạng chữ để đơn vị sửa ô (S-06).", ["thêm B9 C10 S-06"]),
        [7] = ("B1-01 là phép cộng nên ở nhóm Cần sửa. B1-02 báo thêm nhóm thường không nhận bơm kim tiêm, trang cũ không có quy tắc này.", ["mức B1 C10 F10 I10 L10 O10 R10 U10 B1-01 fix", "thêm B1 F10 B1-02", "thêm B1 R10 B1-02"]),
        [8] = ("Số Bảng 1 cộng dồn từ đầu năm, không được giảm (QĐ-T17), nên B1-03 ở nhóm Cần sửa.", ["mức B1 U10 U16 B1-03 fix"]),
        [14] = ("Trang cũ cho tắt cả nhóm quy tắc xét nghiệm. HEAD tắt từng quy tắc khi hiển thị, bộ kiểm tra vẫn tính đủ.", ["thêm B2 C10 I10 B2-04"]),
        [18] = ("HEAD có thêm B4-09: bỏ trị và tử vong quá 3% số đầu quý (QĐ-T55). Trang cũ không có quy tắc này.", ["thêm B4 AY10 BF10 I10 B4-09"]),
        [19] = ("Như ca 18, thêm B4-09.", ["thêm B4 AY10 BF10 I10 B4-09"]),
        [21] = ("B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35).", ["mức B4 AE10 AL10 AS10 AZ10 BG10 C10 Q10 X10 B4-02b review"]),
        [22] = ("B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35).", ["mức B4 AF10 AM10 AT10 BA10 BH10 D10 R10 Y10 B4-02b review"]),
        [23] = ("B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35).", ["mức B4 AG10 AN10 AU10 BB10 BI10 E10 S10 Z10 B4-02b review"]),
        [24] = ("B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35).", ["mức B4 AA10 AH10 AO10 AV10 BC10 BJ10 F10 T10 B4-02b review"]),
        [25] = ("B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35).", ["mức B4 AB10 AI10 AP10 AW10 BD10 BK10 G10 U10 B4-02b review"]),
        [26] = ("B4-02b so theo nhóm tuổi: người tròn 15 tuổi chuyển nhóm trong quý nên có thể lệch mà vẫn đúng (QĐ-T35).", ["mức B4 AC10 AJ10 AQ10 AX10 BE10 BL10 H10 V10 B4-02b review"]),
        [29] = ("Mốc hằng năm chỉ có 10 kết quả, dưới mẫu số tối thiểu 20 (QĐ-T55). Mốc 6 tháng có 100.000 kết quả thì hai bên cùng báo.", ["thiếu B4 CH10 CO10"]),
        [37] = ("Trùng tên đơn vị: HEAD báo S-03 một dòng cho cả tệp, nêu tên đơn vị và quý thay vì nêu ô; mức Nên xem lại.", ["thiếu B4 B11", "thêm * S-03"]),
        [42] = ("Trẻ dự phòng ARV có thể sinh ở quý trước hoặc nơi khác (QĐ-T51), nên B6-02 ở nhóm Chỉ để biết.", ["mức B6 G10 H10 B6-02 info"]),
        [43] = ("HEAD so số dương tính trong quý với số mẹ bắt đầu ARV trong quý, cột E + F (QĐ-T48), không so cột C gồm cả người điều trị từ trước.", ["thiếu B6 B2!BT18 C10"]),
        [45] = ("Như ca 43, so theo cột E + F (QĐ-T48).", ["thiếu B6 B2!BT18 C10"]),
        [47] = ("Còn mẫu PCR chưa có kết quả thì tổng lớn hơn các kết quả cộng lại, nên B7-01 ở nhóm Nên xem lại (QĐ-T54).", ["mức B7 G10 H10 I10 J10 B7-01 review"]),
        [50] = ("B8-01 là phép cộng nên ở nhóm Cần sửa.", ["mức B8 O10 P10 Q10 R10 S10 T10 B8-01 fix"]),
        [52] = ("Cùng phát hiện sai tiêu đề Bảng 2. HEAD nêu tên cột không tìm thấy, không nêu ô, vì HEAD tìm cột theo tiêu đề.", ["thiếu B2 C5", "thêm B2 S-01"]),
    };

    public static TheoryData<int> Numbers() => [.. Enumerable.Range(1, 54)];

    private static (int Row, int Col) At(string address)
    {
        var letters = address.TakeWhile(char.IsLetter).Aggregate(0, (n, c) => 26 * n + c - 'A' + 1);
        return (int.Parse(address.SkipWhile(char.IsLetter).ToArray()) - 1, letters - 1);
    }

    private static SheetRange Area(string text)
    {
        var (a, b) = (At(text.Split(':')[0]), At(text.Split(':')[^1]));
        return new(a.Row, a.Col, b.Row, b.Col);
    }

    private static RawWorkbook Prepare(RawWorkbook raw)
    {
        static object? Unit(object? cell) => cell switch
        {
            "Cơ sở A" => "Thành phố Hà Nội", "CO SO A" => "THANH PHO HA NOI", "Cơ sở B" => "Thành phố Hải Phòng", _ => cell,
        };
        return raw with
        {
            Sheets = raw.Sheets.ToDictionary(p => p.Key, p =>
            {
                var s = p.Value;
                Assert.Empty(s.Merges);
                var size = s.Range!.Value;
                var rows = Enumerable.Range(0, size.EndRow + 1).ToDictionary(r => r, r => Enumerable.Range(0, size.EndCol + 1).Select(c => c == 1 ? Unit(s.Cell(r, c)) : s.Cell(r, c)).ToArray());
                var faults = (from r in Enumerable.Range(0, size.EndRow + 1) from c in Enumerable.Range(0, size.EndCol + 1) where s.Fault(r, c) is not null select (r, c)).ToDictionary(x => x, x => s.Fault(x.r, x.c)!);
                return new RawSheet(size, Merges[p.Key], rows, faults);
            }),
        };
    }

    internal static Tt05Workbook Read(int number) =>
        Tt05Parser.Parse(Prepare(SpreadsheetImport.ReadWorkbook(File.ReadAllBytes(Path.Combine(Folder, "fixtures", $"{number:00}.xlsx")))), $"{number:00}.xlsx");

    /// <summary>Mỗi phép so hoặc mỗi ô lạ là một dòng "biểu ô ô ô": đủ các ô của hai vế, sắp theo chữ. Nhóm lấy theo cách gọi của HEAD.</summary>
    private static Dictionary<string, string> Found(Tt05Workbook wb)
    {
        var rules = Tt05RuleSet.Default;
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var f in Tt05Checker.Check(wb))
        {
            var group = rules.Rule(f.Code)!.Explanation.Group;
            var keys = f.Pairs.Count > 0
                ? f.Pairs.Select(p => Key(f.Sheet, p.LeftCells.Concat(p.RightCells).Select(c => (c.Sheet, c.Address))))
                : f.Cells.Count > 0 ? f.Cells.Select(c => Key(f.Sheet, [(f.Sheet, c)])) : [Key(f.Sheet, [])];
            foreach (var key in keys) map[key + " " + f.Code] = group;
        }

        return map;
    }

    private static string Key(string sheet, IEnumerable<(string Sheet, string Cell)> cells) =>
        string.Join(' ', cells.Select(c => (c.Sheet == sheet ? "" : c.Sheet.Replace("Bảng ", "B", StringComparison.Ordinal) + "!") + c.Cell).Order(StringComparer.Ordinal).Prepend(sheet.Replace("Bảng ", "B", StringComparison.Ordinal)));

    private static List<string> Compare(int number)
    {
        var got = Found(Read(number));
        var result = new List<string>();
        foreach (var e in Cases[number - 1].GetProperty("expected").EnumerateArray())
        {
            var sheet = e.GetProperty("sheet").GetString()!;
            var key = Key(sheet, e.GetProperty("cells").EnumerateArray().Select(c => (sheet, c.GetString()!))
                .Concat(e.GetProperty("refs").EnumerateArray().Select(r => (r.GetProperty("sheet").GetString()!, r.GetProperty("cell").GetString()!))));
            var match = got.Keys.FirstOrDefault(k => k[..k.LastIndexOf(' ')] == key);
            var level = e.GetProperty("level").GetString() switch { "Lỗi logic" => "fix", "Cần rà soát" => "review", _ => null };
            if (match is null) result.Add("thiếu " + key);
            else if (level is not null && got[match] != level) result.Add($"mức {match} {got[match]}");
            if (match is not null) got.Remove(match);
        }

        result.AddRange(got.Keys.Select(k => "thêm " + k));
        return [.. result.Order(StringComparer.Ordinal)];
    }

    [Theory]
    [MemberData(nameof(Numbers))]
    public void MatchesTheOldPageExceptWhereDecided(int number)
    {
        var want = Differences.TryGetValue(number, out var d) ? d.Items : [];
        Assert.Equal(string.Join("\n", want.Order(StringComparer.Ordinal)), string.Join("\n", Compare(number)));
    }

    /// <summary>Trong 54 ca, chỉ ba ca có phát hiện của trang cũ mà HEAD cố ý không báo.</summary>
    [Fact]
    public void OnlyThreeCasesAreDeliberatelyNotReported() =>
        Assert.Equal([29, 43, 45], Differences.Where(d => d.Value.Items.Any(i => i.StartsWith("thiếu", StringComparison.Ordinal)) && !d.Value.Items.Any(i => i.StartsWith("thêm", StringComparison.Ordinal))).Select(d => d.Key));

    [Fact]
    public void TheCaseSetIsComplete()
    {
        Assert.Equal(54, Cases.Length);
        Assert.All(Differences, d => Assert.True(d.Value.Reason.Length > 20 && d.Value.Items.Length > 0));
    }
}
