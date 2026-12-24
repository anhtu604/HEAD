using System.Text.RegularExpressions;
using Head.Engine.Geo;
using Head.Engine.Text;
using Head.Engine.Tiers;

namespace Head.Engine.Tt05;

/// <summary>Tên xã trong tệp so với địa bàn đang chọn.</summary>
public enum Tt05CommuneMatch
{
    /// <summary>Đúng xã đang chọn, và cả nước chỉ có một xã mang tên này.</summary>
    Same,

    /// <summary>Trùng tên xã đang chọn, nhưng tỉnh khác cũng có xã tên này. Tệp không ghi tỉnh nên phải hỏi.</summary>
    Ambiguous,

    /// <summary>Tên khác xã đang chọn.</summary>
    Different,
}

/// <summary>
/// Tệp "Xuất theo biểu" của tài khoản xã (G10b). Mỗi quý bắt đầu bằng dòng tên xã, sau đó có thể có bệnh viện và trạm y tế. Số của xã
/// là dòng tên xã đầu tiên: dòng nhãn quý cộng cả xã lẫn đơn vị nên có thể gấp đôi. Một số biểu có thêm một dòng trùng đúng tên xã,
/// chưa rõ ý nghĩa: giữ riêng ở <see cref="Extras"/>, không vào số của xã và không vào tổng các đơn vị.
/// </summary>
public static partial class Tt05Communes
{
    /// <summary>Biểu của mẫu mà tệp xã không có, nên hai biểu cuối của tệp xã đánh số lùi một.</summary>
    public const string EarlyDiagnosis = "Bảng 7";

    public const string NoEarlyDiagnosis = "Chẩn đoán sớm ở trẻ dưới 18 tháng · Tệp xã không có bảng này";

