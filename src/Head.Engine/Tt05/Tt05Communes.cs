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

    /// <summary>
    /// Các chỗ khác số giữa các tệp của một quý, để người dùng chọn. Cột tổng đứng trước, cột tách nam nữ đứng sau.
    /// </summary>
    public static IReadOnlyList<Tt05CommuneDifference> Differences(IReadOnlyList<Tt05Source> sources, Tt05CommuneChoice choice)
    {
        var files = choice.Files.Select(id => new Tt05Index(sources.Single(s => s.Id == id))).ToList();
        var all = new List<(bool Split, Tt05CommuneDifference Item)>();
        foreach (var spec in Tt05Catalog.Default.Sheets)
        {
            var slices = files.Select(f => f.Get(spec.Name, choice.Period)).ToList();
            foreach (var key in slices.OfType<Tt05Index.Slice>().SelectMany(s => s.Rows.Keys).Distinct())
            {
                var rows = slices.Select(s => s?.Rows.GetValueOrDefault(key)).ToList();
                var have = rows.OfType<Tt05Row>().ToList();
                // Một tệp có hai dòng cùng tên đơn vị thì không so từng cột được.
                if (slices.Any(s => s is not null && s.Rows.TryGetValue(key, out var r) && r is null))
                {
                    if (slices.Count(s => s?.Rows.ContainsKey(key) == true) > 1)
                        all.Add((false, new(Shown(spec.Name), key.Facility ?? "", "Có tệp ghi nhiều dòng cùng tên", [.. slices.Select(_ => "")])));
                    continue;
                }

                if (have.Count < 2) continue;
                foreach (var column in spec.Columns)
                {
                    string Value(Tt05Row? r) => r is null ? "Không có dòng" : r.Text(column.Col) ?? (r.Numbers[column.Col] is { } n
                        ? n.ToString("#,0.####", new System.Globalization.CultureInfo("vi-VN")) : "Chưa có số");
                    var values = rows.Select(Value).ToList();
                    if (have.Select(Value).Distinct().Count() < 2) continue;
                    var path = column.Path.Split(" > ");
                    all.Add((path[^1] is "Nam" or "Nữ", new(Shown(spec.Name), key.Facility ?? "", string.Join(" · ", path
                        .Where(p => p is not ("Tổng số" or "Số lượng" or "Số khách hàng" or "Số người được nhận dịch vụ") && !p.StartsWith("Người từ 15 tuổi", StringComparison.Ordinal))), values)));
                }
            }
        }

        string Shown(string sheet) => sources.Select(s => s.Workbook.Sheet(sheet)).FirstOrDefault(s => s?.Status == Tt05SheetStatus.Ok)?.Shown ?? sheet;
        return [.. all.OrderBy(d => d.Split).Select(d => d.Item)];
    }

    /// <summary>Tệp có dòng của đơn vị trong xã ở quý này.</summary>
    public static bool HasUnits(Tt05Source source, Tt05Period period) =>
        source.Workbook.Sheets.SelectMany(s => s.Blocks).Any(b => b.Period == period && b.Commune is not null && Tt05Communes.Group(b)[0].Facilities.Count > 0);

    // Chỉ so dòng có ở cả hai tệp: tệp chỉ có xã không có dòng của các đơn vị.
    private static bool Differ(Tt05Index a, Tt05Index b, Tt05Period period) => Tt05Catalog.Default.Sheets.Any(sheet =>
        a.Get(sheet.Name, period) is { } x && b.Get(sheet.Name, period) is { } y &&
        x.Rows.Any(r => y.Rows.TryGetValue(r.Key, out var other) && !(r.Value is { } p && other is { } q && Tt05Combined.SameRow(p, q))));
}
