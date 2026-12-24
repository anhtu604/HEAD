using System.Globalization;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Nd30;

namespace Head.Export.Tt05;

/// <summary>Thể thức và cách gọi địa bàn của báo cáo Viện hoặc Trung ương.</summary>
/// <param name="Area">"khu vực miền Bắc", "toàn quốc".</param>
/// <param name="HivReason">Vì sao chưa dùng được HIV INFO, ví dụ "Chưa nạp tệp HIV INFO"; có số thì null.</param>
/// <param name="Banner">Dòng ghi dưới tiêu đề của bản dùng dữ liệu giả.</param>
public sealed record RegionHeading(bool Central, string[] Unit, string Number, string Place, string Signer, string Area, string? HivReason = null, string? Banner = null)
{
    public static RegionHeading Of(Institute? institute)
    {
        if (institute is null) return new(true, ["CỤC PHÒNG BỆNH"], "Số:       /BC-PB", "Hà Nội", "CỤC TRƯỞNG", "toàn quốc");
        // Chỉ biết ký hiệu văn bản của Viện Vệ sinh dịch tễ Trung ương; Viện khác để trống cho người dùng điền.
        return institute.Id switch
        {
            "NIHE" => new(false, ["VIỆN VỆ SINH DỊCH TỄ", "TRUNG ƯƠNG"], "Số:       /BC-VSDTTƯ", "Hà Nội", "VIỆN TRƯỞNG", "khu vực miền Bắc"),
            "IPNT" => new(false, ["VIỆN PASTEUR NHA TRANG"], "Số:       /BC-…", "Khánh Hòa", "VIỆN TRƯỞNG", "khu vực Nam Trung Bộ"),
            "TIHE" => new(false, ["VIỆN VỆ SINH DỊCH TỄ", "TÂY NGUYÊN"], "Số:       /BC-…", "Đắk Lắk", "VIỆN TRƯỞNG", "khu vực Tây Nguyên"),
            "IPHCM" => new(false, ["VIỆN PASTEUR", "TP. HỒ CHÍ MINH"], "Số:       /BC-…", "TP. Hồ Chí Minh", "VIỆN TRƯỞNG", "khu vực miền Nam"),
            _ => new(false, [institute.Name.ToUpperInvariant()], "Số:       /BC-…", "……", "VIỆN TRƯỞNG", "khu vực " + institute.RegionLabel),
        };
    }
}

/// <summary>
/// Báo cáo Word công tác phòng, chống HIV/AIDS của Viện và Trung ương (4a). Mọi số, điều kiện và thứ tự xếp lấy từ
/// <see cref="Tt05RegionFigures"/>; ở đây chỉ trình bày.
/// </summary>
public sealed class RegionReport
{
    private const string None = "Chưa có số";
    private const int FacilityRows = 10;
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    private static readonly Dictionary<Tt05RegionMetric, string> CountNames = new()
    {
        [Tt05RegionMetric.NewCases] = "Người mới phát hiện HIV", [Tt05RegionMetric.Tests] = "Lượt xét nghiệm HIV",
        [Tt05RegionMetric.Methadone] = "Người đang điều trị Methadone", [Tt05RegionMetric.PrepEver] = "Người dùng PrEP ít nhất một lần",
        [Tt05RegionMetric.ArvStart] = "Người bắt đầu điều trị ARV", [Tt05RegionMetric.Arv] = "Người đang điều trị ARV",
    };

    private static readonly string[] GoalNames = ["Biết tình trạng nhiễm HIV", "Đang điều trị ARV", "Tải lượng dưới 1.000 bản sao/ml"];
    private static readonly string[] RateNames = ["95 thứ hai", "Tải lượng < 1.000", "Độ phủ tải lượng", "Mới ARV điều trị lao tiềm ẩn", "Trẻ được dự phòng ARV", "Còn dùng PrEP cuối kỳ"];

    private static readonly Dictionary<Tt05RegionMetric, string> RankNames = new()
    {
        [Tt05RegionMetric.OnArv] = "95 thứ hai: đang điều trị ARV trên số còn sống", [Tt05RegionMetric.LowViral] = "Tải lượng dưới 1.000 bản sao/ml",
        [Tt05RegionMetric.LatentTb] = "Mới ARV được điều trị lao tiềm ẩn", [Tt05RegionMetric.PrepKept] = "Còn dùng PrEP cuối kỳ",
    };