    [GeneratedRegex(@"^(xã|phường|đặc khu|thị trấn)\s+\S", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Prefix();

    private static readonly Lazy<ILookup<string, (string Province, string Code)>> Names = new(() => AreaCatalog.Default.Provinces
        .SelectMany(p => p.Communes.Select(c => (Key: Key(c.Name), p.Name, c.Code))).ToLookup(c => c.Key, c => (c.Name, c.Code), StringComparer.Ordinal));

    // Giữ dấu: có tám cặp xã cùng tỉnh chỉ khác nhau ở dấu. Chỉ bỏ qua chữ hoa, khoảng trắng và chỗ đặt dấu thanh.
    private static string Key(string name) => TextNormalizer.ToneLast(name);

    /// <summary>Biểu chẩn đoán sớm mà tệp xã không có: không phải thiếu biểu.</summary>
    public static bool Absent(Tt05Workbook workbook, Tt05Sheet sheet) =>
        workbook.Commune is not null && sheet is { Name: EarlyDiagnosis, Status: Tt05SheetStatus.Missing };

    /// <summary>Hai tên là cùng một xã, kể cả dấu.</summary>
    public static bool Same(string a, string b) => Key(a) == Key(b);

    /// <summary>
    /// Đánh dấu tệp xã: không có dòng tên tỉnh, và mọi khối của mọi biểu bắt đầu bằng cùng một tên xã. Không đủ thì giữ nguyên, đọc như
    /// trước đây.
    /// </summary>
    internal static List<Tt05Sheet> Mark(List<Tt05Sheet> sheets)
    {
        var blocks = sheets.SelectMany(s => s.Blocks).Where(b => b.Rows.Count > 0).ToList();
        if (blocks.Count == 0 || !Prefix().IsMatch(blocks[0].Rows[0].Name.Normalize())) return sheets;
        var commune = blocks[0].Rows[0].Name;
        if (blocks.Any(b => !Same(b.Rows[0].Name, commune) || b.Rows.Any(r => Tt05Units.IsProvince(r.Name)))) return sheets;
        return [.. sheets.Select(s => s with { Blocks = [.. s.Blocks.Select(b => b with { Commune = commune })] })];
    }

    internal static IReadOnlyList<Tt05ProvinceRows> Group(Tt05Block block) => block.Rows.Count == 0 ? [] :
        [new(block.Rows[0] with { Name = block.Commune! }, [.. block.Rows.Skip(1).Where(r => !Tt05Units.Invalid(r.Name) && !Same(r.Name, block.Commune!))])];

    /// <summary>Các dòng trùng tên xã phía sau dòng đầu tiên.</summary>
    public static IReadOnlyList<Tt05Row> Extras(Tt05Block block) => block.Commune is null ? [] :
        [.. block.Rows.Skip(1).Where(r => Same(r.Name, block.Commune))];

    /// <summary>So tên xã trong tệp với địa bàn đang chọn.</summary>
    public static Tt05CommuneMatch Match(string name, TierArea area) =>
        !Same(name, area.CommuneName ?? "") ? Tt05CommuneMatch.Different
        : Names.Value[Key(name)].Count() <= 1 ? Tt05CommuneMatch.Same : Tt05CommuneMatch.Ambiguous;

    /// <summary>Các tỉnh có xã mang tên này.</summary>
    public static IReadOnlyList<string> Provinces(string name) => [.. Names.Value[Key(name)].Select(c => c.Province)];
}

/// <summary>Một quý có số khác nhau ở các tệp của cùng xã. <see cref="Chosen"/> null là người dùng chưa chọn.</summary>
public sealed record Tt05CommuneChoice(Tt05Period Period, IReadOnlyList<long> Files, long? Chosen);

/// <summary>Lựa chọn đã lưu: quý, tệp được dùng và các tệp đã so khi chọn.</summary>
public sealed record Tt05SavedChoice(string Period, long Chosen, IReadOnlyList<long> Among);

public static class Tt05CommuneFiles
{
    /// <summary>
    /// Nhiều tệp của cùng xã (chỉ có xã, có đơn vị). Cùng quý, cùng số thì mỗi dòng chỉ dùng một lần. Khác số thì chỉ dùng tệp đã chọn;
    /// chưa chọn, hoặc có thêm tệp khác số sau khi chọn, thì quý đó chưa dùng số của tệp nào.
    /// </summary>
    public static (IReadOnlyList<Tt05Source> Used, IReadOnlyList<Tt05CommuneChoice> Choices) Resolve(
        IReadOnlyList<Tt05Source> sources, IReadOnlyCollection<Tt05SavedChoice> saved)
    {
        var indexes = sources.OrderBy(s => s.Id).Select(s => new Tt05Index(s)).ToList();
        var choices = new List<Tt05CommuneChoice>();
        foreach (var period in sources.SelectMany(s => s.Workbook.Sheets).SelectMany(s => s.Blocks).Select(b => b.Period).OfType<Tt05Period>().Distinct().Order())
        {
            var files = indexes.Where(i => i.Has(period)).ToList();
            if (!files.SelectMany((a, i) => files.Skip(i + 1).Select(b => (a, b))).Any(p => Differ(p.a, p.b, period))) continue;
            var ids = files.Select(f => f.Source.Id).ToList();
            var choice = saved.FirstOrDefault(c => c.Period == period.Label && ids.Contains(c.Chosen) && ids.All(c.Among.Contains));
            choices.Add(new(period, ids, choice?.Chosen));
        }

        return ([.. sources.Select(s => s with { Workbook = Without(s.Workbook, [.. choices.Where(c => c.Files.Contains(s.Id) && c.Chosen != s.Id).Select(c => c.Period)]) })], choices);
    }

    private static Tt05Workbook Without(Tt05Workbook workbook, HashSet<Tt05Period> periods) => periods.Count == 0 ? workbook
        : workbook with { Sheets = [.. workbook.Sheets.Select(s => s with { Blocks = [.. s.Blocks.Where(b => b.Period is not { } p || !periods.Contains(p))] })] };

    // Chỉ so dòng có ở cả hai tệp: tệp chỉ có xã không có dòng của các đơn vị.
    private static bool Differ(Tt05Index a, Tt05Index b, Tt05Period period) => Tt05Catalog.Default.Sheets.Any(sheet =>
        a.Get(sheet.Name, period) is { } x && b.Get(sheet.Name, period) is { } y &&
        x.Rows.Any(r => y.Rows.TryGetValue(r.Key, out var other) && !(r.Value is { } p && other is { } q && Tt05Combined.SameRow(p, q))));
}
