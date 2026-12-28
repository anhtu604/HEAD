using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Tt05;
using Head.Session;

namespace Head.App;

/// <summary>
/// Màn Thông tư 05 (kế hoạch 2.1.0, đợt 0): tổng quan các tệp đã nạp, kết quả kiểm tra, ghép cơ sở tên cũ và tên mới, xuất tệp
/// kết quả kiểm tra. Trên luồng giao diện chỉ đọc CSDL (tài liệu JSON đã lưu, cặp ghép đã xác nhận); đọc JSON, gộp tệp và chạy
/// quy tắc ở luồng nền. Chỉ lệnh mở ô và xuất mã riêng được trả mã ca khi có quyền.
/// </summary>
internal sealed partial class Tt05Bridge
{
    /// <summary>Khóa cài đặt lưu các cặp ghép cơ sở đã xác nhận (QĐ-T12).</summary>
    internal const string MergesKey = "tt05.merges";

    private readonly SessionScope scope;
    private readonly TimeProvider time;
    private readonly SessionCache<Model> models;
    private readonly SessionCache<Checked> lastCheck;

    public Tt05Bridge(SessionManager session, TimeProvider? clock = null, AnalysisBridge? analysis = null, HmedBridge? hmed = null)
    {
        this.analysis = analysis ?? new AnalysisBridge(session, clock);
        this.hmed = hmed ?? new HmedBridge(session, clock);
        scope = SessionScope.For(session);
        models = new SessionCache<Model>(scope);
        lastCheck = new SessionCache<Checked>(scope);
        time = clock ?? TimeProvider.System;
    }

    public static bool Handles(string method) => method.StartsWith("tt05.", StringComparison.Ordinal);

    /// <summary>Lệnh xuất tệp: lưu qua hộp thoại chọn thư mục như các tệp xuất khác.</summary>
    internal static readonly IReadOnlySet<string> ExportMethods = new HashSet<string>(StringComparer.Ordinal) { "tt05.exportCheck", "tt05.exportSourceCases", "tt05.exportChart", "tt05.exportProvince", "tt05.exportCommune", "tt05.goalsTemplate" };

    /// <summary>Bước 1, trên luồng giao diện: kiểm tra tuyến, tham số, chụp danh sách tệp đang dùng. Trả phần tính ở luồng nền.</summary>
    internal (SessionToken Token, Func<JsonNode?> Compute) BeginScoped(string method, JsonNode? p, Tier? tier)
    {
        if (tier?.Id == TierIds.Commune && CommuneMethods.Contains(method)) return BeginCommune(method, p, tier);
        EnsureTier(tier);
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
            case "tt05.view":
            case "tt05.compare":
                return Guard(PrepareView(method, token, db, p, tier!));

            case "tt05.estimates":
                return Guard(PrepareEstimates(token, db, p, tier!));

            case "tt05.setEstimates":
                SaveEstimates(db, p, tier!);
                return Guard(() => new JsonObject { ["saved"] = true });

            case "tt05.provinceCheck":
                return Guard(IsRegion(tier) ? PrepareRegionCheck(token, db, p, tier) : PrepareProvinceCheck(token, db, p, tier));

            case "tt05.goals":
            case "tt05.saveGoals":
            {
                var region = IsRegion(tier);
                if (method == "tt05.saveGoals" && region) SaveRegionGoals(db, p, tier);
                else if (method == "tt05.saveGoals") SaveGoals(db, p, tier);
                var goals = region ? RegionGoalsJson(db, tier) : GoalsJson(db, tier);
                return Guard(() => goals);
            }

            case "tt05.goalsImport":
                return Guard(PrepareGoalsImport(db, tier));

            case "tt05.annual":
            {
                var infos = ActiveAnnual(db);
                return Guard(() => AnnualFiles(token, infos));
            }

            case "tt05.sources":
            case "tt05.sourceCases":
            case "tt05.sourceFacilities":
            case "tt05.setSourceFacilities":
            {
                if (method == "tt05.sourceCases" && !CanReadSourceCodes(tier))
                    throw new BridgeException("data.forbidden", "Tuyến hiện tại không được xem mã ca.");
                var load = PrepareSources(token, db, p, tier!, method == "tt05.setSourceFacilities",
                    method is "tt05.setSourceFacilities" or "tt05.sourceFacilities");
                return Guard(() => method switch
                {
                    "tt05.sourceCases" => Strings(Cases(load(), p)),
                    "tt05.sources" => Summary(load(), tier!),
                    _ => FacilityChoices(load()),
                });
            }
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
                return Guard(() => Guide(hidden, limits.Rules));
            }

