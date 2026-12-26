using System.Globalization;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Text;

namespace Head.Engine.Tt05;

/// <summary>
/// Số người nhiễm HIV còn sống theo HIV INFO, mẫu số của 95 thứ hai, theo tỉnh cư trú. Cuối quý không sau ngày dữ liệu thì đếm đến cuối
/// quý. Cuối quý sau ngày dữ liệu không quá 3 tháng thì đếm đến ngày dữ liệu và ghi rõ ngày. Cách xa hơn thì chưa có số.
/// Quý báo cáo kết thúc ngày 14 tháng cuối quý (Thông tư 05, Điều 3), cùng mốc với phần đối chiếu nguồn.
/// </summary>
public sealed class Tt05HivKnown
{
    public const string Needed = "Cần HIV INFO";

    private readonly Dictionary<string, List<CaseRecord>> home;
    private readonly DateOnly? asOf;
    private readonly Dictionary<(string, DateOnly), int> cache = [];
    private readonly Lock gate = new();

    /// <param name="exportDate">Ngày dữ liệu của tệp HIV INFO (yyyy-MM-dd).</param>
    public Tt05HivKnown(IEnumerable<CaseRecord> records, string? exportDate)
    {
        home = records.Where(r => Tt05Units.CurrentProvince(r.Province) is not null)
            .GroupBy(r => Tt05Units.CurrentProvince(r.Province)!.Name).ToDictionary(g => Tt05Index.Province(g.Key), g => g.ToList());
        asOf = DateOnly.TryParseExact(exportDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
    }

    public Tt05Figure Alive(string province, Tt05Period period)
    {
        if (asOf is not { } data) return new(null, "Chưa rõ ngày dữ liệu của HIV INFO");
        var end = new DateOnly(period.Year, period.Quarter * 3, 14);
        if (end.AddMonths(-3) > data) return new(null, $"HIV INFO có số đến {Day(data)}, cách cuối quý trên 3 tháng");
        var at = end <= data ? end : data;
        var key = Tt05Index.Province(province);
        if (!home.TryGetValue(key, out var records)) return new(null, "HIV INFO chưa có hồ sơ của tỉnh");
        int count;
        lock (gate)
        {
            if (!cache.TryGetValue((key, at), out count)) cache[(key, at)] = count = records.Count(r => CaseLife.AtCutoff(r, at) == LifeState.Alive);
        }

        return new(count, Note: $"Mẫu số: người nhiễm HIV còn sống đến {Day(at)}, theo HIV INFO");
    }

    private static string Day(DateOnly d) => d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture);
}

/// <summary>Nối các nguồn ngoài tệp quý cho <see cref="Tt05Analytics"/>: báo cáo năm kèm số ước tính nhập tay, HIV INFO, dân số.</summary>
public static class Tt05Outside
{
    /// <param name="populations">Dân số người dùng nhập ở màn Báo cáo, theo tên tỉnh.</param>
    public static Tt05External Of(Tt05Estimates annual, Tt05HivKnown? hiv, IReadOnlyDictionary<string, double> populations)
    {
        var population = PopulationSource(populations);
        return (key, unit, period) =>
        {
            if (key == "hivKnown") return hiv?.Alive(unit.Province, period) ?? new(null, Tt05HivKnown.Needed);
            if (key == "population") return population(key, unit, period);
            return annual.Value(period.Year, unit.Province, key);
        };
    }

    internal static readonly Tt05External DefaultPopulation = PopulationSource(new Dictionary<string, double>());

    public static Tt05External PopulationSource(IReadOnlyDictionary<string, double> populations)
    {
        var typed = populations.Where(p => !p.Key.Contains('|')).GroupBy(p => Tt05Index.Province(p.Key)).ToDictionary(g => g.Key, g => g.Last().Value);
        return (key, unit, _) =>
        {
            if (key != "population") return default;
            return typed.TryGetValue(Tt05Index.Province(unit.Province), out var own) ? new(own, Note: "Dân số do đơn vị nhập ở màn Báo cáo")
                : Population.Of(unit.Province) is > 0 and var n ? new(n, Note: $"Dân số trung bình năm {Population.Year}") : new(null, "Cần dân số");
        };
    }
}
