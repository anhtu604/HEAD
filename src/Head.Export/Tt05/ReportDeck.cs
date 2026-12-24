using System.Globalization;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using static Head.Export.Tt05.RegionText;
using M = Head.Engine.Tt05.Tt05RegionMetric;

namespace Head.Export.Tt05;

/// <summary>
/// Trình chiếu của báo cáo TT05 (4b): Tỉnh 9 trang khi có tệp liệt kê cơ sở và 8 trang khi chưa có, Viện 7 trang, Trung ương 8 trang. Số
/// lấy từ <see cref="Tt05RegionFigures"/> và <see cref="Tt05ProvinceFigures"/> như Word và Excel. Tiêu đề nêu tăng, giảm theo số; thiếu số
/// thì tiêu đề chỉ nêu tên phần.
/// </summary>
public sealed class ReportDeck
{
    private const double Left = 0.7, Wide = 11.93, Half = 5.8, Right = Left + Wide - Half;
    private const string None = "Chưa có số";
    private const int SiteRows = 12, RankRows = 10, ReviewRows = 5, SiteIssueRows = 6;

    private static readonly (M Metric, string Name)[] Cards =
        [(M.NewCases, "Mới phát hiện HIV"), (M.Tests, "Lượt xét nghiệm HIV"), (M.ArvStart, "Bắt đầu điều trị ARV"), (M.Arv, "Đang điều trị ARV"), (M.Methadone, "Đang điều trị Methadone"), (M.PrepEver, "Dùng PrEP ít nhất một lần")];

    private readonly Tt05RegionInput input;
    private readonly Tt05RegionFigures f;
    private readonly RegionText t;
    private readonly RegionHeading h;
    private readonly ReportProvince? own;
    private readonly bool tw;
    private readonly string period, area, every, until, tt05, hiv;

    /// <param name="own">Có thì là báo cáo tuyến Tỉnh.</param>
    public ReportDeck(Tt05RegionInput input, Tt05RegionFigures figures, RegionHeading heading, ReportProvince? own = null)
    {
        (this.input, f, h, this.own, t) = (input, figures, heading, own, new(input, figures));
        tw = own is null && h.Central;
        period = Short(input.Now);
        area = own is { } p ? Lower(p.Name) : h.Area;
        every = tw ? "Cả nước" : "Khu vực";
        // Chưa tỉnh nào có quý cuối kỳ thì không ghi "đến 14/…", vì người xem sẽ hiểu là đã có số quý đó.
        until = f.Names.Any(p => f.HasQuarter(p, input.Now.End)) ? $"đến 14/{3 * input.Now.To:00}/{input.Now.Year}" : $"chưa có {Tt05RegionFigures.Quarters([input.Now.End])}";
        tt05 = f.HasQuarterly ? $"TT05 quý, {until}" : "";
        hiv = f.HasHiv ? $"HIV INFO đến {input.Cut:dd/MM/yyyy}" : "";
    }

    public byte[] Render(double createdUtcMs) => DeckBook.Write(Pages(), $"Kết quả phòng, chống HIV/AIDS {area} · {period}", h.Banner, createdUtcMs);

    internal IReadOnlyList<DeckPage> Pages()
    {
        List<DeckPage> pages = [Cover(), Main(), Targets(), Services(), Arv()];
        if (own is { } p)
        {
            if (Sites(p) is { } sites) pages.Add(sites);
            pages.AddRange(Goals(p));
        }
        else
        {
            if (tw) pages.Add(Institutes());
            pages.Add(ByProvince());
        }

        pages.Add(Review());
        return pages;
    }

    // ---- Phần dùng chung

    private static string Source(params string[] sources) => sources.Where(s => s.Length > 0).ToList() is { Count: > 0 } some ? "Nguồn: " + string.Join("; ", some) : "Chưa có nguồn số liệu";

