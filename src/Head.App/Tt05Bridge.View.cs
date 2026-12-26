using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Reports;
using Head.Export.Tt05;
using Head.Session;

namespace Head.App;

/// <summary>
/// Màn số liệu Thông tư 05 (G11): <c>tt05.view</c> (tổng quan, chủ đề), <c>tt05.compare</c> (so sánh địa bàn), <c>tt05.annual</c>
/// (tình trạng tệp báo cáo năm) và <c>tt05.exportChart</c>. Phần tính ở <see cref="Tt05Dashboard"/>. Số liệu đã đọc giữ trong bộ
/// nhớ đệm của phiên nên đổi bộ lọc không đọc lại tệp; nạp, gỡ tệp hoặc đổi thiết lập liên quan thì đọc lại.
/// </summary>
internal sealed partial class Tt05Bridge
{
    /// <param name="Stamp">Dấu của mọi thứ tạo nên số liệu.</param>
    /// <param name="Files">Phần của dấu không tính số ước tính nhập tay: chỉ đổi số nhập tay thì dùng lại mọi tệp đã đọc.</param>
    private sealed record Model(string Stamp, string Files, Tt05Analytics Analytics, Tt05Flags Flags, IReadOnlyList<Tt05Period> Periods,
        Tt05AnnualSeries Annual, Tt05Estimates Estimates, Func<Tt05Estimates, Tt05Analytics> With);

    private readonly Lock building = new();

    /// <summary>Bộ nhớ đệm đang giữ số liệu (kiểm thử khóa phiên).</summary>
    internal bool HasModel => models.HasValue;

    /// <summary>Phạm vi theo tuyến và những lựa chọn địa bàn được phép.</summary>
    private sealed record Reach(string Whole, IReadOnlyList<string> Provinces, IReadOnlyList<Institute> Institutes, bool Facilities);

    private sealed record Filter(int? Year, string? Period, string Province, string Facility, string Institute, string Metric, string Level, string Chart);

    private static Reach ReachOf(Tier tier)
    {
        static string Short(string name) => TierScope.ProvinceShortName(name);
        switch (tier.Id)
        {
            case "TINH":
                var own = AreaCatalog.Default.Provinces.FirstOrDefault(p => p.Code == tier.Area.ProvinceCode) ?? Tt05Units.CurrentProvince(tier.Area.ProvinceName ?? "") ?? throw new BridgeException("data.forbidden", "Chưa chọn tỉnh ở Tuyến và địa bàn.");
                return new("Toàn tỉnh", [Short(own.Name)], [], true);
            case "VIEN":
                var institute = TierScope.SelectedInstitute(tier) ?? throw new BridgeException("data.forbidden", "Chưa chọn Viện ở Tuyến và địa bàn.");
                return new("Toàn khu vực", institute.Provinces.Select(p => Short(p.Name)).ToList(), [], true);
            default:
                return new("Toàn quốc", Tt05Series.AllProvinces.Select(u => u.Province).ToList(), TierRegistry.Institutes, false);
        }
    }

    private static Filter FilterOf(JsonNode? p) => new(
        p?["year"] is JsonValue y && y.TryGetValue<int>(out var year) ? year : null, p?["period"] is null ? null : Field(p, "period"),
        Field(p, "province"), Field(p, "facility"), Field(p, "institute"), Field(p, "metric"), Field(p, "level"), Field(p, "chart"));

    /// <summary>Địa bàn được chọn, sau khi kiểm quyền của tuyến.</summary>
    private static Tt05Area AreaOf(Filter f, Reach reach)
    {
        static Tt05UnitKey Unit(string p) => new(p, null);
        if (f.Province.Length > 0 && !reach.Provinces.Contains(f.Province)) throw new BridgeException("data.forbidden", "Địa bàn này không thuộc tuyến đang dùng.");
        if (f.Facility.Length > 0)
        {
            if (!reach.Facilities) throw new BridgeException("data.forbidden", "Tuyến Trung ương xem số liệu đến tỉnh.");
            var province = f.Province.Length > 0 ? f.Province : reach.Provinces.Count == 1 ? reach.Provinces[0] : throw new BridgeException("invalid_params", "Chọn tỉnh của cơ sở.");
            return new($"{f.Facility} ({province})", [new(province, f.Facility)]);
        }

        if (f.Institute.Length > 0)
        {
            var institute = reach.Institutes.FirstOrDefault(i => i.Id == f.Institute) ?? throw new BridgeException("data.forbidden", "Địa bàn này không thuộc tuyến đang dùng.");
            return InstituteArea(institute);
        }

        return f.Province.Length > 0 ? new(f.Province, [Unit(f.Province)])
            : new(reach.Provinces.Count == 1 ? reach.Provinces[0] : reach.Whole, reach.Provinces.Select(Unit).ToList());
    }

