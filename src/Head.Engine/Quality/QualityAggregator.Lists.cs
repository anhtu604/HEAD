using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Dates;
using Head.Engine.Filters;
using Head.Engine.Intake;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Quality;

/// <summary>Tập hồ sơ mà một mục danh sách chất lượng lọc.</summary>
public enum QualityListBase
{
    /// <summary>Dữ liệu thô sau lọc (<c>dn</c>).</summary>
    Raw,

    /// <summary>Dữ liệu thô sau lọc, còn sống tại ngày tính còn sống.</summary>
    Alive,

    /// <summary>Dữ liệu đã gộp trùng sau lọc (<c>At</c>).</summary>
    Analysis,
}

/// <summary>
/// Một mục danh sách hồ sơ của tab Chất lượng (một phần tử của <c>zzQItems</c>): mã ổn định cho giao diện, nhóm và nhãn như
/// HEAD 1.0, tập nền và điều kiện.
/// </summary>
/// <param name="Id">Mã mục: dup, dup.cccd, missing.0, logic.4, transfer.2…</param>
/// <param name="Section">Nhóm (<c>sec</c>).</param>
/// <param name="Label">Nhãn (<c>label</c>).</param>
/// <param name="Base">Tập nền.</param>
/// <param name="Test">Điều kiện trên một hồ sơ của tập nền.</param>
/// <param name="GroupOrder">Sắp theo nhóm nghi trùng rồi số dòng (mục nghi trùng Họ tên + Năm sinh + Giới).</param>
public sealed record QualityListItem(
    string Id, string Section, string Label, QualityListBase Base, Func<CaseRecord, bool> Test, bool GroupOrder = false)
{
    /// <summary>Mục tính trên dữ liệu đã gộp trùng (<c>dedup</c> của HEAD 1.0).</summary>
    public bool Deduped => Base == QualityListBase.Analysis || GroupOrder;
}

/// <summary>Chi tiết trùng lặp của từng dòng, để mô tả lý do trên danh sách hồ sơ (<c>zzDupReasons</c>).</summary>
/// <param name="MasterBySrc">Dòng bị gộp và dòng giữ lại (<c>zzDedupMaster</c>).</param>
/// <param name="CccdConflictBySrc">Trùng CCCD khác người: các dòng cùng CCCD và trường khác (<c>zzCccdConflict</c>).</param>
/// <param name="SuspectBySrc">Nhóm nghi trùng Họ tên + Năm sinh + Giới của dòng (<c>zzSuspectHtnsg.bySrc</c>).</param>
public sealed record DuplicateDetails(
    IReadOnlyDictionary<int, int> MasterBySrc,
    IReadOnlyDictionary<int, CccdConflict> CccdConflictBySrc,
    IReadOnlyDictionary<int, SuspectGroup> SuspectBySrc)
{
    /// <summary>Lấy từ kết quả nạp, như hàm <c>Bi</c> đặt các biến toàn cục.</summary>
    public static DuplicateDetails From(IntakeResult intake)
    {
        var master = new Dictionary<int, int>();
        foreach (var group in intake.Dedup.Audit)
        {
            foreach (var src in group.Removed)
            {
                master[src] = group.Master;
            }
        }

        return new DuplicateDetails(
            master,
            intake.Cccd.BySrc.ToDictionary(e => e.Key, e => e.Value),
            intake.Suspect.BySrc.ToDictionary(e => e.Key, e => e.Value));
    }
}

public sealed partial class QualityAggregator
{
    /// <summary>Nhãn 7 mục thiếu thông tin (<c>Qt</c>), theo thứ tự <see cref="QualitySummary.Missing"/>.</summary>
    public static readonly IReadOnlyList<string> MissingLabels =
    [
        "Thiếu cả CMND/CCCD",
        "Thiếu Xã/Phường hiện tại",
        "Thiếu Hiện trạng cư trú – Tỉnh hiện tại",
        "Thiếu Hiện trạng cư trú – Tỉnh thường trú",
        "Thiếu thông tin dân tộc",
        "Thiếu/Không rõ đối tượng",
        "Thiếu/không có/không rõ đường lây hoặc đường lây không hợp lý",
    ];

    /// <summary>Cờ lỗi logic tính trên toàn bộ hồ sơ thô (<c>zzAll</c>); các cờ khác tính trên hồ sơ còn sống.</summary>
    public static readonly IReadOnlySet<int> AllRecordFlags = new HashSet<int> { 5, 12, 13, 14 };

