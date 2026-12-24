using System.Text.Json.Serialization;

namespace Head.Engine.Tt05;

/// <summary>Một số đã tính, kèm mọi điều màn hình phải ghi cạnh nó.</summary>
public sealed record Tt05Figures
{
    public Tt05Unit Unit { get; init; }
    public double? Value { get; init; }
    public double? Num { get; init; }
    public double? Den { get; init; }

    /// <summary>Tỷ lệ có mẫu số dưới 20.</summary>
    public bool Small { get; init; }

    /// <summary>Trên 100%: lý do ngắn; <see cref="Wrong"/> là không thể giải thích, phải xem lại biểu.</summary>
    public string? Over { get; init; }
    public bool Wrong { get; init; }
    public string? Reason { get; init; }

    /// <summary>Kỳ thật sự của số khi khác kỳ đang chọn, ví dụ "Quý 1, Quý 2 năm 2026".</summary>
    public string? Period { get; init; }
    public int Used { get; init; }
    public int Total { get; init; }
    public IReadOnlyList<string> Notes { get; init; } = [];

    /// <summary>Số ước tính nhập tay: ngày và nguồn, hoặc "Có x tỉnh dùng số nhập tay".</summary>
    public string? Typed { get; init; }

    /// <summary>Số này là số nào, kỳ nào: để kiểm thử dò ngược về phần tính. "CS-06#num", "CS-06#den" là một vế của tỷ lệ.</summary>
    [JsonIgnore]
    public string Metric { get; init; } = "";

    [JsonIgnore]
    public Tt05Span Span { get; init; }

    public static Tt05Figures From(Tt05Result r, string id, Tt05Span span) => From(r, id, Tt05Metric.Find(id), span);

    private static Tt05Figures From(Tt05Result r, string id, Tt05Metric? metric, Tt05Span span)
    {
        var over = r.Value > 1 && metric?.Unit == Tt05Unit.Percent;
        var error = metric?.Indicator?.Over100Error == true;
        return new()
        {
            Metric = id, Span = span, Unit = metric?.Unit ?? Tt05Unit.Count, Value = r.Value, Num = r.Num, Den = r.Den, Small = r.SmallDenominator, Reason = r.Reason, Used = r.UnitsUsed, Total = r.UnitsTotal,
            Over = over ? metric!.Indicator!.Over100 : null, Wrong = over && error,
            Typed = r.Value is null ? null : r.Typed,
            Period = r.Value is null || r.PeriodLabel == span.Label ? null : r.PeriodLabel,
            Notes = r.Notes.Where(n => !n.StartsWith("Trên 100%", StringComparison.Ordinal)).ToList(),
        };
    }
}

/// <summary>Chênh lệch đã viết thành chữ; không so được thì kèm lý do.</summary>
public sealed record Tt05Delta(double? Change, string Text, string? Reason)
{
    /// <summary>Chênh lệch đã làm tròn như chữ đang hiện, để ghi vào tệp Excel.</summary>
    [JsonIgnore]
    public decimal? Shown { get; init; }
}

public sealed record Tt05Card(string Id, string Label, Tt05Unit Unit, string Basis, Tt05Figures Figure, Tt05Delta? Previous, Tt05Delta LastYear, Tt05Flag? Flag);

/// <summary>Một dãy của biểu đồ. <paramref name="Color"/>: thứ tự màu a–d của giao diện.</summary>
public sealed record Tt05Line(string Label, string Color, IReadOnlyList<Tt05Figures> Points, bool Rate = false);

/// <param name="Kind">"columns" (cột, có thể kèm đường tỷ lệ), "line" hoặc "bars" (thanh ngang theo hàng).</param>
/// <param name="Metrics">Các số liệu dùng, để mở "Cách tính".</param>
/// <param name="Note">Ghi chú dưới biểu đồ.</param>
/// <param name="Estimates">Biểu đồ dùng số ước tính nhập tay được: rỗng là đã đủ số, có chữ là đang thiếu. Biểu đồ khác thì null.</param>
public sealed record Tt05Chart(
    string Id, string Title, string Sub, string Kind, Tt05Unit Unit, IReadOnlyList<string> X, IReadOnlyList<Tt05Line> Lines, double? Target,
    IReadOnlyList<string> Metrics, string? Note = null, string? Estimates = null);

/// <summary>Một hàng của bảng số. <paramref name="Flags"/> theo cột; hàng con lùi vào dưới hàng trước.</summary>
public sealed record Tt05TableRow(string Label, IReadOnlyList<Tt05Figures> Cells, IReadOnlyList<Tt05Flag?> Flags, bool Total = false, bool Sub = false);

public sealed record Tt05Table(string Id, string Title, IReadOnlyList<string> Head, IReadOnlyList<Tt05TableRow> Rows, string? Note = null);

public sealed record Tt05Topic(string Id, string Name, IReadOnlyList<Tt05Chart> Charts, IReadOnlyList<Tt05Table> Tables, IReadOnlyList<string> Notices, string Comment);

public sealed record Tt05Goal(string Name, string Label, Tt05Figures Figure, double Target, IReadOnlyList<string> Notes);

