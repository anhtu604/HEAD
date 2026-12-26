using System.Globalization;
using Head.Engine.Geo;
using Head.Engine.Text;

namespace Head.Engine.Tt05;

/// <summary>
/// Số người nhiễm HIV ước tính của một tỉnh, mẫu số của 95 thứ nhất. <paramref name="Year"/> null là số nhập từ trước HEAD 2.1.0, khi
/// ô nhập chưa hỏi năm.
/// </summary>
/// <param name="Date">Ngày nhập, yyyy-MM-dd; rỗng khi không biết.</param>
public sealed record PlhivEstimate(int? Year, double Value, string Source, string Date)
{
    /// <summary>
    /// Số dùng cho một năm: đúng năm, rồi đến năm gần nhất trước đó, sau cùng là số chưa ghi năm. Năm được chọn có hai số khác nhau thì
    /// không có số nào, kể cả khi năm trước đó có số.
    /// </summary>
    public static PlhivChoice For(IEnumerable<PlhivEstimate> all, int year) =>
        all.Where(e => e.Year is null || e.Year <= year).GroupBy(e => e.Year).OrderByDescending(g => g.Key ?? int.MinValue).Select(Pick).FirstOrDefault() ?? new(null, []);

    /// <summary>Các số của cùng một năm: bằng nhau thì là một số (ưu tiên số có ghi nguồn, rồi số nhập sau), khác nhau thì không chọn.</summary>
    public static PlhivChoice Pick(IEnumerable<PlhivEstimate> sameYear)
    {
        var list = sameYear.ToList();
        return list.Select(e => e.Value).Distinct().Count() > 1 ? new(null, list)
            : new(list.OrderByDescending(e => e.Source.Length > 0).ThenByDescending(e => e.Date, StringComparer.Ordinal).FirstOrDefault(), []);
    }

    public string YearText => Year?.ToString(CultureInfo.InvariantCulture) ?? "Chưa ghi năm";

    public string SourceText => Source.Length > 0 ? Source : "Nhập tay, chưa ghi nguồn";
}

/// <summary>Số được dùng, hoặc các số khác nhau của cùng một năm mà người dùng chưa chọn giữ số nào.</summary>
public sealed record PlhivChoice(PlhivEstimate? Number, IReadOnlyList<PlhivEstimate> Conflict)
{
    /// <summary>Lý do để trống 95 thứ nhất khi có các số khác nhau; không vướng thì rỗng.</summary>
    public string Reason => Conflict.Count == 0 ? ""
        : $"Số người nhiễm ước tính {(Conflict[0].Year is { } y ? $"năm {y}" : "chưa ghi năm")} có {CountText} số khác nhau ({Values}), cần giữ lại một số.";

    /// <summary>"hai", từ ba trở lên thì viết bằng chữ số.</summary>
    public string CountText => Distinct.Count == 2 ? "hai" : $"{Distinct.Count}";

    /// <summary>"60.500 và 61.000".</summary>
    public string Values => string.Join(", ", Distinct.SkipLast(1)) + " và " + Distinct[^1];

    private List<string> Distinct => [.. Conflict.Select(e => e.Value).Distinct().Order().Select(v => Tt05Text.Number(v))];
}

/// <summary>
/// Địa bàn của một số ước tính: các tên tỉnh ngăn bằng "|", hoặc khóa "dia-ban:" của địa bàn dưới tỉnh. Quy tắc duy nhất cho mọi nơi
/// dùng số này.
/// </summary>
public static class PlhivArea
{
    /// <summary>Mã tỉnh hiện nay → khóa tên của mọi tỉnh trước sáp nhập, kể cả tỉnh không sáp nhập.</summary>
    private static readonly Lazy<Dictionary<string, HashSet<string>>> Former = new(() =>
        AreaCatalog.Default.FormerProvinces.GroupBy(f => f.Value).ToDictionary(g => g.Key, g => g.Select(f => NameKey(f.Key)).ToHashSet(StringComparer.Ordinal), StringComparer.Ordinal));

    /// <summary>
    /// Tỉnh hiện nay mà khóa đại diện trọn vẹn: mọi tên đều là cách viết của tên tỉnh hiện nay, hoặc các tên gồm đủ các tỉnh trước sáp
    /// nhập. Chỉ có một phần, lẫn tỉnh khác hoặc không phải tên tỉnh thì null.
    /// </summary>
    public static CatalogProvince? Whole(string area)
    {
        if (Only(area) is not { } p) return null;
        var names = Names(area).Select(NameKey).ToHashSet(StringComparer.Ordinal);
        return names.SetEquals([NameKey(p.Name)]) || Former.Value[p.Code].IsSubsetOf(names) ? p : null;
    }

    /// <summary>Khóa chỉ gồm một phần của tỉnh <paramref name="code"/>, không lẫn tỉnh khác.</summary>
    public static bool IsPartOf(string area, string code) => Only(area)?.Code == code && Whole(area) is null;

    /// <summary>Hai khóa cùng địa bàn: giống hệt, hoặc cùng đại diện trọn một tỉnh hiện nay.</summary>
    public static bool Same(string a, string b) => a == b || Whole(a) is { } p && Whole(b)?.Code == p.Code;

    /// <summary>Các tên trong khóa để hiện cho người dùng.</summary>
    public static string[] Names(string area) => area.Split('|', StringSplitOptions.TrimEntries);

    /// <summary>Tỉnh hiện nay chung của mọi tên trong khóa.</summary>
    private static CatalogProvince? Only(string area)
    {
        var all = Names(area).Select(Tt05Units.CurrentProvince).ToList();
        return all[0] is { } p && all.TrueForAll(x => x?.Code == p.Code) ? p : null;
    }

    private static string NameKey(string name) => TextNormalizer.HeaderKey(name) is var k && k == "thuathienhue" ? "hue" : k;
}
