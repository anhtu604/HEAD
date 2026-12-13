using System.Text.RegularExpressions;
using Head.Domain.Js;
using static Head.Engine.Hmed.HmedStatus;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Hmed;

/// <summary>Số bệnh nhân theo trạng thái (<c>analyzeHmed(...).kpi</c>).</summary>
public sealed class HmedKpi
{
    public int Total { get; set; }
    public int Active { get; set; }
    public int TransferredIn { get; set; }
    public int TransferredOut { get; set; }
    public int Lost { get; set; }
    public int MissingVisit { get; set; }
    public int Deaths { get; set; }
    public int NoEpisode { get; set; }
    public int ArvUnknown { get; set; }
    public int Stopped { get; set; }
}

/// <summary>Số bệnh nhân theo tỉnh, xã (đã chuẩn hóa) của địa chỉ thường trú hoặc hiện tại.</summary>
public sealed class HmedAreaCount
{
    public string Province { get; set; } = "";
    public string Commune { get; set; } = "";
    public int Count { get; set; }
}

/// <summary>Giữ chân điều trị ở một mốc tháng: đủ điều kiện, còn điều trị, đã ngừng, chưa xác định, tỷ lệ.</summary>
public sealed class HmedRetention
{
    public int Eligible { get; set; }
    public int Retained { get; set; }
    public int Discontinued { get; set; }
    public int Unknown { get; set; }
    public double? Rate { get; set; }

    internal HmedRetention Finish()
    {
        var evaluated = Retained + Discontinued;
        Rate = evaluated != 0 ? (double)Retained / evaluated : null;
        return this;
    }
}

public sealed class HmedRetentionPair
{
    public HmedRetention Months6 { get; set; } = new();
    public HmedRetention Months12 { get; set; } = new();
}

public sealed class HmedViralLoadSummary
{
    public int Tested { get; set; }
    public int Undetected { get; set; }
    public int Below1000 { get; set; }
    public int Interpretable { get; set; }
}

public sealed class HmedTbSummary
{
    public int Screened { get; set; }
    public int Treated { get; set; }
}

public sealed class HmedIdentitySummary
{
    public int Cmnd9 { get; set; }
    public int Cccd12 { get; set; }
    public int CccdErrors { get; set; }
    public int InvalidFormat { get; set; }
    public Dictionary<string, int> Flags { get; set; } = [];
}

public sealed class HmedAnalysisQuality
{
    public int MissingBirthYear { get; set; }
    public int MissingPermanentAddress { get; set; }
    public int MissingCurrentAddress { get; set; }
    public int AppointmentBeforeVisit { get; set; }
    public int MissingVisitOrAppointment { get; set; }
    public int UnknownEndReason { get; set; }
    public int ArvBeforeDiagnosis { get; set; }
    public int EpisodeEndBeforeStart { get; set; }
    public int MissingId { get; set; }
    public int DuplicateUuidRows { get; set; }
}

/// <summary>Kết quả <c>analyzeHmed(patients, cutoffDate)</c> của HEAD 1.0.</summary>
public sealed class HmedAnalysis
{
    public string CutoffDate { get; set; } = "";
    public HmedKpi Kpi { get; set; } = new();
    public Dictionary<string, int> Statuses { get; set; } = [];
    public Dictionary<string, int> Sex { get; set; } = [];
    public Dictionary<string, int> Age { get; set; } = [];
    public Dictionary<string, int> Risk { get; set; } = [];
    public List<HmedAreaCount> Permanent { get; set; } = [];
    public List<HmedAreaCount> Current { get; set; } = [];
    public Dictionary<string, int> ArvYears { get; set; } = [];
    public Dictionary<string, int> NewTreatmentByQuarter { get; set; } = [];
    public HmedRetentionPair Retention { get; set; } = new();
    public HmedViralLoadSummary ViralLoad { get; set; } = new();
    public HmedTbSummary Tuberculosis { get; set; } = new();
    public HmedIdentitySummary Identity { get; set; } = new();
    public HmedAnalysisQuality Quality { get; set; } = new();
}

/// <summary>
/// Tóm tắt HMED tại ngày chốt như <c>analyzeHmed</c> của HEAD 1.0 (<c>legacy/src/modules/linkage/engine.js</c>): trạng thái,
/// giới, nhóm tuổi, nhóm đối tượng, địa bàn, năm bắt đầu ARV, giữ chân 6 và 12 tháng, tải lượng virus, lao, giấy tờ, chất
/// lượng dữ liệu. Bỏ bệnh nhân mà mọi đợt điều trị đều bắt đầu sau ngày chốt.
/// </summary>
public static class HmedAnalyzer
{
    private static readonly Regex NewPatient = JsRegex.Create("^benh nhan moi$");
    private static readonly Regex KnownEndReason = JsRegex.Create("tu vong|da chet|chuyen di|bo tri|mat dau");

