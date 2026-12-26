using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Hmed;
using Head.Engine.Linkage;
using Head.Engine.Text;
using Head.Engine.Tiers;
using Head.Export.Linkage;
using Head.Export.Xlsx;
using Head.Session;

namespace Head.App;

/// <summary>Tham số chung của <c>link.run</c>, <c>link.cascade</c>: ngày chốt, tỉnh tham chiếu, ngày chốt của HIV INFO.</summary>
internal sealed record LinkRequest(string? Cutoff, string LocalProvince, string? DataCutoff)
{
    public static LinkRequest Parse(JsonNode? p) => new(
        Date(p?["cutoff"], "Ngày chốt"),
        Text(p?["localProvince"], "Tỉnh tham chiếu"),
        Date(p?["dataCutoff"], "Ngày chốt HIV INFO"));

    internal static string? Date(JsonNode? node, string label)
    {
        var s = Text(node, label);
        if (s.Length == 0)
        {
            return null;
        }

        return DateOnly.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)
            ? s
            : throw Invalid($"{label} không hợp lệ.");
    }

    internal static string Text(JsonNode? node, string label) => node switch
    {
        null => "",
        JsonValue v when v.TryGetValue<string>(out var s) && s.Length <= 200 => s,
        _ => throw Invalid($"{label} không hợp lệ."),
    };

    internal static BridgeException Invalid(string message) => new("link.invalid", message);
}

/// <summary>Kết quả ghép đang giữ: đủ để tính lại chuỗi 95-95-95 theo bộ lọc mà không ghép lại.</summary>
internal sealed record LinkSnapshot(
    string Key,
    IReadOnlyList<HivLinkRecord> Hiv,
    IReadOnlyList<HmedPatient> Patients,
    IReadOnlyList<A6Row> A6,
    LinkResult Link,
    IReadOnlyList<CombinedRow> Combined,
    DeathSummary Deaths,
    IReadOnlyList<LinkComparison> Comparisons,
    IReadOnlyList<CascadePerson>? Population,
    HmedAnalysis? Opc,
    string Cutoff,
    string DefaultCutoff,
    string DataCutoff,
    string LocalProvince,
    IReadOnlyList<string> HmedProvinces,
    int HmedFiles,
    int A6Files,
    double ElapsedMs,
    string HivFile, bool Original = false)
{
    /// <summary>Dấu các tệp HIV INFO, HMED lúc ghép: gỡ hay nạp thêm tệp thì kết quả này không còn dùng cho báo cáo khác.</summary>
    public string Sources { get; init; } = "";
}

/// <summary>Các dòng Sổ A6 đã gộp giữ trong bộ nhớ đệm của phiên.</summary>
internal sealed record CachedA6Rows(string Key, List<A6Row> Rows);

