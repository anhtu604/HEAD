using Head.Engine.Hmed;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Linkage;

/// <summary>Một dòng của bộ dữ liệu chung (<c>buildCombined</c>). Chỉ số null là bên không có hồ sơ.</summary>
public sealed record CombinedRow(
    int Id,
    int? HivIdx,
    int? HmedIdx,
    string Nhom,
    int? Tier,
    string SubGroup,
    string HivStatus,
    string HmedStatus,
    bool TransferredIn,
    string Jurisdiction,
    string Sex,
    string AgeGroup,
    string PermProvince,
    string PermCommune,
    string CurProvince,
    string CurCommune,
    string ArvDate,
    string Facility,
    string Regimen,
    string ViralLoad,
    string LastVisitDate,
    string NextVisitDate);

/// <summary>Số dòng của bộ dữ liệu chung theo một tổ hợp nhóm, trạng thái, phạm vi, giới, tuổi, địa bàn.</summary>
public sealed record CombinedCount(
    string Nhom, string SubGroup, string Jurisdiction, string Sex, string AgeGroup, string Province, string Commune, int Count);

/// <summary>Tỷ lệ người còn sống có kết nối điều trị (cặp mà HMED đang điều trị hoặc chuyển đến); null khi không ai còn sống.</summary>
public sealed record TreatmentConnection(int Connected, int Alive, double? Rate);

/// <summary>Kết quả <c>summarizeCombined</c>.</summary>
public sealed record CombinedSummary(IReadOnlyList<CombinedCount> Counts, TreatmentConnection TreatmentConnection);

/// <summary>
/// Bộ dữ liệu chung sau ghép như <c>buildCombined</c>, <c>summarizeCombined</c> của HEAD 1.0: cặp, chỉ có ở HIV INFO, chỉ
/// có ở HMED (phân trong tỉnh, ngoại tỉnh theo tỉnh thường trú), khớp nhiều. Hồ sơ HIV INFO chưa khẳng định tại ngày chốt
/// không vào bộ dữ liệu.
/// </summary>
public static class CombinedSet
{
    public const string Both = "Có ở cả hai – đã bổ sung thông tin điều trị";
    public const string HivOnly = "Có ở HIV INFO, không có thông tin điều trị HMED";
    public const string HmedOnly = "Có ở HMED, không có ở HIV INFO";

    /// <summary>
    /// <c>buildCombined(hivRecords, hmedPatients, linkResult, cutoffDate, {localProvince})</c>. Tỉnh tham chiếu trống thì lấy
    /// tỉnh duy nhất của các tệp HMED (nếu chỉ có một). <paramref name="maxVisitDate"/>: ngày khám mới nhất của các tệp
    /// HMED (ngày chốt mặc định).
    /// </summary>
    /// <param name="national">
    /// Tuyến Trung ương chọn "Toàn quốc" (LECH-33): không có tỉnh tham chiếu, không chia trong tỉnh / ngoại tỉnh, kể cả khi các
    /// tệp HMED chỉ thuộc một tỉnh. HEAD 1.0 không có ghép nối ở tuyến này; tuyến xã, tỉnh luôn là false.
    /// </param>
    public static List<CombinedRow> Build(
        IReadOnlyList<HivLinkRecord> hiv,
        IReadOnlyList<HmedPatient> patients,
        LinkResult link,
        string? cutoffDate,
        string? localProvince,
        string? maxVisitDate,
        bool national = false)
    {
        var cutoff = HmedStatus.ResolveCutoff(patients, cutoffDate, maxVisitDate);
        var provinces = patients.Select(p => NormalizeAddress(p.Province)).Where(p => p.Length > 0).Distinct(StringComparer.Ordinal).ToList();
        var local = national ? "" : NormalizeAddress(localProvince);
        if (local.Length == 0 && !national)
        {
            local = provinces.Count == 1 ? provinces[0] : "";
        }

        var rows = new List<CombinedRow>();
        void Add(int? hivIdx, int? hmedIdx, string nhom, int? tier = null)
        {
            var left = hivIdx is { } i ? hiv[i] : null;
            var right = hmedIdx is { } j ? patients[j] : null;
            if (left is not null && LinkCheck.Life(left, cutoff) == "out")
            {
                return;
            }

            var hivStatus = left is null ? "" : LinkCheck.LifeLabel(left, cutoff);
            var hmedStatus = right is null ? "" : HmedStatus.Classify(right, cutoff);
            var province = NormalizeAddress(right?.PermProvince);
            var jurisdiction = nhom == HmedOnly
                ? province.Length > 0 && local.Length > 0 ? province == local ? "Trong tỉnh" : "Ngoại tỉnh" : Unknown
                : "";
            var sex = Or(left?.Sex, right?.Sex, Unknown);
            var birthYear = left?.BirthYear is > 0 ? left.BirthYear : right?.BirthYear;
            var (permProvince, permCommune) = Location(
                left?.PermProvince, left?.PermCommune, right?.PermProvince, right?.PermCommune);
            var (curProvince, curCommune) = Location(left?.CurProvince, left?.CurCommune, right?.CurProvince, right?.CurCommune);
            var ageDate = hivStatus == HmedStatus.Dead ? Or(left!.DeathDate, cutoff)
                : hmedStatus == HmedStatus.Dead ? Or(NormalizeDate(right!.EndDate), cutoff)
                : cutoff;
            rows.Add(new CombinedRow(
                rows.Count + 1,
                hivIdx,
                hmedIdx,
                nhom,
                tier,
                nhom == HivOnly ? hivStatus : nhom == HmedOnly ? hmedStatus : "",
                hivStatus,
                hmedStatus,
                hmedStatus == HmedStatus.TransferredIn,
                jurisdiction,
                sex,
                HmedStatus.AgeBand(birthYear, ageDate),
                permProvince,
                permCommune,
                curProvince,
                curCommune,
                Or(right?.FirstArvDate, right?.ArvDate, ""),
                right?.Facility ?? "",
                right?.Regimen ?? "",
                Or(right?.LastVL?.Detail, right?.LastVL?.Result, right?.Vl, ""),
                right?.LastVisitDate ?? "",
                right?.NextVisitDate ?? ""));
        }

        foreach (var pair in link.Pairs)
        {
            Add(pair.HivIdx, pair.HmedIdx, Both, pair.Tier);
        }

        foreach (var i in link.UnmatchedHiv)
        {
            Add(i, null, HivOnly);
        }

        foreach (var j in link.UnmatchedHmed)
        {
            Add(null, j, HmedOnly);
        }

        foreach (var group in link.Ambiguous)
        {
            foreach (var i in group.HivIdxs)
            {
                Add(i, null, Linker.AmbiguousLabel, group.Tier);
            }

            foreach (var j in group.HmedIdxs)
            {
                Add(null, j, Linker.AmbiguousLabel, group.Tier);
            }
        }

        return rows;
    }

