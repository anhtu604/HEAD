using System.Text.Json.Nodes;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Issues;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Pptx;
using Head.Export.Reports;

namespace Head.App;

/// <summary>
/// Ảnh bản đồ do giao diện vẽ (SVG sang PNG) gửi kèm lệnh xuất biểu đồ: chỉ số đang chọn, ảnh, tỷ lệ cao/rộng. Từ 2.0.3 (D10)
/// thêm lớp đang vẽ (<c>province</c> thì bảng của trang theo Tỉnh/TP) và tầng đang xem ("Toàn quốc › Tỉnh X", tuyến Trung ương,
/// Viện); thiếu hai trường thì như trước (bảng theo xã, không ghi tầng).
/// </summary>
internal sealed record MapPicture(string Metric, byte[] Png, double Ratio, bool ProvinceLayer = false, string? Path = null)
{
    /// <summary>Tầng đang xem: tối đa 300 ký tự, không có ký tự điều khiển.</summary>
    private const int MaxPath = 300;

    /// <summary>Ảnh tối đa 8 MB (bản đồ 1040 × 720 nhân 2 thường dưới 1 MB).</summary>
    private const int MaxBytes = 8 * 1024 * 1024;

    private static readonly byte[] Signature = [137, 80, 78, 71, 13, 10, 26, 10];

    /// <summary>Đọc <c>{ metric, png (base64), ratio }</c>; null khi không gửi.</summary>
    public static MapPicture? Parse(JsonNode? p)
    {
        if (p is null)
        {
            return null;
        }

        if (p is not JsonObject o
            || o["metric"] is not JsonValue mv || !mv.TryGetValue<string>(out var metric) || metric.Length is 0 or > 40
            || o["png"] is not JsonValue pv || !pv.TryGetValue<string>(out var base64) || base64.Length > MaxBytes / 3 * 4 + 4
            || o["ratio"] is not JsonValue rv || !rv.TryGetValue<double>(out var ratio) || !double.IsFinite(ratio) || ratio is < 0.05 or > 20)
        {
            throw new BridgeException("invalid_params", "Ảnh bản đồ không hợp lệ.");
        }

        byte[] png;
        try
        {
            png = Convert.FromBase64String(base64);
        }
        catch (FormatException)
        {
            throw new BridgeException("invalid_params", "Ảnh bản đồ không hợp lệ.");
        }

        var province = o["layer"] switch
        {
            null => false,
            JsonValue lv when lv.TryGetValue<string>(out var l) && l is "province" or "commune" => l == "province",
            _ => throw new BridgeException("invalid_params", "Lớp bản đồ không hợp lệ."),
        };
        var path = o["path"] switch
        {
            null => null,
            JsonValue tv when tv.TryGetValue<string>(out var t) && t.Length is > 0 and <= MaxPath && !t.Any(char.IsControl) => t,
            _ => throw new BridgeException("invalid_params", "Tầng bản đồ không hợp lệ."),
        };

        return png.Length > Signature.Length && png.AsSpan(0, Signature.Length).SequenceEqual(Signature)
            ? new MapPicture(metric, png, ratio, province, path)
            : throw new BridgeException("invalid_params", "Ảnh bản đồ không phải tệp PNG.");
    }
}

/// <summary>
/// Tệp Excel biểu đồ HEAD_BieuDo (<c>chartExcelExport</c> của HEAD 1.0): các biểu đồ của Tình hình dịch và cascade XNNM
/// (<see cref="EpiCharts"/>), thêm hai bản đồ theo xã khi giao diện gửi ảnh. Chỉ có số tổng hợp và tên địa bàn.
/// </summary>
internal sealed partial class AnalysisBridge
{
    private const string EpiMapHeading = "Bản đồ chỉ số HIV theo xã/phường";
    private const string EpiProvinceMapHeading = "Bản đồ chỉ số HIV theo tỉnh/thành phố";
    private const string QualityMapHeading = "Bản đồ cảnh báo chất lượng dữ liệu";