    private static Tt05Area InstituteArea(Institute i) => new(i.ShortName, i.Provinces.Select(p => new Tt05UnitKey(TierScope.ProvinceShortName(p.Name), null)).ToList());

    private static Tt05Span SpanOf(Filter f, IReadOnlyList<Tt05Period> periods)
    {
        if (periods.Count == 0) throw new BridgeException("data.missing", "Các tệp Thông tư 05 đã nạp không có quý nào đọc được.");
        var last = f.Year is { } y && periods.Any(p => p.Year == y) ? periods.Last(p => p.Year == y) : periods[^1];
        return Tt05Span.Parse(f.Year ?? last.Year, f.Period ?? last.Quarter.ToString(System.Globalization.CultureInfo.InvariantCulture))
            ?? throw new BridgeException("invalid_params", "Kỳ không hợp lệ.");
    }

    /// <summary>
    /// Trên luồng giao diện: chụp danh sách tệp, cài đặt và tuyến. Hàm trả về chạy ở luồng nền: dùng lại số liệu đã đọc hoặc đọc mới,
    /// kiểm phiên còn mở trước khi lưu vào bộ nhớ đệm. <paramref name="allowEmpty"/>: báo cáo Word và bảng số ước tính dùng được khi chưa có tệp quý.
    /// </summary>
    private Func<Model> PrepareModel(SessionToken token, HeadDatabase db, bool national, bool allowEmpty = false)
    {
        var infos = Active(db);
        if (infos.Count == 0 && !allowEmpty) throw new BridgeException("data.missing", "Chưa có tệp Thông tư 05.");
        var annual = ActiveAnnual(db);
        var merges = ReadMerges(db);
        var populations = AnalysisBridge.ReadPopulationOverrides(db);
        var typed = ReadEstimates(db);
        var today = DateOnly.FromDateTime(time.GetUtcNow().AddHours(7).Date);
        var hivInfo = db.Datasets.Active(DatasetKinds.HivInfo);
        // Nạp tập gộp trùng, kể cả khi màn TW đang bật chế độ xem dòng gốc.
        var hiv = hivInfo is null ? null : analysis.HivLoader(db, token, null, today);
        var files = new JsonArray(national, 
            Strings(infos.Concat(annual).Select(i => i.Id + ":" + i.Kind)), JsonSerializer.SerializeToNode(merges, Tt05Json.Default.ListTt05FacilityMerge),
            hivInfo is null ? null : $"{hivInfo.Id}:{hivInfo.ColumnMap}:{DedupSettings.Read(db).Stamp}:{today.Year}",
            db.Settings.Get(AnalysisBridge.PopulationSettingKey), db.Settings.Get(ThresholdsKey)).ToJsonString();
        var limits = ReadLimits(db);
        var stamp = files + db.Settings.Get(EstimatesKey);
        return () =>
        {
            lock (building)
            {
                scope.EnsureValid(token);
                if (models.TryGet(token, out var found) && found!.Stamp == stamp) return found;
                if (found?.Files == files)
                {
                    var estimates = new Tt05Estimates(found.Annual, typed);
                    var changed = found with { Stamp = stamp, Estimates = estimates, Analytics = found.With(estimates) };
                    models.SetOrThrow(token, changed);
                    return changed;
                }

                var sources = Sources(Stored(token, infos), merges);
                var years = new Tt05AnnualSeries(Stored(token, annual).Select(s => (s.Info.Id, WorkBridge.Tt05AnnualOf(s.Documents))).ToList());
                var loaded = hiv?.Invoke();
                var known = loaded is null ? null : new Tt05HivKnown(loaded.Intake.DedupedRecords, loaded.Info.ExportDate);
                scope.EnsureValid(token);
                var series = new Tt05Series(sources);
                var checks = new Tt05Checks(sources, Tt05Outside.PopulationSource(populations));
                var reports = sources.Select(s => (s.Id, checks.Run(s.Id, national, rules: limits.Rules).Findings)).ToList();
                Tt05Analytics With(Tt05Estimates e) => new(series, Tt05Outside.Of(e, known, populations));
                var own = new Tt05Estimates(years, typed);
                var model = new Model(stamp, files, With(own), new Tt05Flags(sources, series, reports), series.Periods, years, own, With);
                models.SetOrThrow(token, model);
                return model;
            }
        };
    }

