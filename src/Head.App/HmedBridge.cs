using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Hmed;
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
            if (filter?[key] is not JsonArray a)
            {
                return null;
            }

            var values = new HashSet<string>(StringComparer.Ordinal);
            foreach (var item in a)
            {
                values.Add(item is JsonValue v && v.TryGetValue<string>(out var s) ? s : throw Invalid("Bộ lọc không hợp lệ."));
            }

            // Không chọn mục nào nghĩa là tất cả, như viên lọc của HEAD 1.0.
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

    private readonly SessionManager session;
    private readonly TimeProvider time;
    private readonly object gate = new();
    private (string Key, HmedMerged Merged, int Files)? merged;
    private (string Key, string Cutoff, HmedPrepared Prepared)? prepared;

    public HmedBridge(SessionManager session, TimeProvider? clock = null)
    {
        this.session = session;
        time = clock ?? TimeProvider.System;
        session.Locked += _ => Forget();
    }

    public static bool Handles(string method) => method.StartsWith("hmed.", StringComparison.Ordinal);

    /// <summary>Bỏ kết quả đang giữ (khóa phiên). Đổi tệp HMED thì khóa của tập tệp đổi, không cần gọi.</summary>
    public void Forget()
    {
        lock (gate)
        {
            merged = null;
            prepared = null;
        }
    }

    /// <summary>Bước 1, trên luồng giao diện: kiểm tra tham số, đọc tệp HMED đang dùng khi cần.</summary>
    /// <returns>Phần tính toán, chạy được ở luồng nền.</returns>
    public Func<JsonNode?> Begin(string method, JsonNode? p)
    {
        if (method != "hmed.run")
        {
            throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}");
        }

        HeadDatabase db;
        try
        {
            db = session.Database;
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }

        var request = HmedRequest.Parse(p);
        var today = DateOnly.FromDateTime((time.GetUtcNow() + VietnamOffset).Date);
        var infos = db.Datasets.List(DatasetKinds.Hmed).Where(d => d.Active).OrderBy(d => d.Id).ToList();
        if (infos.Count == 0)
        {
            throw new BridgeException("hmed.noData", "Chưa có tệp HMED.");
        }

        // Năm hiện tại là mốc kiểm tra năm sinh khi gộp: đổi năm thì gộp lại.
        var key = string.Join(",", infos.Select(i => i.Id)) + "@" + today.Year;
        (string Key, HmedMerged Merged, int Files)? cached;
        lock (gate)
        {
            cached = merged is { } m && m.Key == key ? m : null;
        }

        var documents = cached is null ? infos.Select(i => (i.FileName, Docs: db.Datasets.LoadDocuments(i.Id))).ToList() : null;
        return () =>
        {
            var data = cached ?? Merge(key, documents!, today.Year);
            return Run(data.Key, data.Merged, data.Files, request, today);
        };
    }

    private (string Key, HmedMerged Merged, int Files) Merge(string key, List<(string FileName, IReadOnlyList<StoredDocument> Docs)> documents, int year)
    {
        var sources = documents.Select(d => WorkBridge.HmedSourceOf(d.FileName, d.Docs)).ToList();
        var result = (key, HmedMerge.Merge(sources, year), sources.Count);
        lock (gate)
        {
            merged = result;
            prepared = null;
        }

        return result;
    }

    private JsonNode Run(string key, HmedMerged data, int files, HmedRequest request, DateOnly today)
    {
        // Ngày chốt mặc định: ngày khám mới nhất của kết quả gộp (resolveCutoffDate).
        var defaultCutoff = HmedStatus.ResolveCutoff(data.Patients, null, data.MaxVisitDate);
        var cutoff = request.Cutoff ?? defaultCutoff;
        HmedPrepared? ready;
        lock (gate)
        {
            ready = prepared is { } p && p.Key == key && p.Cutoff == cutoff ? p.Prepared : null;
        }

        if (ready is null)
        {
            ready = HmedReporter.Prepare(data.Patients, cutoff, today);
            lock (gate)
            {
                prepared = (key, cutoff, ready);
            }
        }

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
}
