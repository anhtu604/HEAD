using System.Globalization;
using Head.Engine.Tt05;
using static Head.Export.Tt05.RegionText;
using M = Head.Engine.Tt05.Tt05RegionMetric;

namespace Head.Export.Tt05;

/// <summary>Đầu vào thêm của tuyến Tỉnh: cơ sở và chỉ tiêu năm, tính bằng đúng lớp số liệu của Word tuyến Tỉnh.</summary>
public sealed record ReportProvince(Tt05ProvinceInput Input, Tt05ProvinceFigures Figures)
{
    /// <summary>"Tỉnh Hà Tĩnh", "Thành phố Hà Nội".</summary>
    public string Name => (Input.City ? "Thành phố " : "Tỉnh ") + Input.Province;

    /// <summary>Tên cơ sở trong báo cáo ghi tên tỉnh hiện nay, giống Word.</summary>
    internal string Site(string facility) => facility.Replace(Input.Key, Input.Province, StringComparison.Ordinal);
}

/// <summary>
/// Sổ Excel của báo cáo TT05: Tỉnh 7 trang, Viện 9 trang, Trung ương 10 trang (4b). Số lấy từ <see cref="Tt05RegionFigures"/> và
/// <see cref="Tt05ProvinceFigures"/>. Tỷ lệ ghi bằng thương của tử số và mẫu số, chưa làm tròn; thiếu số thì để ô trống.
/// </summary>
public sealed class ReportWorkbook
{
    private const string Whole = "#,##0", Rate = "0.0%";
    private static readonly M[] AllRates = [.. Tt05RegionFigures.Goals, .. Tt05RegionFigures.Rates.Except(Tt05RegionFigures.Goals)];
    private static readonly Dictionary<M, int> Targets = new() { [M.Known] = 95, [M.OnArv] = 95, [M.LowViral] = 95, [M.LatentTb] = 90 };
    private static readonly Dictionary<M, string> Names = new(CountNames)
    {
        [M.Known] = "95 thứ nhất: biết tình trạng nhiễm HIV", [M.OnArv] = "95 thứ hai: đang điều trị ARV", [M.LowViral] = "95 thứ ba: tải lượng dưới 1.000 bản sao/ml",
        [M.ViralCoverage] = "Độ phủ xét nghiệm tải lượng", [M.LatentTb] = "Mới ARV được điều trị lao tiềm ẩn", [M.Babies] = "Trẻ được dự phòng ARV", [M.PrepKept] = "Còn dùng PrEP cuối kỳ",
    };

    private readonly Tt05RegionInput input;
    private readonly Tt05RegionFigures f;
    private readonly RegionText t;
    private readonly RegionHeading h;
    private readonly ReportProvince? own;
    private readonly bool tw;
    private readonly string period, everywhere, subtitle;

    /// <param name="own">Có thì là báo cáo tuyến Tỉnh.</param>
    public ReportWorkbook(Tt05RegionInput input, Tt05RegionFigures figures, RegionHeading heading, ReportProvince? own = null)
    {
        (this.input, f, h, this.own, t) = (input, figures, heading, own, new(input, figures));
        tw = own is null && h.Central;
        period = Short(input.Now);
        everywhere = own is not null ? "Toàn tỉnh" : tw ? "Toàn quốc" : "Toàn khu vực";
        subtitle = $"{Area} · {period} · {Dates}";
    }

    internal static string Short(Tt05Span now) => now.IsYear ? $"Cả năm {now.Year}" : now.Single ? $"Quý I/{now.Year}" : $"{3 * now.To} tháng/{now.Year}";

    private string Area => own?.Name ?? $"{char.ToUpper(h.Area[0], CultureInfo.InvariantCulture)}{h.Area[1..]}, {f.Names.Count} tỉnh";

    /// <summary>Ngày của từng nguồn; nguồn chưa có thì ghi lý do, không ghi ngày.</summary>
    private string Dates => (f.HasQuarterly ? $"TT05 đến 14/{3 * input.Now.To:00}/{input.Now.Year}" : "chưa có TT05 của kỳ này")
        + ", " + (f.HasHiv ? $"HIV INFO đến {input.Cut:dd/MM/yyyy}" : Lower(h.HivReason ?? "Chưa nạp tệp HIV INFO").Replace("hIV", "HIV", StringComparison.Ordinal));