    private readonly Tt05RegionInput input;
    private readonly Tt05RegionFigures f;
    private readonly RegionHeading h;
    private readonly ProvinceWord d = new();
    private readonly string Period, LastQuarter, Where, Source, HivNeed;
    private readonly int All;
    private readonly bool tw;

    public RegionReport(Tt05RegionInput input, RegionHeading heading) : this(input, heading, new(input)) { }

    public RegionReport(Tt05RegionInput input, RegionHeading heading, Tt05RegionFigures figures)
    {
        (this.input, h, f) = (input, heading, figures);
        (tw, All) = (h.Central, f.Names.Count);
        Period = ProvinceReport.PeriodName(input.Now);
        LastQuarter = $"quý {Tt05RegionFigures.Roman(input.Now.To)}";
        Where = tw ? "toàn quốc" : "khu vực";
        Source = $"Nguồn TT05 quý, đến {QuarterEnd}.";
        HivNeed = $"tệp HIV INFO đến hết {LastQuarter}/{input.Now.Year}";
    }

    private string Everywhere => tw ? "Toàn quốc" : "Toàn khu vực";
    private string QuarterEnd => $"14/{3 * input.Now.To:00}/{input.Now.Year}";
    private static string N(double? n) => n?.ToString("N0", Vi) ?? "";

    /// <summary>Dấu ghi sau số: (*) khi chưa cộng đủ, (†) khi tỷ lệ vượt 100%.</summary>
    private static string Mark(double? num, double? den, bool partial) => (partial ? "*" : "") + (den is not null && num > den ? "†" : "");

    /// <summary>Số lượng; tỷ lệ; hoặc tử số/mẫu số khi mẫu số nhỏ.</summary>
    private static string Show(double? num, double? den, bool rate, bool partial)
    {
        if (num is null) return "";
        if (!rate) return N(num) + (partial ? "*" : "");
        if (den is not > 0) return "";
        return (den < Tt05RegionFigures.MinDenominator ? $"{N(num)}/{N(den)}" : ProvinceWord.Percent(num, den)) + Mark(num, den, partial);
    }

    private static string Show(Tt05RegionCell c) => Show(c.Num, c.Den, c.Den is not null, c.Partial);
    private static string Show(Tt05RegionTotal t) => Show(t.Num, t.Den, t.Den is not null, t.Partial);
    private string Origin => !f.HasQuarterly ? "Nguồn: HIV INFO." : f.HasHiv ? "Nguồn: TT05 quý; HIV INFO cho số mới phát hiện." : "Nguồn: TT05 quý.";
    private string Full(Tt05RegionTotal t) => $"{t.Full}/{t.Count}";
    private static ChartSeries S(string name, IEnumerable<double> values) => new(name, null, [.. values]);

    // ---- Câu ghi chú

    /// <summary>"thiếu Cao Bằng (quý II/2026); …". Nhiều tỉnh thì gom theo cùng quý thiếu, vẫn nêu đủ tên.</summary>
    private string Lacking(params Tt05RegionMetric[] metrics)
    {
        var gaps = f.Gaps(metrics);
        var parts = new List<string>();
        void Add(Func<Tt05RegionGap, IReadOnlyList<Tt05Period>> which, string single, string many)
        {
            var some = gaps.Where(g => which(g).Count > 0).ToList();
            if (some.Count is > 0 and <= 6) parts.Add(single + string.Join("; ", some.Select(g => $"{g.Province} ({Tt05RegionFigures.Quarters(which(g))})")));
            else if (some.Count > 0)
                parts.Add(many + string.Join("; ", some.GroupBy(g => Tt05RegionFigures.Quarters(which(g))).Select(g => $"{g.Key} của {(g.Count() == All ? $"cả {All} tỉnh" : string.Join(", ", g.Select(x => x.Province)))}")));
        }

        Add(g => g.Quarters, "thiếu ", "thiếu ");
        Add(g => g.Cells, "có ô trống trong tệp của ", "có ô trống ở ");
        if (f.HasHiv && f.WithoutHiv.Count > 0 && metrics.Any(m => m is Tt05RegionMetric.NewCases or Tt05RegionMetric.OnArv or Tt05RegionMetric.Known))
            parts.Add("HIV INFO chưa có ca của " + string.Join(", ", f.WithoutHiv));
        return string.Join("; ", parts);
    }

    private string Star(string text, params Tt05RegionMetric[] metrics) =>
        metrics.Any(m => f.Total(m).Partial) && Lacking(metrics) is { Length: > 0 } names ? $" {text}{names}." : "";

