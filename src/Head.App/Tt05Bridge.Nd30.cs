using System.Globalization;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Linkage;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Session;

namespace Head.App;

/// <summary>Chuỗi 95-95-95 cho báo cáo NĐ30, kèm nguồn đã dùng để ghi vào dòng nguồn số liệu.</summary>
internal sealed record Nd30Cascade(JsonObject Values, bool Linked);

/// <summary>
/// Nối 95-95-95 vào báo cáo NĐ30. Có kết quả ghép nối HIV INFO – HMED trong phiên thì dùng nguồn đó, không có mới dùng TT05. Mỗi bảng
/// chỉ dùng một nguồn điều trị. Chưa nạp tệp TT05 quý thì không trả gì, tệp NĐ30 giữ nguyên từng byte như trước.
/// </summary>
internal sealed partial class Tt05Bridge
{
    /// <summary>Kết quả ghép nối đang giữ trong phiên của tuyến này; null khi chưa ghép với HMED.</summary>
    internal Func<SessionToken, HeadDatabase, Tier?, Func<double?, CascadeResult?>?>? Linked { get; set; }

    /// <summary>Trên luồng giao diện; hàm trả về chạy ở luồng nền.</summary>
    internal Func<LoadedAnalysis, DateOnly, Func<int, PlhivChoice>, Nd30Cascade?>? PrepareNd30(SessionToken token, HeadDatabase db, Tier? tier)
    {
        if (tier?.Id is not (TierIds.Province or TierIds.Institute or TierIds.Central) || Active(db).Count == 0) return null;
        Reach reach;
        try
        {
            reach = ReachOf(tier);
        }
        catch (BridgeException)
        {
            return null; // chưa chọn địa bàn: báo cáo NĐ30 vẫn xuất như trước
        }

        var load = PrepareModel(token, db, tier.Id == TierIds.Central);
        var link = Linked?.Invoke(token, db, tier);
        return (data, cutoff, estimateOf) =>
        {
            var own = estimateOf(cutoff.Year);
            if (link?.Invoke(own.Number?.Value) is { } linked) return new(FromLink(linked, own), true);
            var model = load();
            var units = reach.Provinces.Select(p => new Tt05UnitKey(p, null)).ToList();
            var periods = model.Periods.Where(q => new DateOnly(q.Year, 3 * q.Quarter, 14) <= cutoff && units.Any(u => model.Analytics.Series.Has(u, q, "Bảng 4"))).ToList();
            return periods.Count == 0 ? null : new(FromTt05(model.Analytics, periods[^1], units, data, estimateOf(periods[^1].Year)), false);
        };
    }

    private static string Percent(double? num, double? den) => Tt05Round.Percent(num, den) is { } v ? v.ToString("0.0", CultureInfo.InvariantCulture).Replace('.', ',') + "%" : "—";

    private static string EstimateNote(PlhivChoice choice) => choice.Number is not { } e ? choice.Reason : $"Số người nhiễm ước tính: {(e.Year is { } y ? $"năm {y}" : "chưa ghi năm")}{(e.Source.Length > 0 ? $", nguồn {e.Source.TrimEnd('.')}" : "")}.";