    /// <summary>Số liệu biểu đồ theo bộ lọc, kỳ, ngày chốt hiện tại (như <c>mn()</c> và <c>ri</c>).</summary>
    private static (ChartInputs Input, FilteredRecords Records, DateOnly? Cutoff, ReportPeriod Period,
        IReadOnlyDictionary<string, IReadOnlySet<string>> Selection, IReadOnlyList<string> AreaKeys) ChartData(
        LoadedAnalysis data, AnalysisRequest request, DateOnly today)
    {
        var (records, cutoff, period, selection, areaKeys) = Filter(data, request, today);
        var summary = AnalysisSummary.Compute(
            records, data.Epi, data.Quality, data.State, data.Intake.SecondaryRecords.Count, today, withBench: IsCommune(data.Tier));
        var input = ChartInputsFor(data, request, records, cutoff, period, selection, summary);
        return (input, records, cutoff, period, selection, areaKeys);
    }

    /// <summary>Đầu vào biểu đồ từ hồ sơ đã lọc và số tổng hợp; số khu vực, cả nước là số đã lưu của tuyến (<see cref="AnalysisRequest.Kvpn"/>).</summary>
    private static ChartInputs ChartInputsFor(
        LoadedAnalysis data, AnalysisRequest request, FilteredRecords records, DateOnly? cutoff, ReportPeriod period,
        IReadOnlyDictionary<string, IReadOnlySet<string>> selection, AnalysisSummary summary)
    {
        var tier = data.Tier;
        var intake = data.Intake;
        var vien = TierScope.InstituteVariant(tier, instituteBuild: false);
        var population = PopulationFor(data, selection, request.PopulationOverrides).Estimate;
        var instituteRows = tier?.Id == TierIds.Central ? InstituteComparison.Rows(summary.Epi.Provinces) : null;
        var context = EpiReportContext.Create(period, cutoff, vien, intake.Map, population.Value, instituteRows);
        var compare = TierScope.Compare(tier, vien);
        var (kvpn, _) = Kvpn.Build(compare, records.LifeCutoff, request.Kvpn, summary.Bench);
        return new ChartInputs(summary.Epi, summary.Bench, records, tier, vien, compare, kvpn, context, intake.Map);
    }