    private string Compared()
    {
        var changes = Tt05RegionFigures.Counts.Select(m => (Name: CountNames[m], f.Change(m).Provinces)).Where(c => c.Provinces > 0).ToList();
        if (changes.Count == 0) return " Cột \"So cùng kỳ\" để trống vì chưa có tỉnh nào đủ số ở cả hai kỳ.";
        if (changes.Select(c => c.Provinces).Distinct().Count() == 1) return $" Cột \"So cùng kỳ\" chỉ tính trên {changes[0].Provinces} tỉnh đủ số ở cả hai kỳ.";
        return " Cột \"So cùng kỳ\" chỉ tính trên các tỉnh đủ số ở cả hai kỳ: "
            + string.Join("; ", changes.GroupBy(c => c.Provinces).Select(g => $"{g.Key} tỉnh với {string.Join(", ", g.Select(c => Lower(c.Name)))}")) + ".";
    }

    private static string Lower(string text) => char.ToLower(text[0], Vi) + text[1..];

    /// <summary>Tỉnh không được xếp, kèm kết quả nếu tính được và lý do.</summary>
    private static string Skipped(Tt05RegionRanking r)
    {
        static string Name(Tt05RankSkip s) => Show(s.Cell) is { Length: > 0 } v ? $"{s.Province} {v}" : s.Province;
        return r.Skipped.Count <= 6 ? string.Join("; ", r.Skipped.Select(s => $"{Name(s)} ({s.Reason})"))
            : string.Join("; ", r.Skipped.GroupBy(s => s.Reason).Select(g => $"{string.Join(", ", g.Select(Name))} ({g.Key})"));
    }

    private const string OverNote = " TT05 đếm người theo nơi điều trị, HIV INFO đếm theo nơi cư trú. Tỉnh điều trị cho nhiều người cư trú nơi khác thì tỷ lệ có thể vượt 100%.";
    private static bool Over(Tt05RegionRanking r) => r.Metric == Tt05RegionMetric.OnArv && r.Skipped.Any(s => s.Cell.Num > s.Cell.Den);

    private static string Ties(Tt05RegionRanking r) => string.Concat(r.TiesAtCut.Select(t =>
        $" {string.Join(" và ", t.Select(x => x.Province))} có tỷ lệ bằng nhau, xếp theo thứ tự tỉnh ở mục III."));

    // ---- Các mục

    public byte[] Render(double createdUtcMs)
    {
        d.Header("BỘ Y TẾ", h.Unit, h.Number, h.Place, input.Cut.Year, $"Công tác phòng, chống HIV/AIDS {h.Area} · {Period}");
        if (h.Banner is { } banner) d.Note(banner);
        Summary();
        Targets();
        d.Turn();
        ByProvince();
        d.Turn();
        Rankings();
        Review();
        Method();
        return d.Build($"Báo cáo HIV/AIDS {h.Area} · {Period}", createdUtcMs);
    }

