using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Tt05;
using Head.Session;

namespace Head.App;

// Thông tư 05 ở tuyến xã (G10b): chỉ các lệnh kiểm tra số liệu. Các lệnh của tuyến Tỉnh trở lên vẫn bị chặn.
internal sealed partial class Tt05Bridge
{
    /// <summary>Quý có nhiều tệp khác số: tệp người dùng chọn dùng, kèm các tệp đã so lúc chọn.</summary>
    internal const string CommuneChoicesKey = "tt05.communeFiles";

    private static readonly HashSet<string> CommuneMethods =
        ["tt05.overview", "tt05.findings", "tt05.rules", "tt05.setVisibility", "tt05.chooseFile"];

    /// <param name="Files">Mọi tệp của xã, đúng như đã nạp.</param>
    /// <param name="Used">Các tệp sau khi bỏ quý của tệp không được chọn.</param>
    private sealed record CommuneFiles(
        IReadOnlyList<StoredFile> Stored, IReadOnlyList<Tt05Source> Files, IReadOnlyList<Tt05Source> Used, IReadOnlyList<Tt05CommuneChoice> Choices);

    private (SessionToken Token, Func<JsonNode?> Compute) BeginCommune(string method, JsonNode? p, Tier tier)
    {
        var token = scope.Capture();
        var db = scope.Database(token);
        (SessionToken, Func<JsonNode?>) Guard(Func<JsonNode?> compute) => (token, () =>
        {
            scope.EnsureValid(token);
            var reply = compute();
            scope.EnsureValid(token);
            return reply;
        });
        switch (method)
        {
            case "tt05.rules":
            case "tt05.setVisibility":
            {
                var hidden = Hidden(db);
                if (method == "tt05.setVisibility") SetVisibility(db, p, hidden);
                return Guard(() => Guide(hidden, commune: true));
            }

            case "tt05.findings":
            {
                var check = PrepareCommuneCheck(token, db, p, tier);
                return Guard(() =>
                {
                    var (source, _, report) = check();
                    return Findings(source, report);
                });
            }

            case "tt05.chooseFile":
            {
                var period = Tt05Period.Parse(Field(p, "period")) ?? throw new BridgeException("invalid_params", "Chọn một quý.");
                var id = Id(p);
                // Ghi ngay trên luồng giao diện, chỉ dựa vào thông tin tệp. Nạp thêm tệp có quý này thì câu hỏi hiện lại nếu số khác.
                var files = ActiveCommune(db, tier).Where(d => WorkBridge.HasPeriod(d, period.Label)).Select(d => d.Id).ToList();
                if (files.Count < 2 || !files.Contains(id))
                    throw new BridgeException("invalid_params", "Chọn một trong các tệp có quý này.");
                var saved = ReadChoices(db).Where(c => c.Period != period.Label || !c.Among.Any(files.Contains)).Append(new(period.Label, id, files)).ToList();
                db.Settings.Set(CommuneChoicesKey, JsonSerializer.Serialize(saved, Tt05Json.Default.ListTt05SavedChoice), time.GetUtcNow());
                return Guard(() => new JsonObject { ["saved"] = true });
            }

            default:
            {
                var load = LoadCommune(token, db, tier);
                return Guard(() => CommuneOverview(load(), tier));
            }
        }
    }

    private (SessionToken Token, Func<ExportFile> Build) BeginCommuneExport(JsonNode? p, Tier tier)
    {
        var token = scope.Capture();
        var db = scope.Database(token);
        var folder = AnalysisBridge.ReadFolder(db.Settings.Get(AnalysisBridge.ExportFolderKey));
        var check = PrepareCommuneCheck(token, db, p, tier);
        var hidden = Hidden(db);
        return (token, () =>
        {
            var (source, other, report) = check();
            var label = other is null ? source.FileName : $"{source.FileName} · Đối chiếu C-01 với {other}";
            var bytes = Tt05CheckWorkbook.Build(source.Workbook, report.Findings, label, Tt05Catalog.Default, Tt05RuleSet.Default, report, hidden: hidden);
            scope.EnsureValid(token);
            return new ExportFile("tt05Check", Tt05CheckWorkbook.SuggestedName(source.FileName), bytes, 9, report.Findings.Count(f => !hidden.Contains(f.Code)), folder);
        });
    }

