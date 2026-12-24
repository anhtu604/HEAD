using System.Globalization;
using System.Text.Json.Serialization;

namespace Head.Engine.Tt05;

/// <param name="Id">Nhãn quý như trong tệp, dùng khi gọi lại.</param>
/// <param name="Open">Các tệp khác số và người dùng chưa chọn tệp.</param>
public sealed record Tt05CommunePeriod(string Id, string Label, int Year, int Quarter, bool Open);

/// <summary>Trạng thái một bảng trong quý: "number" có số khác 0, "zero" có số nhưng tất cả bằng 0, "blank" để trống.</summary>
public sealed record Tt05CommuneTable(string Sheet, string Name, string State);

/// <param name="Text">So với quý trước, hoặc lý do không so được.</param>
/// <param name="Flag">Chỗ lệch giữa xã và các đơn vị; khớp thì rỗng.</param>
public sealed record Tt05CommuneCard(string Id, string Title, double? Value, string Unit, string More, string How, string Text, string Flag);

/// <summary>Người mới trong quý, hoặc lý do chưa tính được.</summary>
public sealed record Tt05CommuneAdded(double? Value, string Reason, bool Wrong);

public sealed record Tt05CommuneHarmItem(string Name, double? Value, Tt05CommuneAdded Added);

public sealed record Tt05CommuneHarmGroup(string Name, IReadOnlyList<Tt05CommuneHarmItem> Items);

/// <param name="Zero">Cả ba số của xã bằng 0.</param>
public sealed record Tt05CommuneHarm(bool Zero, IReadOnlyList<Tt05CommuneHarmItem> Items, IReadOnlyList<Tt05CommuneHarmGroup> Groups,
    IReadOnlyList<string> ZeroGroups, IReadOnlyList<string> BlankGroups, string Flag);

public sealed record Tt05CommunePoint(string Label, double? Tests, double? Pregnant, string Reason);

public sealed record Tt05CommuneBar(string Name, double Value);

public sealed record Tt05CommuneGroups(IReadOnlyList<Tt05CommuneBar> Bars, IReadOnlyList<string> Zero, IReadOnlyList<string> Blank);

/// <param name="State">"value", "blank", "norow" (đơn vị không có dòng ở bảng này) hoặc "text" (ô có chữ).</param>
public sealed record Tt05CommuneCell(double? Value, string State);

/// <param name="Kind">"same", "diff" (nên xem lại) hoặc "none" (không có gì để so).</param>
public sealed record Tt05CommuneLine(string Name, bool Sub, Tt05CommuneCell Own, IReadOnlyList<Tt05CommuneCell> Units, double? Sum, string Kind, string Text);

/// <param name="Quiet">Xã và các đơn vị đều ghi 0 hoặc để trống ở mọi dòng: chỉ hiện câu này, không vẽ bảng.</param>
public sealed record Tt05CommunePart(string Title, string Note, IReadOnlyList<Tt05CommuneLine> Lines, string Quiet);

public sealed record Tt05CommuneSecondLine(string Name, double? Second, double? Own);

/// <summary>Dòng thứ hai trùng tên xã có số khác 0. <paramref name="Cells"/> là số ô khác 0 của cả dòng.</summary>
public sealed record Tt05CommuneSecond(string Sheet, string Name, int Cells, IReadOnlyList<Tt05CommuneSecondLine> Lines);