    private void Summary()
    {
        d.Part("I. Tóm tắt");
        var dates = new[] { f.HasQuarterly ? $"Số TT05 tính đến {QuarterEnd}" : "", f.HasHiv ? $"{(f.HasQuarterly ? "số" : "Số")} HIV INFO tính đến {input.Cut:dd/MM/yyyy}" : "" };
        d.Text($"Báo cáo gộp số liệu của {All} tỉnh, thành phố{(tw && input.Groups.Count > 0 ? $", chia theo {input.Groups.Count} Viện khu vực" : "")}. {string.Join(", ", dates.Where(t => t.Length > 0))}.");
        if (!f.HasHiv)
            d.Text($"{h.HivReason ?? "Chưa nạp tệp HIV INFO"}. Báo cáo để trống số mới phát hiện, mục tiêu 95 thứ nhất, mục tiêu 95 thứ hai và phần xếp thứ tự theo mục tiêu 95 thứ hai. "
                + $"Cần nạp tệp HIV INFO của {(tw ? "toàn quốc" : $"cả {All} tỉnh")} đến hết {LastQuarter}/{input.Now.Year}. Riêng mục tiêu 95 thứ nhất cần thêm số người nhiễm ước tính của từng tỉnh.");
        if (!f.HasQuarterly)
            d.Text($"Chưa có tệp TT05 quý nào trong {Period}. Báo cáo để trống xét nghiệm, Methadone, PrEP, điều trị ARV, mục tiêu 95 thứ hai, thứ ba và phần xếp thứ tự.");

        d.Grid($"Số liệu chính {Where}", $"{Origin}{Star("(*) Chưa gồm đủ các tỉnh: ", [.. Tt05RegionFigures.Counts])}{Compared()}",
            [42, 20, 20, 18], ["Chỉ số", char.ToUpper(Period[0], Vi) + Period[1..], $"So cùng kỳ {input.Now.Year - 1}", "Số tỉnh có đủ số"], Tt05RegionFigures.Counts.Select(m =>
            {
                var t = f.Total(m);
                return new[] { CountNames[m], t.Has ? Show(t) : None, Signed(f.Change(m).Percent, "%"), Full(t) };
            }), look: new(Pad: 40));

        var dx = f.Total(Tt05RegionMetric.NewCases);
        var arv = f.Total(Tt05RegionMetric.Arv);
        var say = (dx.Has ? $"Trong {Period}, {Where} ghi nhận {N(dx.Num)} người mới phát hiện HIV{(dx.Partial ? $" tại {dx.Used} tỉnh có số" : "")}. " : "")
            + (arv.Has ? $"Có {N(arv.Num)} người đang điều trị ARV{(arv.Partial ? $" tại {arv.Used} tỉnh đã có báo cáo {LastQuarter}" : "")}." : "");
        if (say.Length > 0) d.Comment(say.Trim());
        else d.Space();

        if (!tw)
        {
            ArvLine();
            return;
        }

        Tt05RegionMetric[] shown = [Tt05RegionMetric.NewCases, Tt05RegionMetric.Tests, Tt05RegionMetric.Methadone, Tt05RegionMetric.PrepEver, Tt05RegionMetric.Arv];
        d.Grid("Số liệu chính theo Viện khu vực", "(*) Viện có tỉnh chưa đủ số, xem ghi chú Bảng 1. Ô trống: chưa có số.", [30, 9, 12, 14, 13, 11, 12],
            ["Viện khu vực", "Số tỉnh", "Mới phát hiện", "Lượt xét nghiệm", "Đang Methadone", "Dùng PrEP", "Đang ARV"],
            Groups().Select(g => (string[])[g.Name, $"{g.Provinces.Count}", .. shown.Select(m => Show(f.Total(m, g.Provinces)))]), look: new(Total: Everywhere, Pad: 40));
    }

    /// <summary>Các Viện rồi đến dòng cả nước.</summary>
    private IEnumerable<Tt05RegionGroup> Groups() => input.Groups.Append(new(Everywhere, f.Names));

    private static string Signed(decimal? x, string unit) => x is not { } v ? "" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.Abs(v).ToString("N1", Vi) + unit;
    private static string Label(Tt05Period q) => $"Q{q.Quarter}/{q.Year}";

    private void ArvLine() => Lines($"Người đang điều trị ARV qua các quý, {Where}", tw ? 3.9 : 5.1, ("Đang điều trị ARV", "4.65"));

    private void Lines(string title, double cm, params (string Name, string Column)[] series)
    {
        var (quarters, values, count) = f.FiveQuarters([.. series.Select(s => s.Column)]);
        var span = $"{Label(quarters[0])} đến {Label(quarters[^1])}";
        if (count == 0)
        {
            d.H(title);
            d.Box($"Chưa vẽ được. Biểu đồ cần ít nhất một tỉnh có đủ 5 quý từ {span}.");
            return;
        }

        d.Chart(title, $"{Source} {(count < All ? $"Chỉ cộng {count}/{All} tỉnh có đủ cả 5 quý, để các quý so được với nhau." : $"Đủ {All} tỉnh ở cả 5 quý.")}",
            series.Length > 1 ? "lines" : "line", [.. quarters.Select(Label)], [.. series.Select((s, i) => S(s.Name, values[i]))], cm: cm);
    }

