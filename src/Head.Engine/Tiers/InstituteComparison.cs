using Head.Domain.Js;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Tiers;

/// <summary>Một dòng so sánh 4 Viện (bảng 12b, tuyến trung ương).</summary>
/// <param name="AssignedProvinces">Số tỉnh/TP Viện phụ trách.</param>
/// <param name="ActiveProvinces">Số tỉnh có hồ sơ.</param>
public sealed record InstituteRow(
    string Id, string Name, string ShortName, string RegionLabel, int AssignedProvinces, int ActiveProvinces, int Total, int Alive, int Dead);

/// <summary><c>buildInstituteComparisonRows</c>: gộp số theo tỉnh vào Viện phụ trách; tỉnh không thuộc Viện nào gộp vào một dòng riêng.</summary>
public static class InstituteComparison
{
    /// <param name="provinces">Số lũy tích, còn sống, tử vong theo tỉnh (<c>P</c> của <c>Kn</c>).</param>
    public static IReadOnlyList<InstituteRow> Rows(JsObject<int[]> provinces)
    {
        var insts = TierRegistry.Institutes;
        if (insts.Count == 0)
        {
            return [];
        }

        var byId = new Dictionary<string, InstituteRow>(StringComparer.Ordinal);
        var provToInst = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var inst in insts)
        {
            byId[inst.Id] = new InstituteRow(inst.Id, inst.Name, inst.ShortName, inst.RegionLabel, inst.Provinces.Count, 0, 0, 0, 0);
            foreach (var p in inst.Provinces)
            {
                provToInst[TextNormalizer.ProvinceKey(p.Name)] = inst.Id;
            }
        }

        InstituteRow? unmapped = null;
        foreach (var (provName, counts) in provinces)
        {
            var tot = counts.Length > 0 ? counts[0] : 0;
            var alv = counts.Length > 1 ? counts[1] : 0;
            var dead = counts.Length > 2 ? counts[2] : 0;
            var instId = provName.Length > 0 && provName != RecordNormalizer.UnknownPlace
                ? provToInst.GetValueOrDefault(TextNormalizer.ProvinceKey(provName))
                : null;
            if (instId is not null && byId.TryGetValue(instId, out var row))
            {
                byId[instId] = row with
                {
                    Total = row.Total + tot,
                    Alive = row.Alive + alv,
                    Dead = row.Dead + dead,
                    ActiveProvinces = row.ActiveProvinces + (tot > 0 ? 1 : 0),
                };
            }
            else if (tot > 0)
            {
                unmapped ??= new InstituteRow("OTHER", "Chưa xác định Viện / địa bàn", "Chưa xác định", "", 0, 0, 0, 0, 0);
                unmapped = unmapped with
                {
                    Total = unmapped.Total + tot,
                    Alive = unmapped.Alive + alv,
                    Dead = unmapped.Dead + dead,
                    ActiveProvinces = unmapped.ActiveProvinces + 1,
                };
            }
        }

        var rows = insts.Select(inst => byId[inst.Id]).ToList();
        if (unmapped is not null)
        {
            rows.Add(unmapped);
        }

        return rows;
    }
}
