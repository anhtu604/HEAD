using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Linkage;
using Head.Engine.Tiers;
using Head.Engine.Tt05;

namespace Head.App;

internal sealed partial class Tt05Bridge
{
    // Ngoại lệ TT05 của tuyến Viện chỉ áp dụng cho mã nguồn đã đếm, không đổi cấu hình tuyến.
    private static bool CanReadSourceCodes(Tier? tier) =>
        tier?.Id == "VIEN" || tier?.Config?.AllowIdentified == true;

    private const string LinkKey = "tt05.sourceFacilities";
    private readonly AnalysisBridge analysis;
    private readonly HmedBridge hmed;

    private static string Field(JsonNode? item, string name) =>
        item?[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";

    private static List<Tt05FacilityLink> ParseLinks(JsonArray items)
    {
        var links = new List<Tt05FacilityLink>();
        foreach (var item in items)
        {
            var source = Field(item, "source");
            var unit = new Tt05UnitKey(Field(item, "province"), Field(item, "facility"));
            var name = Field(item, "name");
            if (source is not (Tt05Sources.Hiv or Tt05Sources.Hmed) || string.IsNullOrWhiteSpace(unit.Facility) ||
                !Tt05Units.IsProvince(unit.Province) || links.Any(l => l.Source == source && l.Unit == unit))
                throw new BridgeException("invalid_params", "Kiểm tra lại cặp ghép cơ sở.");
            links.Add(new(unit, source, name));
        }
        return links;
    }

    private Func<Tt05SourceReport> PrepareSources(SessionToken token, HeadDatabase db, JsonNode? p, Tier tier, bool update, bool suggest = false)
    {
        var id = Id(p);
        var info = Active(db).SingleOrDefault(i => i.Id == id) ?? throw new BridgeException("data.missing", "Không có tệp TT05 này.");
        var national = tier.Id == "TW";
        var merges = ReadMerges(db);
        var stored = JsonNode.Parse(db.Settings.Get(LinkKey) ?? "[]")!.AsArray();
        var links = ParseLinks(stored);
        if (update)
        {
            if (national || p?["links"] is not JsonArray changes) throw new BridgeException("invalid_params", "Không thể lưu bảng ghép.");
            foreach (var change in ParseLinks(changes))
            {
                links.RemoveAll(l => l.Unit == change.Unit && l.Source == change.Source);
                if (change.Name.Length > 0) links.Add(change);
            }
            db.Settings.Set(LinkKey, new JsonArray(links.Select(l => (JsonNode?)new JsonObject
            {
                ["province"] = l.Unit.Province, ["facility"] = l.Unit.Facility, ["source"] = l.Source, ["name"] = l.Name,
            }).ToArray()).ToJsonString(), time.GetUtcNow());
        }

        var today = DateOnly.FromDateTime(time.GetUtcNow().AddHours(7).Date);
        // Nạp tập gộp trùng, kể cả khi màn TW đang bật chế độ xem dòng gốc.
        var hiv = db.Datasets.Active(DatasetKinds.HivInfo) is null ? null : analysis.HivLoader(db, token, null, today);
        var patients = national ? null : hmed.SourceOrNull(db, token, today);
        return () =>
        {
            scope.EnsureValid(token);
            var workbook = Sources(Stored(token, [info]), merges).Single().Workbook;
            var loaded = hiv?.Invoke();
            var cases = loaded?.Intake.DedupedRecords.Select(r => new Tt05Hiv(r,
                HivLinkRecord.Map(loaded.Intake.Columns, r.Raw, today.Year).PatientCode)).ToList();
            var input = new Tt05SourceInput(patients?.Invoke().Merged.Patients, cases, loaded?.Info.ExportDate);
            var report = new Tt05Sources(input).Compare(workbook, links, national, suggest);
            scope.EnsureValid(token);
            return report;
        };
    }

    private static IReadOnlyList<string> Cases(Tt05SourceReport report, JsonNode? p)
    {
        var rows = report.Rows.Where(r => r.Rule.Code == Field(p, "code") && r.Unit.Province == Field(p, "province") &&
            (r.Unit.Facility ?? "") == Field(p, "facility") && r.Period == Tt05Period.Parse(Field(p, "period"))).ToArray();
        if (rows.Length != 1 || rows[0].Count is null)
            throw new BridgeException("invalid_params", "Chọn một ô đã đối chiếu.");
        return rows[0].Cases;
    }

    private static JsonArray FacilityChoices(Tt05SourceReport report) => new(report.Choices.Select(c => (JsonNode?)new JsonObject
    {
        ["province"] = c.Unit.Province, ["facility"] = c.Unit.Facility, ["source"] = c.Source,
        ["name"] = c.Name, ["options"] = Strings(c.Options), ["confirmed"] = c.Confirmed,
    }).ToArray());

    // Chỉ liệt kê trường tổng hợp. Không tuần tự hóa danh sách mã ca hoặc dữ liệu nguồn.
    private static JsonObject Summary(Tt05SourceReport report, Tier tier)
    {
        var coverage = new JsonObject();
        foreach (var (code, c) in report.Coverage)
        {
            var reasons = new JsonObject();
            foreach (var (why, n) in c.Reasons) reasons[why] = n;
            coverage[code] = new JsonObject { ["ran"] = c.Ran, ["skipped"] = c.Skipped, ["reasons"] = reasons };
        }
        return new JsonObject
        {
            ["national"] = tier.Id == "TW", ["canCases"] = CanReadSourceCodes(tier),
            ["canExportCases"] = CanReadSourceCodes(tier),
            ["hasHmed"] = report.HasHmed, ["hasHiv"] = report.HasHiv,
            ["lastDiagnosis"] = report.LastDiagnosis, ["exportDate"] = report.ExportDate, ["coverage"] = coverage,
            ["rows"] = new JsonArray(report.Rows.Select(r => (JsonNode?)new JsonObject
            {
                ["code"] = r.Rule.Code, ["title"] = r.Rule.Title, ["source"] = r.Rule.Source, ["level"] = r.Rule.Level,
                ["note"] = r.Rule.Note, ["limit"] = r.Rule.Limit, ["min"] = r.Rule.Min, ["period"] = r.Period.Label,
                ["province"] = r.Unit.Province, ["facility"] = r.Unit.Facility,
                ["tt"] = r.Reported, ["count"] = r.Count, ["difference"] = r.Difference, ["rate"] = r.Rate,
                ["status"] = r.Status, ["reason"] = r.Reason, ["matched"] = r.Matched, ["covered"] = r.Covered,
                ["total"] = r.Total, ["unknown"] = r.Unknown,
            }).ToArray()),
        };
    }
}