    private void Targets()
    {
        d.Page("II. Mục tiêu 95 – 95 – 95");
        var goals = Tt05RegionFigures.Goals.Select(m => f.Total(m)).ToList();
        var lack = f.HasHiv ? f.WithoutEstimate() : [];
        var note = "Mẫu số lần lượt là số người nhiễm ước tính, số người còn sống (HIV INFO), số xét nghiệm tải lượng có kết quả. Thiếu số ước tính của một tỉnh thì để trống mục tiêu thứ nhất.";
        if (lack.Count > 0) note += " " + Estimates(lack);
        note += Star("(*) Cộng số các tỉnh đã có: ", [.. Tt05RegionFigures.Goals.Where((_, i) => goals[i].Has)]);
        if (!f.HasHiv) note += " Hai mục tiêu đầu cần tệp HIV INFO.";
        if (OldEstimates() is { Length: > 0 } old) note += old;
        d.Grid($"Kết quả thực hiện mục tiêu 95 – 95 – 95 {Where}", note, [33, 13, 13, 12, 17, 12],
            ["Mục tiêu", "Tử số", "Mẫu số", "Kết quả", "So với 95% (điểm %)", "Số tỉnh có đủ số"], goals.Select((g, i) => (string[])
                [GoalNames[i], g.Den > 0 ? N(g.Num) : "", g.Den > 0 ? N(g.Den) : "", g.Den > 0 ? Show(g) : None, Signed(Tt05Round.Points(g.Num, g.Den, 95, 100), ""), Full(g)]), look: new(Pad: 40));

        var usable = goals.Select(g => g.Den >= Tt05RegionFigures.MinDenominator).ToList();
        d.Chart($"Ba mục tiêu 95 {Where}, {Period}", "", "bar", [.. GoalNames.Select((n, i) => usable[i] ? n : n + " (chưa có số)")],
            [S("Kết quả", goals.Select((g, i) => usable[i] ? g.Num!.Value / g.Den!.Value : double.NaN))], true, tw ? 3.4 : 4.1,
            marks: [new(0.95, "Mục tiêu 95%", true)], suffixes: [.. goals.Select(g => Mark(g.Num, g.Den, g.Partial))]);

        if (tw)
        {
            d.Grid("Ba mục tiêu 95 theo Viện khu vực", "Tỷ lệ của mỗi Viện là tổng tử số chia tổng mẫu số của các tỉnh, không phải trung bình các tỉnh. (*) Viện có tỉnh chưa đủ số.",
                [34, 22, 22, 22], ["Viện khu vực", .. GoalNames], Groups().Select(g => (string[])[g.Name, .. Tt05RegionFigures.Goals.Select(m => Show(f.Total(m, g.Provinces)))]),
                look: new(Total: Everywhere, Pad: 40));
            ArvLine();
        }
        else Lines("Người đang điều trị Methadone và dùng PrEP cuối quý", 6.2, ("Đang điều trị Methadone", "3.3"), ("Đang dùng PrEP", "8.15"));

        var has = goals.Select((g, i) => (Order: i switch { 0 => "thứ nhất", 1 => "thứ hai", _ => "thứ ba" }, Text: g.Den > 0 ? Show(g) : "")).Where(g => g.Text.Length > 0).ToList();
        if (has.Count == 0) d.Space();
        else
            d.Comment(has.Count == 3 ? $"Kết quả ba mục tiêu lần lượt là {string.Join(", ", has.Select(g => g.Text))}."
                : $"Kết quả mục tiêu {string.Join(", ", has.Select(g => $"{g.Order} là {g.Text}"))}.");
    }

    private static string Estimates(IReadOnlyList<(string Province, bool Conflict)> lack)
    {
        string Names(bool conflict) => string.Join(", ", lack.Where(p => p.Conflict == conflict).Select(p => p.Province));
        return string.Join(" ", new[]
        {
            Names(false) is { Length: > 0 } none ? $"Chưa có số ước tính của {none}." : "",
            Names(true) is { Length: > 0 } two ? $"Số ước tính của {two} đang có hai số khác nhau, cần chọn một số." : "",
        }.Where(t => t.Length > 0));
    }

    /// <summary>Tỉnh chưa có số ước tính của năm báo cáo, đang dùng số năm khác.</summary>
    private string OldEstimates()
    {
        if (!f.Total(Tt05RegionMetric.Known).Has) return "";
        var other = f.Names.Select(p => (Province: p, f.Estimates[p].Number!.Year)).Where(e => e.Year != input.Now.Year).GroupBy(e => e.Year).OrderByDescending(g => g.Key ?? 0).ToList();
        return other.Count == 0 ? "" : $" Số ước tính không phải của năm {input.Now.Year}: "
            + string.Join("; ", other.Select(g => $"{(g.Count() == All ? $"cả {All} tỉnh" : string.Join(", ", g.Select(e => e.Province)))} {(g.Key is { } y ? $"dùng số năm {y}" : "chưa ghi năm")}")) + ".";
    }

