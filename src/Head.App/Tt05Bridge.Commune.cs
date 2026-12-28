using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;
using Head.Session;

namespace Head.App;

// Thông tư 05 ở tuyến xã (G10b): các lệnh kiểm tra số liệu và màn riêng của xã (<c>tt05.commune</c>). Các lệnh của tuyến Tỉnh trở lên vẫn bị chặn.
internal sealed partial class Tt05Bridge
{
    /// <summary>Quý có nhiều tệp khác số: tệp người dùng chọn dùng, kèm các tệp đã so lúc chọn.</summary>
    internal const string CommuneChoicesKey = "tt05.communeFiles";

    private static readonly HashSet<string> CommuneMethods =
        ["tt05.overview", "tt05.findings", "tt05.finding", "tt05.rules", "tt05.setVisibility", "tt05.thresholds", "tt05.setThresholds", "tt05.chooseFile", "tt05.commune"];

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
            case "tt05.thresholds":
            case "tt05.setThresholds":
            {
                if (method == "tt05.setThresholds") SaveThresholds(db, p);
                var reply = ThresholdsJson(db);
                return Guard(() => reply);
            }

            case "tt05.rules":
            case "tt05.setVisibility":
            {
                var hidden = Hidden(db);
                if (method == "tt05.setVisibility") SetVisibility(db, p, hidden);
                var limits = ReadLimits(db);
                return Guard(() => Guide(hidden, limits.Rules, commune: true));
            }

            case "tt05.findings":
            {
                var check = PrepareCommuneCheck(token, db, p, tier);
                var limits = ReadLimits(db);
                return Guard(() =>
                {
                    var (source, _, report) = check();
                    return Findings(source, report, limits.Rules);
                });
            }