/// <summary>
/// Màn Ghép nối HMED và Tử vong A6 (tab Ghép nối, Tử vong A6 của HEAD 1.0, <c>linkage/ui.js</c>): việc <c>link</c> của bộ xử lý
/// nền trên hồ sơ HIV INFO đã gộp trùng, các tệp HMED đang dùng (gộp như màn Phân tích HMED) và, ở tuyến xã, các tệp Sổ A6
/// đang dùng (gộp theo thứ tự nạp). Tuyến xã, tuyến tỉnh (<c>tiers.json</c>: tab <c>linkage</c>) và, từ 2.0.3, tuyến Trung ương
/// (LECH-33: tỉnh tham chiếu "Toàn quốc" hoặc một tỉnh); Sổ A6 chỉ ở tuyến xã; chuỗi 95-95-95 ẩn ở tuyến xã
/// (<c>hideCascade959595</c>). Tuyến kiểm tra ở đây, lấy từ phiên, không lấy từ giao diện. Tuyến Viện không dùng màn này.
/// Danh sách trong kết quả có họ tên và mã hồ sơ: ba tuyến này được xem danh sách có định danh (TW theo LECH-22).
/// </summary>
internal sealed partial class LinkBridge
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    private readonly SessionScope scope;
    private readonly AnalysisBridge analysis;
    private readonly HmedBridge hmed;
    private readonly TimeProvider time;
    private readonly SessionCache<LinkSnapshot> snapshot;
    private readonly SessionCache<CachedA6Rows> a6Cache;

    public LinkBridge(SessionManager session, AnalysisBridge analysis, HmedBridge hmed, TimeProvider? clock = null)
    {
        scope = SessionScope.For(session);
        this.analysis = analysis;
        this.hmed = hmed;
        time = clock ?? TimeProvider.System;
        snapshot = new SessionCache<LinkSnapshot>(scope);
        a6Cache = new SessionCache<CachedA6Rows>(scope);
    }

    public static bool Handles(string method) => method.StartsWith("link.", StringComparison.Ordinal);

    /// <summary>Tuyến dùng màn Ghép nối: xã, tỉnh và (LECH-33) Trung ương.</summary>
    public static bool Allowed(Tier? tier) => tier?.Id is "XA" or "TINH" or "TW";

    /// <summary>Thông báo khi tuyến hiện tại không dùng màn Ghép nối (tuyến Viện, chưa chọn tuyến).</summary>
    internal const string ForbiddenMessage = "Ghép nối chỉ dùng ở tuyến xã, tuyến tỉnh và tuyến Trung ương.";

    /// <summary>
    /// Tuyến Trung ương chọn tỉnh tham chiếu ở màn Ghép nối: "Toàn quốc" (trống, mặc định) hoặc một tỉnh trong danh sách tỉnh của
    /// HIV INFO và HMED đã nạp (LECH-33).
    /// </summary>
    public static bool PicksReference(Tier? tier) => tier?.Id == "TW";

    /// <summary>Tuyến Trung ương với tỉnh tham chiếu "Toàn quốc": không chia trong tỉnh / ngoại tỉnh.</summary>
    public static bool National(Tier? tier, string localProvince) => PicksReference(tier) && localProvince.Trim().Length == 0;

    /// <summary>Tuyến dùng Sổ A6 (tab Tử vong A6).</summary>
    public static bool UsesA6(Tier? tier) => tier?.Id == "XA";

    /// <summary>
    /// Tuyến có chuỗi 95-95-95 trên màn Ghép nối: tỉnh và Trung ương (cả "Toàn quốc" và một tỉnh). Quần thể của chuỗi là mọi hồ sơ
    /// HIV INFO đã nạp (<see cref="Cascade.Population"/>), không phụ thuộc tỉnh tham chiếu; ở "Toàn quốc" mẫu số vì vậy đúng là
    /// toàn bộ dữ liệu đã nạp, giao diện ghi phạm vi; chọn một tỉnh thì giao diện lọc sẵn chuỗi theo tỉnh đó.
    /// </summary>
    public static bool ShowsCascade(Tier? tier) => tier?.Id is "TINH" or "TW";

    /// <summary>
    /// Chuỗi 95-95-95 của kết quả ghép đang giữ, cho báo cáo NĐ30 cùng tuyến; null khi chưa ghép với tệp HMED nào. Tuyến Tỉnh chỉ đếm
    /// người của tỉnh; tuyến Trung ương chỉ dùng khi tỉnh tham chiếu là "Toàn quốc".
    /// </summary>
    internal Func<double?, CascadeResult?>? Linked(SessionToken token, HeadDatabase db, Tier? tier)
    {
        if (!ShowsCascade(tier) || snapshot.GetOrDefault(token) is not { HmedFiles: > 0, Original: false, Population: { Count: > 0 } people } s
            || s.Sources != SourcesOf(db) || !s.Key.EndsWith("|" + TierScope.Key(tier), StringComparison.Ordinal) || PicksReference(tier) && !National(tier, s.LocalProvince))
            return null;
        if (tier!.Id == TierIds.Province) people = [.. people.Where(p => Head.Engine.Tt05.Tt05Units.CurrentProvince(p.CurProvince)?.Code == tier.Area.ProvinceCode)];
        return people.Count == 0 ? null : estimate => Cascade.Compute(people, s.Cutoff, new CascadeFilters(), estimate);
    }

    private static string SourcesOf(HeadDatabase db) => string.Join("|", new[] { DatasetKinds.HivInfo, DatasetKinds.Hmed }
        .SelectMany(kind => db.Datasets.List(kind).Where(d => d.Active).OrderBy(d => d.Id).Select(d => $"{d.Id}:{d.ColumnMap}")).Append(DedupSettings.Read(db).Stamp));

    /// <summary>Bỏ kết quả đang giữ.</summary>
    public void Forget()
    {
        scope.RunLocked(() =>
        {
            snapshot.SetLocked(null);
            a6Cache.SetLocked(null);
        });
    }

    /// <summary>Bước 1, trên luồng giao diện: kiểm tra tuyến và tham số, đọc dữ liệu đã lưu khi cần.</summary>
    /// <returns>Phần tính toán, chạy được ở luồng nền.</returns>
    public Func<JsonNode?> Begin(string method, JsonNode? p, Tier? tier) =>
        BeginScoped(method, p, tier).Compute;

    /// <summary>Như <see cref="Begin"/>, trả thêm <see cref="SessionToken"/> để cầu nối kiểm tra lại trước khi trả kết quả.</summary>
    internal (SessionToken Token, Func<JsonNode?> Compute) BeginScoped(string method, JsonNode? p, Tier? tier)
    {
        if (method is not ("link.run" or "link.cascade" or "link.rows"))
        {
            throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}");
        }

        if (!Allowed(tier))
        {
            throw new BridgeException("link.forbidden", ForbiddenMessage);
        }

        if (method == "link.cascade" && !ShowsCascade(tier))
        {
            throw new BridgeException("link.forbidden", "Tuyến xã không tính chuỗi 95-95-95.");
        }

        var cascade = method == "link.cascade" ? CascadeRequest.Parse(p) : null;
        var rows = method == "link.rows" ? LinkRowsRequest.Parse(p) : null;
        var token = scope.Capture();
        var db = scope.Database(token);
        var load = Prepare(db, token, p, tier, report: method == "link.run");
        return (token, () =>
        {
            var data = load();
            var result = cascade is not null ? CascadeJson(data, cascade) : rows is not null ? RowsJson(data, rows) : RunJson(data, tier);
            scope.EnsureValid(token);
            return result;
        });
    }

    /// <summary>Lệnh xuất bốn sổ đối soát: lưu qua hộp thoại chọn thư mục như các tệp xuất khác.</summary>
    internal static readonly IReadOnlySet<string> ExportMethods = new HashSet<string>(StringComparer.Ordinal) { "link.export" };

    /// <summary>
    /// <c>link.export</c> (nút xuất của tab Ghép nối, Tử vong A6 HEAD 1.0), bước 1 trên luồng giao diện: kiểm tra tuyến (xã, tỉnh,
    /// Trung ương, được xuất danh sách có định danh; sổ tử vong A6 chỉ ở tuyến xã; mỗi lần lưu ghi một dòng <c>export.identified</c>), loại tệp và tham số ghép như <c>link.run</c>, đọc dữ liệu khi
    /// cần, tên các tệp nguồn và thư mục lưu lần trước. Hàm trả về chạy ở luồng nền: dùng lại kết quả ghép đang giữ khi cùng tham
    /// số, dựng sổ (<see cref="LinkWorkbooks"/>). Tệp có họ tên và mã hồ sơ.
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

        if (!Allowed(tier))
        {
            throw new BridgeException("link.forbidden", ForbiddenMessage);
        }

        if (tier?.Config?.AllowIdentified != true)
        {
            throw new BridgeException("link.forbidden", "Tuyến hiện tại không cho phép xuất danh sách có định danh.");
        }

        var kind = p?["kind"] is JsonValue v && v.TryGetValue<string>(out var k) && LinkExportKinds.All.Contains(k)
            ? k
            : throw LinkRequest.Invalid("Loại tệp xuất không hợp lệ.");
        var includeA6 = UsesA6(tier);
        if (kind == LinkExportKinds.Deaths && !includeA6)
        {
            throw new BridgeException("link.forbidden", "Tuyến hiện tại không sử dụng Sổ A6.");
        }

        var token = scope.Capture();
        var db = scope.Database(token);
        var load = Prepare(db, token, p, tier);
        var hmedNames = SourceNames(db, DatasetKinds.Hmed);
        var a6Names = includeA6 ? SourceNames(db, DatasetKinds.A6) : [];
        var folder = AnalysisBridge.ReadFolder(db.Settings.Get(AnalysisBridge.ExportFolderKey));
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        var tierLabel = TierScope.Meta(tier, TierScope.InstituteVariant(tier, instituteBuild: false)).ShortLabel;
        return (token, () =>
        {
            var s = load();
            if (kind == LinkExportKinds.Deaths && s.Deaths.Kpi.A6Deaths == 0)
            {
                throw new BridgeException("link.noA6Deaths", "Sổ A6 chưa có ca tử vong để xuất.");
            }

            var data = new LinkExportData(
                s.Hiv, s.Patients, s.A6, s.Link, s.Comparisons, s.Combined, s.Deaths, s.Cutoff, s.HivFile, hmedNames, a6Names, includeA6);
            var sheets = LinkWorkbooks.Sheets(kind, data);
            var dataRows = sheets
                .Where(x => x.Name is not ("Ghi chu" or "Tong_hop_trang_thai"))
                .Sum(x => Math.Max(0, x.Rows.Count - 1));
            var file = new ExportFile(
                "link-" + kind, LinkWorkbooks.FileName(kind, created), XlsxWriter.Write(sheets), sheets.Count,
                dataRows, folder, Identified: true, TierId: tier?.Id, TierLabel: tierLabel);
            scope.EnsureValid(token);
            return s.Original ? AnalysisBridge.MarkOriginal(file) : file;
        });
    }

    private static List<string> SourceNames(HeadDatabase db, string kind) =>
        [.. db.Datasets.List(kind).Where(d => d.Active).OrderBy(d => d.Id).Select(d => d.FileName)];

    /// <summary>
    /// Báo bước đang chạy khi ghép (việc <c>link</c>) cho chỉ báo của giao diện (như <see cref="AnalysisBridge.Progress"/>):
    /// <c>hiv</c> (chuẩn bị hồ sơ HIV INFO), <c>hmed</c> (gộp các tệp HMED, Sổ A6), <c>link</c> (ghép, đối soát). Chỉ
    /// <c>link.run</c> báo, và chỉ bước thật sự chạy (dùng lại dữ liệu, kết quả ghép đang giữ thì không báo).
    /// </summary>
    internal Action<string, string>? Progress { get; set; }

    private Func<LinkSnapshot> Prepare(HeadDatabase db, SessionToken token, JsonNode? p, Tier? tier, bool report = false)
    {
        var request = LinkRequest.Parse(p);
        var today = DateOnly.FromDateTime((time.GetUtcNow() + VietnamOffset).Date);
        string? last = null;
        Action<string>? emit = report
            ? s =>
            {
                if (s != last && scope.IsValid(token))
                {
                    last = s;
                    Progress?.Invoke("link", s);
                }
            }
            : null;
        var hiv = analysis.HivLoader(db, token, tier, today, emit is null ? null : _ => emit("hiv"));
        var hmedSource = hmed.SourceOrNull(db, token, today, emit is null ? null : s =>
        {
            if (s == "merge")
            {
                emit("hmed");
            }
        });
        var a6 = UsesA6(tier) ? A6Source(db, token, emit is null ? null : () => emit("hmed")) : null;
        if (hmedSource is null && a6 is null)
        {
            throw new BridgeException("link.noSource", UsesA6(tier) ? "Chưa có tệp HMED hoặc Sổ A6." : "Chưa có tệp HMED.");
        }

        var tierKey = TierScope.Key(tier);
        var sources = SourcesOf(db);
        return () => Snapshot(token, hiv, hmedSource, a6, request, tier, tierKey, sources, today, emit);
    }

    /// <summary>Các tệp Sổ A6 đang dùng (đọc ở luồng nền khi chưa có trong bộ nhớ, D01); không có tệp thì null.</summary>
    private Func<(string Key, List<A6Row> Rows, int Files)>? A6Source(HeadDatabase db, SessionToken token, Action? merging = null)
    {
        var infos = db.Datasets.List(DatasetKinds.A6).Where(d => d.Active).OrderBy(d => d.Id).ToList();
        if (infos.Count == 0)
        {
            return null;
        }

        var key = string.Join(",", infos.Select(i => i.Id));
        List<A6Row>? cached = null;
        if (!scope.TryRunLocked(token, () =>
        {
            cached = a6Cache.ValueLocked is { } c && c.Key == key ? c.Rows : null;
        }))
        {
            throw SessionScope.Locked();
        }

        return () =>
        {
            if (cached is not null)
            {
                scope.EnsureValid(token);
                return (key, cached, infos.Count);
            }

            scope.EnsureValid(token);
            if (merging is not null && scope.IsValid(token))
            {
                merging();
            }

            scope.EnsureValid(token);
            // D01: đọc Sổ A6 đã lưu ở luồng nền, qua kết nối đọc riêng.
            var docs = scope.Read(token, r => infos.Select(i => r.Datasets.ReadDocuments(i.Id, r.Revoked)).ToList());
            var rows = A6Register.Merge(docs.Select(WorkBridge.A6RowsOf));
            if (!a6Cache.TrySet(token, new CachedA6Rows(key, rows)))
            {
                throw SessionScope.Locked();
            }

            return (key, rows, infos.Count);
        };
    }

    private LinkSnapshot Snapshot(
        SessionToken token,
        Func<LoadedAnalysis> hivLoad,
        Func<CachedHmedMerged>? hmedLoad,
        Func<(string Key, List<A6Row> Rows, int Files)>? a6Load,
        LinkRequest request,
        Tier? tier,
        string tierKey,
        string sources,
        DateOnly today,
        Action<string>? emit = null)
    {
        scope.EnsureValid(token);
        var hivData = hivLoad();
        scope.EnsureValid(token);
        var merged = hmedLoad?.Invoke();
        scope.EnsureValid(token);
        var a6 = a6Load?.Invoke();
        scope.EnsureValid(token);
        var intake = hivData.Intake;
        var dataCutoff = request.DataCutoff ?? Iso(intake.DefaultCutoff);
        var maxVisitDate = merged?.Merged.MaxVisitDate ?? "";

        // Ngày chốt mặc định như HEAD 1.0: ngày khám mới nhất của các tệp HMED, không có thì ngày chốt của HIV INFO.
        var defaultCutoff = maxVisitDate.Length > 0 ? maxVisitDate : dataCutoff;
        var cutoff = request.Cutoff ?? defaultCutoff;
        var key = string.Join(
            "|", hivData.Stamp, hivData.DatasetId, hivData.Info.ColumnMap, today.Year, merged?.Key ?? "", a6?.Key ?? "", cutoff, request.LocalProvince, dataCutoff, tierKey);
        LinkSnapshot? hit = null;
        if (!scope.TryRunLocked(token, () =>
        {
            if (snapshot.ValueLocked is { } s && s.Key == key)
            {
                hit = s;
            }
        }))
        {
            throw SessionScope.Locked();
        }

        if (hit is not null)
        {
            return hit;
        }

        emit?.Invoke("link");
        scope.EnsureValid(token);

        var watch = Stopwatch.StartNew();
        var year = today.Year;
        var hiv = intake.DedupedRecords.Select(r => HivLinkRecord.Map(intake.Columns, r.Raw, year)).ToList();
        IReadOnlyList<HmedPatient> patients = merged?.Merged.Patients ?? [];
        IReadOnlyList<A6Row> a6Rows = a6?.Rows ?? [];
        var (link, combined, deaths, comparisons, population, opc) = Compute(
            hiv, patients, a6Rows, cutoff, request.LocalProvince, maxVisitDate, dataCutoff, year, ShowsCascade(tier), merged is not null,
            National(tier, request.LocalProvince));
        var result = new LinkSnapshot(
            key, hiv, patients, a6Rows, link, combined, deaths, comparisons, population, opc, cutoff, defaultCutoff, dataCutoff,
            request.LocalProvince, merged?.Merged.Meta.Provinces ?? [], merged?.Files ?? 0, a6?.Files ?? 0, watch.Elapsed.TotalMilliseconds,
            hivData.Info.FileName, hivData.Stamp == AnalysisBridge.RawStamp) { Sources = sources };
        if (!snapshot.TrySet(token, result))
        {
            throw SessionScope.Locked();
        }

        return result;
    }

    /// <summary>
    /// Việc <c>link</c> của bộ xử lý nền HEAD 1.0: ghép 5 tầng, rồi bộ dữ liệu chung, đối soát tử vong (rồi quần thể 95-95-95),
    /// so sánh từng cặp, trạng thái OPC. Các bước sau khi ghép chỉ đọc dữ liệu vào nên chạy song song (bước G6: ở cỡ 200.000
    /// hồ sơ HIV INFO, chạy lần lượt mất khoảng gấp đôi).
    /// </summary>
    internal static (LinkResult Link, List<CombinedRow> Combined, DeathSummary Deaths, List<LinkComparison> Comparisons,
        List<CascadePerson>? Population, HmedAnalysis? Opc) Compute(
        IReadOnlyList<HivLinkRecord> hiv, IReadOnlyList<HmedPatient> patients, IReadOnlyList<A6Row> a6Rows, string cutoff,
        string localProvince, string maxVisitDate, string dataCutoff, int year, bool cascade, bool withOpc, bool national = false)
    {
        var link = Linker.Link([.. hiv.Select(LinkIdentity.Of)], [.. patients.Select(LinkIdentity.Of)], year);
        var combined = Task.Run(() => CombinedSet.Build(hiv, patients, link, cutoff, localProvince, maxVisitDate, national));
        var comparisons = Task.Run(() => LinkCheck.Comparisons(hiv, patients, link, cutoff));
        var opc = Task.Run(() => withOpc ? HmedAnalyzer.Analyze(patients, cutoff, maxVisitDate) : null);
        var deaths = DeathReconciler.Reconcile(hiv, patients, a6Rows, link, cutoff, maxVisitDate, year);
        DeathReconciler.AddViews(deaths, hiv, patients, a6Rows);
        var population = cascade ? Cascade.Population(hiv, patients, link, deaths, cutoff, dataCutoff, maxVisitDate) : null;
        return (link, combined.GetAwaiter().GetResult(), deaths, comparisons.GetAwaiter().GetResult(), population, opc.GetAwaiter().GetResult());
    }

    internal static JsonObject RunJson(LinkSnapshot s, Tier? tier)
    {
        var tiers = new int[Linker.TierLabels.Length];
        var matched = HmedStatus.Order.ToDictionary(x => x, _ => 0, StringComparer.Ordinal);
        foreach (var c in s.Comparisons)
        {
            tiers[c.Tier - 1]++;
            matched[c.Check.HmedStatus] = matched.GetValueOrDefault(c.Check.HmedStatus) + 1;
        }

        var summary = CombinedSet.Summarize(s.Combined);
        var groups = new List<(string Nhom, string Sub, string Jurisdiction, int Count)>();
        foreach (var item in summary.Counts)
        {
            var i = groups.FindIndex(g => g.Nhom == item.Nhom && g.Sub == item.SubGroup && g.Jurisdiction == item.Jurisdiction);
            if (i < 0)
            {
                groups.Add((item.Nhom, item.SubGroup, item.Jurisdiction, item.Count));
            }
            else
            {
                groups[i] = groups[i] with { Count = groups[i].Count + item.Count };
            }
        }

        var json = new JsonObject
        {
            ["tier"] = TierJson(s, tier),
            ["source"] = new JsonObject
            {
                ["hivRecords"] = s.Hiv.Count,
                ["hmedFiles"] = s.HmedFiles,
                ["hmedPatients"] = s.Patients.Count,
                ["a6Files"] = s.A6Files,
                ["a6Rows"] = s.A6.Count,
                ["hmedProvinces"] = Strings(s.HmedProvinces),
            },
            ["cutoff"] = s.Cutoff,
            ["defaultCutoff"] = s.DefaultCutoff,
            ["dataCutoff"] = s.DataCutoff,
            ["localProvince"] = s.LocalProvince,
            ["elapsedMs"] = Math.Round(s.ElapsedMs),
            ["opc"] = s.Opc is { } opc ? OpcJson(opc) : null,
            ["link"] = new JsonObject
            {
                ["pairs"] = s.Link.Pairs.Count,
                ["ambiguous"] = s.Link.Ambiguous.Count,
                ["unmatchedHiv"] = s.Link.UnmatchedHiv.Count,
                ["unmatchedHmed"] = s.Link.UnmatchedHmed.Count,
            },
            ["tiers"] = new JsonArray([.. Linker.TierLabels.Select((label, i) => (JsonNode?)new JsonObject
            {
                ["tier"] = i + 1,
                ["label"] = label,
                ["count"] = tiers[i],
            })]),
            ["states"] = new JsonArray([.. HmedStatus.Order.Select(label => (JsonNode?)new JsonObject
            {
                ["label"] = label,
                ["all"] = s.Opc?.Statuses.GetValueOrDefault(label) ?? 0,
                ["matched"] = matched[label],
            })]),
            ["combined"] = new JsonObject
            {
                ["groups"] = new JsonArray([.. groups.Select(g => (JsonNode?)new JsonObject
                {
                    ["nhom"] = g.Nhom,
                    ["subGroup"] = g.Sub,
                    ["jurisdiction"] = g.Jurisdiction,
                    ["count"] = g.Count,
                })]),
                ["connection"] = JsonSerializer.SerializeToNode(summary.TreatmentConnection, LinkJson.Default.TreatmentConnection),
            },
            ["counts"] = CountsJson(s),
            ["deaths"] = DeathsJson(s),
            ["scenarioActions"] = new JsonObject([.. DeathReconciler.ScenarioActions.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))]),
        };
        if (PicksReference(tier))
        {
            json["source"]!["provinceChoices"] = Strings(ReferenceChoices(s));
        }

        return json;
    }

    /// <summary>
    /// Cờ theo tuyến của <c>link.run</c>. Tuyến xã, tỉnh giữ đúng hai cờ như trước (<c>a6</c>, <c>cascade</c>). Tuyến Trung ương
    /// (LECH-33) thêm <c>reference</c> (chọn tỉnh tham chiếu), <c>national</c> ("Toàn quốc") và <c>provinceKey</c> (tỉnh tham chiếu đã
    /// chuẩn hóa như bộ lọc tỉnh của <c>link.cascade</c>, để giao diện lọc sẵn chuỗi 95-95-95 theo tỉnh đó).
    /// </summary>
    private static JsonObject TierJson(LinkSnapshot s, Tier? tier)
    {
        var json = new JsonObject { ["a6"] = UsesA6(tier), ["cascade"] = ShowsCascade(tier) };
        if (PicksReference(tier))
        {
            json["reference"] = true;
            json["national"] = National(tier, s.LocalProvince);
            json["provinceKey"] = HmedText.NormalizeAddress(s.LocalProvince);
        }

        return json;
    }

    /// <summary>
    /// Tỉnh tham chiếu chọn được ở tuyến Trung ương: các tỉnh của HIV INFO (nơi ở hiện tại, thường trú) và của các tệp HMED đã
    /// nạp, gộp theo tên đã chuẩn hóa, xếp theo tiếng Việt.
    /// </summary>
    internal static IReadOnlyList<string> ReferenceChoices(LinkSnapshot s)
    {
        var labels = new Dictionary<string, string>(StringComparer.Ordinal);
        void Add(string name)
        {
            var key = HmedText.NormalizeAddress(name);
            if (key.Length > 0)
            {
                labels.TryAdd(key, name.Trim());
            }
        }

        foreach (var p in s.HmedProvinces)
        {
            Add(p);
        }

        foreach (var r in s.Hiv)
        {
            Add(r.CurProvince);
            Add(r.PermProvince);
        }

        return [.. labels.Values.Order(ViCollation.Instance)];
    }

    private static JsonObject OpcJson(HmedAnalysis opc) => new()
    {
        ["total"] = opc.Kpi.Total,
        ["identity"] = new JsonObject
        {
            ["cmnd9"] = opc.Identity.Cmnd9,
            ["cccd12"] = opc.Identity.Cccd12,
            ["cccdErrors"] = opc.Identity.CccdErrors,
            ["invalidFormat"] = opc.Identity.InvalidFormat,
            ["missingId"] = opc.Quality.MissingId,
        },
    };

    private static JsonObject ComparisonJson(LinkSnapshot s, LinkComparison c)
    {
        var json = (JsonObject)JsonSerializer.SerializeToNode(c, LinkJson.Default.LinkComparison)!;
        var check = (JsonObject)json["check"]!;
        json.Remove("check");
        json.Remove("tierLabel");
        json.Remove("matchType");
        json["flags"] = check["flags"]!.DeepClone();
        json["statusFlags"] = check["statusFlags"]!.DeepClone();
        json["hivStatus"] = check["hivStatus"]!.DeepClone();
        json["hivTreatment"] = check["hivTreatment"]!.DeepClone();
        json["hmedStatus"] = check["hmedStatus"]!.DeepClone();
        json["hivCode"] = s.Hiv[c.HivIdx].PatientCode;
        json["hmedCode"] = s.Patients[c.HmedIdx].CaseCode;
        json["name"] = s.Hiv[c.HivIdx].Name.Length > 0 ? s.Hiv[c.HivIdx].Name : s.Patients[c.HmedIdx].Name;
        return json;
    }

    /// <summary>Đối soát tử vong không kèm danh sách ca (danh sách theo trang ở <c>link.rows</c>).</summary>
    private static JsonObject DeathsJson(LinkSnapshot s)
    {
        var json = (JsonObject)JsonSerializer.SerializeToNode(s.Deaths with { Cases = [] }, LinkJson.Default.DeathSummary)!;
        json.Remove("cases");
        return json;
    }

    /// <summary>
    /// <c>link.cascade</c>: chuỗi 95-95-95 theo bộ lọc (<c>renderCascade</c> với nguồn "Bản ghi sau ghép HIV INFO – HMED") và
    /// các lựa chọn của bộ lọc (<c>populateFilters</c>). Nguồn số TT05 chờ module TT05.
    /// </summary>
    private static JsonObject CascadeJson(LinkSnapshot s, CascadeRequest request)
    {
        var population = s.Population ?? [];
        var permanent = request.Filters.Residence == "permanent";
        string Province(CascadePerson p) => permanent ? p.PermProvince : p.CurProvince;
        string Commune(CascadePerson p) => permanent ? p.PermCommune : p.CurCommune;
        static JsonArray Places(IEnumerable<string> names)
        {
            var labels = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var name in names)
            {
                var key = HmedText.NormalizeAddress(name);
                if (key.Length > 0)
                {
                    labels.TryAdd(key, name);
                }
            }

            return new JsonArray([.. labels.OrderBy(kv => kv.Value, ViCollation.Instance)
                .Select(kv => (JsonNode?)new JsonObject { ["value"] = kv.Key, ["label"] = kv.Value })]);
        }

        static JsonArray Distinct(IEnumerable<string> values) => new([.. values.Where(v => v.Length > 0).Distinct(StringComparer.Ordinal)
            .Order(ViCollation.Instance).Select(v => (JsonNode?)new JsonObject { ["value"] = v, ["label"] = v })]);

        var province = request.Filters.Province ?? "";
        var inProvince = province.Length > 0 ? population.Where(p => HmedText.NormalizeAddress(Province(p)) == province) : population;
        var value = Cascade.Compute(population, s.Cutoff, request.Filters, request.Estimate);
        return new JsonObject
        {
            ["cutoff"] = s.Cutoff,
            ["options"] = new JsonObject
            {
                ["provinces"] = Places(population.Select(Province)),
                ["communes"] = Places(inProvince.Select(Commune)),
                ["sexes"] = Distinct(population.Select(p => p.Sex)),
                ["ages"] = Distinct(population.Select(p => p.AgeGroup)),
            },
            ["result"] = JsonSerializer.SerializeToNode(value, LinkJson.Default.CascadeResult),
        };
    }

    private static JsonArray Strings(IEnumerable<string> values) => new([.. values.Select(v => (JsonNode?)v)]);

    private static string Join(string commune, string province) => string.Join(", ", new[] { commune, province }.Where(x => x.Length > 0));

    private static string Iso(DateOnly? d) => d?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "";
}

/// <summary>Bộ lọc và số ước tính của <c>link.cascade</c>.</summary>
internal sealed record CascadeRequest(CascadeFilters Filters, string Estimate)
{
    public static CascadeRequest Parse(JsonNode? p)
    {
        var f = p?["filters"];
        var residence = LinkRequest.Text(f?["residence"], "Địa bàn");
        if (residence is not ("" or "current" or "permanent"))
        {
            throw LinkRequest.Invalid("Địa bàn không hợp lệ.");
        }

        return new CascadeRequest(
            new CascadeFilters(
                residence.Length > 0 ? residence : "current",
                LinkRequest.Text(f?["province"], "Tỉnh"),
                LinkRequest.Text(f?["commune"], "Xã/phường"),
                LinkRequest.Text(f?["sex"], "Giới tính"),
                LinkRequest.Text(f?["ageGroup"], "Nhóm tuổi")),
            LinkRequest.Text(p?["estimate"], "Số ước tính"));
    }
}