    public byte[] Render(double createdUtcMs) => ReportBook.Write(Sheets(), $"Số liệu HIV/AIDS · {Area} · {period}", createdUtcMs);

    internal IReadOnlyList<BookSheet> Sheets()
    {
        List<BookSheet> data = [Summary()];
        if (own is { } p) data.AddRange([Sites(p), Goals(p)]);
        else
        {
            if (tw) data.Add(Institutes());
            data.AddRange([Counts(), Ratios(), Ranks()]);
        }

        data.Add(Quarters());
        if (own is null) data.Add(IssueCounts());
        data.AddRange([Issues(), Method()]);
        return [.. data.Prepend(ReadFirst(data)).Select(s => s with { Banner = h.Banner ?? "" })];
    }

    // ---- Cách ghi ô

    private static BookCell Count(double? n, bool partial = false) => BookCell.Of(n, Whole, n is not null && partial ? "*" : "");

    /// <summary>Tử số, mẫu số, tỷ lệ. Không tính tỷ lệ thì dấu * chuyển sang tử số, để số chưa cộng đủ luôn có dấu.</summary>
    private static BookCell[] Three(double? num, double? den, bool partial)
    {
        var ratio = Tt05RegionFigures.Ratio(num, den);
        return [Count(num, partial && ratio is null), Count(den), Ratio(num, den, partial)];
    }

    private static BookCell Ratio(double? num, double? den, bool partial) =>
        Tt05RegionFigures.Ratio(num, den) is { } r ? BookCell.Of(r, Rate, Mark(num, den, partial)) : default;

    /// <summary>Tăng giảm có dấu; làm tròn về 0 thì không có dấu.</summary>
    private static BookCell Moved(Tt05RegionChange c) => BookCell.Of(c.Ratio, c.Percent == 0 ? "0.0%;0.0%" : "+0.0%;-0.0%");

    private static string Join(params string[] notes) => string.Join("; ", notes.Where(n => n.Length > 0));
    private static string Trim(string text) => text.Trim().TrimEnd('.');

    /// <summary>Vì sao số gộp để trống hoặc có dấu.</summary>
    private string Why(M metric, IReadOnlyList<string>? among = null)
    {
        if ((among ?? f.Names) is [var only]) return f.Why(only, metric);
        var total = f.Total(metric, among);
        if (!total.Has)
        {
            if (metric is M.NewCases or M.Known or M.OnArv && !f.HasHiv) return "chưa có HIV INFO";
            if (metric == M.Known && f.WithoutEstimate(among) is { Count: > 0 } lack) return Trim(Estimates(lack));
            // Mọi tỉnh trống vì cùng một lý do, thường là thiếu quý cuối (QĐ-T87): nêu đúng quý đó.
            var why = (among ?? f.Names).Select(p => f.Why(p, metric)).Distinct().ToList();
            return why.Count == 1 ? why[0] : among is null && t.Lacking(metric) is { Length: > 0 } gaps ? gaps : "chưa có số";
        }

        List<string> notes = [];
        if (total.Partial)
            notes.Add("cộng số các tỉnh đã có" + (among is null && t.Lacking(metric) is { Length: > 0 } names ? ": " + names : ""));
        if (total.Den is not null && total.Ratio is null) notes.Add(total.Den > 0 ? $"mẫu số dưới {Tt05RegionFigures.MinDenominator}" : "mẫu số bằng 0");
        if (total.Den > 0 && total.Num > total.Den) notes.Add("vượt 100%");
        return string.Join("; ", notes);
    }

    /// <summary>Lý do của nhiều số, gom các số cùng một lý do.</summary>
    private static string Reasons(IEnumerable<M> metrics, Func<M, string> why) =>
        string.Join("; ", metrics.Select(m => (Metric: m, Why: why(m))).Where(x => x.Why.Length > 0).GroupBy(x => x.Why)
            .Select(g => $"{string.Join(", ", g.Select(x => Names[x.Metric].Split(':')[0]))}: {g.Key}"));