    /// <summary>
    /// Ghi chú dưới số. Danh sách tỉnh quá dài thì không thu nhỏ chữ: chỉ nêu cách hiểu dấu (*) và chỗ xem đủ tên tỉnh.
    /// </summary>
    private DeckText Note(double y, params string[] notes)
    {
        const double size = 13, line = 0.225;
        var lines = notes.Select(n => n.Trim()).Where(n => n.Length > 0).ToList();
        double Need() => lines.Sum(n => Math.Ceiling(n.Length / 158.0)) * line;
        for (var i = 0; i < lines.Count && y + Need() > 6.85; i++)
            if (lines[i].Length > 200 && !lines[i].Contains("ngưỡng", StringComparison.OrdinalIgnoreCase))
                lines[i] = (lines[i][..3] is "(*)" ? "(*) Chưa cộng đủ tỉnh hoặc đủ quý. " : "") + "Tên tỉnh và lý do xem trang " + (lines[i].StartsWith("Không xếp", StringComparison.Ordinal) ? "Xếp thứ tự" : "Tổng hợp") + " của tệp Excel.";
        return new(Left, y, Wide, Math.Max(0.25, 6.85 - y), lines, size, DeckBook.Grey);
    }

    private static DeckText Caption(double x, double y, string text) => new(x, y, Half, 0.3, [text], 15, DeckBook.Ink, true);
    private static DeckText Empty(double x, double y, double w, string text) => new(x, y, w, 1, [text], 16, DeckBook.Grey);

    /// <summary>Chỉ gồm các lý do chưa nêu ở nơi khác: nhóm các số có cùng lý do.</summary>
    private string Lacks(IEnumerable<M> metrics) => Reasons(metrics, m => t.Why(m)) is { Length: > 0 } text ? Upper(text) + "." : "";

    // ---- Các trang

    private DeckPage Cover() => new($"Kết quả phòng, chống HIV/AIDS {area}", period, [new DeckText(1, 3.7, 11.3, 0.45, [own is { } p ? $"Trung tâm Kiểm soát bệnh tật {p.Input.Province}" : h.Office], 22, "FFFFFF")],
        string.Join(" · ", new[] { f.HasQuarterly ? $"TT05 {until}" : "Chưa có TT05 của kỳ này", f.HasHiv ? hiv : h.HivReason ?? "Chưa nạp tệp HIV INFO" }), Cover: true);

    private DeckPage Main()
    {
        var arv = f.Total(M.Arv);
        List<DeckItem> items = [];
        for (var i = 0; i < Cards.Length; i++)
        {
            var (metric, name) = Cards[i];
            var (total, change) = (f.Total(metric), f.Change(metric));
            double x = Left + (i % 3 * 4.115), y = 1.75 + (i / 3 * 1.75);
            items.Add(new DeckLine(x, y, 3.7));
            items.Add(new DeckText(x, y + 0.12, 3.7, 0.32, [name], 16, DeckBook.Grey));
            items.Add(total.Has ? new DeckText(x, y + 0.42, 3.7, 0.62, [Show(total)], 36, DeckBook.Navy, true) : new DeckText(x, y + 0.5, 3.7, 0.45, [None], 22, DeckBook.Grey));
            if (change.Percent is { } percent)
                items.Add(new DeckText(x, y + 1.06, 3.7, 0.3, [change.Now == change.Before ? "Không đổi so cùng kỳ" : Signed(percent, "%") + " so cùng kỳ"], 14, DeckBook.Ink));
        }

        var counts = Cards.Select(c => c.Metric).ToList();
        var notes = own is not null
            ? new[] { counts.Any(m => f.Change(m).Percent is not null) ? $"So với {Short(input.Now with { Year = input.Now.Year - 1 })}." : "", Star(counts), Lacks(counts) }
            : [t.Star("(*) Chưa gồm đủ các tỉnh: ", [.. counts]), t.Compared().Replace("Cột \"So cùng kỳ\" ", "So cùng kỳ ", StringComparison.Ordinal), Lacks(counts.Where(m => !f.Total(m).Has))];
        return new(arv.Has ? $"{N(arv.Num)} người đang điều trị ARV{(own is null ? $" tại {arv.Used}/{arv.Count} tỉnh" : "")}" : "Số liệu chính", $"Số liệu chính {period}, {area}", [.. items, Note(5.35, notes)], Source(tt05, hiv));
    }

