using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Hmed;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Linkage;

/// <summary>So sánh một trường giữa hai hệ thống: missingBoth, missingOne, equal, different.</summary>
public static class Compare
{
    public static string Of(string left, string right) =>
        left.Length == 0 && right.Length == 0 ? "missingBoth" :
        left.Length == 0 || right.Length == 0 ? "missingOne" :
        left == right ? "equal" : "different";
}

/// <summary>So sánh địa chỉ (tỉnh, xã) của một cặp.</summary>
public sealed record AreaCheck(string Province, string Commune, bool Mismatch);

/// <summary>Kết quả <c>crossCheck</c> của một cặp.</summary>
public sealed record CrossCheckResult(
    string Cmnd,
    AreaCheck Permanent,
    AreaCheck Current,
    string Risk,
    string DxDate,
    double? DxDateDeltaDays,
    string HivStatus,
    string HivStatusSource,
    string HivTreatment,
    string HmedStatus,
    IReadOnlyList<string> Flags,
    IReadOnlyList<string> StatusFlags);

/// <summary>Các trường của một bên hiện trong bảng so sánh song song (<c>fieldView</c> của tab Ghép nối).</summary>
public sealed record LinkFieldView(string Sex, int? BirthYear, string DxDate, string ArvDate, string Permanent, string Current, string Risk);

/// <summary>Một dòng của bảng so sánh song song: cặp, hai bên, bệnh nhân HMED dùng CMND 9 số, kết quả đối soát.</summary>
public sealed record LinkComparison(
    int HivIdx,
    int HmedIdx,
    int Tier,
    string TierLabel,
    string MatchType,
    LinkFieldView Left,
    LinkFieldView Right,
    bool Cmnd9,
    CrossCheckResult Check);

/// <summary>
/// Trạng thái sống còn, điều trị của hồ sơ HIV INFO tại ngày chốt và đối soát chéo một cặp HIV INFO – HMED, như
/// <c>classifyLifeAtCutoff</c>, <c>classifyArvAtCutoff</c>, <c>crossCheck</c> của HEAD 1.0.
/// </summary>
public static class LinkCheck
{
    public const string Alive = "Còn sống";

    /// <summary>Các cảnh báo đối soát (<c>FLAGS</c>).</summary>
    public static class Flags
    {
        public const string CmndConflict = "Mâu thuẫn số CMND giữa 2 hệ thống";
        public const string CmndMissing = "Chưa đồng bộ số CMND";
        public const string Permanent = "Chưa khớp Địa chỉ Thường trú";
        public const string Current = "Chưa khớp Địa chỉ Hiện tại / Tạm trú";
        public const string Risk = "Chưa khớp Nhóm đối tượng";
        public const string DxDate = "Lệch Ngày xét nghiệm khẳng định";
        public const string HmedDeath = "Tử vong cộng đồng chưa báo cáo HIV INFO";
        public const string Lost = "Bỏ trị/mất dấu ở OPC, cần rà soát tử vong trong cộng đồng";
        public const string HivDeath = "HIV INFO đã tử vong, HMED vẫn đang điều trị";
        public const string EarlyArv = "ARV trước XNKĐ";
    }

    private static readonly Regex DeadStatus = JsRegex.Create("^(tuvong|datuvong|dachet|dead)$");
    private static readonly Regex TerminalArt = JsRegex.Create("^(?:da)?(botri|matdau|chuyendi|ngung|tamngung|dungdieutri|tuvong|dachet|dead|stopped|lost|transferredout)");
    private static readonly Regex RecordedArtText = JsRegex.Create("^(dang dieu tri|dang dung arv|chuyen den)( |$)");
    private static readonly Regex OnTreatment = JsRegex.Create("^dang dieu tri");
    private static readonly Regex NotTreated = JsRegex.Create("^(chua dieu tri|khong dieu tri)( |$)");
    private static readonly Regex Nine = JsRegex.Create("^[0-9]{9}$");

    /// <summary><c>isManaged</c>: đang điều trị hoặc chuyển đến.</summary>
    public static bool IsManaged(string status) => status is HmedStatus.Active or HmedStatus.TransferredIn;