/// <summary>Cảnh báo ở đầu màn hình: thiếu quý, thiếu đơn vị, thiếu biểu.</summary>
public sealed record Tt05Warning(string Title, string Detail);

public sealed record Tt05View(
    string PeriodLabel, bool Single, string Area, bool Empty, IReadOnlyList<Tt05Warning> Warnings, IReadOnlyList<string> Notes, IReadOnlyList<Tt05Card> Cards,
    IReadOnlyList<Tt05Chart> Trends, IReadOnlyList<Tt05Goal> Cascade, IReadOnlyList<Tt05Topic> Topics,
    IReadOnlyDictionary<string, Tt05IndicatorExplanation> Explain, string Source);

/// <summary>Địa bàn đang xem hoặc một hàng của bảng so sánh.</summary>
public sealed record Tt05Area(string Name, IReadOnlyList<Tt05UnitKey> Units);

public sealed record Tt05CompareRow(string Name, Tt05Figures Figure, Tt05Delta Delta, Tt05Flag? Flag);

/// <param name="Rows">Xếp theo giá trị giảm dần.</param>
/// <param name="Small">Đơn vị có mẫu số dưới 20, xếp riêng phía dưới.</param>
/// <param name="Missing">Đơn vị chưa có số, kèm lý do.</param>
/// <param name="LacksEstimates">Có đơn vị chưa có số vì thiếu số ước tính nhập tay được.</param>
public sealed record Tt05Ranking(
    string Metric, string Label, Tt05Unit Unit, string PeriodLabel, string Against, double? Target, IReadOnlyList<Tt05CompareRow> Rows, IReadOnlyList<Tt05CompareRow> Small,
    IReadOnlyList<Tt05CompareRow> Missing, Tt05CompareRow Total, IReadOnlyList<string> Notes, Tt05IndicatorExplanation Explain, string Source,
    bool LacksEstimates = false);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, UseStringEnumConverter = true, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(Tt05View))]
[JsonSerializable(typeof(Tt05Ranking))]
public sealed partial class Tt05ViewJson : JsonSerializerContext;

/// <summary>
/// Nội dung màn Thông tư 05 (G11): thẻ số, biểu đồ, bảng, câu nhận xét và so sánh địa bàn. Mọi số lấy từ <see cref="Tt05Analytics"/>.
/// Giao diện và tệp xuất chỉ trình bày kết quả này.
/// </summary>
public sealed class Tt05Dashboard(Tt05Analytics analytics, Tt05Flags? flags = null, IReadOnlySet<string>? hidden = null)
{
    private const int TrendQuarters = 6, TableQuarters = 5;
    private readonly Tt05Analytics analytics = analytics;
    private readonly Tt05Flags? flags = flags;
    private readonly IReadOnlySet<string> off = hidden ?? new HashSet<string>();

    private static readonly string[] CardIds = ["4.65", "4.23", "CS-06", "2.171", "2.174", "3.3", "8.15", "CS-08"];

    public Tt05View View(Tt05Span span, Tt05Area area) => new Page(this, span, area).Build();

    /// <summary>So các hàng theo một số liệu. Kỳ một quý so với quý trước; kỳ nhiều quý chỉ so với cùng kỳ năm trước.</summary>
    public Tt05Ranking Compare(string id, Tt05Span span, IReadOnlyList<Tt05Area> areas)
    {
        var metric = Tt05Metric.Get(id);
        var before = span.Single ? Quarter(span.End.Previous) : span.LastYear;
        var lacks = false;
        var estimated = metric.Id.StartsWith("CS-03:", StringComparison.Ordinal);
        Tt05CompareRow Row(Tt05Area area)
        {
            var now = metric.Of(analytics, span, area.Units);
            lacks |= estimated && now.OutsideReasons.Count > 0;
            return new(area.Name, Tt05Figures.From(now, id, span), Delta(metric, now, metric.Of(analytics, before, area.Units)), Flag(metric, area.Units, now, span));
        }

        var rows = areas.Select(Row).ToList();
        var whole = areas.SelectMany(a => a.Units).ToList();
        var total = Row(new(whole.Count > 1 ? "Tổng" : areas.FirstOrDefault()?.Name ?? "Tổng", whole));
        var have = rows.Where(r => r.Figure.Value is not null).OrderByDescending(r => r.Figure.Value).ToList();
        return new(id, metric.Label, metric.Unit, Tt05Text.Period(span), span.Single ? "So quý trước" : "So cùng kỳ", metric.Indicator?.Target,
            have.Where(r => !r.Figure.Small).ToList(), have.Where(r => r.Figure.Small).ToList(), rows.Where(r => r.Figure.Value is null).ToList(),
            total, total.Figure.Notes, total.Figure.Typed is { } typed ? metric.Explanation with { Note = $"{metric.Explanation.Note} {typed}." } : metric.Explanation, SourceLine(span), lacks);
    }

    /// <summary>Khối 95-95-95 dưới dạng biểu đồ thanh, để xuất Excel.</summary>
    public static Tt05Chart Cascade(Tt05View view) => new("cascade", "Khối 95-95-95", view.PeriodLabel, "bars", Tt05Unit.Percent,
        view.Cascade.Select(g => $"{g.Name}: {g.Label}").ToList(), [new("Tỷ lệ", "a", view.Cascade.Select(g => g.Figure).ToList())], 0.95, ["CS-12b", "CS-06"],
        string.Join(". ", view.Cascade.SelectMany(g => g.Notes).Append(Tt05Metric.Get("CS-12b").Explanation.Note.TrimEnd('.'))) + ".");