    private string Star(IEnumerable<M> metrics) => metrics.Any(m => f.Total(m).Partial) ? "(*) Chưa đủ quý trong kỳ, số chỉ cộng các quý đã có." : "";

    private DeckPage Targets()
    {
        var goals = Tt05RegionFigures.Goals.Select(m => f.Total(m)).ToList();
        var usable = goals.Select(g => g.Ratio is not null).ToList();
        var reached = goals.Count(g => g.Ratio is not null && Tt05Round.Compare(g.Num!.Value, g.Den!.Value, 95, 100) >= 0);
        List<DeckItem> items = [];
        if (usable.Contains(true))
            items.Add(new DeckChart(Left, 1.5, Wide, 2.6, new("Ba mục tiêu 95", "bar", "Mục tiêu", [.. GoalNames.Select((n, i) => usable[i] ? n : goals[i].Den > 0 ? $"{n} (mẫu số dưới {Tt05RegionFigures.MinDenominator})" : n + " (chưa có số)")],
                [new("Kết quả", null, [.. goals.Select(g => g.Ratio ?? double.NaN)])], true, Marks: [new(0.95, "Mục tiêu 95%", true)], LabelSuffixes: [.. goals.Select(g => Mark(g.Num, g.Den, g.Partial))])));
        else items.Add(Empty(Left, 2.4, Wide, "Chưa vẽ được biểu đồ vì chưa có mục tiêu nào đủ số."));
        string[] head = ["Mục tiêu", "Tử số", "Mẫu số", "Kết quả", .. own is null ? ["Số tỉnh có đủ số"] : (string[])[]];
        items.Add(new DeckTable(Left, 4.25, 0.38, own is null ? [5.13, 1.7, 1.7, 1.5, 1.9] : [6.23, 1.9, 1.9, 1.9], head,
            [.. goals.Select((g, i) => (string[])[GoalNames[i], g.Den > 0 ? N(g.Num) : "", g.Den > 0 ? N(g.Den) : "", g.Den > 0 ? Show(g) : None, .. own is null ? [$"{g.Full}/{g.Count}"] : (string[])[]])]));
        var over = goals[1].Num > goals[1].Den ? "(†)" + OverNote : "";
        var has = Tt05RegionFigures.Goals.Where(m => f.Total(m).Has).ToList();
        var notes = own is null ? new[] { t.Star("(*) Cộng số các tỉnh đã có: ", [.. has]), Lacks(Tt05RegionFigures.Goals.Where(m => !f.Total(m).Has)), over, t.OldEstimates() }
            : [Star(has), Lacks(Tt05RegionFigures.Goals.Where(m => f.Why(f.Names[0], m) is not "vượt 100%")), over, t.OldEstimates()];
        var rounded = goals.Select((g, i) => g.Ratio is not null && Tt05Round.Percent(g.Num, g.Den) == 95m
            && Tt05Round.Compare(g.Num!.Value, g.Den!.Value, 95, 100) < 0
            ? $"{GoalNames[i]}: 95,0% là số đã làm tròn, thực tế chưa đạt 95%." : "");
        var canSummarize = usable.All(u => u) && !goals.Any(g => g.Num > g.Den);
        return new(canSummarize ? $"{reached}/3 mục tiêu đạt 95%" : "Mục tiêu 95 – 95 – 95", $"Mục tiêu 95 – 95 – 95, {area}, {period}", [.. items, Note(5.9, [.. notes, .. rounded])], Source(hiv, tt05, f.HasHiv ? "số ước tính do đơn vị nhập" : ""));
    }

    private static string Word(int trend) => trend > 0 ? "tăng" : trend < 0 ? "giảm" : "không đổi";