    /// <summary>
    /// Trang bản đồ (<c>chartExcelMap</c>, <c>chartExcelRememberMap</c>): tiêu đề "thẻ — chỉ số", dòng trạng thái của bản đồ,
    /// bảng số theo xã trong bộ lọc địa bàn, ảnh do giao diện vẽ.
    /// </summary>
    private static ChartSheet? MapSheet(
        MapResult? map, MapPicture? picture, bool quality, DateOnly today, FilteredRecords? records = null, PhcrSettings? phcr = null)
    {
        if (map is null || picture is null)
        {
            return null;
        }

        var a = map.Assignment;
        var units = map.Layout.Units;
        var date = map.Latest ?? today;
        string label;

        // Lớp tỉnh (D10): bảng theo Tỉnh/TP như bản đồ đang xem. Chế độ PHCR luôn theo xã.
        var byProvince = picture.ProvinceLayer && picture.Metric != "phcr" ? map.ProvinceLayer : null;
        var headers = byProvince is null ? new JsonArray("Tỉnh/TP", "Xã/Phường") : new JsonArray("Tỉnh/TP");
        var rows = new JsonArray();
        string note;
        bool percent;
        if (quality)
        {
            var field = CommuneMap.QualityFields.FirstOrDefault(f => f.Id == picture.Metric)
                ?? throw new BridgeException("invalid_params", "Chỉ số bản đồ không hợp lệ.");
            label = field.Label;
            percent = true;
            headers.Add("Tỷ lệ");
            headers.Add("Hồ sơ có vấn đề");
            headers.Add("Mẫu số");
            static JsonArray Row(string province, string? commune, MapQualityValue? v)
            {
                var value = v?.Percent is { } x && double.IsFinite(x) ? x / 100 : (double?)null;
                var row = new JsonArray(province);
                if (commune is not null)
                {
                    row.Add(commune);
                }

                row.Add(value);
                row.Add(value is null ? null : v!.Value.Bad);
                row.Add(v?.Denominator ?? 0);
                return row;
            }

            if (byProvince is { Quality: { } pq })
            {
                var values = pq[field.Id];
                for (var p = 0; p < byProvince.Provinces.Count; p++)
                {
                    if (byProvince.InFilter[p])
                    {
                        rows.Add(Row(byProvince.Provinces[p].Name, null, values[p]));
                    }
                }
            }
            else
            {
                var values = map.Quality![field.Id];
                for (var i = 0; i < units.Count; i++)
                {
                    if (a.InFilter[i])
                    {
                        rows.Add(Row(units[i].Province.Name, units[i].Commune.Name, values[i]));
                    }
                }
            }

            note = $"Tính trên dữ liệu thô còn sống theo Bộ lọc chung, ngày chốt {Kvpn.DateLabel(date)}. Màu phản ánh tỷ lệ của chỉ số đã chọn; "
                + "không phải kết luận chất lượng chung. Không khôi phục được lịch sử trạng thái cư trú/điều trị.";
        }
        else if (picture.Metric == "phcr")
        {
            if (records is null || phcr is null)
            {
                throw new BridgeException("invalid_params", "Thiếu dữ liệu PHCR cho bản đồ cảnh báo dịch.");
            }

            var phcrCutoff = records.Cutoff ?? map.Latest ?? today;
            var phcrResult = Phcr.EvaluateMap(
                a, records.Analysis, phcrCutoff, phcr, Phcr.DefaultEvalMonth(phcrCutoff, records.Deduped, today));
            label = "Cảnh báo dịch";
            percent = false;
            headers = new JsonArray("Tỉnh", "Xã", "A", "B", "C", "μ", "σ", "Ngưỡng", "X", "X−μ", "Ca tháng T", "Tiêu chí đạt");
            static double? Round2(double v) => double.IsFinite(v) ? Math.Round(v * 100.0, MidpointRounding.AwayFromZero) / 100.0 : null;
            for (var i = 0; i < units.Count; i++)
            {
                if (a.InFilter[i])
                {
                    var st = phcrResult.Communes[i].Counts;
                    rows.Add(new JsonArray(
                        units[i].Province.Name,
                        units[i].Commune.Name,
                        st.A,
                        st.B,
                        st.C,
                        st.HasSufficientBaseline ? Round2(st.Mean) : null,
                        st.HasSufficientBaseline ? Round2(st.Sd) : null,
                        st.HasSufficientBaseline ? Round2(st.Threshold) : null,
                        st.X,
                        st.HasSufficientBaseline ? Round2(st.Excess) : null,
                        st.MonthT,
                        st.CriteriaStatus));
                }
            }

            var provinces = units.Select(u => u.Province.Name).Distinct(StringComparer.Ordinal).Count();
            var inFilter = a.InFilter.Count(f => f);
            note = $"Tính tại {Kvpn.DateLabel(date)}. Đang hiển thị {provinces} Tỉnh/TP, {EpiCharts.W(inFilter)}/{EpiCharts.W(units.Count)} xã/phường trong bộ lọc."
                + $" Cảnh báo PHCR ({Phcr.ProvinceSuggestionLabel}, tháng T = {phcrResult.Windows.T.Vi}, {phcrResult.SdLabel}, X > μ + {Phcr.FormatExcess(phcrResult.ExcessOverMean)}): "
                + $"{EpiCharts.W(phcrResult.Red)} xã Đỏ, {EpiCharts.W(phcrResult.Yellow)} xã Vàng."
                + (!phcrResult.HasSufficientBaseline ? $" {phcrResult.InsufficientBaselineMessage}." : "")
                + (a.Unmatched > 0 ? $" {EpiCharts.W(a.Unmatched)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định/khác tên)." : "");
        }
        else
        {
            var metric = CommuneMap.Metrics.FirstOrDefault(m => m.Id == picture.Metric)
                ?? throw new BridgeException("invalid_params", "Chỉ số bản đồ không hợp lệ.");
            label = metric.Label;
            percent = metric.Kind == MapValueKind.Percent;
            headers.Add(metric.Label);
            double? Value(double? v) => v is { } x && double.IsFinite(x) ? (percent ? x / 100 : x) : null;
            if (byProvince is { Metrics: { } pm })
            {
                var values = pm[metric.Id];
                for (var p = 0; p < byProvince.Provinces.Count; p++)
                {
                    if (byProvince.InFilter[p])
                    {
                        rows.Add(new JsonArray(byProvince.Provinces[p].Name, Value(values[p])));
                    }
                }
            }
            else
            {
                var values = map.Metrics![metric.Id];
                for (var i = 0; i < units.Count; i++)
                {
                    if (a.InFilter[i])
                    {
                        rows.Add(new JsonArray(units[i].Province.Name, units[i].Commune.Name, Value(values[i])));
                    }
                }
            }

            var provinces = units.Select(u => u.Province.Name).Distinct(StringComparer.Ordinal).Count();
            var inFilter = a.InFilter.Count(f => f);
            note = $"Tính tại {Kvpn.DateLabel(date)}. Đang hiển thị {provinces} Tỉnh/TP, {EpiCharts.W(inFilter)}/{EpiCharts.W(units.Count)} xã/phường trong bộ lọc."
                + (a.Unmatched > 0 ? $" {EpiCharts.W(a.Unmatched)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định/khác tên)." : "");
        }

        if (byProvince is not null)
        {
            note += $" Bảng theo Tỉnh/TP ({EpiCharts.W(byProvince.InFilter.Count(f => f))} Tỉnh/TP), tính theo Tỉnh/TP của hồ sơ"
                + (byProvince.Unknown > 0 ? $"; {EpiCharts.W(byProvince.Unknown)} hồ sơ chưa xác định được Tỉnh/TP." : ".");
        }

        if (picture.Path is { } at)
        {
            note = $"Tầng: {at}. " + note;
        }

        var spec = new JsonObject
        {
            ["title"] = (quality ? QualityMapHeading : byProvince is null ? EpiMapHeading : EpiProvinceMapHeading) + " — " + label,
            ["tab"] = quality ? EpiCharts.QualityTab : EpiCharts.EpiTab,
            ["note"] = note,
            ["table"] = new JsonObject
            {
                ["headers"] = headers,
                ["rows"] = rows,
                ["percentages"] = percent ? new JsonArray(byProvince is null ? 2 : 1) : new JsonArray(),
            },
        };
        return new ChartSheet(spec, new ChartImage(picture.Png, picture.Ratio));
    }

