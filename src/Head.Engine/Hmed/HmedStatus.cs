using System.Text.RegularExpressions;
using Head.Domain.Js;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Hmed;

/// <summary>
/// Đợt điều trị của một bệnh nhân tại ngày chốt (<c>episodeAtCutoff</c> của HEAD 1.0): chính bệnh nhân, hoặc bệnh nhân với
/// các trường của đợt gần nhất bắt đầu trước ngày chốt chép đè lên (<c>{...patient, ...recent, arvDate, deathDate: ""}</c>),
/// kèm lần khám cuối trong đợt. Chỉ giữ các trường mà phần phân loại đọc.
/// </summary>
public sealed record HmedEpisodeView(
    bool? HasEpisode, bool StartsAfterCutoff, string PatientType, string StartDate, string TransferFromDate, string ArvDate,
    string FirstArvDate, string EndDate, string EndReason, string DeathDate, string LastVisitDate, string NextVisitDate)
{
    public string Facility { get; init; } = "";
    public string Province { get; init; } = "";

    /// <summary><c>{ hasEpisode: false, startsAfterCutoff: true }</c>: mọi đợt đều bắt đầu sau ngày chốt.</summary>
    public static readonly HmedEpisodeView AfterCutoff = new(false, true, "", "", "", "", "", "", "", "", "", "");

    public static HmedEpisodeView Of(HmedPatient p) => new(
        p.HasEpisode, false, p.PatientType, "", p.TransferFromDate, p.ArvDate, p.FirstArvDate, p.EndDate, p.EndReason, "",
        p.LastVisitDate, p.NextVisitDate) { Facility = p.Facility, Province = p.Province };
}

/// <summary>
/// Trạng thái điều trị HMED tại ngày chốt như HEAD 1.0 (<c>legacy/src/modules/linkage/engine.js</c>): <c>episodeAtCutoff</c>,
/// <c>classifyHmed</c>, <c>hmedArvAtCutoff</c>, <c>latestViralLoadAtCutoff</c>, nhóm đối tượng (<c>riskGroups</c>), nhóm tuổi,
/// ngày chốt mặc định.
/// </summary>
public static class HmedStatus
{
    public const string Active = "Đang điều trị";
    public const string TransferredIn = "Chuyển đến";
    public const string TransferredOut = "Chuyển đi";
    public const string Lost = "Bỏ trị / Mất dấu";
    public const string MissingVisit = "Thiếu ngày khám";
    public const string Dead = "Tử vong";
    public const string ArvUnknown = "Chưa xác định ARV tại ngày chốt";
    public const string Stopped = "Đã ngừng điều trị";
    public const string NoEpisode = "Chưa có đợt điều trị";

    /// <summary>Thứ tự trạng thái (<c>STATES</c> của engine.js, <c>STATUS6_ORDER</c> của hmed.js).</summary>
    public static readonly string[] Order = [Active, TransferredIn, TransferredOut, Lost, MissingVisit, Dead, NoEpisode, ArvUnknown, Stopped];

    /// <summary>Nhóm tuổi (<c>AGE_BANDS</c>).</summary>
    public static readonly string[] AgeBands = ["<18", "18–29", "30–44", "45–59", "60–74", "75+"];

    /// <summary>16 nhóm đối tượng và các cách ghi (<c>RISK_ALIASES</c>), giống nhau ở engine.js và hmed.js.</summary>
    public static readonly (string Label, string[] Aliases)[] RiskAliases =
    [
        ("MSM", ["msm", "dong gioi"]),
        ("NCMT", ["ncmt", "tcmt", "chich ma tuy"]),
        ("Tình dục khác giới", ["tinh duc khac gioi"]),
        ("Bạn tình/vợ chồng NN HIV", ["ban tinh/vo chong nn hiv", "ban tinh", "vo/chong", "vo, chong", "voi nguoi nhiem"]),
        ("Người bán dâm", ["ban dam", "mai dam"]),
        ("Người mua dâm", ["mua dam"]),
        ("PNMT", ["pnmt", "mang thai"]),
        ("Con của NN HIV", ["con cua nn hiv", "con cua nguoi nhiem"]),
        ("Bệnh nhân lao", ["benh nhan lao", "nguoi mac lao"]),
        ("Nghi ngờ AIDS", ["nghi ngo", "nghi aids"]),
        ("Người mắc STI", ["sti", "nhiem trung"]),
        ("Phạm nhân/trại viên", ["tu nhan", "pham nhan", "trai vien", "trai giam", "tam giam", "giao duong", "cai nghien"]),
        ("Người cho máu", ["cho mau", "hien mau"]),
        ("Khám tuyển NVQS", ["nvqs", "quan su"]),
        ("Khác", ["khac"]),
        (Unknown, ["khong ro", "chua ro"]),
    ];

