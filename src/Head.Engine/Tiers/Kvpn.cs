using System.Globalization;
using Head.Domain.Js;
using Head.Engine.Dates;
using Head.Engine.Epi;

namespace Head.Engine.Tiers;

/// <summary>Ngày của số tham chiếu so với ngày tính (<c>kvpnDateMeta</c>).</summary>
/// <param name="RefDate">Ngày tham chiếu dạng yyyy-mm-dd (rỗng khi không có ngày tính).</param>
/// <param name="DiffDays">Số ngày lệch với ngày tính.</param>
/// <param name="Stale">Lệch quá 90 ngày.</param>
public sealed record KvpnDate(string RefDate, string RefDateLabel, int DiffDays, bool Stale, string PeriodNote, string WarnNote);

/// <summary>Một mức tham chiếu: khu vực (hoặc toàn tỉnh) hay cả nước.</summary>
/// <param name="NoteName">Tên dùng trong ghi chú ("khu vực", "cả nước", "toàn tỉnh").</param>
/// <param name="HasData">Đã nhập đủ số còn sống và tử vong.</param>
public sealed record KvpnLevel(string Label, string NoteName, bool HasData, double? Alive, double? Dead, KvpnDate Date);

/// <summary>Ghi chú ngày của các mức tham chiếu (<c>kvpnComposeDateNotes</c>).</summary>
public sealed record KvpnNotes(string PeriodNote, string WarnNote, int DiffDays, bool Stale, IReadOnlyList<string> StaleLevels);

/// <summary>Các ô nhập số tham chiếu và ngày tự điền gần nhất của hai ô ngày.</summary>
/// <param name="NatAuto">Ngày tự điền gần nhất của ô ngày cả nước (<c>natAutoDate</c>).</param>
/// <param name="RegAuto">Ngày tự điền gần nhất của ô ngày khu vực (<c>kvpnAutoDate</c>).</param>
public sealed record KvpnInputs(
    string NatAlive = "", string NatDead = "", string NatDate = "", string RegAlive = "", string RegDead = "", string RegDate = "",
    string NatAuto = "", string RegAuto = "");

/// <summary>Khối so sánh số còn sống, tử vong với số tham chiếu (<c>kvpn</c> của <c>En()</c>).</summary>
/// <param name="Name">Tên các mức có số liệu ("Cả nước · KVPN …").</param>
/// <param name="Ka">Số còn sống tham chiếu dùng so sánh.</param>
/// <param name="Kd">Số tử vong tham chiếu dùng so sánh.</param>
/// <param name="Missing">Chưa nhập số tham chiếu nào.</param>
public sealed record KvpnComparison(
    string Mode,
    string Title,
    string Name,
    string LocalName,
    KvpnLevel? National,
    KvpnLevel? Region,
    IReadOnlyList<KvpnLevel> ActiveLevels,
    double? Ka,
    double? Kd,
    bool Missing,
    string MissingNote,
    string RefDate,
    string RefDateLabel,
    string PeriodNote,
    string WarnNote,
    int DiffDays,
    bool Stale,
    IReadOnlyList<string> StaleLevels);

/// <summary>So sánh với số tham chiếu khu vực, cả nước hoặc toàn tỉnh (legacy/src/app.js, <c>En</c> và các hàm <c>kvpn…</c>).</summary>
public static class Kvpn
{
    public const int StaleDays = 90;

    public const string StaleWarning = "Số tham chiếu cách mốc báo cáo hơn 90 ngày, so sánh chỉ mang tính tham khảo";

    /// <summary><c>reportDate</c>: dd/mm/yyyy, không có ngày thì "—".</summary>
    public static string DateLabel(DateOnly? d) => d is { } x ? x.ToString("dd'/'MM'/'yyyy", CultureInfo.InvariantCulture) : "—";

    /// <summary><c>me</c>: yyyy-mm-dd theo giờ địa phương (năm không đệm số 0), không có ngày thì rỗng.</summary>
    public static string IsoDate(DateOnly? d) =>
        d is { } x ? $"{x.Year.ToString(CultureInfo.InvariantCulture)}-{x.Month:00}-{x.Day:00}" : "";

    /// <summary><c>kvpnMissingMessage</c>.</summary>
    public static string MissingMessage(string mode) =>
        mode is TierIds.Institute or TierIds.Central
            ? "Nhập số còn sống và số tử vong của cả nước để so sánh"
            : "Nhập số còn sống và số tử vong của cả nước hoặc khu vực để so sánh";