    /// <summary><c>/^benh nhan moi$/.test(fold(firstPatientType || patientType))</c>.</summary>
    public static bool IsNewPatient(HmedPatient p) =>
        NewPatient.IsMatch(Fold(p.FirstPatientType.Length > 0 ? p.FirstPatientType : p.PatientType));

    /// <param name="maxVisitDate">Ngày khám mới nhất của kết quả gộp (<c>patients.maxVisitDate</c>), nếu có.</param>
    public static HmedAnalysis Analyze(IReadOnlyList<HmedPatient> all, string? cutoffDate, string? maxVisitDate = null)
    {
        var cutoff = ResolveCutoff(all, cutoffDate, maxVisitDate);
        var dataCutoff = DefaultCutoff(all, maxVisitDate);
        var patients = all.Where(p => !EpisodeAtCutoff(p, cutoff).StartsAfterCutoff).ToList();
        var statuses = Counts(patients.Select(p => Classify(p, cutoff, dataCutoff)), Order);
        var quarters = new List<string>();
        var years = new List<string>();
        var result = new HmedAnalysis { CutoffDate = cutoff };
        var q = result.Quality;
        var vlSum = result.ViralLoad;
        var identity = result.Identity;
        var idFlags = new List<string>();
        foreach (var p in patients)
        {
            var start = p.FirstArvDate.Length > 0 ? p.FirstArvDate : p.ArvDate;
            var included = start.Length > 0 && (cutoff.Length == 0 || Le(start, cutoff));
            years.Add(included ? JsString.Slice(start, 0, 4) : Unknown);
            if (included && IsNewPatient(p))
            {
                quarters.Add(QuarterOf(start));
            }

            var vl = ReadViralLoad(LatestViralLoadAtCutoff(p, cutoff), detailFirst: false);
            vlSum.Tested += vl.HasTest ? 1 : 0;
            vlSum.Undetected += vl.Undetected ? 1 : 0;
            vlSum.Below1000 += vl.Suppressed ? 1 : 0;
            vlSum.Interpretable += vl.Measurable ? 1 : 0;
            result.Tuberculosis.Screened += p.TbScreened ? 1 : 0;
            result.Tuberculosis.Treated += p.TbTreated ? 1 : 0;
            var idCheck = p.IdCheck;
            identity.Cmnd9 += idCheck.Kind == "CMND9" ? 1 : 0;
            identity.Cccd12 += idCheck.Kind == "CCCD12" ? 1 : 0;
            identity.CccdErrors += idCheck.Kind == "CCCD12" && idCheck.Flags.Count > 0 ? 1 : 0;
            identity.InvalidFormat += idCheck.Kind == "INVALID" ? 1 : 0;
            idFlags.AddRange(idCheck.Flags);
            q.MissingBirthYear += p.BirthYear is null or 0 ? 1 : 0;
            q.MissingPermanentAddress += NormalizeAddress(p.PermProvince).Length == 0 || NormalizeAddress(p.PermCommune).Length == 0 ? 1 : 0;
            q.MissingCurrentAddress += NormalizeAddress(p.CurProvince).Length == 0 || NormalizeAddress(p.CurCommune).Length == 0 ? 1 : 0;
            q.AppointmentBeforeVisit += p.LastVisitDate.Length > 0 && p.NextVisitDate.Length > 0 && Lt(p.NextVisitDate, p.LastVisitDate) ? 1 : 0;
            q.MissingVisitOrAppointment += p.HasEpisode && (p.LastVisitDate.Length == 0 || p.NextVisitDate.Length == 0) ? 1 : 0;
            q.UnknownEndReason += p.EndReason.Length > 0 && !KnownEndReason.IsMatch(Fold(p.EndReason)) ? 1 : 0;
            q.ArvBeforeDiagnosis += start.Length > 0 && p.DxDate.Length > 0 && Lt(start, p.DxDate) ? 1 : 0;
            q.EpisodeEndBeforeStart += p.ArvDate.Length > 0 && p.EndDate.Length > 0 && Lt(p.EndDate, p.ArvDate) ? 1 : 0;
            q.MissingId += idCheck.Kind == "EMPTY" ? 1 : 0;
            q.DuplicateUuidRows += p.DuplicateUuid ? 1 : 0;
        }

        identity.Flags = Counts(idFlags, [CmndFlag, .. IdFlags]);
        result.Kpi = new HmedKpi
        {
            Total = patients.Count,
            Active = statuses[Active],
            TransferredIn = statuses[HmedStatus.TransferredIn],
            TransferredOut = statuses[HmedStatus.TransferredOut],
            Lost = statuses[Lost],
            MissingVisit = statuses[HmedStatus.MissingVisit],
            Deaths = statuses[Dead],
            NoEpisode = statuses[HmedStatus.NoEpisode],
            ArvUnknown = statuses[HmedStatus.ArvUnknown],
            Stopped = statuses[Stopped],
        };
        result.Statuses = statuses;
        result.Sex = Counts(patients.Select(p => CountrySex(p.Sex) is { Length: > 0 } s ? s : Unknown));
        result.Age = Counts(patients.Select(p => AgeBand(p.BirthYear, cutoff)));
        result.Risk = Counts(
            patients.SelectMany(p => RiskGroups(p.Risk) is { Count: > 0 } groups ? groups : [Unknown]),
            RiskAliases.Select(r => r.Label));
        result.Permanent = AreaCounts(patients, p => (p.PermProvince, p.PermCommune));
        result.Current = AreaCounts(patients, p => (p.CurProvince, p.CurCommune));
        result.ArvYears = Counts(years);
        result.NewTreatmentByQuarter = Counts(quarters);
        result.Retention = new HmedRetentionPair { Months6 = Retention(patients, cutoff, 6), Months12 = Retention(patients, cutoff, 12) };
        return result;
    }

