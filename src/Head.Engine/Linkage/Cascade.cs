using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Hmed;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Linkage;

/// <summary>
/// Một người trong quần thể của chuỗi 95-95-95 (<c>cascadePopulation</c>): còn sống theo HIV INFO tại ngày chốt, đang điều
/// trị theo HMED (cặp ghép) hoặc theo HIV INFO, kết quả tải lượng virus trong 12 tháng trước ngày chốt, địa bàn, giới,
/// nhóm tuổi.
/// </summary>
public sealed record CascadePerson(
    string Cutoff,
    bool MissingDx,
    bool Alive,
    bool Reconciled,
    string TreatedBy,
    bool ArvUnknown,
    bool Tested,
    bool Measurable,
    string Source,
    bool Undetected,
    bool Suppressed,
    bool Below200,
    string Sex,
    string AgeGroup,
    string PermProvince,
    string PermCommune,
    string CurProvince,
    string CurCommune);

/// <summary>Bộ lọc của chuỗi 95-95-95: địa bàn theo nơi thường trú hoặc hiện tại, tỉnh, xã, giới, nhóm tuổi.</summary>
public sealed record CascadeFilters(string? Residence = null, string? Province = null, string? Commune = null, string? Sex = null, string? AgeGroup = null);

/// <summary>
/// Số liệu báo cáo Thông tư 05 của một quý dùng làm nguồn điều trị (<c>treatmentSource</c> có <c>kind: "tt05"</c>). Ba số
/// đếm giữ kiểu như trong JS: <see cref="string"/>, <see cref="double"/> hoặc null.
/// </summary>
public sealed record Tt05Source(
    string? EndDate,
    object? Treated,
    object? ViralTested,
    object? Suppressed,
    string? Period,
    string? PeriodLabel,
    IReadOnlyList<string>? Provinces,
    IReadOnlyList<string>? MissingProvinces,
    IReadOnlyList<string>? Units);

/// <summary>Nguồn TT05 đã dùng, ghi kèm kết quả.</summary>
public sealed record Tt05SourceInfo(
    string Kind, string Period, string PeriodLabel, string EndDate, IReadOnlyList<string> Provinces, IReadOnlyList<string> MissingProvinces,
    IReadOnlyList<string> Units);

/// <summary>
/// Kết quả <c>cascade959595</c>. Với nguồn TT05, các số chỉ có ở nguồn sau ghép là null, số đang điều trị, có tải lượng,
/// ức chế lấy từ báo cáo TT05.
/// </summary>
public sealed class CascadeResult
{
    public string CutoffDate { get; init; } = "";
    public double MissingDx { get; init; }
    public double ArvUnknown { get; init; }
    public double AliveHivInfo { get; init; }
    public double AliveReconciled { get; init; }
    public double? TreatedHmed { get; init; }
    public double? TreatedHivInfo { get; init; }
    public double? ViralTested { get; init; }
    public double? TestedHmed { get; init; }
    public double? TestedHivInfo { get; init; }
    public double? Interpretable { get; init; }
    public double? Suppressed { get; init; }
    public double? Below200 { get; init; }
    public double? Undetected { get; init; }
    public double? Treated { get; init; }
    public double? Estimate { get; init; }
    public double? First95 { get; init; }
    public double? Second95 { get; init; }
    public double? Third95 { get; init; }
    public double? Coverage { get; init; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public Tt05SourceInfo? TreatmentSource { get; init; }
}

/// <summary>
/// Chuỗi 95-95-95 như <c>cascadePopulation</c>, <c>cascade959595</c>, <c>quarterEnd</c> của HEAD 1.0: mẫu số còn sống chỉ
/// loại tử vong theo HIV INFO; điều trị theo đợt HMED của cặp ghép (kể cả cặp do Sổ A6 xác lập ở tầng 1), hồ sơ khớp nhiều
/// là chưa xác định ARV, còn lại theo HIV INFO; tải lượng virus mới nhất trong 12 tháng trước ngày chốt.
/// </summary>
public static class Cascade
{
    private static readonly Regex UndetectedText = JsRegex.Create("^(khong phat hien|khong tim thay|undetectable)( |$)");
    private static readonly Regex LessOrEqual = JsRegex.Create("^<=");
    private static readonly Regex Amount = JsRegex.Create(@"^(<|≤)?\s*(\d+(?:[.,]\d+)*)(?:\s*(?:copies|copy|ban sao)(?:\s*\/\s*ml)?)?$");
    private static readonly Regex Thousands = JsRegex.Create(@"[.,](?=\d{3}(?:[.,]|$))");
    private static readonly Regex Quarter = JsRegex.Create(@"^(\d{4})[- ]?Q?([1-4])$", ignoreCase: true);

