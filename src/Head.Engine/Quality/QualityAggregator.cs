using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Dates;
using Head.Engine.Intake;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Quality;

/// <summary>Trạng thái trùng lặp mà tổng hợp chất lượng đọc theo số dòng nguồn.</summary>
/// <param name="DedupStepBySrc">Dòng bị gộp và bước gộp (<c>nn</c>): CCCD, CMND, XNKĐ.</param>
/// <param name="CccdSame">Dòng trùng CCCD khác người (<c>Mn</c>).</param>
/// <param name="SuspectGroupBySrc">Dòng nghi trùng Họ tên + Năm sinh + Giới và mã nhóm (<c>zzSuspectHtnsg.bySrc</c>).</param>
public sealed record DuplicateState(
    IReadOnlyDictionary<int, string> DedupStepBySrc,
    IReadOnlySet<int> CccdSame,
    IReadOnlyDictionary<int, int> SuspectGroupBySrc)
{
    /// <summary>Trạng thái lấy từ kết quả nạp dữ liệu, như hàm <c>Bi</c> đặt các biến toàn cục.</summary>
    public static DuplicateState From(IntakeResult intake)
    {
        var steps = new Dictionary<int, string>();
        foreach (var group in intake.Dedup.Audit)
        {
            foreach (var src in group.Removed)
            {
                steps[src] = group.Step;
            }
        }

        return new DuplicateState(
            steps,
            intake.Cccd.Same.ToHashSet(),
            intake.Suspect.BySrc.ToDictionary(e => e.Key, e => e.Value.GroupId));
    }

    /// <summary><c>An</c>: dòng bị gộp trùng, trùng CCCD khác người hoặc nghi trùng.</summary>
    public bool IsDuplicateRelated(int src) =>
        DedupStepBySrc.ContainsKey(src) || CccdSame.Contains(src) || SuspectGroupBySrc.ContainsKey(src);
}

/// <summary>Tóm tắt hồ sơ nghi trùng (<c>summarizeSuspectDuplicates</c>).</summary>
/// <param name="Total">Số hồ sơ thô có ít nhất một dấu hiệu trùng.</param>
/// <param name="Detail">Ghi chú theo loại ("gộp 3 bước: 12; xung đột CCCD: 3").</param>
public sealed record SuspectDuplicateSummary(int Total, string Detail, int Merged, int Conflict, int Htnsg, int HtnsgGroups, int HivFlag);

/// <summary>Số hồ sơ theo nơi lấy máu và năm XNKĐ, trong nhóm lao/nghi AIDS được làm XNNM.</summary>
public sealed record SiteYearCount(string Site, int Year, int Count);

/// <summary>Chỉ số chất lượng của một xã (<c>cq</c>), chỉ tính hồ sơ còn sống tại ngày chốt.</summary>
/// <param name="CommuneKey">"Tỉnh|Xã".</param>
/// <param name="Alive">Số hồ sơ còn sống.</param>
/// <param name="NoIdNumber">Thiếu cả CCCD và CMND.</param>
/// <param name="RouteIssue">Đường lây không rõ hoặc không phù hợp với đối tượng.</param>
/// <param name="ResidenceUnknown">Hiện trạng cư trú hiện tại trống, không rõ hoặc không có thực tế.</param>
/// <param name="AnyIssue">Có cờ lỗi logic hoặc liên quan trùng lặp.</param>
public sealed record CommuneQuality(string CommuneKey, int Alive, int NoIdNumber, int RouteIssue, int ResidenceUnknown, int AnyIssue);

/// <summary>Kết quả tổng hợp chất lượng dữ liệu (đối tượng do hàm <c>Re</c> của HEAD 1.0 trả về).</summary>
public sealed class QualitySummary
{
    /// <summary><c>n</c>: số hồ sơ thô được xét.</summary>
    public int Records { get; internal set; }

    /// <summary><c>al</c>: số hồ sơ còn sống tại ngày chốt.</summary>
    public int Alive { get; internal set; }

    /// <summary><c>dup</c>: số dòng bị gộp ở bước CCCD, CMND, XNKĐ.</summary>
    public int[] Dedup { get; } = new int[3];

    /// <summary><c>conf</c>: trùng CCCD khác người.</summary>
    public int CccdConflict { get; internal set; }

    /// <summary><c>suspHtnsg</c>: hồ sơ nghi trùng Họ tên + Năm sinh + Giới.</summary>
    public int SuspectHtnsg { get; internal set; }

    /// <summary><c>suspHtnsgGroups</c>: số nhóm nghi trùng khác nhau.</summary>
    public int SuspectHtnsgGroups { get; internal set; }