    /// <summary>"yyyy-Qn" của một ngày yyyy-mm-dd.</summary>
    internal static string QuarterOf(string date) =>
        JsString.Slice(date, 0, 4) + "-Q" + JsNumber.ToString(Math.Ceiling(JsString.ToNumber(JsString.Slice(date, 5, 7)) / 3));

    /// <summary><c>counts(items, labels)</c>: số lần xuất hiện, các nhãn cho trước đứng đầu (kể cả khi bằng 0).</summary>
    internal static Dictionary<string, int> Counts(IEnumerable<string> items, IEnumerable<string>? labels = null)
    {
        var values = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var label in labels ?? [])
        {
            values[label] = 0;
        }

        foreach (var item in items)
        {
            values[item] = values.GetValueOrDefault(item) + 1;
        }

        return values;
    }

    private static List<HmedAreaCount> AreaCounts(List<HmedPatient> rows, Func<HmedPatient, (string Province, string Commune)> pick)
    {
        var grouped = new Dictionary<(string, string), HmedAreaCount>();
        var order = new List<HmedAreaCount>();
        foreach (var row in rows)
        {
            var (rawProvince, rawCommune) = pick(row);
            var province = NormalizeAddress(rawProvince);
            var commune = NormalizeAddress(rawCommune);
            if (!grouped.TryGetValue((province, commune), out var group))
            {
                group = new HmedAreaCount { Province = province.Length > 0 ? province : Unknown, Commune = commune.Length > 0 ? commune : Unknown };
                grouped[(province, commune)] = group;
                order.Add(group);
            }

            group.Count++;
        }

        return order;
    }

    // retention(patients, cutoff, months) của engine.js.
    private static HmedRetention Retention(List<HmedPatient> patients, string cutoff, int months)
    {
        var result = new HmedRetention();
        foreach (var p in patients)
        {
            if (p.FirstArvDate.Length == 0 || cutoff.Length == 0 || !IsNewPatient(p))
            {
                continue;
            }

            var milestone = MonthAnniversary(p.FirstArvDate, months);
            if (Gt(milestone, cutoff))
            {
                continue;
            }

            result.Eligible++;
            switch (Outcome(p, milestone, cutoff))
            {
                case 1:
                    result.Retained++;
                    break;
                case -1:
                    result.Discontinued++;
                    break;
                default:
                    result.Unknown++;
                    break;
            }
        }

        return result.Finish();
    }

    /// <summary>
    /// Kết cục ở mốc giữ chân của bệnh nhân mới: 1 còn điều trị (có lần khám từ mốc tới ngày chốt trong đợt đầu, hoặc đợt đầu
    /// kết thúc sau mốc), -1 đợt đầu kết thúc trước mốc, 0 chưa xác định (không có đợt đầu hoặc không có lần khám).
    /// </summary>
    internal static int Outcome(HmedPatient p, string milestone, string cutoff)
    {
        var episodes = p.EpisodeHistory;
        var initial = episodes.FirstOrDefault(e => e.StartDate == p.FirstArvDate);
        if (initial is null)
        {
            return 0;
        }

        if (initial.EndDate.Length > 0 && Le(initial.EndDate, milestone))
        {
            return -1;
        }

        bool Followup(string date) =>
            date.Length > 0 && Ge(date, milestone) && Le(date, cutoff) && (initial.EndDate.Length == 0 || Le(date, initial.EndDate)) &&
            !episodes.Any(e => e.StartDate.Length > 0 && Gt(e.StartDate, initial.StartDate) && Le(e.StartDate, date));

        var followup = Followup(initial.LastVisitDate) || p.VisitDates.Any(Followup);
        return followup || (initial.EndDate.Length > 0 && Gt(initial.EndDate, milestone) && Le(initial.EndDate, cutoff)) ? 1 : 0;
    }
}
