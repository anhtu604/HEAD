using System.Globalization;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Intake;
using Head.Engine.Issues;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Session;

namespace Head.App;

/// <summary>
/// Bộ HIV INFO đang dùng đã chạy các bước nạp, giữ trong bộ nhớ của phiên cho tới khi khóa hoặc đổi tệp. Phần theo tuyến
/// (phạm vi, so sánh) tính lại khi đổi tuyến; <paramref name="Year"/> là năm hiện tại dùng khi nạp (mốc năm sinh hợp lệ).
/// </summary>
/// <param name="Stamp">Dấu của quyết định gỡ trùng và thiết lập giữ ca phụ lúc nạp (<see cref="DedupSettings.Stamp"/>).</param>
internal sealed record LoadedAnalysis(
    long DatasetId, int Year, DatasetInfo Info, Tier? Tier, IntakeResult Intake, DuplicateState State, DuplicateDetails Details,
    QualityAggregator Quality,
    EpiAggregator Epi, IReadOnlyList<CaseRecord> Scoped, IReadOnlyList<int> DataYears,
    Func<CaseRecord, bool> InScope, Func<CaseRecord, bool> InBench,
    IReadOnlyDictionary<string, AdvancedFilterOptions> AdvancedFilters, string Stamp);

/// <summary>Kết quả nạp vừa tính lúc nhập tệp, giữ trong bộ nhớ đệm của phiên cho lần phân tích đầu.</summary>
internal sealed record AdoptedIntake(long DatasetId, int Year, IntakeResult Intake);