    /// <summary><c>kvpnDateMeta</c>.</summary>
    public static KvpnDate DateMeta(DateOnly? cutoff, DateOnly? reference, bool sameSource = false)
    {
        var tLabel = DateLabel(cutoff);
        if (sameSource || cutoff is null)
        {
            return new KvpnDate(IsoDate(cutoff), tLabel, 0, false, "Tính tại " + tLabel, "");
        }

        var effective = reference ?? cutoff.Value;
        var diffDays = Math.Abs(effective.DayNumber - cutoff.Value.DayNumber);
        var refLabel = DateLabel(effective);
        var stale = diffDays > StaleDays;
        return new KvpnDate(
            IsoDate(effective),
            refLabel,
            diffDays,
            stale,
            diffDays == 0 ? "Tính tại " + tLabel : $"Địa bàn tính tại {tLabel}; số tham chiếu tại {refLabel} (lệch {diffDays} ngày)",
            stale ? StaleWarning : "");
    }

    /// <summary><c>kvpnComposeDateNotes</c>.</summary>
    public static KvpnNotes ComposeNotes(DateOnly? cutoff, string subjectLabel, IReadOnlyList<KvpnLevel> levels)
    {
        var tLabel = DateLabel(cutoff);
        if (cutoff is null || levels.Count == 0)
        {
            return new KvpnNotes("Tính tại " + tLabel, "", 0, false, []);
        }

        var maxDiff = levels.Max(lv => lv.Date.DiffDays);
        var staleLevels = levels.Where(lv => lv.Date.Stale).Select(lv => lv.NoteName).ToList();
        var stale = staleLevels.Count > 0;
        var periodNote = maxDiff == 0
            ? "Tính tại " + tLabel
            : string.Join("; ", new[] { $"{subjectLabel} tính tại {tLabel}" }.Concat(levels.Select(lv =>
                lv.Date.DiffDays == 0
                    ? $"{lv.NoteName} tại {lv.Date.RefDateLabel}"
                    : $"{lv.NoteName} tại {lv.Date.RefDateLabel} (lệch {lv.Date.DiffDays} ngày)")));
        var warnNote = stale
            ? $"Số tham chiếu {string.Join(" và ", staleLevels)} cách mốc báo cáo hơn {StaleDays} ngày, so sánh chỉ mang tính tham khảo"
            : "";
        return new KvpnNotes(periodNote, warnNote, maxDiff, stale, staleLevels);
    }

    /// <summary>
    /// <c>syncAutoRefDate</c>: ô ngày trống, hoặc còn giữ ngày tự điền cũ khác ngày tính, được điền ngày tính (yyyy-mm-dd);
    /// trả về giá trị ô, ngày tự điền mới và ngày tham chiếu.
    /// </summary>
    public static (string Value, string Auto, KvpnDate Date) SyncReferenceDate(string input, string auto, DateOnly? cutoff)
    {
        var cutoffIso = IsoDate(cutoff);
        var raw = JsString.Trim(input);
        if (cutoffIso.Length > 0)
        {
            if (auto.Length > 0 && raw == auto && raw != cutoffIso)
            {
                (input, auto, raw) = (cutoffIso, cutoffIso, cutoffIso);
            }
            else if (raw.Length == 0)
            {
                (input, auto, raw) = (cutoffIso, cutoffIso, cutoffIso);
            }
        }

        var parsed = raw.Length > 0 ? ViDateParser.Parse(raw) : null;
        return (input, auto, DateMeta(cutoff, parsed));
    }

    /// <summary><c>readNumericPair</c>: cả hai ô có số hữu hạn (theo <c>Number()</c> của JS) mới tính là có số liệu.</summary>
    public static (bool HasData, double? Alive, double? Dead) ReadPair(string alive, string dead)
    {
        var rawA = JsString.Trim(alive);
        var rawD = JsString.Trim(dead);
        var a = rawA.Length == 0 ? double.NaN : JsString.ToNumber(rawA);
        var d = rawD.Length == 0 ? double.NaN : JsString.ToNumber(rawD);
        var hasData = rawA.Length > 0 && rawD.Length > 0 && double.IsFinite(a) && double.IsFinite(d);
        return (hasData, hasData ? a : null, hasData ? d : null);
    }

