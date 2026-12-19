using System.Text.Json.Nodes;
using Head.Engine.Geo;
using Head.Engine.Quality;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Embed;

namespace Head.App;

/// <summary>
/// Trang HTML nhúng web (hộp thoại "Xuất HTML" của HEAD 1.0): <c>analysis.embedCode</c> trả mã nhúng để giao diện chép qua
/// <c>app.copyText</c>; <c>analysis.exportEmbed</c> lưu trang HIV_Dashboard_Nhung_Web. Trang chỉ có số tổng hợp theo ô xã ×
/// cư trú × giới × nhóm tuổi × đối tượng; khi số liệu lỡ mang họ tên hay số giấy tờ của hồ sơ thì chặn, không trả gì.
/// </summary>
internal sealed partial class AnalysisBridge
{
    /// <summary>Tiêu đề trang tối đa (ô tiêu đề của hộp thoại).</summary>
    private const int MaxEmbedTitle = 200;

    /// <summary>Đọc <c>{ embed: { title, kpi, map, charts, quality } }</c>; thiếu thì dùng mặc định của HEAD 1.0.</summary>
    internal static (string Title, EmbedOptions Options) ParseEmbed(JsonNode? p)
    {
        var e = p?["embed"];
        if (e is null)
        {
            return (EmbedData.DefaultTitle, new EmbedOptions());
        }

        if (e is not JsonObject o)
        {
            throw new BridgeException("invalid_params", "Tùy chọn trang nhúng không hợp lệ.");
        }

        bool Flag(string key, bool fallback) => o[key] switch
        {
            null => fallback,
            JsonValue v when v.TryGetValue<bool>(out var b) => b,
            _ => throw new BridgeException("invalid_params", "Tùy chọn trang nhúng không hợp lệ."),
        };
        var title = o["title"] switch
        {
            null => EmbedData.DefaultTitle,
            JsonValue v when v.TryGetValue<string>(out var s) && s.Length <= MaxEmbedTitle => s,
            _ => throw new BridgeException("invalid_params", "Tiêu đề trang nhúng không hợp lệ."),
        };
        var options = new EmbedOptions(Flag("kpi", true), Flag("map", true), Flag("charts", true), Flag("quality", false));
        return (title, options);
    }

    /// <summary>Số liệu trang (<c>fa</c>) theo bộ lọc, kỳ, ngày chốt hiện tại, đã qua kiểm tra định danh (<c>ya</c>).</summary>
    private static JsonObject EmbedJson(
        LoadedAnalysis data, AnalysisRequest request, string title, EmbedOptions options, DateOnly today, double createdUtcMs)
    {
        var (input, records, _, _, selection, areaKeys) = ChartData(data, request, today);
        var vien = TierScope.InstituteVariant(data.Tier, instituteBuild: false);
        var version = BridgeHost.AppVersion;

        var inputs = new EmbedInputs(
            records, data.Intake.RawRecords, data.Epi, data.Quality, data.State,
            QualityContext.Create(records.Cutoff, records.Period, today), data.Intake.Map, data.Tier, vien, input.Kvpn,
            FilterRows(data, selection, areaKeys), selection,
            request.PopulationOverrides ?? new Dictionary<string, double>(StringComparer.Ordinal), data.Intake.Unmerged.Count,
            version.IndexOf('+', StringComparison.Ordinal) is var plus and >= 0 ? version[..plus] : version,
            TierScope.Meta(data.Tier, vien).FullLabel, today, createdUtcMs);
        if (data.Stamp == RawStamp) title += " · " + RawNote;
        var json = EmbedData.Build(inputs, title, options, CommuneShapes.Default, CommuneLookup.Default);
        var (population, subProvince) = PopulationFor(data, selection, request.PopulationOverrides);
        if (subProvince && json["pop"] is JsonObject embedPopulation)
        {
            embedPopulation["scopeValue"] = population.Value;
        }
        var found = EmbedData.IdentityScan(json, title, data.Intake.RawRecords, data.Quality);
        return found.Count > 0
            ? throw new BridgeException("analysis.identified", $"Đã chặn xuất: phát hiện dữ liệu định danh ({string.Join(", ", found)}).")
            : json;
    }

    /// <summary><c>analysis.embedCode</c>: mã nhúng, số xã, số ô, dung lượng (KB), tên tệp khi lưu.</summary>
    private JsonObject EmbedCode(LoadedAnalysis data, AnalysisRequest request, string title, EmbedOptions options, DateOnly today)
    {
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        var json = EmbedJson(data, request, title, options, today, created);
        var code = EmbedPage.Snippet(json, enforcePopulationScope: true);
        return new JsonObject
        {
            ["code"] = code,
            ["communes"] = json["cm"]!.AsArray().Count,
            ["units"] = json["units"]!.AsArray().Count,
            ["kb"] = Math.Round(System.Text.Encoding.UTF8.GetByteCount(code) / 1024.0, MidpointRounding.AwayFromZero),
            ["fileName"] = EmbedPage.FileName(created),
        };
    }

    /// <summary><c>analysis.exportEmbed</c>: trang HTML đứng riêng, mở trực tiếp hoặc nhúng bằng iframe.</summary>
    private static ExportFile EmbedExport(
        LoadedAnalysis data, AnalysisRequest request, string title, EmbedOptions options, DateOnly today, double createdUtcMs, string? folder)
    {
        var json = EmbedJson(data, request, title, options, today, createdUtcMs);
        var html = EmbedPage.Html(json["title"]!.GetValue<string>(), EmbedPage.Snippet(json, enforcePopulationScope: true));
        return new ExportFile(
            "embedHtml", EmbedPage.FileName(createdUtcMs), System.Text.Encoding.UTF8.GetBytes(html), 1, json["units"]!.AsArray().Count, folder);
    }
}
