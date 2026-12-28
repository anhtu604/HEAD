using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Reports;

namespace Head.App;

/// <summary>Tệp xuất đã dựng xong, chờ người dùng chọn nơi lưu.</summary>
/// <param name="Kind">Loại tệp ghi vào nhật ký (ví dụ "report19", "qualityList").</param>
/// <param name="Rows">Tổng số dòng số liệu (hoặc dòng hồ sơ định danh) ghi vào nhật ký.</param>
/// <param name="Folder">Thư mục lưu lần trước (cài đặt), để hộp thoại mở sẵn ở đó.</param>
/// <param name="Identified">Tệp có dữ liệu định danh (ghi vào nhật ký xuất định danh <see cref="AuditKinds.IdentifiedExport"/>).</param>
/// <param name="TierId">Mã tuyến của phiên lúc khởi chạy lệnh xuất.</param>
/// <param name="TierLabel">Tên ngắn của tuyến lúc khởi chạy lệnh xuất.</param>
internal sealed record ExportFile(
    string Kind, string FileName, byte[] Bytes, int Sheets, int Rows, string? Folder,
    bool Identified = false, string? TierId = null, string? TierLabel = null)
{
    public IReadOnlyList<ExportFile> Additional { get; init; } = [];
}

/// <summary>
/// Màn Báo cáo: <c>analysis.reports</c> trả 19 bảng (bảng 1–12 tình hình dịch, 13–19 chất lượng dữ liệu) theo bộ lọc, kỳ và
/// ngày chốt hiện tại; <c>analysis.exportReport</c> dựng sổ Excel "Báo cáo 19 bảng" như HEAD 1.0 (Head.Export). Bảng chỉ có
/// số tổng hợp và tên địa bàn, nên mọi tuyến đều xem và xuất được.
/// </summary>
internal sealed partial class AnalysisBridge
{
    /// <summary>Khóa cài đặt lưu thư mục người dùng chọn ở lần xuất tệp trước.</summary>
    internal const string ExportFolderKey = "export.folder";

    private static (IReadOnlyList<ReportTable> Tables, int EpiCount, ReportExportInfo Info) ReportData(
        LoadedAnalysis data, AnalysisRequest request, DateOnly today, double createdUtcMs)
    {
        var tier = data.Tier;
        var intake = data.Intake;
        var (records, cutoff, period, selection, areaKeys) = Filter(data, request, today);
        var summary = AnalysisSummary.Compute(
            records, data.Epi, data.Quality, data.State, intake.SecondaryRecords.Count, today, withBench: tier?.Id == TierIds.Commune);
        var vien = TierScope.InstituteVariant(tier, instituteBuild: false);

        // Dân số theo tỉnh của địa bàn (zzPopVal, gồm dân số nhập tay); bảng 12b so sánh 4 Viện chỉ ở tuyến trung ương.
        var population = PopulationFor(data, selection, request.PopulationOverrides).Estimate;
        var instituteRows = tier?.Id == TierIds.Central ? InstituteComparison.Rows(summary.Epi.Provinces) : null;
        var context = EpiReportContext.Create(period, cutoff, vien, intake.Map, population.Value, instituteRows);
        var epi = ReportTables.Epidemic(summary.Epi, context);

        var quality = ReportTables.Quality(summary, intake.Map, ReportTables.RegionsByCommune(intake.RawRecords), ReportState(intake));

        // Số khu vực, cả nước đã lưu của tuyến (analysis.kvpnSet).
        var (kvpn, _) = Kvpn.Build(TierScope.Compare(tier, vien), records.LifeCutoff, request.Kvpn, summary.Bench);
        var info = new ReportExportInfo(
            TierScope.Meta(tier, vien),
            kvpn,
            data.Info.FileName,
            records.LifeCutoff,
            cutoff,
            createdUtcMs,
            FilterRows(data, selection, areaKeys),
            ReportPeriods.PeriodLabel(period, cutoff),
            ReportPeriods.ComparisonLabel(period, cutoff),
            intake.Unmerged.Count);
        return ([.. epi, .. quality], epi.Count, info);
    }