    /// <summary>Nhãn mục nghi trùng (<c>ZZ_SUSPECT_HTNSG_LABEL</c>).</summary>
    public const string SuspectLabel = "Nghi trùng Họ tên + Năm sinh + Giới (chỉ báo, không gộp)";

    /// <summary>Bốn khoảng thời gian chuyển GSCB.</summary>
    public static readonly IReadOnlyList<string> TransferLabels = ["≤7 ngày", "8–30 ngày", "31–90 ngày", ">90 ngày"];

    private static readonly Regex RapidAny = JsRegex.Create("nhiễm mới|nhiễm lâu|recent|long", ignoreCase: true);
    private static readonly Regex RapidRecent = JsRegex.Create("nhiễm mới|recent", ignoreCase: true);
    private static readonly Regex NoResidenceText = JsRegex.Create("không (có )?thực tế", ignoreCase: true);

    private bool Has(string col) => col.Length > 0;

    /// <summary>
    /// <c>zzQItems</c>: các mục có danh sách hồ sơ của tab Chất lượng, theo thứ tự và điều kiện xuất hiện của HEAD 1.0 (mục
    /// cần cột mà tệp không có thì không có).
    /// </summary>
    /// <param name="context">Ngày tính còn sống, khoảng 12 tháng tính thời gian chuyển GSCB.</param>
    /// <param name="state">Trạng thái trùng lặp.</param>
    public IReadOnlyList<QualityListItem> ListItems(QualityContext context, DuplicateState state)
    {
        const string r = "Gộp trùng và cờ";
        const string o = "A. Thiếu thông tin (còn sống)";
        const string l = "B. Xét nghiệm nhiễm mới";
        const string c = "C. Lỗi logic";
        var raw = QualityListBase.Raw;
        var alive = QualityListBase.Alive;
        var s = new List<QualityListItem>
        {
            new("dup", r, "Tổng số bản ghi trùng đã loại", raw, h => state.DedupStepBySrc.ContainsKey(h.Src)),
            new("dup.cccd", r, "1. Loại trùng bước CCCD", raw, h => Step(h) == Deduplicator.StepCccd),
            new("dup.cmnd", r, "2. Loại trùng bước CMND", raw, h => Step(h) == Deduplicator.StepCmnd),
            new("dup.xnkd", r, "3. Loại trùng bước XNKĐ", raw, h => Step(h) == Deduplicator.StepDx),
            new("cccdConflict", r, "Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh", raw, h => state.CccdSame.Contains(h.Src)),
        };
        if (Has(map.Name) && Has(map.Birth) && Has(map.Sex))
        {
            s.Add(new("suspect", r, SuspectLabel, raw, h => state.SuspectGroupBySrc.ContainsKey(h.Src), GroupOrder: true));
        }

        if (Has(map.SuspectedDuplicate))
        {
            s.Add(new("suspectFlag", r, "Nghi trùng (cờ HIV INFO)", raw, SuspectedDuplicate));
        }

        s.Add(new("anyIssue", r, "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)", raw, h => h.AnyLogic || state.IsDuplicateRelated(h.Src)));
        s.Add(new("aliveAnyIssue", r, "Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)", alive,
            h => h.AnyLogic || state.IsDuplicateRelated(h.Src)));

        var missing = MissingChecks();
        if (missing[0] is { } first)
        {
            s.Add(new("missing.0", o, "1. " + MissingLabels[0], alive, first));
        }

        // KB-08: chỉ tạo danh sách "Sai định dạng CCCD" khi tệp có cột CCCD riêng (không áp cho "Số giấy tờ").
        if (map.HasDedicatedCccd)
        {
            s.Add(new("cccdInvalid", o, "2. Sai định dạng CCCD", alive, InvalidCccd));
        }

        for (var h = 1; h < 7; h++)
        {
            if (missing[h] is { } check)
            {
                s.Add(new($"missing.{h}", o, $"{h + 2}. {MissingLabels[h]}", alive, check));
            }
        }

        if (Has(map.RapidRecent) && Has(map.Risk))
        {
            s.Add(new("xnnm.tb", l, "1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM", QualityListBase.Analysis,
                h => RapidAny.IsMatch(Text(h, map.RapidRecent)) && TbOrAidsRisk.IsMatch(Text(h, map.Risk))));
        }

        if (Has(map.RapidRecent) && Has(map.Recent))
        {
            s.Add(new("xnnm.rtri", l, "4. Số RTRI (+) thiếu kết luận nhiễm mới", QualityListBase.Analysis,
                h => RapidRecent.IsMatch(Text(h, map.RapidRecent)) && Text(h, map.Recent).Length == 0));
        }

        for (var d = 0; d < LogicFlags.Names.Count; d++)
        {
            var index = d;
            s.Add(new($"logic.{d}", c, $"{d + 1}. {LogicFlags.Names[d]}", AllRecordFlags.Contains(d) ? raw : alive,
                u => u.Flags![index]));
        }

        s.Add(new("logicAny", c, "Hồ sơ có ít nhất 1 lỗi logic", alive, h => h.AnyLogic));

        if (Has(map.TransferSurveillanceDate) && Has(map.Dx))
        {
            for (var g = 0; g < 4; g++)
            {
                var bucket = g;
                s.Add(new($"transfer.{g}", "D. Thời gian chuyển GSCB (12 tháng)", TransferLabels[g], raw,
                    h => TransferBucket(h, context) == bucket));
            }
        }

        return s;

        string? Step(CaseRecord h) => state.DedupStepBySrc.GetValueOrDefault(h.Src);
    }

