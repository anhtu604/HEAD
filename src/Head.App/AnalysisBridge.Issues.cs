using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Issues;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Tiers;

namespace Head.App;

/// <summary>
/// Màn Vấn đề: <c>analysis.issues</c> (cảnh báo Đỏ/Vàng của tab Vấn đề HEAD 1.0, PHCR theo xã, ngưỡng của tuyến) và
/// <c>analysis.phcrSet</c> (lưu tham số PHCR của người dùng). Kết quả chỉ có số tổng hợp, tên địa bàn và lời mô tả, không
/// có dòng hồ sơ; danh sách hồ sơ của một cảnh báo lấy qua <c>analysis.records</c> với mã mục <c>issue.…</c>.
/// </summary>
internal sealed partial class AnalysisBridge
{
    /// <summary>Khóa cài đặt lưu tham số PHCR (<c>phcrState</c> của HEAD 1.0).</summary>
    internal const string PhcrSettingKey = "phcr.params";

    /// <summary>Tiền tố mã mục danh sách của một cảnh báo.</summary>
    internal const string IssuePrefix = "issue.";

    /// <summary>Tham số PHCR đã lưu; chưa có hoặc hỏng thì mặc định.</summary>
    internal static PhcrSettings ReadPhcr(HeadDatabase db)
    {
        var stored = db.Settings.Get(PhcrSettingKey);
        if (stored is null)
        {
            return PhcrSettings.Default;
        }

        try
        {
            return ParsePhcr(JsonNode.Parse(stored));
        }
        catch (Exception ex) when (ex is System.Text.Json.JsonException or BridgeException)
        {
            return PhcrSettings.Default;
        }
    }

    /// <summary>
    /// Làm sạch tham số PHCR như <c>sanitizePhcrStateForPref</c>: k là số không âm, tối đa 1000 (sai thì 2); SD mẫu hoặc
    /// tổng thể; tháng T hợp lệ hoặc trống; ngưỡng tháng theo tỉnh là số nguyên dương (làm tròn) hoặc trống (tắt).
    /// </summary>
    internal static PhcrSettings ParsePhcr(JsonNode? p)
    {
        if (p is not JsonObject o)
        {
            throw new BridgeException("invalid_params", "Tham số PHCR không hợp lệ.");
        }

        var k = Number(o["minExcess"]) is { } x && double.IsFinite(x) && x >= 0 && x <= 1000 ? x : Phcr.DefaultExcessOverMean;
        var population = o["sdMode"] is JsonValue sv && sv.TryGetValue<string>(out var sd) && sd == "population";
        var month = o["evalMonth"] is JsonValue mv && mv.TryGetValue<string>(out var ym) ? Phcr.ParseYearMonth(ym) : null;
        var byProvince = new Dictionary<string, double?>(StringComparer.Ordinal);
        if (o["minMonthlyByProvince"] is JsonObject m)
        {
            foreach (var (name, value) in m)
            {
                var key = Phcr.ProvinceKey(name);
                if (key.Length == 0 || key.Length > 80 || byProvince.Count >= 100)
                {
                    continue;
                }

                byProvince[key] = Number(value) is { } n && double.IsFinite(n) && Math.Round(n, MidpointRounding.AwayFromZero) > 0
                    ? Math.Round(n, MidpointRounding.AwayFromZero)
                    : null;
            }
        }

        return new PhcrSettings(k, population, month, byProvince);

        static double? Number(JsonNode? n) => n is JsonValue v
            ? v.TryGetValue<double>(out var d) ? d
            : v.TryGetValue<long>(out var l) ? l
            : v.TryGetValue<int>(out var i) ? i
            : v.TryGetValue<string>(out var s) && double.TryParse(s, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var ds) ? ds
            : null
            : null;
    }

    internal static JsonObject PhcrJson(PhcrSettings s)
    {
        var provinces = new JsonObject();
        foreach (var (key, value) in s.MinMonthlyByProvince.OrderBy(e => e.Key, StringComparer.Ordinal))
        {
            provinces[key] = value is { } v ? JsonValue.Create(v) : null;
        }

        return new JsonObject
        {
            ["minExcess"] = s.ExcessOverMean,
            ["sdMode"] = s.PopulationSd ? "population" : "sample",
            ["evalMonth"] = s.EvalMonth?.Ym ?? "",
            ["minMonthlyByProvince"] = provinces,
        };
    }

