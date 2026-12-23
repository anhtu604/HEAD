using System.Text.Json.Nodes;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Issues;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Nd30;

namespace Head.App;

/// <summary>Thể thức NĐ30 người dùng sửa trước khi xuất báo cáo tuyến tỉnh, Viện, trung ương; trống là dùng mặc định của tuyến.</summary>
internal sealed record Nd30Header(string ParentAgency, string IssuingAgency, string SignerTitle)
{
    public const int MaxLength = 200;

    public JsonObject Json() => new()
    {
        ["parentAgency"] = ParentAgency,
        ["issuingAgency"] = IssuingAgency,
        ["signerTitle"] = SignerTitle,
    };

    /// <summary>Thể thức trong tham số <c>header</c> của lệnh xuất; null khi không gửi.</summary>
    public static Nd30Header? Parse(JsonNode? p)
    {
        if (p is null)
        {
            return null;
        }

        if (p is not JsonObject o)
        {
            throw new BridgeException("invalid_params", "Thể thức báo cáo không hợp lệ.");
        }

        string Field(string name)
        {
            if (o[name] is null)
            {
                return "";
            }

            return o[name] is JsonValue v && v.TryGetValue<string>(out var s) && s.Length <= MaxLength
                ? s.Trim()
                : throw new BridgeException("invalid_params", "Thể thức báo cáo không hợp lệ.");
        }

        return new Nd30Header(Field("parentAgency"), Field("issuingAgency"), Field("signerTitle"));
    }
}

/// <summary>
/// Báo cáo theo NĐ30 ở màn Báo cáo (HEAD 1.0: <c>collectXaReportPayload</c>, <c>collectTierReportPayload</c>, report-xa.js,
/// report-tier.js): tuyến xã có báo cáo rút gọn tuyến xã, các tuyến khác có báo cáo tuyến tỉnh, khu vực Viện hoặc toàn quốc;
/// mỗi báo cáo xuất Word (.docx) hoặc Excel (.xlsx). Tuyến lấy từ phiên. Báo cáo chỉ có số tổng hợp, tên địa bàn (báo cáo
/// tuyến Viện, trung ương không nêu tên xã), nên mọi tuyến đều xuất được. Thể thức người dùng sửa chỉ giữ trong bộ nhớ của
/// phiên, theo tuyến (như HEAD 1.0), mất khi khóa phiên.
/// </summary>
internal sealed partial class AnalysisBridge
{
    private readonly SessionCache<IReadOnlyDictionary<string, Nd30Header>> nd30Headers;

    /// <summary>Chuỗi 95-95-95 của báo cáo NĐ30, do <see cref="Tt05Bridge.PrepareNd30"/> nối vào.</summary>
    internal Func<SessionToken, Head.Data.HeadDatabase, Tier?, Func<LoadedAnalysis, DateOnly, Func<int, PlhivEstimate?>, Nd30Cascade?>?>? Cascade95 { get; set; }

    private static bool IsCommune(Tier? tier) => tier?.Id == TierIds.Commune;

    /// <summary>Mã tuyến của báo cáo tuyến (<c>resolveTierReportScopeInfo</c>): Viện, trung ương, còn lại là tuyến tỉnh.</summary>
    private static string ReportTierId(Tier? tier) => tier?.Id is TierIds.Institute or TierIds.Central ? tier.Id : TierIds.Province;

    private static Institute? ReportInstitute(Tier? tier) => ReportTierId(tier) switch
    {
        TierIds.Institute => TierScope.SelectedInstitute(tier),
        TierIds.Province => TierScope.ProvinceInstitute(tier),
        _ => null,
    };

    /// <summary>Thể thức mặc định của báo cáo tuyến (<c>defaultHeaderConfig</c>).</summary>
    private static Nd30Header DefaultHeader(Tier? tier)
    {
        var d = Nd30Tier.DefaultHeader(ReportTierId(tier), ReportInstitute(tier)?.Name);
        return new Nd30Header(d.Parent, d.Unit, d.Signer);
    }

    private Nd30Header? SavedHeader(SessionToken token, Tier? tier) =>
        nd30Headers.GetOrDefault(token)?.GetValueOrDefault(TierScope.Key(tier));

    private void SaveHeader(SessionToken token, Tier? tier, Nd30Header header)
    {
        var key = TierScope.Key(tier);
        if (!nd30Headers.TryUpdate(token, existing =>
        {
            var next = existing is null
                ? new Dictionary<string, Nd30Header>(StringComparer.Ordinal)
                : new Dictionary<string, Nd30Header>(existing, StringComparer.Ordinal);
            next[key] = header;
            return next;
        }))
        {
            throw SessionScope.Locked();
        }
    }