    private void ByProvince()
    {
        d.Part("III. Kết quả theo tỉnh");
        var look = tw ? new GridLook(16, 5, 16, Everywhere, false) : new GridLook(21, 34, 20, Everywhere, false);
        IEnumerable<string[]> Rows(IReadOnlyList<Tt05RegionMetric> metrics)
        {
            string[] Row(string p) => [p, .. metrics.Select(m => Show(f.At(p, m)))];
            var rows = input.Groups.Count > 0 ? input.Groups.SelectMany(g => g.Provinces.Select(Row).Prepend([g.Name])) : f.Names.Select(Row);
            return rows.Append([Everywhere, .. metrics.Select(m => Show(f.Total(m)))]);
        }

        d.Grid($"Số người và số lượt theo tỉnh, {Period}", $"{Origin}{Star("(*) Chưa đủ số: ", [.. Tt05RegionFigures.Counts])} "
            + "Ô trống: chưa có số, cần tệp TT05 của quý đó." + (f.HasHiv ? "" : " Cột Mới phát hiện HIV cần tệp HIV INFO."), [22, 13, 13, 13, 13, 13, 13],
            ["Tỉnh, thành phố", "Mới phát hiện HIV", "Lượt xét nghiệm HIV", "Đang Methadone", "Dùng PrEP ít nhất một lần", "Bắt đầu ARV", "Đang ARV"], Rows(Tt05RegionFigures.Counts), look: look);
        d.Break();
        d.Grid($"Tỷ lệ chính theo tỉnh, {Period}", $"(*) Tỷ lệ cộng từ đầu năm mà tỉnh còn thiếu quý; dòng {Everywhere} có tỉnh chưa đủ số."
            + (f.HasHiv ? " (†)" + OverNote : " Cột 95 thứ hai cần tệp HIV INFO.")
            + $" Mẫu số dưới {Tt05RegionFigures.MinDenominator} thì ghi tử số/mẫu số, không tính tỷ lệ. Độ phủ tải lượng cần đủ 4 quý liên tiếp. Cách tính từng tỷ lệ ở Phụ lục. Tỷ lệ chung là tổng tử số chia tổng mẫu số.",
            [22, 13, 13, 13, 13, 13, 13], ["Tỉnh, thành phố", .. RateNames], Rows(Tt05RegionFigures.Rates), look: look);
    }

    private void Rankings()
    {
        d.Part("IV. Xếp thứ tự giữa các tỉnh");
        var rules = $"Tỷ lệ cộng từ đầu năm chỉ xếp tỉnh có đủ các quý trong kỳ. Tỷ lệ cuối kỳ (95 thứ hai, còn dùng PrEP) xếp khi có số {LastQuarter}. "
            + $"Không xếp tỉnh có mẫu số dưới {Tt05RegionFigures.MinDenominator} hoặc tỷ lệ vượt 100%.";
        var few = f.Rankings.Any(r => r.Rows.Count is > 0 and < 10) ? " Tỷ lệ xếp được dưới 10 tỉnh thì chia đôi danh sách, để không tỉnh nào nằm ở cả hai cột." : "";
        const string only = "Thứ tự chỉ để so số, chưa giải thích nguyên nhân.";
        d.Text(tw ? $"Mỗi bảng nêu 5 tỉnh cao nhất và 5 tỉnh thấp nhất.{few} {rules} Danh sách đủ {All} tỉnh nằm trong tệp Excel. {only}"
            : $"Các tỉnh xếp theo kết quả từ cao xuống thấp. {rules} Tên và lý do ghi dưới biểu đồ. {only}");
        foreach (var r in f.Rankings)
        {
            var title = $"{RankNames[r.Metric]}, {Period}";
            var total = f.Total(r.Metric);
            var skipped = Skipped(r);
            var over = Over(r) ? OverNote : "";
            if (r.Rows.Count == 0)
            {
                d.H(title);
                d.Box(r.Metric == Tt05RegionMetric.OnArv && !f.HasHiv ? $"{None}. Cần nạp {HivNeed} để có số người còn sống của từng tỉnh."
                    : !f.HasQuarterly ? $"{None}. Cần nạp tệp TT05 quý của {Period}." : $"Chưa có tỉnh nào đủ điều kiện xếp: {skipped}.");
                continue;
            }

            if (tw)
            {
                var (high, low) = (r.Highest, r.Lowest);
                string[] Side(IReadOnlyList<Tt05RankRow> rows, int i) => i < rows.Count ? [$"{rows[i].Order}", rows[i].Province, ProvinceWord.Percent(rows[i].Num, rows[i].Den)] : ["", "", ""];
                d.Grid(title, $"Toàn quốc {Show(total)}{(r.Goal is { } g ? $", mục tiêu {g}%" : "")}. Xếp {r.Rows.Count}/{All} tỉnh{(skipped.Length > 0 ? $"; không xếp {skipped}" : "")}.{over}{Ties(r)}",
                    [10, 26, 14, 10, 26, 14], ["Thứ tự", $"{high.Count} tỉnh cao nhất", "Kết quả", "Thứ tự", low.Count > 0 ? $"{low.Count} tỉnh thấp nhất" : "Tỉnh thấp nhất", "Kết quả"],
                    high.Select((_, i) => (string[])[.. Side(high, i), .. Side(low, i)]), look: new(20, 26, 19));
                continue;
            }

            List<ChartMark> marks = [];
            if (total.Den > 0) marks.Add(new(total.Num!.Value / total.Den.Value, $"Khu vực {Show(total)}", false));
            if (r.Goal is { } goal) marks.Add(new(goal / 100.0, $"Mục tiêu {goal}%", true));
            d.Chart(title, (skipped.Length > 0 ? $"Không xếp: {skipped}." : $"Xếp đủ {All} tỉnh.") + over, "bar", [.. r.Rows.Select(x => x.Province)],
                [S("Kết quả", r.Rows.Select(x => x.Num / x.Den))], true, Math.Max(2.6, 0.9 + (0.47 * r.Rows.Count)), marks: marks);
        }
    }

