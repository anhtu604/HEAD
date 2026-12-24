using System.Globalization;
using Head.Engine.Tt05;

namespace Head.Export.Tt05;

/// <summary>Tên gọi, cách viết số và câu ghi chú dùng chung cho Word, Excel và PowerPoint của báo cáo TT05. Không tính số.</summary>
internal sealed class RegionText(Tt05RegionInput input, Tt05RegionFigures f)
{
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private int All => f.Names.Count;
    internal static string N(double? n) => n?.ToString("N0", Vi) ?? "";

    internal static readonly Dictionary<Tt05RegionMetric, string> CountNames = new()
    {
        [Tt05RegionMetric.NewCases] = "Người mới phát hiện HIV", [Tt05RegionMetric.Tests] = "Lượt xét nghiệm HIV",
        [Tt05RegionMetric.Methadone] = "Người đang điều trị Methadone", [Tt05RegionMetric.PrepEver] = "Người dùng PrEP ít nhất một lần",
        [Tt05RegionMetric.ArvStart] = "Người bắt đầu điều trị ARV", [Tt05RegionMetric.Arv] = "Người đang điều trị ARV",
    };

    internal static readonly Dictionary<Tt05RegionMetric, string> Names = new(CountNames)
    {
        [Tt05RegionMetric.Known] = "95 thứ nhất: biết tình trạng nhiễm HIV", [Tt05RegionMetric.OnArv] = "95 thứ hai: đang điều trị ARV", [Tt05RegionMetric.LowViral] = "95 thứ ba: tải lượng dưới 1.000 bản sao/ml",
        [Tt05RegionMetric.ViralCoverage] = "Độ phủ xét nghiệm tải lượng", [Tt05RegionMetric.LatentTb] = "Mới ARV được điều trị lao tiềm ẩn", [Tt05RegionMetric.Babies] = "Trẻ được dự phòng ARV", [Tt05RegionMetric.PrepKept] = "Còn dùng PrEP cuối kỳ",
    };

    internal static readonly string[] GoalNames = ["Biết tình trạng nhiễm HIV", "Đang điều trị ARV", "Tải lượng dưới 1.000 bản sao/ml"];
    internal static readonly string[] RateNames = ["95 thứ hai", "Tải lượng < 1.000", "Độ phủ tải lượng", "Mới ARV điều trị lao tiềm ẩn", "Trẻ được dự phòng ARV", "Còn dùng PrEP cuối kỳ"];

    internal static readonly Dictionary<Tt05RegionMetric, string> RankNames = new()
    {
        [Tt05RegionMetric.OnArv] = "95 thứ hai: đang điều trị ARV trên số còn sống", [Tt05RegionMetric.LowViral] = "Tải lượng dưới 1.000 bản sao/ml",
        [Tt05RegionMetric.LatentTb] = "Mới ARV được điều trị lao tiềm ẩn", [Tt05RegionMetric.PrepKept] = "Còn dùng PrEP cuối kỳ",
    };

    /// <summary>Dấu ghi sau số: (*) khi chưa cộng đủ, (†) khi tỷ lệ vượt 100%.</summary>
    internal static string Mark(double? num, double? den, bool partial) => (partial ? "*" : "") + (den is not null && num > den ? "†" : "");

    /// <summary>Số lượng; tỷ lệ; hoặc tử số/mẫu số khi mẫu số nhỏ.</summary>
    internal static string Show(double? num, double? den, bool rate, bool partial)
    {
        if (num is null) return "";
        if (!rate) return N(num) + (partial ? "*" : "");
        if (den is not > 0) return "";
        return (den < Tt05RegionFigures.MinDenominator ? $"{N(num)}/{N(den)}" : ProvinceWord.Percent(num, den)) + Mark(num, den, partial);
    }

    internal static string Show(Tt05RegionCell c) => Show(c.Num, c.Den, c.Den is not null, c.Partial);
    internal static string Show(Tt05RegionTotal t) => Show(t.Num, t.Den, t.Den is not null, t.Partial);

    /// <summary>"thiếu Cao Bằng (quý II/2026); …". Nhiều tỉnh thì gom theo cùng quý thiếu, vẫn nêu đủ tên.</summary>
    internal string Lacking(params Tt05RegionMetric[] metrics)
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

    internal string Star(string text, params Tt05RegionMetric[] metrics) =>
        metrics.Any(m => f.Total(m).Partial) && Lacking(metrics) is { Length: > 0 } names ? $" {text}{names}." : "";

    internal string Compared()
    {
        var changes = Tt05RegionFigures.Counts.Select(m => (Name: CountNames[m], f.Change(m).Provinces)).Where(c => c.Provinces > 0).ToList();
        if (changes.Count == 0) return " Cột \"So cùng kỳ\" để trống vì chưa có tỉnh nào đủ số ở cả hai kỳ.";
        if (changes.Select(c => c.Provinces).Distinct().Count() == 1) return $" Cột \"So cùng kỳ\" chỉ tính trên {changes[0].Provinces} tỉnh đủ số ở cả hai kỳ.";
        return " Cột \"So cùng kỳ\" chỉ tính trên các tỉnh đủ số ở cả hai kỳ: "
            + string.Join("; ", changes.GroupBy(c => c.Provinces).Select(g => $"{g.Key} tỉnh với {string.Join(", ", g.Select(c => Lower(c.Name)))}")) + ".";
    }