    private static readonly Regex TransferIn = JsRegex.Create("^(benh nhan )?chuyen (tuyen|den)( |$)");
    private static readonly Regex DeadReason = JsRegex.Create("tu vong|da chet");
    private static readonly Regex OutReason = JsRegex.Create("chuyen di");
    private static readonly Regex LostReason = JsRegex.Create("bo tri|mat dau");
    private static readonly Regex RiskSplit = JsRegex.Create("[;|]");
    private static readonly Regex Undetected = JsRegex.Create("^(khong phat hien|khong tim thay|undetectable)( |$)");
    private static readonly Regex Amount = JsRegex.Create(@"^(<|≤)?\s*(\d+(?:[.,]\d+)*)(?:\s*(?:copies|copy|ban sao)(?:\s*\/\s*ml)?)?$");
    private static readonly Regex Thousands = JsRegex.Create(@"[.,](?=\d{3}(?:[.,]|$))");

    /// <summary><c>transferredIn</c>: loại bệnh nhân "Chuyển đến", "Chuyển tuyến".</summary>
    public static bool IsTransferredIn(string patientType) => TransferIn.IsMatch(Fold(patientType));

    /// <summary><c>episodeStart</c>.</summary>
    public static string EpisodeStart(string transferFromDate, string startDate, string arvDate, string firstArvDate) =>
        NormalizeDate(Or(transferFromDate, startDate, arvDate, firstArvDate));

    private static string EpisodeStart(HmedEpisodeView e) => EpisodeStart(e.TransferFromDate, e.StartDate, e.ArvDate, e.FirstArvDate);

    private static string EpisodeStart(HmedEpisode e) => EpisodeStart(e.TransferFromDate, e.StartDate, "", e.FirstArvDate);

    private static string Or(params string[] values)
    {
        foreach (var v in values)
        {
            if (v.Length > 0)
            {
                return v;
            }
        }

        return "";
    }

    /// <summary><c>defaultCutoff</c>: ngày khám mới nhất của danh sách (<paramref name="maxVisitDate"/> khi mảng có thuộc tính đó).</summary>
    public static string DefaultCutoff(IReadOnlyList<HmedPatient> patients, string? maxVisitDate = null) =>
        !string.IsNullOrEmpty(maxVisitDate)
            ? maxVisitDate
            : IsoMax(patients.SelectMany(p => p.VisitDates.Prepend(NormalizeDate(p.LastVisitDate))));

    /// <summary><c>resolveCutoff</c>: ngày chốt đã cho (phải hợp lệ), không có thì ngày chốt mặc định.</summary>
    public static string ResolveCutoff(IReadOnlyList<HmedPatient> patients, string? cutoffDate, string? maxVisitDate = null)
    {
        if (!string.IsNullOrEmpty(cutoffDate) && NormalizeDate(cutoffDate).Length == 0)
        {
            throw new ArgumentException("Ngày chốt số liệu không hợp lệ.", nameof(cutoffDate));
        }

        var d = NormalizeDate(cutoffDate);
        return d.Length > 0 ? d : DefaultCutoff(patients, maxVisitDate);
    }

    /// <summary><c>episodeAtCutoff</c>.</summary>
    public static HmedEpisodeView EpisodeAtCutoff(HmedPatient patient, string cutoff)
    {
        var self = HmedEpisodeView.Of(patient);
        if (cutoff.Length == 0)
        {
            return self;
        }

        var start = EpisodeStart(self);
        var currentVisit = NormalizeDate(patient.LastVisitDate);
        if ((start.Length == 0 || Le(start, cutoff)) && Le(currentVisit, cutoff))
        {
            return self;
        }

        var episode = self;
        if (Gt(start, cutoff))
        {
            HmedEpisode? recent = null;
            string recentRank = "";
            foreach (var item in patient.EpisodeHistory)
            {
                var begin = EpisodeStart(item);
                if (begin.Length == 0 || !Le(begin, cutoff))
                {
                    continue;
                }

                // past.reduce((best, item) => rank(item).localeCompare(rank(best)) >= 0 ? item : best)
                var rank = HmedMerge.EpisodeRankOf(item);
                if (recent is null || JsCollator.Compare(rank, recentRank) >= 0)
                {
                    recent = item;
                    recentRank = rank;
                }
            }

            if (recent is null)
            {
                return HmedEpisodeView.AfterCutoff;
            }

            episode = new HmedEpisodeView(
                patient.HasEpisode, false, recent.PatientType, recent.StartDate, recent.TransferFromDate, EpisodeStart(recent),
                recent.FirstArvDate, recent.EndDate, recent.EndReason, "", recent.LastVisitDate, recent.NextVisitDate) { Facility = recent.Facility, Province = recent.Province };
        }

        HmedVisit? visit = null;
        foreach (var item in patient.Visits)
        {
            var inEpisode = item.Date.Length > 0 && Le(item.Date, cutoff) &&
                (episode.ArvDate.Length == 0 || Ge(item.Date, episode.ArvDate)) &&
                (item.StartDate.Length == 0 || episode.ArvDate.Length == 0 || item.StartDate == episode.ArvDate);
            if (inEpisode && (visit is null || Gt(item.Date, visit.Date)))
            {
                visit = item;
            }
        }

        if (episode.LastVisitDate.Length > 0 && Le(episode.LastVisitDate, cutoff) && (visit is null || Gt(episode.LastVisitDate, visit.Date)))
        {
            return episode;
        }

        return episode with { LastVisitDate = visit?.Date ?? "", NextVisitDate = visit?.NextDate ?? "" };
    }

