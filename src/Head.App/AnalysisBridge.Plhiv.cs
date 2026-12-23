using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Reports;
using Head.Engine.Tt05;

namespace Head.App;

/// <summary>
/// Số người nhiễm HIV ước tính (<c>plhiv.estimates</c>), một kho cho màn Tình hình dịch, báo cáo Word tỉnh và tệp Excel chỉ tiêu.
/// Số nhập từ bản cũ: <c>"Hà Tĩnh": 2100</c>, chưa ghi năm. Số có năm: <c>"Hà Tĩnh|2026": { value, source, date }</c>.
/// </summary>
internal sealed partial class AnalysisBridge
{
    internal const string EstimateSetting = "plhiv.estimates";

    /// <param name="Key">Khóa trong kho, dùng để sửa đúng số đang hiện.</param>
    /// <param name="Area">Tập tỉnh hoặc địa bàn, không kèm năm.</param>
    internal sealed record StoredPlhiv(string Key, string Area, PlhivEstimate Number);

    private static JsonObject PlhivStore(HeadDatabase db)
    {
        try
        {
            return db.Settings.Get(EstimateSetting) is { } json && JsonNode.Parse(json) is JsonObject o ? o : [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    internal static List<StoredPlhiv> ReadPlhiv(HeadDatabase db)
    {
        var result = new List<StoredPlhiv>();
        foreach (var (key, node) in PlhivStore(db))
        {
            if (string.IsNullOrWhiteSpace(key) || key.Length > MaxPopulationKeyLength) continue;
            if (node is not JsonObject dated)
            {
                if (TryPositivePopulation(node, out var plain)) result.Add(new(key, key, new(null, plain, "", "")));
                continue;
            }

            var cut = key.LastIndexOf('|');
            if (cut > 0 && int.TryParse(key.AsSpan(cut + 1), NumberStyles.None, CultureInfo.InvariantCulture, out var year) && TryPositivePopulation(dated["value"], out var value))
                result.Add(new(key, key[..cut], new(year, value, Word(dated, "source"), Word(dated, "date"))));
        }

        return result;

        static string Word(JsonObject o, string name) => o[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
    }

    /// <summary>Các số của một địa bàn; một tỉnh thì nhận cả các cách viết tên khác nhau.</summary>
    internal static List<StoredPlhiv> PlhivOf(IEnumerable<StoredPlhiv> all, string area)
    {
        var code = area.Contains('|') ? null : Tt05Units.CurrentProvince(area)?.Code;
        return [.. all.Where(e => e.Area == area || code is not null && !e.Area.Contains('|') && Tt05Units.CurrentProvince(e.Area)?.Code == code)];
    }

    /// <summary>Số dùng cho một năm, theo quy tắc chung <see cref="PlhivEstimate.For"/>.</summary>
    private static StoredPlhiv? PlhivFor(IEnumerable<StoredPlhiv>? all, string area, int year)
    {
        var own = PlhivOf(all ?? [], area);
        return PlhivEstimate.For(own.Select(e => e.Number), year) is { } n ? own.First(e => ReferenceEquals(e.Number, n)) : null;
    }

    /// <summary>Ghi các thay đổi một lần. Số có năm lưu kèm nguồn và ngày nhập; <c>null</c> là xóa.</summary>
    internal static void WritePlhiv(HeadDatabase db, IEnumerable<(string Key, PlhivEstimate? Number)> changes, DateTimeOffset now)
    {
        var store = PlhivStore(db);
        foreach (var (key, number) in changes)
        {
            if (number is null) store.Remove(key);
            else store[key] = number.Year is null ? number.Value : new JsonObject { ["value"] = number.Value, ["source"] = number.Source, ["date"] = number.Date };
        }

        if (store.Count == 0)
        {
            db.Settings.Remove(EstimateSetting);
            return;
        }

        var ordered = new JsonObject();
        foreach (var (key, node) in store.OrderBy(e => e.Key, StringComparer.Ordinal)) ordered[key] = node?.DeepClone();
        db.Settings.Set(EstimateSetting, ordered.ToJsonString(), now);
    }

    /// <summary><c>analysis.estimateSet</c>: sửa hoặc xóa số đang hiện. Sửa số có năm thì bỏ nguồn cũ, vì nguồn đó là của số cũ.</summary>
    private JsonObject SavePlhiv(HeadDatabase db, JsonNode? p)
    {
        var (key, value) = ParsePopulationSet(p);
        var old = ReadPlhiv(db).Find(e => e.Key == key)?.Number;
        var now = time.GetUtcNow();
        var date = now.AddHours(7).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        PlhivEstimate? number = value is not { } n ? null : old?.Year is null ? new(null, n, "", "") : new(old.Year, n, old.Value == n ? old.Source : "", date);
        WritePlhiv(db, [(key, number)], now);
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
