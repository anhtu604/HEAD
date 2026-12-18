using System.Globalization;
using System.Text.Json.Nodes;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Issues;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.App;

/// <summary>
/// Tham số của <c>analysis.records</c> và <c>analysis.record</c> (ngoài bộ lọc, kỳ, ngày chốt như <c>analysis.run</c>):
/// mục danh sách, chuỗi tìm theo mã hồ sơ hoặc họ tên, xã ("Tỉnh|Xã"), trang (từ 0), số dòng của hồ sơ cần xem chi tiết.
/// </summary>
internal sealed record RecordsRequest(string Item, string Search, string? Commune, int Page, int Src)
{
    public static RecordsRequest Parse(JsonNode? p, bool needSrc)
    {
        static string? Str(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
        static int? Int(JsonNode? n) => n is JsonValue v && v.TryGetValue<int>(out var i) ? i : null;
        var item = Str(p?["item"]);
        if (string.IsNullOrEmpty(item) || item.Length > 300)
        {
            throw new BridgeException("invalid_params", "Thiếu mục danh sách.");
        }

        var search = Str(p?["search"]) ?? "";
        if (search.Length > 100)
        {
            throw new BridgeException("invalid_params", "Chuỗi tìm quá dài.");
        }

        var page = Int(p?["page"]) ?? 0;
        var src = Int(p?["src"]) ?? 0;
        if (page < 0 || (needSrc && src < 1))
        {
            throw new BridgeException("invalid_params", "Tham số danh sách không hợp lệ.");
        }

        return new RecordsRequest(item, search, Str(p?["commune"]) is { Length: > 0 } c ? c : null, page, src);
    }
}

internal sealed partial class AnalysisBridge
{
    /// <summary>Số hồ sơ một trang của danh sách.</summary>
    internal const int PageSize = 50;

    /// <summary>Mục tổng hợp, không nêu lại trong "các mục khác của hồ sơ" (đã có các mục chi tiết).</summary>
    private static readonly HashSet<string> SummaryItems = ["dup", "anyIssue", "aliveAnyIssue", "logicAny"];

    private static (QualityListItem Item, IReadOnlyList<CaseRecord>? FunnelRows, FilteredRecords Records, QualityContext Context) ListOf(
        LoadedAnalysis data, AnalysisRequest request, RecordsRequest list, PhcrSettings phcr, DateOnly today)
    {
        var records = Filter(data, request, today).Records;
        var context = QualityContext.Create(records.Cutoff, records.Period, today);
        if (DataFunnel.IsFunnelId(list.Item))
        {
            var found = DataFunnel.Select(list.Item, records, data.State, context.LifeCutoff)
                ?? throw new BridgeException("analysis.noItem", "Tệp không có mục này.");
            return (found.Item, found.Rows, records, context);
        }

        var item = list.Item.StartsWith(IssuePrefix, StringComparison.Ordinal)
            ? IssueItem(data, request, list.Item, phcr, today)
            : data.Quality.ListItems(context, data.State).FirstOrDefault(i => i.Id == list.Item)
                ?? throw new BridgeException("analysis.noItem", "Tệp không có mục này.");
        return (item, null, records, context);
    }