    private static string Upper(string text) => text.Length == 0 ? "" : char.ToUpper(text[0], CultureInfo.InvariantCulture) + text[1..];
    private string Group(string province) => input.Groups.First(g => g.Provinces.Contains(province)).Name;
    private string Title(string text, string extra = "") => extra.Length > 0 ? $"{text} · {extra}" : text;
    private BookSheet Sheet(string name, string title, IReadOnlyList<string> head, IEnumerable<BookCell[]> rows, IReadOnlyList<double> widths, string extra = "") =>
        new(name, title, Title(subtitle, extra), head, [.. rows], widths);

    // ---- Các trang

    private BookSheet ReadFirst(IReadOnlyList<BookSheet> data)
    {
        string About(string sheet) => sheet switch
        {
            "Tổng hợp" => $"Số chính, so cùng kỳ và các tỷ lệ của {(own is not null ? "cả tỉnh" : tw ? "cả nước" : "khu vực")}",
            "Theo cơ sở" => "Kết quả điều trị ARV của từng cơ sở, khi đã nạp tệp liệt kê cơ sở",
            "Tiến độ chỉ tiêu" => "Kết quả so với chỉ tiêu năm",
            "Theo Viện" => $"Số chính và tỷ lệ của {input.Groups.Count} Viện khu vực",
            "Số theo tỉnh" => "Mỗi tỉnh một dòng",
            "Tỷ lệ theo tỉnh" => "Mỗi tỷ lệ có tử số, mẫu số, kết quả",
            "Xếp thứ tự" => "Thứ tự của các tỉnh theo 4 tỷ lệ, và tỉnh không được xếp kèm lý do",
            "Theo quý" => "Số của từng quý, dạng dòng, để lọc và làm bảng tổng hợp",
            "Số phát hiện" => "Số Cần sửa và Nên xem lại của từng tỉnh",
            "Cần rà soát" => "Phát hiện của bộ kiểm tra TT05",
            _ => "Công thức, nguồn và ngưỡng",
        };
        var where = own is not null ? "\"Ghi chú\" ở trang Tổng hợp, \"Lý do trống\" ở trang Theo cơ sở" : "\"Ghi chú\" ở trang Tổng hợp, Tỷ lệ theo tỉnh";
        List<BookCell[]> rows =
        [
            .. data.Select(s => (BookCell[])[s.Name, About(s.Name)]),
            ["Ô trống", "Chưa có số. Khác với số 0."],
            ["Thiếu quý cuối", "Số cộng dồn (PrEP) và số cuối kỳ (Methadone, đang điều trị ARV) để trống khi thiếu quý cuối của kỳ. HEAD không lấy số quý trước thay vào."],
            ["Tỷ lệ trống", $"Thiếu tử số hoặc mẫu số, hoặc mẫu số dưới {Tt05RegionFigures.MinDenominator}. Xem cột {where}."],
            ["Tỷ lệ trong ô", "Là thương của tử số và mẫu số, chưa làm tròn. Ô hiện một chữ số thập phân. Dấu * và † nằm ở định dạng nên vẫn tính và lọc được như số."],
            ["Dấu *", own is not null ? "Chưa đủ quý trong kỳ. Số chỉ cộng các quý đã có." : "Chưa đủ quý trong kỳ hoặc chưa đủ tỉnh. Số vẫn hiện nhưng tỉnh thiếu quý không được xếp thứ tự."],
            ["Dấu †", "Tỷ lệ vượt 100%." + OverNote + (own is not null ? "" : " Không xếp thứ tự.")],
            ["Quyền xem", own is not null ? "Xem đến cơ sở." : tw ? "Xem đến tỉnh. Tệp không có tên cơ sở." : "Xem đến tỉnh. Có tên cơ sở ở trang Cần rà soát khi Viện đã nạp tệp liệt kê cơ sở của tỉnh."],
        ];
        return new("Đọc trước", $"Số liệu phòng, chống HIV/AIDS · {period}", subtitle, ["Trang", "Nội dung"], rows, [24, 82]);
    }