    /// <summary><c>susp</c>: cột Nghi trùng của HIV INFO có giá trị có/nghi/yes/1/true.</summary>
    public int SuspectFlag { get; internal set; }

    /// <summary><c>anyF</c>: có cờ lỗi logic hoặc liên quan trùng lặp.</summary>
    public int AnyIssue { get; internal set; }

    /// <summary><c>alAnyF</c>: như <see cref="AnyIssue"/>, trong hồ sơ còn sống.</summary>
    public int AliveAnyIssue { get; internal set; }

    /// <summary>
    /// <c>miss</c>: 7 mục thiếu thông tin trên hồ sơ còn sống: CCCD và CMND, Xã/Phường hiện tại, HTCT tỉnh hiện tại,
    /// HTCT tỉnh thường trú, Dân tộc, Đối tượng, Đường lây (không rõ hoặc không phù hợp). Mục không có cột thì không đếm.
    /// </summary>
    public int[] Missing { get; } = new int[7];

    /// <summary><c>cin</c>: CCCD sai định dạng (hồ sơ còn sống).</summary>
    public int CccdInvalid { get; internal set; }

    /// <summary><c>cpres</c>: có CCCD (hồ sơ còn sống).</summary>
    public int CccdPresent { get; internal set; }

    /// <summary><c>lg</c>: số hồ sơ còn sống theo từng cờ lỗi logic.</summary>
    public int[] Logic { get; } = new int[LogicFlags.Names.Count];

    /// <summary><c>lgT</c>: số hồ sơ theo từng cờ lỗi logic, mọi hồ sơ.</summary>
    public int[] LogicTotal { get; } = new int[LogicFlags.Names.Count];

    /// <summary><c>lgAny</c>: hồ sơ còn sống có ít nhất một cờ lỗi logic.</summary>
    public int LogicAny { get; internal set; }

    /// <summary><c>tb</c>: hồ sơ còn sống, XNKĐ từ 2017, đối tượng lao hoặc nghi AIDS.</summary>
    public int TbOrAids { get; internal set; }

    /// <summary><c>tbc</c>: trong <see cref="TbOrAids"/>, đồng ý làm XNNM.</summary>
    public int TbOrAidsConsent { get; internal set; }

    /// <summary><c>sites</c>: theo nơi lấy máu và năm XNKĐ, thứ tự xuất hiện.</summary>
    public List<SiteYearCount> Sites { get; } = [];

    /// <summary><c>dl</c>: thời gian từ XNKĐ đến chuyển GSCB: ≤7, 8–30, 31–90, &gt;90 ngày.</summary>
    public int[] TransferDelay { get; } = new int[4];

    /// <summary><c>dln</c>: hồ sơ có XNKĐ trong khoảng 12 tháng tính thời gian chuyển GSCB.</summary>
    public int TransferBase { get; internal set; }

    /// <summary><c>cq</c>: chất lượng theo xã, thứ tự xuất hiện.</summary>
    public List<CommuneQuality> Communes { get; } = [];
}

/// <summary>Tổng hợp chất lượng dữ liệu của HEAD 1.0 (hàm <c>Re</c> và <c>Gi</c>, <c>Hi</c>, <c>De</c>, <c>zzRt</c>).</summary>
/// <param name="columns">Cột của bảng, theo chỉ số của dòng gốc.</param>
/// <param name="map">Cột nhận diện được.</param>
/// <param name="flags">Bộ tính cờ lỗi logic (dùng lại kiểm tra đối tượng và đường lây).</param>
public sealed partial class QualityAggregator(IReadOnlyList<string> columns, ColumnMap map, LogicFlags flags)
{
    /// <summary><c>Ii</c>: mã tỉnh hợp lệ ở 3 số đầu của CCCD.</summary>
    private static readonly HashSet<string> CccdProvinceCodes = new(
        ("001 002 004 006 008 010 011 012 014 015 017 019 020 022 024 025 026 027 030 031 033 034 035 036 037 038 040 042 044 "
         + "045 046 048 049 051 052 054 056 058 060 062 064 066 067 068 070 072 074 075 077 079 080 082 083 084 086 087 089 091 "
         + "092 093 094 095 096").Split(' '),
        StringComparer.Ordinal);

    private static readonly Regex Whitespace = JsRegex.Create("\\s+");
    private static readonly Regex SuspectYes = JsRegex.Create("có|nghi|yes|1|true", ignoreCase: true);
    private static readonly Regex TbOrAidsRisk = JsRegex.Create("lao|nghi ngờ.*aids|triệu chứng.*aids", ignoreCase: true);
    private static readonly Regex Consent = JsRegex.Create("^(có|co|yes|1|true)$", ignoreCase: true);