/// <summary>Màn Thông tư 05 của tuyến xã (G10b). Giao diện chỉ trình bày, không tính lại số nào.</summary>
/// <param name="Open">Quý này có nhiều tệp khác số, chưa chọn tệp nên chưa có số.</param>
/// <param name="Other">Bảng có số khác 0 nhưng màn chưa có thẻ riêng.</param>
public sealed record Tt05CommuneReport(
    string Commune, IReadOnlyList<Tt05CommunePeriod> Periods, string Period, string Label, bool Open, IReadOnlyList<string> Files,
    IReadOnlyList<Tt05CommuneTable> Tables, string Summary, IReadOnlyList<Tt05CommuneCard> Cards, IReadOnlyList<string> MissingCards,
    Tt05CommuneHarm? Harm, IReadOnlyList<Tt05CommunePoint> Trend, string TrendNote, Tt05CommuneGroups? Groups, IReadOnlyList<string> Other,
    IReadOnlyList<string> Units, IReadOnlyList<Tt05CommunePart> Parts, IReadOnlyList<Tt05CommuneSecond> Second)
{
    /// <summary>Các dòng của bảng kết quả chính trong báo cáo Word. Màn hình dùng <see cref="Cards"/>.</summary>
    [JsonIgnore]
    public IReadOnlyList<Tt05CommuneRow> Rows { get; init; } = [];
}

/// <param name="Text">So với quý trước, cùng câu với màn hình; chưa có số thì rỗng.</param>
public sealed record Tt05CommuneRow(string Title, double? Value, string Text);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
[JsonSerializable(typeof(Tt05CommuneReport))]
public sealed partial class Tt05CommuneJson : JsonSerializerContext;

public static class Tt05CommuneView
{
    private const string Harm1 = "Bảng 1", Test2 = "Bảng 2", Media9 = "Bảng 9";

    /// <summary>Tên gọn của từng bảng, theo số của mẫu.</summary>
    private static readonly Dictionary<string, string> Names = new()
    {
        [Harm1] = "Can thiệp giảm hại", [Test2] = "Xét nghiệm HIV", ["Bảng 3"] = "Điều trị Methadone", ["Bảng 4"] = "Điều trị ARV",
        ["Bảng 5"] = "Lao và HIV", ["Bảng 6"] = "Dự phòng lây truyền HIV từ mẹ sang con", ["Bảng 7"] = "Chẩn đoán sớm ở trẻ dưới 18 tháng",
        ["Bảng 8"] = "PrEP", [Media9] = "Truyền thông",
    };

    private static readonly string[] Services = ["Bơm kim tiêm", "Bao cao su", "Chất bôi trơn"];
    private const int HarmTotal = 21, Tests = 171, Positive = 174, Pregnant = 63, PregnantPositive = 66, Sessions = 3, Reached = 4;

    private static readonly (string Name, int Col)[] HarmGroups =
    [
        ("Người sử dụng ma túy", 3), ("Người bán dâm", 6), ("Nam quan hệ tình dục đồng giới", 9), ("Người chuyển đổi giới tính", 12),
        ("Vợ, chồng, bạn tình, bạn chích của người nhiễm HIV", 15), ("Đối tượng khác", 18),
    ];

    private static readonly (string Name, int Col)[] TestGroups =
    [
        ("Người sử dụng ma túy", 3), ("Người bán dâm", 15), ("Nam quan hệ tình dục đồng giới", 27), ("Người chuyển đổi giới tính", 39),
        ("Vợ, chồng, bạn tình, bạn chích của người nhiễm HIV", 51), ("Phụ nữ mang thai", Pregnant), ("Bệnh nhân lao", 99),
        ("Can phạm, phạm nhân", 111), ("Người mắc nhiễm trùng lây qua đường tình dục", 123), ("Thanh niên khám tuyển nghĩa vụ quân sự", 135),
        ("Các đối tượng khác", 147), ("Trẻ em dưới 15 tuổi", 159),
    ];

    /// <summary>
    /// HIV-INFO để trống ô Tổng của Bảng 1 khi cả sáu nhóm ghi 0. Chỉ trường hợp đó được đọc là 0; có nhóm khác 0 hoặc có nhóm trống thì ô
    /// Tổng vẫn là chưa có số, không tự cộng. Trả dòng mới, số đã đọc từ tệp giữ nguyên.
    /// </summary>
    private static Tt05Row ZeroTotals(Tt05Row row)
    {
        var blank = Enumerable.Range(0, Services.Length).Where(i => row.IsBlank(HarmTotal + i) && HarmGroups.All(g => row.Numbers[g.Col + i] == 0)).ToList();
        if (blank.Count == 0) return row;
        var numbers = row.Numbers.ToArray();
        foreach (var i in blank) numbers[HarmTotal + i] = 0;
        return row with { Numbers = numbers };
    }