    private void Review()
    {
        d.Page("V. Số liệu cần rà soát");
        if (!f.HasQuarterly) d.Text($"Chưa có tệp TT05 quý nào trong {Period} nên chưa kiểm tra được.");
        else
        {
            d.Text("Kết quả lấy từ bộ kiểm tra TT05 của HEAD, dùng ngưỡng đang đặt trên máy này. \"Cần sửa\" là số sai phép tính. \"Nên xem lại\" là số khác thường, có thể vẫn đúng.");
            Limits();
            var top = f.MostIssues(tw ? 10 : 7);
            var rest = f.Issues.Count(i => i.Fix + i.Review > 0) - top.Count;
            if (top.Count == 0) d.Text("Bộ kiểm tra không thấy phát hiện nào trên số của cả tỉnh trong kỳ báo cáo.");
            else
                d.Grid($"{top.Count} tỉnh có nhiều phát hiện nhất", $"Xếp theo số Cần sửa, rồi đến số Nên xem lại. Bảng đếm phát hiện trên số của cả tỉnh{(tw ? "" : ", chưa gồm phát hiện ở từng cơ sở")}. "
                    + (rest > 0 ? "Các tỉnh còn lại xem trong tệp Excel. " : "Các tỉnh khác không có phát hiện. ") + "HEAD không sửa số: tỉnh sửa ở hệ thống báo cáo rồi xuất lại tệp.",
                    [20, 10, 12, 58], ["Tỉnh, thành phố", "Cần sửa", "Nên xem lại", "Phát hiện chính"], top.Select(i => (string[])
                        [i.Province, $"{i.Fix}", $"{i.Review}", string.Join("; ", i.Main.Take(2).Select(m => $"{Plain(m)} ({(m.Sheet == "*" ? "" : m.Sheet + ", ")}quý {Tt05RegionFigures.Roman(m.Period.Quarter)}/{m.Period.Year})"))]),
                    look: new(20, 26, 19));
            if (tw) d.Note("Tuyến Trung ương xem đến tỉnh, báo cáo không nêu tên cơ sở.");
            else Facilities();
        }

        var missing = f.Incomplete;
        var quarters = input.Now.Quarters.ToList();
        if (missing.Count == 0) d.Text($"Cả {All} tỉnh đã có báo cáo TT05 của các quý trong {Period}.");
        else if (f.HasQuarterly)
            d.Grid("Tỉnh chưa đủ báo cáo quý trong kỳ", "", [34, .. quarters.Select(_ => 22)], ["Tỉnh, thành phố", .. quarters.Select(q => $"Quý {Tt05RegionFigures.Roman(q.Quarter)}/{q.Year}")],
                missing.Select(p => (string[])[p, .. quarters.Select(q => f.HasQuarter(p, q) ? "Có" : "Chưa có")]), look: new(20, 26, Together: missing.Count <= 14));

        d.H("VI. Nhận xét, kiến nghị");
        d.Space(5);
        d.Signature(h.Signer);
    }