    [GeneratedRegex("^[0-9]{12}\\z", RegexOptions.CultureInvariant)]
    private static partial Regex TwelveDigits();

    [GeneratedRegex("^[0-9]{4}\\z", RegexOptions.CultureInvariant)]
    private static partial Regex FourDigits();

    private readonly Dictionary<string, int> index = columns
        .Select((c, i) => (c, i))
        .GroupBy(x => x.c, StringComparer.Ordinal)
        .ToDictionary(g => g.Key, g => g.First().i, StringComparer.Ordinal);

    /// <summary><c>N(t, field)</c> với tên cột của trường: null khi trường không có cột, khóa không có hoặc ô null.</summary>
    private string? N(CaseRecord t, string colName) =>
        colName.Length > 0 && index.TryGetValue(colName, out var i) ? t.Raw.Get(i) : null;

    /// <summary>Ô gốc của trường (<c>N</c>), cho các phần khác của lõi (tab Vấn đề).</summary>
    internal string? Cell(CaseRecord t, string colName) => N(t, colName);

    /// <summary>Cột nhận diện được của bảng.</summary>
    internal ColumnMap Map => map;

    private static bool Unknown(string? v) => HivClassifier.IsUnknownValue(v);

    /// <summary><c>Hi</c>: CCCD sai định dạng (không đủ 12 số, mã tỉnh sai, số giới tính hoặc năm sinh không khớp).</summary>
    public bool InvalidCccd(CaseRecord t)
    {
        // KB-08: cột "Số giấy tờ" chứa chung CCCD và CMND 9/12 số nên không áp kiểm định dạng CCCD.
        if (!map.HasDedicatedCccd)
        {
            return false;
        }

        var e = Whitespace.Replace(TextNormalizer.Clean(N(t, map.Cccd)), "");
        if (e.Length == 0)
        {
            return false;
        }

        if (!TwelveDigits().IsMatch(e) || !CccdProvinceCodes.Contains(e[..3]))
        {
            return true;
        }

        var n = TextNormalizer.AlnumKey(N(t, map.Sex));
        var i = e[3];
        if (((n is "nam" or "male") && i is not ('0' or '2')) || ((n is "nu" or "female") && i is not ('1' or '3')))
        {
            return true;
        }

        var s = JsString.Trim(N(t, map.Birth) ?? "");
        return FourDigits().IsMatch(s) && s[^2..] != e[4..6];
    }

    /// <summary><c>De</c>: hiện trạng cư trú tỉnh hiện tại trống, chưa rõ, không rõ hoặc không (có) thực tế.</summary>
    private bool ResidenceUnknown(CaseRecord t)
    {
        var e = TextNormalizer.AlnumKey(N(t, map.ResCurrent));
        return e.Length == 0 || e.Contains("chuaro", StringComparison.Ordinal) || e.Contains("chuaxacdinh", StringComparison.Ordinal)
            || e.Contains("khongro", StringComparison.Ordinal) || e.Contains("khongthucte", StringComparison.Ordinal)
            || e.Contains("khongcothucte", StringComparison.Ordinal);
    }

    private static readonly Regex LostOrUnknownResidence = JsRegex.Create("mất dấu|mat dau|không xác định|khong xac dinh", ignoreCase: true);

    /// <summary>
    /// Hồ sơ cần rà soát hiện trạng cư trú ở báo cáo tuyến xã (<c>collectXaReportPayload</c>): <c>De</c>, hoặc hiện trạng
    /// cư trú tỉnh hiện tại ghi mất dấu, không xác định.
    /// </summary>
    public bool ResidenceForReview(CaseRecord t) =>
        ResidenceUnknown(t) || LostOrUnknownResidence.IsMatch(TextNormalizer.Clean(N(t, map.ResCurrent)));