    /// <summary>
    /// Gom tối đa 5 lát cho biểu đồ vành khuyên khi một nguồn có hơn 5 nhóm (cùng quy tắc với web: giữ <c>maxKnown - 1</c>
    /// nhóm lớn nhất khác "Khác", gộp "Khác" sẵn có cùng phần dư thành 1 lát "Khác", "Không rõ" luôn đứng cuối).
    /// </summary>
    private static IReadOnlyList<(string Label, int Count)> DoughnutSlices(IReadOnlyList<(string Label, int Count)> groups)
    {
        static bool IsUnknown(string label) => string.Equals(label.Trim(), "Không rõ", StringComparison.OrdinalIgnoreCase);
        static bool IsOther(string label) => string.Equals(label.Trim(), "Khác", StringComparison.OrdinalIgnoreCase);

        var unknown = 0;
        var unknownLabel = "Không rõ";
        var known = new List<(string Label, int Count)>();
        foreach (var (label, count) in groups)
        {
            if (count <= 0)
            {
                continue;
            }

            if (IsUnknown(label))
            {
                if (unknown == 0)
                {
                    unknownLabel = label.Trim();
                }

                unknown += count;
            }
            else
            {
                known.Add((label, count));
            }
        }

        var maxKnown = unknown > 0 ? 4 : 5;
        if (known.Count <= maxKnown)
        {
            if (unknown > 0)
            {
                known.Add((unknownLabel, unknown));
            }

            return known;
        }

        var nonOther = known.Where(g => !IsOther(g.Label)).ToList();
        var otherSum = known.Where(g => IsOther(g.Label)).Sum(g => g.Count)
            + nonOther.Skip(maxKnown - 1).Sum(g => g.Count);
        var result = nonOther.Take(maxKnown - 1).ToList();
        if (otherSum > 0)
        {
            result.Add(("Khác", otherSum));
        }

        if (unknown > 0)
        {
            result.Add((unknownLabel, unknown));
        }

        return result;
    }

