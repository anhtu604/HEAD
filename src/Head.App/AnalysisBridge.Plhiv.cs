using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Reports;
using Head.Engine.Tt05;

namespace Head.App;

/// <summary>
/// Số người nhiễm HIV ước tính, một kho cho màn Tình hình dịch, Chỉ tiêu, báo cáo Word tỉnh, NĐ30 và tệp Excel chỉ tiêu. Mọi nơi đọc qua
/// <see cref="ReadPlhiv"/>, ghi qua <see cref="WritePlhiv"/>.
/// <list type="bullet">
/// <item><c>plhiv.estimates</c>: số chưa ghi năm, <c>"Hà Tĩnh": 2100</c>, đúng dạng HEAD 2.0.3 đọc được.</item>
/// <item><c>plhiv.estimatesByYear</c>: số có năm, <c>"Hà Tĩnh|2026": { value, source, date }</c>. Để riêng vì 2.0.3 ghi lại cả
/// <c>plhiv.estimates</c> và bỏ mọi mục nó không hiểu. Bản thử 2.1.0 từng ghi số có năm vào khóa cũ: vẫn đọc, lần ghi sau thì chuyển.</item>
/// </list>
/// </summary>
internal sealed partial class AnalysisBridge
{
    internal const string EstimateSetting = "plhiv.estimates";
    internal const string EstimateByYearSetting = "plhiv.estimatesByYear";

    /// <param name="Key">Khóa trong kho, dùng để sửa đúng số đang hiện.</param>
    /// <param name="Area">Tập tỉnh hoặc địa bàn, không kèm năm.</param>
    internal sealed record StoredPlhiv(string Key, string Area, PlhivEstimate Number);

