using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Hmed;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Linkage;

/// <summary>Số ngày lệch giữa các ngày tử vong (null khi thiếu một mốc).</summary>
public sealed record DeathDateGaps(double? HivToA6, double? HmedToA6, double? HivToHmed);

/// <summary>
/// Một người cần đối soát tử vong (<c>reconcileDeaths(...).cases</c>): chỉ số ở ba nguồn (null khi không có), tầng ghép của
/// Sổ A6, tình huống TH1–TH6, trạng thái và ngày tử vong theo từng nguồn, đề xuất cập nhật, cảnh báo.
/// </summary>
public sealed class DeathCase
{
    public int? HivIdx { get; init; }
    public int? HmedIdx { get; init; }
    public int? A6Idx { get; init; }
    public int? A6HivTier { get; init; }
    public int? A6HmedTier { get; init; }
    public string Scenario { get; init; } = "";
    public string HivStatus { get; init; } = "";
    public string HmedStatus { get; init; } = "";
    public string A6Status { get; init; } = "";
    public string HivDate { get; init; } = "";
    public string HmedDate { get; init; } = "";
    public string A6Date { get; init; } = "";
    public required DeathDateGaps CompareDays { get; init; }
    public bool DateMismatch { get; init; }
    public bool MissingDate { get; init; }
    public bool CommunityDeath { get; init; }
    public bool CommunityConfirmationPending { get; init; }
    public string TargetStatus { get; init; } = "";
    public string StandardDeathDate { get; init; } = "";
    public string DeathDateSource { get; init; } = "";
    public DeathCauseResult? ProposedCause { get; init; }
    public bool MissingCause { get; init; }
    public bool ConfirmedForCascade { get; init; }
    public IReadOnlyList<string> Flags { get; init; } = [];
    public bool DeathEvidence { get; init; }
    public bool NeedsReview { get; init; }
    public string Action { get; init; } = "";

    /// <summary>Nhóm "Mã VN" của dòng A6 (tab Ghép nối gắn thêm cho ca có Sổ A6).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? VnGroup { get; set; }

    /// <summary>Các trường nhân khẩu hiện trong bảng (hồ sơ HIV INFO, không có thì bệnh nhân HMED).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public LinkFieldView? Demo { get; set; }
}

/// <summary>Các chỉ số tóm tắt của đối soát tử vong.</summary>
public sealed record DeathKpi(int HivDeaths, int HmedDeaths, int A6Deaths, int MatchedThree, int Discrepancies, int LostToReview);

/// <summary>Kết quả <c>reconcileDeaths</c>.</summary>
public sealed record DeathSummary(
    string CutoffDate,
    IReadOnlyList<DeathCase> Cases,
    IReadOnlyDictionary<string, int> Scenarios,
    int UnmatchedA6,
    int AmbiguousA6,
    int AfterCutoffA6,
    DeathKpi Kpi);

/// <summary>
/// Đối soát tử vong giữa HIV INFO, HMED và Sổ A6 như <c>reconcileDeaths</c> của HEAD 1.0: Sổ A6 (trừ ca tử vong sau ngày
/// chốt) được ghép độc lập vào HIV INFO và vào HMED (tầng 4 gộp hai địa chỉ), rồi đối chiếu với cặp HIV INFO – HMED đã
/// có; dòng A6 khớp một hồ sơ chỉ có ở HIV INFO và một hồ sơ chỉ có ở HMED là cầu nối hai hồ sơ đó. Khớp nhiều, một hồ
/// sơ nhận nhiều dòng A6 là cần xác minh. Mỗi người có bằng chứng tử vong (hoặc còn sống ở HIV INFO mà OPC ghi bỏ trị)
/// được xếp vào TH1–TH6.
/// </summary>
public static class DeathReconciler
{
    private static readonly Dictionary<string, string> Scenarios = new(StringComparer.Ordinal)
    {
        [HmedStatus.Dead + "|" + HmedStatus.Dead + "|true"] = "TH1",
        [LinkCheck.Alive + "|" + HmedStatus.Dead + "|true"] = "TH2",
        [LinkCheck.Alive + "|" + HmedStatus.Active + "|true"] = "TH3",
        [HmedStatus.Dead + "|" + HmedStatus.Active + "|false"] = "TH4",
        [HmedStatus.Dead + "|" + HmedStatus.Dead + "|false"] = "TH5",
        [LinkCheck.Alive + "|" + HmedStatus.Dead + "|false"] = "TH6",
    };

