using System.Collections;
using System.Diagnostics;
using System.Text.Json;
using Head.Engine.Records;
using Head.Engine.Tt05;

namespace Head.Parity.Tests;

/// <summary>G11: mọi số trên màn Thông tư 05 so với bộ tính JS độc lập, và các quy tắc trình bày đã duyệt.</summary>
public sealed class Tt05DashboardTests(ITestOutputHelper output)
{
    private static readonly string[] Periods = ["1", "2", "3", "4", "6", "9", "12"];

    /// <summary>Mọi <see cref="Tt05Figures"/> trong kết quả, dò qua các thuộc tính.</summary>
    private static IEnumerable<Tt05Figures> Figures(object? node) => node switch
    {
        null or string => [],
        Tt05Figures f => [f],
        IEnumerable list => list.Cast<object?>().SelectMany(Figures),
        _ when node.GetType().Namespace == "Head.Engine.Tt05" && node.GetType().IsClass =>
            node.GetType().GetProperties().Where(p => p.GetIndexParameters().Length == 0).SelectMany(p => Figures(p.GetValue(node))),
        _ => [],
    };

    [Fact]
    public void EveryNumberOnScreenMatchesTheIndependentCalculator()
    {
        var compared = 0;
        var values = 0;
        var wrong = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var scenario in Tt05IndicatorTests.Expected.Value.GetProperty("scenarios").EnumerateArray())
        {
            var id = scenario.GetProperty("id").GetString()!;
            var board = new Tt05Dashboard(Tt05IndicatorTests.Load(id).Tt05);
            var want = new Dictionary<(string, string, Tt05Span), JsonElement>();
            foreach (var c in scenario.GetProperty("cases").EnumerateArray())
            {
                var code = c[1].GetString()! + (c[2].GetString() is { } v ? ":" + v : "");
                want[(c[0].GetString()!, code, new(c[3][0].GetInt32(), c[3][1].GetInt32(), c[3][2].GetInt32()))] = c;
            }

            void Check(string unit, Tt05Figures f)
            {
                if (f.Metric.Length == 0) return; // 95 thứ nhất: chưa có nguồn số
                var side = f.Metric.Split('#');
                var key = side[0].Contains(':') || char.IsDigit(side[0][0]) ? side[0] : side[0] + ":all";
                if (!want.TryGetValue((unit, key, f.Span), out var c) && !want.TryGetValue((unit, side[0], f.Span), out c)) return;
                static double? Num(JsonElement e) => e.ValueKind == JsonValueKind.Null ? null : e.GetDouble();
                var (value, num, den) = (Num(c[4]), Num(c[5]), Num(c[6]));
                compared++;
                seen.Add(side[0]);
                if (f.Value is not null) values++;
                var same = side is [_, var s] ? Same(f.Value, s == "den" ? den : num) : Same(f.Value, value) && Same(f.Num, num) && Same(f.Den, den);
                if (!same || (f.Value is null && string.IsNullOrEmpty(f.Reason))) wrong.Add($"{id} {unit} {f.Metric} {f.Span.Label}: màn hình {f.Value} ({f.Num}/{f.Den}) {f.Reason}; JS {value} ({num}/{den})");
            }

            var names = scenario.GetProperty("cases").EnumerateArray().Select(c => c[0].GetString()!).Distinct().Where(n => n != "cs").ToList();
            foreach (var name in names.Take(6))
            foreach (var year in new[] { 2024, 2025, 2026 })
            foreach (var period in Periods)
            {
                var span = Tt05Span.Parse(year, period)!.Value;
                foreach (var f in Figures(board.View(span, new(name, Tt05IndicatorTests.Units(scenario, name))))) Check(name, f);
            }

            // So sánh địa bàn: từng tỉnh và dòng tổng.
            var provinces = names.Where(n => n != "*" && !n.Contains('|')).ToList();
            foreach (var metric in Tt05Metric.All.Where(m => m.Compared))
            foreach (var span in new[] { new Tt05Span(2026, 2, 2), new Tt05Span(2025, 1, 4) })
            {
                var r = board.Compare(metric.Id, span, provinces.Select(p => new Tt05Area(p, [new(p, null)])).ToList());
                Assert.Equal(provinces.Count, r.Rows.Count + r.Small.Count + r.Missing.Count);
                foreach (var row in r.Rows.Concat(r.Small).Concat(r.Missing)) Check(row.Name, row.Figure);
                if (provinces.Count > 1 && names.Contains("*") && provinces.Count == Tt05IndicatorTests.Units(scenario, "*").Count) Check("*", r.Total.Figure);
            }
        }

