using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;
using Head.Engine.Hmed;
using Head.Engine.Records;

namespace Head.Engine.Tt05;

public sealed record Tt05SourceRule(string Code, string Sheet, int[] Cols, string Source, string Counter, string Scope,
    string Level, double? Limit, int Min, string Title, string Note, Tt05Explanation Template)
{
    public Tt05Explanation Explanation => Template.Format(Limit, Min);
}

public sealed record Tt05Hiv(CaseRecord Record, string Code);
public sealed record Tt05SourceInput(IReadOnlyList<HmedPatient>? Patients, IReadOnlyList<Tt05Hiv>? Cases, string? ExportDate);
public sealed record Tt05FacilityLink(Tt05UnitKey Unit, string Source, string Name);
public sealed record Tt05FacilityChoice(Tt05UnitKey Unit, string Source, string? Name, string[] Options, bool Confirmed);
public sealed record Tt05SourceComparison(Tt05SourceRule Rule, Tt05UnitKey Unit, Tt05Period Period,
    double? Reported, int? Count, string Status, string Reason, int Matched, int Covered, int Total,
    int Unknown, [property: JsonIgnore] IReadOnlyList<string> Cases)
{
    public double? Difference => Reported - Count;
    public double? Rate => Reported is { } t && Count is { } n ? t == n ? 0 : Math.Abs(t - n) / Math.Max(t, n) : null;
}

public sealed record Tt05SourceReport(List<Tt05SourceComparison> Rows, List<Tt05FacilityChoice> Choices,
    Dictionary<string, Tt05Coverage> Coverage, string? LastDiagnosis, string? ExportDate, bool HasHmed, bool HasHiv);

/// <summary>Chỉ đối chiếu tệp được chọn, sau khi áp dụng ghép tên TT05. Các bộ đếm dùng chung chỉ mục từng quý.</summary>
public sealed partial class Tt05Sources
{
    public const string Hmed = "HMED", Hiv = "HIV INFO", Skipped = "Không so được";
    private const string NoListing = "Cần nạp hoặc chọn tệp TT05 liệt kê theo cơ sở", NotCovered = "Nguồn chưa phủ kỳ";
    public static IReadOnlyList<Tt05SourceRule> Rules { get; } = LoadRules();

    private static Tt05SourceRule[] LoadRules()
    {
        using var stream = typeof(Tt05Sources).Assembly.GetManifestResourceStream("Head.Engine.Data.tt05-sources.json")!;
        using var doc = JsonDocument.Parse(stream);
        return doc.RootElement.EnumerateArray().Select(r =>
        {
            string Get(string key) => r.GetProperty(key).GetString()!;
            var level = Get("level");
            if (level is not ("R" or "T")) throw new InvalidDataException("Mức đối chiếu không hợp lệ.");
            return new Tt05SourceRule(Get("code"), Get("sheet"), r.GetProperty("cols").EnumerateArray().Select(c => c.GetInt32()).ToArray(),
                Get("source"), Get("counter"), Get("scope"), level, level == "R" ? r.GetProperty("limit").GetDouble() : null,
                level == "R" ? r.GetProperty("min").GetInt32() : 0, Get("title"), Get("note"), Tt05Explanation.Read(r));
        }).ToArray();
    }

    private readonly Tt05SourceInput input;
    private readonly Dictionary<Tt05UnitKey, string> visits = [];
    private readonly Dictionary<Tt05Period, Counts> quarters = [];
    private readonly Dictionary<(Tt05UnitKey, string), Tt05UnitKey> matched = [];
    private readonly List<Tt05FacilityChoice> choices = [];
    private static string Province(string name) => Tt05Units.CurrentProvince(name)?.Name ?? "";
    private static string Facility(string name) => HmedText.ValueOrBlank(name);

    public Tt05Sources(Tt05SourceInput input)
    {
        this.input = input;
        foreach (var patient in input.Patients ?? [])
        {
            foreach (var e in patient.EpisodeHistory) Visit(e.Province, e.Facility, e.LastVisitDate);
            var current = HmedStatus.EpisodeAtCutoff(patient, patient.LastVisitDate);
            Visit(current.Province, current.Facility, patient.LastVisitDate);
            foreach (var v in patient.Visits)
            {
                var episode = HmedStatus.EpisodeAtCutoff(patient, v.Date);
                Visit(episode.Province, episode.Facility, v.Date);
            }
        }
    }