    /// <summary>Giữ ca phụ và số bản ghi đã gỡ khỏi gộp trùng theo quyết định người dùng, cho các bảng và tệp xuất.</summary>
    private static ReportTables.QualityReportState ReportState(IntakeResult intake) => new(intake.KeepSecondary, intake.Unmerged.Count);

    /// <summary>Dòng "Bộ lọc đang áp dụng" của các sổ xuất (<c>un()</c>, trừ kỳ báo cáo và so sánh theo năm).</summary>
    private static IReadOnlyList<(string Label, string Value)> FilterRows(
        LoadedAnalysis data, IReadOnlyDictionary<string, IReadOnlySet<string>> selection, IReadOnlyList<string> areaKeys)
    {
        var choices = FilterLists(data, selection, areaKeys).ToDictionary(
            l => l.Key, l => (IReadOnlyList<FilterChoice>)[.. l.Options.Select(o => new FilterChoice(o.Value, o.Label))], StringComparer.Ordinal);
        return FilterSummary.Rows(choices, selection);
    }

    /// <summary>
    /// Sổ "Danh sách chất lượng dữ liệu" (<c>zzQExport</c>): mọi mục của tab Chất lượng, hoặc chỉ mục <paramref name="onlyItem"/>,
    /// theo bộ lọc, kỳ, ngày chốt hiện tại. Có định danh.
    /// </summary>
    private static ExportFile QualityExport(
        LoadedAnalysis data, AnalysisRequest request, string? onlyItem, DateOnly today, double createdUtcMs, string? folder)
    {
        var tier = data.Tier;
        var vien = TierScope.InstituteVariant(tier, instituteBuild: false);
        var meta = TierScope.Meta(tier, vien);
        var (records, cutoff, period, selection, areaKeys) = Filter(data, request, today);
        var context = QualityContext.Create(records.Cutoff, records.Period, today);
        var all = data.Quality.ListItems(context, data.State);
        IReadOnlyList<QualityListItem> items = onlyItem is null
            ? all
            : [all.FirstOrDefault(i => i.Id == onlyItem) ?? throw new BridgeException("analysis.noItem", "Tệp không có mục này.")];
        var exportItems = items.Select(item =>
        {
            var rows = QualityAggregator.Select(item, records, context, data.State);
            var table = rows.Count > 0 ? data.Quality.Table(item, rows, data.State, data.Details, identified: true) : null;
            return new QualityExportItem(item.Section, item.Label, rows.Count, table);
        }).ToList();
        var info = new QualityExportInfo(
            meta,
            data.Info.FileName,
            records.LifeCutoff,
            cutoff,
            createdUtcMs,
            FilterRows(data, selection, areaKeys),
            ReportPeriods.PeriodLabel(period, cutoff),
            ReportPeriods.ComparisonLabel(period, cutoff));
        var sheets = QualityWorkbook.Sheets(info, exportItems);
        return new ExportFile(
            "qualityList", QualityWorkbook.FileName(createdUtcMs), Export.Xlsx.XlsxWriter.Write(sheets), sheets.Count,
            exportItems.Sum(i => i.Table?.Rows.Count ?? 0), folder, Identified: true, TierId: tier?.Id, TierLabel: meta.ShortLabel);
    }