    /// <summary>Kiểm một tệp đúng như đã nạp. Số quý trước lấy từ các tệp đang dùng.</summary>
    private Func<(Tt05Source Source, string? Other, Tt05Report Report)> PrepareCommuneCheck(SessionToken token, HeadDatabase db, JsonNode? p, Tier tier)
    {
        var id = Id(p);
        long? other = p?["compareId"] is not { } node ? null
            : node is JsonValue value && value.TryGetValue<long>(out var second) && second != id ? second
            : throw new BridgeException("invalid_params", "Chọn tệp đối chiếu khác tệp đang kiểm tra.");
        var infos = ActiveCommune(db, tier);
        if (!infos.Any(i => i.Id == id) || other.HasValue && !infos.Any(i => i.Id == other))
            throw new BridgeException("data.missing", "Không có tệp TT05 này.");
        var load = LoadCommune(token, db, tier);
        return () =>
        {
            var all = load();
            var sources = all.Used.Select(s => s.Id == id || s.Id == other ? all.Files.Single(f => f.Id == s.Id) : s).ToList();
            var report = new Tt05Checks(sources).Run(id, compareId: other);
            var open = all.Choices.Where(c => c.Chosen is null).Select(c => $"{c.Period.Label} · Các tệp khác số, chưa chọn tệp để dùng").ToList();
            scope.EnsureValid(token);
            return (sources.Single(s => s.Id == id), sources.SingleOrDefault(s => s.Id == other)?.FileName, report with { Notices = [.. report.Notices, .. open] });
        };
    }

    /// <summary>Tệp đang dùng của đúng xã đang chọn. Tệp nạp khi chọn xã khác vẫn giữ trong hồ sơ, không tham gia.</summary>
    private static List<DatasetInfo> ActiveCommune(HeadDatabase db, Tier tier) =>
        db.Datasets.List(DatasetKinds.Tt05Commune).Where(d => d.Active && WorkBridge.AreaOf(d) == WorkBridge.AreaCode(tier.Area)).OrderBy(d => d.Id).ToList();

    private Func<CommuneFiles> LoadCommune(SessionToken token, HeadDatabase db, Tier tier)
    {
        var infos = ActiveCommune(db, tier);
        var saved = ReadChoices(db);
        return () =>
        {
            var stored = Stored(token, infos);
            var files = Sources(stored, []);
            var (used, choices) = Tt05CommuneFiles.Resolve(files, saved);
            return new(stored, files, used, choices);
        };
    }

    private static List<Tt05SavedChoice> ReadChoices(HeadDatabase db)
    {
        try
        {
            return db.Settings.Get(CommuneChoicesKey) is { } json ? JsonSerializer.Deserialize(json, Tt05Json.Default.ListTt05SavedChoice) ?? [] : [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private static JsonObject CommuneOverview(CommuneFiles all, Tier tier)
    {
        var combined = Tt05Combined.Combine(all.Used);
        var checks = new Tt05Checks(all.Files);
        var unresolved = all.Choices.Where(c => c.Chosen is null).Select(c => c.Period).ToHashSet();
        return new JsonObject
        {
            ["commune"] = tier.Area.CommuneName,
            ["province"] = tier.Area.ProvinceName,
            ["files"] = new JsonArray(all.Files.Select(f => (JsonNode?)FileJson(f, all.Stored, checks.Run(f.Id).Findings)).ToArray()),
            // Quý chưa chọn tệp vẫn hiện, để người dùng thấy còn việc phải làm.
            ["periods"] = Strings(combined.Periods.Concat(unresolved).Distinct().Order().Select(q => q.Label)),
            ["facilities"] = Strings(combined.Provinces.SelectMany(u => combined.Facilities[u]).Distinct(StringComparer.Ordinal)),
            ["choices"] = new JsonArray(all.Choices.Select(c => (JsonNode?)new JsonObject
            {
                ["period"] = c.Period.Label,
                ["files"] = new JsonArray(c.Files.Select(i => (JsonNode?)new JsonObject { ["id"] = i, ["fileName"] = all.Files.Single(f => f.Id == i).FileName }).ToArray()),
                ["chosen"] = c.Chosen,
            }).ToArray()),
            ["rulesVersion"] = Tt05RuleSet.Default.Version,
        };
    }
}