/// <summary>
/// <c>analysis.run</c>: phân tích bộ HIV INFO đang dùng theo tuyến, bộ lọc chung, kỳ báo cáo và ngày chốt, cho màn Tình
/// hình dịch và Chất lượng dữ liệu. Chia hai bước như nạp tệp: <see cref="Begin"/> đọc CSDL trên luồng giao diện, phần
/// tính toán trả về chạy ở luồng nền. Kết quả chỉ có số tổng hợp và nhãn, không có dòng hồ sơ.
/// </summary>
internal sealed partial class AnalysisBridge
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    /// <summary>Các mục thiếu thông tin (bảng 14 của HEAD 1.0), theo thứ tự <see cref="QualitySummary.Missing"/>.</summary>
    private static IReadOnlyList<string> MissingLabels => QualityAggregator.MissingLabels;

    /// <summary>Cờ tính trên toàn bộ hồ sơ thô (bảng 17: cờ 6, 13–15), còn lại tính trên hồ sơ thô còn sống.</summary>
    private static IReadOnlySet<int> AllRecordFlags => QualityAggregator.AllRecordFlags;

    /// <summary>Sáu nhóm tuổi của người còn sống (<c>be</c>), theo thứ tự tháp tuổi.</summary>
    private static readonly string[] AliveAgeGroups = ["<18", "18–29", "30–44", "45–59", "60–74", "75+"];

    private static readonly string[] CascadeLabels =
        ["Ca mới có ngày XNKĐ", "Đồng ý làm XN nhiễm mới", "Có kết quả XN nhanh", "XN nhanh: nhiễm mới", "Kết luận nhiễm mới"];

    private readonly SessionScope scope;
    private readonly TimeProvider time;
    private readonly SessionCache<LoadedAnalysis> loaded;

    // Kết quả nạp vừa tính khi nhập tệp (cùng bảng với dòng gốc đã lưu): lần phân tích đầu dùng luôn, khỏi đọc lại CSDL
    // và chạy lại các bước nạp.
    private readonly SessionCache<AdoptedIntake> adopted;

    public AnalysisBridge(SessionManager session, TimeProvider? clock = null)
    {
        scope = SessionScope.For(session);
        time = clock ?? TimeProvider.System;
        loaded = new SessionCache<LoadedAnalysis>(scope);
        adopted = new SessionCache<AdoptedIntake>(scope);
        nd30Headers = new SessionCache<IReadOnlyDictionary<string, Nd30Header>>(scope);
    }

    internal SessionScope Scope => scope;

    public static bool Handles(string method) => method.StartsWith("analysis.", StringComparison.Ordinal);

    /// <summary>Bỏ bộ dữ liệu đang giữ trong bộ nhớ (nạp hoặc gỡ tệp, đổi quyết định gỡ trùng). Không xóa thể thức NĐ30 của phiên.</summary>
    public void Forget()
    {
        scope.RunLocked(() =>
        {
            loaded.SetLocked(null);
            adopted.SetLocked(null);
        });
    }

    /// <summary>
    /// Nhận kết quả nạp của tệp vừa lưu thành bộ <paramref name="datasetId"/>. Bảng của lần nhập và bảng đọc lại từ CSDL
    /// giống hệt nhau, ngày xuất cũng là ngày đã lưu, nên kết quả nạp dùng được cho bộ này khi năm hiện tại chưa đổi.
    /// </summary>
    public void Adopt(long datasetId, int year, IntakeResult intake) =>
        Adopt(scope.Capture(), datasetId, year, intake);

    /// <summary>Nhận kết quả nạp gắn với <paramref name="token"/> của phiên đã bắt đầu thao tác nhập; lệch thế hệ thì ném <c>locked</c>.</summary>
    public void Adopt(SessionToken token, long datasetId, int year, IntakeResult intake)
    {
        if (!scope.TryRunLocked(token, () =>
        {
            loaded.SetLocked(null);
            adopted.SetLocked(new AdoptedIntake(datasetId, year, intake));
        }))
        {
            throw SessionScope.Locked();
        }
    }

    /// <summary>Bước 1, trên luồng giao diện: kiểm tra tham số, đọc tuyến và (khi cần) dòng gốc từ CSDL.</summary>
    /// <returns>Phần tính toán, chạy được ở luồng nền.</returns>
    public Func<JsonNode?> Begin(string method, JsonNode? p, Tier? tier) =>
        BeginScoped(method, p, tier).Compute;

    /// <summary>Như <see cref="Begin"/>, trả thêm <see cref="SessionToken"/> để cầu nối kiểm tra lại khi chốt trên luồng giao diện.</summary>
    internal (SessionToken Token, Func<JsonNode?> Compute) BeginScoped(string method, JsonNode? p, Tier? tier)
    {
        if (method is not ("analysis.run" or "analysis.review" or "analysis.mapShapes" or "analysis.records" or "analysis.record" or "analysis.issues"
            or "analysis.twDedupSet" or "analysis.phcrSet" or "analysis.kvpnSet" or "analysis.populationSet" or "analysis.estimateSet" or "analysis.reports" or "analysis.embedCode"
            or "analysis.dedupGroups" or "analysis.dedupUndo" or "analysis.tt07" or "analysis.tt07Set"))
        {
            throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}");
        }

        var token = scope.Capture();
        var db = scope.Database(token);

        if (method == "analysis.twDedupSet")
        {
            if (tier?.Id != TierIds.Central)
                throw new BridgeException("analysis.forbidden", "Chỉ tuyến Trung ương được đổi cách gộp trùng.");
            if (p?["enabled"] is not JsonValue value || !value.TryGetValue<bool>(out var enabled))
                throw new BridgeException("invalid_params", "Thiếu trạng thái gộp trùng.");
            db.Settings.Set(TwDedupKey, enabled ? "true" : "false", time.GetUtcNow());
            return (token, () => { scope.EnsureValid(token); return JsonValue.Create(enabled); });
        }

        if (method == "analysis.mapShapes")
        {
            // Địa giới không phải dữ liệu hồ sơ, nhưng vẫn chỉ trả khi phiên đang mở (đã qua bước lấy CSDL ở trên).
            var key = p?["key"] is JsonValue v && v.TryGetValue<string>(out var k) ? k : "";
            return (token, () =>
            {
                scope.EnsureValid(token);
                return MapShapesJson(key);
            });
        }

        if (method == "analysis.phcrSet")
        {
            // Tham số PHCR là cài đặt của người dùng, không phải dữ liệu hồ sơ: lưu ngay trên luồng giao diện.
            var settings = ParsePhcr(p);
            db.Settings.Set(PhcrSettingKey, PhcrJson(settings).ToJsonString(), time.GetUtcNow());
            return (token, () =>
            {
                scope.EnsureValid(token);
                return PhcrJson(settings);
            });
        }

        if (method == "analysis.dedupUndo")
        {
            // Hoàn tác tất cả: xóa mọi quyết định gỡ trùng ngay; lần chạy sau nạp lại.
            var undone = DedupUndo(db);
            return (token, () =>
            {
                scope.EnsureValid(token);
                return undone;
            });
        }

        if (method == "analysis.kvpnSet")
        {
            // Số khu vực, cả nước là cài đặt của người dùng như tham số PHCR: lưu ngay, theo cách so sánh của tuyến trong phiên.
            var saved = SaveKvpn(db, tier, p);
            return (token, () =>
            {
                scope.EnsureValid(token);
                return saved;
            });
        }

        if (method is "analysis.populationSet" or "analysis.estimateSet")
        {
            // Dân số nhập tay theo khóa tập tỉnh là cài đặt của người dùng: lưu hoặc xóa ngay trên luồng giao diện.
            var estimate = method == "analysis.estimateSet";
            if (estimate && !ShowsHivCascade(tier))
            {
                throw new BridgeException("invalid_params", "Tuyến này không có chuỗi 95-95-95.");
            }
            var saved = estimate ? SavePlhiv(db, p) : SavePopulation(db, p, PopulationSettingKey);
            return (token, () =>
            {
                scope.EnsureValid(token);
                return saved;
            });
        }

        if (method == "analysis.tt07Set")
        {
            // 6 tùy chọn công thức Phụ lục 4 lưu theo tuyến ngay trên luồng giao diện.
            var saved = SaveTt07Options(db, tier, p);
            return (token, () =>
            {
                scope.EnsureValid(token);
                return saved;
            });
        }

        // Danh sách hồ sơ có định danh: chỉ tuyến được phép (tiers.json allowIdentifiedExports); tuyến lấy từ phiên, không
        // lấy từ giao diện.
        RecordsRequest? list = null;
        if (method is "analysis.records" or "analysis.record")
        {
            if (tier?.Config?.AllowIdentified != true)
            {
                throw new BridgeException("analysis.forbidden", "Tuyến hiện tại chỉ xem số liệu tổng hợp, không xem được danh sách hồ sơ.");
            }

            list = RecordsRequest.Parse(p, needSrc: method == "analysis.record");
        }

        var embed = method == "analysis.embedCode" ? ParseEmbed(p) : default;
        var dedupAsk = method == "analysis.dedupGroups" ? DedupGroupsRequest.Parse(p) : null;
        Tt07Period? tt07Period = null;
        Tt07Options tt07Options = Tt07Options.Default;
        if (method == "analysis.tt07")
        {
            tt07Period = ParseTt07Period(p?["tt07Period"]);
            var savedTt07 = ReadTt07Options(db, tier);
            tt07Options = p?["options"] is { } optNode ? ParseTt07OptionsStrict(optNode, savedTt07) : savedTt07;
        }

        var request = AnalysisRequest.Parse(p) with
        {
            Kvpn = ReadKvpn(db, tier),
            PopulationOverrides = ReadPopulationOverrides(db),
            Estimates = ReadPlhiv(db),
        };
        var phcr = ReadPhcr(db);
        var today = Today();
        var load = Loader(db, token, tier, today, stage => Progress?.Invoke("hivinfo", stage));
        return (token, () =>
        {
            var data = load();
            var result = method switch
            {
                "analysis.review" => ReviewJson(data, request, phcr, today, p),
                "analysis.records" => Records(data, request, list!, phcr, today),
                "analysis.record" => Record(data, request, list!, phcr, today),
                "analysis.issues" => Issues(data, request, phcr, today),
                "analysis.reports" => Reports(token, data, request, today),
                "analysis.embedCode" => EmbedCode(data, request, embed.Title, embed.Options, today),
                "analysis.dedupGroups" => DedupGroups(data, request, dedupAsk!, today),
                "analysis.tt07" => Tt07(token, data, request, tt07Period, tt07Options, today),
                _ => Run(data, request, phcr, today),
            };
            scope.EnsureValid(token);
            return result;
        });
    }

    private DateOnly Today() => DateOnly.FromDateTime((time.GetUtcNow() + VietnamOffset).Date);

    /// <summary>
    /// Báo bước đang chạy khi mở dữ liệu (việc, bước) cho chỉ báo của giao diện (sự kiện <c>load.progress</c>, duyệt 15/12/2026,
    /// docs/concept/DangTai.html). Chỉ báo khi thật sự nạp: dùng lại dữ liệu đang giữ thì không báo. Gọi từ luồng nền.
    /// Bước của <c>hivinfo</c>: <c>dedup</c> (gộp trùng), <c>check</c> (chuẩn hóa, 15 lỗi logic), <c>compute</c> (số liệu theo tuyến);
    /// bước đọc và giải mã dòng gốc chạy ở luồng nền ngay trước <c>dedup</c> (D01), giao diện tự tính từ lúc gửi yêu cầu.
    /// </summary>
    internal Action<string, string>? Progress { get; set; }

    /// <summary>
    /// Bộ HIV INFO đang dùng cho màn Ghép nối (<c>getHivRecords</c> của HEAD 1.0: hồ sơ đã gộp trùng): như
    /// <see cref="Loader"/>, phải gọi trên luồng giao diện, hàm trả về chạy ở luồng nền với cùng <paramref name="token"/>.
    /// </summary>
    internal Func<LoadedAnalysis> HivLoader(HeadDatabase db, SessionToken token, Tier? tier, DateOnly today, Action<string>? stage = null) =>
        Loader(db, token, tier, today, stage);

    /// <summary>
    /// Trên luồng giao diện: tìm bộ HIV INFO đang dùng (chỉ đọc thông tin bộ dữ liệu và thiết lập, không đọc dòng gốc). Hàm trả
    /// về chạy ở luồng nền: dùng lại bộ đã nạp cùng tuyến, hoặc kết quả nạp cùng tệp khác tuyến, hoặc đọc dòng gốc qua kết nối
    /// đọc riêng (<see cref="SessionScope.Read"/>, D01) rồi chạy các bước nạp. Quyết định gỡ
    /// trùng hoặc thiết lập giữ ca phụ đổi thì nạp lại (so dấu <see cref="DedupSettings.Stamp"/>). Mọi nhánh kiểm tra
    /// <paramref name="token"/> trước khi dùng cache hoặc lưu kết quả mới.
    /// </summary>
    private Func<LoadedAnalysis> Loader(HeadDatabase db, SessionToken token, Tier? tier, DateOnly today, Action<string>? stage = null)
    {
        var info = db.Datasets.Active(DatasetKinds.HivInfo) ?? throw new BridgeException("analysis.noData", "Chưa có tệp HIV INFO.");
        var original = tier?.Id == TierIds.Central && db.Settings.Get(TwDedupKey) == "false";
        var dedup = DedupSettings.Read(db);
        if (original) dedup = dedup with { Stamp = RawStamp, KeepSecondary = false };
        LoadedAnalysis? cached = null;
        IntakeResult? reuse = null;
        if (!scope.TryRunLocked(token, () =>
        {
            var current = loaded.ValueLocked;
            cached = current is { } l && l.DatasetId == info.Id && l.Year == today.Year && TierScope.Key(l.Tier) == TierScope.Key(tier)
                && l.Stamp == dedup.Stamp && l.Info.ColumnMap == info.ColumnMap ? l : null;
            if (cached is null)
            {
                // Cùng bộ dữ liệu, khác tuyến: giữ kết quả nạp, chỉ tính lại phần theo tuyến. Kết quả nạp lúc nhập tệp không có
                // quyết định gỡ trùng và không giữ ca phụ.
                var a = adopted.ValueLocked;
                reuse = current is { } same && same.DatasetId == info.Id && same.Year == today.Year && same.Stamp == dedup.Stamp && same.Info.ColumnMap == info.ColumnMap ? same.Intake
                    : a is { } ad && ad.DatasetId == info.Id && ad.Year == today.Year && dedup.Stamp.Length == 0 ? ad.Intake
                    : null;
            }
        }))
        {
            throw SessionScope.Locked();
        }

        var decisions = dedup.Decisions(info.Id, key => scope.DedupGroupKey(token, key));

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
            var intake = reuse;
            if (intake is null)
            {
                // D01: đọc và giải mã dòng gốc ở luồng nền, qua kết nối đọc riêng.
                var table = scope.Read(token, r => r.Datasets.ReadTable(info, r.Revoked));
                safeStage?.Invoke("dedup");
                scope.EnsureValid(token);
                intake = Intake(info, table, today, safeStage, dedup.KeepSecondary, decisions, original);
                scope.EnsureValid(token);
            }

            safeStage?.Invoke("compute");
            scope.EnsureValid(token);
            var data = Prepare(info, tier, intake, today, dedup.Stamp);

            if (!scope.TryRunLocked(token, () =>
            {
                loaded.SetLocked(data);
                adopted.SetLocked(null);
            }))
            {
                throw SessionScope.Locked();
            }

            return data;
        };
    }

    private static DateOnly ExportDate(DatasetInfo info, DateOnly today) =>
        DateOnly.TryParseExact(info.ExportDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : today;

    private static IntakeResult Intake(
        DatasetInfo info, ImportedTable table, DateOnly today, Action<string>? stage, bool keepSecondary, DedupDecisions? decisions, bool original)
    {
        try
        {
            var manual = WorkBridge.StoredManual(info.ColumnMap);
            return CaseIntake.Prepare(ManualColumns.Apply(table, manual),
                new IntakeOptions(ExportDate(info, today), today.Year, keepSecondary, Progress: stage, Decisions: decisions,
                    UseTableHeaders: manual.Count != 0, SkipDedup: original));
        }
        catch (IntakeException ex)
        {
            throw new BridgeException("analysis.invalid", ex.Message);
        }
    }

    private static LoadedAnalysis Prepare(DatasetInfo info, Tier? tier, IntakeResult intake, DateOnly today, string stamp)
    {
        var exportDate = ExportDate(info, today);
        var flags = new LogicFlags(intake.Columns, intake.Map, exportDate, today.Year);

        // Phạm vi tuyến so khớp tên, mã tỉnh, xã cho từng hồ sơ; tính một lần cho mọi bản ghi rồi dùng lại ở mỗi lần lọc.
        var all = intake.DedupedRecords.Concat(intake.RawRecords).Concat(intake.SecondaryRecords).Distinct(ReferenceEqualityComparer.Instance).Cast<CaseRecord>();
        var inScope = new HashSet<CaseRecord>(ReferenceEqualityComparer.Instance);
        var inBench = new HashSet<CaseRecord>(ReferenceEqualityComparer.Instance);
        foreach (var r in all)
        {
            if (TierScope.InScope(r, tier))
            {
                inScope.Add(r);
            }

            if (TierScope.InBenchScope(r, tier))
            {
                inBench.Add(r);
            }
        }

        var scoped = intake.DedupedRecords.Where(inScope.Contains).ToList();
        var scopedRaw = intake.RawRecords.Where(inScope.Contains).ToList();
        var advancedFilters = FilterOptions.Advanced(scoped, scopedRaw, intake.Map);
        return new LoadedAnalysis(
            info.Id, today.Year, info, tier, intake, DuplicateState.From(intake), DuplicateDetails.From(intake),
            new QualityAggregator(intake.Columns, intake.Map, flags),
            new EpiAggregator(intake.Columns, intake.Map, TierScope.InstituteVariant(tier, instituteBuild: false)),
            scoped, ReportPeriods.DataYears(scoped), inScope.Contains, inBench.Contains, advancedFilters, stamp);
    }

    /// <summary>Bộ lọc chung và nâng cao, kỳ báo cáo và ngày chốt của yêu cầu áp vào bộ dữ liệu (bộ lọc địa bàn theo tuyến).</summary>
    private static (FilteredRecords Records, DateOnly? Cutoff, ReportPeriod Period, Dictionary<string, IReadOnlySet<string>> Selection,
        IReadOnlyList<string> AreaKeys) Filter(LoadedAnalysis data, AnalysisRequest request, DateOnly today)
    {
        var intake = data.Intake;
        var cutoff = request.Cutoff ?? intake.DefaultCutoff;
        var period = request.Period ?? ReportPeriods.Default(data.DataYears, cutoff, today.Year);
        var areaKeys = AreaFilterKeys(data.Tier);
        var selection = request.Filter
            .Where(e => !FilterKeys.Area.Contains(e.Key) || areaKeys.Contains(e.Key))
            .Where(e => !FilterKeys.Advanced.Contains(e.Key)
                || (data.AdvancedFilters.TryGetValue(e.Key, out var adv) && adv.Available && adv.Values.Count > 0))
            .ToDictionary(e => e.Key, e => e.Value, StringComparer.Ordinal);
        var records = new FilteredRecords(
            intake.DedupedRecords, intake.RawRecords, intake.SecondaryRecords, new CaseFilter(selection), period, cutoff, data.InScope,
            data.InBench);
        return (records, cutoff, period, selection, areaKeys);
    }

    private static JsonObject Run(LoadedAnalysis data, AnalysisRequest request, PhcrSettings phcr, DateOnly today)
    {
        var tier = data.Tier;
        var intake = data.Intake;
        var (records, cutoff, period, selection, areaKeys) = Filter(data, request, today);
        var summary = AnalysisSummary.Compute(
            records, data.Epi, data.Quality, data.State, intake.SecondaryRecords.Count, today, withBench: tier?.Id == TierIds.Commune);
        var charts = ChartInputsFor(data, request, records, cutoff, period, selection, summary);
        var epi = EpiJson(data, records, summary, selection, period, cutoff, request.PopulationOverrides);
        if (ShowsHivCascade(tier))
        {
            var key = epi["populationInfo"]!["key"]!.GetValue<string>();
            var (estimateKey, choice) = PlhivFor(request.Estimates, key, (cutoff ?? today).Year);
            var c = HivCascade(data, records, cutoff ?? today, choice.Number);
            epi["cascade"] = new JsonObject
            {
                ["key"] = estimateKey, ["estimate"] = c.Estimate, ["estimateYear"] = choice.Number?.Year, ["estimateSource"] = choice.Number?.Source,
                ["estimateConflict"] = choice.Reason.Length > 0 ? choice.Reason : null, ["alive"] = c.AliveHivInfo,
                ["treated"] = c.Treated, ["suppressed"] = c.Suppressed,
                ["rates"] = new JsonArray(c.First95, c.Second95, c.Third95),
                ["lacking"] = new JsonArray([.. Lacking(c).Select(n => (JsonNode?)n)]),
                ["tested"] = c.ViralTested, ["interpretable"] = c.Interpretable,
            };
        }
        epi["charts"] = ScreenChartsJson(EpiCharts.ForReport(charts), tier, charts.Compare);
        epi["compare"] = CompareJson(charts.Kvpn, summary.Epi.Alive, summary.Epi.Dead, request.Kvpn);

        return new JsonObject
        {
            ["dataset"] = new JsonObject
            {
                ["fileName"] = data.Info.FileName,
                ["exportDate"] = data.Info.ExportDate,
                ["rowCount"] = data.Info.RowCount,
            },
            ["dedupEnabled"] = data.Stamp != RawStamp,
            ["inScope"] = data.Scoped.Count,
            ["cutoff"] = Iso(cutoff),
            ["defaultCutoff"] = Iso(intake.DefaultCutoff),
            ["lifeCutoff"] = Iso(summary.Context.LifeCutoff),
            ["period"] = PeriodJson(period, cutoff),
            ["dataYears"] = Array(data.DataYears.Select(y => (JsonNode?)y)),
            ["filters"] = FiltersJson(data, selection, areaKeys),
            ["epi"] = epi,
            ["quality"] = QualityJson(intake, records, summary, period, cutoff),
            ["map"] = MapJson(data, records, selection, phcr, today),
        };
    }

    /// <summary>
    /// Số liệu bản đồ theo xã của màn Tình hình dịch và Chất lượng dữ liệu, theo thứ tự xã của <c>analysis.mapShapes</c>
    /// cùng khóa: xã trong bộ lọc địa bàn, khóa "Tỉnh|Xã" của hồ sơ trong xã (bấm xã để lọc), giá trị từng chỉ số, thang
    /// màu của chỉ số đếm ca và trạng thái cảnh báo dịch PHCR. Null khi không ghép được tỉnh nào vào địa giới. Bản đồ từ
    /// 2 tỉnh có thêm <c>byProvince</c>: lớp tỉnh theo thứ tự <c>provinces</c> (tỉnh trong bộ lọc, giá trị Tỉnh/TP để lọc,
    /// số hồ sơ chưa rõ tỉnh, số liệu).
    /// </summary>
    private static JsonObject MapJson(
        LoadedAnalysis data, FilteredRecords records, IReadOnlyDictionary<string, IReadOnlySet<string>> selection,
        PhcrSettings phcr, DateOnly today)
    {
        var deduped = data.Intake.DedupedRecords;
        var all = DrawsAllProvinces(data.Tier);
        var epi = CommuneMap.Epidemic(records, selection, deduped, CommuneShapes.Default, CommuneLookup.Default, today, all);
        var quality = CommuneMap.Quality(
            records, selection, deduped, CommuneShapes.Default, CommuneLookup.Default, data.Quality, data.State, all);

        JsonObject? Common(MapResult? m)
        {
            if (m is null)
            {
                return null;
            }

            var a = m.Assignment;
            return new JsonObject
            {
                ["key"] = m.Layout.Key,
                ["provinces"] = Array(m.Layout.Units.Select(u => u.Province.Name).Distinct().Select(n => (JsonNode?)n)),
                ["unmatched"] = a.Unmatched,
                ["latest"] = Iso(m.Latest ?? today),
                ["inFilter"] = Array(a.InFilter.Select(x => (JsonNode?)x)),
                ["communeKeys"] = Array(a.CommuneKeys.Select(k => (JsonNode?)Array(k.Select(x => (JsonNode?)x)))),
            };
        }

        static JsonNode? Num(double? v) => v is { } x && double.IsFinite(x) ? x : null;

        static JsonArray MetricsJson(IReadOnlyDictionary<string, double?[]> byId) => Array(CommuneMap.Metrics.Select(metric =>
        {
            var values = byId[metric.Id];
            var o = new JsonObject
            {
                ["id"] = metric.Id,
                ["label"] = metric.Label,
                ["kind"] = metric.Kind == MapValueKind.Count ? "count" : "percent",
                ["values"] = Array(values.Select(Num)),
            };
            if (metric.Kind == MapValueKind.Count)
            {
                var max = 0.0;
                foreach (var v in values)
                {
                    if (v is { } x && double.IsFinite(x) && x > max)
                    {
                        max = x;
                    }
                }

                var scale = MapScale.ForMax(max);
                o["scale"] = new JsonObject
                {
                    ["step"] = scale.Step,
                    ["labels"] = Array(scale.Labels.Select(l => (JsonNode?)l)),
                    ["palette"] = Array(scale.Palette.Select(i => (JsonNode?)i)),
                };
            }

            return (JsonNode?)o;
        }));

        JsonArray FieldsJson(IReadOnlyDictionary<string, MapQualityValue?[]> byId) => Array(CommuneMap.QualityFields.Select(field =>
        {
            var values = byId[field.Id];
            return (JsonNode?)new JsonObject
            {
                ["id"] = field.Id,
                ["label"] = field.Label,
                ["available"] = data.Quality.MapFieldAvailable(field.Id),
                ["values"] = Array(values.Select(v => Num(v?.Percent))),
                ["denominators"] = Array(values.Select(v => (JsonNode?)(v?.Denominator ?? 0))),
                ["bad"] = Array(values.Select(v => (JsonNode?)(v?.Bad ?? 0))),
            };
        }));

        static JsonObject LayerJson(MapProvinceLayer layer) => new()
        {
            ["provinces"] = Array(layer.Provinces.Select(p => (JsonNode?)p.Name)),
            ["unknown"] = layer.Unknown,
            ["inFilter"] = Array(layer.InFilter.Select(x => (JsonNode?)x)),
            ["filterValues"] = Array(layer.FilterValues.Select(k => (JsonNode?)Array(k.Select(x => (JsonNode?)x)))),
        };

        var epiJson = Common(epi);
        if (epiJson is not null)
        {
            epiJson["metrics"] = MetricsJson(epi!.Metrics!);
            if (epi.ProvinceLayer is { Metrics: { } byProvince } layer)
            {
                var o = LayerJson(layer);
                o["metrics"] = MetricsJson(byProvince);
                epiJson["byProvince"] = o;
            }

            var phcrCutoff = records.Cutoff ?? epi!.Latest ?? today;
            var phcrResult = Phcr.EvaluateMap(
                epi!.Assignment, records.Analysis, phcrCutoff, phcr, Phcr.DefaultEvalMonth(phcrCutoff, records.Deduped, today));
            epiJson["phcr"] = new JsonObject
            {
                ["evalMonth"] = phcrResult.Windows.T.Vi,
                ["evalYm"] = phcrResult.Windows.T.Ym,
                ["windowAStart"] = phcrResult.Windows.AStart.Vi,
                ["sdLabel"] = phcrResult.SdLabel,
                ["excessOverMean"] = phcrResult.ExcessOverMean,
                ["hasSufficientBaseline"] = phcrResult.HasSufficientBaseline,
                ["baselineMessage"] = phcrResult.InsufficientBaselineMessage,
                ["red"] = phcrResult.Red,
                ["yellow"] = phcrResult.Yellow,
                ["units"] = Array(phcrResult.Communes.Select(item =>
                {
                    var c = item.Counts;
                    var level = c.Level ?? (c.HasSufficientBaseline ? "ok" : "noBase");
                    return (JsonNode?)new JsonObject
                    {
                        ["level"] = level,
                        ["a"] = c.A,
                        ["b"] = c.B,
                        ["c"] = c.C,
                        ["x"] = c.X,
                        ["mean"] = c.Mean,
                        ["sd"] = c.Sd,
                        ["threshold"] = c.Threshold,
                        ["meanPlusK"] = c.MeanPlusK,
                        ["excess"] = c.Excess,
                        ["monthT"] = c.MonthT,
                        ["minMonthly"] = c.MinMonthly,
                        ["primaryMet"] = c.PrimaryMet,
                        ["supplementMet"] = c.SupplementMet,
                        ["criteriaStatus"] = c.CriteriaStatus,
                    };
                })),
            };
        }

        var qualityJson = Common(quality);
        if (qualityJson is not null)
        {
            qualityJson["fields"] = FieldsJson(quality!.Quality!);
            if (quality.ProvinceLayer is { Quality: { } byProvince } layer)
            {
                var o = LayerJson(layer);
                o["fields"] = FieldsJson(byProvince);
                qualityJson["byProvince"] = o;
            }
        }

        return new JsonObject { ["epi"] = epiJson, ["quality"] = qualityJson };
    }

    /// <summary>
    /// <c>analysis.mapShapes</c>: hình các xã của tập tỉnh (khóa là mã tỉnh nối bằng dấu phẩy, như trong kết quả
    /// <c>analysis.run</c>): đường SVG rút gọn trong khung 1040 × 720, khung bao, tên, tỉnh, khu vực; khung riêng của đảo xa
    /// và tên quần đảo, vùng biển. Dùng bố cục của giao diện (<see cref="MapLayout.CreateView"/>), cùng thứ tự xã với kết quả.
    /// </summary>
    private static JsonObject MapShapesJson(string key)
    {
        var shapes = CommuneShapes.Default;
        var provinces = new List<ShapeProvince>();
        foreach (var code in key.Split(','))
        {
            var province = shapes.Provinces.FirstOrDefault(p => p.Code == code)
                ?? throw new BridgeException("analysis.invalid", "Khóa bản đồ không hợp lệ.");
            provinces.Add(province);
        }

        var layout = MapLayout.CreateView(provinces);
        return new JsonObject
        {
            ["key"] = layout.Key,
            ["island"] = layout.HasIsland,
            ["insets"] = Array(layout.Insets.Select(i => (JsonNode?)new JsonObject
            {
                ["code"] = i.Code,
                ["title"] = i.Title,
                ["x"] = i.X,
                ["y"] = i.Y,
                ["w"] = i.W,
                ["h"] = i.H,
            })),
            ["labels"] = Array(layout.Labels.Select(l => (JsonNode?)new JsonObject
            {
                ["kind"] = l.Kind,
                ["text"] = l.Text,
                ["sub"] = l.Sub,
                ["x"] = l.X,
                ["y"] = l.Y,
            })),
            ["units"] = Array(layout.Units.Select(u => (JsonNode?)new JsonObject
            {
                ["code"] = u.Commune.Code,
                ["name"] = u.Commune.Name,
                ["province"] = u.Province.Name,
                ["region"] = CommuneMap.Region(u, CommuneLookup.Default),
                ["island"] = u.IsIsland,
                ["d"] = MapLayout.Compact(u.Path),
                ["box"] = Array(MapLayout.PathBox(u.Path).Select(x => (JsonNode?)x)),
            })),
        };
    }

    /// <summary>
    /// Tuyến Trung ương, Viện: bản đồ chưa lọc tỉnh vẽ đủ 34 tỉnh (duyệt 17/12/2026), cả trên màn lẫn ảnh xuất. Tệp Excel biểu
    /// đồ và báo cáo HTML nhúng vẫn tính như HEAD 1.0 (chỉ tỉnh có hồ sơ).
    /// </summary>
    internal static bool DrawsAllProvinces(Tier? tier) => tier?.Id is TierIds.Central or TierIds.Institute;

    /// <summary>Bộ lọc địa bàn dùng được theo tuyến: tuyến xã đã cố định địa bàn, tuyến tỉnh không lọc theo tỉnh.</summary>
    private static IReadOnlyList<string> AreaFilterKeys(Tier? tier) => tier?.Id switch
    {
        TierIds.Commune => [],
        TierIds.Province => [FilterKeys.Region, FilterKeys.CommuneKey],
        _ => [FilterKeys.Province, FilterKeys.Region, FilterKeys.CommuneKey],
    };

    /// <summary>
    /// Lựa chọn của các bộ lọc chung đang hiện theo tuyến, theo thứ tự hiển thị: tỉnh, khu vực, xã (lọc theo tỉnh, khu vực đã
    /// chọn), cư trú, giới, tuổi, đối tượng. Xã kèm tên tỉnh làm chữ phụ.
    /// </summary>
    private static List<(string Key, List<(string Value, string Label, string? Hint)> Options)> FilterLists(
        LoadedAnalysis data, IReadOnlyDictionary<string, IReadOnlySet<string>> selection, IReadOnlyList<string> areaKeys)
    {
        var rows = data.Scoped;
        var provinces = selection.GetValueOrDefault(FilterKeys.Province);
        var regions = selection.GetValueOrDefault(FilterKeys.Region);
        var lists = new List<(string, List<(string, string, string?)>)>();
        static List<(string, string, string?)> Plain(IEnumerable<string> values) => [.. values.Select(v => (v, v, (string?)null))];
        if (areaKeys.Contains(FilterKeys.Province))
        {
            lists.Add((FilterKeys.Province, Plain(FilterOptions.Provinces(rows))));
        }

        if (areaKeys.Contains(FilterKeys.Region))
        {
            lists.Add((FilterKeys.Region, Plain(FilterOptions.Regions(rows, provinces))));
        }

        if (areaKeys.Contains(FilterKeys.CommuneKey))
        {
            lists.Add((FilterKeys.CommuneKey, [.. FilterOptions.Communes(rows, provinces, regions)
                .Select(c => (c.Key, c.Name, c.Province.Length > 0 ? c.Province : null))]));
        }

        lists.Add((FilterKeys.Residence, Plain(FilterOptions.Residences(rows))));
        lists.Add((FilterKeys.Sex, Plain(FilterOptions.Sexes(rows))));
        lists.Add((FilterKeys.Age, Plain(FilterOptions.Ages(rows))));
        lists.Add((FilterKeys.Risk, Plain(FilterOptions.Risks(rows))));
        foreach (var key in FilterKeys.Advanced)
        {
            if (data.AdvancedFilters.TryGetValue(key, out var adv) && adv.Available && adv.Values.Count > 0)
            {
                lists.Add((key, Plain(adv.Values)));
            }
        }

        return lists;
    }

    private static JsonObject FiltersJson(LoadedAnalysis data, IReadOnlyDictionary<string, IReadOnlySet<string>> selection, IReadOnlyList<string> areaKeys)
    {
        var options = new JsonObject();
        foreach (var (key, list) in FilterLists(data, selection, areaKeys))
        {
            options[key] = Array(list.Select(o => (JsonNode?)(o.Hint is null && key != FilterKeys.CommuneKey
                ? new JsonObject { ["value"] = o.Value, ["label"] = o.Label }
                : new JsonObject { ["value"] = o.Value, ["label"] = o.Label, ["hint"] = o.Hint })));
        }

        var applied = new JsonObject();
        foreach (var (key, values) in selection)
        {
            applied[key] = Array(values.Select(v => (JsonNode?)v));
        }

        return new JsonObject { ["options"] = options, ["applied"] = applied };
    }

    private static JsonObject EpiJson(
        LoadedAnalysis data, FilteredRecords records, AnalysisSummary summary, IReadOnlyDictionary<string, IReadOnlySet<string>> selection,
        ReportPeriod period, DateOnly? cutoff, IReadOnlyDictionary<string, double>? populationOverrides)
    {
        var a = summary.Epi;
        var kpi = summary.Kpi;
        var tier = data.Tier;

        var (estimate, subProvince) = PopulationFor(data, selection, populationOverrides);
        JsonObject? population = null;
        if (estimate.Value > 0)
        {
            population = new JsonObject
            {
                ["value"] = estimate.Value,
                ["perHundredK"] = a.Alive * 100000.0 / estimate.Value,
                ["key"] = estimate.Key,
                ["default"] = estimate.Default,
                ["overridden"] = estimate.Overridden,
                ["missing"] = Array(estimate.Missing.Select(m => (JsonNode?)m)),
            };
        }
        var populationInfo = PopulationMetaJson(estimate, subProvince);

        var years = ReportPeriods.Years(period, cutoff);
        var yearRows = years.Select(y => (JsonNode?)new JsonObject
        {
            ["year"] = y,
            ["label"] = ReportPeriods.ComparisonYearLabel(y, period, cutoff),
            ["newCases"] = a.NewCases.Get(y),
            ["deaths"] = a.Deaths.Get(y),
        });

        JsonObject? change = null;
        if (years.Count >= 2)
        {
            var last = a.NewCases.Get(years[^1]);
            var previous = a.NewCases.Get(years[^2]);
            if (previous > 0)
            {
                change = new JsonObject { ["year"] = years[^1], ["previous"] = years[^2], ["percent"] = (last - previous) * 100.0 / previous };
            }
        }

        var communes = a.Communes
            .Where(c => CommuneName(c.Key) != RecordNormalizer.UnknownPlace)
            .Select(c => (JsonNode?)new JsonObject
            {
                ["key"] = c.Key,
                ["name"] = CommuneName(c.Key),
                ["province"] = c.Key.Split('|')[0],
                ["total"] = c.Value[0],
                ["alive"] = c.Value[1],
                ["dead"] = c.Value[2],
            });

        // Tuyến Viện, trung ương xếp hạng theo tỉnh (topHigh, topLow của HEAD 1.0 ở các tuyến này theo tỉnh).
        var provinces = tier?.Id is TierIds.Institute or TierIds.Central
            ? a.Provinces.Where(p => p.Key != RecordNormalizer.UnknownPlace).Select(p => (JsonNode?)new JsonObject
            {
                ["key"] = p.Key,
                ["name"] = p.Key,
                ["province"] = "",
                ["total"] = p.Value[0],
                ["alive"] = p.Value[1],
                ["dead"] = p.Value.Length > 2 ? p.Value[2] : 0,
            })
            : [];

        JsonObject? bench = null;
        if (summary.Bench is { } b)
        {
            bench = new JsonObject
            {
                ["label"] = tier?.Area.ProvinceName ?? "Toàn tỉnh",
                ["total"] = b.Total,
                ["alive"] = b.Alive,
                ["dead"] = b.Dead,
            };
        }

        var pyramid = Order(AliveAgeGroups, a.AlivePyramid.Select(e => e.Key.Split('|')[0]).Distinct())
            .Select(g => (JsonNode?)new JsonObject
            {
                ["label"] = g,
                ["male"] = a.AlivePyramid.Get(g + "|M"),
                ["female"] = a.AlivePyramid.Get(g + "|F"),
                ["unknown"] = a.AlivePyramid.Get(g + "|U"),
            });

        var availability = KpiAvailability.From(data.Intake.Map);
        var funnel = DataFunnel.Compute(records, data.State, a, summary.Context.LifeCutoff);

        return new JsonObject
        {
            ["total"] = a.Total,
            ["alive"] = a.Alive,
            ["dead"] = a.Dead,
            ["unknownDeath"] = a.UnknownDeath,
            ["ratio"] = kpi.Ratio,
            ["onArt"] = a.OnArt,
            ["communeCount"] = kpi.Communes,
            ["unmapped"] = kpi.Unmapped,
            ["availability"] = AvailabilityJson(availability),
            ["funnel"] = FunnelJson(funnel),
            ["notes"] = kpi.Notes(),
            ["firstYear"] = data.DataYears.Count > 0 ? data.DataYears[0] : null,
            ["population"] = population,
            ["populationInfo"] = populationInfo,
            ["periodNew"] = a.PeriodNew,
            ["periodDeaths"] = records.PeriodDeaths.Count,
            ["change"] = change,
            ["movement"] = MovementJson(Movement(tier, a, period, cutoff)),
            ["years"] = Array(yearRows),
            ["communes"] = Array(communes),
            ["provinces"] = Array(provinces),
            ["bench"] = bench,
            ["newAge"] = CountPairs(a.OrderedPeriodAge()),
            ["newSex"] = CountPairs(a.OrderedPeriodSex()),
            ["newRoute"] = CountPairs(a.OrderedPeriodRoute()),
            ["newRisk"] = CountPairs(a.OrderedPeriodRisk()),
            ["pyramid"] = Array(pyramid),
            ["ethnicity"] = Array(a.AliveEthnicity.OrderByDescending(e => e.Value).Select(e => (JsonNode?)Pair(e.Key, e.Value))),
        };
    }

    private static JsonObject AvailabilityJson(KpiAvailability a)
    {
        static JsonObject Field(KpiFieldAvailability f) => new()
        {
            ["available"] = f.Available,
            ["missing"] = Array(f.Missing.Select(m => (JsonNode?)m)),
        };

        return new JsonObject
        {
            ["total"] = Field(a.Total),
            ["alive"] = Field(a.Alive),
            ["dead"] = Field(a.Dead),
            ["ratio"] = Field(a.Ratio),
            ["periodNew"] = Field(a.PeriodNew),
            ["periodDeaths"] = Field(a.PeriodDeaths),
            ["onArt"] = Field(a.OnArt),
            ["population"] = Field(a.Population),
            ["places"] = Field(a.Places),
        };
    }

    private static JsonArray FunnelJson(IReadOnlyList<FunnelStep> steps) =>
        Array(steps.Select(s => (JsonNode?)new JsonObject
        {
            ["id"] = s.Id,
            ["label"] = s.Label,
            ["title"] = s.Title,
            ["count"] = s.Count,
            ["kind"] = s.Kind,
        }));

    private static JsonObject QualityJson(IntakeResult intake, FilteredRecords records, AnalysisSummary summary, ReportPeriod period, DateOnly? cutoff)
    {
        var map = intake.Map;
        var q = summary.Quality;
        bool Has(string col) => col.Length > 0;
        bool[] available = [Has(map.Cmnd) || Has(map.Cccd), Has(map.CommuneCurrent), Has(map.ResCurrent), Has(map.ResPermanent),
            Has(map.Ethnicity), Has(map.Risk), Has(map.Route)];
        var missing = MissingLabels.Select((label, i) => (JsonNode?)new JsonObject
        {
            ["id"] = available[i] ? $"missing.{i}" : null,
            ["label"] = label,
            ["count"] = available[i] ? q.Missing[i] : null,
            ["base"] = q.Alive,
        }).ToList();
        missing.Add(new JsonObject { ["id"] = null, ["label"] = "Thiếu/sai ngày XNKĐ", ["count"] = summary.Epi.MissingDx, ["base"] = summary.Epi.Total });

        var logic = LogicFlags.Names.Select((label, i) => (JsonNode?)new JsonObject
        {
            ["id"] = $"logic.{i}",
            ["label"] = label,
            ["count"] = AllRecordFlags.Contains(i) ? q.LogicTotal[i] : q.Logic[i],
            ["allRecords"] = AllRecordFlags.Contains(i),
        });

        var years = ReportPeriods.Years(period, cutoff);
        var cascade = new int[5];
        foreach (var y in years)
        {
            if (summary.Epi.CascadeByYear.TryGetValue(y, out var c))
            {
                for (var i = 0; i < 5; i++)
                {
                    cascade[i] += c[i];
                }
            }
        }

        var hasXnnm = Has(map.RapidRecent) || Has(map.ConsentRecent) || Has(map.Recent);
        var byYear = years.Select(y => (JsonNode?)new JsonObject
        {
            ["year"] = y,
            ["values"] = Array(Enumerable.Range(0, 5).Select(i =>
                (JsonNode?)(summary.Epi.CascadeByYear.TryGetValue(y, out var c) ? c[i] : 0))),
        });
        var json = new JsonObject
        {
            ["records"] = q.Records,
            ["alive"] = q.Alive,
            ["aliveIssue"] = q.AliveAnyIssue,
            ["anyIssue"] = q.AnyIssue,
            ["dedup"] = new JsonObject
            {
                ["total"] = q.Dedup.Sum(),
                ["cccd"] = q.Dedup[0],
                ["cmnd"] = q.Dedup[1],
                ["xnkd"] = q.Dedup[2],
                ["groups"] = DedupGroupCounts(intake, records.Raw),
            },
            ["cccdChecked"] = map.HasDedicatedCccd, // KB-08
            ["cccdInvalid"] = q.CccdInvalid,
            ["cccdPresent"] = q.CccdPresent,
            ["cccdConflict"] = q.CccdConflict,
            ["suspectAvailable"] = Has(map.Name) && Has(map.Birth) && Has(map.Sex),
            ["suspect"] = q.SuspectHtnsg,
            ["suspectGroups"] = q.SuspectHtnsgGroups,
            ["secondary"] = records.Secondary.Count,
            ["keepSecondary"] = intake.KeepSecondary,
            ["unmerged"] = intake.Unmerged.Count,
            ["exclusions"] = intake.Exclusions.Count,
            ["missing"] = new JsonArray([.. missing]),
            ["logic"] = Array(logic),
            ["logicAny"] = q.LogicAny,
            ["xnnm"] = hasXnnm
                ? new JsonObject
                {
                    ["years"] = ReportPeriods.YearRange(years),
                    ["steps"] = Array(CascadeLabels.Select((l, i) => (JsonNode?)Pair(l, cascade[i]))),
                    ["byYear"] = Array(byYear),
                }
                : null,
        };
        AddQualityExtras(json, intake, records, summary);
        return json;
    }

    private static JsonObject PeriodJson(ReportPeriod period, DateOnly? cutoff) => new()
    {
        ["y1"] = period.Y1,
        ["y2"] = period.Y2,
        ["m1"] = period.M1,
        ["m2"] = period.M2,
        ["full"] = period.Comparison == PeriodComparison.Full,
        ["label"] = ReportPeriods.PeriodLabel(period, cutoff),
        ["comparisonLabel"] = ReportPeriods.ComparisonLabel(period, cutoff),
    };

    private static JsonArray CountPairs(IReadOnlyList<(string Label, int Count)> counts) =>
        Array(counts.Select(c => (JsonNode?)Pair(c.Label, c.Count)));

    private static IEnumerable<string> Order(IReadOnlyList<string> order, IEnumerable<string> present)
    {
        var set = present.ToHashSet(StringComparer.Ordinal);
        return order.Where(set.Contains).Concat(set.Where(g => !order.Contains(g)).Order(StringComparer.Ordinal));
    }

    private static JsonObject Pair(string label, int value) => new() { ["label"] = label, ["value"] = value };

    private static JsonArray Array(IEnumerable<JsonNode?> items) => new([.. items]);

    private static string CommuneName(string key) => key.IndexOf('|') is var i and >= 0 ? key[(i + 1)..] : key;

    private static string? Iso(DateOnly? d) => d?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}