    /// <summary><c>hmedEndingAtCutoff</c>: trạng thái kết thúc đợt tại ngày chốt; chưa kết thúc thì "".</summary>
    public static string EndingAtCutoff(HmedEpisodeView episode, string cutoff, string dataCutoff)
    {
        var end = NormalizeDate(Or(episode.DeathDate, episode.EndDate));
        var reason = Fold(episode.EndReason);
        if ((end.Length > 0 && Gt(end, cutoff)) || (end.Length == 0 && reason.Length == 0))
        {
            return "";
        }

        if (end.Length == 0 && dataCutoff.Length > 0 && Lt(cutoff, dataCutoff))
        {
            return ArvUnknown;
        }

        if (NormalizeDate(episode.DeathDate).Length > 0 || DeadReason.IsMatch(reason))
        {
            return Dead;
        }

        if (OutReason.IsMatch(reason))
        {
            return TransferredOut;
        }

        return LostReason.IsMatch(reason) ? Lost : Stopped;
    }

    /// <summary><c>hmedArvAtCutoff</c>: "active", "inactive" hoặc "unknown".</summary>
    public static string ArvAtCutoff(HmedPatient patient, string cutoff, string dataCutoff)
    {
        var episode = EpisodeAtCutoff(patient, cutoff);
        var start = EpisodeStart(episode);
        if (episode.HasEpisode == false || start.Length == 0 || Gt(start, cutoff))
        {
            return "inactive";
        }

        var ending = EndingAtCutoff(episode, cutoff, dataCutoff);
        return ending == ArvUnknown ? "unknown" : ending.Length > 0 ? "inactive" : "active";
    }

    /// <summary>
    /// <c>classifyHmed(patient, cutoffDate, dataCutoffDate)</c>. Không có ngày dữ liệu thì lấy ngày khám cuối của chính bệnh
    /// nhân (bệnh nhân không có trường <c>maxVisitDate</c>).
    /// </summary>
    public static string Classify(HmedPatient patient, string? cutoffDate, string? dataCutoffDate = null)
    {
        var dataCutoff = NormalizeDate(dataCutoffDate);
        if (dataCutoff.Length == 0)
        {
            dataCutoff = NormalizeDate(patient.LastVisitDate);
        }

        var cutoff = NormalizeDate(cutoffDate);
        if (cutoff.Length == 0)
        {
            cutoff = dataCutoff;
        }

        var episode = EpisodeAtCutoff(patient, cutoff);
        var hasEpisode = episode.HasEpisode ??
            (episode.EndReason.Length > 0 || episode.PatientType.Length > 0 || episode.ArvDate.Length > 0 || episode.LastVisitDate.Length > 0);
        if (!hasEpisode)
        {
            return NoEpisode;
        }

        var ending = EndingAtCutoff(episode, cutoff, dataCutoff);
        if (ending.Length > 0)
        {
            return ending;
        }

        var appointment = NormalizeDate(episode.NextVisitDate);
        var visit = NormalizeDate(episode.LastVisitDate);
        if (visit.Length == 0 && appointment.Length == 0)
        {
            return MissingVisit;
        }

        if (DaysBetween(appointment, cutoff) > 90 && (visit.Length == 0 || Le(visit, appointment)))
        {
            return Lost;
        }

        return IsTransferredIn(episode.PatientType) ? TransferredIn : Active;
    }

    /// <summary><c>latestViralLoadAtCutoff</c>: kết quả tải lượng virus mới nhất có ngày không sau ngày chốt.</summary>
    public static HmedLab? LatestViralLoadAtCutoff(HmedPatient patient, string cutoff)
    {
        if (cutoff.Length == 0)
        {
            return null;
        }

        HmedLab? latest = null;
        var summary = new HmedLab { Date = patient.VlDate, Result = patient.Vl };
        foreach (var lab in patient.ViralLoads.Append(patient.LastVL).Append(summary))
        {
            var date = NormalizeDate(lab?.Date);
            if (lab is null || date.Length == 0 || Gt(date, cutoff) || (latest is not null && Ge(latest.Date, date)))
            {
                continue;
            }

            if (lab.Result.Length > 0 || !string.IsNullOrEmpty(lab.Detail))
            {
                latest = new HmedLab { Date = date, Result = lab.Result, Detail = lab.Detail };
            }
        }

        return latest;
    }