    private static List<DatasetInfo> ActiveAnnual(HeadDatabase db) => db.Datasets.List(DatasetKinds.Tt05Annual).Where(d => d.Active).OrderBy(d => d.Id).ToList();

    private Func<JsonNode?> PrepareView(string method, SessionToken token, HeadDatabase db, JsonNode? p, Tier tier)
    {
        var filter = FilterOf(p);
        var reach = ReachOf(tier);
        var area = AreaOf(filter, reach);
        var hidden = Hidden(db);
        var load = PrepareModel(token, db, tier.Id == "TW");
        if (method == "tt05.compare")
        {
            var metric = MetricOf(filter);
            return () =>
            {
                var model = load();
                var span = SpanOf(filter, model.Periods);
                var (rows, _) = RowsOf(filter, reach, model);
                return JsonSerializer.SerializeToNode(new Tt05Dashboard(model.Analytics, model.Flags, hidden).Compare(metric.Id, span, rows), Tt05ViewJson.Default.Tt05Ranking);
            };
        }

        return () =>
        {
            var model = load();
            var span = SpanOf(filter, model.Periods);
            var view = new Tt05Dashboard(model.Analytics, model.Flags, hidden).View(span, area);
            var result = JsonSerializer.SerializeToNode(view, Tt05ViewJson.Default.Tt05View)!.AsObject();
            var inside = filter.Province.Length > 0 ? filter.Province : reach.Provinces.Count == 1 ? reach.Provinces[0] : null;
            result["query"] = new JsonObject
            {
                ["year"] = span.Year, ["period"] = span.Single ? $"{span.To}" : $"{3 * span.To}",
                ["province"] = filter.Province, ["facility"] = filter.Facility, ["institute"] = filter.Institute,
            };
            result["options"] = new JsonObject
            {
                ["years"] = new JsonArray(model.Periods.Select(q => q.Year).Append(span.Year).Distinct().OrderDescending().Select(y => (JsonNode?)y).ToArray()),
                ["whole"] = reach.Whole,
                ["provinces"] = Strings(reach.Provinces),
                ["institutes"] = new JsonArray(reach.Institutes.Select(i => (JsonNode?)new JsonObject { ["id"] = i.Id, ["name"] = i.ShortName }).ToArray()),
                ["facilities"] = Strings(reach.Facilities && inside is not null ? model.Analytics.Series.Facilities(inside).Select(u => u.Facility!) : []),
                ["levels"] = Strings(tier.Id switch { "TINH" => ["facility"], "VIEN" => ["province", "facility"], _ => ["province", "institute"] }),
                ["metrics"] = new JsonArray(Tt05Metric.All.Where(m => m.Compared).Select(m => (JsonNode?)new JsonObject
                {
                    ["id"] = m.Id, ["label"] = m.Label, ["topic"] = m.Topic,
                    ["yearOnly"] = m.Indicator?.YearOnly == true, ["provinceOnly"] = m.Indicator?.ProvinceOnly == true,
                }).ToArray()),
            };
            return result;
        };
    }

    private static Tt05Metric MetricOf(Filter f) =>
        Tt05Metric.Find(f.Metric) is { Compared: true } m ? m : throw new BridgeException("invalid_params", "Chọn một chỉ số để so sánh.");

    /// <summary>Các hàng của bảng so sánh theo cấp được phép.</summary>
    private static (IReadOnlyList<Tt05Area> Rows, string Header) RowsOf(Filter f, Reach reach, Model model)
    {
        switch (f.Level)
        {
            case "facility":
                if (!reach.Facilities) throw new BridgeException("data.forbidden", "Tuyến Trung ương xem số liệu đến tỉnh.");
                var province = f.Province.Length > 0 ? f.Province : reach.Provinces.Count == 1 ? reach.Provinces[0] : throw new BridgeException("invalid_params", "Chọn một tỉnh ở Địa bàn để so theo cơ sở.");
                return (model.Analytics.Series.Facilities(province).Select(u => new Tt05Area(u.Facility!, [u])).ToList(), "Cơ sở");
            case "institute":
                if (reach.Institutes.Count == 0) throw new BridgeException("data.forbidden", "Tuyến này không so theo Viện.");
                return (reach.Institutes.Select(InstituteArea).ToList(), "Viện");
            default:
                var names = f.Institute.Length > 0 ? AreaOf(f with { Province = "", Facility = "" }, reach).Units.Select(u => u.Province) : reach.Provinces;
                return (names.Select(n => new Tt05Area(n, [new(n, null)])).ToList(), "Tỉnh");
        }
    }