    private BookSheet Summary()
    {
        string Target(M m) => Targets.TryGetValue(m, out var goal) ? $"Mục tiêu {goal}%" : "";
        string Compared(M m)
        {
            var c = f.Change(m);
            if (c.Ratio is not null) return own is null && c.Provinces < f.Names.Count ? $"so cùng kỳ trên {c.Provinces} tỉnh đủ số ở cả hai kỳ" : "";
            return c.Provinces > 0 ? "không so được: cùng kỳ bằng 0" : own is not null ? "không so được: chưa đủ số ở cả hai kỳ" : "không so được: chưa có tỉnh nào đủ số ở cả hai kỳ";
        }

        BookCell[] Row(M m)
        {
            var total = f.Total(m);
            var counted = Tt05RegionFigures.Counts.Contains(m);
            BookCell[] cells = counted ? [Count(total.Num, total.Partial), default, default, Moved(f.Change(m))] : [.. Three(total.Num, total.Den, total.Partial), default];
            return [Names[m], .. cells, .. own is null ? [$"{total.Full}/{total.Count}"] : (BookCell[])[], Upper(Join(Target(m), Why(m), counted ? Compared(m) : ""))];
        }

        return Sheet("Tổng hợp", "Tổng hợp", ["Chỉ số", "Số lượng hoặc tử số", "Mẫu số", "Tỷ lệ", "So cùng kỳ", .. own is null ? ["Số tỉnh có đủ số"] : (string[])[], "Ghi chú"],
            Tt05RegionFigures.Counts.Concat(AllRates).Select(Row), own is null ? [46, 16, 13, 11, 13, 13, 62] : [46, 16, 13, 11, 13, 62]) with { Note = own is null ? t.OldEstimates().Trim() : Older() };
    }

    /// <summary>Tỉnh đang dùng số ước tính của năm khác.</summary>
    private string Older() => own!.Figures.Plhiv is { } n && f.Total(M.Known).Has && n.Year != input.Now.Year
        ? $"Số người nhiễm ước tính {(n.Year is { } y ? $"là số năm {y}" : "chưa ghi năm")}, chưa có số năm {input.Now.Year}." : "";

    private BookSheet Sites(ReportProvince p)
    {
        var (rows, whole) = p.Figures.Sites();
        var last = Tt05RegionFigures.Quarters([input.Now.End]);
        string Reason(Tt05SiteRow r)
        {
            static string Partial(string name, Tt05Result x) => x.Value is not null && x.MissingQuarters.Count > 0 ? $"{name}: thiếu {Tt05RegionFigures.Quarters(x.MissingQuarters)}" : "";
            return Upper(Join(r.Arv.Value is null ? $"đang điều trị ARV: chưa có số {last}" : "", r.Started.Value is null ? "bắt đầu điều trị ARV: chưa có số" : Partial("bắt đầu điều trị ARV", r.Started),
                r.LowViral.Num is null ? "tải lượng: chưa có số" : Partial("tải lượng", r.LowViral with { Value = r.LowViral.Num }),
                r.LowViral.Num is null || Tt05RegionFigures.Ratio(r.LowViral.Num, r.LowViral.Den) is not null ? "" : r.LowViral.Den > 0 ? $"mẫu số dưới {Tt05RegionFigures.MinDenominator}" : "mẫu số bằng 0"));
        }

        BookCell[] Row(Tt05SiteRow r) => [r.Facility is { } name ? p.Site(name) : everywhere, Count(r.Arv.Value), Count(r.Started.Value, r.Started.MissingQuarters.Count > 0),
            .. Three(r.LowViral.Num, r.LowViral.Den, r.LowViral.MissingQuarters.Count > 0), Reason(r)];
        string?[] gaps = [ProvinceWord.Gap("Đang điều trị ARV", whole.Arv.Value, rows.Select(r => r.Arv.Value)), ProvinceWord.Gap("Bắt đầu điều trị ARV", whole.Started.Value, rows.Select(r => r.Started.Value))];
        return Sheet("Theo cơ sở", "Kết quả điều trị ARV theo cơ sở", ["Cơ sở", "Đang điều trị ARV", "Bắt đầu điều trị ARV", "Tải lượng dưới 1.000", "Có kết quả tải lượng", "Tỷ lệ", "Lý do trống"],
            rows.Append(whole).Select(Row), [38, 14, 14, 14, 14, 11, 46]) with
        {
            Filter = rows.Count > 0, Totals = 1,
            Note = rows.Count == 0 ? "Chưa có số từng cơ sở. Cần nạp tệp TT05 liệt kê cơ sở của tỉnh."
                : gaps.Any(g => g is not null) ? $"Dòng Toàn tỉnh lấy từ dòng tỉnh của tệp. {string.Join(". ", gaps.OfType<string>())}." : "",
        };
    }