    private static Tt05Span Quarter(Tt05Period p) => Tt05Span.OfQuarter(p.Year, p.Quarter);

    private static Tt05Delta Delta(Tt05Metric metric, Tt05Result now, Tt05Result before)
    {
        var change = Tt05Analytics.Compare(now, before);
        return change.Change is { } c && Tt05Round.Change(now, before, metric.Unit) is { } shown
            ? new(c, Tt05Text.Change(shown, metric.Unit), null) { Shown = shown } : new(null, "Chưa so được", change.Reason);
    }

    /// <summary>Tìm phát hiện ở các quý đã dùng; chưa có số thì ở mọi quý của kỳ.</summary>
    private Tt05Flag? Flag(Tt05Metric metric, IReadOnlyList<Tt05UnitKey> units, Tt05Result result, Tt05Span span) =>
        flags?.Find(metric.Columns, units, result.Quarters.Count > 0 ? result.Quarters : span.Quarters, off);

    private string SourceLine(Tt05Span span)
    {
        var files = analytics.Series.Files(span.Quarters);
        return $"Nguồn: Thông tư 05{(files.Count is > 0 and <= 3 ? ", tệp " + string.Join(", ", files) : files.Count > 3 ? $", {files.Count} tệp" : "")}. Kỳ: {Tt05Text.Period(span)}.";
    }

    /// <summary>Một lần dựng màn hình cho một kỳ và một địa bàn.</summary>
    private sealed class Page(Tt05Dashboard board, Tt05Span span, Tt05Area area)
    {
        private readonly Tt05Analytics analytics = board.analytics;
        private readonly HashSet<string> explained = new(StringComparer.Ordinal);
        private readonly List<Tt05Span> quarters = Enumerable.Range(0, TableQuarters).Select(i => Quarter(span.End.Back(TableQuarters - 1 - i))).ToList();
        private readonly Dictionary<(string, Tt05Span), Tt05Result> results = [];

        private string When => Tt05Text.Period(span);

        private Tt05Result Of(string id, Tt05Span? at = null)
        {
            var key = (id, at ?? span);
            return results.TryGetValue(key, out var r) ? r : results[key] = Tt05Metric.Get(id).Of(analytics, key.Item2, area.Units);
        }

        private Tt05Figures Figure(string id, Tt05Span? at = null) => Tt05Figures.From(Of(id, at), id, at ?? span);

        private Tt05Flag? Flag(string id, Tt05Span? at = null) => board.Flag(Tt05Metric.Get(id), area.Units, Of(id, at), at ?? span);

        /// <summary>Số viết trong câu nhận xét; thiếu thì "chưa có số".</summary>
        private string Say(string id, string unit = "") => Of(id) is { Value: not null } r ? Tt05Text.Of(r, Tt05Metric.Get(id).Unit) + (unit.Length > 0 ? " " + unit : "") : "chưa có số";

        /// <param name="Lead">Lời dẫn khi số đúng kỳ đang chọn.</param>
        /// <param name="At">Lời dẫn khi số thuộc kỳ khác, theo tên kỳ của số.</param>
        private sealed record Part(string Lead, Func<string, string> At, params (string Id, string What, string? Rate)[] Items);

        private static Part Ends(string lead, params (string Id, string What, string? Rate)[] items) => new(lead, at => $"Cuối {at} có", items);
        private static Part Sums(string lead, params (string Id, string What, string? Rate)[] items) => new(lead, at => $"{at} có", items);

        /// <summary>
        /// Kỳ thật sự của số (QĐ-T18): số cuối quý và số cộng dồn từ đầu năm thuộc quý mới nhất có số; số cộng từng quý gồm các quý đã cộng.
        /// Đúng kỳ đang chọn thì null.
        /// </summary>
        private string? Else(string id) => Of(id) is not { Value: not null, Complete: false } r ? null
            : Tt05Metric.Get(id).AtEnd ? Tt05Text.Period(r.Quarters[^1]) : r.PeriodLabel;

        /// <summary>
        /// Câu nhận xét. Mọi số đủ và đúng kỳ đang chọn thì dùng <paramref name="full"/>. Không thì mỗi kỳ một câu, chỉ nêu số đã có, rồi nói chưa
        /// có số nào.
        /// </summary>
        private string Remark(string full, params Part[] parts)
        {
            var items = parts.SelectMany(p => p.Items.Select(i => (Part: p, i.Id, i.What, i.Rate))).ToList();
            var lacking = items.Where(i => Of(i.Id).Value is null).Select(i => i.What).ToList();
            if (lacking.Count == 0 && items.All(i => Else(i.Id) is null)) return full;
            var said = items.Where(i => Of(i.Id).Value is not null)
                .GroupBy(i => Else(i.Id) is { } at ? i.Part.At(at) : i.Part.Lead)
                .Select(g => $"{g.Key} {string.Join(", ", g.Select(i => Say(i.Id, i.Id == "CS-06" ? "" : i.What) + (i.Rate is null ? "" : Rate(i.Rate, i.Id))))}.");
            return string.Join(" ", lacking.Count == 0 ? said : said.Append($"Chưa có số {string.Join(", ", lacking)}."));
        }

