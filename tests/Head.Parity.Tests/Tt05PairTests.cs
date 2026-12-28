using System.Text.Json;
using Head.Engine.Tt05;

namespace Head.Parity.Tests;

/// <summary>
/// Các ô hai vế của từng phép so. Kết quả mong đợi do <c>oracle/tt05-pairs.cjs</c> tính độc lập: bảng vế viết riêng cho từng quy tắc, địa chỉ tìm
/// theo tiêu đề của tệp.
/// </summary>
public sealed class Tt05PairTests
{
    private static readonly JsonElement[] Cases = [.. JsonDocument.Parse(Tt05Fixture.Bytes("pairs.json")).RootElement.EnumerateArray()];

    public static TheoryData<int> Indexes() => [.. Enumerable.Range(0, Cases.Length)];

    private static string Side(IEnumerable<Tt05Cell> cells) =>
        string.Join(' ', cells.Select(c => $"{(c.Sign < 0 ? "-" : "")}{(c.File is null ? "" : c.File + "|")}{c.Sheet}!{c.Address}").Order(StringComparer.Ordinal));

    private static string Text(Tt05Pair p) => $"{Side(p.LeftCells)} = {Side(p.RightCells)}";

    private static IReadOnlyList<Tt05Finding> Run(string file, bool national, IEnumerable<string> history, string? compare)
    {
        var files = history.Select((f, i) => new Tt05Source(i + 1, Path.GetFileName(f), Tt05Fixture.Read(f))).Append(new(100, Path.GetFileName(file), Tt05Fixture.Read(file))).ToList();
        var found = new Tt05Checks(files).Run(100, national).Findings;
        if (compare is null) return found;
        // Tệp đối chiếu không làm nguồn quý trước, đúng như cách bộ JS chạy.
        var pair = new Tt05Checks([files[^1], new(101, Path.GetFileName(compare), Tt05Fixture.Read(compare))]).Run(100, national, 101).Findings;
        return [.. found, .. pair.Where(f => f.Code == "C-01")];
    }

    [Theory]
    [MemberData(nameof(Indexes))]
    public void CellsMatchTheIndependentCheck(int index)
    {
        var c = Cases[index];
        var found = Run(c.GetProperty("file").GetString()!, c.GetProperty("kind").GetString() == "tw",
            c.GetProperty("history").EnumerateArray().Select(h => h.GetString()!), c.GetProperty("compare").GetString());
        static string? Str(JsonElement e, string key) => e.TryGetProperty(key, out var v) ? v.GetString() : null;
        var want = c.GetProperty("findings").EnumerateArray().SelectMany(f => f.GetProperty("pairs").EnumerateArray()
            .Select(p => $"{Str(f, "rule")}|{Str(f, "sheet")}|{Str(f, "period")}|{Str(f, "unit")}|{p.GetString()}")).Order(StringComparer.Ordinal);
        var got = found.SelectMany(f => f.Pairs.Select(p => $"{f.Code}|{f.Sheet}|{f.Period}|{f.Unit}|{Text(p)}")).Order(StringComparer.Ordinal);
        Assert.Equal(want, got);
        Assert.All(found, f => Assert.True(f.Pairs.Count == 0 || f.Pairs.Count == f.Details.Count, f.Code));
    }

