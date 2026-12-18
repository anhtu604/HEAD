using System.Globalization;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using CompareInfo = Head.Engine.Tiers.CompareInfo;

namespace Head.App;

/// <summary>
/// Số tham chiếu khu vực, cả nước (ô nhập "Số HIV còn sống, tử vong" của HEAD 1.0) và số liệu biểu đồ gửi cho màn Tình hình dịch.
/// HEAD 1.0 giữ số trong ô nhập đến khi đổi cách so sánh; HEAD 2.0 lưu theo cách so sánh của tuyến (<see cref="CompareInfo.Key"/>)
/// trong cài đặt, dùng cho màn hình và mọi tệp xuất. Tuyến xã so với toàn tỉnh tính từ tệp nên không nhập.
/// </summary>
internal sealed partial class AnalysisBridge
{
    /// <summary>Tiền tố khóa cài đặt; khóa đủ là tiền tố cộng khóa so sánh (ví dụ <c>kvpn.TINH:IPHCM</c>).</summary>
    internal const string KvpnPrefix = "kvpn.";

    /// <summary>Số lớn nhất nhận được (cả nước chưa tới 1 triệu người nhiễm).</summary>
    private const long KvpnMax = 99_999_999;

    /// <summary>Các biểu đồ màn Tình hình dịch vẽ từ đặc tả của <see cref="EpiCharts.Epidemic"/> (số giống tệp xuất).</summary>
    private static readonly string[] ScreenCharts =
    [
        "trend", "monthlyPeriod", "regionChart", "periodCompare", "riskTrend", "communeTrend", "sexNew", "ageChart", "routeChart",
        "riskTrend2", "aliveRisk", "deadAge", "deadRisk", "deadCause",
    ];

    private static CompareInfo CompareOf(Tier? tier) => TierScope.Compare(tier, TierScope.InstituteVariant(tier, instituteBuild: false));

    internal static string KvpnKey(Tier? tier) => KvpnPrefix + CompareOf(tier).Key;

    /// <summary>Số đã nhập cho cách so sánh của tuyến; chưa có, hỏng hoặc tuyến xã thì trống.</summary>
    internal static KvpnInputs ReadKvpn(HeadDatabase db, Tier? tier)
    {
        if (CompareOf(tier).Mode == TierIds.Commune || db.Settings.Get(KvpnKey(tier)) is not { } stored)
        {
            return new KvpnInputs();
        }

        try
        {
            return ParseKvpn(JsonNode.Parse(stored), CompareOf(tier).Mode);
        }
        catch (Exception ex) when (ex is System.Text.Json.JsonException or BridgeException or InvalidOperationException)
        {
            return new KvpnInputs();
        }
    }

    /// <summary>
    /// <c>{ natAlive, natDead, natDate, regAlive, regDead, regDate }</c>: số nguyên không âm (chuỗi chữ số, không có số 0 đứng đầu)
    /// hoặc trống; ngày yyyy-mm-dd hoặc trống (trống: lấy ngày tính như HEAD 1.0). Tuyến Viện, trung ương chỉ có cả nước.
    /// </summary>
    internal static KvpnInputs ParseKvpn(JsonNode? p, string mode)
    {
        if (p is not JsonObject o)
        {
            throw new BridgeException("invalid_params", "Số khu vực, cả nước không hợp lệ.");
        }

        string Count(string name)
        {
            var s = o[name] is JsonValue v && v.TryGetValue<string>(out var x) ? x.Trim() : o[name] is null ? "" : null;
            if (s is null || (s.Length > 0 && (s.Length > 8 || !s.All(char.IsAsciiDigit) || (s.Length > 1 && s[0] == '0')
                || long.Parse(s, CultureInfo.InvariantCulture) > KvpnMax)))
            {
                throw new BridgeException("invalid_params", "Số khu vực, cả nước phải là số nguyên không âm.");
            }

            return s;
        }

        string Date(string name)
        {
            var s = o[name] is JsonValue v && v.TryGetValue<string>(out var x) ? x.Trim() : o[name] is null ? "" : null;
            if (s is null || (s.Length > 0 && !DateOnly.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)))
            {
                throw new BridgeException("invalid_params", "Ngày tính của số khu vực, cả nước không hợp lệ.");
            }

            return s;
        }