/// <summary>Tham số của <c>analysis.run</c>: { filter: { khóa: [giá trị] }, period: { y1, y2, m1, m2, full }, cutoff }.</summary>
internal sealed record AnalysisRequest(
    IReadOnlyDictionary<string, IReadOnlySet<string>> Filter, ReportPeriod? Period, DateOnly? Cutoff)
{
    /// <summary>Số khu vực, cả nước đã lưu của tuyến (C# đọc từ cài đặt, không lấy từ giao diện).</summary>
    public KvpnInputs Kvpn { get; init; } = new();

    /// <summary>Dân số nhập tay theo khóa tập tỉnh (<c>zzPopOv</c>, C# đọc từ cài đặt).</summary>
    public IReadOnlyList<AnalysisBridge.StoredPlhiv>? Estimates { get; init; }
    public IReadOnlyDictionary<string, double>? PopulationOverrides { get; init; }

    public static AnalysisRequest Parse(JsonNode? p)
    {
        var filter = new Dictionary<string, IReadOnlySet<string>>(StringComparer.Ordinal);
        if (p?["filter"] is JsonObject f)
        {
            foreach (var (key, value) in f)
            {
                if (!FilterKeys.General.Contains(key) && !FilterKeys.Advanced.Contains(key))
                {
                    throw new BridgeException("invalid_params", "Bộ lọc không hỗ trợ: " + key);
                }

                // LECH-24: khóa vắng nghĩa là tất cả, mảng rỗng nghĩa là không chọn mục nào.
                if (value is JsonArray values)
                {
                    filter[key] = values.Select(v => v?.GetValue<string>() ?? "").ToHashSet(StringComparer.Ordinal);
                }
            }
        }

        ReportPeriod? period = null;
        if (p?["period"] is JsonObject o)
        {
            int Int(string name) => o[name]?.GetValue<int>() ?? throw new BridgeException("invalid_params", "Thiếu kỳ báo cáo.");
            var (y1, y2, m1, m2) = (Int("y1"), Int("y2"), Int("m1"), Int("m2"));
            if (y1 < 1900 || y2 < y1 || y2 > 9999 || m1 is < 1 or > 12 || m2 is < 1 or > 12)
            {
                throw new BridgeException("invalid_params", "Kỳ báo cáo không hợp lệ.");
            }

            var full = o["full"]?.GetValue<bool>() ?? false;
            period = new ReportPeriod(y1, y2, m1, m2, full ? PeriodComparison.Full : PeriodComparison.Same);
        }

        DateOnly? cutoff = null;
        if (p?["cutoff"]?.GetValue<string>() is { Length: > 0 } c)
        {
            cutoff = DateOnly.TryParseExact(c, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
                ? d
                : throw new BridgeException("invalid_params", "Ngày chốt không hợp lệ.");
        }

        return new AnalysisRequest(filter, period, cutoff);
    }
}