            case "tt05.overview":
            {
                var infos = Active(db);
                var merges = ReadMerges(db);
                var limits = ReadLimits(db);
                var population = Tt05Outside.PopulationSource(AnalysisBridge.ReadPopulationOverrides(db));
                return Guard(() =>
                {
                    var stored = Stored(token, infos);
                    return Overview(Sources(stored, merges), stored, tier?.Id == "TW", limits.Rules, population);
                });
            }

            case "tt05.findings":
            {
                var check = PrepareCheck(token, db, p, tier?.Id == "TW");
                var limits = ReadLimits(db);
                return Guard(() =>
                {
                    var (source, _, findings) = check();
                    return Findings(source, findings, limits.Rules);
                });
            }

            case "tt05.finding":
            {
                var check = PrepareCheck(token, db, p, tier?.Id == "TW");
                var wanted = WantedFinding(p);
                return Guard(() => FindingDetail(check().Report, wanted));
            }

            case "tt05.merges":
            {
                var infos = Active(db);
                var merges = ReadMerges(db);
                return Guard(() => MergesJson(Stored(token, infos), merges));
            }

            case "tt05.setMerges":
            {
                // Ghi ngay trên luồng giao diện (nhỏ); phần nền chỉ trả lại danh sách.
                var merges = ParseMerges(p?["merges"]);
                db.Settings.Set(MergesKey, JsonSerializer.Serialize(merges, Tt05Json.Default.ListTt05FacilityMerge), time.GetUtcNow());
                var infos = Active(db);
                return Guard(() => MergesJson(Stored(token, infos), merges));
            }