    /// <summary>Hồ sơ của một mục: lọc tập nền theo điều kiện, giữ thứ tự của tập nền (mục nghi trùng: theo nhóm, số dòng).</summary>
    public static IReadOnlyList<CaseRecord> Select(
        QualityListItem item, FilteredRecords records, QualityContext context, DuplicateState state)
    {
        var rows = Base(item.Base, records, context).Where(item.Test);
        if (item.GroupOrder)
        {
            rows = rows.OrderBy(h => state.SuspectGroupBySrc.GetValueOrDefault(h.Src)).ThenBy(h => h.Src);
        }

        return rows.ToList();
    }

    /// <summary>
    /// Hồ sơ có thuộc mục không (cùng tập nền và điều kiện như <see cref="Select"/>). <paramref name="raw"/>,
    /// <paramref name="analysis"/>: bản ghi của cùng số dòng trong dữ liệu thô và dữ liệu đã gộp trùng sau lọc (null khi
    /// không có).
    /// </summary>
    public static bool Contains(QualityListItem item, CaseRecord? raw, CaseRecord? analysis, QualityContext context)
    {
        var row = item.Base == QualityListBase.Analysis ? analysis : raw;
        return row is not null && (item.Base != QualityListBase.Alive || IsAlive(row, context)) && item.Test(row);
    }

    /// <summary><c>J(N(t, field))</c>: giá trị gốc đã làm sạch của một cột; rỗng khi tệp không có cột.</summary>
    public string Value(CaseRecord t, string col) => Text(t, col);

    private static IEnumerable<CaseRecord> Base(QualityListBase kind, FilteredRecords records, QualityContext context) => kind switch
    {
        QualityListBase.Raw => records.Raw,
        QualityListBase.Alive => records.Raw.Where(row => IsAlive(row, context)),
        _ => records.Analysis,
    };

    private static bool IsAlive(CaseRecord row, QualityContext context) => CaseLife.AtCutoff(row, context.LifeCutoff) == LifeState.Alive;

    private bool SuspectedDuplicate(CaseRecord h) => SuspectYes.IsMatch(Text(h, map.SuspectedDuplicate));

    /// <summary><c>J(N(t, field))</c>: giá trị gốc đã làm sạch, rỗng khi không có cột.</summary>
    private string Text(CaseRecord t, string col) => TextNormalizer.Clean(N(t, col));

    private int TransferBucket(CaseRecord g, QualityContext h)
    {
        if (g.DxDate is not { } dx || dx < h.TransferStart || dx > h.TransferEnd)
        {
            return -1;
        }

        if (ViDateParser.Parse(N(g, map.TransferSurveillanceDate)) is not { } p || p > h.TransferEnd)
        {
            return -1;
        }

        var v = DaysBetween(dx, p);
        return v <= 7 ? 0 : v <= 30 ? 1 : v <= 90 ? 2 : 3;
    }

    /// <summary><c>Math.round((b - a) / 864e5)</c> với hai ngày theo giờ địa phương.</summary>
    private static double DaysBetween(DateOnly a, DateOnly b) => JsNumber.Round((LocalMs(b) - LocalMs(a)) / JsLocalTime.MsPerDay);