    /// <summary>
    /// <c>analysis.records</c>: một trang hồ sơ của một mục chất lượng (<c>zzQItems</c>), cảnh báo (<c>issue.*</c>) hoặc
    /// bước phễu dữ liệu (<c>funnel.*</c>), lọc theo xã và chuỗi tìm (mã hồ sơ hoặc họ tên, không dấu). Có thông tin định
    /// danh: chỉ gọi được ở tuyến được phép (kiểm tra ở <see cref="Begin"/>).
    /// </summary>
    private static JsonObject Records(LoadedAnalysis data, AnalysisRequest request, RecordsRequest list, PhcrSettings phcr, DateOnly today)
    {
        var (item, funnelRows, records, context) = ListOf(data, request, list, phcr, today);
        var all = funnelRows ?? QualityAggregator.Select(item, records, context, data.State);
        var map = data.Intake.Map;
        var q = data.Quality;
        var communes = all
            .GroupBy(r => r.CommuneKey, StringComparer.Ordinal)
            .Select(g => (Key: g.Key, Name: g.First().Commune, Count: g.Count()))
            .OrderByDescending(c => c.Count)
            .ThenBy(c => c.Name, StringComparer.Ordinal)
            .ToList();
        var key = TextNormalizer.AlnumKey(list.Search);
        var rows = all
            .Where(r => list.Commune is null || r.CommuneKey == list.Commune)
            .Where(r => key.Length == 0
                || TextNormalizer.AlnumKey(q.Value(r, map.PatientCode)).Contains(key, StringComparison.Ordinal)
                || TextNormalizer.AlnumKey(q.Value(r, map.Name)).Contains(key, StringComparison.Ordinal))
            .ToList();
        var pages = Math.Max(1, (rows.Count + PageSize - 1) / PageSize);
        var page = Math.Min(list.Page, pages - 1);
        return new JsonObject
        {
            ["item"] = ItemJson(item),
            ["total"] = all.Count,
            ["matched"] = rows.Count,
            ["page"] = page,
            ["pageSize"] = PageSize,
            ["pages"] = pages,
            ["hasCode"] = map.PatientCode.Length > 0,
            ["hasName"] = map.Name.Length > 0,
            ["communes"] = Array(communes.Select(c => (JsonNode?)new JsonObject
            {
                ["value"] = c.Key,
                ["label"] = c.Name,
                ["count"] = c.Count,
            })),
            ["rows"] = Array(rows.Skip(page * PageSize).Take(PageSize).Select(r => (JsonNode?)RowJson(data, item, r, context.LifeCutoff))),
        };
    }

    /// <summary>
    /// <c>analysis.record</c>: chi tiết một hồ sơ trong dữ liệu sau lọc (gồm cả <see cref="FilteredRecords.Secondary"/> cho
    /// mục phễu dữ liệu): thông tin chính, nội dung cần rà soát của từng cờ lỗi logic, lý do trùng lặp, các mục chất lượng
    /// khác mà hồ sơ thuộc về.
    /// </summary>
    private static JsonObject Record(LoadedAnalysis data, AnalysisRequest request, RecordsRequest list, PhcrSettings phcr, DateOnly today)
    {
        var (item, _, records, context) = ListOf(data, request, list, phcr, today);
        var raw = records.Raw.FirstOrDefault(r => r.Src == list.Src);
        var analysis = records.Analysis.FirstOrDefault(r => r.Src == list.Src);
        var secondary = records.Secondary.FirstOrDefault(r => r.Src == list.Src);
        var row = (item.Id == DataFunnel.SecondaryId
            ? secondary
            : item.Base == QualityListBase.Analysis ? analysis : raw) ?? raw ?? analysis ?? secondary
            ?? throw new BridgeException("analysis.notFound", "Không tìm thấy hồ sơ trong dữ liệu đang xem.");
        var q = data.Quality;
        var map = data.Intake.Map;
        var fields = new JsonArray();
        void Field(string label, string col)
        {
            if (col.Length > 0)
            {
                var v = q.Value(row, col);
                fields.Add(new JsonObject { ["label"] = label, ["value"] = v.Length > 0 ? v : null });
            }
        }

        Field("Số CCCD", map.Cccd);
        Field("Số CMND", map.Cmnd);
        Field("Hiện trạng cư trú", map.ResCurrent);
        Field("Đối tượng", map.Risk);
        Field("Đường lây", map.Route);
        Field("Dân tộc", map.Ethnicity);
        Field("Trạng thái người nhiễm", map.Status);
        Field("Trạng thái điều trị", map.ArtStatus);
        Field("Cơ sở điều trị", map.TreatmentFacility);

        var logicRow = raw ?? row;
        var logic = logicRow.Flags is { } flags
            ? flags.Select((on, i) => (on, i)).Where(x => x.on).Select(x => (JsonNode?)new JsonObject
            {
                ["label"] = LogicFlags.Names[x.i],
                ["detail"] = q.LogicDetail(logicRow, x.i),
            })
            : [];
        var others = data.Quality.ListItems(context, data.State)
            .Where(i => i.Id != item.Id && !SummaryItems.Contains(i.Id) && QualityAggregator.Contains(i, raw, analysis, context))
            .Select(i => (JsonNode?)ItemJson(i));
        var json = RowJson(data, item, row, context.LifeCutoff);
        json.Remove("note");
        json["province"] = row.Province;
        json["fields"] = fields;
        json["logic"] = Array(logic);
        json["duplicates"] = Array(q.DuplicateReasons(logicRow, data.State, data.Details, withCodes: true).Select(d => (JsonNode?)d));
        json["items"] = Array(others);
        return json;
    }