    // Địa bàn của dòng: bên HIV INFO đủ tỉnh và xã, không thì bên HMED đủ tỉnh và xã, không thì cùng tỉnh lấy xã còn thiếu.
    private static (string Province, string Commune) Location(string? lp, string? lc, string? rp, string? rc)
    {
        var primary = (NormalizeAddress(lp), NormalizeAddress(lc));
        var other = (NormalizeAddress(rp), NormalizeAddress(rc));
        if (primary.Item1.Length > 0 && primary.Item2.Length > 0)
        {
            return primary;
        }

        if (other.Item1.Length > 0 && other.Item2.Length > 0)
        {
            return other;
        }

        if (primary.Item1.Length > 0 && primary.Item1 == other.Item1)
        {
            return (primary.Item1, primary.Item2.Length > 0 ? primary.Item2 : other.Item2);
        }

        return primary.Item1.Length > 0 || primary.Item2.Length > 0 ? primary : other;
    }

    // a || b || ... của JS trên chuỗi: chuỗi khác rỗng đầu tiên, không có thì giá trị cuối.
    private static string Or(params string?[] values)
    {
        for (var i = 0; i < values.Length - 1; i++)
        {
            if (!string.IsNullOrEmpty(values[i]))
            {
                return values[i]!;
            }
        }

        return values[^1] ?? "";
    }

    /// <summary><c>summarizeCombined(rows)</c>: đếm theo tổ hợp (thứ tự xuất hiện) và tỷ lệ kết nối điều trị.</summary>
    public static CombinedSummary Summarize(IReadOnlyList<CombinedRow> rows)
    {
        var order = new List<string>();
        var grouped = new Dictionary<string, (CombinedCount Dims, int Count)>(StringComparer.Ordinal);
        var alive = 0;
        var connected = 0;
        foreach (var row in rows)
        {
            var province = Or(row.CurProvince, row.PermProvince, Unknown);
            var commune = row.CurProvince.Length > 0 ? Or(row.CurCommune, Unknown) : Or(row.PermCommune, Unknown);
            var dims = new CombinedCount(row.Nhom, row.SubGroup, row.Jurisdiction, row.Sex, row.AgeGroup, province, commune, 0);
            var id = string.Join("\u001f", dims.Nhom, dims.SubGroup, dims.Jurisdiction, dims.Sex, dims.AgeGroup, dims.Province, dims.Commune);
            if (grouped.TryGetValue(id, out var entry))
            {
                grouped[id] = (entry.Dims, entry.Count + 1);
            }
            else
            {
                grouped[id] = (dims, 1);
                order.Add(id);
            }

            if (row.HivStatus == LinkCheck.Alive)
            {
                alive++;
                if (row.Nhom == Both && LinkCheck.IsManaged(row.HmedStatus))
                {
                    connected++;
                }
            }
        }

        return new CombinedSummary(
            [.. order.Select(id => grouped[id].Dims with { Count = grouped[id].Count })],
            new TreatmentConnection(connected, alive, alive > 0 ? (double)connected / alive : null));
    }
}