    private static IssueResult FindIssues(LoadedAnalysis data, AnalysisRequest request, PhcrSettings phcr, DateOnly today)
    {
        var records = Filter(data, request, today).Records;
        var context = QualityContext.Create(records.Cutoff, records.Period, today);
        var quality = data.Quality.Compute(records.Raw, context, data.State);
        return IssueFinder.Find(new IssueInputs(records, quality, data.Quality, data.State, data.Tier?.Config?.Thresholds, phcr, today));
    }

    /// <summary>Mã mục danh sách của cảnh báo: <c>issue.MÃ</c>, thêm khóa xã/tỉnh khi một loại có nhiều cảnh báo.</summary>
    private static string IssueId(Issue i) => IssuePrefix + i.Code + (i.Key is { } k ? "." + k : "");

    /// <summary>Cảnh báo dùng tập nền thô còn sống (HTCT, lỗi logic) hay dữ liệu đã gộp trùng.</summary>
    private static QualityListBase IssueBase(Issue i) =>
        i.Code is IssueCatalog.Residence or IssueCatalog.Logic ? QualityListBase.Alive : QualityListBase.Analysis;

    private static string IssueLabel(Issue i) => i.Code switch
    {
        IssueCatalog.Phcr => $"{i.Kind.Label}: {i.Phcr!.Commune}",
        IssueCatalog.Residence when i.Key is not null => $"{i.Kind.Label}: {IssueArea(i)}",
        _ => i.Kind.Label,
    };

    private static string IssueArea(Issue i) => i.Phcr?.Commune ?? (i.Subset.Count > 0
        ? i.Key == i.Subset[0].Province ? i.Subset[0].Province : i.Subset[0].Commune
        : CommuneName(i.Key ?? ""));

    /// <summary>Mục danh sách của một cảnh báo, cho <c>analysis.records</c>: đúng các hồ sơ liên quan, theo thứ tự tập nền.</summary>
    private static QualityListItem IssueItem(LoadedAnalysis data, AnalysisRequest request, string id, PhcrSettings phcr, DateOnly today)
    {
        var issue = FindIssues(data, request, phcr, today).Issues.FirstOrDefault(i => IssueId(i) == id && i.Subset.Count > 0)
            ?? throw new BridgeException("analysis.noItem", "Cảnh báo này không còn trong dữ liệu đang xem.");
        var members = new HashSet<CaseRecord>(issue.Subset, ReferenceEqualityComparer.Instance);
        return new QualityListItem(id, "Vấn đề", IssueLabel(issue), IssueBase(issue), members.Contains);
    }