    private static JsonObject FromTt05(Tt05Analytics tt, Tt05Period q, List<Tt05UnitKey> units, LoadedAnalysis data, PlhivChoice estimate)
    {
        var at = Tt05Span.OfQuarter(q.Year, q.Quarter);
        var treated = tt.Measure("4.65", at, units);
        var second = tt.Indicator("CS-12b", at, units);
        var coverage = tt.Indicator("CS-07", at, units);
        var fromStart = Tt05Span.FromStart(q.Year, q.Quarter);
        var third = tt.Indicator("CS-06", fromStart, units);
        var period = fromStart.Single ? $"quý {Roman(1)}/{q.Year}" : fromStart.IsYear ? $"năm {q.Year}" : $"{3 * q.Quarter} tháng/{q.Year}";

        // Người còn sống đếm đến cuối quý TT05, hoặc đến ngày dữ liệu khi dữ liệu dừng sớm hơn; cùng mốc với mẫu số của 95 thứ hai.
        var end = new DateOnly(q.Year, 3 * q.Quarter, 14);
        if (DateOnly.TryParseExact(data.Info.ExportDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) && day < end) end = day;
        string N(double? n) => n is { } v ? Tt05Text.Number(v) : "—";
        var notes = new List<string>
        {
            $"Số điều trị lấy từ TT05, Bảng 4, đếm theo nơi điều trị; HIV INFO đếm theo nơi cư trú. Mục tiêu 95 thứ ba tính trên số có kết quả xét nghiệm tải lượng trong {period}.",
        };
        if (EstimateNote(estimate) is { Length: > 0 } e) notes.Add(e);
        if (units.Count > 1 && new[] { treated, second, third }.Any(r => r.Value is not null && r.UnitsUsed < r.UnitsTotal))
            notes.Add($"Số tỉnh có đủ số: đang điều trị {treated.UnitsUsed}/{units.Count}, 95 thứ hai {second.UnitsUsed}/{units.Count}, 95 thứ ba {third.UnitsUsed}/{units.Count}.");
        if (third.Value is not null && third.MissingQuarters.Count > 0) notes.Add($"95 thứ ba thiếu {string.Join(", ", third.MissingQuarters.Select(m => $"quý {Roman(m.Quarter)}/{m.Year}"))}.");
        if (coverage.Value is null) notes.Add("Độ phủ xét nghiệm tải lượng cần đủ 4 quý liên tiếp.");

        // Thiếu tỉnh thì ước tính của cả địa bàn không chia cho số còn sống của một phần địa bàn.
        var first = second.UnitsUsed == units.Count ? estimate.Number?.Value : null;
        return new JsonObject
        {
            ["available"] = true, ["sourceKind"] = "tt05", ["sourceLabel"] = "Số báo cáo TT05 (Bảng 4)",
            ["sourceSummary"] = $"TT05, Bảng 4, đến 14/{3 * q.Quarter:00}/{q.Year}",
            ["cutoffDate"] = end.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture), ["periodLabel"] = $"{q.Year}Q{q.Quarter}",
            ["estimate"] = first, ["aliveHivInfo"] = second.Den, ["treated"] = second.Num ?? treated.Value, ["viralTested"] = coverage.Num, ["suppressed"] = third.Num,
            ["first95"] = Percent(second.Den, first), ["second95"] = Percent(second.Num, second.Den), ["coverage"] = Percent(coverage.Num, coverage.Den), ["third95"] = Percent(third.Num, third.Den),
            ["third95Note"] = $"Mẫu số là {N(third.Den)} xét nghiệm tải lượng có kết quả, {period}",
            ["notes"] = Strings(notes),
        };
    }

    private static JsonObject FromLink(CascadeResult c, PlhivChoice estimate)
    {
        static string Rate(double? v) => v is { } n ? ((decimal)Math.Round(n * 100, 6)).ToString("0.0", CultureInfo.InvariantCulture).Replace('.', ',') + "%" : "—";
        return new JsonObject
        {
            ["available"] = true, ["sourceKind"] = "link", ["sourceLabel"] = "Bản ghi sau ghép HIV INFO – HMED",
            ["cutoffDate"] = DateOnly.TryParse(c.CutoffDate, CultureInfo.InvariantCulture, out var d) ? d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) : c.CutoffDate,
            ["estimate"] = c.Estimate, ["aliveHivInfo"] = c.AliveHivInfo, ["treated"] = c.Treated, ["viralTested"] = c.ViralTested, ["suppressed"] = c.Suppressed,
            ["first95"] = Rate(c.First95), ["second95"] = Rate(c.Second95), ["coverage"] = Rate(c.Coverage), ["third95"] = Rate(c.Third95),
            ["notes"] = EstimateNote(estimate) is { Length: > 0 } e ? Strings([e]) : [],
        };
    }
}