    /// <summary><c>zzFmtDmy</c>: dd/mm/yyyy.</summary>
    private static string Dmy(DateOnly d) => d.ToString("dd'/'MM'/'yyyy", System.Globalization.CultureInfo.InvariantCulture);

    /// <summary>
    /// <c>logicErrorDetail</c>: nội dung cần rà soát của cờ lỗi logic <paramref name="i"/> trên hồ sơ, dựng từ giá trị gốc.
    /// </summary>
    public string LogicDetail(CaseRecord row, int i)
    {
        var names = LogicFlags.Names;
        switch (i)
        {
            case 0:
            {
                var htct = NoResidenceHtct(row);
                var docs = new[] { ("CCCD", map.Cccd), ("CMND", map.Cmnd), ("BHYT", map.Bhyt) }
                    .Where(e => !Unknown(N(row, e.Item2)))
                    .Select(e => $"{e.Item1} ({Whitespace.Replace(Text(row, e.Item2), "").Length} ký tự)")
                    .ToList();
                return docs.Count > 0 ? $"HTCT: {htct} – có {string.Join(", ", docs)}" : $"HTCT: {htct}";
            }

            case 1:
            {
                var risk = HivClassifier.RiskRaw(N(row, map.Risk));
                var rawRoute = Text(row, map.Route);
                var normRoute = HivClassifier.RouteGroup(rawRoute);
                var route = rawRoute.Length > 0 ? (normRoute == HivClassifier.Unknown ? rawRoute : normRoute) : "Trống";
                return $"Đối tượng: {risk} – Đường lây: {route}";
            }

            case 2:
                return row.ArvDate is { } arv && row.DxDate is { } dx2
                    ? $"Ngày ARV {Dmy(arv)} trước ngày XNKĐ {Dmy(dx2)} (sớm hơn {JsNumber.ToString(DaysBetween(arv, dx2))} ngày)"
                    : names[2];

            case 3:
            {
                var aidsSt = Or(Text(row, map.AidsStatus), row.AidsStatus, "AIDS");
                var rawAidsDate = Text(row, map.AidsDate);
                return rawAidsDate.Length > 0
                    ? $"Tình trạng AIDS: {aidsSt} – Ngày CĐ AIDS: {rawAidsDate}"
                    : $"Tình trạng AIDS: {aidsSt} – Thiếu ngày chẩn đoán AIDS";
            }

            case 4:
                return row.DeathDate is { } death4 && row.DxDate is { } dx4
                    ? $"Ngày TV {Dmy(death4)} trước ngày XNKĐ {Dmy(dx4)} (sớm hơn {JsNumber.ToString(DaysBetween(death4, dx4))} ngày)"
                    : names[4];

            case 5:
            {
                var stVal = Or(Text(row, map.Status), row.Status, "Còn sống");
                return row.DeathDate is { } death5 ? $"Ngày TV {Dmy(death5)} – Trạng thái: {stVal}" : names[5];
            }

            case 6:
            case 7:
            {
                var risk = Or(HivClassifier.RiskRaw(N(row, map.Risk)), i == 6 ? "PNMT" : "MSM");
                var sex = Or(Text(row, map.Sex), "Trống");
                return $"Đối tượng: {risk} – Giới tính: {sex}";
            }

            case 8:
                if (row.DxDate is not { } dx8)
                {
                    var rawDx = Text(row, map.Dx);
                    return rawDx.Length > 0 ? $"Ngày XNKĐ không hợp lệ: {rawDx}" : "Thiếu ngày XNKĐ";
                }

                return dx8 > flags.ExportDate ? $"Ngày XNKĐ {Dmy(dx8)} sau ngày xuất dữ liệu {Dmy(flags.ExportDate)}" : names[8];

            case 9:
            {
                var rawBirth = Text(row, map.Birth);
                return rawBirth.Length > 0 ? $"Năm sinh: {rawBirth}" : "Thiếu năm sinh";
            }

            case 10:
                return $"HTCT: {TreatingHtct(row)} – Trạng thái ĐT: {Or(Text(row, map.ArtStatus), "Trống")}";

            case 11:
                return $"Trạng thái ĐT: {Or(Text(row, map.ArtStatus), row.ArtStatus, "Tử vong")} – Trạng thái: {Or(Text(row, map.Status), row.Status, "Còn sống")}";

            case 12:
                return $"HTCT: {TreatingHtct(row)} – Trạng thái: {Or(Text(row, map.Status), row.Status, "Tử vong")}";

            case 13:
            {
                var head = $"HTCT: {NoResidenceHtct(row)} – Trạng thái: {Or(Text(row, map.Status), row.Status, "Tử vong")}";
                return row.DeathDate is { } death13 ? $"{head} (Ngày TV {Dmy(death13)})" : head;
            }

            case 14:
            {
                if (row.DeathDateInvalid)
                {
                    return InvalidDeath(row);
                }

                if (row.DeathDate is { } death14 && row.DxDate is { } dx14 && death14 < dx14)
                {
                    return $"Ngày TV {Dmy(death14)} trước ngày XNKĐ {Dmy(dx14)} (sớm hơn {JsNumber.ToString(DaysBetween(death14, dx14))} ngày)";
                }

                if (row.DeathDate is null && HivClassifier.IsDead(row.Status))
                {
                    return $"Trạng thái: {Or(Text(row, map.Status), row.Status, "Tử vong")} – Thiếu ngày tử vong";
                }

                return names[14];
            }

            default:
                return i >= 0 && i < names.Count ? names[i] : "";
        }
    }