    /// <summary>Bảng màu từng lát khớp giao diện sáng cho biểu đồ vành khuyên Excel (không gán màu xám cho nhóm khác "Không rõ").</summary>
    private static JsonArray DoughnutColors(string id, IReadOnlyList<(string Label, int Count)> slices)
    {
        static bool IsUnknown(string label) => string.Equals(label.Trim(), "Không rõ", StringComparison.OrdinalIgnoreCase);
        var sexFallbacks = new[] { "#bb4d00", "#29434e" };
        var routeFallbacks = new[] { "#29434e", "#005eaa", "#88c3ea", "#bb4d00" };
        var used = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var explicitColors = new string?[slices.Count];

        for (var i = 0; i < slices.Count; i++)
        {
            var label = slices[i].Label;
            if (IsUnknown(label))
            {
                explicitColors[i] = "#c9d3dc";
                continue;
            }

            var mapped = id == EpiCharts.NewSexPeriodId
                ? label switch
                {
                    "Nam" => "#005eaa",
                    "Nữ" => "#88c3ea",
                    _ => null,
                }
                : label switch
                {
                    "Tình dục" => "#005eaa",
                    "Đường máu" => "#88c3ea",
                    "Mẹ truyền sang con" => "#bb4d00",
                    _ => null,
                };
            if (mapped is not null)
            {
                explicitColors[i] = mapped;
                used.Add(mapped);
            }
        }

        var fallbacks = id == EpiCharts.NewSexPeriodId ? sexFallbacks : routeFallbacks;
        var colors = new JsonArray();
        var fallbackIndex = 0;
        for (var i = 0; i < slices.Count; i++)
        {
            if (explicitColors[i] is { } mapped)
            {
                colors.Add(mapped);
                continue;
            }

            var pick = fallbacks.FirstOrDefault(c => !used.Contains(c)) ?? fallbacks[fallbackIndex++ % fallbacks.Length];
            used.Add(pick);
            colors.Add(pick);
        }

        return colors;
    }

    /// <summary>
    /// Trang riêng cho 3 thẻ "Ca mới phát hiện" ở chế độ "Trong kỳ" (<c>newSexPeriod</c>, <c>newAgePeriod</c>,
    /// <c>newRoutePeriod</c>): bảng gồm Nhóm, Số ca, Tỷ lệ % và dòng Tổng; biểu đồ vẽ phần nhóm (không vẽ dòng Tổng),
    /// dùng vành khuyên cho Giới tính, Đường lây và cột đứng cho Nhóm tuổi.
    /// </summary>
    private static ChartSheet PeriodCardSheet(
        string id, EpiAggregate epi, ReportPeriod period, DateOnly? cutoff, TierMeta meta,
        IReadOnlyList<(string Label, string Value)> filterRows)
    {
        var (title, groups, type) = id switch
        {
            EpiCharts.NewSexPeriodId => ("Ca mới phát hiện trong kỳ — Giới tính", epi.OrderedPeriodSex(), "doughnut"),
            EpiCharts.NewAgePeriodId => ("Ca mới phát hiện trong kỳ — Nhóm tuổi", epi.OrderedPeriodAge(), "bar"),
            EpiCharts.NewRoutePeriodId => ("Ca mới phát hiện trong kỳ — Đường lây", epi.OrderedPeriodRoute(), "doughnut"),
            _ => throw new BridgeException("invalid_params", "Mã biểu đồ không hợp lệ."),
        };

        var filterText = filterRows.Count > 0
            ? string.Join("; ", filterRows.Select(f => $"{f.Label}: {f.Value}"))
            : "Không lọc thêm";
        var note = $"Kỳ báo cáo: {ReportPeriods.PeriodLabel(period, cutoff)} · Ngày chốt: {Kvpn.DateLabel(cutoff)} · Tuyến/địa bàn: {meta.FullLabel} · Bộ lọc: {filterText}"
            + (id == EpiCharts.NewRoutePeriodId
                ? " · Ghi chú: Màn hình chỉ hiện 5 nhóm đầu; bảng này xuất đủ các nhóm. Biểu đồ vành khuyên giới hạn tối đa 5 lát (từ nhóm thứ 6 gộp vào \"Khác\", \"Không rõ\" đứng cuối)."
                : "");

        var rows = new JsonArray();
        foreach (var (label, count) in groups)
        {
            rows.Add(new JsonArray(label, (double)count, epi.PeriodNew > 0 ? (double)count / epi.PeriodNew : 0.0));
        }

        rows.Add(new JsonArray("Tổng", (double)epi.PeriodNew, epi.PeriodNew > 0 ? 1.0 : 0.0));

        var isDoughnut = type == "doughnut";
        var plotStart = 0;
        var plotSlices = groups;
        if (isDoughnut && groups.Count > 5)
        {
            plotSlices = DoughnutSlices(groups);
            rows.Add(new JsonArray());
            rows.Add(new JsonArray("Nhóm biểu đồ (tối đa 5 lát)", "Số ca", "Tỷ lệ %"));
            plotStart = rows.Count;
            foreach (var (label, count) in plotSlices)
            {
                rows.Add(new JsonArray(label, (double)count, epi.PeriodNew > 0 ? (double)count / epi.PeriodNew : 0.0));
            }
        }

        JsonArray series;
        if (plotSlices.Count > 0)
        {
            var s = new JsonObject
            {
                ["name"] = "Số ca",
                ["data"] = new JsonArray([.. plotSlices.Select(g => (JsonNode?)(double)g.Count)]),
            };
            if (isDoughnut)
            {
                s["colors"] = DoughnutColors(id, plotSlices);
            }
            else
            {
                s["color"] = "#005eaa";
            }

            series = new JsonArray(s);
        }
        else
        {
            series = new JsonArray();
        }

        var spec = new JsonObject
        {
            ["id"] = id,
            ["type"] = type,
            ["title"] = title,
            ["tab"] = EpiCharts.EpiTab,
            ["note"] = note,
            ["yTitle"] = "Số ca",
            ["plotRows"] = plotSlices.Count,
            ["series"] = series,
            ["table"] = new JsonObject
            {
                ["headers"] = new JsonArray("Nhóm", "Số ca", "Tỷ lệ %"),
                ["rows"] = rows,
                ["percentages"] = new JsonArray(2),
            },
        };
        if (plotStart > 0)
        {
            spec["plotStart"] = plotStart;
        }

        return new ChartSheet(spec);
    }