        public Tt05View Build()
        {
            var (warnings, empty) = Warnings();
            var cards = CardIds.Select(Card).ToList();
            List<Tt05Topic> topics = [Harm(), Test(), Methadone(), Arv(), Tuberculosis(), MotherChild(), Prep(), Media()];
            var trends = new[] { Trend("4.65", "Số người cuối quý"), Trend("8.15", "Số khách hàng cuối quý"), Trend("3.3", "Số bệnh nhân cuối quý") };
            var cascade = Cascade();
            foreach (var c in CardIds) explained.Add(c);
            foreach (var m in topics.SelectMany(t => t.Charts).Concat(trends).SelectMany(c => c.Metrics)) explained.Add(m);
            var notes = cards.SelectMany(c => c.Figure.Notes).Where(n => n.Contains("sáp nhập", StringComparison.Ordinal)).Distinct().ToList();
            return new(When, span.Single, area.Name, empty, warnings, notes, cards, trends, cascade, topics,
                explained.Order(StringComparer.Ordinal).ToDictionary(id => id, Explanation), board.SourceLine(span));
        }

        private static readonly string[] Coverage = ["CS-03:NCMT.BKT", "CS-03:PNBD.BCS", "CS-03:MSM.BCS", "CS-03:TG.BCS"];

        /// <summary>Nhóm nào đang dùng số ước tính nhập tay.</summary>
        private List<string> Typed() => !span.IsYear ? [] : Tt05Estimates.Groups
            .Select(g => (g.Name, Note: Tt05IndicatorSet.Default["CS-03"].Variants.Where(v => v.Id.StartsWith(g.Id + ".", StringComparison.Ordinal))
                .Select(v => Figure("CS-03:" + v.Id).Typed).FirstOrDefault(n => n is not null)))
            .Where(g => g.Note is not null).Select(g => $"{g.Name}: {g.Note}").ToList();

        private Tt05IndicatorExplanation Explanation(string id)
        {
            var e = Tt05Metric.Get(id).Explanation;
            return id.StartsWith("CS-03:", StringComparison.Ordinal) && Typed() is { Count: > 0 } typed ? e with { Note = $"{e.Note} {string.Join(". ", typed)}." } : e;
        }

        /// <summary>Câu báo thiếu số ước tính cạnh nút nhập; đủ số thì rỗng.</summary>
        private string LackingEstimates()
        {
            var lacking = Coverage.Select(id => Of(id).OutsideReasons.Keys).Where(k => k.Any()).ToList();
            if (lacking.Count == 0) return "";
            var names = lacking.SelectMany(k => k).Select(u => u.Province).Distinct().ToList();
            var who = area.Units.Count > 1 ? $"ở {names.Count} tỉnh ({string.Join(", ", names.Take(5))}{(names.Count > 5 ? "…" : "")})" : $"của {lacking.Count} nhóm";
            return $"Thiếu số ước tính {who}. Nạp báo cáo năm hoặc nhập tay để tính độ bao phủ.";
        }

        private (List<Tt05Warning>, bool Empty) Warnings()
        {
            var sheets = Tt05Catalog.Default.Sheets.Select(s => s.Name).ToList();
            var have = span.Quarters.Where(q => area.Units.Any(u => sheets.Any(s => analytics.Series.Has(u, q, s)))).ToList();
            var lack = span.Quarters.Except(have).ToList();
            var list = new List<Tt05Warning>();
            static string Names(IEnumerable<Tt05Period> q) => string.Join(", ", q.Select(p => $"Quý {p.Quarter}"));
            if (have.Count == 0) return ([new($"Chưa có số Thông tư 05 của {When}", "Chọn kỳ khác hoặc nạp thêm tệp.")], true);
            if (lack.Count > 0)
            {
                var name = span.IsYear ? "cả năm" : $"{3 * span.To} tháng";
                list.Add(new($"Thiếu kỳ báo cáo {Names(lack)} năm {span.Year}", $"Các số dưới đây mới gồm {Names(have)}, chưa phải số {name}."));
            }

            var end = have[^1];
            if (area.Units.Count > 1 && area.Units.Where(u => !sheets.Any(s => analytics.Series.Has(u, end, s))).ToList() is { Count: > 0 } absent)
                list.Add(new($"{absent.Count} trong {area.Units.Count} tỉnh chưa có số {Tt05Text.Period(end)}", string.Join(", ", absent.Take(8).Select(u => u.Province)) + (absent.Count > 8 ? "…" : "")));

            // Tuyến có thể chỉ báo cáo một số biểu.
            if (sheets.Where(s => !area.Units.Any(u => have.Any(q => analytics.Series.Has(u, q, s)))).ToList() is { Count: > 0 } blank)
                list.Add(new($"Kỳ này không có {string.Join(", ", blank)}", "Các số lấy từ biểu này ghi \"Chưa có số\"."));
            return (list, false);
        }