    /// <summary>Quý ngay sau đợt sáp nhập: số của xã trước quý này là của địa giới khác.</summary>
    internal static readonly Tt05Period Merge = new(2025, 3);

    private static string N(double n) => n.ToString("#,0.####", Culture);
    private static readonly CultureInfo Culture = new("vi-VN");
    private static string Quarter(Tt05Period p) => $"Quý {p.Quarter}/{p.Year}";
    internal static bool SameArea(Tt05Period a, Tt05Period b) => a.CompareTo(Merge) >= 0 == b.CompareTo(Merge) >= 0;

    /// <summary>Số liệu của một bảng trong một quý, gộp từ các tệp đang dùng: các tệp này đã được kiểm là cùng số.</summary>
    private sealed class Slice
    {
        public string Shown = "";
        public Tt05Row? Own;
        public readonly List<Tt05Row> Units = [];
        public readonly List<Tt05Row> Extras = [];
        public bool Unclear;
    }

    private sealed class Data
    {
        private readonly Dictionary<(string, Tt05Period), Slice> slices = [];
        public readonly SortedSet<Tt05Period> Periods = [];

        public Data(IReadOnlyList<Tt05Source> used)
        {
            foreach (var source in used.OrderBy(s => s.Id))
            foreach (var sheet in source.Workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok))
            foreach (var block in sheet.Blocks.Where(b => b.Commune is not null && b.Rows.Count > 0))
            {
                if (block.Period is not { } period) continue;
                Periods.Add(period);
                if (!slices.TryGetValue((sheet.Name, period), out var slice)) slices[(sheet.Name, period)] = slice = new() { Shown = sheet.Shown };
                var group = Tt05Communes.Group(block)[0];
                Tt05Row Read(Tt05Row row) => sheet.Name == Harm1 ? ZeroTotals(row) : row;
                slice.Own ??= Read(group.Province);
                if (slice.Units.Count == 0) slice.Units.AddRange(group.Facilities.Select(Read));
                if (slice.Extras.Count == 0) slice.Extras.AddRange(Tt05Communes.Extras(block).Select(Read));
                slice.Unclear |= block.Rows.Any(r => Tt05Units.Invalid(r.Name));
            }
        }