    private DeckPage Services() => Quarters("PrEP và Methadone theo quý", (a, b) => a == b ? $"PrEP và Methadone {(a == 0 ? "" : "đều ")}{Word(a)}" : $"PrEP {Word(a)}, Methadone {Word(b)}",
        ("Đang dùng PrEP cuối quý", "Đang dùng PrEP", "8.15"), ("Đang điều trị Methadone cuối quý", "Đang điều trị Methadone", "3.3"));

    private DeckPage Arv() => Quarters("Điều trị ARV theo quý", (a, _) => "Người đang điều trị ARV " + Word(a), ("Đang điều trị ARV cuối quý", "Đang điều trị ARV", "4.65"), ("Bắt đầu điều trị ARV trong quý", "Bắt đầu điều trị ARV", "4.23"));

    /// <summary>Hai đường 5 quý. Tiêu đề so quý cuối với cùng quý năm trước trên đúng các số đã vẽ; chưa đủ 5 quý thì tiêu đề trung tính.</summary>
    private DeckPage Quarters(string neutral, Func<int, int, string> title, (string Caption, string Name, string Column) one, (string Caption, string Name, string Column) two)
    {
        var five = f.FiveQuarters(one.Column, two.Column);
        var (first, last) = (five.Quarters[0], five.Quarters[^1]);
        if (five.Trend(0) is not { } a || five.Trend(1) is not { } b)
            return new(neutral, $"Từ {Tt05RegionFigures.Quarters([first])} đến {Tt05RegionFigures.Quarters([last])}",
                [Empty(Left, 2.4, Wide, Missing(five.Quarters, one.Column, two.Column) + (own is not null ? "Chưa vẽ được biểu đồ vì chưa đủ số của 5 quý." : "Chưa vẽ được biểu đồ vì chưa có tỉnh nào đủ số của 5 quý.")), Note(3.2, "Số của từng quý xem trang Theo quý của tệp Excel.")], Source(tt05));
        DeckChart Chart(double x, string name, int i) => new(x, 1.95, Half, 4.4, new(name, "line", "Quý", [.. five.Quarters.Select(q => $"Q{q.Quarter}/{q.Year}")], [new(name, null, five.Series[i])]));
        return new($"{title(a, b)} so với {Tt05RegionFigures.Quarters([first])}",
            own is not null || five.Provinces == f.Names.Count ? $"Từ {Tt05RegionFigures.Quarters([first])} đến {Tt05RegionFigures.Quarters([last])}{(own is null ? $", đủ {f.Names.Count} tỉnh" : "")}" : $"Cộng {five.Provinces}/{f.Names.Count} tỉnh có đủ cả 5 quý",
            [Caption(Left, 1.55, one.Caption), Chart(Left, one.Name, 0), Caption(Right, 1.55, two.Caption), Chart(Right, two.Name, 1)], Source(tt05));
    }

    /// <summary>Quý mà không tỉnh nào có đủ hai số của biểu đồ (QĐ-T87: để trống và ghi quý thiếu).</summary>
    private string Missing(IReadOnlyList<Tt05Period> quarters, params string[] columns)
    {
        var series = Tt05RegionFigures.QuarterSeries.Where(s => s.Columns is [var only] && columns.Contains(only)).ToList();
        var none = quarters.Where(q => !f.Names.Any(p => series.All(s => f.InQuarter(p, s, q) is not null))).ToList();
        return none.Count > 0 ? $"Chưa có số {Tt05RegionFigures.Quarters(none)}. " : "";
    }