    internal static string Lower(string text) => char.ToLower(text[0], Vi) + text[1..];

    /// <summary>Tỉnh không được xếp, kèm kết quả nếu tính được và lý do.</summary>
    internal static string Skipped(Tt05RegionRanking r)
    {
        static string Name(Tt05RankSkip s) => Show(s.Cell) is { Length: > 0 } v ? $"{s.Province} {v}" : s.Province;
        return r.Skipped.Count <= 6 ? string.Join("; ", r.Skipped.Select(s => $"{Name(s)} ({s.Reason})"))
            : string.Join("; ", r.Skipped.GroupBy(s => s.Reason).Select(g => $"{string.Join(", ", g.Select(Name))} ({g.Key})"));
    }

    internal const string OverNote = " TT05 đếm người theo nơi điều trị, HIV INFO đếm theo nơi cư trú. Tỉnh điều trị cho nhiều người cư trú nơi khác thì tỷ lệ có thể vượt 100%.";
    internal static bool Over(Tt05RegionRanking r) => r.Metric == Tt05RegionMetric.OnArv && r.Skipped.Any(s => s.Cell.Num > s.Cell.Den);

    internal static string Ties(Tt05RegionRanking r) => string.Concat(r.TiesAtCut.Select(t =>
        $" {string.Join(" và ", t.Select(x => x.Province))} có tỷ lệ bằng nhau, xếp theo thứ tự tỉnh ở mục III."));

    internal static string Signed(decimal? x, string unit) => x is not { } v ? "" : (v > 0 ? "+" : v < 0 ? "−" : "") + Math.Abs(v).ToString("N1", Vi) + unit;

    internal static string Estimates(IReadOnlyList<(string Province, bool Conflict)> lack)
    {
        string Names(bool conflict) => string.Join(", ", lack.Where(p => p.Conflict == conflict).Select(p => p.Province));
        return string.Join(" ", new[]
        {
            Names(false) is { Length: > 0 } none ? $"Chưa có số ước tính của {none}." : "",
            Names(true) is { Length: > 0 } two ? $"Số ước tính của {two} đang có hai số khác nhau, cần chọn một số." : "",
        }.Where(t => t.Length > 0));
    }

    /// <summary>Tỉnh chưa có số ước tính của năm báo cáo, đang dùng số năm khác.</summary>
    internal string OldEstimates()
    {
        if (!f.Total(Tt05RegionMetric.Known).Has) return "";
        var other = f.Names.Select(p => (Province: p, f.Estimates[p].Number!.Year)).Where(e => e.Year != input.Now.Year).GroupBy(e => e.Year).OrderByDescending(g => g.Key ?? 0).ToList();
        return other.Count == 0 ? "" : $" Số ước tính không phải của năm {input.Now.Year}: "
            + string.Join("; ", other.Select(g => $"{(g.Count() == All ? $"cả {All} tỉnh" : string.Join(", ", g.Select(e => e.Province)))} {(g.Key is { } y ? $"dùng số năm {y}" : "chưa ghi năm")}")) + ".";
    }

    internal static string Plain(Tt05Issue i) => i.Name.EndsWith(')') && i.Name.LastIndexOf(" (Bảng", StringComparison.Ordinal) is > 0 and var at ? i.Name[..at] : i.Name;

    /// <summary>Ngưỡng khác mặc định, theo thứ tự trên màn Cài đặt (QĐ-T82).</summary>
    internal IReadOnlyList<(string Rule, string Limit, string Default, string Note)> Limits()
    {
        static string When(Tt05Comparison c) => c.Op == Tt05Op.Change ? "thay đổi trên" : c.Above ? "cao hơn" : "thấp hơn";
        return [.. input.Rules.ChangedThresholds.OrderBy(r => Tt05Thresholds.Codes.ToList().IndexOf(r.Code)).Select(r => ($"{r.Explanation.Name} ({r.Code})",
            $"Báo khi {When(r.Comparisons[0])} {r.Limit}", r.DefaultLimit, "đã chỉnh, khác mặc định" + (input.Hidden.Contains(r.Code) ? "; quy tắc đang tắt hiển thị nên không đếm" : "")))];
    }

    /// <summary>Ngưỡng đã lưu bị hỏng và ngưỡng đã chỉnh; mọi ngưỡng đều mặc định thì rỗng.</summary>
    internal string LimitsLine => string.Join(" ", input.RuleProblems.Append(Limits() is { Count: > 0 } changed
        ? $"Tính theo ngưỡng đã chỉnh, khác mặc định: {string.Join("; ", changed.Select(c => $"{c.Rule} {Lower(c.Limit)} (mặc định {c.Default}{(c.Note.Contains(';', StringComparison.Ordinal) ? "; đang tắt hiển thị nên không đếm" : "")})"))}. Có thể khác tệp lập trên máy dùng mức mặc định." : "")).Trim();