    /// <summary>
    /// <c>summarizeSuspectDuplicates</c>: số hồ sơ thô liên quan trùng lặp (gộp 3 bước, trùng CCCD khác người, nghi trùng Họ
    /// tên + Năm sinh + Giới, cờ nghi trùng của HIV INFO; mỗi hồ sơ đếm một lần) và ghi chú theo loại.
    /// </summary>
    public SuspectDuplicateSummary SuspectDuplicates(IEnumerable<CaseRecord> raw, DuplicateState state)
    {
        int total = 0, merged = 0, conflict = 0, htnsg = 0, flag = 0;
        var groups = new HashSet<int>();
        foreach (var r in raw)
        {
            var any = false;
            if (state.DedupStepBySrc.ContainsKey(r.Src))
            {
                merged++;
                any = true;
            }

            if (state.CccdSame.Contains(r.Src))
            {
                conflict++;
                any = true;
            }

            if (state.SuspectGroupBySrc.TryGetValue(r.Src, out var group))
            {
                htnsg++;
                groups.Add(group);
                any = true;
            }

            if (map.SuspectedDuplicate.Length > 0 && SuspectYes.IsMatch(TextNormalizer.Clean(N(r, map.SuspectedDuplicate))))
            {
                flag++;
                any = true;
            }

            if (any)
            {
                total++;
            }
        }

        var notes = new List<string>();
        if (merged != 0)
        {
            notes.Add("gộp 3 bước: " + Epi.Kpi.Number(merged));
        }

        if (conflict != 0)
        {
            notes.Add("xung đột CCCD: " + Epi.Kpi.Number(conflict));
        }

        if (htnsg != 0)
        {
            notes.Add("HT+NS+Giới: " + Epi.Kpi.Number(htnsg));
        }

        if (flag != 0)
        {
            notes.Add("cờ HIV INFO: " + Epi.Kpi.Number(flag));
        }

        return new SuspectDuplicateSummary(
            total, notes.Count > 0 ? string.Join("; ", notes) : "Không có bản ghi nghi trùng", merged, conflict, htnsg, groups.Count, flag);
    }

    /// <summary><c>zzRt</c>: đường lây không rõ hoặc không phù hợp với đối tượng.</summary>
    private bool RouteIssue(CaseRecord t) =>
        HivClassifier.RouteGroup(N(t, map.Route)) == HivClassifier.Unknown || flags.RiskRouteMismatch(t);

    /// <summary>
    /// Bản đồ chất lượng (<c>St</c>): tệp có cột để tính chỉ số không (thiếu CCCD/CMND cần cả hai cột, đường lây cần cột
    /// đường lây, HTCT cần cột hiện trạng cư trú; cờ lỗi luôn tính được).
    /// </summary>
    public bool MapFieldAvailable(string field) => field switch
    {
        "missId" => map.Cccd.Length > 0 && map.Cmnd.Length > 0,
        "missRoute" => map.Route.Length > 0,
        "resReview" => map.ResCurrent.Length > 0,
        _ => true,
    };

    /// <summary>Bản đồ chất lượng (<c>St</c>): hồ sơ có vấn đề theo chỉ số đã chọn.</summary>
    public bool MapIssue(string field, CaseRecord t, DuplicateState state) => field switch
    {
        "missId" => Unknown(N(t, map.Cccd)) && Unknown(N(t, map.Cmnd)),
        "missRoute" => RouteIssue(t),
        "resReview" => ResidenceUnknown(t),
        _ => t.AnyLogic || state.IsDuplicateRelated(t.Src),
    };

    /// <summary><c>Gi</c>: 7 mục thiếu thông tin; null khi tệp không có cột của mục.</summary>
    private Func<CaseRecord, bool>?[] MissingChecks()
    {
        Func<CaseRecord, bool>? Col(string col) => col.Length > 0 ? t => Unknown(N(t, col)) : null;
        return
        [
            map.Cmnd.Length > 0 || map.Cccd.Length > 0 ? t => Unknown(N(t, map.Cmnd)) && Unknown(N(t, map.Cccd)) : null,
            Col(map.CommuneCurrent),
            Col(map.ResCurrent),
            Col(map.ResPermanent),
            Col(map.Ethnicity),
            Col(map.Risk),
            map.Route.Length > 0 ? RouteIssue : null,
        ];
    }

    private static double LocalMs(DateOnly d) => JsLocalTime.FromLocal(d.Year, d.Month - 1, d.Day);