    private DeckPage? Sites(ReportProvince p)
    {
        var (rows, whole) = p.Figures.Sites();
        if (rows.Count == 0) return null;
        var shown = rows.Count > SiteRows ? rows.OrderByDescending(r => r.Arv.Value ?? -1).Take(SiteRows).ToList() : rows;
        string Count(Tt05Result r) => Show(r.Value, null, false, r.MissingQuarters.Count > 0);
        string[] Row(Tt05SiteRow r) => [r.Facility is { } name ? p.Site(name) : "Toàn tỉnh", Count(r.Arv), Count(r.Started), Show(r.LowViral.Num, r.LowViral.Den, true, r.LowViral.MissingQuarters.Count > 0)];
        var gaps = new[] { ProvinceWord.Gap("Đang điều trị ARV", whole.Arv.Value, rows.Select(r => r.Arv.Value)), ProvinceWord.Gap("Bắt đầu điều trị ARV", whole.Started.Value, rows.Select(r => r.Started.Value)) }.OfType<string>().ToList();
        var height = shown.Count > 9 ? 0.32 : 0.38;
        var star = rows.Append(whole).SelectMany(r => new[] { r.Started, r.LowViral }).Any(x => x.Num is not null && x.MissingQuarters.Count > 0);
        return new("Kết quả điều trị ARV theo cơ sở", period + (rows.Count > shown.Count ? $" · {shown.Count}/{rows.Count} cơ sở có nhiều người đang điều trị ARV nhất, xem đủ ở tệp Excel" : ""),
        [
            new DeckTable(Left, 1.55, height, [5.53, 2, 2, 2.4], ["Cơ sở", "Đang ARV", "Bắt đầu ARV", "Tải lượng dưới 1.000"], [.. shown.Append(whole).Select(Row)], Total: true),
            Note(1.7 + (height * (shown.Count + 2)), star ? "(*) Chưa đủ quý trong kỳ, số chỉ cộng các quý đã có." : "", gaps.Count > 0 ? $"Dòng Toàn tỉnh lấy từ dòng tỉnh của tệp. {string.Join(". ", gaps)}." : ""),
        ], Source(f.HasQuarterly ? $"TT05 Bảng 4, {until}" : ""));
    }

    /// <summary>Đủ 11 chỉ tiêu, chia hai trang.</summary>
    private IEnumerable<DeckPage> Goals(ReportProvince p)
    {
        var all = p.Figures.Goals();
        return all.Chunk((all.Count + 1) / 2).Select((rows, i) => new DeckPage($"Tiến độ chỉ tiêu năm {input.Now.Year} ({i + 1}/2)", $"Kết quả {period} chia chỉ tiêu cả năm",
        [
            Table(rows),
            Note(Table(rows).Y + Table(rows).H + 0.15, rows.Any(g => g.Value is not null && g.Missing.Count > 0) ? "(*) Chưa đủ quý trong kỳ, số chỉ cộng các quý đã có." : "",
                p.Figures.InsuredTooHigh && i == 1 ? $"Cần xem lại số có thẻ BHYT năm {p.Figures.AnnualYear} vì cao hơn số đang điều trị ARV cuối năm đó." : ""),
        ], Source(tt05, hiv, "chỉ tiêu do đơn vị nhập")));

        DeckTable Table(IReadOnlyList<Tt05GoalRow> rows) =>
            new(Left, 1.55, 0.44, [3.9, 1.45, 1.6, 1.2, 3.78], ["Chỉ tiêu", "Chỉ tiêu năm", period, "Tiến độ", "Ghi chú"],
                [.. rows.Select(g => (string[])[g.Name, N(g.Target), Show(g.Value, null, false, g.Missing.Count > 0), g.HasProgress ? ProvinceWord.Percent(g.Value, g.Target) : "", t.GoalNote(g)])], LeftToo: true);
    }

    /// <summary>Vạch số chung và vạch mục tiêu của một tỷ lệ.</summary>
    private List<ChartMark> Marks(M metric)
    {
        var total = f.Total(metric);
        List<ChartMark> marks = [new(0.95, "Mục tiêu 95%", true)];
        if (total.Ratio is { } r) marks.Add(new(r, $"{every} {Show(total)}", false));
        return marks;
    }