    private sealed record Lab(string Date, string Result, string? Detail);

    /// <summary>
    /// <c>cascadePopulation({hivRecords, hmedPatients, linkResult, deaths, cutoffDate, dataCutoff})</c>.
    /// <paramref name="maxVisitDate"/>: ngày khám mới nhất của các tệp HMED; <paramref name="dataCutoff"/>: ngày dữ liệu
    /// HIV INFO (Ngày XNKĐ mới nhất).
    /// </summary>
    public static List<CascadePerson> Population(
        IReadOnlyList<HivLinkRecord> hiv,
        IReadOnlyList<HmedPatient> patients,
        LinkResult link,
        DeathSummary? deaths,
        string? cutoffDate,
        string? dataCutoff,
        string? maxVisitDate)
    {
        var cutoff = HmedStatus.ResolveCutoff(patients, cutoffDate, maxVisitDate);
        var opcByHiv = new Dictionary<int, int>();
        foreach (var pair in link.Pairs)
        {
            opcByHiv[pair.HivIdx] = pair.HmedIdx;
        }

        var pendingLink = link.Ambiguous.SelectMany(g => g.HivIdxs).ToHashSet();
        foreach (var row in deaths?.Cases ?? [])
        {
            if (row.HivIdx is { } i && row.A6Idx is not null && row.HmedIdx is { } j && row.ConfirmedForCascade)
            {
                opcByHiv[i] = j;
            }
        }

        var hmedDataCutoff = HmedStatus.DefaultCutoff(patients, maxVisitDate);
        var lower = cutoff.Length > 0 ? HmedStatus.MonthAnniversary(cutoff, -12) : "";
        bool Eligible(string date) => date.Length > 0 && cutoff.Length > 0 && HmedStatus.Ge(date, lower) && HmedStatus.Le(date, cutoff);
        static bool Percent(double? number, string op, double limit) => number is { } n && (n < limit || (n == limit && op == "<"));
        var hivDataCutoff = string.IsNullOrEmpty(dataCutoff) ? cutoff : dataCutoff;
        var result = new List<CascadePerson>(hiv.Count);
        for (var hivIdx = 0; hivIdx < hiv.Count; hivIdx++)
        {
            var record = hiv[hivIdx];
            var hmed = opcByHiv.TryGetValue(hivIdx, out var j) ? patients[j] : null;
            var alive = LinkCheck.Life(record, cutoff) == "alive";
            var arv = !alive ? "inactive"
                : hmed is not null ? HmedStatus.ArvAtCutoff(hmed, cutoff, hmedDataCutoff)
                : pendingLink.Contains(hivIdx) ? "unknown"
                : LinkCheck.Arv(record, cutoff, hivDataCutoff);
            var treatedBy = arv == "active" ? hmed is not null ? "HMED" : "HIV INFO" : "";
            Lab? lab = null;
            var source = "";
            if (treatedBy.Length > 0)
            {
                void Select(Lab? candidate, string from)
                {
                    var date = NormalizeDate(candidate?.Date);
                    if (!Eligible(date))
                    {
                        return;
                    }

                    if (lab is null || HmedStatus.Gt(date, lab.Date))
                    {
                        lab = candidate! with { Date = date };
                        source = from;
                    }
                }

                if (hmed is not null && HmedStatus.LatestViralLoadAtCutoff(hmed, cutoff) is { } latest)
                {
                    Select(new Lab(latest.Date, latest.Result, latest.Detail), "HMED");
                }

                Select(new Lab(record.VlDate, record.Vl, null), "HIV INFO");
            }

            var undetected = lab is not null && (UndetectedText.IsMatch(Fold(lab.Result)) || UndetectedText.IsMatch(Fold(lab.Detail)));
            var value = LessOrEqual.Replace(Fold(First(lab?.Detail, lab?.Result)), "≤", 1);
            var match = Amount.Match(value);
            double? number = match.Success
                ? JsString.ToNumber(ReplaceFirstComma(Thousands.Replace(match.Groups[2].Value, "")))
                : null;
            var op = match.Success && match.Groups[1].Success ? match.Groups[1].Value : "";
            result.Add(new CascadePerson(
                cutoff,
                record.DxDate.Length == 0,
                alive,
                alive,
                treatedBy,
                arv == "unknown",
                lab is not null,
                undetected || number is not null,
                source,
                undetected,
                undetected || Percent(number, op, 1000),
                undetected || Percent(number, op, 200),
                record.Sex.Length > 0 ? record.Sex : Unknown,
                HmedStatus.AgeBand(record.BirthYear, cutoff),
                record.PermProvince,
                record.PermCommune,
                record.CurProvince,
                record.CurCommune));
        }

        return result;
    }