    /// <summary>Số ở đầu mỗi vế phải tính lại được từ chính các ô đã nêu, và phải vi phạm đúng như dấu đang hiện.</summary>
    [Fact]
    public void ListedCellsAddUpToTheTwoNumbers()
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var c in Cases)
        foreach (var f in Run(c.GetProperty("file").GetString()!, c.GetProperty("kind").GetString() == "tw",
            c.GetProperty("history").EnumerateArray().Select(h => h.GetString()!), c.GetProperty("compare").GetString()))
        foreach (var p in f.Pairs)
        {
            seen.Add(f.Code);
            Assert.NotEqual("", p.Must);
            Assert.NotEmpty(p.LeftCells);
            if (p.Left is not { } left || p.Right is not { } right) { Assert.Equal("C-01", f.Code); continue; }
            double l = p.LeftCells.Sum(x => x.Sign * x.Value ?? 0), r = p.RightCells.Sum(x => x.Sign * x.Value ?? 0);
            if (p.Percent) Assert.Equal(100 * l / r, left, 9);
            else
            {
                Assert.Equal(l, left);
                if (p.RightCells.Count > 0) Assert.Equal(r, right);
            }

            Assert.True(p.Op switch { "≠" => left != right, ">" => left > right, "<" => left < right, "≥" => left >= right, _ => false }, $"{f.Code}: {left} {p.Op} {right}");
            Assert.NotEqual(p.Shown(true), p.Op == "≥" ? null : p.Shown(false));
        }

        Assert.Equal(57, seen.Count);
    }

    [Fact]
    public void CommuneRowIsComparedWithItsUnits()
    {
        using var doc = JsonDocument.Parse(Tt05Fixture.Bytes("xa/manifest.json"));
        var checkedPairs = 0;
        foreach (var file in doc.RootElement.GetProperty("files").EnumerateArray().Where(f => f.GetProperty("expect").ValueKind == JsonValueKind.Array))
        {
            var want = file.GetProperty("expect").EnumerateArray().Where(e => e.GetProperty("rule").GetString() == "XA-01")
                .SelectMany(e => e.GetProperty("pairs").EnumerateArray().Select(p => $"{e.GetProperty("period").GetString()}|{p.GetString()}")).Order(StringComparer.Ordinal).ToList();
            var got = Tt05Checker.Check(Tt05Fixture.Read("xa/" + file.GetProperty("file").GetString())).Where(f => f.Code == "XA-01")
                .SelectMany(f => f.Pairs.Select(p => $"{f.Period}|{Text(p)}")).Order(StringComparer.Ordinal).ToList();
            Assert.Equal(want, got);
            checkedPairs += got.Count;
        }

        Assert.True(checkedPairs > 0);
    }

    [Fact]
    public void MovedColumnsAndMergedProvincesKeepTheirOwnAddresses()
    {
        var merged = Run("g06c/new-lech.xlsx", true, ["g06c/old.xlsx"], null).Single(f => f.Code == "B4-03").Pairs.Single();
        Assert.Equal((125, 120), (merged.Left, merged.Right));
        Assert.Equal("Lệch 5.", merged.Say);
        Assert.Equal("Cộng 3 ô", merged.Title(false));
        Assert.Equal([50, 30, 40], merged.RightCells.Select(c => c.Value));
        Assert.All(merged.RightCells, c => Assert.Equal(("old.xlsx", "Quý 2 - Năm 2025"), (c.File, c.Period)));
        Assert.Equal(3, merged.RightCells.Select(c => (c.Unit, c.Address)).Distinct().Count());
    }

    [Fact]
    public void EveryColumnHasItsOwnShortName()
    {
        var names = Tt05Catalog.Default.Sheets.SelectMany(s => Enumerable.Range(Tt05Catalog.FirstValueCol, s.Columns.Count).Select(c => (s.Name, Text: Tt05ColumnNames.Of(s.Name, c)))).ToList();
        Assert.Equal(names.Count, names.Distinct().Count());
        Assert.All(names, n => Assert.InRange(n.Text.Length, 5, 70));
        Assert.All(Tt05Catalog.Default.Sheets, s => Assert.NotEqual("", Tt05ColumnNames.Topic(s.Name)));
        Assert.Equal("Cuối quý, tổng", Tt05ColumnNames.Of("Bảng 4", 65));
        Assert.Equal("Người dương tính, phụ nữ mang thai, tổng", Tt05ColumnNames.Of("Bảng 2", 72));
        Assert.Equal("PrEP đang dùng cuối quý, tổng", Tt05ColumnNames.Of("Bảng 8", 15));
    }

    /// <summary>QĐ-T92: danh sách và khung chi tiết chỉ dùng tên ngắn, câu điều kiện, bước sửa trong tệp quy tắc.</summary>
    [Fact]
    public void EveryRuleHasPlainWords()
    {
        foreach (var rule in Tt05RuleSet.Default.Rules.Concat(Tt05RuleSet.Default.ForCommune().Rules))
        {
            var e = rule.Explanation;
            string[] texts = [e.Short, e.Must, e.Step, .. e.Group == "fix" ? Array.Empty<string>() : [e.Unless],
                .. rule.Comparisons.SelectMany(c => new[] { c.Short, c.Must, c.Say }).OfType<string>()];
            Assert.All(texts, t =>
            {
                Assert.False(string.IsNullOrWhiteSpace(t), rule.Code);
                Assert.DoesNotContain("{threshold}", rule.Format(t), StringComparison.Ordinal);
                Assert.DoesNotMatch(@"\b(?:[BSKCX]A?\d?-\d+|oracle|mapping|ratio)\b|[Tt]ổng số cột|\bNULL\b", t);
            });
            Assert.DoesNotContain('{', e.Short + e.Must + e.Step + e.Unless);
            Assert.InRange(e.Short.Length, 5, 75);
            Assert.False(e.Short.EndsWith('.'), rule.Code);
            Assert.True(e.Step.EndsWith('.') && e.Must.EndsWith('.'), rule.Code);
        }
    }
}