    private DeckPage Institutes()
    {
        IEnumerable<DeckItem> Panel(double x, M metric, string caption)
        {
            yield return Caption(x, 1.55, caption);
            var totals = input.Groups.Select(g => (g.Name, Total: f.Total(metric, g.Provinces))).ToList();
            if (totals.All(g => g.Total.Ratio is null)) yield return Empty(x, 2.4, Half, Upper(t.Why(metric)) + ".");
            else
                yield return new DeckChart(x, 1.95, Half, 3.3, new(caption, "bar", "Viện khu vực", [.. totals.Select(g => g.Total.Ratio is null ? g.Name + " (chưa có số)" : g.Name)],
                    [new("Kết quả", null, [.. totals.Select(g => g.Total.Ratio ?? double.NaN)])], true, Marks: Marks(metric), LabelSuffixes: [.. totals.Select(g => Mark(g.Total.Num, g.Total.Den, g.Total.Partial))]));
        }

        M[] both = [M.OnArv, M.LowViral];
        var over = input.Groups.Append(new("", f.Names)).Any(g => f.Total(M.OnArv, g.Provinces) is { Num: { } a, Den: { } b } && a > b);
        return new($"So sánh {input.Groups.Count} Viện khu vực", period, [.. Panel(Left, M.OnArv, "Đang điều trị ARV trên số còn sống"), .. Panel(Right, M.LowViral, GoalNames[2]),
            Note(5.4, "Tỷ lệ của mỗi Viện là tổng tử số chia tổng mẫu số của các tỉnh, không phải trung bình các tỉnh.", t.Star("(*) Có tỉnh chưa đủ số: ", both), over ? "(†)" + OverNote : "")], Source(tt05, hiv));
    }

    private DeckPage ByProvince()
    {
        const string title = "Kết quả 95 thứ hai theo tỉnh", what = "Đang điều trị ARV trên số còn sống";
        var r = f.Rankings.Single(x => x.Metric == M.OnArv);
        var skipped = Skipped(r);
        var source = Source(tt05, hiv);
        if (r.Rows.Count == 0)
            return new(title, $"{what}, {period}", [Empty(Left, 2.4, Wide, !f.HasHiv || !f.HasQuarterly ? $"Chưa có số. Cần {(!f.HasHiv ? "tệp HIV INFO" : "tệp TT05 quý")} để tính tỷ lệ này." : "Chưa có tỉnh nào đủ điều kiện xếp."),
                Note(3.2, f.HasHiv && f.HasQuarterly ? $"Không xếp: {skipped}." : "")], source);
        // Trung ương nêu 10 tỉnh cao nhất và 10 tỉnh thấp nhất; Viện nêu đủ các tỉnh xếp được, chia hai cột.
        var most = tw ? RankRows : int.MaxValue;
        var (high, low) = (r.High(most), r.Low(most));
        var rest = high.Count + low.Count == r.Rows.Count;
        string Name(IReadOnlyList<Tt05RankRow> rows, string side) => rest ? $"Thứ tự {rows[0].Order} đến {rows[^1].Order}" : $"{rows.Count} tỉnh {side} nhất";
        IEnumerable<DeckItem> Panel(double x, IReadOnlyList<Tt05RankRow> rows, string side) => rows.Count == 0 ? [] :
        [
            Caption(x, 1.5, Name(rows, side)),
            new DeckChart(x, 1.85, Half, 0.55 + (0.34 * rows.Count), new($"{what}, {Lower(Name(rows, side))}", "bar", "Tỉnh, thành phố", [.. rows.Select(p => p.Province)], [new("Kết quả", null, [.. rows.Select(p => p.Ratio)])], true, Marks: Marks(M.OnArv))),
        ];
        var ties = rest ? "" : string.Concat(r.Ties(most).Select(x => $" {string.Join(" và ", x.Select(p => p.Province))} có tỷ lệ bằng nhau, xếp theo thứ tự danh mục tỉnh."));
        return new(title, $"{what}, {period}, xếp {r.Rows.Count}/{f.Names.Count} tỉnh", [.. Panel(Left, high, "cao"), .. Panel(Right, low, "thấp"),
            Note(2.5 + (0.34 * high.Count), skipped.Length > 0 ? $"Không xếp: {skipped}." : "", ties, Over(r) ? "(†)" + OverNote : "", t.Star("(*) Chưa đủ số: ", M.OnArv))], source);
    }