    private static string ReplaceFirstComma(string s)
    {
        var i = s.IndexOf(',', StringComparison.Ordinal);
        return i < 0 ? s : s[..i] + "." + s[(i + 1)..];
    }

    /// <summary><c>quarterEnd(period)</c>: ngày cuối quý của "2025-Q4", "2025Q4", "2025 4"; không đọc được thì "".</summary>
    public static string QuarterEnd(string? period)
    {
        var m = Quarter.Match(period ?? "");
        if (!m.Success)
        {
            return "";
        }

        var year = int.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
        var month = int.Parse(m.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture) * 3;
        return FormatDate(year, month, DateTime.DaysInMonth(year, month));
    }

    // Number(estimate): số nguyên an toàn dương, không thì null.
    private static double? Estimate(object? estimate)
    {
        var n = estimate switch
        {
            null => 0,
            double d => d,
            string s => JsString.ToNumber(s),
            _ => double.NaN,
        };
        return double.IsFinite(n) && Math.Floor(n) == n && Math.Abs(n) <= 9007199254740991 && n > 0 ? n : null;
    }

    private static double? Count(object? v)
    {
        if (v is null || (v is string s && s.Length == 0))
        {
            return null;
        }

        var n = v switch
        {
            double d => d,
            string t => JsString.ToNumber(t),
            bool b => b ? 1 : 0,
            _ => double.NaN,
        };
        return double.IsFinite(n) && n >= 0 ? n : null;
    }

    private static double? Rate(double? n, double? d) => n is not null && d is { } x && x != 0 && !double.IsNaN(x) ? n / x : null;

    /// <summary>
    /// <c>cascade959595</c> trên quần thể đã tính, theo bộ lọc và ước tính số người nhiễm HIV (<paramref name="estimate"/>:
    /// chữ hoặc số như ô nhập của giao diện).
    /// </summary>
    public static CascadeResult Compute(IReadOnlyList<CascadePerson> population, string? cutoffDate, CascadeFilters filters, object? estimate) =>
        Build(
            population.Select(p => (Row: new FilterRow(p.Sex, p.AgeGroup, p.PermProvince, p.PermCommune, p.CurProvince, p.CurCommune), Person: p)),
            NormalizeDate(cutoffDate),
            filters,
            estimate,
            null);

    /// <summary>
    /// <c>cascade959595</c> với nguồn điều trị TT05: quần thể là hồ sơ HIV INFO của app (mỗi hồ sơ qua
    /// <see cref="HivLinkRecord.MapCase"/>), còn sống tại ngày cuối quý của báo cáo TT05; số điều trị, tải lượng, ức chế
    /// lấy từ báo cáo.
    /// </summary>
    public static CascadeResult ComputeTt05(IReadOnlyList<HivLinkRecord> records, Tt05Source source, CascadeFilters filters, object? estimate)
    {
        var endDate = NormalizeDate(source.EndDate);
        var cutoff = endDate.Length > 0 ? endDate : QuarterEnd(source.Period);
        var rows = records.Select(hiv =>
        {
            var alive = LinkCheck.Life(hiv, cutoff) == "alive";
            var person = new CascadePerson(cutoff, hiv.DxDate.Length == 0, alive, alive, "", false, false, false, "", false, false, false,
                hiv.Sex, HmedStatus.AgeBand(hiv.BirthYear, cutoff), hiv.PermProvince, hiv.PermCommune, hiv.CurProvince, hiv.CurCommune);
            return (Row: new FilterRow(hiv.Sex, person.AgeGroup, hiv.PermProvince, hiv.PermCommune, hiv.CurProvince, hiv.CurCommune), Person: person);
        });
        return Build(rows, cutoff, filters, estimate, source);
    }