    /// <summary>
    /// Khối <c>kvpn</c> của <c>En()</c>. Tuyến xã so với số toàn tỉnh tính từ dữ liệu so sánh (<paramref name="bench"/>) và ghi
    /// số đó vào ô khu vực; các tuyến khác đọc số người dùng nhập. Trả về cả các ô nhập sau khi tự điền.
    /// </summary>
    /// <param name="cutoff">Ngày tính còn sống/tử vong (<c>reportLifeCutoff</c>).</param>
    public static (KvpnComparison Comparison, KvpnInputs Inputs) Build(CompareInfo cmp, DateOnly? cutoff, KvpnInputs inputs, EpiAggregate? bench)
    {
        if (cmp.Mode == TierIds.Commune)
        {
            var provAlive = bench?.Alive ?? 0;
            var provDead = bench?.Dead ?? 0;
            var dm = DateMeta(cutoff, cutoff, true);
            var region = new KvpnLevel(cmp.RegionLabel, "toàn tỉnh", true, provAlive, provDead, dm);
            return (new KvpnComparison(
                    cmp.Mode, cmp.Title, cmp.RegionLabel, cmp.LocalName, null, region, [region], provAlive, provDead, false, "",
                    dm.RefDate, dm.RefDateLabel, dm.PeriodNote, dm.WarnNote, dm.DiffDays, dm.Stale, []),
                inputs with { RegAlive = provAlive.ToString(CultureInfo.InvariantCulture), RegDead = provDead.ToString(CultureInfo.InvariantCulture) });
        }

        var (natDate, natAuto, natMeta) = SyncReferenceDate(inputs.NatDate, inputs.NatAuto, cutoff);
        var natNums = ReadPair(inputs.NatAlive, inputs.NatDead);
        var national = new KvpnLevel("Cả nước", "cả nước", natNums.HasData, natNums.Alive, natNums.Dead, natMeta);
        if (cmp.Mode is TierIds.Institute or TierIds.Central)
        {
            List<KvpnLevel> active = national.HasData ? [national] : [];
            var notes = ComposeNotes(cutoff, cmp.Mode == TierIds.Institute ? "Khu vực" : "Địa bàn", active);
            return (new KvpnComparison(
                    cmp.Mode, cmp.Title, "Cả nước", cmp.LocalName, national, null, active, national.Alive, national.Dead, !national.HasData,
                    MissingMessage(cmp.Mode), natMeta.RefDate, natMeta.RefDateLabel, notes.PeriodNote, notes.WarnNote, notes.DiffDays,
                    notes.Stale, notes.StaleLevels),
                inputs with { NatDate = natDate, NatAuto = natAuto });
        }

        var (regDate, regAuto, regMeta) = SyncReferenceDate(inputs.RegDate, inputs.RegAuto, cutoff);
        var regNums = ReadPair(inputs.RegAlive, inputs.RegDead);
        var reg = new KvpnLevel(cmp.RegionLabel, "khu vực", regNums.HasData, regNums.Alive, regNums.Dead, regMeta);
        var levels = new List<KvpnLevel>();
        if (reg.HasData)
        {
            levels.Add(reg);
        }

        if (national.HasData)
        {
            levels.Add(national);
        }

        var tinhNotes = ComposeNotes(cutoff, "Tỉnh", levels);
        var names = new List<string>();
        if (national.HasData)
        {
            names.Add(national.Label);
        }

        if (reg.HasData)
        {
            names.Add(reg.Label);
        }

        return (new KvpnComparison(
                TierIds.Province,
                cmp.Title,
                names.Count > 0 ? string.Join(" · ", names) : cmp.RegionLabel,
                cmp.LocalName,
                national,
                reg,
                levels,
                reg.HasData ? reg.Alive : national.Alive,
                reg.HasData ? reg.Dead : national.Dead,
                levels.Count == 0,
                MissingMessage(TierIds.Province),
                reg.HasData ? regMeta.RefDate : natMeta.RefDate,
                reg.HasData ? regMeta.RefDateLabel : natMeta.RefDateLabel,
                tinhNotes.PeriodNote,
                tinhNotes.WarnNote,
                tinhNotes.DiffDays,
                tinhNotes.Stale,
                tinhNotes.StaleLevels),
            inputs with { NatDate = natDate, NatAuto = natAuto, RegDate = regDate, RegAuto = regAuto });
    }
}