    private string InvalidDeath(CaseRecord row)
    {
        var rawDeath = Text(row, map.Death);
        return rawDeath.Length > 0 ? $"Ngày TV không hợp lệ: {rawDeath}" : "Ngày TV không hợp lệ";
    }

    private string NoResidenceHtct(CaseRecord row)
    {
        var rc = Text(row, map.ResCurrent);
        var rp = Text(row, map.ResPermanent);
        return NoResidenceText.IsMatch(rc) ? rc : NoResidenceText.IsMatch(rp) ? rp : Or(rc, rp, "Không có thực tế");
    }

    private string TreatingHtct(CaseRecord row)
    {
        var rc = Text(row, map.ResCurrent);
        var rp = Text(row, map.ResPermanent);
        static bool Treating(string v) => TextNormalizer.AlnumKey(v).Contains("dangdieutri", StringComparison.Ordinal);
        return Treating(rc) ? rc : Treating(rp) ? rp : Or(rc, rp, "Đang điều trị");
    }

    /// <summary><c>a || b || …</c> trên chuỗi: chuỗi khác rỗng đầu tiên.</summary>
    private static string Or(params string?[] values) => values.FirstOrDefault(v => !string.IsNullOrEmpty(v)) ?? "";

    /// <summary>
    /// <c>zzDupReasons</c>: lý do trùng lặp của hồ sơ (gộp trùng, trùng CCCD khác người, nghi trùng, cờ nghi trùng của HIV
    /// INFO). <paramref name="withCodes"/>: ghi kèm mã bệnh nhân của dòng nghi trùng (tuyến được xem định danh).
    /// </summary>
    public IReadOnlyList<string> DuplicateReasons(CaseRecord row, DuplicateState state, DuplicateDetails details, bool withCodes)
    {
        var reasons = new List<string>();
        if (state.DedupStepBySrc.TryGetValue(row.Src, out var step))
        {
            reasons.Add(details.MasterBySrc.TryGetValue(row.Src, out var master)
                ? $"Gộp trùng bước {step} với dòng {master}"
                : $"Gộp trùng bước {step}");
        }

        if (state.CccdSame.Contains(row.Src))
        {
            reasons.Add(details.CccdConflictBySrc.TryGetValue(row.Src, out var info) && info.Partners.Count > 0
                ? $"Trùng CCCD nhưng khác {string.Join("/", info.DiffFields)} với dòng {string.Join(", ", info.Partners)}"
                : "Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh");
        }

        if (details.SuspectBySrc.TryGetValue(row.Src, out var group) && group.PartnersOf(row.Src) is { Count: > 0 } partners)
        {
            var list = partners.Select(p => withCodes && p.PatientCode.Length > 0 ? $"{p.Src} ({p.PatientCode})" : p.Src.ToString(System.Globalization.CultureInfo.InvariantCulture));
            reasons.Add($"Nghi trùng Họ tên + Năm sinh + Giới với dòng {string.Join(", ", list)}");
        }

        if (Has(map.SuspectedDuplicate) && SuspectedDuplicate(row))
        {
            reasons.Add("Nghi trùng (cờ HIV INFO)");
        }

        return reasons;
    }
}