    /// <summary>Phần NĐ30 của <c>analysis.reports</c>: loại báo cáo, tên, tên tệp mặc định, thể thức đang dùng và mặc định.</summary>
    private JsonObject Nd30Info(SessionToken token, Tier? tier, double createdUtcMs)
    {
        if (IsCommune(tier))
        {
            return new JsonObject
            {
                ["kind"] = "xa",
                ["title"] = "Báo cáo tuyến xã",
                ["docx"] = Nd30Xa.FileName(createdUtcMs, "docx"),
                ["xlsx"] = Nd30Xa.FileName(createdUtcMs, "xlsx"),
            };
        }

        var id = ReportTierId(tier);
        var inst = ReportInstitute(tier);
        var stub = new JsonObject
        {
            ["tier"] = id,
            ["institute"] = inst is null ? null : new JsonObject { ["id"] = inst.Id, ["shortName"] = inst.ShortName, ["name"] = inst.Name },
        };
        var defaults = DefaultHeader(tier);
        var saved = SavedHeader(token, tier);
        return new JsonObject
        {
            ["kind"] = "tier",
            ["title"] = id switch { TierIds.Institute => "Báo cáo khu vực", TierIds.Central => "Báo cáo toàn quốc", _ => "Báo cáo tuyến tỉnh" },
            ["docx"] = Nd30Tier.FileName(stub, createdUtcMs, "docx"),
            ["xlsx"] = Nd30Tier.FileName(stub, createdUtcMs, "xlsx"),
            ["header"] = new JsonObject
            {
                ["parentAgency"] = saved is { ParentAgency.Length: > 0 } ? saved.ParentAgency : defaults.ParentAgency,
                ["issuingAgency"] = saved is { IssuingAgency.Length: > 0 } ? saved.IssuingAgency : defaults.IssuingAgency,
                ["signerTitle"] = saved is { SignerTitle.Length: > 0 } ? saved.SignerTitle : defaults.SignerTitle,
            },
            ["defaults"] = defaults.Json(),
        };
    }

    /// <summary>Số liệu NĐ30 theo bộ lọc, kỳ, ngày chốt hiện tại (như <see cref="ReportData"/>).</summary>
    private static Nd30Inputs Nd30Data(LoadedAnalysis data, AnalysisRequest request, PhcrSettings phcr, DateOnly today)
    {
        var tier = data.Tier;
        var intake = data.Intake;
        var (records, cutoff, period, selection, areaKeys) = Filter(data, request, today);
        var summary = AnalysisSummary.Compute(
            records, data.Epi, data.Quality, data.State, intake.SecondaryRecords.Count, today, withBench: IsCommune(tier));
        var vien = TierScope.InstituteVariant(tier, instituteBuild: false);
        var (population, subProvince) = PopulationFor(data, selection, request.PopulationOverrides);
        var instituteRows = tier?.Id == TierIds.Central ? InstituteComparison.Rows(summary.Epi.Provinces) : null;
        var context = EpiReportContext.Create(period, cutoff, vien, intake.Map, population.Value, instituteRows);

        // Số khu vực, cả nước đã lưu của tuyến (analysis.kvpnSet).
        var (kvpn, _) = Kvpn.Build(TierScope.Compare(tier, vien), records.LifeCutoff, request.Kvpn, summary.Bench);
        return new Nd30Inputs(
            records, summary, data.Quality, data.State, tier, intake.Map, context, population, kvpn,
            ReportTables.RegionsByCommune(intake.RawRecords), ReportState(intake), phcr, data.Info.FileName,
            FilterRows(data, selection, areaKeys), today) { SubProvince = subProvince };
    }

    /// <summary>Tệp báo cáo NĐ30 (Word hoặc Excel) của tuyến hiện tại.</summary>
    private static ExportFile Nd30Export(
        LoadedAnalysis data, AnalysisRequest request, PhcrSettings phcr, bool word, Nd30Header? header, DateOnly today, double createdUtcMs,
        string? folder, Func<LoadedAnalysis, DateOnly, Func<int, PlhivEstimate?>, Nd30Cascade?>? cascade)
    {
        var input = Nd30Data(data, request, phcr, today);
        var ext = word ? "docx" : "xlsx";
        if (IsCommune(data.Tier))
        {
            var xa = Nd30Payload.Xa(input) ?? throw NoCutoff();
            return new ExportFile(
                "nd30Xa", Nd30Xa.FileName(createdUtcMs, ext), word ? Nd30Xa.Docx(xa, createdUtcMs) : Nd30Xa.Xlsx(xa), 0, 0, folder);
        }

        var payload = Nd30Payload.Tier(input, header?.Json()) ?? throw NoCutoff();
        // TT05 không lọc được theo giới, tuổi, xã...: đang bật bộ lọc thì để như chưa có số, không ghép số toàn địa bàn vào báo cáo đã lọc.
        var (_, cutoff, _, selection, _) = Filter(data, request, today);
        if (cascade is not null && selection.Count == 0 && cutoff is { } at
            && cascade(data, at, year => PlhivFor(request.Estimates, input.Population.Key, year)?.Number) is { } found)
        {
            payload["cascade959595"] = found.Values;
            var info = payload["info"]!;
            foreach (var flag in found.Linked ? new[] { "hmedLoaded", "hmedLinked" } : ["tt05Loaded"]) info[flag] = true;
        }

        return new ExportFile(
            "nd30Tier", Nd30Tier.FileName(payload, createdUtcMs, ext), word ? Nd30Tier.Docx(payload, createdUtcMs) : Nd30Tier.Xlsx(payload), 0, 0,
            folder);
    }

    private static BridgeException NoCutoff() =>
        new("analysis.noCutoff", "Chưa lập được báo cáo NĐ30: dữ liệu không có Ngày XN khẳng định nên chưa có ngày chốt số liệu.");
}