        var region = mode == TierIds.Province;
        return new KvpnInputs(
            Count("natAlive"), Count("natDead"), Date("natDate"),
            region ? Count("regAlive") : "", region ? Count("regDead") : "", region ? Date("regDate") : "");
    }

    private static JsonObject KvpnJson(KvpnInputs k) => new()
    {
        ["natAlive"] = k.NatAlive,
        ["natDead"] = k.NatDead,
        ["natDate"] = k.NatDate,
        ["regAlive"] = k.RegAlive,
        ["regDead"] = k.RegDead,
        ["regDate"] = k.RegDate,
    };

    /// <summary><c>analysis.kvpnSet</c>: lưu số cho cách so sánh của tuyến trong phiên (không lấy từ giao diện).</summary>
    private JsonObject SaveKvpn(HeadDatabase db, Tier? tier, JsonNode? p)
    {
        var mode = CompareOf(tier).Mode;
        if (mode == TierIds.Commune)
        {
            throw new BridgeException("invalid_params", "Tuyến xã so với toàn tỉnh tính từ tệp, không nhập số.");
        }

        var inputs = ParseKvpn(p, mode);
        var json = KvpnJson(inputs);
        db.Settings.Set(KvpnKey(tier), json.ToJsonString(), time.GetUtcNow());
        return json;
    }

    /// <summary>
    /// Khối so sánh của màn Tình hình dịch: số của địa bàn (theo bộ lọc), các mức tham chiếu có số (khu vực hoặc toàn tỉnh,
    /// cả nước) với ngày tính, ghi chú lệch ngày, số đã nhập để mở lại hộp thoại.
    /// </summary>
    private static JsonObject CompareJson(KvpnComparison k, int alive, int dead, KvpnInputs stored)
    {
        JsonObject? Level(KvpnLevel? l) => l is null ? null : new JsonObject
        {
            ["label"] = l.Label,
            ["hasData"] = l.HasData,
            ["alive"] = l.Alive,
            ["dead"] = l.Dead,
            ["date"] = l.Date.RefDateLabel,
            ["stale"] = l.Date.Stale,
        };

        return new JsonObject
        {
            ["mode"] = k.Mode,
            ["title"] = k.Title,
            ["localName"] = k.LocalName,
            ["alive"] = alive,
            ["dead"] = dead,
            ["region"] = Level(k.Region),
            ["national"] = Level(k.National),
            ["missing"] = k.Missing,
            ["periodNote"] = k.PeriodNote,
            ["warnNote"] = k.WarnNote,
            ["inputs"] = KvpnJson(stored),
        };
    }

    /// <summary>
    /// Đặc tả biểu đồ của tab Tình hình dịch cho giao diện: tiêu đề theo tuyến, ghi chú, nhãn, các dãy số (bỏ màu, giao diện tô
    /// theo token). Chỉ có số tổng hợp và tên địa bàn.
    /// </summary>
    private static JsonObject ScreenChartsJson(Dictionary<string, JsonObject> specs, Tier? tier, CompareInfo compare)
    {
        var o = new JsonObject();
        foreach (var id in ScreenCharts)
        {
            if (!specs.TryGetValue(id, out var spec))
            {
                continue;
            }

            var monthly = spec["type"]?.GetValue<string>() == "area" || (id == "communeTrend" && spec["type"]?.GetValue<string>() == "hbar");
            var series = new JsonArray();
            foreach (var s in spec["series"]?.AsArray() ?? [])
            {
                var item = new JsonObject { ["name"] = s?["name"]?.DeepClone(), ["data"] = s?["data"]?.DeepClone() };
                if (s?["labels"] is JsonArray labels)
                {
                    item["labels"] = labels.DeepClone();
                }

                if (monthly) item["color"] = s?["color"]?.DeepClone();
                series.Add(item);
            }

            o[id] = new JsonObject
            {
                ["title"] = monthly ? spec["title"]!.DeepClone() : EpiCharts.Heading(id, tier, compare),
                ["note"] = spec["periodNote"]?.DeepClone() ?? "",
                ["empty"] = spec["note"]?.DeepClone() ?? "",
                ["labels"] = spec["labels"]?.DeepClone() ?? new JsonArray(),
                ["series"] = series,
            };
            if (monthly)
            {
                o[id]!["kind"] = spec["type"]!.DeepClone();
                o[id]!["warning"] = spec["warnNote"]?.DeepClone();
            }
        }

        return o;
    }
}