        output.WriteLine($"Đã so {compared} số trên màn hình ({values} có giá trị), lệch {wrong.Count}.");
        Assert.Equal([], Tt05Metric.All.Select(m => m.Id).Where(m => m != "CS-10:all" && !seen.Contains(m)).ToArray()); // không số liệu nào lọt khỏi phép so
        Assert.True(values > 20_000, $"Quá ít số để so: {values}");
        Assert.True(wrong.Count == 0, $"Lệch {wrong.Count}/{compared}:\n" + string.Join("\n", wrong.Take(15)));
    }

    private static bool Same(double? a, double? b) => a is null || b is null ? a is null == b is null : Math.Abs(a.Value - b.Value) <= 1e-9 * Math.Max(1, Math.Abs(b.Value));

    private static (Tt05Dashboard Board, List<Tt05UnitKey> Units) Board(string id) =>
        (new(Tt05IndicatorTests.Load(id).Tt05), Tt05IndicatorTests.Units(Tt05IndicatorTests.Scenario(id), "*"));

    [Fact]
    public void PresentationRulesHoldForEveryPeriod()
    {
        var hidden = 0;
        foreach (var id in new[] { "tinh", "thieu-quy", "o-trong", "toan-quoc", "nam-tinh-cu" })
        {
            var (board, units) = Board(id);
            foreach (var year in new[] { 2024, 2025, 2026 })
            foreach (var period in Periods)
            {
                var span = Tt05Span.Parse(year, period)!.Value;
                var view = board.View(span, new("Vùng thử", units));
                foreach (var chart in view.Topics.SelectMany(t => t.Charts))
                {
                    var rates = chart.Lines.Where(l => l.Rate).SelectMany(l => l.Points).ToList();
                    Assert.DoesNotContain(rates, p => p.Den < 20); // mẫu số dưới 20: chỉ vẽ số lượng
                    if (chart.Note?.Contains("dưới 20", StringComparison.Ordinal) == true) hidden++;
                    if (chart.Id == "mtct.pcr") Assert.DoesNotContain(chart.Lines, l => l.Rate);
                }

                Assert.All(view.Cards, c => Assert.Equal(span.Single, c.Previous is not null)); // nhiều quý: chỉ so cùng kỳ
                Assert.DoesNotContain(Figures(view), f => f.Metric.StartsWith("CS-01", StringComparison.Ordinal) || f.Metric.StartsWith("CS-02", StringComparison.Ordinal) || f.Metric.StartsWith("CS-05", StringComparison.Ordinal));
                Assert.All(view.Topics, t => Assert.NotEmpty(t.Comment));
                Assert.All(view.Topics.SelectMany(t => t.Charts).SelectMany(c => c.Metrics), m => Assert.True(view.Explain.ContainsKey(m)));
            }
        }

        Assert.True(hidden > 0, "Dữ liệu giả phải có biểu đồ mẫu số nhỏ");
    }

    /// <summary>Hai kiểu kỳ trỏ sang kỳ khác cùng kiểu; bản <c>ToString</c> tự sinh từng làm tràn ngăn xếp khi ghi lỗi.</summary>
    [Fact]
    public void PeriodsCanBePrinted()
    {
        Assert.Equal("Quý 1 - Năm 2026", new Tt05Period(2026, 1).ToString());
        Assert.Equal("2026 Q1-Q4", Tt05Span.FromStart(2026, 4).ToString());
    }

    /// <summary>So sánh địa bàn: một quý so quý trước, nhiều quý so cùng kỳ. Chênh lệch tính lại từ hai lần dựng riêng.</summary>
    [Fact]
    public void ComparisonUsesTheRightEarlierPeriod()
    {
        var (board, units) = Board("nam-tinh-cu");
        var areas = units.Select(u => new Tt05Area(u.Province, [u])).ToList();
        foreach (var (span, before, against) in new[]
        {
            (Tt05Span.OfQuarter(2025, 1), Tt05Span.OfQuarter(2024, 4), "So quý trước"),
            (Tt05Span.FromStart(2025, 2), Tt05Span.FromStart(2024, 2), "So cùng kỳ"),
            (Tt05Span.FromStart(2025, 4), Tt05Span.FromStart(2024, 4), "So cùng kỳ"),
        })
        {
            var now = board.Compare("4.23", span, areas);
            var earlier = board.Compare("4.23", before, areas);
            Assert.Equal(against, now.Against);
            Assert.NotNull(now.Total.Delta.Change);
            Assert.Equal(now.Total.Figure.Value - earlier.Total.Figure.Value, now.Total.Delta.Change);
        }
    }

    [Fact]
    public void MissingQuartersAndSheetsAreStated()
    {
        var (board, units) = Board("thieu-quy");
        var view = board.View(Tt05Span.FromStart(2026, 3), new("Lạng Sơn", units));
        Assert.Equal("Thiếu kỳ báo cáo Quý 1, Quý 3 năm 2026", view.Warnings[0].Title);
        Assert.Equal("Các số dưới đây mới gồm Quý 2, chưa phải số 9 tháng.", view.Warnings[0].Detail);
        Assert.All(view.Cards, c => Assert.Equal("Chưa so được", c.LastYear.Text));
        Assert.Equal("Quý 2 năm 2026", view.Cards.Single(c => c.Id == "4.23").Basis);
        Assert.True(board.View(Tt05Span.OfQuarter(2023, 1), new("Lạng Sơn", units)).Empty);

        // Tệp chỉ có ba biểu: phần còn lại ghi "Chưa có số", không lỗi và không thành 0.
        var source = Tt05Fixture.Read("indicators/tinh-1.xlsx");
        var few = new Tt05Workbook(source.Sheets.Select(s => s.Name is "Bảng 1" or "Bảng 2" or "Bảng 9" ? s : s with { Status = Tt05SheetStatus.Missing, Blocks = [] }).ToList());
        var part = new Tt05Dashboard(new(new([new(1, "ba-bieu.xlsx", few)]))).View(Tt05Span.OfQuarter(2026, 3), new("Hà Tĩnh", [new("Hà Tĩnh", null)]));
        Assert.Contains(part.Warnings, w => w.Title == "Kỳ này không có Bảng 3, Bảng 4, Bảng 5, Bảng 6, Bảng 7, Bảng 8");
        Assert.NotNull(part.Cards.Single(c => c.Id == "2.171").Figure.Value);
        Assert.Null(part.Cards.Single(c => c.Id == "4.65").Figure.Value);
        Assert.Equal("Chưa có số bệnh nhân đang điều trị Methadone, người điều trị trên 12 tháng, người bỏ điều trị.", part.Topics.Single(t => t.Id == "mmt").Comment);
        // Không còn kiểu "có chưa có số", ở mọi chủ đề.
        Assert.All(part.Topics.Concat(view.Topics), t => Assert.DoesNotMatch(@"(có|,|;|với) chưa có số|\s[,.;]|  ", t.Comment));
        Assert.DoesNotContain(part.Topics.Single(t => t.Id == "mmt").Charts.SelectMany(c => c.Lines).SelectMany(l => l.Points), p => p.Value == 0);
    }

    /// <summary>Nhận xét theo chủ đề của tỉnh giả khi chỉ giữ một phần số của năm 2026. <paramref name="blank"/>: ô xóa trắng, dạng "3.3" ở một quý.</summary>
    private static Dictionary<string, string> Comments(Tt05Span span, Func<string, int, bool> keep, params (string Column, int Quarter)[] blank) =>
        Topics(span, keep, blank).ToDictionary(t => t.Id, t => t.Comment);

    private static IReadOnlyList<Tt05Topic> Topics(Tt05Span span, Func<string, int, bool> keep, params (string Column, int Quarter)[] blank)
    {
        Tt05Row Blank(Tt05Row row, string sheet, int quarter)
        {
            var numbers = row.Numbers.ToArray();
            foreach (var (column, q) in blank)
                if (q == quarter && column.Split('.') is [var n, var c] && sheet == "Bảng " + n) numbers[int.Parse(c, System.Globalization.CultureInfo.InvariantCulture)] = null;
            return row with { Numbers = numbers };
        }

        var sources = Tt05IndicatorTests.Sources("tinh").Select(s => s with
        {
            Workbook = s.Workbook with
            {
                Sheets = [.. s.Workbook.Sheets.Select(t => t with
                {
                    Blocks = [.. t.Blocks.Where(b => b.Period is not { Year: 2026 } p || keep(t.Name, p.Quarter))
                        .Select(b => b.Period is { Year: 2026 } p ? b with { Rows = [.. b.Rows.Select(r => Blank(r, t.Name, p.Quarter))] } : b)],
                })],
            },
        }).ToList();
        return new Tt05Dashboard(new(new(sources))).View(span, new("Tỉnh giả", [new("Hà Tĩnh", null)])).Topics;
    }

    /// <summary>Tiêu đề bảng theo nhóm đối tượng cũng phải ghi đúng quý của số, không ghi cả kỳ khi thiếu quý cuối.</summary>
    [Theory]
    [InlineData(3, "9 tháng năm 2026")]
    [InlineData(4, "Cả năm 2026")]
    public void GroupTableTitlesNameTheQuartersTheNumbersBelongTo(int to, string whole)
    {
        var span = Tt05Span.FromStart(2026, to);
        string Title(Func<string, int, bool> keep, string topic) => Topics(span, keep).Single(t => t.Id == topic).Tables.Single(t => t.Id == topic + ".groups").Title;
        Assert.Equal("Theo nhóm đối tượng, Quý 1, Quý 2 năm 2026", Title((_, q) => q <= 2, "test"));
        Assert.Equal("Theo nhóm đối tượng, đến hết Quý 2/2026", Title((_, q) => q <= 2, "prep"));
        Assert.Equal(whole, Tt05Text.Period(span));
        if (to == 4) return;
        foreach (var topic in new[] { "test", "prep" }) Assert.Equal("Theo nhóm đối tượng, " + whole, Title((_, _) => true, topic));
    }

    /// <summary>QĐ-T18: thiếu quý cuối thì vẫn dùng quý mới nhất có số, và câu nhận xét ghi đúng quý đó.</summary>
    [Theory]
    [InlineData(3)]
    [InlineData(4)]
    public void CommentsNameTheQuarterTheNumberBelongsTo(int to)
    {
        var said = Comments(Tt05Span.FromStart(2026, to), (_, q) => q <= 2);
        Assert.Equal("Đến hết Quý 2/2026, có 2.361 người nhận bơm kim tiêm, 9.006 người nhận bao cao su, 2.053 người nhận chất bôi trơn.", said["harm"]);
        Assert.Equal("Quý 1, Quý 2 năm 2026 có 11.853 lượt xét nghiệm HIV, 160 lượt dương tính.", said["test"]);
        Assert.Equal("Cuối Quý 2/2026 có 455 bệnh nhân đang điều trị Methadone, 389 người điều trị trên 12 tháng (85,5%). Quý 1, Quý 2 năm 2026 có 12 người bỏ điều trị.", said["mmt"]);
        Assert.Equal("Cuối Quý 2/2026 có 2.228 người đang điều trị ARV. Quý 1, Quý 2 năm 2026 có 117 người mới điều trị, 26 người bỏ trị, 8 người tử vong. Tỷ lệ ức chế vi rút của Quý 1, Quý 2 năm 2026: 98,3%.", said["arv"]);
        Assert.Equal("Từ đầu năm đến hết Quý 2/2026 có 701 khách hàng dùng PrEP ít nhất 1 lần. Quý 1, Quý 2 năm 2026 có 109 khách hàng mới. Cuối Quý 2/2026 có 693 người đang dùng (98,9%).", said["prep"]);
        Assert.StartsWith("Quý 1, Quý 2 năm 2026 có 105 người được điều trị lao tiềm ẩn", said["tb"], StringComparison.Ordinal);
        Assert.StartsWith("Quý 1, Quý 2 năm 2026 có 13 trẻ đẻ sống", said["mtct"], StringComparison.Ordinal);
        Assert.StartsWith("Quý 1, Quý 2 năm 2026 có 282 lượt truyền thông", said["media"], StringComparison.Ordinal);
        Assert.All(said.Values, t => Assert.DoesNotMatch(@"9 tháng|Cả năm|Trong kỳ|Quý [34]", t));
    }

    [Fact]
    public void CommentsStayAsTheyWereWhenEveryQuarterIsThere()
    {
        var said = Comments(Tt05Span.FromStart(2026, 3), (_, _) => true);
        Assert.Equal("Đến hết Quý 3/2026, có 3.484 người nhận bơm kim tiêm, 12.871 người nhận bao cao su, 3.248 người nhận chất bôi trơn.", said["harm"]);
        Assert.Equal("9 tháng năm 2026 có 18.029 lượt xét nghiệm HIV, 250 lượt dương tính.", said["test"]);
        Assert.Equal("Cuối Quý 3/2026 có 464 bệnh nhân đang điều trị Methadone; 394 người điều trị trên 12 tháng (84,9%). Trong kỳ có 16 người bỏ điều trị.", said["mmt"]);
        Assert.Equal("Cuối Quý 3/2026 có 2.281 người đang điều trị ARV; trong kỳ có 177 người mới điều trị, 31 người bỏ trị, 13 người tử vong. Tỷ lệ ức chế vi rút: 98,7%.", said["arv"]);
        Assert.Equal("9 tháng năm 2026 có 157 người được điều trị lao tiềm ẩn trên 177 người mới điều trị ARV (88,7%). Mục tiêu là 90%.", said["tb"]);
        Assert.Equal("9 tháng năm 2026 có 20 trẻ đẻ sống từ mẹ nhiễm HIV, 10 trẻ được dự phòng ARV; 12 trẻ được làm PCR lần 1, 0 trẻ dương tính.", said["mtct"]);
        Assert.Equal("9 tháng năm 2026 có 811 khách hàng dùng PrEP ít nhất 1 lần, 227 khách hàng mới. Cuối Quý 3/2026 có 795 người đang dùng (98,0%).", said["prep"]);
        Assert.Equal("9 tháng năm 2026 có 445 lượt truyền thông với 6.266 lượt người tham dự.", said["media"]);
    }

    /// <summary>Các số trong một câu thuộc hai quý khác nhau thì thành hai câu; số thiếu quý giữa ghi rõ đã cộng quý nào.</summary>
    [Fact]
    public void NumbersOfDifferentQuartersAreNotPutInOneSentence()
    {
        var said = Comments(Tt05Span.FromStart(2026, 3), (sheet, q) => sheet != "Bảng 9" || q != 2, ("1.21", 3), ("3.3", 3), ("8.15", 3), ("4.65", 3));
        Assert.Equal("Đến hết Quý 2/2026, có 2.361 người nhận bơm kim tiêm. Đến hết Quý 3/2026, có 12.871 người nhận bao cao su, 3.248 người nhận chất bôi trơn.", said["harm"]);
        // Số trên 12 tháng của Quý 3, tỷ lệ chỉ tính được ở Quý 2.
        Assert.Equal("Cuối Quý 2/2026 có 455 bệnh nhân đang điều trị Methadone. Cuối Quý 3/2026 có 394 người điều trị trên 12 tháng (85,5%, Quý 2 năm 2026). Trong kỳ có 16 người bỏ điều trị.", said["mmt"]);
        Assert.StartsWith("Cuối Quý 2/2026 có 2.228 người đang điều trị ARV. Trong kỳ có 177 người mới điều trị", said["arv"], StringComparison.Ordinal);
        Assert.Equal("Từ đầu năm đến hết Quý 3/2026 có 811 khách hàng dùng PrEP ít nhất 1 lần. 9 tháng năm 2026 có 227 khách hàng mới. Cuối Quý 2/2026 có 693 người đang dùng (98,9%).", said["prep"]);
        Assert.StartsWith("Quý 1, Quý 3 năm 2026 có ", said["media"], StringComparison.Ordinal);
    }

    [Fact]
    public void SmallDenominatorsAndOverHundredAreSetApart()
    {
        var (board, units) = Board("toan-quoc");
        var areas = units.Select(u => new Tt05Area(u.Province, [u])).ToList();
        var pcr = board.Compare("CS-09b", Tt05Span.OfQuarter(2026, 2), areas);
        Assert.NotEmpty(pcr.Small);
        Assert.Equal(areas.Count, pcr.Rows.Count + pcr.Small.Count + pcr.Missing.Count); // mỗi đơn vị đứng đúng một nhóm
        Assert.All(pcr.Rows, r => Assert.True(r.Figure.Den >= 20));
        Assert.All(pcr.Small, r => Assert.True(r.Figure.Den < 20));
        Assert.Equal(pcr.Rows.OrderByDescending(r => r.Figure.Value).Select(r => r.Name), pcr.Rows.Select(r => r.Name));

        // Cao Bằng Quý 1/2024: 90 người điều trị lao tiềm ẩn trên 60 người mới điều trị ARV.
        var (odd, cb) = Board("o-trong");
        var over = odd.View(Tt05Span.OfQuarter(2024, 1), new("Cao Bằng", cb)).Cards.Single(c => c.Id == "CS-08").Figure;
        Assert.Equal(1.5, over.Value);
        Assert.StartsWith("Có thể do", over.Over);
        Assert.False(over.Wrong);
    }

    [Fact]
    public void KnownAliveUsesQuarterEndOrTheDataDate()
    {
        static CaseRecord Case(string province, string dx, string? death = null)
        {
            // Chỉ cần nơi cư trú, ngày chẩn đoán và ngày tử vong.
            var r = (CaseRecord)System.Runtime.CompilerServices.RuntimeHelpers.GetUninitializedObject(typeof(CaseRecord));
            void Set(string name, object? value) => typeof(CaseRecord).GetProperty(name)!.SetValue(r, value);
            static DateOnly Day(string d) => DateOnly.Parse(d, System.Globalization.CultureInfo.InvariantCulture);
            Set("Province", province);
            Set("Status", "");
            Set("DxDate", Day(dx));
            Set("DeathDate", death is null ? null : Day(death));
            return r;
        }

        var records = new[]
        {
            Case("Tỉnh Phú Thọ", "2020-01-01"), Case("Tỉnh Phú Thọ", "2020-01-01", "2026-02-10"), Case("Tỉnh Phú Thọ", "2026-04-02"),
            Case("Tỉnh Cao Bằng", "2019-01-01"),
        };
        var known = new Tt05HivKnown(records, "2026-05-15");
        Assert.Equal(2, known.Alive("Phú Thọ", new(2025, 4)).Value); // người mất tháng 2/2026 còn sống cuối năm 2025
        Assert.Equal(1, known.Alive("Phú Thọ", new(2026, 1)).Value);
        var june = known.Alive("Phú Thọ", new(2026, 2)); // cuối quý sau ngày dữ liệu: dùng số tại ngày dữ liệu
        Assert.Equal(2, june.Value);
        Assert.Contains("15/05/2026", june.Note);
        var late = known.Alive("Phú Thọ", new(2026, 3)); // 15/5 đến 14/9: trên 3 tháng
        Assert.Null(late.Value);
        Assert.Contains("trên 3 tháng", late.Reason);
        Assert.Equal(1, new Tt05HivKnown(records, "2026-03-14").Alive("Phú Thọ", new(2026, 2)).Value); // cách đúng 3 tháng
        Assert.Null(new Tt05HivKnown(records, "2026-03-13").Alive("Phú Thọ", new(2026, 2)).Value);

        // Quý báo cáo kết thúc ngày 14 tháng cuối quý: chẩn đoán ngày 14/3 tính vào Quý 1, ngày 15/3 thì không.
        var edge = new Tt05HivKnown([Case("Tỉnh Phú Thọ", "2026-03-14"), Case("Tỉnh Phú Thọ", "2026-03-15")], "2026-12-01").Alive("Phú Thọ", new(2026, 1));
        Assert.Equal(1, edge.Value);
        Assert.Contains("14/03/2026", edge.Note);
        Assert.Null(known.Alive("Hà Nội", new(2026, 1)).Value); // tệp không có tỉnh này, không phải 0 người

        var none = new Tt05Dashboard(new(Tt05IndicatorTests.Load("tinh").Tt05.Series, Tt05Outside.Of(new(new([]), []), null, new Dictionary<string, double>())));
        var goal = none.View(Tt05Span.OfQuarter(2026, 3), new("Hà Tĩnh", [new("Hà Tĩnh", null)])).Cascade[1].Figure;
        Assert.Null(goal.Value);
        Assert.Equal("Cần HIV INFO", goal.Reason);
    }

    /// <summary>Số ước tính PNBD, MSM đọc khác tiêu đề của bản gộp (QĐ-T62): màn hình phải nói rõ, chỉ khi có dùng số này.</summary>
    [Fact]
    public void SwappedEstimatesAreStatedOnScreen()
    {
        var (board, units) = Board("toan-quoc");
        IReadOnlyList<string> Notices(string period, int year = 2025) => board.View(Tt05Span.Parse(year, period)!.Value, new("Toàn quốc", units)).Topics.Single(t => t.Id == "harm").Notices;
        Assert.Contains(Notices("12"), n => n.Contains("đã đổi lại theo biểu của từng tỉnh", StringComparison.Ordinal));
        Assert.DoesNotContain(Notices("1"), n => n.Contains("đổi lại", StringComparison.Ordinal));
        Assert.Contains("Chưa xác nhận cột số ước tính của phụ nữ bán dâm và nam quan hệ tình dục đồng giới năm 2026.", Notices("12", 2026));
        Assert.DoesNotContain(Notices("12", 2026), n => n.Contains("đổi lại", StringComparison.Ordinal));
    }

    /// <summary>Số nhập tay phải được ghi rõ ở biểu đồ, bảng, "Cách tính" và bảng so sánh; ghi chú đổi chỗ chỉ hiện khi còn dùng số của tệp.</summary>
    [Fact]
    public void TypedEstimatesAreNamedWhereverTheyAreUsed()
    {
        var units = Tt05IndicatorTests.Units(Tt05IndicatorTests.Scenario("toan-quoc"), "*");
        Tt05Dashboard With(params (string Province, string Group)[] typed) => new(new(Tt05IndicatorTests.Load("toan-quoc").Tt05.Series, Tt05Outside.Of(
            new(Tt05IndicatorTests.Load("toan-quoc").Annual, typed.Select(t => new Tt05TypedEstimate(Tt05Units.CurrentProvince(t.Province)!.Code, 2025, t.Group, 800, "2026-12-23", "Quyết định giả."))), null, new Dictionary<string, double>())));
        var year = Tt05Span.Parse(2025, "12")!.Value;
        Tt05Topic Harm(Tt05Dashboard b, params string[] names) => b.View(year, new("Vùng thử", names.Length > 0 ? names.Select(n => new Tt05UnitKey(n, null)).ToList() : units)).Topics.Single(t => t.Id == "harm");
        static Tt05Chart Chart(Tt05Topic t) => t.Charts.Single(c => c.Id == "harm.coverage");
        static bool Swapped(Tt05Topic t) => t.Notices.Any(n => n.Contains("ghi ngược", StringComparison.Ordinal));
        const string Note = "Số ước tính nhập tay ngày 23/12/2026. Nguồn: Quyết định giả";

        var none = Harm(With(), "Nghệ An");
        Assert.Equal("", Chart(none).Estimates);
        Assert.All(Chart(none).Lines[0].Points, p => Assert.Null(p.Typed));
        Assert.Null(none.Tables.Single(t => t.Id == "harm.coverageTable").Note);
        Assert.True(Swapped(none));

        // Còn một trong hai nhóm dùng số của tệp thì vẫn ghi chú; nhập tay cả hai thì bỏ.
        Assert.True(Swapped(Harm(With(("Nghệ An", "PNBD")), "Nghệ An")));
        var both = With(("Nghệ An", "PNBD"), ("Nghệ An", "MSM"));
        var one = Harm(both, "Nghệ An");
        Assert.False(Swapped(one));
        Assert.True(Swapped(Harm(both, "Nghệ An", "Hà Tĩnh")));
        Assert.Equal([null, Note, Note, null], Chart(one).Lines[0].Points.Select(p => p.Typed));
        Assert.Equal($"Phụ nữ bán dâm: {Note}. Nam quan hệ tình dục đồng giới: {Note}.", one.Tables.Single(t => t.Id == "harm.coverageTable").Note);
        Assert.Contains(Note, both.View(year, new("Nghệ An", [new("Nghệ An", null)])).Explain["CS-03:NCMT.BKT"].Note, StringComparison.Ordinal);

        // Lai Châu, Sơn La thiếu số ước tính MSM trong tệp.
        Assert.StartsWith("Thiếu số ước tính của 1 nhóm.", Chart(Harm(With(), "Sơn La")).Estimates, StringComparison.Ordinal);
        Assert.StartsWith("Thiếu số ước tính ở 2 tỉnh (", Chart(Harm(With())).Estimates, StringComparison.Ordinal);
        Assert.Contains("Sơn La", Chart(Harm(With())).Estimates, StringComparison.Ordinal);
        var filled = With(("Sơn La", "MSM"), ("Lai Châu", "MSM"));
        Assert.Equal("", Chart(Harm(filled)).Estimates);
        Assert.Equal("Có 2 tỉnh dùng số nhập tay", Chart(Harm(filled)).Lines[0].Points[2].Typed);

        var areas = units.Select(u => new Tt05Area(u.Province, [u])).ToList();
        Assert.True(With().Compare("CS-03:MSM.BCS", year, areas).LacksEstimates);
        Assert.False(With().Compare("CS-06", year, areas).LacksEstimates);
        var ranking = filled.Compare("CS-03:MSM.BCS", year, areas);
        Assert.False(ranking.LacksEstimates);
        Assert.Equal(["Lai Châu", "Sơn La"], ranking.Rows.Concat(ranking.Small).Where(r => r.Figure.Typed == Note).Select(r => r.Name).Order(StringComparer.Ordinal));
        Assert.Contains("Có 2 tỉnh dùng số nhập tay", ranking.Notes);
        Assert.Contains("Có 2 tỉnh dùng số nhập tay", ranking.Explain.Note, StringComparison.Ordinal);
    }
}

