using System.Text.Json;
using Head.Domain.Js;
using Head.Engine.Text;

namespace Head.Engine.Geo;

/// <summary>
/// Tra khu vực (tỉnh cũ) theo tỉnh và tên xã, ba mức khóa, có đánh dấu nhập nhằng (legacy/src/app.js: lớp <c>Dt</c>,
/// hàm nạp <c>Te</c>). Một khóa ánh xạ tới hai khu vực khác nhau là nhập nhằng: mức đó bị bỏ qua, tra tiếp mức sau.
/// </summary>
public sealed class CommuneLookup
{
    private readonly Dictionary<string, Entry>[] levels = [new(StringComparer.Ordinal), new(StringComparer.Ordinal), new(StringComparer.Ordinal)];
    private readonly Dictionary<string, string> byCode = new(StringComparer.Ordinal);

    private readonly record struct Entry(string? Region, bool Ambiguous);

    private static readonly Lazy<CommuneLookup> DefaultLookup = new(LoadDefault);

    /// <summary>Danh mục nhúng, nạp một lần (danh mục địa giới, không phải dữ liệu hồ sơ).</summary>
    public static CommuneLookup Default => DefaultLookup.Value;

    /// <summary>Danh mục nhúng trong Head.Engine (bản chép của danh mục HEAD 1.0).</summary>
    public static CommuneLookup LoadDefault()
    {
        using var stream = typeof(CommuneLookup).Assembly.GetManifestResourceStream("Head.Engine.Data.maprows.json")
            ?? throw new InvalidOperationException("Thiếu danh mục xã nhúng Head.Engine.Data.maprows.json");
        return Load(stream);
    }

    /// <summary>Nạp danh mục dạng mảng [tỉnh, xã, khu vực, mã tỉnh, mã xã], như <c>Te</c>.</summary>
    public static CommuneLookup Load(Stream json)
    {
        var lookup = new CommuneLookup();
        using var doc = JsonDocument.Parse(json);
        foreach (var row in doc.RootElement.EnumerateArray())
        {
            var province = Str(row, 0);
            var commune = Str(row, 1);
            var region = Str(row, 2);
            lookup.Add(TextNormalizer.ProvinceKey(province), commune, region);
            var provinceCode = Str(row, 3);
            var communeCode = Str(row, 4);
            if (provinceCode.Length > 0 && communeCode.Length > 0)
            {
                lookup.byCode[JsString.Trim(provinceCode) + "|" + JsString.Trim(communeCode)] = region;
            }
        }

        return lookup;
    }

    private static string Str(JsonElement row, int i) =>
        row.GetArrayLength() > i && row[i].ValueKind != JsonValueKind.Null ? (row[i].ValueKind == JsonValueKind.String ? row[i].GetString()! : row[i].GetRawText()) : "";

    /// <summary><c>Dt.add</c>.</summary>
    public void Add(string provinceKey, string commune, string region)
    {
        var keys = TextNormalizer.CommuneKeys(commune);
        for (var level = 0; level < 3; level++)
        {
            var key = provinceKey + "|" + keys[level];
            var map = levels[level];
            map[key] = map.TryGetValue(key, out var old) && (old.Ambiguous || old.Region != region)
                ? new Entry(null, true)
                : new Entry(region, false);
        }
    }

    /// <summary><c>Dt.get</c>: khu vực của xã, null khi không tìm thấy hoặc chỉ thấy khóa nhập nhằng.</summary>
    public string? Find(string provinceKey, string? commune)
    {
        var keys = TextNormalizer.CommuneKeys(commune);
        for (var level = 0; level < 3; level++)
        {
            if (levels[level].TryGetValue(provinceKey + "|" + keys[level], out var entry) && !entry.Ambiguous)
            {
                return entry.Region;
            }
        }

        return null;
    }

    /// <summary>Tra theo mã: khóa "mã tỉnh|mã xã" (bảng <c>an</c>).</summary>
    public string? FindByCode(string codeKey) => byCode.GetValueOrDefault(codeKey);

    /// <summary>Các khóa nhập nhằng theo mức (phục vụ kiểm thử, chẩn đoán).</summary>
    public IEnumerable<(int Level, string Key)> AmbiguousKeys()
    {
        for (var level = 0; level < 3; level++)
        {
            foreach (var (key, entry) in levels[level])
            {
                if (entry.Ambiguous)
                {
                    yield return (level, key);
                }
            }
        }
    }

    public IReadOnlyDictionary<string, string> CodeEntries => byCode;
}