    /// <summary>Tệp Excel biểu đồ của tuyến hiện tại (toàn bộ hoặc lọc đúng 1 biểu đồ/bản đồ/thẻ trong kỳ qua <paramref name="only"/>).</summary>
    private static ExportFile ChartsExport(
        LoadedAnalysis data, AnalysisRequest request, PhcrSettings phcr, string? only, MapPicture? epiPicture, MapPicture? qualityPicture,
        DateOnly today, double createdUtcMs, string? folder)
    {
        var (input, records, cutoff, period, selection, areaKeys) = ChartData(data, request, today);
        var vien = TierScope.InstituteVariant(data.Tier, instituteBuild: false);
        var meta = TierScope.Meta(data.Tier, vien);
        var filterRows = FilterRows(data, selection, areaKeys);

        List<ChartSheet> sheets;
        if (only == "cascade")
        {
            var key = PopulationFor(data, selection, null).Estimate.Key;
            var (_, choice) = PlhivFor(request.Estimates, key, (cutoff ?? today).Year);
            sheets = [CascadeSheet(HivCascade(data, records, cutoff ?? today, choice.Number), choice)];
        }
        else if (only == EpiCharts.MovementId)
        {
            sheets = [MovementSheet(Movement(data.Tier, input.Analysis, period, cutoff), period, cutoff)];
        }
        else if (only is not null && EpiCharts.PeriodCardIds.Contains(only))
        {
            sheets = [PeriodCardSheet(only, input.Analysis, period, cutoff, meta, filterRows)];
        }
        else
        {
            sheets = EpiCharts.ExcelSpecs(input, only, monthly: true).Select(s => new ChartSheet(s)).ToList();

            var deduped = data.Intake.DedupedRecords;

            // Tập tỉnh như HEAD 1.0 (chỉ tỉnh có hồ sơ, xem DrawsAllProvinces); bảng theo lớp đang xem (D10).
            var epiMap = only is null or EpiCharts.EpiMapId && epiPicture is not null
                ? MapSheet(
                    CommuneMap.Epidemic(records, selection, deduped, CommuneShapes.Default, CommuneLookup.Default, today),
                    epiPicture, false, today, records, phcr)
                : null;
            var qualityMap = only is null or EpiCharts.QualityMapId && qualityPicture is not null
                ? MapSheet(
                    CommuneMap.Quality(records, selection, deduped, CommuneShapes.Default, CommuneLookup.Default, data.Quality, data.State),
                    qualityPicture, true, today)
                : null;
            if (qualityMap is not null)
            {
                var at = sheets.FindIndex(s => s.Spec["tab"]?.GetValue<string>() == EpiCharts.QualityTab);
                sheets.Insert(at < 0 ? sheets.Count : at, qualityMap);
            }

            if (epiMap is not null)
            {
                sheets.Insert(0, epiMap);
            }
        }

        if (sheets.Count == 0)
        {
            throw new BridgeException(
                "invalid_params",
                only is EpiCharts.EpiMapId or EpiCharts.QualityMapId
                    ? "Không có bản đồ để xuất."
                    : "Không có biểu đồ để xuất.");
        }

        // Dòng bộ lọc như chartExcelExport: tuyến, các bộ lọc đang áp dụng, kỳ báo cáo, so sánh theo năm, ngày chốt dữ liệu.
        var filters = new List<IReadOnlyList<string>> { new[] { "Tuyến / Địa bàn", meta.FullLabel } };
        filters.AddRange(filterRows.Select(f => (IReadOnlyList<string>)[f.Label, f.Value]));
        filters.Add(["Kỳ báo cáo", ReportPeriods.PeriodLabel(period, cutoff)]);
        filters.Add(["So sánh theo năm", ChartText.PeriodText(ReportPeriods.ComparisonLabel(period, cutoff), input.Context.Years, cutoff)]);
        filters.Add(["Ngày chốt dữ liệu", Kvpn.DateLabel(cutoff)]);

        filters.Add(["Tỷ lệ nhiễm HIV/100.000 dân", Population.RatePer100k(input.Analysis.Alive, input.Context.Population)]);

        var bytes = ChartWorkbook.Write(sheets, filters, Kvpn.DateLabel(records.LifeCutoff), ChartWorkbook.ExportedAt(createdUtcMs));
        return new ExportFile("charts", ChartWorkbook.FileName(meta.Id, createdUtcMs), bytes, sheets.Count + 1, sheets.Count, folder);
    }