        private Tt05Card Card(string id)
        {
            var metric = Tt05Metric.Get(id);
            var now = Of(id);
            var used = now.Quarters.Count > 0 ? now.Quarters[^1] : span.End;
            var basis = metric.Indicator is not null ? "" : metric.AtEnd ? "Cuối " + Tt05Text.Period(used)
                : now.Complete || now.Value is null ? (span.Single ? "Trong " : "") + When : now.PeriodLabel;
            return new(id, id == "CS-08" ? "Điều trị lao tiềm ẩn ca ARV mới" : metric.Label, metric.Unit, basis, Figure(id),
                span.Single ? Delta(metric, now, Of(id, Quarter(span.End.Previous))) : null, Delta(metric, now, Of(id, span.LastYear)), Flag(id));
        }

        private Tt05Chart Trend(string id, string sub)
        {
            var spans = Enumerable.Range(0, TrendQuarters).Select(i => Quarter(span.End.Back(TrendQuarters - 1 - i))).ToList();
            return new("trend." + id, Tt05Metric.Get(id).Label, sub, "line", Tt05Unit.Count, spans.Select(s => Tt05Text.Short(s.End)).ToList(),
                [new(Tt05Metric.Get(id).Label, "a", spans.Select(s => Figure(id, s)).ToList())], null, [id]);
        }

        private List<Tt05Goal> Cascade()
        {
            Tt05Goal Goal(string name, string label, string id) => new(name, label, Figure(id), 0.95, Of(id).Notes.Where(n => n.StartsWith("Mẫu số:", StringComparison.Ordinal)).ToList());
            explained.Add("CS-12b");
            explained.Add("CS-06");
            return
            [
                new("95 thứ nhất", "Biết tình trạng nhiễm HIV", new() { Reason = "Cần số ước tính người nhiễm HIV" }, 0.95, []),
                Goal("95 thứ hai", "Người biết tình trạng đang điều trị ARV", "CS-12b"),
                Goal("95 thứ ba", "Có tải lượng vi rút dưới 1.000 bản sao/ml", "CS-06"),
            ];
        }

        // ---- Khối dùng chung ------------------------------------------------------------------------------------

        private Tt05Line Line(string id, string color, string? label = null) => new(label ?? Tt05Metric.Get(id).Label, color, quarters.Select(q => Figure(id, q)).ToList());

        /// <summary>Biểu đồ cột theo 5 quý. Có tỷ lệ mẫu số dưới 20 thì chỉ vẽ số lượng, tỷ lệ để trong bảng.</summary>
        private Tt05Chart Columns(string id, string title, string sub, IReadOnlyList<Tt05Line> lines, string? rate = null, IReadOnlyList<string>? metrics = null)
        {
            string? note = null;
            double? target = null;
            if (rate is not null)
            {
                var points = quarters.Select(q => Figure(rate, q)).ToList();
                if (points.Any(p => p.Small)) note = "Có quý mẫu số dưới 20 nên chỉ vẽ số lượng. Tỷ lệ xem trong bảng.";
                else
                {
                    lines = [.. lines, new(Tt05Metric.Get(rate).Label, "b", points, Rate: true)];
                    target = Tt05Metric.Get(rate).Indicator!.Target;
                }
            }

            return new(id, title, sub, "columns", Tt05Unit.Count, quarters.Select(q => Tt05Text.Short(q.End)).ToList(), lines, target, metrics ?? [], note);
        }

        /// <summary>Bảng 5 quý. Kỳ nhiều quý thêm cột của kỳ và cùng kỳ năm trước.</summary>
        private Tt05Table Quarters(string id, params string[] ids)
        {
            var spans = span.Single ? quarters : [.. quarters, span, span.LastYear];
            return new(id, "Bảng số", ["Chỉ tiêu", .. spans.Select(s => s.Single ? Tt05Text.Short(s.End) : s.Label)],
                ids.Select(m => new Tt05TableRow(Tt05Metric.Get(m).Label, spans.Select(s => Figure(m, s)).ToList(), spans.Select(s => Flag(m, s)).ToList())).ToList());
        }

        /// <summary>Số của một cột mẫu không nằm trong danh sách chính (nhóm đối tượng).</summary>
        private (Tt05Figures Figure, Tt05Flag? Flag) Cell(string column)
        {
            var r = analytics.Measure(column, span, area.Units);
            return (Tt05Figures.From(r, column, span), board.flags?.Find([column], area.Units, r.Quarters, board.off));
        }

        private Tt05TableRow Group(string label, IEnumerable<string> columns, bool total = false, bool sub = false)
        {
            var cells = columns.Select(Cell).ToList();
            return new(label, cells.Select(c => c.Figure).ToList(), cells.Select(c => c.Flag).ToList(), total, sub);
        }

        // ---- Tám chủ đề -----------------------------------------------------------------------------------------

        private static readonly (string Name, string Short, int Col)[] HarmGroups =
        [
            ("Người sử dụng ma túy", "Ma túy", 3), ("Người bán dâm", "Bán dâm", 6), ("Quan hệ tình dục đồng giới", "MSM", 9),
            ("Chuyển đổi giới tính", "TG", 12), ("Vợ, chồng, bạn tình, bạn chích", "Vợ, chồng, bạn", 15), ("Đối tượng khác", "Khác", 18),
        ];