    private BookSheet Goals(ReportProvince p)
    {
        string Note(Tt05GoalRow g) => Upper(Join(g.Target is null ? "chưa có chỉ tiêu năm" : "",
            g.Late ? $"thiếu số {Tt05RegionFigures.Quarters([input.Now.End])}"
                : g.Value is null ? g.Number - 1 == Tt05Goals.NewCases ? "cần HIV INFO" : g.Number - 1 == Tt05Goals.Insurance ? "cần báo cáo năm" : "chưa có số"
                : g.ValueYear != input.Now.Year ? $"số của năm {g.ValueYear} nên không tính tiến độ"
                : g.Missing.Count > 0 ? $"thiếu {Tt05RegionFigures.Quarters(g.Missing)} nên không tính tiến độ" : "",
            g.Number - 1 is 8 or 9 ? "chỉ tính xét nghiệm hằng năm" : ""));
        return Sheet("Tiến độ chỉ tiêu", $"Tiến độ chỉ tiêu năm {input.Now.Year}", ["Chỉ tiêu", "Chỉ tiêu năm", $"Kết quả {period}", "Tiến độ", "Ghi chú"],
            p.Figures.Goals().Select(g => (BookCell[])[g.Name, Count(g.Target), Count(g.Value, g.Missing.Count > 0), g.HasProgress ? BookCell.Of(g.Value / g.Target, Rate) : default, Note(g)]),
            [42, 14, 16, 11, 56]) with { Note = p.Figures.InsuredTooHigh ? $"Cần xem lại số có thẻ BHYT năm {p.Figures.AnnualYear} vì cao hơn số đang điều trị ARV cuối năm đó." : "" };
    }

    private BookSheet Institutes()
    {
        M[] metrics = [.. Tt05RegionFigures.Counts, .. AllRates];
        BookCell Cell(M m, IReadOnlyList<string> among) => f.Total(m, among) is var x && Tt05RegionFigures.Counts.Contains(m) ? Count(x.Num, x.Partial) : Ratio(x.Num, x.Den, x.Partial);
        return Sheet("Theo Viện", "Kết quả theo Viện khu vực", ["Viện khu vực", "Số tỉnh", .. metrics.Select(m => Names[m]), "Ghi chú"],
            input.Groups.Append(new(everywhere, f.Names)).Select(g => (BookCell[])[g.Name, Count(g.Provinces.Count), .. metrics.Select(m => Cell(m, g.Provinces)),
                Reasons(metrics.Where(m => !Cell(m, g.Provinces).Has), m => Why(m, g.Provinces))]),
            [28, 9, .. metrics.Select(_ => 13.0), 46]) with { Totals = 1 };
    }

    private string[] Place => tw ? ["Tỉnh, thành phố", "Viện khu vực"] : ["Tỉnh, thành phố"];
    private double[] PlaceWidths => tw ? [20, 24] : [20];
    private BookCell[] At(string province) => tw ? [province, Group(province)] : [province];
    private BookCell[] AtAll => tw ? [everywhere, default] : [everywhere];

    private BookSheet Counts() => Sheet("Số theo tỉnh", "Số người và số lượt theo tỉnh", [.. Place, .. Tt05RegionFigures.Counts.Select(m => Names[m]), "Số chưa có"],
        f.Names.Select(p => (BookCell[])[.. At(p), .. Tt05RegionFigures.Counts.Select(m => Count(f.At(p, m).Num, f.At(p, m).Partial)), Upper(Reasons(Tt05RegionFigures.Counts, m => f.Why(p, m)))])
            .Append([.. AtAll, .. Tt05RegionFigures.Counts.Select(m => Count(f.Total(m).Num, f.Total(m).Partial)), default]),
        [.. PlaceWidths, 14, 14, 14, 14, 14, 14, 50]) with { Filter = true, Totals = 1, Fixed = Place.Length };