    /// <summary>Kết quả đọc một lần xét nghiệm tải lượng virus (<c>vlMeasure</c>, <c>parseVlInfo</c>).</summary>
    public readonly record struct VlReading(bool HasTest, bool Undetected, bool Suppressed, bool Measurable);

    /// <summary>
    /// Đọc kết quả tải lượng virus: không phát hiện, hoặc số bản sao (&lt;1.000 là ức chế). <paramref name="detailFirst"/>:
    /// hmed.js lấy <c>detail ?? result</c> (chi tiết rỗng vẫn được lấy), engine.js lấy chi tiết hoặc kết quả đầu tiên khác rỗng.
    /// </summary>
    public static VlReading ReadViralLoad(HmedLab? lab, bool detailFirst)
    {
        var undetected = Undetected.IsMatch(Fold(lab?.Result));
        var measurement = lab is null ? "" : detailFirst ? lab.Detail ?? lab.Result : !string.IsNullOrEmpty(lab.Detail) ? lab.Detail : lab.Result;
        var amount = Amount.Match(Fold(measurement));
        double? number = amount.Success
            ? JsString.ToNumber(ReplaceFirstComma(Thousands.Replace(amount.Groups[2].Value, "")))
            : null;
        var suppressed = undetected || (number is { } n && (n < 1000 || (n == 1000 && amount.Groups[1].Value == "<")));
        return new VlReading(lab is not null, undetected, suppressed, undetected || number is not null);
    }

    private static string ReplaceFirstComma(string s)
    {
        var i = s.IndexOf(',', StringComparison.Ordinal);
        return i < 0 ? s : s[..i] + "." + s[(i + 1)..];
    }

    /// <summary><c>riskGroups</c> (engine.js), <c>normalizeRiskList</c> (hmed.js): các nhóm đối tượng theo thứ tự danh mục.</summary>
    public static List<string> RiskGroups(string risk)
    {
        if (IsUnknown(risk))
        {
            return [];
        }

        var groups = new HashSet<string>(StringComparer.Ordinal);
        foreach (var part in RiskSplit.Split(Clean(risk)))
        {
            if (part.Length == 0)
            {
                continue;
            }

            var term = Fold(part);
            if (IsUnknown(term))
            {
                groups.Add(Unknown);
                continue;
            }

            if (term.Contains("nguoi nguy co cao", StringComparison.Ordinal))
            {
                groups.Add("Khác");
                continue;
            }

            var hit = RiskAliases.FirstOrDefault(r => Fold(r.Label) == term || r.Aliases.Any(a => term.Contains(a, StringComparison.Ordinal)));
            groups.Add(hit.Label ?? "Khác");
        }

        return RiskAliases.Select(r => r.Label).Where(groups.Contains).ToList();
    }

    /// <summary><c>ageBand(year, date)</c>: nhóm tuổi theo năm của ngày chốt.</summary>
    public static string AgeBand(int? birthYear, string date)
    {
        if (birthYear is not { } year || year == 0 || date.Length == 0)
        {
            return Unknown;
        }

        var age = JsString.ToNumber(JsString.Slice(date, 0, 4)) - year;
        if (double.IsNaN(age) || age < 0)
        {
            return Unknown;
        }

        return age < 18 ? "<18" : age < 30 ? "18–29" : age < 45 ? "30–44" : age < 60 ? "45–59" : age < 75 ? "60–74" : "75+";
    }

    /// <summary><c>monthAnniversary</c>: cùng ngày sau <paramref name="months"/> tháng (ngày cuối tháng nếu tháng ngắn hơn).</summary>
    public static string MonthAnniversary(string date, int months)
    {
        var parts = date.Split('-');
        var year = (int)JsString.ToNumber(parts[0]);
        var month = (int)JsString.ToNumber(parts[1]);
        var day = (int)JsString.ToNumber(parts[2]);
        var total = (year * 12) + (month - 1) + months;
        var y = (int)Math.Floor(total / 12.0);
        var m = total - (y * 12) + 1;
        return FormatDate(y, m, Math.Min(day, DateTime.DaysInMonth(y, m)));
    }

    // So sánh chuỗi như JS (theo đơn vị UTF-16).
    internal static bool Lt(string a, string b) => string.CompareOrdinal(a, b) < 0;

    internal static bool Le(string a, string b) => string.CompareOrdinal(a, b) <= 0;

    internal static bool Gt(string a, string b) => string.CompareOrdinal(a, b) > 0;

    internal static bool Ge(string a, string b) => string.CompareOrdinal(a, b) >= 0;
}