    /// <summary><c>tt05.exportChart</c> { bộ lọc, chart }: một biểu đồ đang xem; <c>chart: "compare"</c> là bảng so sánh.</summary>
    private Func<ExportFile> PrepareChartExport(SessionToken token, HeadDatabase db, JsonNode? p, Tier tier, string? folder)
    {
        var filter = FilterOf(p);
        var reach = ReachOf(tier);
        var area = AreaOf(filter, reach);
        var hidden = Hidden(db);
        var compare = filter.Chart == "compare" ? MetricOf(filter) : null;
        var load = PrepareModel(token, db, tier.Id == "TW");
        var label = TierScope.Meta(tier, TierScope.InstituteVariant(tier, instituteBuild: false)).FullLabel;
        var created = (double)time.GetUtcNow().ToUnixTimeMilliseconds();
        return () =>
        {
            var model = load();
            var span = SpanOf(filter, model.Periods);
            var board = new Tt05Dashboard(model.Analytics, model.Flags, hidden);
            ChartSheet sheet;
            string source;
            if (compare is not null)
            {
                var (rows, header) = RowsOf(filter, reach, model);
                var ranking = board.Compare(compare.Id, span, rows);
                (sheet, source) = (Tt05ChartSheets.Ranking(ranking, header, ranking.Source), ranking.Source);
            }
            else
            {
                var view = board.View(span, area);
                var chart = view.Trends.Concat(view.Topics.SelectMany(t => t.Charts)).Append(Tt05Dashboard.Cascade(view)).FirstOrDefault(c => c.Id == filter.Chart)
                    ?? throw new BridgeException("invalid_params", "Không có biểu đồ để xuất.");
                (sheet, source) = (Tt05ChartSheets.Chart(chart, view.Source), view.Source);
            }

            var bytes = ChartWorkbook.Write([sheet], [["Tuyến / Địa bàn", label], ["Địa bàn đang xem", area.Name]], Tt05Text.Period(span), ChartWorkbook.ExportedAt(created),
                new("BIỂU ĐỒ THÔNG TƯ 05", source, "Kỳ số liệu"));
            scope.EnsureValid(token);
            return new ExportFile("tt05Chart", ChartWorkbook.FileName(tier.Id, created).Replace("HEAD_BieuDo_", "HEAD_TT05_BieuDo_", StringComparison.Ordinal), bytes, 2, 1, folder);
        };
    }

    /// <summary>Tình trạng từng tệp báo cáo năm: biểu không đọc được và cột "Tổng" khác tổng HEAD tự cộng.</summary>
    private JsonNode AnnualFiles(SessionToken token, List<DatasetInfo> infos) => new JsonArray(Stored(token, infos).Select(s =>
    {
        var report = WorkBridge.Tt05AnnualOf(s.Documents);
        return (JsonNode?)new JsonObject
        {
            ["id"] = s.Info.Id,
            ["fileName"] = s.Info.FileName,
            ["years"] = new JsonArray(report.Years().Select(y => (JsonNode?)y).ToArray()),
            ["sheets"] = new JsonArray(report.Sheets.Select(x => (JsonNode?)new JsonObject
            {
                ["number"] = x.Number, ["name"] = x.Name, ["problems"] = Strings(x.Problems),
                ["status"] = x.Status switch { Tt05SheetStatus.Ok => "ok", Tt05SheetStatus.Missing => "missing", _ => "mismatch" },
            }).ToArray()),
            ["differences"] = new JsonArray(report.Sheets.SelectMany(x => x.Differences).Select(d => (JsonNode?)new JsonObject
            {
                ["table"] = d.Table, ["year"] = d.Year, ["province"] = d.Province, ["cell"] = d.Cell, ["label"] = d.Label, ["written"] = d.Written, ["computed"] = d.Computed,
            }).ToArray()),
        };
    }).ToArray());
}
