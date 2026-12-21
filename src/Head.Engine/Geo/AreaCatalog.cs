using System.Text.Json;
using Head.Engine.Text;

namespace Head.Engine.Geo;

/// <summary>Một xã, phường, đặc khu trong danh mục.</summary>
public sealed record CatalogCommune(string Code, string Name);

/// <summary>Một tỉnh, thành phố và các xã của nó (sắp theo tên riêng, bỏ tiền tố loại đơn vị).</summary>
public sealed record CatalogProvince(string Code, string Name, IReadOnlyList<CatalogCommune> Communes);

/// <summary>
/// Danh mục 34 tỉnh, thành phố và 3.321 xã dùng cho màn Chọn tuyến và địa bàn, đọc từ danh mục xã nhúng
/// (<c>maprows.json</c>: [tỉnh, xã, khu vực, mã tỉnh, mã xã]). HEAD 1.0 lấy cùng danh sách từ gói ranh giới bản đồ.
/// </summary>
public sealed class AreaCatalog
{
    private static readonly Lazy<AreaCatalog> Embedded = new(LoadDefault);

    private readonly Dictionary<string, CatalogProvince> byCode;

    private AreaCatalog(IReadOnlyList<CatalogProvince> provinces, IReadOnlyDictionary<string, string> formerProvinces)
    {
        Provinces = provinces;
        FormerProvinces = formerProvinces;
        byCode = provinces.ToDictionary(p => p.Code, StringComparer.Ordinal);
    }

    /// <summary>Danh mục nhúng (nạp một lần).</summary>
    public static AreaCatalog Default => Embedded.Value;

    /// <summary>Các tỉnh, thành phố sắp theo tên riêng.</summary>
    public IReadOnlyList<CatalogProvince> Provinces { get; }

    /// <summary>
    /// 63 tỉnh, thành phố trước sáp nhập 2025 (cột khu vực "KV …" của danh mục, bỏ tiền tố "KV ") → mã tỉnh hiện nay. Mỗi tỉnh cũ
    /// thuộc trọn một tỉnh mới. Dùng cho tệp báo cáo cũ ghi tên tỉnh cũ (TT05 trước 2025).
    /// </summary>
    public IReadOnlyDictionary<string, string> FormerProvinces { get; }

    public CatalogProvince? FindProvince(string? code) => code is null ? null : byCode.GetValueOrDefault(code);

    public CatalogCommune? FindCommune(string? provinceCode, string? communeCode) =>
        FindProvince(provinceCode)?.Communes.FirstOrDefault(c => c.Code == communeCode);

    /// <summary>Đọc danh mục dạng mảng [tỉnh, xã, khu vực, mã tỉnh, mã xã]; dòng thiếu mã bị bỏ qua.</summary>
    public static AreaCatalog Load(Stream json)
    {
        using var doc = JsonDocument.Parse(json);
        var names = new Dictionary<string, string>(StringComparer.Ordinal);
        var communes = new Dictionary<string, Dictionary<string, string>>(StringComparer.Ordinal);
        var former = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var row in doc.RootElement.EnumerateArray())
        {
            var province = Str(row, 0);
            var commune = Str(row, 1);
            var provinceCode = Str(row, 3);
            var communeCode = Str(row, 4);
            if (provinceCode.Length == 0 || communeCode.Length == 0)
            {
                continue;
            }

            names.TryAdd(provinceCode, province);
            if (Str(row, 2) is { Length: > 3 } region && region.StartsWith("KV ", StringComparison.Ordinal))
            {
                former.TryAdd(region[3..], provinceCode);
            }

            if (!communes.TryGetValue(provinceCode, out var list))
            {
                communes[provinceCode] = list = new Dictionary<string, string>(StringComparer.Ordinal);
            }

            list.TryAdd(communeCode, commune);
        }

        var provinces = names
            .Select(p => new CatalogProvince(
                p.Key,
                p.Value,
                communes[p.Key].Select(c => new CatalogCommune(c.Key, c.Value)).OrderBy(c => SortName(c.Name), ViCollation.Instance).ToArray()))
            .OrderBy(p => SortName(p.Name), ViCollation.Instance)
            .ToArray();
        return new AreaCatalog(provinces, former);
    }

    private static AreaCatalog LoadDefault()
    {
        using var stream = typeof(AreaCatalog).Assembly.GetManifestResourceStream("Head.Engine.Data.maprows.json")
            ?? throw new InvalidOperationException("Thiếu danh mục xã nhúng Head.Engine.Data.maprows.json");
        return Load(stream);
    }

    /// <summary>Tên bỏ tiền tố loại đơn vị ("Tỉnh", "Thành phố", "Xã", "Phường", "Đặc khu") để sắp theo tên riêng.</summary>
    internal static string SortName(string name)
    {
        foreach (var prefix in Prefixes)
        {
            if (name.StartsWith(prefix, StringComparison.Ordinal))
            {
                return name[prefix.Length..];
            }
        }

        return name;
    }

    private static readonly string[] Prefixes = ["Thành phố ", "Tỉnh ", "Phường ", "Xã ", "Đặc khu "];

    private static string Str(JsonElement row, int i) =>
        row.GetArrayLength() > i && row[i].ValueKind == JsonValueKind.String ? row[i].GetString() ?? "" : "";
}