        public Slice? Get(string sheet, Tt05Period period) => slices.GetValueOrDefault((sheet, period));
        public double? Own(string sheet, Tt05Period period, int col) => Get(sheet, period)?.Own?.Numbers[col];
    }

    /// <param name="sources">Các tệp sau khi bỏ quý của tệp không được chọn (<see cref="Tt05CommuneFiles.Resolve"/>).</param>
    /// <param name="open">Các quý chưa chọn tệp.</param>
    /// <param name="wanted">Quý cần xem; không có thì lấy quý mới nhất.</param>
    public static Tt05CommuneReport Build(IReadOnlyList<Tt05Source> sources, IReadOnlySet<Tt05Period> open, string commune, Tt05Period? wanted = null)
    {
        var data = new Data(sources);
        var periods = data.Periods.Concat(open).Distinct().Order().ToList();
        if (periods.Count == 0) throw new ArgumentException("Chưa có tệp của xã.", nameof(sources));
        var period = wanted is { } w && periods.Contains(w) ? w : periods[^1];
        var list = periods.Select(p => new Tt05CommunePeriod(p.Label, Quarter(p), p.Year, p.Quarter, open.Contains(p))).ToList();
        var isOpen = open.Contains(period);
        var files = isOpen ? [] : sources.Where(s => s.Workbook.Sheets.SelectMany(x => x.Blocks).Any(b => b.Period == period)).Select(s => s.FileName).ToList();
        if (isOpen) return new(commune, list, period.Label, Quarter(period), true, files, [], "", [], [], null, [], "", null, [], [], [], []);

        var tables = Tables(sources, data, period);
        var units = tables.Select(t => t.Name).SelectMany(n => data.Get(n, period)?.Units ?? []).Select(u => u.Name).Distinct(StringComparer.Ordinal).ToList();
        var parts = Parts(data, period, units);
        string State(string sheet) => tables.FirstOrDefault(t => t.Name == sheet).Table?.State ?? "blank";
        string Flag(string part, params string[] lines) =>
            parts.Single(p => p.Title == part).Lines.Where(l => lines.Contains(l.Name) && l.Kind == "diff").Select(l => l.Text switch
            {
                "Đơn vị chưa có số" or "Xã chưa có số" => l.Text,
                _ => "Khác số của đơn vị",
            }).FirstOrDefault() ?? "";

        var cards = new List<Tt05CommuneCard>();
        var missing = new List<string>();
        void Card(string id, string title, string sheet, int col, string unit, string more, string how, string flag)
        {
            var value = data.Own(sheet, period, col);
            if (State(sheet) == "blank") { missing.Add(title); return; }
            cards.Add(new(id, title, value, unit, more, how, Change(data, open, sheet, period, col, unit), flag));
        }
        string Also(string sheet, int col, string text) => data.Own(sheet, period, col) is { } n ? string.Format(Culture, text, N(n)) : "";
        Card("test", "Xét nghiệm HIV", Test2, Tests, "lượt", Also(Test2, Positive, "{0} lượt dương tính"), "Một người xét nghiệm hai lần được tính hai lượt.", Flag("Xét nghiệm HIV", "Lượt xét nghiệm", "Lượt dương tính"));
        Card("pregnant", "Phụ nữ mang thai được xét nghiệm HIV", Test2, Pregnant, "lượt", Also(Test2, PregnantPositive, "{0} lượt dương tính"), "Đã nằm trong số lượt xét nghiệm HIV của xã.", Flag("Xét nghiệm HIV", "Phụ nữ mang thai"));
        var harm = State(Harm1) == "blank" ? null : Harm(data, open, period, Flag("Can thiệp giảm hại", [.. Services.Select(Receives)]));
        if (harm is null) missing.Add("Can thiệp giảm hại");
        Card("media", "Truyền thông", Media9, Reached, "lượt người", Also(Media9, Sessions, "Qua {0} lượt truyền thông"), "Một người dự hai lần được tính hai lượt.", Flag("Truyền thông", "Lượt truyền thông", "Lượt người được truyền thông"));

        var (trend, note) = State(Test2) == "blank" ? ([], "") : Trend(data, open, period);
        return new(commune, list, period.Label, Quarter(period), false, files, [.. tables.Select(t => t.Table)], Summary(tables.Select(t => t.Table)), cards, missing, harm, trend, note,
            State(Test2) == "blank" ? null : TestByGroup(data, period),
            [.. tables.Where(t => t.Table.State == "number" && t.Name is not (Harm1 or Test2 or Media9)).Select(t => $"{t.Table.Sheet} · {t.Table.Name}")],
            units, units.Count == 0 ? [] : parts, Second(data, period, tables.Select(t => t.Name)))
        {
            // Dương tính chỉ có tổng số của xã, không có dòng cho phụ nữ mang thai.
            Rows = [.. new[] { ("Lượt xét nghiệm HIV", Test2, Tests, "lượt"), ("Lượt dương tính", Test2, Positive, "lượt"), ("Lượt xét nghiệm HIV cho phụ nữ mang thai", Test2, Pregnant, "lượt"),
                    ("Lượt truyền thông", Media9, Sessions, "lượt"), ("Lượt người được truyền thông", Media9, Reached, "lượt người") }
                .Select(r => new Tt05CommuneRow(r.Item1, data.Own(r.Item2, period, r.Item3), Change(data, open, r.Item2, period, r.Item3, r.Item4)))],
        };
    }

    /// <summary>Ba trạng thái của một bảng, theo dòng xã đang dùng.</summary>
    private static string StateOf(Tt05Row? own) =>
        own is null || own.Numbers.All(n => n is null) ? "blank" : own.Numbers.Any(n => n is { } v && v != 0) ? "number" : "zero";

    private static List<(string Name, Tt05CommuneTable Table)> Tables(IReadOnlyList<Tt05Source> sources, Data data, Tt05Period period)
    {
        var list = new List<(string, Tt05CommuneTable)>();
        foreach (var spec in Tt05Catalog.Default.Sheets)
        {
            var sheets = sources.Select(s => (s.Workbook, Sheet: s.Workbook.Sheet(spec.Name))).Where(s => s.Sheet is not null).ToList();
            if (sheets.All(s => Tt05Communes.Absent(s.Workbook, s.Sheet!))) continue;
            var slice = data.Get(spec.Name, period);
            list.Add((spec.Name, new(slice?.Shown ?? sheets[0].Sheet!.Shown, Names[spec.Name], StateOf(slice?.Own))));
        }

        return list;
    }

    /// <summary>"2 bảng có số khác 0, 6 bảng ghi 0".</summary>
    private static string Summary(IEnumerable<Tt05CommuneTable> tables)
    {
        var count = tables.CountBy(t => t.State).ToDictionary(t => t.Key, t => t.Value);
        return string.Join(", ", new[] { ("number", "bảng có số khác 0"), ("zero", "bảng ghi 0"), ("blank", "bảng chưa có số") }
            .Where(s => count.ContainsKey(s.Item1)).Select(s => $"{count[s.Item1]} {s.Item2}"));
    }

    private static string Change(Data data, IReadOnlySet<Tt05Period> open, string sheet, Tt05Period period, int col, string unit)
    {
        var before = period.Previous;
        if (data.Own(sheet, period, col) is not { } now) return "";
        if (!SameArea(period, before)) return $"Không so với {Quarter(before)} vì địa giới xã đã đổi";
        if (open.Contains(before)) return $"Chưa so được vì chưa chọn tệp cho {Quarter(before)}";
        if (data.Own(sheet, before, col) is not { } old) return $"Chưa so được vì chưa có số {Quarter(before)}";
        return now == old ? $"Bằng {Quarter(before)}" : $"{(now > old ? "Tăng" : "Giảm")} {N(Math.Abs(now - old))} {unit}, {Quarter(before)} có {N(old)}";
    }

    /// <summary>
    /// Bảng 1 ghi số cộng dồn từ đầu năm, nên người mới trong quý là số quý này trừ số quý trước cùng năm. Quý 1 là chính số của quý.
    /// </summary>
    private static Tt05CommuneAdded Added(Data data, IReadOnlySet<Tt05Period> open, Tt05Period period, int col)
    {
        if (data.Own(Harm1, period, col) is not { } now) return new(null, "Chưa có số", false);
        if (period.Quarter == 1) return new(now, "", false);
        var before = period.Previous;
        if (!SameArea(period, before)) return new(null, $"Không tính được vì địa giới xã đã đổi từ Quý {period.Quarter}", false);
        if (open.Contains(before)) return new(null, $"Chưa tính được vì chưa chọn tệp cho Quý {before.Quarter}", false);
        if (data.Own(Harm1, before, col) is not { } old) return new(null, $"Chưa tính được vì chưa có số Quý {before.Quarter}", false);
        return now < old ? new(null, "Số cộng dồn thấp hơn quý trước, cần xem lại", true) : new(now - old, "", false);
    }

    private static Tt05CommuneHarm Harm(Data data, IReadOnlySet<Tt05Period> open, Tt05Period period, string flag)
    {
        List<Tt05CommuneHarmItem> Items(int first) => [.. Services.Select((n, i) => new Tt05CommuneHarmItem(n, data.Own(Harm1, period, first + i), Added(data, open, period, first + i)))];
        var total = Items(HarmTotal);
        var groups = HarmGroups.Select(g => new Tt05CommuneHarmGroup(g.Name, Items(g.Col))).ToList();
        // Nhóm ghi 0 nhưng quý trước lớn hơn 0 vẫn phải hiện, vì số cộng dồn không thể giảm.
        bool Shown(Tt05CommuneHarmGroup g) => g.Items.Any(i => i.Value is { } v && v != 0 || i.Added.Wrong);
        var zero = total.All(i => i.Value == 0) && !total.Any(i => i.Added.Wrong);
        var some = groups.Where(Shown).ToList();
        return new(zero, total, some, [.. groups.Where(g => !Shown(g) && g.Items.Any(i => i.Value == 0)).Select(g => g.Name)],
            [.. groups.Where(g => g.Items.All(i => i.Value is null)).Select(g => g.Name)], flag);
    }

    private static (IReadOnlyList<Tt05CommunePoint>, string) Trend(Data data, IReadOnlySet<Tt05Period> open, Tt05Period period)
    {
        var known = data.Periods.Concat(open).Order().ToList();
        var window = Enumerable.Range(0, 4).Select(i => period.Back(3 - i)).Where(p => p.CompareTo(known[0]) >= 0).ToList();
        var points = window.Where(p => SameArea(p, period)).Select(p => new Tt05CommunePoint(Quarter(p), data.Own(Test2, p, Tests), data.Own(Test2, p, Pregnant),
            open.Contains(p) ? "Chưa chọn tệp" : "Chưa có số")).ToList();
        return (points, points.Count < window.Count ? $"Không vẽ các quý trước {Quarter(Merge)} vì địa giới xã đã đổi." : "");
    }

    private static Tt05CommuneGroups TestByGroup(Data data, Tt05Period period)
    {
        var all = TestGroups.Select(g => (g.Name, Value: data.Own(Test2, period, g.Col))).ToList();
        return new([.. all.Where(g => g.Value is { } v && v != 0).Select(g => new Tt05CommuneBar(g.Name, g.Value!.Value))],
            [.. all.Where(g => g.Value == 0).Select(g => g.Name)], [.. all.Where(g => g.Value is null).Select(g => g.Name)]);
    }

    private static string Receives(string service) => "Nhận " + char.ToLower(service[0], Culture) + service[1..];

    private static List<Tt05CommunePart> Parts(Data data, Tt05Period period, IReadOnlyList<string> units)
    {
        Tt05CommunePart Part(string title, string note, string sheet, IEnumerable<(string Name, int Col, bool Sub)> rows)
        {
            var slice = data.Get(sheet, period);
            var lines = rows.Select(r => Line(slice, units, r.Name, r.Col, r.Sub)).ToList();
            var values = lines.SelectMany(l => l.Units.Append(l.Own)).ToList();
            var quiet = values.Any(v => v.State == "text" || v.Value is { } n && n != 0) ? ""
                : values.All(v => v.Value is null) ? "Xã và các đơn vị chưa có số." : lines.All(l => l.Own.Value is null) ? "Xã chưa có số, các đơn vị ghi 0."
                : values.Where(v => v.State != "norow").All(v => v.Value == 0) ? "Xã và các đơn vị đều ghi 0." : lines.All(l => l.Sum is null) ? "Xã ghi 0, các đơn vị chưa có số." : "Xã và các đơn vị ghi 0 hoặc chưa có số.";
            // Nhóm mà xã và mọi đơn vị cùng ghi 0 hoặc để trống thì không hiện.
            return new(title, note, [.. lines.Where(l => !l.Sub || l.Units.Append(l.Own).Any(v => v.State == "text" || v.Value is { } n && n != 0))], quiet);
        }

        return
        [
            Part("Can thiệp giảm hại", "Số người, tính từ đầu năm", Harm1, Services.Select((s, i) => (Receives(s), HarmTotal + i, false))),
            Part("Xét nghiệm HIV", "Số lượt trong quý", Test2, [("Lượt xét nghiệm", Tests, false), .. TestGroups.Select(g => (g.Name, g.Col, true)), ("Lượt dương tính", Positive, false)]),
            Part("Truyền thông", "Số lượt trong quý", Media9, [("Lượt truyền thông", Sessions, false), ("Lượt người được truyền thông", Reached, false)]),
        ];
    }

    /// <summary>So xã với tổng các đơn vị, cùng cách với quy tắc XA-01.</summary>
    private static Tt05CommuneLine Line(Slice? slice, IReadOnlyList<string> names, string name, int col, bool sub)
    {
        static Tt05CommuneCell Cell(IReadOnlyList<Tt05Row> rows, int col) => rows.Count == 0 ? new(null, "norow")
            : rows.Any(r => r.Text(col) is not null) ? new(null, "text")
            : rows.Any(r => r.Numbers[col].HasValue) ? new(rows.Sum(r => r.Numbers[col] ?? 0), "value") : new(null, "blank");
        var own = slice?.Own is { } o ? Cell([o], col) : new(null, "blank");
        var units = names.Select(n => Cell(slice?.Units.Where(u => u.Name == n).ToList() ?? [], col)).ToList();
        double? sum = units.Any(u => u.Value.HasValue) ? units.Sum(u => u.Value ?? 0) : null;
        var (kind, text) = units.All(u => u.State == "norow") ? ("none", "Không có dòng của đơn vị")
            : slice!.Unclear ? ("none", "Có dòng không rõ đơn vị")
            : units.Append(own).Any(u => u.State == "text") ? ("none", "Có ô ghi chữ")
            : (own.Value, sum) switch
            {
                (null, null) => ("none", ""),
                ({ } a, null) => (a != 0 ? "diff" : "none", "Đơn vị chưa có số"),
                (null, { } b) => (b != 0 ? "diff" : "none", "Xã chưa có số"),
                ({ } a, { } b) => Math.Abs(a - b) <= 1e-9 ? ("same", "Khớp") : ("diff", $"Xã {(a > b ? "nhiều" : "ít")} hơn {N(Math.Abs(a - b))}"),
            };
        return new(name, sub, own, units, sum, kind, text);
    }

    private static List<Tt05CommuneSecond> Second(Data data, Tt05Period period, IEnumerable<string> sheets)
    {
        var list = new List<Tt05CommuneSecond>();
        foreach (var sheet in sheets)
        {
            var slice = data.Get(sheet, period);
            foreach (var row in slice?.Extras ?? [])
            {
                var cells = row.Numbers.Count(n => n is { } v && v != 0) + (row.Texts?.Count ?? 0);
                if (cells == 0) continue;
                (string Name, int Col)[] known = sheet switch
                {
                    Harm1 => [.. Services.Select((s, i) => (Receives(s), HarmTotal + i))],
                    Test2 => [("Lượt xét nghiệm", Tests), .. TestGroups, ("Lượt dương tính", Positive)],
                    Media9 => [("Lượt truyền thông", Sessions), ("Lượt người được truyền thông", Reached)],
                    _ => [],
                };
                list.Add(new(slice!.Shown, Names[sheet], cells, [.. known.Where(k => row.Numbers[k.Col] is { } v && v != 0).Select(k => new Tt05CommuneSecondLine(k.Name, row.Numbers[k.Col], slice.Own?.Numbers[k.Col]))]));
            }
        }

        return list;
    }
}

/// <summary>Một chỗ khác số giữa các tệp cùng quý. <see cref="Unit"/> rỗng là dòng xã. Giá trị theo thứ tự tệp.</summary>
public sealed record Tt05CommuneDifference(string Sheet, string Unit, string Name, IReadOnlyList<string> Values);