    private static JsonObject PlhivStore(HeadDatabase db, string setting)
    {
        try
        {
            return db.Settings.Get(setting) is { } json && JsonNode.Parse(json) is JsonObject o ? o : [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    /// <summary>"Hà Tĩnh|2026" → ("Hà Tĩnh", 2026); khóa không có năm thì giữ nguyên.</summary>
    private static (string Area, int? Year) SplitPlhivKey(string key)
    {
        var cut = key.LastIndexOf('|');
        return cut > 0 && int.TryParse(key.AsSpan(cut + 1), NumberStyles.None, CultureInfo.InvariantCulture, out var year) ? (key[..cut], year) : (key, null);
    }

    private static List<StoredPlhiv> DatedPlhiv(JsonObject store)
    {
        var result = new List<StoredPlhiv>();
        foreach (var (key, node) in store)
        {
            if (node is JsonObject o && key.Length <= MaxPopulationKeyLength && SplitPlhivKey(key) is (var area, { } year) && TryPositivePopulation(o["value"], out var value))
                result.Add(new(key, area, new(year, value, Word(o, "source"), Word(o, "date"))));
        }

        return result;

        static string Word(JsonObject o, string name) => o[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
    }

    /// <summary>Số có năm: kho mới, thêm các số bản thử để ở khóa cũ mà kho mới chưa có số cùng địa bàn, cùng năm.</summary>
    private static List<StoredPlhiv> DatedPlhiv(JsonObject store, JsonObject old)
    {
        var dated = DatedPlhiv(store);
        return [.. dated, .. DatedPlhiv(old).Where(o => !dated.Exists(d => d.Number.Year == o.Number.Year && PlhivArea.Same(d.Area, o.Area)))];
    }

    internal static List<StoredPlhiv> ReadPlhiv(HeadDatabase db)
    {
        var old = PlhivStore(db, EstimateSetting);
        var plain = new List<StoredPlhiv>();
        foreach (var (key, node) in old)
            if (!string.IsNullOrWhiteSpace(key) && key.Length <= MaxPopulationKeyLength && TryPositivePopulation(node, out var value)) plain.Add(new(key, key, new(null, value, "", "")));
        return [.. plain, .. DatedPlhiv(PlhivStore(db, EstimateByYearSetting), old)];
    }

    /// <summary>Các số của một địa bàn, theo quy tắc chung <see cref="PlhivArea.Same"/>.</summary>
    internal static List<StoredPlhiv> PlhivOf(IEnumerable<StoredPlhiv> all, string area) => [.. all.Where(e => PlhivArea.Same(e.Area, area))];

    /// <summary>
    /// Số dùng cho một năm, theo quy tắc chung <see cref="PlhivEstimate.For"/>. <c>Key</c> là khóa để sửa số đó, hoặc sửa các số khác nhau của
    /// năm đó; chưa có số thì là <paramref name="area"/>.
    /// </summary>
    private static (string Key, PlhivChoice Choice) PlhivFor(IEnumerable<StoredPlhiv>? all, string area, int year)
    {
        var own = PlhivOf(all ?? [], area);
        var choice = PlhivEstimate.For(own.Select(e => e.Number), year);
        var shown = choice.Number ?? choice.Conflict.FirstOrDefault();
        return (own.Find(e => ReferenceEquals(e.Number, shown))?.Key ?? area, choice);
    }

    /// <summary>
    /// Ghi các thay đổi một lần; <c>null</c> là xóa. Mỗi thay đổi áp dụng cho mọi khóa cùng địa bàn, cùng năm, để số cũ ghi dưới tên khác không
    /// hiện lại. Ghi hai khóa cài đặt nên phải gọi trong <c>Settings.InTransaction</c>.
    /// </summary>
    internal static void WritePlhiv(HeadDatabase db, IEnumerable<(string Area, int? Year, PlhivEstimate? Number)> changes, DateTimeOffset now)
    {
        var plain = PlhivStore(db, EstimateSetting);
        var dated = PlhivStore(db, EstimateByYearSetting);

        // Số có năm của bản thử 2.1.0 rời khóa cũ; kho mới đã có số cùng tỉnh, cùng năm thì bỏ số ở khóa cũ.
        var before = plain.ToJsonString();
        var moving = DatedPlhiv(dated, plain).Select(e => e.Key).Where(k => !dated.ContainsKey(k)).ToList();
        foreach (var key in moving) dated[key] = plain[key]!.DeepClone();
        foreach (var e in DatedPlhiv(plain)) plain.Remove(e.Key);

        foreach (var (area, year, number) in changes)
        {
            var store = year is null ? plain : dated;
            var keys = store.Select(e => e.Key).Where(k => (year is null ? (k, null) : SplitPlhivKey(k)) is var (a, y) && y == year && PlhivArea.Same(a, area)).ToList();
            if (number is null)
            {
                foreach (var key in keys) store.Remove(key);
                continue;
            }

            foreach (var key in keys.Count > 0 ? keys : [year is null ? area : $"{area}|{year}"])
                store[key] = year is null ? number.Value : new JsonObject { ["value"] = number.Value, ["source"] = number.Source, ["date"] = number.Date };
        }

        Save(EstimateByYearSetting, dated);
        // Chỉ đổi số có năm thì không đụng tới khóa cũ, để HEAD 2.0.3 vẫn đọc đúng như trước.
        if (plain.ToJsonString() != before) Save(EstimateSetting, plain);

        void Save(string setting, JsonObject store)
        {
            if (store.Count == 0)
            {
                db.Settings.Remove(setting);
                return;
            }

            var ordered = new JsonObject();
            foreach (var (key, node) in store.OrderBy(e => e.Key, StringComparer.Ordinal)) ordered[key] = node?.DeepClone();
            db.Settings.Set(setting, ordered.ToJsonString(), now);
        }
    }

    /// <summary><c>analysis.estimateSet</c>: sửa hoặc xóa số đang hiện. Sửa số có năm thì bỏ nguồn cũ, vì nguồn đó là của số cũ.</summary>
    private JsonObject SavePlhiv(HeadDatabase db, JsonNode? p)
    {
        var (key, value) = ParsePopulationSet(p);
        var (area, year) = SplitPlhivKey(key);
        var now = time.GetUtcNow();
        var date = now.AddHours(7).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var same = PlhivEstimate.Pick(PlhivOf(ReadPlhiv(db), area).Select(e => e.Number).Where(e => e.Year == year && e.Value == value)).Number;
        PlhivEstimate? number = value is not { } n ? null : year is null ? new(null, n, "", "") : new(year, n, same?.Source ?? "", date);
        db.Settings.InTransaction(() => WritePlhiv(db, [(area, year, number)], now));
        return new JsonObject { ["key"] = key, ["value"] = value is { } saved ? JsonValue.Create(saved) : null };
    }

    /// <summary>Số liệu HIV INFO của cả tuyến cho báo cáo Word tỉnh: không bộ lọc, dân số như màn Tình hình dịch khi không lọc.</summary>
    internal static Tt05ProvinceHiv ProvinceHiv(LoadedAnalysis data, IReadOnlyDictionary<string, double> populations)
    {
        var (people, _) = PopulationFor(data, new Dictionary<string, IReadOnlySet<string>>(), populations);
        return new(data.Epi, data.Scoped, people.Value, people.Overridden ? $"Dân số do đơn vị nhập: {Tt05Text.Number(people.Value)} người."
            : people.Value > 0 ? $"Dân số trung bình năm {Population.Year}: {Tt05Text.Number(people.Value)} người." : "");
    }
}