    private BookSheet Ratios() => Sheet("Tỷ lệ theo tỉnh", "Tỷ lệ theo tỉnh", [.. Place, .. AllRates.SelectMany(m => new[] { Names[m] + " · tử số", "mẫu số", "tỷ lệ" }), "Ghi chú"],
        f.Names.Select(p => (BookCell[])[.. At(p), .. AllRates.SelectMany(m => f.At(p, m) is var c ? Three(c.Num, c.Den, c.Partial) : []), Upper(Reasons(AllRates, m => f.Why(p, m)))])
            .Append([.. AtAll, .. AllRates.SelectMany(m => f.Total(m) is var x ? Three(x.Num, x.Den, x.Partial) : []), Upper(Reasons(AllRates.Where(m => f.Total(m).Ratio is null), m => Why(m)))]),
        [.. PlaceWidths, .. AllRates.SelectMany(_ => new double[] { 13, 10, 9 }), 60], "(*) chưa đủ quý hoặc chưa đủ tỉnh · (†) vượt 100%") with { Filter = true, Totals = 1, Fixed = Place.Length };

    private BookSheet Ranks()
    {
        IEnumerable<BookCell[]> Rows(Tt05RegionRanking r)
        {
            var total = f.Total(r.Metric);
            BookCell[] Tail(string why) => [Ratio(total.Num, total.Den, total.Partial), BookCell.Of(r.Goal / 100.0, "0%"), why];
            return r.Rows.Select(x => (BookCell[])[Names[r.Metric], Count(x.Order), x.Province, Count(x.Num), Count(x.Den), BookCell.Of(x.Ratio, Rate), .. Tail("")])
                .Concat(r.Skipped.Select(s => (BookCell[])[Names[r.Metric], default, s.Province, .. Three(s.Cell.Num, s.Cell.Den, s.Cell.Partial), .. Tail(Upper(s.Reason))]));
        }

        return Sheet("Xếp thứ tự", "Thứ tự các tỉnh theo từng tỷ lệ", ["Tỷ lệ", "Thứ tự", "Tỉnh, thành phố", "Tử số", "Mẫu số", "Kết quả", everywhere, "Mục tiêu", "Lý do không xếp"],
            f.Rankings.SelectMany(Rows), [42, 9, 20, 11, 11, 11, 13, 10, 34], "Dùng bộ lọc cột A để chọn tỷ lệ · Hai tỉnh bằng nhau thì theo thứ tự danh mục tỉnh") with { Filter = true, Fixed = 0 };
    }

    private BookSheet Quarters()
    {
        var quarters = f.SinceLastYear;
        return Sheet("Theo quý", "Số theo quý", ["Tỉnh, thành phố", "Chỉ số", .. quarters.Select(q => $"Quý {q.Quarter}/{q.Year}")],
            from p in f.Names from s in Tt05RegionFigures.QuarterSeries select (BookCell[])[p, s.Name, .. quarters.Select(q => Count(f.InQuarter(p, s, q)))],
            [20, 34, .. quarters.Select(_ => 12.0)], "Số của riêng từng quý, ô trống là chưa có số") with { Filter = true, Fixed = 2 };
    }

    /// <summary>Ngưỡng đã lưu bị hỏng và ngưỡng đã chỉnh; mọi ngưỡng đều mặc định thì rỗng.</summary>
    private string Limits => string.Join(" ", input.RuleProblems.Append(t.Limits() is { Count: > 0 } changed
        ? $"Tính theo ngưỡng đã chỉnh, khác mặc định: {string.Join("; ", changed.Select(c => $"{c.Rule} {Lower(c.Limit)} (mặc định {c.Default}{(c.Note.Contains(';', StringComparison.Ordinal) ? "; đang tắt hiển thị nên không đếm" : "")})"))}. Có thể khác tệp lập trên máy dùng mức mặc định." : "")).Trim();