    /// <summary><c>Re</c>: tổng hợp chất lượng trên các bản ghi thô đã lọc (đã có cờ lỗi logic).</summary>
    public QualitySummary Compute(IEnumerable<CaseRecord> records, QualityContext e, DuplicateState state)
    {
        var n = new QualitySummary();
        var checks = MissingChecks();
        var suspectGroups = new HashSet<int>();
        var sites = new Dictionary<(string, int), int>();
        var siteOrder = new List<(string, int)>();
        var communes = new Dictionary<string, int[]>(StringComparer.Ordinal);
        var communeOrder = new List<string>();
        foreach (var a in records)
        {
            var recFlags = a.Flags ?? throw new InvalidOperationException("Bản ghi chưa có cờ lỗi logic.");
            n.Records++;
            if (state.DedupStepBySrc.TryGetValue(a.Src, out var step))
            {
                n.Dedup[step switch { Deduplicator.StepCccd => 0, Deduplicator.StepCmnd => 1, _ => 2 }]++;
            }

            if (state.CccdSame.Contains(a.Src))
            {
                n.CccdConflict++;
            }

            if (map.SuspectedDuplicate.Length > 0 && SuspectYes.IsMatch(TextNormalizer.Clean(N(a, map.SuspectedDuplicate))))
            {
                n.SuspectFlag++;
            }

            if (state.SuspectGroupBySrc.TryGetValue(a.Src, out var groupId))
            {
                n.SuspectHtnsg++;
                suspectGroups.Add(groupId);
            }

            var o = a.AnyLogic || state.IsDuplicateRelated(a.Src);
            for (var c = 0; c < recFlags.Count; c++)
            {
                if (recFlags[c])
                {
                    n.LogicTotal[c]++;
                }
            }

            if (o)
            {
                n.AnyIssue++;
            }

            if (a.DxDate is { } dx && dx >= e.TransferStart && dx <= e.TransferEnd)
            {
                n.TransferBase++;
                var l = map.TransferSurveillanceDate.Length > 0 ? ViDateParser.Parse(N(a, map.TransferSurveillanceDate)) : null;
                if (l is { } transfer && transfer <= e.TransferEnd)
                {
                    var days = JsNumber.Round((LocalMs(transfer) - LocalMs(dx)) / JsLocalTime.MsPerDay);
                    n.TransferDelay[days <= 7 ? 0 : days <= 30 ? 1 : days <= 90 ? 2 : 3]++;
                }
            }

            if (CaseLife.AtCutoff(a, e.LifeCutoff) != LifeState.Alive)
            {
                continue;
            }

            n.Alive++;
            if (o)
            {
                n.AliveAnyIssue++;
            }

            for (var c = 0; c < checks.Length; c++)
            {
                if (checks[c] is { } check && check(a))
                {
                    n.Missing[c]++;
                }
            }

            // KB-08: chỉ kiểm định dạng CCCD khi tệp có cột CCCD riêng (không áp cho cột "Số giấy tờ").
            if (map.HasDedicatedCccd)
            {
                if (!Unknown(N(a, map.Cccd)))
                {
                    n.CccdPresent++;
                }

                if (InvalidCccd(a))
                {
                    n.CccdInvalid++;
                }
            }

            for (var c = 0; c < recFlags.Count; c++)
            {
                if (recFlags[c])
                {
                    n.Logic[c]++;
                }
            }

            if (a.AnyLogic)
            {
                n.LogicAny++;
            }

            if (a.DxDate is { } dxTb && dxTb.Year >= 2017 && TbOrAidsRisk.IsMatch(TextNormalizer.Clean(N(a, map.Risk))))
            {
                n.TbOrAids++;
                if (map.ConsentRecent.Length > 0 && Consent.IsMatch(TextNormalizer.Clean(N(a, map.ConsentRecent))))
                {
                    n.TbOrAidsConsent++;
                    var site = TextNormalizer.Clean(N(a, map.BloodSite));
                    if (map.BloodSite.Length > 0 && site.Length > 0 && site != HivClassifier.Unknown)
                    {
                        var key = (site, dxTb.Year);
                        if (sites.TryAdd(key, 1))
                        {
                            siteOrder.Add(key);
                        }
                        else
                        {
                            sites[key]++;
                        }
                    }
                }
            }

            if (a.Commune != RecordNormalizer.UnknownPlace)
            {
                if (!communes.TryGetValue(a.CommuneKey, out var q))
                {
                    communes[a.CommuneKey] = q = new int[5];
                    communeOrder.Add(a.CommuneKey);
                }

                q[0]++;
                if (Unknown(N(a, map.Cccd)) && Unknown(N(a, map.Cmnd)))
                {
                    q[1]++;
                }

                if (RouteIssue(a))
                {
                    q[2]++;
                }

                if (ResidenceUnknown(a))
                {
                    q[3]++;
                }

                if (o)
                {
                    q[4]++;
                }
            }
        }

        n.SuspectHtnsgGroups = suspectGroups.Count;
        n.Sites.AddRange(siteOrder.Select(k => new SiteYearCount(k.Item1, k.Item2, sites[k])));
        n.Communes.AddRange(communeOrder.Select(k =>
        {
            var q = communes[k];
            return new CommuneQuality(k, q[0], q[1], q[2], q[3], q[4]);
        }));
        return n;
    }
}