    private DeckPage Review()
    {
        const string title = "Số liệu cần rà soát", source = "Nguồn: Bộ kiểm tra TT05 của HEAD, ngưỡng đang đặt trên máy này";
        if (!f.HasQuarterly) return new(title, period, [Empty(Left, 2.4, Wide, "Chưa có tệp TT05 của kỳ này nên chưa kiểm tra được."), Note(3.2, t.LimitsLine)], source);
        string Main(Tt05RegionIssues i) => i.Main.Count == 0 ? "" : $"{Plain(i.Main[0])} ({(i.Main[0].Sheet == "*" ? "" : i.Main[0].Sheet + ", ")}{Tt05RegionFigures.Quarters([i.Main[0].Period])})";
        string[] Row(string name, Tt05RegionIssues i) => [name, N(i.Fix), N(i.Review), Main(i)];
        var sites = own is null ? [] : f.MostSiteIssues();
        var rows = own is { } p ? [Row("Số cả tỉnh", f.Issues[0]), .. sites.Take(SiteIssueRows).Select(i => Row(p.Site(i.Province), i))] : f.MostIssues(ReviewRows).Select(i => Row(i.Province, i)).ToList();
        var flagged = f.Issues.Count(i => i.Fix + i.Review > 0);
        var subtitle = own is null ? (rows.Count == 0 ? period : $"{rows.Count} tỉnh có nhiều phát hiện nhất, xếp theo Cần sửa rồi Nên xem lại")
            : f.WithFacilities.Count == 0 ? $"{period} · Chưa có số từng cơ sở vì chưa nạp tệp liệt kê cơ sở" : sites.Count > SiteIssueRows ? $"Số cả tỉnh và {SiteIssueRows}/{sites.Count} cơ sở có nhiều phát hiện nhất" : "Số cả tỉnh và các cơ sở có phát hiện";
        var table = new DeckTable(Left, 1.55, 0.4, [3.4, 1.1, 1.4, 6.03], [own is null ? "Tỉnh" : "Cơ sở", "Cần sửa", "Nên xem lại", "Phát hiện chính"], rows, LeftToo: true);
        List<DeckItem> items = rows.Count == 0 ? [Empty(Left, 1.8, Wide, "Bộ kiểm tra không thấy phát hiện nào trên số của cả tỉnh trong kỳ báo cáo.")]
            : [table];
        var absent = f.Names.Select(x => (Province: x, Quarters: input.Now.Quarters.Where(q => !f.HasQuarter(x, q)).ToList())).Where(x => x.Quarters.Count > 0).ToList();
        var done = absent.Count == 0 ? $"Đã đủ báo cáo {Tt05RegionFigures.Quarters(input.Now.Quarters)}{(own is null ? $" của cả {f.Names.Count} tỉnh" : "")}."
            : own is not null ? $"Chưa đủ báo cáo quý: thiếu {Tt05RegionFigures.Quarters(absent[0].Quarters)}."
            : absent.Count > 12 ? $"Chưa đủ báo cáo quý: {absent.Count}/{f.Names.Count} tỉnh. Tên tỉnh và quý thiếu xem trang Số phát hiện của tệp Excel."
            : $"Chưa đủ báo cáo quý. {string.Join("; ", absent.Select(x => $"{x.Province}: thiếu {Tt05RegionFigures.Quarters(x.Quarters)}"))}.";
        var more = own is null && flagged > rows.Count ? $"Có phát hiện ở {flagged} tỉnh, xem đủ ở tệp Excel." : "";
        return new(title, subtitle, [.. items, Note(rows.Count == 0 ? 2.6 : table.Y + table.H + 0.15, done, more, t.LimitsLine)], source);
    }
}