    /// <summary>
    /// <c>classifyLifeAtCutoff</c>: "out" (chưa khẳng định tại ngày chốt), "unknown" (tử vong không rõ ngày), "dead",
    /// "alive".
    /// </summary>
    public static string Life(HivLinkRecord row, string? cutoff)
    {
        var t = NormalizeDate(cutoff);
        if (t.Length == 0 || row.DxDate.Length == 0 || HmedStatus.Gt(row.DxDate, t))
        {
            return "out";
        }

        if (row.DeathDateInvalid ||
            (row.DeathDate.Length > 0 ? HmedStatus.Lt(row.DeathDate, row.DxDate) : DeadStatus.IsMatch(Key(row.Status))))
        {
            return "unknown";
        }

        return row.DeathDate.Length > 0 && HmedStatus.Le(row.DeathDate, t) ? "dead" : "alive";
    }

    /// <summary><c>lifeLabelAtCutoff</c>.</summary>
    public static string LifeLabel(HivLinkRecord row, string? cutoff) => Life(row, cutoff) switch
    {
        "out" => "Ngoài quần thể tại ngày chốt",
        "alive" => Alive,
        "dead" => HmedStatus.Dead,
        _ => "Tử vong không rõ ngày",
    };

    /// <summary>
    /// <c>classifyArvAtCutoff</c>: "active", "inactive" hoặc "unknown" (trạng thái điều trị là kết thúc nhưng không có
    /// ngày, và ngày chốt trước ngày dữ liệu).
    /// </summary>
    public static string Arv(HivLinkRecord row, string? cutoff, string? dataCutoff)
    {
        var t = NormalizeDate(cutoff);
        if (Life(row, t) != "alive" || HmedStatus.Gt(row.ArvDate, t))
        {
            return "inactive";
        }

        var started = row.ArvDate.Length > 0 && HmedStatus.Ge(row.ArvDate, row.DxDate);
        if (row.ArvEndDate.Length > 0)
        {
            return started && HmedStatus.Gt(row.ArvEndDate, t) ? "active" : "inactive";
        }

        if (TerminalArt.IsMatch(Key(row.TreatStatus)))
        {
            return HmedStatus.Lt(t, NormalizeDate(dataCutoff)) ? "unknown" : "inactive";
        }

        return started ? "active" : "inactive";
    }

    /// <summary><c>recordedArt</c>: HIV INFO ghi đang điều trị, đang dùng ARV hoặc chuyển đến.</summary>
    public static bool RecordedArt(HivLinkRecord row) => RecordedArtText.IsMatch(Fold(row.TreatStatus));