    /// <summary>Hướng xử lý của từng tình huống TH1–TH6 (<c>SCENARIO_ACTIONS</c>).</summary>
    public static IReadOnlyDictionary<string, string> ScenarioActions => Actions;

    private static readonly Dictionary<string, string> Actions = new(StringComparer.Ordinal)
    {
        ["TH1"] = "Đối chiếu ngày tử vong giữa ba nguồn",
        ["TH2"] = "Rà soát cập nhật tử vong trên HIV INFO",
        ["TH3"] = "Xác minh và cập nhật HIV INFO, đồng thời rà soát kết thúc điều trị trên OPC",
        ["TH4"] = "Xác minh tử vong và người nhận thuốc tại OPC",
        ["TH5"] = "Xác minh với trạm y tế xã/phường và bổ sung Sổ A6 nếu thuộc địa bàn",
        ["TH6"] = "Kiểm tra bệnh án OPC, xác minh với trạm y tế và rà soát cập nhật HIV INFO",
    };

    private static readonly Regex MissingCauseText = JsRegex.Create(@"^(|0(?:\.0+)?|khong ro|chua ro|khong xac dinh|khong co|chua co|ma 7\b.*)$");

    private sealed class Entity(int? hivIdx, int? hmedIdx)
    {
        public int? HivIdx { get; set; } = hivIdx;
        public int? HmedIdx { get; set; } = hmedIdx;
        public int? A6Idx { get; set; }
        public int? A6HivTier { get; set; }
        public int? A6HmedTier { get; set; }
        public bool Review { get; set; }
        public bool Absorbed { get; set; }
    }

    private sealed class Candidate
    {
        public List<Entity> Entries { get; } = [];
        public bool Multiple { get; set; }
        public int? HivTier { get; set; }
        public int? HmedTier { get; set; }
    }