    private BookSheet IssueCounts()
    {
        string Note(string p) => Tt05RegionFigures.Quarters(input.Now.Quarters.Where(q => !f.HasQuarter(p, q))) is var missing && input.Now.Quarters.All(q => f.HasQuarter(p, q)) ? ""
            : f.Checked(p) ? $"Chưa kiểm tra {missing} vì chưa có tệp" : "Chưa có tệp TT05 của kỳ này nên chưa kiểm tra";
        var counts = f.Issues.OrderBy(i => f.Checked(i.Province) ? 0 : 1).ThenByDescending(i => i.Fix).ThenByDescending(i => i.Review).ToList();
        var any = counts.Any(i => f.Checked(i.Province));
        return Sheet("Số phát hiện", "Số phát hiện theo tỉnh", ["Tỉnh, thành phố", "Cần sửa", "Nên xem lại", "Ghi chú"],
            counts.Select(i => (BookCell[])[i.Province, Count(f.Checked(i.Province) ? i.Fix : null), Count(f.Checked(i.Province) ? i.Review : null), Note(i.Province)])
                .Append([everywhere, Count(any ? counts.Sum(i => i.Fix) : null), Count(any ? counts.Sum(i => i.Review) : null), default]),
            [24, 12, 14, 50], "Xếp theo Cần sửa, rồi Nên xem lại · Đếm trên số của cả tỉnh") with { Filter = true, Totals = 1, Note = Limits };
    }

    private BookSheet Issues()
    {
        BookCell[] Row(string province, Tt05Issue i)
        {
            var rule = input.Rules.Rule(i.Code)!;
            var limit = rule.Threshold is null ? "" : rule.Limit + (rule.ThresholdChanged ? $" (đã chỉnh, khác mặc định {rule.DefaultLimit})" : "");
            return [province, .. tw ? [] : (BookCell[])[i.Unit is { } u ? own?.Site(u) ?? u : "Số cả tỉnh"], i.Fix ? "Cần sửa" : "Nên xem lại", Upper(Tt05RegionFigures.Quarters([i.Period])),
                i.Sheet == "*" ? "Mọi bảng" : i.Sheet, i.Code, Plain(i), limit, rule.Explanation.Action];
        }

        var rows = f.AllIssues(facilities: !tw);
        return Sheet("Cần rà soát", "Số liệu cần rà soát", ["Tỉnh, thành phố", .. tw ? [] : (string[])["Cơ sở"], "Mức", "Kỳ", "Bảng TT05", "Mã quy tắc", "Phát hiện", "Ngưỡng đang dùng", "Cách xử lý"],
            rows.Select(x => Row(x.Province, x.Issue)), [20, .. tw ? [] : (double[])[30], 14, 14, 11, 11, 42, 18, 60]) with
        {
            Filter = true,
            Note = Join(rows.Count > 0 ? "" : f.HasQuarterly ? "Bộ kiểm tra không thấy phát hiện nào trong kỳ báo cáo." : "Chưa có tệp TT05 của kỳ này nên chưa kiểm tra được.", Limits).Replace(".; ", ". ", StringComparison.Ordinal),
        };
    }

    private BookSheet Method()
    {
        var limits = t.Limits();
        IEnumerable<BookCell[]> rows =
        [
            .. Methods.Select(m => (BookCell[])[m[0], m[1], m[2]]),
            .. own is null ? [["Tỷ lệ gộp nhiều tỉnh", "Tổng tử số chia tổng mẫu số của các tỉnh có đủ hai số, không phải trung bình các tỉnh", default]] : (BookCell[][])[],
            ["So cùng kỳ", own is null ? "Chỉ tính trên các tỉnh đủ số ở cả hai kỳ: (kỳ này trừ cùng kỳ năm trước) chia cùng kỳ năm trước" : "(Kỳ này trừ cùng kỳ năm trước) chia cùng kỳ năm trước, khi đủ số ở cả hai kỳ", default],
            .. own is null ? (BookCell[][])[] : [["Tiến độ chỉ tiêu", "Kết quả chia chỉ tiêu năm. Chỉ tính khi kết quả đủ các quý và cùng năm với chỉ tiêu", "TT05; HIV INFO; báo cáo năm; chỉ tiêu do đơn vị nhập"]],
            .. input.RuleProblems.Select(x => (BookCell[])["Ngưỡng kiểm tra", x, "Cài đặt của máy này"]),
            .. limits.Count == 0 ? [["Ngưỡng kiểm tra", "Tất cả đang ở mức mặc định", "Cài đặt của máy này"]]
                : limits.Select(l => (BookCell[])["Ngưỡng kiểm tra", $"{l.Rule}: {Lower(l.Limit)}, mặc định {l.Default}; {l.Note}", "Cài đặt của máy này"]),
        ];
        return Sheet("Cách tính", "Cách tính", ["Tỷ lệ", "Cách tính", "Nguồn"], rows, [34, 80, 34]);
    }
}
