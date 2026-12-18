using Head.Engine.Columns;

namespace Head.Engine.Epi;

/// <summary>Trạng thái đủ cột cho một chỉ số KPI, xác định theo <see cref="ColumnMap"/>.</summary>
/// <param name="Available">Tệp có đủ cột cần thiết để tính chỉ số.</param>
/// <param name="Missing">Tên tiếng Việt các cột còn thiếu khi <paramref name="Available"/> là false.</param>
public sealed record KpiFieldAvailability(bool Available, IReadOnlyList<string> Missing)
{
    public static readonly KpiFieldAvailability Ready = new(true, []);

    public static KpiFieldAvailability FromMissing(IReadOnlyList<string> missing) =>
        missing.Count == 0 ? Ready : new(false, missing);
}

/// <summary>
/// Cờ đủ cột cho các chỉ số KPI trên màn Tình hình dịch, để giao diện hiện "Không có dữ liệu" kèm tên cột cần thay vì
/// 0 hoặc 0% khi tệp nguồn thiếu cột. Tách riêng khỏi <see cref="Kpi"/> để giữ nguyên cấu trúc so khớp HEAD 1.0.
/// </summary>
public sealed record KpiAvailability(
    KpiFieldAvailability Total,
    KpiFieldAvailability Alive,
    KpiFieldAvailability Dead,
    KpiFieldAvailability Ratio,
    KpiFieldAvailability PeriodNew,
    KpiFieldAvailability PeriodDeaths,
    KpiFieldAvailability OnArt,
    KpiFieldAvailability Population,
    KpiFieldAvailability Places)
{
    private const string DxLabel = "Ngày XNKĐ";
    private const string DeathLabel = "Ngày tử vong";
    private const string LifeLabel = "Ngày tử vong hoặc Trạng thái người nhiễm";
    private const string ArvLabel = "Ngày điều trị ARV";
    private const string ProvinceLabel = "Tỉnh/TP hiện tại";
    private const string CommuneLabel = "Xã/Phường hiện tại";

    /// <summary>Kiểm tra đủ cột theo <paramref name="map"/> cho từng chỉ số KPI.</summary>
    public static KpiAvailability From(ColumnMap map)
    {
        var hasDx = map.Dx.Length > 0;
        var hasDeath = map.Death.Length > 0;
        var hasLife = hasDeath || map.Status.Length > 0;
        var hasArv = map.Arv.Length > 0;
        var hasProvince = map.Province.Length > 0;
        var hasCommune = map.Commune.Length > 0 || map.CommuneCode.Length > 0;

        static KpiFieldAvailability Check(params (bool Ok, string Label)[] requirements)
        {
            var missing = requirements.Where(r => !r.Ok).Select(r => r.Label).ToArray();
            return KpiFieldAvailability.FromMissing(missing);
        }

        return new KpiAvailability(
            Total: Check((hasDx, DxLabel)),
            Alive: Check((hasDx, DxLabel), (hasLife, LifeLabel)),
            Dead: Check((hasDx, DxLabel), (hasDeath, DeathLabel)),
            Ratio: Check((hasDx, DxLabel), (hasDeath, DeathLabel)),
            PeriodNew: Check((hasDx, DxLabel)),
            PeriodDeaths: Check((hasDx, DxLabel), (hasDeath, DeathLabel)),
            OnArt: Check((hasDx, DxLabel), (hasArv, ArvLabel), (hasLife, LifeLabel)),
            Population: Check((hasDx, DxLabel), (hasLife, LifeLabel), (hasProvince, ProvinceLabel)),
            Places: Check((hasDx, DxLabel), (hasCommune, CommuneLabel)));
    }
}
