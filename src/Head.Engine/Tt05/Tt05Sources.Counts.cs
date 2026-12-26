using System.Globalization;
using Head.Engine.Hmed;
using Head.Engine.Linkage;

namespace Head.Engine.Tt05;

public sealed partial class Tt05Sources
{
    private sealed class Counts(DateOnly end)
    {
        public string End { get; } = end.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        private readonly DateOnly start = end.AddMonths(-3).AddDays(1);
        public readonly Dictionary<Tt05UnitKey, int> UnknownArv = [];
        public int UnknownProvince;
        public int UnknownResidence;
        private readonly Dictionary<(string, Tt05UnitKey), List<string>> cases = [];

        public bool Inside(DateOnly? date) => date >= start && date <= end;
        public bool InPeriod(string date) => DateOnly.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture,
            DateTimeStyles.None, out var parsed) && Inside(parsed);
        public IEnumerable<string> Get(string counter, Tt05UnitKey key) => cases.GetValueOrDefault((counter, key)) ?? [];
        public void Add(string counter, Tt05UnitKey key, string code)
        {
            if (!cases.TryGetValue((counter, key), out var list)) cases[(counter, key)] = list = [];
            list.Add(code);
        }
    }

    private Counts Count(Tt05Period period)
    {
        var result = new Counts(new(period.Year, period.Quarter * 3, 14));
        foreach (var patient in input.Patients ?? [])
        {
            ActiveAt(result, patient);
            FirstArvIn(result, patient);
            DeathIn(result, patient);
            ViralLoadIn(result, patient);
        }
        foreach (var item in input.Cases ?? [])
        {
            var r = item.Record;
            if (result.Inside(r.DxDate))
            {
                var home = Province(r.Province);
                if (home.Length == 0) result.UnknownResidence++;
                else result.Add("hiv.byResidence", new(home, null), item.Code);
                var province = Province(r.DiagnosisProvince);
                if (province.Length == 0) result.UnknownProvince++;
                else result.Add("hiv.diagnosedIn", new(province, null), item.Code);
            }
            if (result.Inside(r.DeathDate) && r.ArvDate <= r.DeathDate && (r.ArvEndDate is null || r.ArvEndDate >= r.DeathDate))
                result.Add("hiv.deathOnArv", new("", Facility(r.TreatmentFacility)), item.Code);
        }
        return result;
    }

    private static Tt05UnitKey Site(HmedEpisodeView e) => new(Province(e.Province), Facility(e.Facility));

    private void ActiveAt(Counts counts, HmedPatient p)
    {
        var key = Site(HmedStatus.EpisodeAtCutoff(p, counts.End));
        var status = HmedStatus.Classify(p, counts.End, visits.GetValueOrDefault(key));
        if (LinkCheck.IsManaged(status)) counts.Add("hmed.activeAt", key, p.CaseCode);
        if (status == HmedStatus.ArvUnknown) counts.UnknownArv[key] = counts.UnknownArv.GetValueOrDefault(key) + 1;
    }

    private static void FirstArvIn(Counts counts, HmedPatient p)
    {
        if (!counts.InPeriod(p.FirstArvDate)) return;
        var first = HmedStatus.EpisodeAtCutoff(p, p.FirstArvDate);
        if (first.StartsAfterCutoff || HmedStatus.IsTransferredIn(first.PatientType) ||
            HmedText.Key(first.PatientType).Contains("dieutrilai", StringComparison.Ordinal)) return;
        counts.Add("hmed.firstArvIn", Site(first), p.CaseCode);
    }

    private static void DeathIn(Counts counts, HmedPatient p)
    {
        foreach (var date in p.EpisodeHistory.Select(e => e.EndDate).Append(p.EndDate).Distinct())
        {
            if (!counts.InPeriod(date)) continue;
            var episode = HmedStatus.EpisodeAtCutoff(p, date);
            if (episode.EndDate != date || HmedStatus.EndingAtCutoff(episode, date, counts.End) != HmedStatus.Dead) continue;
            counts.Add("hmed.deathIn", Site(episode), p.CaseCode);
            break;
        }
    }

    private static void ViralLoadIn(Counts counts, HmedPatient p)
    {
        var test = HmedStatus.LatestViralLoadAtCutoff(p, counts.End);
        if (test is null || !counts.InPeriod(test.Date)) return;
        var key = Site(HmedStatus.EpisodeAtCutoff(p, test.Date));
        var value = HmedStatus.ReadViralLoad(test, detailFirst: false);
        if (value.HasTest) counts.Add("hmed.testIn", key, p.CaseCode);
        if (value.Suppressed) counts.Add("hmed.suppressedIn", key, p.CaseCode);
    }
}