    /// <summary><c>crossCheck({hiv, hmed, cutoffDate})</c>.</summary>
    public static CrossCheckResult CrossCheck(HivLinkRecord hiv, HmedPatient hmed, string? cutoffDate)
    {
        var leftCmnd = Nine.IsMatch(hiv.Cmnd) ? hiv.Cmnd : "";
        var rightCmnd = new[] { NormalizeId(hmed.Cmnd), NormalizeId(hmed.Id) }.FirstOrDefault(Nine.IsMatch) ?? "";
        var cmnd = Compare.Of(leftCmnd, rightCmnd);
        AreaCheck Area(string lp, string lc, string rp, string rc)
        {
            var province = Compare.Of(NormalizeAddress(lp), NormalizeAddress(rp));
            var commune = Compare.Of(NormalizeAddress(lc), NormalizeAddress(rc));
            return new AreaCheck(province, commune, province == "different" || commune == "different");
        }

        var permanent = Area(hiv.PermProvince, hiv.PermCommune, hmed.PermProvince, hmed.PermCommune);
        var current = Area(hiv.CurProvince, hiv.CurCommune, hmed.CurProvince, hmed.CurCommune);
        var risk = Compare.Of(string.Join("|", HmedStatus.RiskGroups(hiv.Risk)), string.Join("|", HmedStatus.RiskGroups(hmed.Risk)));
        var opcDx = NormalizeDate(hmed.DxDate);
        var dxDate = Compare.Of(hiv.DxDate, opcDx);
        var delta = DaysBetween(hiv.DxDate, opcDx);
        var hivStatus = LifeLabel(hiv, NormalizeDate(cutoffDate));
        var hmedStatus = HmedStatus.Classify(hmed, cutoffDate);
        var hmedArv = NormalizeDate(hmed.FirstArvDate.Length > 0 ? hmed.FirstArvDate : hmed.ArvDate);
        var dxRef = opcDx.Length > 0 ? opcDx : hiv.DxDate;
        var arvBeforeDx = (hiv.ArvDate.Length > 0 && hiv.DxDate.Length > 0 && HmedStatus.Lt(hiv.ArvDate, hiv.DxDate)) ||
            (hmedArv.Length > 0 && dxRef.Length > 0 && HmedStatus.Lt(hmedArv, dxRef));
        var onTreatment = OnTreatment.IsMatch(Fold(hiv.TreatStatus));
        var recorded = RecordedArt(hiv);
        var statusFlags = new List<string>();
        void Add(bool when, string flag)
        {
            if (when && flag.Length > 0)
            {
                statusFlags.Add(flag);
            }
        }

        Add(hmedStatus == HmedStatus.Dead, hivStatus == Alive ? Flags.HmedDeath :
            hivStatus != HmedStatus.Dead && onTreatment ? "HIV INFO ghi đang điều trị, HMED tử vong" : "");
        Add((hivStatus == Alive || onTreatment) && hmedStatus == HmedStatus.Lost, Flags.Lost);
        Add(hivStatus == HmedStatus.Dead && IsManaged(hmedStatus), Flags.HivDeath);
        Add(recorded && hmedStatus == HmedStatus.TransferredOut, "HIV INFO ghi đang điều trị, HMED đã chuyển đi");
        Add(recorded && hmedStatus == HmedStatus.MissingVisit, "HIV INFO ghi đang điều trị, HMED thiếu ngày khám");
        Add(recorded && hmedStatus == HmedStatus.NoEpisode, "HIV INFO ghi đang điều trị, HMED chưa có đợt điều trị");
        Add(arvBeforeDx, Flags.EarlyArv);

        var flags = new List<string>();
        if (cmnd == "different")
        {
            flags.Add(Flags.CmndConflict);
        }

        if (cmnd == "missingOne")
        {
            flags.Add(Flags.CmndMissing);
        }

        if (permanent.Mismatch)
        {
            flags.Add(Flags.Permanent);
        }

        if (current.Mismatch)
        {
            flags.Add(Flags.Current);
        }

        if (risk is "different" or "missingOne")
        {
            flags.Add(Flags.Risk);
        }

        if (dxDate is "different" or "missingOne")
        {
            flags.Add(Flags.DxDate);
        }

        flags.AddRange(statusFlags);
        var hivTreatment = recorded ? HmedStatus.Active : NotTreated.IsMatch(Fold(hiv.TreatStatus)) ? "Chưa điều trị" : "";
        return new CrossCheckResult(cmnd, permanent, current, risk, dxDate, delta, hivStatus, hiv.Status, hivTreatment, hmedStatus, flags, statusFlags);
    }

    private static string Join(string commune, string province) =>
        string.Join(", ", new[] { commune, province }.Where(s => s.Length > 0));

    /// <summary><c>fieldView</c> của hồ sơ HIV INFO.</summary>
    public static LinkFieldView View(HivLinkRecord r) => new(
        r.Sex, r.BirthYear, r.DxDate, r.ArvDate, Join(r.PermCommune, r.PermProvince), Join(r.CurCommune, r.CurProvince),
        string.Join(", ", HmedStatus.RiskGroups(r.Risk)));

    /// <summary><c>fieldView</c> của bệnh nhân HMED.</summary>
    public static LinkFieldView View(HmedPatient p) => new(
        p.Sex, p.BirthYear, p.DxDate, p.FirstArvDate.Length > 0 ? p.FirstArvDate : p.ArvDate,
        Join(p.PermCommune, p.PermProvince), Join(p.CurCommune, p.CurProvince), string.Join(", ", HmedStatus.RiskGroups(p.Risk)));

    /// <summary>Bảng so sánh song song của các cặp (lệnh "link" của tab Ghép nối).</summary>
    public static List<LinkComparison> Comparisons(
        IReadOnlyList<HivLinkRecord> hiv, IReadOnlyList<HmedPatient> patients, LinkResult link, string? cutoffDate) =>
        [.. link.Pairs.Select(pair =>
        {
            var left = hiv[pair.HivIdx];
            var right = patients[pair.HmedIdx];
            return new LinkComparison(pair.HivIdx, pair.HmedIdx, pair.Tier, pair.TierLabel, pair.MatchType, View(left), View(right),
                right.IdCheck.Kind == "CMND9", CrossCheck(left, right, cutoffDate));
        })];
}