    /// <summary>Sổ "Danh sách gộp trùng" (<c>exportDedupExcel</c>): các nhóm đã gộp có hồ sơ trong phạm vi lọc. Có định danh.</summary>
    private static ExportFile DedupExport(
        LoadedAnalysis data, AnalysisRequest request, IReadOnlySet<int>? pending, DateOnly today, double createdUtcMs, string? folder)
    {
        var tier = data.Tier;
        var meta = TierScope.Meta(tier, TierScope.InstituteVariant(tier, instituteBuild: false));
        var records = Filter(data, request, today).Records;
        var rows = DedupList.Rows(data.Intake, records.Raw.Select(r => r.Src).ToHashSet(), pending);
        var sheets = DedupWorkbook.Sheets(rows);
        return new ExportFile(
            "dedupList", DedupWorkbook.FileName(createdUtcMs), Export.Xlsx.XlsxWriter.Write(sheets), sheets.Count, rows.Count, folder,
            Identified: true, TierId: tier?.Id, TierLabel: meta.ShortLabel);
    }

    private JsonObject Reports(SessionToken token, LoadedAnalysis data, AnalysisRequest request, DateOnly today)
    {
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        var (tables, epiCount, info) = ReportData(data, request, today, created);
        return new JsonObject
        {
            ["fileName"] = ReportWorkbook.FileName(created),
            ["nd30"] = Nd30Info(token, data.Tier, created),
            ["chartsFile"] = Export.Reports.ChartWorkbook.FileName(
                TierScope.Meta(data.Tier, TierScope.InstituteVariant(data.Tier, instituteBuild: false)).Id, created),
            ["slidesFile"] = Export.Pptx.SlideDeck.FileName(created),
            ["embedFile"] = Export.Embed.EmbedPage.FileName(created),
            ["epiCount"] = epiCount,
            ["filters"] = Array(info.Filters.Select(f => (JsonNode?)new JsonObject { ["label"] = f.Label, ["value"] = f.Value })),
            ["tables"] = Array(tables.Select(t => (JsonNode?)new JsonObject
            {
                ["title"] = t.Title,
                ["headers"] = Array(t.Headers.Select(h => (JsonNode?)h)),
                ["rows"] = Array(t.Rows.Select(r => (JsonNode?)Array(r.Select(c => c.Number is { } n ? (JsonNode?)n : c.Text)))),
            })),
        };
    }

    /// <summary>Các lệnh xuất tệp: lưu qua hộp thoại chọn thư mục của cửa sổ.</summary>
    internal static readonly IReadOnlySet<string> ExportMethods =
        new HashSet<string>(StringComparer.Ordinal)
        {
            "analysis.exportReview", "analysis.exportReport", "analysis.exportQuality", "analysis.exportDedup", "analysis.exportNd30", "analysis.exportCharts",
            "analysis.exportSlides", "analysis.exportEmbed", "analysis.exportDedupDecisions", "analysis.exportTt07",
        };

    /// <summary>
    /// Lệnh xuất tệp (<see cref="ExportMethods"/>), bước 1 trên luồng giao diện: kiểm tra phiên, quyền xuất định danh của tuyến
    /// (lấy từ phiên), tham số và thư mục lưu lần trước. Hàm trả về chạy ở luồng nền và dựng sổ Excel theo đúng bộ lọc, kỳ,
    /// ngày chốt mà màn hình đang hiện.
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

        // Danh sách chất lượng và gộp trùng có định danh: chỉ tuyến được phép (tiers.json allowIdentifiedExports).
        if (method is "analysis.exportQuality" or "analysis.exportDedup" or "analysis.exportDedupDecisions"
            && tier?.Config?.AllowIdentified != true)
        {
            throw new BridgeException("analysis.forbidden", "Tuyến hiện tại không cho phép xuất danh sách có định danh.");
        }

        string? onlyItem = null;
        if (method == "analysis.exportQuality" && p?["item"] is { } itemNode)
        {
            onlyItem = itemNode is JsonValue v && v.TryGetValue<string>(out var s) && s.Length is > 0 and <= 300
                && !s.StartsWith(IssuePrefix, StringComparison.Ordinal)
                && !DataFunnel.IsFunnelId(s)
                ? s
                : throw new BridgeException("invalid_params", "Mục danh sách không hợp lệ.");
        }