    private sealed record FilterRow(string Sex, string AgeGroup, string PermProvince, string PermCommune, string CurProvince, string CurCommune);

    private static CascadeResult Build(
        IEnumerable<(FilterRow Row, CascadePerson Person)> population, string cutoff, CascadeFilters filters, object? estimate, Tt05Source? tt05)
    {
        var permanent = filters.Residence == "permanent";
        double missingDx = 0, arvUnknown = 0, alive = 0, reconciled = 0, treatedHmed = 0, treatedHivInfo = 0, viralTested = 0,
            testedHmed = 0, testedHivInfo = 0, interpretable = 0, suppressed = 0, below200 = 0, undetected = 0;
        foreach (var (row, p) in population)
        {
            var province = permanent ? row.PermProvince : row.CurProvince;
            var commune = permanent ? row.PermCommune : row.CurCommune;
            if ((!string.IsNullOrEmpty(filters.Province) && NormalizeAddress(province) != NormalizeAddress(filters.Province)) ||
                (!string.IsNullOrEmpty(filters.Commune) && NormalizeAddress(commune) != NormalizeAddress(filters.Commune)) ||
                (!string.IsNullOrEmpty(filters.Sex) && filters.Sex != row.Sex) ||
                (!string.IsNullOrEmpty(filters.AgeGroup) && filters.AgeGroup != row.AgeGroup))
            {
                continue;
            }

            if (tt05 is not null && p.Cutoff != cutoff)
            {
                continue;
            }

            missingDx += p.MissingDx ? 1 : 0;
            arvUnknown += p.ArvUnknown ? 1 : 0;
            alive += p.Alive ? 1 : 0;
            reconciled += p.Reconciled ? 1 : 0;
            treatedHmed += p.TreatedBy == "HMED" ? 1 : 0;
            treatedHivInfo += p.TreatedBy == "HIV INFO" ? 1 : 0;
            viralTested += p.Tested ? 1 : 0;
            testedHmed += p.Source == "HMED" ? 1 : 0;
            testedHivInfo += p.Source == "HIV INFO" ? 1 : 0;
            interpretable += p.Measurable ? 1 : 0;
            suppressed += p.Suppressed ? 1 : 0;
            below200 += p.Below200 ? 1 : 0;
            undetected += p.Undetected ? 1 : 0;
        }

        var denominator = Estimate(estimate);
        if (tt05 is not null)
        {
            var treated = Count(tt05.Treated);
            var tested = Count(tt05.ViralTested);
            var suppressedCount = Count(tt05.Suppressed);
            return new CascadeResult
            {
                CutoffDate = cutoff,
                MissingDx = missingDx,
                ArvUnknown = arvUnknown,
                AliveHivInfo = alive,
                AliveReconciled = reconciled,
                ViralTested = tested,
                Suppressed = suppressedCount,
                Treated = treated,
                Estimate = denominator,
                First95 = Rate(alive, denominator),
                Second95 = Rate(treated, alive),
                Third95 = Rate(suppressedCount, treated),
                Coverage = Rate(tested, treated),
                TreatmentSource = new Tt05SourceInfo(
                    "tt05", tt05.Period ?? "", tt05.PeriodLabel ?? "", cutoff, [.. tt05.Provinces ?? []], [.. tt05.MissingProvinces ?? []], [.. tt05.Units ?? []]),
            };
        }

        var treatedAll = treatedHmed + treatedHivInfo;
        return new CascadeResult
        {
            CutoffDate = cutoff,
            MissingDx = missingDx,
            ArvUnknown = arvUnknown,
            AliveHivInfo = alive,
            AliveReconciled = reconciled,
            TreatedHmed = treatedHmed,
            TreatedHivInfo = treatedHivInfo,
            ViralTested = viralTested,
            TestedHmed = testedHmed,
            TestedHivInfo = testedHivInfo,
            Interpretable = interpretable,
            Suppressed = suppressed,
            Below200 = below200,
            Undetected = undetected,
            Treated = treatedAll,
            Estimate = denominator,
            First95 = Rate(alive, denominator),
            Second95 = Rate(treatedAll, alive),
            Third95 = Rate(suppressed, treatedAll),
            Coverage = Rate(viralTested, treatedAll),
        };
    }
}