    private static JsonObject ItemJson(QualityListItem item) => new()
    {
        ["id"] = item.Id,
        ["section"] = item.Section,
        ["label"] = item.Label,
        ["deduped"] = item.Deduped,
        ["base"] = item.Base switch { QualityListBase.Raw => "raw", QualityListBase.Alive => "alive", _ => "analysis" },
    };

    /// <summary>
    /// Một dòng của danh sách. <c>note</c>: nội dung cần rà soát của cờ lỗi logic (mục cờ lỗi), lý do trùng lặp (mục
    /// trùng lặp / phễu gộp trùng) hoặc lý do loại của bước phễu dữ liệu.
    /// </summary>
    private static JsonObject RowJson(LoadedAnalysis data, QualityListItem item, CaseRecord r, DateOnly lifeCutoff)
    {
        var q = data.Quality;
        var map = data.Intake.Map;
        string? note = null;
        if (item.Id.StartsWith("logic.", StringComparison.Ordinal) && int.TryParse(item.Id.AsSpan(6), CultureInfo.InvariantCulture, out var flag))
        {
            note = q.LogicDetail(r, flag);
        }
        else if (item.Id is "dup" or "dup.cccd" or "dup.cmnd" or "dup.xnkd" or "cccdConflict" or "suspect" or DataFunnel.DedupId)
        {
            note = string.Join("; ", q.DuplicateReasons(r, data.State, data.Details, withCodes: true));
        }
        else if (item.Id == DataFunnel.SecondaryId && map.CaseType.Length > 0)
        {
            var caseType = q.Value(r, map.CaseType);
            if (caseType.Length > 0)
            {
                note = map.IsPrimaryIdCaseType ? $"Ca phụ của mã {caseType}" : caseType;
            }
        }
        else if (item.Id == DataFunnel.OutOfCutoffId)
        {
            note = $"Ngày XNKĐ sau ngày chốt {lifeCutoff.ToString("dd'/'MM'/'yyyy", CultureInfo.InvariantCulture)}";
        }

        var dxText = q.Value(r, map.Dx);
        return new JsonObject
        {
            ["src"] = r.Src,
            ["code"] = Blank(q.Value(r, map.PatientCode)),
            ["name"] = Blank(q.Value(r, map.Name)),
            ["birth"] = Blank(q.Value(r, map.Birth)),
            ["sex"] = Blank(q.Value(r, map.Sex)),
            ["commune"] = r.Commune,
            ["dx"] = r.DxDate is { } dx ? dx.ToString("dd'/'MM'/'yyyy", CultureInfo.InvariantCulture) : Blank(dxText),
            ["dxValid"] = r.DxDate is not null,
            ["note"] = string.IsNullOrEmpty(note) ? null : note,
        };
    }

    private static string? Blank(string v) => v.Length > 0 ? v : null;
}