    /// <summary>
    /// <c>reconcileDeaths(hivRecords, hmedPatients, a6Rows, linkHivHmed, cutoff)</c>. <paramref name="maxVisitDate"/>: ngày
    /// khám mới nhất của các tệp HMED (ngày chốt mặc định).
    /// </summary>
    public static DeathSummary Reconcile(
        IReadOnlyList<HivLinkRecord> hiv,
        IReadOnlyList<HmedPatient> patients,
        IReadOnlyList<A6Row> a6Rows,
        LinkResult linked,
        string? cutoff,
        string? maxVisitDate,
        int currentYear)
    {
        var cutoffDate = HmedStatus.ResolveCutoff(patients, cutoff, maxVisitDate);
        var entities = new List<Entity>();
        var byHiv = new Dictionary<int, Entity>();
        var byHmed = new Dictionary<int, Entity>();
        void Add(int? hivIdx, int? hmedIdx)
        {
            var entry = new Entity(hivIdx, hmedIdx);
            entities.Add(entry);
            if (hivIdx is { } i)
            {
                byHiv[i] = entry;
            }

            if (hmedIdx is { } j)
            {
                byHmed[j] = entry;
            }
        }

        var tierByHiv = new Dictionary<int, int>();
        foreach (var pair in linked.Pairs)
        {
            tierByHiv[pair.HivIdx] = pair.Tier;
        }

        foreach (var pair in linked.Pairs)
        {
            Add(pair.HivIdx, pair.HmedIdx);
        }

        for (var i = 0; i < hiv.Count; i++)
        {
            if (!byHiv.ContainsKey(i))
            {
                Add(i, null);
            }
        }

        for (var j = 0; j < patients.Count; j++)
        {
            if (!byHmed.ContainsKey(j))
            {
                Add(null, j);
            }
        }

        var hivHmedAmbiguous = new HashSet<Entity>(ReferenceEqualityComparer.Instance);
        foreach (var group in linked.Ambiguous)
        {
            foreach (var i in group.HivIdxs)
            {
                hivHmedAmbiguous.Add(byHiv[i]);
            }

            foreach (var j in group.HmedIdxs)
            {
                hivHmedAmbiguous.Add(byHmed[j]);
            }
        }

        // Dòng A6 tử vong sau ngày chốt thành dòng rỗng (không có khóa ghép).
        var eligible = a6Rows.Select(row => cutoffDate.Length > 0 && HmedStatus.Gt(row.DeathDate, cutoffDate) ? null : row).ToList();
        LinkResult A6Link(IReadOnlyList<LinkIdentity> records) => eligible.Count > 0
            ? Linker.Link([.. eligible.Select(r => r?.Identity ?? default)], records, currentYear, a6: true)
            : new LinkResult([], [], [], []);
        // Hai lần ghép Sổ A6 (với HIV INFO, với HMED) độc lập, chỉ đọc dữ liệu vào: chạy song song.
        var toHmed = Task.Run(() => A6Link([.. patients.Select(LinkIdentity.Of)]));
        var a6ToHiv = A6Link([.. hiv.Select(LinkIdentity.Of)]);
        var a6ToHmed = toHmed.GetAwaiter().GetResult();
        var candidates = a6Rows.Select(_ => new Candidate()).ToList();
        foreach (var (source, lookup, isHiv) in new[] { (a6ToHiv, byHiv, true), (a6ToHmed, byHmed, false) })
        {
            foreach (var pair in source.Pairs)
            {
                var candidate = candidates[pair.HivIdx];
                var entry = lookup[pair.HmedIdx];
                if (!candidate.Entries.Contains(entry))
                {
                    candidate.Entries.Add(entry);
                }

                if (isHiv)
                {
                    candidate.HivTier = pair.Tier;
                }
                else
                {
                    candidate.HmedTier = pair.Tier;
                }
            }

            foreach (var group in source.Ambiguous)
            {
                foreach (var a6Idx in group.HivIdxs)
                {
                    candidates[a6Idx].Multiple = true;
                }

                foreach (var other in group.HmedIdxs)
                {
                    lookup[other].Review = true;
                }
            }
        }

        var references = new Dictionary<Entity, int>(ReferenceEqualityComparer.Instance);
        foreach (var candidate in candidates)
        {
            foreach (var entry in candidate.Entries)
            {
                references[entry] = references.GetValueOrDefault(entry) + 1;
            }
        }

        var unmatchedA6 = 0;
        var ambiguousA6 = 0;
        var afterCutoffA6 = 0;
        for (var a6Idx = 0; a6Idx < candidates.Count; a6Idx++)
        {
            if (eligible[a6Idx] is null)
            {
                afterCutoffA6++;
                continue;
            }

            var candidate = candidates[a6Idx];
            var entries = candidate.Entries;
            var bridge = entries.Count == 2 && entries.All(e => e.HivIdx is null || e.HmedIdx is null) &&
                entries.Any(e => e.HivIdx is not null) && entries.Any(e => e.HmedIdx is not null);
            var conflict = candidate.Multiple || (entries.Count > 1 && !bridge) ||
                entries.Any(e => references[e] > 1 || hivHmedAmbiguous.Contains(e) || e.Review);
            if (conflict)
            {
                foreach (var entry in entries)
                {
                    entry.Review = true;
                }

                ambiguousA6++;
                unmatchedA6++;
            }
            else if (entries.Count > 0)
            {
                var target = entries[0];
                if (bridge)
                {
                    target.HivIdx ??= entries[1].HivIdx;
                    target.HmedIdx ??= entries[1].HmedIdx;
                    entries[1].Absorbed = true;
                }

                target.A6Idx = a6Idx;
                target.A6HivTier = candidate.HivTier;
                target.A6HmedTier = candidate.HmedTier;
            }
            else
            {
                unmatchedA6++;
            }
        }

        var cases = new List<DeathCase>();
        var scenarios = new Dictionary<string, int>(StringComparer.Ordinal) { ["TH1"] = 0, ["TH2"] = 0, ["TH3"] = 0, ["TH4"] = 0, ["TH5"] = 0, ["TH6"] = 0 };
        foreach (var entity in entities.Where(e => !e.Absorbed))
        {
            var left = entity.HivIdx is { } hi ? hiv[hi] : null;
            var right = entity.HmedIdx is { } mi ? patients[mi] : null;
            var a6 = entity.A6Idx is { } ai ? a6Rows[ai] : null;
            var review = entity.Review;
            var hivStatus = left is null ? "" : LinkCheck.LifeLabel(left, cutoffDate);
            var hmedStatus = right is null ? "" : HmedStatus.Classify(right, cutoffDate);
            var hmedDeath = hmedStatus == HmedStatus.Dead;
            var hivDeath = hivStatus == HmedStatus.Dead;
            var hivUndated = left is not null && LinkCheck.Life(left, cutoffDate) == "unknown";
            var a6Death = a6 is not null;
            var lostReview = hivStatus == LinkCheck.Alive && hmedStatus == HmedStatus.Lost;
            if (!hivDeath && !hivUndated && !hmedDeath && !a6Death && !lostReview)
            {
                continue;
            }

            var scenario = review ? "" : Scenarios.GetValueOrDefault(
                hivStatus + "|" + (LinkCheck.IsManaged(hmedStatus) ? HmedStatus.Active : hmedStatus) + "|" + (a6Death ? "true" : "false")) ?? "";
            if (scenario.Length > 0)
            {
                scenarios[scenario]++;
            }

            var hivDate = hivDeath ? left!.DeathDate : "";
            var history = hmedDeath ? HmedStatus.EpisodeAtCutoff(right!, cutoffDate) : null;
            var hmedDate = history is null ? "" : NormalizeDate(history.DeathDate.Length > 0 ? history.DeathDate : history.EndDate);
            var a6Date = a6Death ? NormalizeDate(a6!.DeathDate) : "";
            var gaps = new DeathDateGaps(DaysBetween(hivDate, a6Date), DaysBetween(hmedDate, a6Date), DaysBetween(hivDate, hmedDate));
            var dateMismatch = new[] { gaps.HivToA6, gaps.HmedToA6, gaps.HivToHmed }.Any(d => d is not null && d != 0);
            var missingDate = hivUndated || (hmedDeath && hmedDate.Length == 0) || (a6Death && a6Date.Length == 0);
            var communityDeath = hivStatus == LinkCheck.Alive && (a6Death || hmedDeath);
            var communityConfirmationPending = hivStatus == LinkCheck.Alive && hmedDeath && !a6Death;
            var missingCause = left is not null && MissingCauseText.IsMatch(Fold(left.DeathCause));
            var proposedCause = a6 is not null && !review ? DeathCause.Map(a6.Icd, a6.DeathCause) : null;
            var targetStatus = review ? "" : a6Death || hmedDeath || hivDeath ? HmedStatus.Dead : hivStatus;
            var standardDeathDate = review ? "" : a6Date.Length > 0 ? a6Date : hmedDate.Length > 0 ? hmedDate : hivDate;
            int? PairTier() => entity.HivIdx is { } h && tierByHiv.TryGetValue(h, out var t) ? t : null;
            var confirmedForCascade = left is not null && !review && (
                (a6Date.Length > 0 && (entity.A6HivTier == 1 || (PairTier() == 1 && entity.A6HmedTier == 1))) ||
                (hmedDate.Length > 0 && PairTier() == 1));
            var deathDateSource = standardDeathDate.Length == 0 ? "" : a6Date.Length > 0 ? "A6" : hmedDate.Length > 0 ? "HMED" : "HIV INFO";
            var flags = new List<string>();
            void Flag(bool when, string text)
            {
                if (when)
                {
                    flags.Add(text);
                }
            }

            Flag(review, Linker.AmbiguousLabel);
            Flag(dateMismatch, "Lệch ngày tử vong");
            Flag(missingDate, "Thiếu ngày tử vong");
            Flag(communityDeath, LinkCheck.Flags.HmedDeath);
            Flag(lostReview, LinkCheck.Flags.Lost);
            Flag(hivDeath && LinkCheck.IsManaged(hmedStatus), LinkCheck.Flags.HivDeath);
            Flag(communityConfirmationPending, "Chờ xác nhận với Sổ A6");
            Flag(proposedCause?.NeedsReview == true, "Cần xác minh ánh xạ nguyên nhân tử vong");
            cases.Add(new DeathCase
            {
                HivIdx = entity.HivIdx,
                HmedIdx = entity.HmedIdx,
                A6Idx = entity.A6Idx,
                A6HivTier = entity.A6HivTier,
                A6HmedTier = entity.A6HmedTier,
                Scenario = scenario,
                HivStatus = hivStatus,
                HmedStatus = hmedStatus,
                A6Status = a6Death ? HmedStatus.Dead : "",
                HivDate = hivDate,
                HmedDate = hmedDate,
                A6Date = a6Date,
                CompareDays = gaps,
                DateMismatch = dateMismatch,
                MissingDate = missingDate,
                CommunityDeath = communityDeath,
                CommunityConfirmationPending = communityConfirmationPending,
                TargetStatus = targetStatus,
                StandardDeathDate = standardDeathDate,
                DeathDateSource = deathDateSource,
                ProposedCause = proposedCause,
                MissingCause = missingCause,
                ConfirmedForCascade = confirmedForCascade,
                Flags = flags,
                DeathEvidence = hivDeath || hmedDeath || a6Death,
                NeedsReview = scenario != "TH1" || flags.Count > 0,
                Action = review ? "Xác minh ghép nối trước khi đề xuất cập nhật"
                    : Actions.GetValueOrDefault(scenario) ?? (communityDeath ? "Xác minh tử vong để cập nhật hồ sơ HIV INFO"
                        : lostReview ? "Rà soát tình trạng sống còn tại cộng đồng" : "Đối chiếu nguồn tử vong còn thiếu"),
            });
        }

        return new DeathSummary(
            cutoffDate,
            cases,
            scenarios,
            unmatchedA6,
            ambiguousA6,
            afterCutoffA6,
            new DeathKpi(
                hiv.Count(row => LinkCheck.LifeLabel(row, cutoffDate) == HmedStatus.Dead),
                patients.Count(p => HmedStatus.Classify(p, cutoffDate) == HmedStatus.Dead),
                cases.Count(c => c.A6Idx is not null),
                scenarios["TH1"],
                cases.Count(c => c.DeathEvidence && c.NeedsReview),
                cases.Count(c => !c.DeathEvidence)));
    }

    /// <summary>
    /// Phần tab Ghép nối gắn thêm sau đối soát: nhóm "Mã VN" của dòng A6 cho ca có Sổ A6, các trường nhân khẩu của hồ sơ HIV
    /// INFO (không có thì bệnh nhân HMED).
    /// </summary>
    public static void AddViews(DeathSummary summary, IReadOnlyList<HivLinkRecord> hiv, IReadOnlyList<HmedPatient> patients, IReadOnlyList<A6Row> a6Rows)
    {
        foreach (var row in summary.Cases)
        {
            if (row.A6Idx is { } a6Idx)
            {
                row.VnGroup = a6Rows[a6Idx].VnGroup;
            }

            row.Demo = row.HivIdx is { } i ? LinkCheck.View(hiv[i]) : LinkCheck.View(patients[row.HmedIdx!.Value]);
        }
    }
}