            default:
                throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}");
        }
    }

    /// <summary><c>tt05.exportCheck</c> {id}: tệp Excel kết quả kiểm tra một tệp TT05, các ô có phát hiện tô đỏ.</summary>
    internal (SessionToken Token, Func<ExportFile> Build) BeginExportScoped(string method, JsonNode? p, Tier? tier)
    {
        if (!ExportMethods.Contains(method))
        {
            throw new BridgeException("unknown_method", "Lệnh không hợp lệ.");
        }

        if (tier?.Id == TierIds.Commune && method == "tt05.exportCheck") return BeginCommuneExport(p, tier);
        if (tier?.Id == TierIds.Commune && method == "tt05.exportCommune") return BeginCommuneReport(p, tier);
        EnsureTier(tier);
        if (method == "tt05.exportCommune") throw new BridgeException("data.forbidden", "Báo cáo này dùng ở tuyến xã.");
        var token = scope.Capture();
        var db = scope.Database(token);
        var folder = AnalysisBridge.ReadFolder(db.Settings.Get(AnalysisBridge.ExportFolderKey));
        if (method == "tt05.exportChart") return (token, PrepareChartExport(token, db, p, tier!, folder));
        if (method == "tt05.exportProvince") return (token, IsRegion(tier) ? PrepareRegionExport(token, db, p, tier, folder) : PrepareProvinceExport(token, db, p, tier, folder));
        if (method == "tt05.goalsTemplate") return (token, IsRegion(tier) ? PrepareRegionTemplate(db, p, tier, folder) : PrepareGoalsTemplate(db, tier, folder));
        var check = PrepareCheck(token, db, p, tier?.Id == "TW");
        var hidden = Hidden(db);
        var limits = ReadLimits(db);
        var load = PrepareSources(token, db, p, tier!, false);
        if (method == "tt05.exportSourceCases")
        {
            if (!CanReadSourceCodes(tier))
                throw new BridgeException("data.forbidden", "Tuyến hiện tại không được xuất mã ca.");
            if (p?["confirmed"] is not JsonValue consent || !consent.TryGetValue<bool>(out var yes) || !yes)
                throw new BridgeException("invalid_params", "Cần xác nhận xuất tệp có mã định danh.");
            var label = TierScope.Meta(tier, TierScope.InstituteVariant(tier, instituteBuild: false)).ShortLabel;
            return (token, () =>
            {
                var cases = Cases(load(), p);
                var bytes = Tt05SourceWorkbook.Cases(cases);
                scope.EnsureValid(token);
                return new ExportFile("tt05Cases", "TT05_Ca_da_dem.xlsx", bytes, 1, cases.Count, folder,
                    Identified: true, TierId: tier?.Id, TierLabel: label);
            });
        }
        return (token, () =>
        {
            var (source, other, report) = check();
            var label = other is null ? source.FileName : $"{source.FileName} · Đối chiếu C-01 với {other}";
            var bytes = Tt05CheckWorkbook.Build(source.Workbook, report.Findings, label, Tt05Catalog.Default, limits.Rules, report, load(), hidden);
            scope.EnsureValid(token);
            return new ExportFile("tt05Check", Tt05CheckWorkbook.SuggestedName(source.FileName), bytes, 11, report.Findings.Count(f => !hidden.Contains(f.Code)), folder);
        });
    }

    // Cùng lựa chọn và thứ tự tệp cho màn hình và Excel. Địa chỉ C-01 thuộc tệp chính.
    private Func<(Tt05Source Source, string? Other, Tt05Report Report)> PrepareCheck(
        SessionToken token, HeadDatabase db, JsonNode? p, bool national)
    {
        var id = Id(p);
        long? other = null;
        if (p?["compareId"] is { } node)
        {
            if (node is not JsonValue value || !value.TryGetValue<long>(out var second) || second == id)
            {
                throw new BridgeException("invalid_params", "Chọn tệp đối chiếu khác tệp đang kiểm tra.");
            }

            other = second;
        }

        var infos = Active(db);
        if (!infos.Any(i => i.Id == id) || other.HasValue && !infos.Any(i => i.Id == other))
            throw new BridgeException("data.missing", "Không có tệp TT05 này.");

        var merges = ReadMerges(db);
        var limits = ReadLimits(db);
        var population = Tt05Outside.PopulationSource(AnalysisBridge.ReadPopulationOverrides(db));
        var stamp = new JsonArray(national, id, other, Strings(infos.Select(i => i.Id.ToString(CultureInfo.InvariantCulture))),
            JsonSerializer.SerializeToNode(merges, Tt05Json.Default.ListTt05FacilityMerge), db.Settings.Get(ThresholdsKey), db.Settings.Get(AnalysisBridge.PopulationSettingKey)).ToJsonString();
        return Remember(token, stamp, () =>
        {
            var sources = Sources(Stored(token, infos), merges);
            var report = limits.Told(new Tt05Checks(sources, population).Run(id, national, other, limits.Rules));
            scope.EnsureValid(token);
            return (sources.Single(s => s.Id == id), sources.SingleOrDefault(s => s.Id == other)?.FileName, report);
        });
    }

    /// <summary>Kết quả kiểm gần nhất, để xem chi tiết từng phát hiện và xuất Excel không phải kiểm lại cả tệp. Khóa hồ sơ thì mất.</summary>
    private sealed record Checked(string Stamp, (Tt05Source Source, string? Other, Tt05Report Report) Result);

    private Func<(Tt05Source Source, string? Other, Tt05Report Report)> Remember(SessionToken token, string stamp, Func<(Tt05Source, string?, Tt05Report)> run) => () =>
    {
        if (lastCheck.TryGet(token, out var found) && found!.Stamp == stamp) return found.Result;
        var result = run();
        lastCheck.SetOrThrow(token, new(stamp, result));
        return result;
    };

    /// <summary>Số phép so gửi mỗi lần mở chi tiết. Một phát hiện của tệp toàn quốc có thể có hàng trăm phép so, mỗi phép hàng chục ô.</summary>
    private const int PairsPerPage = 10;

    private static (string Code, int Index, int From) WantedFinding(JsonNode? p)
    {
        int Read(string key) => p?[key] is JsonValue v && v.TryGetValue<int>(out var n) && n >= 0 ? n : throw new BridgeException("invalid_params", $"Thiếu tham số {key}.");
        return (Field(p, "code"), Read("index"), p?["from"] is null ? 0 : Read("from"));
    }

    /// <summary><c>tt05.finding</c> {id, compareId?, index, code, from?}: các phép so của một phát hiện, theo thứ tự trong <c>tt05.findings</c>.</summary>
    private static JsonObject FindingDetail(Tt05Report report, (string Code, int Index, int From) wanted)
    {
        if (wanted.Index >= report.Findings.Count || report.Findings[wanted.Index] is not { } f || f.Code != wanted.Code)
            throw new BridgeException("data.missing", "Kết quả kiểm tra đã đổi. Mở lại danh sách.");
        JsonArray Cells(IReadOnlyList<Tt05Cell> cells) => new(cells.Select(c => (JsonNode?)new JsonObject
        {
            ["sheet"] = c.Sheet, ["cell"] = c.Address, ["period"] = c.Period, ["name"] = c.Name, ["unit"] = c.Unit, ["minus"] = c.Sign < 0,
            ["value"] = c.Value is { } n ? Tt05Pair.Number(n) : c.Text ?? "trống", ["file"] = c.File,
        }).ToArray());
        return new JsonObject
        {
            ["total"] = f.Pairs.Count,
            ["pairs"] = new JsonArray(f.Pairs.Skip(wanted.From).Take(PairsPerPage).Select(x => (JsonNode?)new JsonObject
            {
                ["op"] = x.Op, ["left"] = x.Shown(true), ["right"] = x.Shown(false), ["leftName"] = x.Title(true), ["rightName"] = x.Title(false),
                ["percent"] = x.Percent, ["say"] = x.Say, ["must"] = x.Must, ["source"] = x.Source,
                ["leftCells"] = Cells(x.LeftCells), ["rightCells"] = Cells(x.RightCells),
            }).ToArray()),
        };
    }

    /// <summary>Tên ngắn của một phát hiện: tên riêng khi mọi phép so cùng một tên, còn lại là tên của quy tắc.</summary>
    private static string ShortName(Tt05Finding f, Tt05RuleSet rules)
    {
        var own = f.Pairs.Select(x => x.Short).Distinct().Take(2).ToArray();
        return own is [{ } one] ? one : rules.Rule(f.Code)?.Explanation.Short ?? f.Code;
    }

    /// <summary>Hai số ở cuối dòng danh sách. Không có phép so thì là giá trị lạ của ô (S-06), hoặc null.</summary>
    private static JsonObject? Brief(Tt05Finding f) => f.Pairs.Count > 0
        ? new() { ["left"] = f.Pairs[0].Shown(true), ["op"] = f.Pairs[0].Op, ["right"] = f.Pairs[0].Shown(false), ["count"] = f.Pairs.Count }
        : f.Code == "S-06" ? new() { ["left"] = f.Details[0].Split(" · ", 2)[^1], ["count"] = f.Cells.Count } : null;

    private static void EnsureTier(Tier? tier)
    {
        if (tier?.Id is not ("TINH" or "VIEN" or "TW"))
        {
            throw new BridgeException("data.forbidden", "Số liệu Thông tư 05 dùng ở tuyến Tỉnh, Viện và Trung ương.");
        }
    }

    private static long Id(JsonNode? p) =>
        p?["id"] is JsonValue v && v.TryGetValue<long>(out var id) ? id : throw new BridgeException("invalid_params", "Thiếu tham số id.");

    private sealed record StoredFile(DatasetInfo Info, IReadOnlyList<StoredDocument> Documents);

    private static List<DatasetInfo> Active(HeadDatabase db) =>
        db.Datasets.List(DatasetKinds.Tt05).Where(d => d.Active).OrderBy(d => d.Id).ToList();

    private List<StoredFile> Stored(SessionToken token, List<DatasetInfo> infos) =>
        scope.Read(token, reader => infos.Select(i =>
            new StoredFile(i, reader.Datasets.ReadDocuments(i.Id, reader.Revoked))).ToList());

    private static List<Tt05FacilityMerge> ReadMerges(HeadDatabase db)
    {
        if (db.Settings.Get(MergesKey) is not { } json)
        {
            return [];
        }

        try
        {
            return JsonSerializer.Deserialize(json, Tt05Json.Default.ListTt05FacilityMerge) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private static List<Tt05Source> Sources(IReadOnlyList<StoredFile> stored, IReadOnlyCollection<Tt05FacilityMerge> merges) =>
        stored.Select(s => new Tt05Source(
            s.Info.Id,
            s.Info.FileName,
            Tt05Units.ApplyMerges(WorkBridge.Tt05WorkbookOf(s.Documents), merges))).ToList();

    private static JsonObject Overview(IReadOnlyList<Tt05Source> sources, IReadOnlyList<StoredFile> stored, bool national, Tt05RuleSet rules, Tt05External population)
    {
        var combined = Tt05Combined.Combine(sources);
        var checks = new Tt05Checks(sources, population);
        var files = new JsonArray();
        foreach (var source in sources)
        {
            files.Add(FileJson(source, stored, checks.Run(source.Id, national, rules: rules).Findings));
        }

        return new JsonObject
        {
            ["files"] = files,
            ["periods"] = Strings(combined.Periods.Select(p => p.Label)),
            ["provinces"] = new JsonArray(combined.Provinces.Select(p => (JsonNode?)new JsonObject
            {
                ["name"] = p,
                ["facilities"] = Strings(combined.Facilities[p]),
            }).ToArray()),
            ["conflicts"] = new JsonArray(combined.Conflicts.Select(c => (JsonNode?)new JsonObject
            {
                ["period"] = c.Period,
                ["unit"] = c.Unit,
                ["files"] = Strings(c.Files),
                ["usedFile"] = c.UsedFile,
                ["sameValues"] = c.SameValues,
            }).ToArray()),
            ["rulesVersion"] = Tt05RuleSet.Default.Version,
        };
    }

    private static JsonObject FileJson(Tt05Source source, IReadOnlyList<StoredFile> stored, IReadOnlyList<Tt05Finding> findings) => new()
    {
        ["id"] = source.Id,
        ["fileName"] = source.FileName,
        ["importedAt"] = stored.First(s => s.Info.Id == source.Id).Info.ImportedAt,
        ["periods"] = Strings(source.Workbook.Labels()),
        ["readableSheets"] = source.Workbook.ReadableSheets,
        ["facilities"] = Tt05Units.HasFacilities(source.Workbook),
        ["findings"] = Counts(findings),
    };

    private static JsonObject Findings(Tt05Source source, Tt05Report report, Tt05RuleSet limits)
    {
        var findings = report.Findings;
        var coverage = new JsonObject();
        foreach (var (code, stat) in report.Coverage)
        {
            var reasons = new JsonObject();
            foreach (var (reason, count) in stat.Reasons) reasons[reason] = count;
            coverage[code] = new JsonObject { ["ran"] = stat.Ran, ["skipped"] = stat.Skipped, ["reasons"] = reasons };
        }
        var rules = limits.For(source.Workbook);
        return new JsonObject
        {
            ["id"] = source.Id,
            ["fileName"] = source.FileName,
            ["counts"] = Counts(findings),
            ["coverage"] = coverage,
            ["missing"] = Strings(report.Coverage.Values.SelectMany(c => c.MissingComparisons).Distinct()),
            ["notices"] = Strings(report.Notices.Except(report.Alerts)),
            ["alerts"] = Strings(report.Alerts),
            ["comparedRows"] = report.ComparedRows,
            ["sheets"] = new JsonArray(source.Workbook.Sheets.Where(s => !Tt05Communes.Absent(source.Workbook, s)).Select(s => (JsonNode?)new JsonObject
            {
                ["name"] = s.Shown,
                ["status"] = s.Status switch
                {
                    Tt05SheetStatus.Ok => "ok",
                    Tt05SheetStatus.Missing => "missing",
                    _ => "mismatch",
                },
                ["missingColumns"] = Strings(s.MissingColumns),
            }).ToArray()),
            ["findings"] = new JsonArray(findings.Select(f => (JsonNode?)new JsonObject
            {
                ["code"] = f.Code,
                ["level"] = f.Level.ToString(),
                ["title"] = rules.Rule(f.Code)?.Title ?? "",
                ["short"] = ShortName(f, rules),
                ["vs"] = Brief(f),
                ["name"] = f.Part ?? rules.Rule(f.Code)?.Explanation.Name ?? f.Code,
                ["sheet"] = f.Shown,
                ["topic"] = Tt05ColumnNames.Topic(f.Sheet),
                ["period"] = f.Period,
                ["unit"] = f.Unit,
                ["facility"] = f.IsFacility,
                ["cells"] = Strings(f.Cells),
                ["details"] = Strings(f.Details),
                ["sources"] = Strings(f.Sources),
            }).ToArray()),
        };
    }

    private static JsonObject MergesJson(IReadOnlyList<StoredFile> stored, IReadOnlyList<Tt05FacilityMerge> confirmed)
    {
        // Gợi ý tính trên tệp chưa ghép, để cặp đã xác nhận vẫn hiện (đánh dấu đã xác nhận).
        var suggestions = stored
            .SelectMany(s => Tt05Units.SuggestMerges(WorkBridge.Tt05WorkbookOf(s.Documents)))
            .Distinct()
            .ToList();
        return new JsonObject
        {
            ["suggestions"] = new JsonArray(suggestions.Select(m => (JsonNode?)MergeJson(m, confirmed.Contains(m))).ToArray()),
            ["confirmed"] = new JsonArray(confirmed.Select(m => (JsonNode?)MergeJson(m, true)).ToArray()),
        };
    }

    private static JsonObject MergeJson(Tt05FacilityMerge m, bool confirmed) => new()
    {
        ["province"] = m.Province,
        ["oldName"] = m.OldName,
        ["newName"] = m.NewName,
        ["confirmed"] = confirmed,
    };

    private static List<Tt05FacilityMerge> ParseMerges(JsonNode? node)
    {
        if (node is not JsonArray list)
        {
            throw new BridgeException("invalid_params", "Thiếu danh sách cặp ghép.");
        }

        var result = new List<Tt05FacilityMerge>();
        foreach (var item in list)
        {
            string Field(string name) =>
                item?[name] is JsonValue v && v.TryGetValue<string>(out var s) && s.Trim().Length > 0
                    ? s
                    : throw new BridgeException("invalid_params", "Cặp ghép không hợp lệ.");

            var merge = new Tt05FacilityMerge(Field("province"), Field("oldName"), Field("newName"));
            if (merge.OldName == merge.NewName)
            {
                throw new BridgeException("invalid_params", "Tên cũ và tên mới trùng nhau.");
            }

            if (!result.Contains(merge))
            {
                result.Add(merge);
            }
        }

        return result;
    }

    private static JsonObject Counts(IReadOnlyList<Tt05Finding> findings) => new()
    {
        ["L"] = findings.Count(f => f.Level == Tt05Level.L),
        ["R"] = findings.Count(f => f.Level == Tt05Level.R),
        ["T"] = findings.Count(f => f.Level == Tt05Level.T),
    };

    private static JsonArray Strings(IEnumerable<string> values) => new(values.Select(v => (JsonNode?)v).ToArray());
}
