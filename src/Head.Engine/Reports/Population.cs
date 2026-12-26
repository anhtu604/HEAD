using Head.Domain.Js;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Reports;

/// <summary>Dân số dùng tính tỷ lệ/100.000 cho một tập tỉnh (<c>zzPopVal</c>).</summary>
/// <param name="Provinces">Các tỉnh, sắp theo mã UTF-16.</param>
/// <param name="Key">Khóa của tập tỉnh (tên nối bằng "|"), dùng lưu số người dùng nhập.</param>
/// <param name="Default">Tổng dân số mặc định của các tỉnh có trong bảng.</param>
/// <param name="Missing">Các tỉnh không có trong bảng dân số.</param>
/// <param name="Overridden">Người dùng đã nhập dân số cho tập tỉnh này.</param>
/// <param name="Value">Dân số dùng tính: số người dùng nhập, không có thì số mặc định.</param>
public sealed record PopulationEstimate(
    IReadOnlyList<string> Provinces, string Key, double Default, IReadOnlyList<string> Missing, bool Overridden, double Value);

/// <summary>Dân số trung bình năm 2025 của 34 tỉnh/TP (Cục Thống kê), như bảng <c>zzPOP</c> của HEAD 1.0.</summary>
public static class Population
{
    /// <summary>Năm của số dân trong bảng.</summary>
    public const int Year = 2025;

    private static readonly Dictionary<string, double> ByProvince = new(StringComparer.Ordinal)
    {
        ["ho chi minh"] = 13800000,
        ["ha noi"] = 8860000,
        ["dong nai"] = 4490000,
        ["hai phong"] = 4150000,
        ["ninh binh"] = 3840000,
        ["thanh hoa"] = 3770000,
        ["an giang"] = 3740000,
        ["phu tho"] = 3700000,
        ["bac ninh"] = 3570000,
        ["nghe an"] = 3450000,
        ["vinh long"] = 3400000,
        ["dong thap"] = 3400000,
        ["lam dong"] = 3360000,
        ["hung yen"] = 3310000,
        ["can tho"] = 3220000,
        ["gia lai"] = 3180000,
        ["da nang"] = 3060000,
        ["tay ninh"] = 2980000,
        ["dak lak"] = 2850000,
        ["ca mau"] = 2150000,
        ["khanh hoa"] = 1900000,
        ["quang ngai"] = 1880000,
        ["tuyen quang"] = 1760000,
        ["thai nguyen"] = 1750000,
        ["lao cai"] = 1670000,
        ["quang tri"] = 1580000,
        ["quang ninh"] = 1410000,
        ["ha tinh"] = 1340000,
        ["son la"] = 1340000,
        ["hue"] = 1190000,
        ["lang son"] = 820000,
        ["dien bien"] = 670000,
        ["cao bang"] = 560000,
        ["lai chau"] = 500000,
    };

    /// <summary>
    /// <c>zzPopProvs</c>: các tỉnh đang chọn ở bộ lọc tỉnh, không chọn thì mọi tỉnh của dữ liệu (đã gộp trùng, trong phạm
    /// vi tuyến); bỏ "Không xác định"; sắp theo mã UTF-16 (sort() mặc định của JS).
    /// </summary>
    public static IReadOnlyList<string> Provinces(IReadOnlySet<string>? selected, IEnumerable<CaseRecord> deduped) =>
        [.. (selected ?? (IEnumerable<string>)deduped.Select(r => r.Province))
            .Distinct(StringComparer.Ordinal)
            .Where(p => p != RecordNormalizer.UnknownPlace)
            .Order(StringComparer.Ordinal)];

    /// <summary><c>zzPOP[G(tên)] || 0</c>: dân số mặc định của một tỉnh, không có trong bảng thì 0.</summary>
    public static double Of(string? province) => ByProvince.GetValueOrDefault(TextNormalizer.ProvinceKey(province));

    /// <summary>Tỷ lệ trên 100.000 dân để hiển thị trong các báo cáo.</summary>
    public static string RatePer100k(int alive, double population) =>
        population > 0 ? JsNumber.ToFixed(1e5 * alive / population, 1).Replace('.', ',') : "—";

    /// <summary><c>zzPopVal</c>: dân số của tập tỉnh; <paramref name="overrides"/> là số người dùng đã nhập theo khóa.</summary>
    public static PopulationEstimate Estimate(IReadOnlyList<string> provinces, IReadOnlyDictionary<string, double>? overrides = null)
    {
        var key = string.Join("|", provinces);
        double total = 0;
        var missing = new List<string>();
        foreach (var p in provinces)
        {
            if (ByProvince.TryGetValue(TextNormalizer.ProvinceKey(p), out var n))
            {
                total += n;
            }
            else
            {
                missing.Add(p);
            }
        }

        var overridden = overrides is not null && overrides.TryGetValue(key, out var value);
        return new PopulationEstimate(provinces, key, total, missing, overridden, overridden ? overrides![key] : total);
    }
}