    private void Visit(string province, string facility, string date)
    {
        var key = new Tt05UnitKey(Province(province), Facility(facility));
        if (key.Province.Length == 0 || key.Facility!.Length == 0) return;
        if (!visits.TryGetValue(key, out var prior) || string.CompareOrdinal(date, prior) > 0) visits[key] = date;
    }

    private void Match(Tt05Workbook workbook, IReadOnlyList<Tt05FacilityLink> links, bool suggest)
    {
        var units = workbook.Sheets.Where(s => s.Status == Tt05SheetStatus.Ok).SelectMany(s => s.Blocks)
            .SelectMany(Tt05Units.Entries).Select(e => e.Key).Where(k => k.Facility is not null).Distinct().ToArray();
        var hiv = (input.Cases ?? []).Select(c => Facility(c.Record.TreatmentFacility)).Where(f => f.Length > 0).Distinct().ToArray();
        var byProvince = visits.Keys.ToLookup(k => k.Province, k => k.Facility!);
        foreach (var source in new[] { Hmed, Hiv })
        foreach (var area in units.GroupBy(u => source == Hiv ? "" : Province(u.Province)))
        {
            var options = source == Hiv ? hiv : byProvince[area.Key].ToArray();
            var targets = options.ToLookup(f => HmedText.Key(f));
            var origins = area.ToLookup(u => HmedText.Key(u.Facility));
            foreach (var u in area)
            {
                var key = HmedText.Key(u.Facility);
                var confirmed = links.FirstOrDefault(l => l.Unit == u && l.Source == source);
                var name = confirmed?.Name;
                if (confirmed is null && key.Length > 0 && origins[key].Count() == 1 && targets[key].Count() == 1)
                    name = targets[key].Single();
                if (name is not null && !options.Contains(name)) name = null;
                if (suggest)
                {
                    var words = HmedText.Fold(u.Facility).Split(' ');
                    var sorted = options.OrderByDescending(f => HmedText.Key(f) == key)
                        .ThenByDescending(f => HmedText.Fold(f).Split(' ').Intersect(words).Count())
                        .ThenBy(f => f, StringComparer.Ordinal).ToArray();
                    choices.Add(new(u, source, name, sorted, confirmed is not null));
                }
                if (name is not null) matched[(u, source)] = new(area.Key, name);
            }
        }
        // Không bao giờ nhân đôi số nguồn nếu hai tên báo cáo cùng trỏ tới một nơi.
        foreach (var group in matched.GroupBy(m => (m.Key.Item2, m.Value)).Where(g => g.Count() > 1).ToArray())
            foreach (var item in group)
            {
                matched.Remove(item.Key);
                if (!suggest) continue;
                var i = choices.FindIndex(c => c.Unit == item.Key.Item1 && c.Source == item.Key.Item2);
                choices[i] = choices[i] with { Name = null };
            }
    }