        // Báo cáo NĐ30 & Phụ lục 4 TT07: Word hoặc Excel; thể thức sửa được và giữ theo tuyến trong phiên.
        var word = false;
        Nd30Header? header = null;
        Tt07Period? tt07Period = null;
        if (method is "analysis.exportNd30" or "analysis.exportTt07")
        {
            word = p?["format"] is JsonValue fv && fv.TryGetValue<string>(out var format) && format is "docx" or "xlsx"
                ? format == "docx"
                : throw new BridgeException("invalid_params", "Định dạng tệp không hợp lệ.");
            header = method == "analysis.exportNd30" && IsCommune(tier) ? null : Nd30Header.Parse(p?["header"]);
            if (method == "analysis.exportTt07")
            {
                tt07Period = ParseTt07Period(p?["tt07Period"]);
            }
        }

        // Biểu đồ Excel: tùy chọn only lọc đúng 1 biểu đồ (22 mã), 1 bản đồ (mapSvg / qmapSvg) hoặc 1 trong 3 thẻ chế độ "Trong kỳ".
        string? onlyChart = null;
        if (method == "analysis.exportCharts" && p?["only"] is { } onlyNode)
        {
            onlyChart = onlyNode is JsonValue ov && ov.TryGetValue<string>(out var onlyId)
                && (EpiCharts.ValidExportIds.Contains(onlyId) || EpiCharts.PeriodCardIds.Contains(onlyId) || onlyId == EpiCharts.MovementId
                    || (onlyId == "cascade" && ShowsHivCascade(tier)))
                ? onlyId
                : throw new BridgeException("invalid_params", "Mã biểu đồ không hợp lệ.");
        }

        // Biểu đồ Excel, trình chiếu: ảnh hai bản đồ do giao diện vẽ, gửi kèm khi bản đồ có số liệu.
        MapPicture? epiPicture = null, qualityPicture = null;
        if (method is "analysis.exportCharts" or "analysis.exportSlides")
        {
            epiPicture = MapPicture.Parse(p?["maps"]?["epi"]);
            qualityPicture = MapPicture.Parse(p?["maps"]?["quality"]);
        }

        if (method == "analysis.exportCharts"
            && ((onlyChart == EpiCharts.EpiMapId && epiPicture is null)
                || (onlyChart == EpiCharts.QualityMapId && qualityPicture is null)))
        {
            throw new BridgeException("invalid_params", "Thiếu ảnh bản đồ để xuất.");
        }

        // Danh sách gộp trùng: các dòng đang chọn gỡ trong khung rà soát, chưa áp dụng.
        var pending = method == "analysis.exportDedup" ? ParsePending(p) : null;

        // Trang HTML nhúng: tiêu đề và bốn phần người dùng chọn.
        var embed = method == "analysis.exportEmbed" ? ParseEmbed(p) : default;

        var token = scope.Capture();
        var db = scope.Database(token);

        var tt07Options = Tt07Options.Default;
        if (method == "analysis.exportTt07")
        {
            var savedTt07 = ReadTt07Options(db, tier);
            tt07Options = p?["options"] is { } optNode ? ParseTt07OptionsStrict(optNode, savedTt07) : savedTt07;
        }

        // Thể thức gửi kèm được giữ cho lần sau; không gửi thì dùng thể thức đã giữ (như HEAD 1.0).
        if (header is not null)
        {
            SaveHeader(token, tier, header);
        }
        else if ((method == "analysis.exportNd30" && !IsCommune(tier)) || method == "analysis.exportTt07")
        {
            header = SavedHeader(token, tier);
        }