        private Tt05Topic Harm()
        {
            var services = new[] { ("Bơm kim tiêm", "a"), ("Bao cao su", "c"), ("Chất bôi trơn", "d") };
            var lines = services.Select((s, k) => new Tt05Line(s.Item1, s.Item2, HarmGroups.Select(g => Cell($"1.{g.Col + k}").Figure).ToList())).ToList();
            var sub = $"Cộng dồn từ đầu năm đến hết {Tt05Text.Period(Of("1.21").Quarters is [.., var q] ? q : span.End)}";
            var charts = new List<Tt05Chart>
            {
                new("harm.groups", "Số người nhận dịch vụ theo nhóm", sub, "columns", Tt05Unit.Count, HarmGroups.Select(g => g.Short).ToList(), lines, null, ["1.21", "1.22", "1.23"]),
            };
            var tables = new List<Tt05Table>
            {
                new("harm.table", "Bảng số", ["Nhóm", .. services.Select(s => s.Item1)],
                    [.. HarmGroups.Select(g => Group(g.Name, Enumerable.Range(g.Col, 3).Select(c => $"1.{c}"))), Group("Tổng", ["1.21", "1.22", "1.23"], total: true)]),
            };
            var notices = new List<string>();
            if (!span.IsYear) notices.Add("Độ bao phủ giảm hại chỉ tính cho cả năm, khi có Quý 4 và số ước tính (trong báo cáo năm hoặc nhập tay).");
            else if (area.Units.Any(u => u.Facility is not null)) notices.Add("Độ bao phủ giảm hại chỉ tính theo tỉnh, không tính cho cơ sở.");
            else
            {
                charts.Add(new("harm.coverage", "Độ bao phủ giảm hại", $"Số người nhận dịch vụ so với số ước tính, {When}", "bars", Tt05Unit.Percent,
                    Coverage.Select(m => Tt05Metric.Get(m).Indicator!.Variant(m.Split(':')[1]).Label).ToList(), [new("Độ bao phủ", "a", Coverage.Select(m => Figure(m)).ToList())], null, ["CS-03:NCMT.BKT"],
                    "Mỗi dịch vụ tính riêng, không cộng các dịch vụ với nhau.", LackingEstimates()));
                tables.Add(new("harm.coverageTable", "Độ bao phủ theo nhóm và dịch vụ", ["Nhóm và dịch vụ", "Độ bao phủ"],
                    Tt05IndicatorSet.Default["CS-03"].Variants.Select(v => new Tt05TableRow(v.Label, [Figure("CS-03:" + v.Id)], [Flag("CS-03:" + v.Id)])).ToList(),
                    Typed() is { Count: > 0 } typed ? string.Join(". ", typed) + "." : null));
            }

            // Số ước tính HEAD đọc khác tiêu đề của tệp, hoặc chưa đọc được vì chưa xác nhận cột, thì phải nói ngay trên màn hình.
            if (tables.Any(t => t.Id == "harm.coverageTable"))
            {
                var used = Tt05IndicatorSet.Default["CS-03"].Variants.Select(v => Of("CS-03:" + v.Id)).ToList();
                var columns = Tt05EstimateColumns.Default;
                if (used.Any(r => r.Notes.Any(n => n.Contains(columns.SwappedNote(span.Year), StringComparison.Ordinal)))) notices.Add(columns.SwappedNote(span.Year) + ".");
                if (used.Any(r => r.OutsideReasons.Values.Contains(columns.UnconfirmedReason(span.Year)))) notices.Add(columns.UnconfirmedReason(span.Year) + ".");
            }

            return new("harm", "Giảm hại", charts, tables, notices,
                Remark($"Đến hết {Tt05Text.Period(span.End)}, có {Say("1.21", "người nhận bơm kim tiêm")}, {Say("1.22", "người nhận bao cao su")}, {Say("1.23", "người nhận chất bôi trơn")}.",
                    new Part($"Đến hết {Tt05Text.Period(span.End)}, có", at => $"Đến hết {at}, có", ("1.21", "người nhận bơm kim tiêm", null), ("1.22", "người nhận bao cao su", null), ("1.23", "người nhận chất bôi trơn", null))));
        }

        private Tt05Topic Test()
        {
            var groups = Tt05IndicatorSet.Default["CS-01"].Variants;
            return new("test", "Xét nghiệm",
                [
                    Columns("test.all", "Lượt xét nghiệm HIV", "Số lượt trong quý", [Line("2.171", "a")], metrics: ["2.171"]),
                    Columns("test.positive", "Lượt dương tính", "Số lượt trong quý", [Line("2.174", "b")], metrics: ["2.174"]),
                ],
                [
                    Quarters("test.table", "2.171", "2.174"),
                    new("test.groups", "Theo nhóm đối tượng, " + (Else("2.171") ?? When), ["Nhóm", "Lượt xét nghiệm", "Lượt dương tính"],
                        groups.Select(g => Group(g.Label, [g.Den[0], g.Num[0]], total: g.Id == "all", sub: g.Id.StartsWith("PNMT_", StringComparison.Ordinal))).ToList(),
                        "Đếm theo lượt. Một người có thể xét nghiệm nhiều lần nên không tính tỷ lệ theo người."),
                ],
                [], Remark($"{When} có {Say("2.171", "lượt xét nghiệm HIV")}, {Say("2.174", "lượt dương tính")}.",
                    Sums($"{When} có", ("2.171", "lượt xét nghiệm HIV", null), ("2.174", "lượt dương tính", null))));
        }