    /// <summary><c>analysis.issues</c>.</summary>
    private static JsonObject Issues(LoadedAnalysis data, AnalysisRequest request, PhcrSettings settings, DateOnly today)
    {
        var (records, cutoff, period, _, _) = Filter(data, request, today);
        var result = FindIssues(data, request, settings, today);
        var tier = data.Tier;
        var thresholds = tier?.Config?.Thresholds;
        var context = QualityContext.Create(records.Cutoff, records.Period, today);
        var dedup = data.Quality.Compute(records.Raw, context, data.State).Dedup.Sum();
        var hasArv = data.Intake.Map.Arv.Length > 0;
        var p = result.Phcr;

        JsonObject IssueJson(Issue i)
        {
            var json = new JsonObject
            {
                ["id"] = IssueId(i),
                ["code"] = i.Code,
                ["label"] = i.Kind.Label,
                ["area"] = i.Key is null ? null : IssueArea(i),
                ["group"] = i.Kind.Group,
                ["weight"] = i.Kind.Weight,
                ["level"] = i.Level,
                ["problem"] = i.Problem,
                ["count"] = i.Code == IssueCatalog.Duplicate ? dedup : i.Subset.Count,
                ["where"] = i.Code == IssueCatalog.Duplicate ? null : IssueFinder.Where(i.Subset),
                ["check"] = i.Check,
                ["question"] = i.Kind.Question,
                ["source"] = i.Kind.Source,
                // Danh sách hồ sơ: bản ghi trùng xem ở mục gộp trùng của màn Chất lượng.
                ["list"] = i.Code == IssueCatalog.Duplicate ? "dup" : i.Subset.Count > 0 ? IssueId(i) : null,
            };
            if (i.Phcr is { } c)
            {
                json["phcr"] = CommuneJson(c);
            }

            return json;
        }

        static JsonObject CommuneJson(PhcrCommune c)
        {
            var k = c.Counts;
            return new JsonObject
            {
                ["province"] = c.Province,
                ["commune"] = c.Commune,
                ["a"] = k.A,
                ["b"] = k.B,
                ["c"] = k.C,
                ["x"] = k.X,
                ["monthT"] = k.MonthT,
                ["mean"] = k.Mean,
                ["sd"] = k.Sd,
                ["threshold"] = k.Threshold,
                ["meanPlusK"] = k.MeanPlusK,
                ["excess"] = k.Excess,
                ["minMonthly"] = k.MinMonthly,
                ["criteria"] = k.CriteriaStatus,
                ["primary"] = k.PrimaryMet,
                ["supplement"] = k.SupplementMet,
            };
        }

        static JsonArray Window(YearMonth start, YearMonth end) => [start.Vi, end.Vi];

        var raised = result.Issues.Select(i => i.Code).ToHashSet(StringComparer.Ordinal);
        var quiet = IssueCatalog.ImplementedOrder
            .Where(c => !raised.Contains(c))
            .Select(c => (JsonNode?)new JsonObject
            {
                ["code"] = c,
                ["label"] = IssueCatalog.Get(c).Label,
                ["note"] = c == IssueCatalog.NoArv && !hasArv ? "Tệp không có cột ngày điều trị ARV." : null,
            });

        string Summary(string code, bool red)
        {
            var kind = IssueCatalog.Get(code);
            if (code == IssueCatalog.Phcr)
            {
                return red
                    ? $"X > μ + 2σ và X > μ + {Phcr.Dec(p.ExcessOverMean).Replace(",00", "", StringComparison.Ordinal)} (đủ 48 tháng nền)"
                    : "Ca tháng T ≥ ngưỡng tháng của tỉnh (nếu có)";
            }

            var rule = thresholds?[code] as JsonObject;
            var text = rule?[red ? "summaryRed" : "summaryYellow"] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
            return text ?? (red ? kind.DefaultRed : kind.DefaultYellow);
        }

        var w = p.Windows;
        return new JsonObject
        {
            ["cutoff"] = Iso(cutoff),
            ["lifeCutoff"] = Iso(records.LifeCutoff),
            ["period"] = PeriodJson(period, cutoff),
            ["tierLabel"] = tier?.Config?.ShortLabel,
            ["red"] = result.Issues.Count(i => i.Level == "red"),
            ["yellow"] = result.Issues.Count(i => i.Level == "yellow"),
            ["issues"] = Array(result.Issues.Select(i => (JsonNode?)IssueJson(i))),
            ["quiet"] = Array(quiet),
            ["thresholds"] = Array(IssueCatalog.ImplementedOrder.Select(c => (JsonNode?)new JsonObject
            {
                ["code"] = c,
                ["label"] = IssueCatalog.Get(c).Label,
                ["method"] = IssueCatalog.Get(c).Method,
                ["yellow"] = Summary(c, red: false),
                ["red"] = Summary(c, red: true),
            })),
            ["phcr"] = new JsonObject
            {
                ["params"] = PhcrJson(settings),
                ["month"] = w.T.Ym,
                ["monthLabel"] = w.T.Vi,
                ["windows"] = new JsonObject
                {
                    ["a"] = Window(w.AStart, w.AEnd),
                    ["b"] = Window(w.BStart, w.BEnd),
                    ["c"] = Window(w.CStart, w.CEnd),
                    ["x"] = Window(w.XStart, w.XEnd),
                },
                ["sdLabel"] = p.SdLabel,
                ["hasBaseline"] = p.HasSufficientBaseline,
                ["baselineNote"] = p.HasSufficientBaseline ? null : p.InsufficientBaselineMessage,
                ["communes"] = p.Communes.Count,
                ["red"] = p.Red,
                ["yellow"] = p.Yellow,
                ["suggestionLabel"] = Phcr.ProvinceSuggestionLabel,
                ["disclaimer"] = Phcr.SignalDisclaimer,
                ["provinces"] = Array(p.Provinces.Select(r => (JsonNode?)new JsonObject
                {
                    ["province"] = r.Province,
                    ["key"] = Phcr.ProvinceKey(r.Province),
                    ["suggested"] = Phcr.SuggestedFor(r.Province),
                    ["minMonthly"] = r.MinMonthly,
                    ["communes"] = r.CommunesWithCases,
                    ["red"] = r.Red,
                    ["yellow"] = r.Yellow,
                })),
                // Tuyến nhiều tỉnh (Viện, Trung ương hoặc chưa chọn tuyến khi có nhiều tỉnh): tóm tắt theo tỉnh.
                ["byProvince"] = tier?.Id is TierIds.Institute or TierIds.Central || (tier is null && p.Provinces.Count > 1),
            },
        };
    }
}
