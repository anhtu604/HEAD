using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Reports;

namespace Head.App;

/// <summary>Tệp xuất đã dựng xong, chờ người dùng chọn nơi lưu.</summary>
/// <param name="Kind">Loại tệp ghi vào nhật ký (ví dụ "report19").</param>
/// <param name="Rows">Tổng số dòng số liệu của các bảng, ghi vào nhật ký.</param>
/// <param name="Folder">Thư mục lưu lần trước (cài đặt), để hộp thoại mở sẵn ở đó.</param>
internal sealed record ExportFile(string Kind, string FileName, byte[] Bytes, int Sheets, int Rows, string? Folder);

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

        // Dân số theo tỉnh của địa bàn (zzPopVal, chưa có dân số nhập tay); bảng 12b so sánh 4 Viện chỉ ở tuyến trung ương.
        var population = Population.Estimate(Population.Provinces(selection.GetValueOrDefault(FilterKeys.Province), data.Scoped));
        var instituteRows = tier?.Id == TierIds.Central ? InstituteComparison.Rows(summary.Epi.Provinces) : null;
        var context = EpiReportContext.Create(period, cutoff, vien, intake.Map, population.Value, instituteRows);
        var epi = ReportTables.Epidemic(summary.Epi, context);

        // Chưa có lựa chọn giữ ca phụ và quyết định gỡ gộp trùng ở HEAD 2.0: dùng mặc định của HEAD 1.0.
        var quality = ReportTables.Quality(
            summary, intake.Map, ReportTables.RegionsByCommune(intake.RawRecords), new ReportTables.QualityReportState(false, 0));

        // Số tham chiếu KVPN, cả nước chưa có ô nhập ở HEAD 2.0: khối so sánh như khi các ô còn trống.
        var (kvpn, _) = Kvpn.Build(TierScope.Compare(tier, vien), records.LifeCutoff, new KvpnInputs(), summary.Bench);
        var choices = FilterLists(data, selection, areaKeys).ToDictionary(
            l => l.Key, l => (IReadOnlyList<FilterChoice>)[.. l.Options.Select(o => new FilterChoice(o.Value, o.Label))], StringComparer.Ordinal);
        var info = new ReportExportInfo(
            TierScope.Meta(tier, vien),
            kvpn,
            data.Info.FileName,
            records.LifeCutoff,
            cutoff,
            createdUtcMs,
            FilterSummary.Rows(choices, selection),
            ReportPeriods.PeriodLabel(period, cutoff),
            ReportPeriods.ComparisonLabel(period, cutoff),
            0);
        return ([.. epi, .. quality], epi.Count, info);
    }

    private JsonObject Reports(LoadedAnalysis data, AnalysisRequest request, DateOnly today)
    {
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        var (tables, epiCount, info) = ReportData(data, request, today, created);
        return new JsonObject
        {
            ["fileName"] = ReportWorkbook.FileName(created),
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

    /// <summary>
    /// <c>analysis.exportReport</c>, bước 1 trên luồng giao diện: kiểm tra phiên, đọc tham số và thư mục lưu lần trước. Hàm trả
    /// về chạy ở luồng nền và dựng sổ Excel theo đúng bộ lọc, kỳ, ngày chốt mà màn Báo cáo đang hiện.
    /// </summary>
    public Func<ExportFile> BeginExport(JsonNode? p, Tier? tier)
    {
        HeadDatabase db;
        try
        {
            db = session.Database;
        }
        catch (Head.Session.SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }

        var request = AnalysisRequest.Parse(p);
        var today = Today();
        var folder = ReadFolder(db.Settings.Get(ExportFolderKey));
        var load = Loader(db, tier, today);
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        return () =>
        {
            var data = load();
            var (tables, _, info) = ReportData(data, request, today, created);
            var sheets = ReportWorkbook.Sheets(info, tables);
            return new ExportFile(
                "report19", ReportWorkbook.FileName(created), Export.Xlsx.XlsxWriter.Write(sheets), sheets.Count, tables.Sum(t => t.Rows.Count), folder);
        };
    }

    /// <summary>Ghi nhật ký và nhớ thư mục sau khi lưu xong (trên luồng giao diện). Nhật ký không ghi đường dẫn.</summary>
    public void Exported(ExportFile file, string folder, string savedName)
    {
        var db = session.Database;
        var now = time.GetUtcNow();
        var detail = new JsonObject { ["type"] = file.Kind, ["file"] = savedName, ["sheets"] = file.Sheets, ["rows"] = file.Rows };
        db.Audit.Append(AuditKinds.Export, detail.ToJsonString(), now);
        db.Settings.Set(ExportFolderKey, JsonValue.Create(folder).ToJsonString(), now);
    }

    private static string? ReadFolder(string? stored)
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