        private Tt05Topic Methadone() => new("mmt", "Methadone",
            [
                Columns("mmt.current", "Đang điều trị Methadone", "Số bệnh nhân cuối quý", [Line("3.3", "a")], metrics: ["3.3"]),
                Columns("mmt.quit", "Bỏ điều trị trong quý", "Số bệnh nhân", [Line("3.24", "b")], metrics: ["3.24", "CS-11c"]),
            ],
            [Quarters("mmt.table", "3.3", "3.9", "CS-11a", "3.12", "CS-11b", "3.24", "CS-11c")], [],
            Remark($"Cuối {Tt05Text.Period(span.End)} có {Say("3.3", "bệnh nhân đang điều trị Methadone")}; {Say("3.9", "người điều trị trên 12 tháng")}{Rate("CS-11a")}. Trong kỳ có {Say("3.24", "người bỏ điều trị")}.",
                Ends($"Cuối {Tt05Text.Period(span.End)} có", ("3.3", "bệnh nhân đang điều trị Methadone", null), ("3.9", "người điều trị trên 12 tháng", "CS-11a")),
                Sums("Trong kỳ có", ("3.24", "người bỏ điều trị", null))));

        /// <summary>Tỷ lệ trong ngoặc sau một số. Hai số khác kỳ thì ghi thêm kỳ của tỷ lệ.</summary>
        private string Rate(string id, string? beside = null) => Of(id) is not { Value: not null } r ? ""
            : $" ({Tt05Text.Of(r, Tt05Metric.Get(id).Unit)}{(beside is null || r.Quarters.SequenceEqual(Of(beside).Quarters) ? "" : ", " + r.PeriodLabel)})";

        private Tt05Line Sides(string id, bool den, string label, string color) => new(label, color, quarters.Select(q => Figure(id, q)).Select(f => new Tt05Figures
        {
            Metric = id + (den ? "#den" : "#num"), Span = f.Span, Value = den ? f.Den : f.Num, Reason = (den ? f.Den : f.Num) is null ? f.Reason : null, Used = f.Used, Total = f.Total,
        }).ToList());

        private Tt05Topic Arv() => new("arv", "ARV và tải lượng",
            [
                Columns("arv.current", "Đang điều trị ARV", "Số người cuối quý", [Line("4.65", "a")], metrics: ["4.65"]),
                Columns("arv.moves", "Mới điều trị, bỏ trị, tử vong", "Số người trong quý", [Line("4.23", "a", "Mới điều trị"), Line("4.51", "b"), Line("4.58", "d")], metrics: ["4.23", "4.51", "4.58"]),
                Columns("arv.load", "Tỷ lệ ức chế vi rút", "Người có kết quả tải lượng trong quý", [Sides("CS-06", true, "Có kết quả tải lượng", "c"), Sides("CS-06", false, "Dưới 1.000 bản sao/ml", "a")], "CS-06", ["CS-06", "CS-07"]),
            ],
            [Quarters("arv.table", "4.65", "4.23", "4.51", "4.30", "QD-T43", "4.58", "CS-06", "CS-07", "CS-12b") with { Note = "95 thứ hai: " + Tt05Metric.Get("CS-12b").Explanation.Note }], [],
            Remark($"Cuối {Tt05Text.Period(span.End)} có {Say("4.65", "người đang điều trị ARV")}; trong kỳ có {Say("4.23", "người mới điều trị")}, {Say("4.51", "người bỏ trị")}, {Say("4.58", "người tử vong")}. Tỷ lệ ức chế vi rút: {Say("CS-06")}.",
                Ends($"Cuối {Tt05Text.Period(span.End)} có", ("4.65", "người đang điều trị ARV", null)),
                Sums("Trong kỳ có", ("4.23", "người mới điều trị", null), ("4.51", "người bỏ trị", null), ("4.58", "người tử vong", null)),
                new Part("Tỷ lệ ức chế vi rút:", at => $"Tỷ lệ ức chế vi rút của {at}:", ("CS-06", "người có kết quả tải lượng", null))));

        private Tt05Topic Tuberculosis() => new("tb", "Lao/HIV",
            [
                Columns("tb.preventive", "Bệnh nhân mới điều trị ARV được điều trị lao tiềm ẩn", "Số người trong quý", [Line("4.23", "c"), Line("5.9", "a")], "CS-08", ["CS-08"]),
                Columns("tb.treated", "Bệnh nhân ARV mắc lao được điều trị lao", "Số người trong quý", [Sides("QD-T57", true, "Mắc lao", "c"), Sides("QD-T57", false, "Được điều trị lao", "a")], "QD-T57", ["QD-T57"]),
            ],
            [Quarters("tb.table", "4.23", "5.9", "CS-08", "QD-T57")], [],
            Of("CS-08") is { Value: not null } r
                ? $"{Else("CS-08") ?? When} có {Tt05Text.Number(r.Num!.Value)} người được điều trị lao tiềm ẩn trên {Tt05Text.Number(r.Den!.Value)} người mới điều trị ARV{Rate("CS-08")}. Mục tiêu là 90%."
                : $"{When} chưa có số điều trị lao tiềm ẩn.");

