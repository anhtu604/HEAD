using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Hmed;
using Head.Engine.Tiers;
using Head.Export.Hmed;
using Head.Export.Reports;
using Head.Session;

namespace Head.App;

/// <summary>Tham số của <c>hmed.run</c>: ngày chốt (null là mặc định), bộ lọc, tỉnh của bản đồ.</summary>
internal sealed record HmedRequest(string? Cutoff, HmedFilters Filters, string? MapProvince)
{
    public static HmedRequest Parse(JsonNode? p)
    {
        var filter = p?["filter"] as JsonObject;
        IReadOnlySet<string>? Set(string key)
        {
            // LECH-24: false mang nghĩa chọn 0 mục; mảng rỗng vẫn là tất cả theo hợp đồng cũ.
            if (filter?[key] is JsonValue value && value.TryGetValue<bool>(out var enabled) && !enabled)
            {
                return new HashSet<string>(StringComparer.Ordinal);
            }

            if (filter?[key] is not JsonArray a)
            {
                return null;
            }

            var values = new HashSet<string>(StringComparer.Ordinal);
            foreach (var item in a)
            {
                values.Add(item is JsonValue v && v.TryGetValue<string>(out var s) ? s : throw Invalid("Bộ lọc không hợp lệ."));
            }

            return values.Count > 0 ? values : null;
        }

        return new HmedRequest(
            Date(p?["cutoff"], "Ngày chốt"),
            new HmedFilters(Set("facilities"), Set("provinces"), Set("communes"), Set("sexes"), Set("ages"), Set("risks"),
                Date(filter?["arvFrom"], "Ngày bắt đầu ARV") ?? "", Date(filter?["arvTo"], "Ngày bắt đầu ARV") ?? ""),
            p?["mapProvince"] is JsonValue m && m.TryGetValue<string>(out var province) && province.Length > 0 ? province : null);
    }

    private static string? Date(JsonNode? node, string label)
    {
        if (node is null)
        {
            return null;
        }

        if (node is not JsonValue v || !v.TryGetValue<string>(out var s))
        {
            throw Invalid($"{label} không hợp lệ.");
        }

        if (s.Length == 0)
        {
            return null;
        }

        return DateOnly.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)
            ? s
            : throw Invalid($"{label} không hợp lệ.");
    }

    private static BridgeException Invalid(string message) => new("hmed.invalid", message);
}

/// <summary>Kết quả gộp HMED giữ trong bộ nhớ đệm của phiên.</summary>
internal sealed record CachedHmedMerged(string Key, HmedMerged Merged, int Files);

/// <summary>Bản ghi HMED đã chuẩn bị tại ngày chốt giữ trong bộ nhớ đệm của phiên.</summary>
internal sealed record CachedHmedPrepared(string Key, string Cutoff, HmedPrepared Prepared);