    public Tt05SourceReport Compare(Tt05Workbook workbook, IReadOnlyList<Tt05FacilityLink> links, bool national = false, bool suggest = false)
    {
        choices.Clear();
        matched.Clear();
        if (!national) Match(workbook, links, suggest);
        var rows = new List<Tt05SourceComparison>();
        var coverage = new Dictionary<string, Tt05Coverage>();
        foreach (var rule in Rules)
        {
            var stat = coverage[rule.Code] = new();
            if (national && rule.Scope == "facility") { stat.Skip("Tuyến TW chỉ so theo tỉnh chẩn đoán"); continue; }
            if (workbook.Sheet(rule.Sheet) is not { Status: Tt05SheetStatus.Ok } sheet)
            {
                stat.Skip("Thiếu biểu hoặc sai tiêu đề");
                continue;
            }
            foreach (var group in sheet.Blocks.GroupBy(b => b.Period))
            {
                if (group.Key is not { } period) { stat.Skip("Không nhận ra quý"); continue; }
                if (!quarters.TryGetValue(period, out var counts)) quarters[period] = counts = Count(period);
                var entries = group.SelectMany(Tt05Units.Entries).GroupBy(e => Tt05Index.Normalize(e.Key)).ToDictionary(g => g.Key, g => g.Count());
                foreach (var block in group)
                {
                    var provinces = Tt05Units.Group(block);
                    if (provinces.Count == 0) stat.Skip("Thiếu đơn vị");
                    if (rule.Scope != "facility")
                    {
                        foreach (var area in provinces.GroupBy(g => Province(g.Province.Name)))
                        {
                            var parts = Tt05Index.Components(area.First().Province.Name);
                            var geo = Tt05Index.Classify(block);
                            var old = geo == Tt05Index.Geography.Former && parts.Length > 1;
                            var key = new Tt05UnitKey(old ? area.Key : area.First().Province.Name, null);
                            var error = area.Key.Length == 0 || parts.Length > 1 && (geo == Tt05Index.Geography.Unknown ||
                                old && !parts.ToHashSet().SetEquals(area.Select(g => Tt05Index.Province(g.Province.Name)))) ? Tt05Index.Boundary : "";
                            if (area.Any(g => entries[Tt05Index.Normalize(new(g.Province.Name, null))] != 1)) error = Tt05Index.Duplicate;
                            Add(key, area.Select(g => g.Province), [new(area.Key, null)], error, 0, 0);
                        }
                        continue;
                    }
                    foreach (var province in provinces)
                    {
                        var top = new Tt05UnitKey(province.Province.Name, null);
                        var sources = new List<Tt05UnitKey>();
                        var selected = new List<Tt05Row>();
                        int paired = 0;
                        var ambiguous = entries[Tt05Index.Normalize(top)] > 1;
                        foreach (var facility in province.Facilities)
                        {
                            var unit = top with { Facility = facility.Name };
                            var linked = matched.TryGetValue((unit, rule.Source), out var source);
                            var error = ambiguous || entries[Tt05Index.Normalize(unit)] > 1 ? Tt05Index.Duplicate :
                                !linked ? "Chưa ghép cơ sở" : "";
                            if (error.Length == 0)
                            {
                                paired++;
                                if (Covered(rule, source, counts.End)) { sources.Add(source); selected.Add(facility); }
                                else error = NotCovered;
                            }
                            Add(unit, [facility], linked ? [source] : [], error, linked && error != Tt05Index.Duplicate ? 1 : 0, 1);
                        }
                        var reason = ambiguous ? Tt05Index.Duplicate : province.Facilities.Count == 0 ? NoListing :
                            paired == 0 ? "Chưa ghép cơ sở" : sources.Count == 0 ? NotCovered : "";
                        Add(top, selected, [.. sources], reason, paired, province.Facilities.Count);
                    }
                }

                void Add(Tt05UnitKey unit, IEnumerable<Tt05Row> records, Tt05UnitKey[] keys, string reason, int paired, int total)
                {
                    var missing = rule.Source == Hmed ? input.Patients is null : input.Cases is null;
                    var values = records.SelectMany(r => rule.Cols.Select(c => r.Numbers[c])).ToArray();
                    double? tt = values.Length == 0 || values.Any(v => v is null) ? null : values.Sum();
                    var covered = keys.Where(k => !missing && Covered(rule, k, counts.End)).ToArray();
                    if (missing) reason = "Chưa nạp " + rule.Source;
                    else if (reason.Length == 0 && covered.Length == 0) reason = NotCovered;
                    else if (reason.Length == 0 && tt is null) reason = "Ô TT05 trống hoặc không phải số";
                    var counter = rule.Scope == "residence" ? "hiv.byResidence" : rule.Counter;
                    var ids = reason.Length != 0 ? [] : covered.SelectMany(k => counts.Get(counter, k)).ToArray();
                    var unknown = rule.Scope == "residence" ? counts.UnknownResidence : rule.Scope == "diagnosis" ? counts.UnknownProvince :
                        rule.Source == Hmed ? keys.Sum(k => counts.UnknownArv.GetValueOrDefault(k)) : 0;
                    if (reason.Length == 0) stat.Ran++;
                    else stat.Skip(reason);
                    rows.Add(new(rule, unit, period, tt, reason.Length > 0 ? null : ids.Length,
                        reason.Length > 0 ? Skipped : Status(rule, tt!.Value, ids.Length), reason, paired,
                        total == 0 ? 0 : Math.Min(paired, covered.Length), total, unknown, ids));
                }
            }
        }
        return new(rows, [.. choices], coverage, input.Cases?.Max(c => c.Record.DxDate)?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            input.ExportDate, input.Patients is not null, input.Cases is not null);
    }

    private bool Covered(Tt05SourceRule rule, Tt05UnitKey key, string end) =>
        string.CompareOrdinal(rule.Source == Hmed ? visits.GetValueOrDefault(key) : input.ExportDate, end) >= 0;

    public static string Status(Tt05SourceRule rule, double tt, int count)
    {
        if (tt == count) return "Khớp";
        if (rule.Level == "T") return "Tham khảo";
        var den = Math.Max(tt, count);
        return den >= rule.Min && Math.Abs(tt - count) / den > rule.Limit ? "Cần rà soát" : "Lệch trong ngưỡng";
    }
}