    /// <summary>Ngưỡng khác mặc định và ngưỡng đã lưu bị hỏng. Mọi ngưỡng đều mặc định thì không ghi gì thêm.</summary>
    private void Limits()
    {
        foreach (var problem in input.RuleProblems) d.Text(problem);
        var changed = input.Rules.ChangedThresholds.OrderBy(r => Tt05Thresholds.Codes.ToList().IndexOf(r.Code)).ToList();
        if (changed.Count == 0) return;
        static string When(Tt05Comparison c) => c.Op == Tt05Op.Change ? "thay đổi trên" : c.Above ? "cao hơn" : "thấp hơn";
        d.Grid("Ngưỡng kiểm tra đã chỉnh trên máy này", "Số phát hiện Nên xem lại trong báo cáo này tính theo mức đang dùng, nên có thể khác báo cáo lập trên máy dùng mức mặc định.",
            [38, 24, 12, 26], ["Quy tắc", "Mức đang dùng", "Mặc định", "Ghi chú"], changed.Select(r => (string[])
                [$"{r.Explanation.Name} ({r.Code})", $"Báo khi {When(r.Comparisons[0])} {r.Limit}", r.DefaultLimit,
                    "đã chỉnh, khác mặc định" + (input.Hidden.Contains(r.Code) ? "; quy tắc đang tắt hiển thị nên không đếm" : "")]), look: new(20, 26, 19));
    }

    private static string Plain(Tt05Issue i) => i.Name.EndsWith(')') && i.Name.LastIndexOf(" (Bảng", StringComparison.Ordinal) is > 0 and var at ? i.Name[..at] : i.Name;

    private void Facilities()
    {
        if (f.WithFacilities.Count == 0) return;
        var all = f.FacilityIssues;
        var note = $"Bảng này chỉ có khi Viện đã nạp tệp liệt kê cơ sở của tỉnh. Đã có {f.WithFacilities.Count}/{All} tỉnh.";
        if (all.Count == 0)
        {
            d.Text($"Đã nạp tệp liệt kê cơ sở của {f.WithFacilities.Count}/{All} tỉnh: {string.Join(", ", f.WithFacilities)}. Không có phát hiện ở từng cơ sở trong kỳ báo cáo.");
            return;
        }

        if (all.Count > FacilityRows) note += $" Bảng nêu {FacilityRows} trong {N(all.Count)} phát hiện, Cần sửa trước. Xem đủ ở màn Kiểm tra số liệu.";
        d.Grid("Cơ sở cần rà soát ở tỉnh đã nạp tệp liệt kê", note, [14, 26, 15, 45], ["Tỉnh", "Cơ sở", "Kỳ", "Nội dung"], all.Take(FacilityRows).Select(x => (string[])
            [x.Province, x.Issue.Unit!, $"Quý {Tt05RegionFigures.Roman(x.Issue.Period.Quarter)}/{x.Issue.Period.Year}", Plain(x.Issue) + (x.Issue.Sheet == "*" ? "" : $" ({x.Issue.Sheet})")]), look: new(20, 26, 19));
    }

    private void Method()
    {
        d.Page("Phụ lục. Cách tính");
        d.Grid("Cách tính từng tỷ lệ", $"Tỷ lệ làm tròn một chữ số thập phân, đúng nửa thì tròn lên. Tỷ lệ của {Where} lấy tổng tử số chia tổng mẫu số.", [24, 50, 26], ["Tỷ lệ", "Cách tính", "Nguồn"],
        [
            ["95 thứ nhất", "Số người còn sống chia số người nhiễm ước tính", "HIV INFO; số ước tính nhập tay hoặc nạp Excel"],
            ["95 thứ hai", "Số người đang điều trị ARV cuối kỳ chia số người còn sống. TT05 đếm theo nơi điều trị, HIV INFO đếm theo nơi cư trú", "TT05 Bảng 4; HIV INFO"],
            ["95 thứ ba, tải lượng < 1.000", "Số kết quả dưới 1.000 bản sao/ml chia số xét nghiệm có kết quả, gộp mốc 6 tháng và hằng năm, cộng từ đầu năm", "TT05 Bảng 4"],
            ["Độ phủ tải lượng", "Số xét nghiệm tải lượng hằng năm trong 4 quý gần nhất chia số người đang điều trị ARV", "TT05 Bảng 4"],
            ["Mới ARV điều trị lao tiềm ẩn", "Số người mới bắt đầu ARV được điều trị lao tiềm ẩn chia số người mới bắt đầu ARV", "TT05 Bảng 4, 5"],
            ["Trẻ được dự phòng ARV", "Số trẻ được dự phòng ARV chia số trẻ đẻ sống từ mẹ nhiễm HIV", "TT05 Bảng 6"],
            ["Còn dùng PrEP cuối kỳ", "Số người đang dùng PrEP cuối kỳ chia số người dùng ít nhất một lần trong kỳ", "TT05 Bảng 8"],
        ]);
    }
}
