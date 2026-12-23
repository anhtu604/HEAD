using System.Globalization;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Head.Engine.Geo;
using Head.Engine.Text;

namespace Head.Engine.Tt05;

/// <summary>
/// Một số ước tính quần thể do người dùng nhập (QĐ-T63), cho trọn một tỉnh hiện nay, một năm, một nhóm.
/// </summary>
/// <param name="Province">Mã tỉnh hiện nay.</param>
/// <param name="Group">NCMT, PNBD, MSM hoặc TG.</param>
/// <param name="Date">Ngày nhập, yyyy-MM-dd.</param>
/// <param name="Source">Số quyết định, tên khảo sát… Có thể rỗng.</param>
public sealed record Tt05TypedEstimate(string Province, int Year, string Group, double Value, string Date, string Source)
{
    /// <summary>"Số ước tính nhập tay ngày 23/12/2026. Nguồn: …".</summary>
    [JsonIgnore]
    public string Note => $"Số ước tính nhập tay ngày {Day}" + (Source.Length > 0 ? ". Nguồn: " + Source.TrimEnd('.') : "");

    [JsonIgnore]
    public string Day => DateOnly.TryParseExact(Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) : Date;
}

/// <summary>Số ước tính của tệp báo cáo năm để so với số nhập tay. <paramref name="Text"/>: chữ hiện thay cho số khi không có số dùng được.</summary>
public sealed record Tt05FileEstimate(double? Value, string Text);

/// <summary>Số ước tính của bốn nhóm: số nhập tay trước, không có mới dùng số của báo cáo năm.</summary>
public sealed partial class Tt05Estimates
{
    public const int MaxSource = 200;
    public const string NotANumber = "Nhập số nguyên lớn hơn 0. Chưa có số thì để trống.";
    public const string SourceOnly = "Nhập số ước tính hoặc xóa nguồn";

    private const string Key = "estimate.";
    private readonly Tt05AnnualSeries annual;
    private readonly Dictionary<(string Province, int Year, string Group), Tt05TypedEstimate> typed;

    public static IReadOnlyList<(string Id, string Name)> Groups { get; } =
    [
        ("NCMT", "Nghiện chích ma túy"), ("PNBD", "Phụ nữ bán dâm"), ("MSM", "Nam quan hệ tình dục đồng giới"), ("TG", "Người chuyển đổi giới tính"),
    ];

    public Tt05Estimates(Tt05AnnualSeries annual, IEnumerable<Tt05TypedEstimate> typed)
    {
        this.annual = annual;
        this.typed = typed.ToDictionary(t => (t.Province, t.Year, t.Group));
    }

    /// <summary>Các năm có báo cáo năm hoặc có số nhập tay.</summary>
    public IReadOnlyList<int> Years => [.. annual.Years.Concat(typed.Keys.Select(k => k.Year)).Distinct().Order()];

    public Tt05TypedEstimate? Typed(int year, string province, string group) =>
        Tt05Units.CurrentProvince(province) is { } p ? typed.GetValueOrDefault((p.Code, year, group)) : null;

    /// <summary>Số của báo cáo năm theo khóa; riêng số ước tính thì số nhập tay thay số của tệp và thay phép cộng các tỉnh cũ.</summary>
    public Tt05Figure Value(int year, string province, string key) =>
        key.StartsWith(Key, StringComparison.Ordinal) && Typed(year, province, key[Key.Length..]) is { } own
            ? new(own.Value, Note: own.Note) { Typed = true }
            : annual.Value(year, province, key);

    /// <summary>Số của tệp hiện bên cạnh ô nhập. Năm chưa xác nhận cột thì không đưa số ra (QĐ-T62).</summary>
    public Tt05FileEstimate InFile(int year, string province, string group)
    {
        var f = annual.Estimate(year, province, group);
        if (f.Value is { } v) return new(v, Tt05Text.Number(v));
        if (group is "PNBD" or "MSM" && annual.HasUnconfirmed(year, province)) return new(null, "Tệp có số nhưng chưa xác nhận đúng cột");
        if (f.Lacking is { } lack) return new(null, $"Thiếu số của {lack.Missing} trong {lack.Of} tỉnh cũ");
        return new(null, f.Reason is null || f.Reason.StartsWith("Chưa có số ước tính năm", StringComparison.Ordinal) ? Tt05Analytics.NoValue : f.Reason);
    }

    /// <summary>Câu ở chân bảng nhập: chưa nạp báo cáo năm, năm chưa xác nhận cột, hoặc số trong tệp đã được đổi chỗ.</summary>
    public string? FileNote(int year, string province)
    {
        var columns = Tt05EstimateColumns.Default;
        if (!annual.Years.Contains(year)) return $"Chưa nạp báo cáo năm {year}. Vẫn tính được độ bao phủ bằng số nhập tay.";
        if (annual.HasUnconfirmed(year, province)) return $"Nhập tay số ước tính của hai nhóm chưa xác nhận để tính độ bao phủ năm {year}.";
        return columns.Of(year) == Tt05EstimateReading.Swapped && new[] { "PNBD", "MSM" }.Any(g => annual.Estimate(year, province, g).Value is not null) ? columns.SwappedNote(year) + "." : null;
    }

    /// <summary>Các tỉnh trước sáp nhập, tỉnh cùng tên đứng đầu; tỉnh không sáp nhập thì rỗng.</summary>
    public static IReadOnlyList<string> Former(string province)
    {
        if (Tt05Units.CurrentProvince(province) is not { } p) return [];
        var own = Tt05Index.Province(p.Name);
        var names = AreaCatalog.Default.FormerProvinces.Where(f => f.Value == p.Code).Select(f => f.Key)
            .OrderBy(n => Tt05Index.Province(n) != own).ThenBy(n => n, ViCollation.Instance).ToList();
        return names.Count < 2 ? [] : names;
    }

    /// <summary>"Nhập số của toàn tỉnh hiện nay, gồm … trước sáp nhập"; tỉnh không sáp nhập thì null.</summary>
    public static string? Scope(string province)
    {
        var names = Former(province);
        return names.Count == 0 ? null : $"Nhập số của toàn tỉnh hiện nay, gồm {string.Join(", ", names.SkipLast(1))} và {names[^1]} trước sáp nhập";
    }

    /// <summary>
    /// Đọc ô số: chỉ số nguyên lớn hơn 0; dấu chấm hoặc khoảng trắng chỉ được ngăn hàng nghìn ("1.200", "1 200").
    /// Ô trống trả null và không phải lỗi.
    /// </summary>
    public static bool TryRead(string? text, out double? value)
    {
        value = null;
        var clean = (text ?? "").Replace('\u00a0', ' ').Replace('\u202f', ' ').Trim();
        if (clean.Length == 0) return true;
        if (!Whole().IsMatch(clean)) return false;
        var digits = clean.Replace(".", "", StringComparison.Ordinal).Replace(" ", "", StringComparison.Ordinal);
        if (digits.Length > 12 || double.Parse(digits, CultureInfo.InvariantCulture) is not (> 0 and var n)) return false;
        value = n;
        return true;
    }

    [GeneratedRegex(@"^([0-9]+|[0-9]{1,3}([. ])[0-9]{3}(\2[0-9]{3})*)$", RegexOptions.CultureInvariant)]
    private static partial Regex Whole();
}