    /// <summary>Vì sao một chỉ tiêu chưa tính được tiến độ.</summary>
    internal string GoalNote(Tt05GoalRow g) => Upper(Join(g.Target is null ? "chưa có chỉ tiêu năm" : "",
        g.Late ? $"thiếu số {Tt05RegionFigures.Quarters([input.Now.End])}"
            : g.Value is null ? g.Number - 1 == Tt05Goals.NewCases ? "cần HIV INFO" : g.Number - 1 == Tt05Goals.Insurance ? "cần báo cáo năm" : "chưa có số"
            : g.ValueYear != input.Now.Year ? $"số của năm {g.ValueYear} nên không tính tiến độ"
            : g.Missing.Count > 0 ? $"thiếu {Tt05RegionFigures.Quarters(g.Missing)} nên không tính tiến độ" : "",
        g.Number - 1 is 8 or 9 ? "chỉ tính xét nghiệm hằng năm" : ""));

    /// <summary>Vì sao số gộp để trống hoặc có dấu.</summary>
    internal string Why(Tt05RegionMetric metric, IReadOnlyList<string>? among = null)
    {
        if ((among ?? f.Names) is [var only]) return f.Why(only, metric);
        var total = f.Total(metric, among);
        if (!total.Has)
        {
            if (metric is Tt05RegionMetric.NewCases or Tt05RegionMetric.Known or Tt05RegionMetric.OnArv && !f.HasHiv) return "chưa có HIV INFO";
            if (metric == Tt05RegionMetric.Known && f.WithoutEstimate(among) is { Count: > 0 } lack) return Trim(Estimates(lack));
            // Mọi tỉnh trống vì cùng một lý do, thường là thiếu quý cuối (QĐ-T87): nêu đúng quý đó.
            var why = (among ?? f.Names).Select(p => f.Why(p, metric)).Distinct().ToList();
            return why.Count == 1 ? why[0] : among is null && Lacking(metric) is { Length: > 0 } gaps ? gaps : "chưa có số";
        }

        List<string> notes = [];
        if (total.Partial)
            notes.Add("cộng số các tỉnh đã có" + (among is null && Lacking(metric) is { Length: > 0 } names ? ": " + names : ""));
        if (total.Den is not null && total.Ratio is null) notes.Add(total.Den > 0 ? $"mẫu số dưới {Tt05RegionFigures.MinDenominator}" : "mẫu số bằng 0");
        if (total.Den > 0 && total.Num > total.Den) notes.Add("vượt 100%");
        return string.Join("; ", notes);
    }

    /// <summary>Lý do của nhiều số, gom các số cùng một lý do.</summary>
    internal static string Reasons(IEnumerable<Tt05RegionMetric> metrics, Func<Tt05RegionMetric, string> why) =>
        string.Join("; ", metrics.Select(m => (Metric: m, Why: why(m))).Where(x => x.Why.Length > 0).GroupBy(x => x.Why)
            .Select(g => $"{string.Join(", ", g.Select(x => Names[x.Metric].Split(':')[0]))}: {g.Key}"));

    internal static string Join(params string[] notes) => string.Join("; ", notes.Where(n => n.Length > 0));
    internal static string Trim(string text) => text.Trim().TrimEnd('.');

    internal static string Upper(string text) => text.Length == 0 ? "" : char.ToUpper(text[0], CultureInfo.InvariantCulture) + text[1..];
    internal static string Short(Tt05Span now) => now.IsYear ? $"Cả năm {now.Year}" : now.Single ? $"Quý I/{now.Year}" : $"{3 * now.To} tháng/{now.Year}";

    /// <summary>Tỷ lệ, cách tính, nguồn.</summary>
    internal static readonly string[][] Methods =
    [
        ["95 thứ nhất", "Số người còn sống chia số người nhiễm ước tính", "HIV INFO; số ước tính nhập tay hoặc nạp Excel"],
        ["95 thứ hai", "Số người đang điều trị ARV cuối kỳ chia số người còn sống. TT05 đếm theo nơi điều trị, HIV INFO đếm theo nơi cư trú", "TT05 Bảng 4; HIV INFO"],
        ["95 thứ ba, tải lượng < 1.000", "Số kết quả dưới 1.000 bản sao/ml chia số xét nghiệm có kết quả, gộp mốc 6 tháng và hằng năm, cộng từ đầu năm", "TT05 Bảng 4"],
        ["Độ phủ tải lượng", "Số xét nghiệm tải lượng hằng năm trong 4 quý gần nhất chia số người đang điều trị ARV", "TT05 Bảng 4"],
        ["Mới ARV điều trị lao tiềm ẩn", "Số người mới bắt đầu ARV được điều trị lao tiềm ẩn chia số người mới bắt đầu ARV", "TT05 Bảng 4, 5"],
        ["Trẻ được dự phòng ARV", "Số trẻ được dự phòng ARV chia số trẻ đẻ sống từ mẹ nhiễm HIV", "TT05 Bảng 6"],
        ["Còn dùng PrEP cuối kỳ", "Số người đang dùng PrEP cuối kỳ chia số người dùng ít nhất một lần trong kỳ", "TT05 Bảng 8"],
    ];
}