            case "tt05.finding":
            {
                var check = PrepareCommuneCheck(token, db, p, tier);
                var wanted = WantedFinding(p);
                return Guard(() => FindingDetail(check().Report, wanted));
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

            case "tt05.commune":
            {
                var wanted = Tt05Period.Parse(Field(p, "period"));
                var load = LoadCommune(token, db, tier);
                return Guard(() =>
                {
                    var all = load();
                    if (all.Files.Count == 0) throw new BridgeException("data.missing", "Chưa nạp tệp Thông tư 05 của xã.");
                    return JsonSerializer.SerializeToNode(Tt05CommuneView.Build(all.Used, Unresolved(all), tier.Area.CommuneName!, wanted), Tt05CommuneJson.Default.Tt05CommuneReport);
                });
            }

            default:
            {
                var load = LoadCommune(token, db, tier);
                var hidden = Hidden(db);
                var limits = ReadLimits(db);
                return Guard(() => CommuneOverview(load(), tier, hidden, limits.Rules));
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
        var limits = ReadLimits(db);
        return (token, () =>
        {
            var (source, other, report) = check();
            var label = other is null ? source.FileName : $"{source.FileName} · Đối chiếu C-01 với {other}";
            var bytes = Tt05CheckWorkbook.Build(source.Workbook, report.Findings, label, Tt05Catalog.Default, limits.Rules, report, hidden: hidden);
            scope.EnsureValid(token);
            return new ExportFile("tt05Check", Tt05CheckWorkbook.SuggestedName(source.FileName), bytes, 9, report.Findings.Count(f => !hidden.Contains(f.Code)), folder);
        });
    }

    /// <summary><c>tt05.exportCommune</c> { period }: báo cáo Word một quý của xã, cùng số với màn hình.</summary>
    private (SessionToken Token, Func<ExportFile> Build) BeginCommuneReport(JsonNode? p, Tier tier)
    {
        if (FormatAsked(p) != ReportFormat.Word) throw new BridgeException("data.forbidden", "Báo cáo của xã chỉ có bản Word.");
        var token = scope.Capture();
        var db = scope.Database(token);
        var period = Tt05Period.Parse(Field(p, "period")) ?? throw new BridgeException("invalid_params", "Chọn một quý.");
        var folder = AnalysisBridge.ReadFolder(db.Settings.Get(AnalysisBridge.ExportFolderKey));
        var load = LoadCommune(token, db, tier);
        var created = (double)time.GetUtcNow().ToUnixTimeMilliseconds();
        return (token, () =>
        {
            var all = load();
            var view = all.Files.Count == 0 ? null : Tt05CommuneView.Build(all.Used, Unresolved(all), tier.Area.CommuneName!, period);
            // Không có quý này thì màn hình lấy quý mới nhất; báo cáo thì không đổi quý thay người dùng.
            if (view is null || view.Period != period.Label) throw new BridgeException("data.missing", $"Chưa có số của Quý {period.Quarter} năm {period.Year}.");
            if (view.Open) throw new BridgeException("data.missing", $"Chưa chọn tệp để dùng cho {view.Label}. Chọn ở Nguồn dữ liệu rồi xuất lại.");
            if (view.Tables.All(t => t.State == "blank")) throw new BridgeException("data.missing", $"Tệp để trống mọi bảng của {view.Label}, chưa có gì để báo cáo.");
            var bytes = new CommuneReport(view).Render(created);
            scope.EnsureValid(token);
            return new ExportFile("tt05Commune", $"{Nd30Tier.FileSlug(view.Commune)}_quy_{period.Quarter}_{period.Year}.docx", bytes, 1, 0, folder);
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
        var limits = ReadLimits(db);
        var stamp = new JsonArray("XA", WorkBridge.AreaCode(tier.Area), id, other, Strings(infos.Select(i => i.Id.ToString(CultureInfo.InvariantCulture))),
            db.Settings.Get(CommuneChoicesKey), db.Settings.Get(ThresholdsKey)).ToJsonString();
        return Remember(token, stamp, () =>
        {
            var all = load();
            var sources = all.Used.Select(s => s.Id == id || s.Id == other ? all.Files.Single(f => f.Id == s.Id) : s).ToList();
            var report = limits.Told(new Tt05Checks(sources).Run(id, compareId: other, rules: limits.Rules));
            var open = all.Choices.Where(c => c.Chosen is null).Select(c => $"{c.Period.Label} · Các tệp khác số, chưa chọn tệp để dùng").ToList();
            scope.EnsureValid(token);
            return (sources.Single(s => s.Id == id), sources.SingleOrDefault(s => s.Id == other)?.FileName, report with { Notices = [.. report.Notices, .. open], Alerts = [.. report.Alerts, .. open] });
        });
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

    private static HashSet<Tt05Period> Unresolved(CommuneFiles all) => all.Choices.Where(c => c.Chosen is null).Select(c => c.Period).ToHashSet();

    private const int ShownDifferences = 8;

    private static JsonObject CommuneOverview(CommuneFiles all, Tier tier, IReadOnlySet<string> hidden, Tt05RuleSet rules)
    {
        var checks = new Tt05Checks(all.Files);
        var reports = all.Files.ToDictionary(f => f.Id, f => checks.Run(f.Id, rules: rules).Findings.Where(x => !hidden.Contains(x.Code)).ToList());
        var latest = all.Files.Count == 0 ? null : Tt05CommuneView.Build(all.Used, Unresolved(all), tier.Area.CommuneName!);
        var stamps = all.Stored.ToDictionary(s => s.Info.Id, s => s.Info.ImportedAt);
        return new JsonObject
        {
            ["commune"] = tier.Area.CommuneName,
            ["province"] = tier.Area.ProvinceName,
            ["files"] = new JsonArray(all.Files.Select(f =>
            {
                var file = FileJson(f, all.Stored, reports[f.Id]);
                file["units"] = f.Workbook.Sheets.SelectMany(s => s.Blocks).SelectMany(b => Tt05Units.Group(b)).SelectMany(g => g.Facilities).Select(u => u.Name).Distinct(StringComparer.Ordinal).Count();
                return (JsonNode?)file;
            }).ToArray()),
            // Quý chưa chọn tệp vẫn hiện, để người dùng thấy còn việc phải làm.
            ["periods"] = Strings((latest?.Periods ?? []).Select(q => q.Id)),
            ["facilities"] = Strings(Tt05Combined.Combine(all.Used).Facilities.Values.SelectMany(f => f).Distinct(StringComparer.Ordinal)),
            ["latest"] = latest is null ? null : new JsonObject { ["label"] = latest.Label, ["open"] = latest.Open, ["summary"] = latest.Summary },
            // Cùng một chỗ có ở nhiều tệp thì đếm một lần.
            ["review"] = reports.Values.SelectMany(f => f).Where(f => f.Level != Tt05Level.T).Select(f => (f.Code, f.Sheet, f.Period, f.Unit)).Distinct().Count(),
            ["choices"] = new JsonArray(all.Choices.OrderByDescending(c => c.Period).Select(c => (JsonNode?)ChoiceJson(c, all, stamps)).ToArray()),
            ["rulesVersion"] = Tt05RuleSet.Default.Version,
        };
    }

    private static JsonObject ChoiceJson(Tt05CommuneChoice choice, CommuneFiles all, Dictionary<long, string> stamps)
    {
        var differences = Tt05CommuneFiles.Differences(all.Files, choice);
        // Các tệp nạp cùng một lượt có cùng giờ: không tệp nào là nạp sau.
        var last = choice.Files.Select(i => stamps[i]).Max(StringComparer.Ordinal);
        var newest = choice.Files.Where(i => stamps[i] == last).ToList();
        return new()
        {
            ["period"] = choice.Period.Label,
            ["label"] = $"Quý {choice.Period.Quarter}/{choice.Period.Year}",
            ["files"] = new JsonArray(choice.Files.Select(i =>
            {
                var file = all.Files.Single(f => f.Id == i);
                return (JsonNode?)new JsonObject { ["id"] = i, ["fileName"] = file.FileName, ["importedAt"] = stamps[i], ["newest"] = newest.Count == 1 && newest[0] == i, ["units"] = Tt05CommuneFiles.HasUnits(file, choice.Period) };
            }).ToArray()),
            ["differences"] = new JsonArray(differences.Take(ShownDifferences).Select(d => (JsonNode?)new JsonObject
            {
                ["sheet"] = d.Sheet,
                ["unit"] = d.Unit,
                ["name"] = d.Name,
                ["values"] = Strings(d.Values),
            }).ToArray()),
            ["more"] = Math.Max(0, differences.Count - ShownDifferences),
            ["chosen"] = choice.Chosen,
        };
    }
}