        private Tt05Topic MotherChild() => new("mtct", "Mẹ con",
            [
                Columns("mtct.children", "Trẻ được dự phòng ARV", "Bảng 6, số trẻ trong quý", [Line("6.7", "c"), Line("6.8", "a", "Được dự phòng ARV")], "CS-09a", ["CS-09a"]),
                // Mẫu số thường rất nhỏ: luôn chỉ vẽ số lượng.
                Columns("mtct.pcr", "PCR lần 1", "Bảng 7, số trẻ trong quý", [Line("7.3", "c", "Được xét nghiệm"), Line("7.5", "b", "Dương tính")], metrics: ["CS-09b"]),
            ],
            [Quarters("mtct.table", "6.4", "6.5", "6.6", "6.7", "6.8", "CS-09a", "7.3", "7.5", "CS-09b")], [],
            Remark($"{When} có {Say("6.7", "trẻ đẻ sống từ mẹ nhiễm HIV")}, {Say("6.8", "trẻ được dự phòng ARV")}; {Say("7.3", "trẻ được làm PCR lần 1")}, {Say("7.5", "trẻ dương tính")}.",
                Sums($"{When} có", ("6.7", "trẻ đẻ sống từ mẹ nhiễm HIV", null), ("6.8", "trẻ được dự phòng ARV", null), ("7.3", "trẻ được làm PCR lần 1", null), ("7.5", "trẻ dương tính", null))));

        private Tt05Topic Prep()
        {
            var groups = Tt05IndicatorSet.Default["CS-10"].Variants;
            Tt05TableRow Row(Tt05Variant v)
            {
                var rate = analytics.Indicator("CS-10", span, area.Units, v.Id);
                var (once, now) = (Cell(v.Den[0]), Cell(v.Num[0]));
                return new(v.Id == "all" ? "Tổng" : v.Label, [once.Figure, now.Figure, Tt05Figures.From(rate, "CS-10:" + v.Id, span)], [once.Flag, now.Flag, null], v.Id == "all");
            }

            return new("prep", "PrEP",
                [
                    Trend("8.15", "Số khách hàng cuối quý") with { Id = "prep.current", Title = "Đang dùng PrEP, 6 quý" },
                    Columns("prep.clients", "Khách hàng PrEP theo quý", "Số khách hàng", [Line("8.9", "c", "Ít nhất 1 lần"), Line("8.15", "a", "Đang dùng"), Line("8.3", "d", "Mới")], metrics: ["8.9", "8.15", "8.3"]),
                ],
                [
                    new("prep.groups", "Theo nhóm đối tượng, " + (Else("8.9") is { } at ? "đến hết " + at : When), ["Nhóm", "Ít nhất 1 lần", "Đang dùng cuối kỳ", "Tỷ lệ còn đang dùng"],
                        [.. groups.Where(v => v.Id != "all").Select(Row), Row(groups.First(v => v.Id == "all"))]),
                    Quarters("prep.table", "8.9", "8.15", "CS-10", "8.3"),
                ],
                [], Remark($"{When} có {Say("8.9", "khách hàng dùng PrEP ít nhất 1 lần")}, {Say("8.3", "khách hàng mới")}. Cuối {Tt05Text.Period(span.End)} có {Say("8.15", "người đang dùng")}{Rate("CS-10")}.",
                    // Số khách hàng dùng PrEP ít nhất 1 lần là số cộng dồn từ đầu năm.
                    new Part($"Từ đầu năm đến hết {Tt05Text.Period(span.End)} có", at => $"Từ đầu năm đến hết {at} có", ("8.9", "khách hàng dùng PrEP ít nhất 1 lần", null)),
                    Sums($"{When} có", ("8.3", "khách hàng mới", null)), Ends($"Cuối {Tt05Text.Period(span.End)} có", ("8.15", "người đang dùng", "CS-10"))));
        }

        private Tt05Topic Media() => new("media", "Truyền thông",
            [
                Columns("media.events", "Lượt truyền thông", "Số lượt trong quý", [Line("9.3", "a")], metrics: ["9.3"]),
                Columns("media.people", "Lượt người được truyền thông", "Số lượt người trong quý", [Line("9.4", "a")], metrics: ["9.4", "CS-13"]),
            ],
            [Quarters("media.table", "9.3", "9.4", "CS-13") with { Note = string.Join(". ", new[] { "Đếm theo lượt, một người có thể được truyền thông nhiều lần" }.Concat(Of("CS-13").Notes.Where(n => n.StartsWith("Dân số", StringComparison.Ordinal)))) + "." }], [],
            Remark($"{When} có {Say("9.3", "lượt truyền thông")} với {Say("9.4", "lượt người tham dự")}.",
                Sums($"{When} có", ("9.3", "lượt truyền thông", null), ("9.4", "lượt người tham dự", null))));
    }
}