        var phcr = ReadPhcr(db);
        var request = AnalysisRequest.Parse(p) with
        {
            Kvpn = ReadKvpn(db, tier),
            PopulationOverrides = ReadPopulationOverrides(db),
            Estimates = ReadPlhiv(db),
        };
        var cascade = method == "analysis.exportNd30" && !IsCommune(tier) ? Cascade95?.Invoke(token, db, tier) : null;
        var today = Today();
        var folder = ReadFolder(db.Settings.Get(ExportFolderKey));
        var load = Loader(db, token, tier, today, stage => Progress?.Invoke("hivinfo", stage));
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        return (token, () =>
        {
            var data = load();
            ExportFile file;
            switch (method)
            {
                case "analysis.exportReview":
                    return ReviewExport(data, request, phcr, today, p, folder);
                case "analysis.exportQuality":
                    file = QualityExport(data, request, onlyItem, today, created, folder);
                    break;
                case "analysis.exportDedup":
                    file = DedupExport(data, request, pending, today, created, folder);
                    break;
                case "analysis.exportDedupDecisions":
                    file = DedupDecisionsExport(data, today, folder);
                    break;
                case "analysis.exportNd30":
                    file = Nd30Export(data, request, phcr, word, header, today, created, folder, cascade);
                    break;
                case "analysis.exportTt07":
                    file = Tt07ExportFile(data, request, tt07Period, tt07Options, word, header, today, created, folder);
                    break;
                case "analysis.exportCharts":
                    file = ChartsExport(data, request, phcr, onlyChart, epiPicture, qualityPicture, today, created, folder);
                    break;
                case "analysis.exportSlides":
                    file = SlidesExport(data, request, epiPicture, today, created, folder);
                    break;
                case "analysis.exportEmbed":
                    file = EmbedExport(data, request, embed.Title, embed.Options, today, created, folder);
                    break;
                default:
                    var (tables, _, info) = ReportData(data, request, today, created);
                    var sheets = ReportWorkbook.Sheets(info, tables);
                    file = new ExportFile(
                        "report19", ReportWorkbook.FileName(created), Export.Xlsx.XlsxWriter.Write(sheets), sheets.Count,
                        tables.Sum(t => t.Rows.Count), folder);
                    break;
            }

            scope.EnsureValid(token);
            return data.Stamp == RawStamp ? MarkOriginal(file) : file;
        });
    }

    /// <summary>Ghi nhật ký và nhớ thư mục sau khi lưu xong (trên luồng giao diện). Nhật ký không ghi đường dẫn.</summary>
    public void Exported(ExportFile file, string folder, string savedName) =>
        Exported(scope.Capture(), file, folder, savedName);

    /// <summary>Ghi nhật ký xuất gắn với <paramref name="token"/> của phiên đã khởi chạy lệnh xuất; lệch thế hệ thì ném <c>locked</c>.</summary>
    public void Exported(SessionToken token, ExportFile file, string folder, string savedName)
    {
        var db = scope.Database(token);
        var now = time.GetUtcNow();
        db.Settings.Set(ExportFolderKey, JsonValue.Create(folder).ToJsonString(), now);
        if (file.Identified)
        {
            // Đúng 1 dòng nhật ký xuất định danh (5 trường: thời điểm ở cột at; tuyến, tài khoản, loại tệp, số dòng).
            // Không ghi nội dung hồ sơ, không ghi đường dẫn đầy đủ. Không chặn thao tác.
            var detail = new JsonObject
            {
                ["tier"] = file.TierId ?? "",
                ["tierLabel"] = file.TierLabel ?? "",
                ["account"] = scope.UserName,
                ["type"] = file.Kind,
                ["rows"] = file.Rows,
            };
            db.Audit.Append(AuditKinds.IdentifiedExport, detail.ToJsonString(), now);
        }
        else
        {
            var detail = new JsonObject { ["type"] = file.Kind, ["file"] = savedName, ["sheets"] = file.Sheets, ["rows"] = file.Rows };
            db.Audit.Append(AuditKinds.Export, detail.ToJsonString(), now);
        }

    }

    internal static string? ReadFolder(string? stored)
    {
        try
        {
            return stored is null ? null : JsonNode.Parse(stored) is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
        }
        catch (System.Text.Json.JsonException)
        {
            return null;
        }
    }
}