/// <summary>
/// <c>hmed.run</c>: phân tích các tệp HMED đang dùng cho màn Phân tích HMED. Trên luồng giao diện đọc danh sách tệp và (khi
/// chưa có trong bộ nhớ) kết quả đọc tệp đã lưu; ở luồng nền gộp (<c>mergeHmed</c>), chuẩn bị bản ghi tại ngày chốt
/// (<c>prepareRecords</c>), tính báo cáo theo bộ lọc (<c>computeReport</c>), lựa chọn bộ lọc và bản đồ xã. Kết quả gộp và
/// bản ghi đã chuẩn bị giữ trong bộ nhớ đến khi khóa phiên hoặc đổi tệp HMED; kết quả trả về không có trường định danh.
/// Mọi tuyến đều dùng được (tuyến Viện, Trung ương ở chế độ tổng hợp: HEAD 1.0 không khác gì về số liệu).
/// </summary>
internal sealed class HmedBridge
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    private readonly SessionScope scope;
    private readonly TimeProvider time;
    private readonly SessionCache<CachedHmedMerged> merged;
    private readonly SessionCache<CachedHmedPrepared> prepared;

    public HmedBridge(SessionManager session, TimeProvider? clock = null)
    {
        scope = SessionScope.For(session);
        time = clock ?? TimeProvider.System;
        merged = new SessionCache<CachedHmedMerged>(scope);
        prepared = new SessionCache<CachedHmedPrepared>(scope);
    }

    public static bool Handles(string method) => method.StartsWith("hmed.", StringComparison.Ordinal);

    /// <summary>Lệnh xuất tệp của màn Phân tích HMED: lưu qua hộp thoại chọn thư mục như các tệp xuất khác.</summary>
    internal static readonly IReadOnlySet<string> ExportMethods =
        new HashSet<string>(StringComparer.Ordinal) { "hmed.exportExcel", "hmed.exportSlides" };

    /// <summary>Bỏ kết quả đang giữ. Đổi tệp HMED thì khóa của tập tệp đổi, không cần gọi.</summary>
    public void Forget()
    {
        scope.RunLocked(() =>
        {
            merged.SetLocked(null);
            prepared.SetLocked(null);
        });
    }

    /// <summary>Bước 1, trên luồng giao diện: kiểm tra tham số, đọc tệp HMED đang dùng khi cần.</summary>
    /// <returns>Phần tính toán, chạy được ở luồng nền.</returns>
    public Func<JsonNode?> Begin(string method, JsonNode? p) =>
        BeginScoped(method, p).Compute;

    /// <summary>Như <see cref="Begin"/>, trả thêm <see cref="SessionToken"/> để cầu nối kiểm tra lại trước khi trả kết quả.</summary>
    internal (SessionToken Token, Func<JsonNode?> Compute) BeginScoped(string method, JsonNode? p)
    {
        if (method != "hmed.run")
        {
            throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}");
        }

        var token = scope.Capture();
        var db = scope.Database(token);
        var request = HmedRequest.Parse(p);
        var today = Today();
        var source = Source(db, token, today, stage => Progress?.Invoke("hmed", stage));
        return (token, () =>
        {
            var item = source();
            var result = Run(token, item.Key, item.Merged, item.Files, request, today);
            scope.EnsureValid(token);
            return result;
        });
    }

    /// <summary>
    /// <c>hmed.exportExcel</c> (sổ Tong_hop_HMED), <c>hmed.exportSlides</c> (tệp trình chiếu Trinh_chieu_HMED), bước 1 trên luồng
    /// giao diện: kiểm tra tham số (ngày chốt, bộ lọc, tỉnh của bản đồ như <c>hmed.run</c>; ảnh biểu đồ giao diện vẽ, chế độ biểu
    /// đồ xu hướng), đọc tệp khi cần và thư mục lưu lần trước. Hàm trả về chạy ở luồng nền, dựng tệp theo đúng bộ lọc màn hình
    /// đang hiện. Tệp chỉ có số tổng hợp và tên địa bàn, mọi tuyến đều xuất được.
    /// </summary>
    public Func<ExportFile> BeginExport(string method, JsonNode? p, Tier? tier) =>
        BeginExportScoped(method, p, tier).Build;

    /// <summary>Như <see cref="BeginExport"/>, trả thêm <see cref="SessionToken"/> để kiểm tra trước khi chọn thư mục và ghi tệp.</summary>
    internal (SessionToken Token, Func<ExportFile> Build) BeginExportScoped(string method, JsonNode? p, Tier? tier)
    {
        if (!ExportMethods.Contains(method))
        {
            throw new BridgeException("unknown_method", "Lệnh không hợp lệ.");
        }

        var token = scope.Capture();
        var db = scope.Database(token);
        var request = HmedRequest.Parse(p);
        var images = ChartPictures.Parse(p?["images"]);
        var trendMode = p?["trendMode"] switch
        {
            null => "quarter",
            JsonValue v when v.TryGetValue<string>(out var mode) && mode is "quarter" or "year" => mode,
            _ => throw new BridgeException("hmed.invalid", "Chế độ biểu đồ xu hướng không hợp lệ."),
        };
        var today = Today();
        var source = Source(db, token, today, stage => Progress?.Invoke("hmed", stage));
        var folder = AnalysisBridge.ReadFolder(db.Settings.Get(AnalysisBridge.ExportFolderKey));
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        var tierLabel = TierScope.Meta(tier, TierScope.InstituteVariant(tier, instituteBuild: false)).FullLabel;
        var version = BridgeHost.AppVersion;
        version = version.IndexOf('+', StringComparison.Ordinal) is var plus and >= 0 ? version[..plus] : version;
        return (token, () =>
        {
            var item = source();
            var ready = Ready(token, item.Key, item.Merged, request.Cutoff, today);
            var report = HmedReporter.Compute(ready, request.Filters);
            var options = HmedView.Options(ready, request.Filters.Provinces);
            var info = new HmedExportInfo(
                report,
                item.Merged.Meta,
                HmedExportText.FilterRows(options, request.Filters, emptyMeansNone: true),
                version,
                "HEAD",
                tierLabel.Length > 0 ? tierLabel : "HEAD",
                created,
                images)
            {
                TrendMode = trendMode,
                MapStatus = HmedExportText.MapStatus(HmedView.Map(report, request.MapProvince, CommuneShapes.Default), report.Kpi.Managed),
            };
            ExportFile file;
            if (method == "hmed.exportSlides")
            {
                var count = HmedDeck.SlideCount(info);
                file = new ExportFile("hmedSlides", HmedDeck.FileName(report.CutoffDate), HmedDeck.Write(info), count, count - 3, folder);
            }
            else
            {
                var sheets = HmedWorkbook.Sheets(info);
                file = new ExportFile(
                    "hmedSummary", HmedWorkbook.FileName(report.CutoffDate), HmedWorkbook.Write(info), sheets.Count, sheets.Sum(s => s.Rows.Count), folder);
            }

            scope.EnsureValid(token);
            return file;
        });
    }

    private DateOnly Today() => DateOnly.FromDateTime((time.GetUtcNow() + VietnamOffset).Date);

    /// <summary>
    /// Báo bước đang chạy khi gộp các tệp HMED (việc <c>hmed</c>, bước <c>merge</c> rồi <c>compute</c>) cho chỉ báo của giao diện
    /// (như <see cref="AnalysisBridge.Progress"/>). Dùng lại kết quả gộp đang giữ thì không báo.
    /// </summary>
    internal Action<string, string>? Progress { get; set; }

    private Func<CachedHmedMerged> Source(HeadDatabase db, SessionToken token, DateOnly today, Action<string>? stage = null) =>
        SourceOrNull(db, token, today, stage) ?? throw new BridgeException("hmed.noData", "Chưa có tệp HMED.");

    /// <summary>Như <see cref="Source"/>, nhưng chưa có tệp HMED thì null (màn Ghép nối vẫn chạy được với Sổ A6).</summary>
    /// <param name="stage">Báo <c>merge</c> trước khi gộp, <c>compute</c> sau khi gộp; không gộp (dùng lại) thì không báo.</param>
    internal Func<CachedHmedMerged>? SourceOrNull(HeadDatabase db, SessionToken token, DateOnly today, Action<string>? stage = null)
    {
        var infos = db.Datasets.List(DatasetKinds.Hmed).Where(d => d.Active).OrderBy(d => d.Id).ToList();
        if (infos.Count == 0)
        {
            return null;
        }

        // Năm hiện tại là mốc kiểm tra năm sinh khi gộp: đổi năm thì gộp lại.
        var key = string.Join(",", infos.Select(i => i.Id)) + "@" + today.Year;
        CachedHmedMerged? cached = null;
        if (!scope.TryRunLocked(token, () =>
        {
            cached = merged.ValueLocked is { } m && m.Key == key ? m : null;
        }))
        {
            throw SessionScope.Locked();
        }

        Action<string>? safeStage = stage is null ? null : s =>
        {
            if (scope.IsValid(token))
            {
                stage(s);
            }
        };
        return () =>
        {
            if (cached is not null)
            {
                scope.EnsureValid(token);
                return cached;
            }

            scope.EnsureValid(token);
            // D01: đọc các tệp đã lưu ở luồng nền, qua kết nối đọc riêng.
            var documents = scope.Read(token, r => infos.Select(i => (i.FileName, Docs: r.Datasets.ReadDocuments(i.Id, r.Revoked))).ToList());
            safeStage?.Invoke("merge");
            scope.EnsureValid(token);
            var result = Merge(token, key, documents, today.Year);
            safeStage?.Invoke("compute");
            scope.EnsureValid(token);
            return result;
        };
    }

    private CachedHmedMerged Merge(SessionToken token, string key, List<(string FileName, IReadOnlyList<StoredDocument> Docs)> documents, int year)
    {
        var sources = documents.Select(d => WorkBridge.HmedSourceOf(d.FileName, d.Docs)).ToList();
        var result = new CachedHmedMerged(key, HmedMerge.Merge(sources, year), sources.Count);
        if (!scope.TryRunLocked(token, () =>
        {
            merged.SetLocked(result);
            prepared.SetLocked(null);
        }))
        {
            throw SessionScope.Locked();
        }

        return result;
    }

    private JsonNode Run(SessionToken token, string key, HmedMerged data, int files, HmedRequest request, DateOnly today)
    {
        var defaultCutoff = HmedStatus.ResolveCutoff(data.Patients, null, data.MaxVisitDate);
        var ready = Ready(token, key, data, request.Cutoff, today);
        var report = HmedReporter.Compute(ready, request.Filters);
        var map = HmedView.Map(report, request.MapProvince, CommuneShapes.Default);
        return new JsonObject
        {
            ["source"] = new JsonObject
            {
                ["files"] = files,
                ["patients"] = data.Patients.Count,
                ["summary"] = HmedMerge.Summary(data.Meta, data.Patients.Count, files),
                ["maxVisitDate"] = data.MaxVisitDate,
            },
            ["cutoff"] = ready.Cutoff,
            ["defaultCutoff"] = defaultCutoff.Length > 0 ? defaultCutoff : null,
            ["options"] = JsonSerializer.SerializeToNode(HmedView.Options(ready, request.Filters.Provinces), HmedJson.Default.HmedFilterOptions),
            ["report"] = JsonSerializer.SerializeToNode(report, HmedJson.Default.HmedReport),
            ["map"] = map is null ? null : JsonSerializer.SerializeToNode(map, HmedJson.Default.HmedMapView),
        };
    }

    /// <summary>Bản ghi đã chuẩn bị tại ngày chốt (giữ trong bộ nhớ theo tập tệp và ngày chốt).</summary>
    private HmedPrepared Ready(SessionToken token, string key, HmedMerged data, string? requestCutoff, DateOnly today)
    {
        // Ngày chốt mặc định: ngày khám mới nhất của kết quả gộp (resolveCutoffDate).
        var cutoff = requestCutoff ?? HmedStatus.ResolveCutoff(data.Patients, null, data.MaxVisitDate);
        HmedPrepared? ready = null;
        if (!scope.TryRunLocked(token, () =>
        {
            ready = prepared.ValueLocked is { } p && p.Key == key && p.Cutoff == cutoff ? p.Prepared : null;
        }))
        {
            throw SessionScope.Locked();
        }

        if (ready is null)
        {
            ready = HmedReporter.Prepare(data.Patients, cutoff, today);
            if (!prepared.TrySet(token, new CachedHmedPrepared(key, cutoff, ready)))
            {
                throw SessionScope.Locked();
            }
        }

        return ready;
    }
}