[CollectionDefinition(DisableParallelization = true)]
public sealed class Timing;

/// <summary>Đo thời gian đổi bộ lọc. Chạy riêng, không chung lúc với các kiểm thử khác của bộ này.</summary>
[Collection(typeof(Timing))]
public sealed class Tt05SpeedTests(ITestOutputHelper output)
{
    [Fact]
    public void ChangingTheFilterStaysUnder300Milliseconds()
    {
        var units = Tt05IndicatorTests.Units(Tt05IndicatorTests.Scenario("toan-quoc"), "*");
        var series = new Tt05Series(Tt05IndicatorTests.Sources("toan-quoc"));
        var board = new Tt05Dashboard(new(series, Tt05Outside.Of(new(Tt05IndicatorTests.Load("toan-quoc").Annual, []), null, new Dictionary<string, double>())));
        var areas = units.Select(u => new Tt05Area(u.Province, [u])).ToList();
        var times = new List<double>();
        foreach (var (year, period) in from y in new[] { 2025, 2026 } from p in new[] { "1", "2", "3", "4", "6", "9", "12" } select (y, p))
        {
            var span = Tt05Span.Parse(year, period)!.Value;
            var clock = Stopwatch.StartNew();
            _ = JsonSerializer.Serialize(board.View(span, new("Toàn quốc", units)), Tt05ViewJson.Default.Tt05View);
            times.Add(clock.Elapsed.TotalMilliseconds);
            clock.Restart();
            _ = JsonSerializer.Serialize(board.Compare("CS-06", span, areas), Tt05ViewJson.Default.Tt05Ranking);
            times.Add(clock.Elapsed.TotalMilliseconds);
        }

        times.Sort();
        output.WriteLine($"34 tỉnh × 8 quý, {times.Count} lần đổi bộ lọc: trung vị {times[times.Count / 2]:0.0} ms, chậm nhất {times[^1]:0.0} ms (gồm cả lần đầu).");
        Assert.True(times[times.Count * 9 / 10] < 300, $"90% số lần phải dưới 300 ms, đo được {times[times.Count * 9 / 10]:0} ms");
    }
}