    /// <summary>
    /// Tệp trình chiếu Trinh_chieu_HIV (hàm <c>ua</c> của HEAD 1.0): bìa, Tổng quan (8 thẻ KPI), bản đồ chỉ số theo xã khi giao
    /// diện gửi ảnh, mỗi biểu đồ có số liệu một slide. Chỉ có số tổng hợp và tên địa bàn.
    /// </summary>
    private static ExportFile SlidesExport(
        LoadedAnalysis data, AnalysisRequest request, MapPicture? epiPicture, DateOnly today, double createdUtcMs, string? folder)
    {
        var (input, records, cutoff, _, selection, areaKeys) = ChartData(data, request, today);
        var vien = TierScope.InstituteVariant(data.Tier, instituteBuild: false);
        var meta = TierScope.Meta(data.Tier, vien);
        var epi = input.Analysis;
        var kpi = Kpi.From(epi);

        var rate = Population.RatePer100k(epi.Alive, input.Context.Population);
        DeckMap? map = null;
        if (epiPicture is not null)
        {
            var label = epiPicture.Metric == "phcr"
                ? "Cảnh báo dịch (PHCR)"
                : (CommuneMap.Metrics.FirstOrDefault(m => m.Id == epiPicture.Metric)
                    ?? throw new BridgeException("invalid_params", "Chỉ số bản đồ không hợp lệ.")).Label;
            map = new DeckMap(label, epiPicture.Png, epiPicture.Ratio);
        }

        var version = BridgeHost.AppVersion;
        var deck = new DeckInput(
            meta.FullLabel,
            meta.ShortLabel,
            [.. FilterRows(data, selection, areaKeys).Select(f => (f.Label, f.Value))],
            Kvpn.DateLabel(records.LifeCutoff),
            Kvpn.DateLabel(cutoff),
            version.IndexOf('+', StringComparison.Ordinal) is var plus and >= 0 ? version[..plus] : version,
            Kvpn.DateLabel(today),
            new DeckKpi(kpi.Total, kpi.Alive, kpi.Dead, kpi.Ratio, kpi.ArtPercent, rate, kpi.Communes, kpi.Dedup.Total),
            kpi.Notes() + (data.Stamp == RawStamp ? " · " + RawNote : ""),
            map,
            [.. EpiCharts.Slides(input, monthly: true).Select(s => new DeckSlide(s.Title, s.Warn, s.Spec))]);
        var bytes = SlideDeck.Write(deck, createdUtcMs);
        var slides = 2 + (map is null ? 0 : 1) + deck.Slides.Count;
        return new ExportFile("slides", SlideDeck.FileName(createdUtcMs), bytes, slides, deck.Slides.Count, folder);
    }
}