/// <summary>
/// Ảnh biểu đồ do giao diện vẽ (SVG sang PNG) gửi kèm lệnh xuất HMED: <c>{ khóa: { png (base64), ratio } }</c>, khóa là một
/// trong các biểu đồ của tệp trình chiếu (<see cref="HmedDeck.ChartOrder"/>).
/// </summary>
internal static class ChartPictures
{
    /// <summary>Mỗi ảnh tối đa 8 MB (biểu đồ 1520 điểm ảnh chiều ngang thường dưới 300 KB).</summary>
    private const int MaxBytes = 8 * 1024 * 1024;

    private static readonly byte[] Signature = [137, 80, 78, 71, 13, 10, 26, 10];

    public static IReadOnlyDictionary<string, ChartImage> Parse(JsonNode? p)
    {
        var images = new Dictionary<string, ChartImage>(StringComparer.Ordinal);
        if (p is null)
        {
            return images;
        }

        if (p is not JsonObject o)
        {
            throw Invalid();
        }

        foreach (var (key, node) in o)
        {
            if (!HmedDeck.ChartOrder.Contains(key)
                || node is not JsonObject image
                || image["png"] is not JsonValue pv || !pv.TryGetValue<string>(out var base64) || base64.Length > MaxBytes / 3 * 4 + 4
                || image["ratio"] is not JsonValue rv || !rv.TryGetValue<double>(out var ratio) || !double.IsFinite(ratio) || ratio is < 0.05 or > 20)
            {
                throw Invalid();
            }

            byte[] png;
            try
            {
                png = Convert.FromBase64String(base64);
            }
            catch (FormatException)
            {
                throw Invalid();
            }

            if (png.Length <= Signature.Length || !png.AsSpan(0, Signature.Length).SequenceEqual(Signature))
            {
                throw new BridgeException("hmed.invalid", "Ảnh biểu đồ không phải tệp PNG.");
            }

            images[key] = new ChartImage(png, ratio);
        }

        return images;
    }

    private static BridgeException Invalid() => new("hmed.invalid", "Ảnh biểu đồ không hợp lệ.");
}
