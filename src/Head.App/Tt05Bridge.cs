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
/// quy tắc ở luồng nền. Mọi kết quả chỉ có số tổng hợp và tên địa bàn, cơ sở; không có định danh người nhiễm.
/// </summary>
internal sealed class Tt05Bridge
{
    /// <summary>Khóa cài đặt lưu các cặp ghép cơ sở đã xác nhận (QĐ-T12).</summary>
    internal const string MergesKey = "tt05.merges";

    private readonly SessionScope scope;
    private readonly TimeProvider time;

    public Tt05Bridge(SessionManager session, TimeProvider? clock = null)
    {
        scope = SessionScope.For(session);
        time = clock ?? TimeProvider.System;
    }

    public static bool Handles(string method) => method.StartsWith("tt05.", StringComparison.Ordinal);

    /// <summary>Lệnh xuất tệp: lưu qua hộp thoại chọn thư mục như các tệp xuất khác.</summary>
    internal static readonly IReadOnlySet<string> ExportMethods = new HashSet<string>(StringComparer.Ordinal) { "tt05.exportCheck" };

    /// <summary>Bước 1, trên luồng giao diện: kiểm tra tuyến, tham số, đọc tài liệu đã lưu. Trả phần tính ở luồng nền.</summary>
    internal (SessionToken Token, Func<JsonNode?> Compute) BeginScoped(string method, JsonNode? p, Tier? tier)
    {
        EnsureTier(tier);
        var token = scope.Capture();
        var db = scope.Database(token);
        switch (method)
        {
            case "tt05.overview":
            {
                var stored = Stored(db);
                var merges = ReadMerges(db);
                return (token, () => Overview(Sources(stored, merges), stored, tier?.Id == "TW"));
            }

            case "tt05.findings":
            {
                var check = PrepareCheck(db, p, tier?.Id == "TW");
                return (token, () =>
                {
                    var (source, _, findings) = check();
                    return Findings(source, findings);
                });
            }

            case "tt05.merges":
            {
                var stored = Stored(db);
                var merges = ReadMerges(db);
                return (token, () => MergesJson(stored, merges));
            }

            case "tt05.setMerges":
            {
                // Ghi ngay trên luồng giao diện (nhỏ); phần nền chỉ trả lại danh sách.
                var merges = ParseMerges(p?["merges"]);
                db.Settings.Set(MergesKey, JsonSerializer.Serialize(merges, Tt05Json.Default.ListTt05FacilityMerge), time.GetUtcNow());
                var stored = Stored(db);
                return (token, () => MergesJson(stored, merges));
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

        EnsureTier(tier);
        var token = scope.Capture();
        var db = scope.Database(token);
        var check = PrepareCheck(db, p, tier?.Id == "TW");
        var folder = AnalysisBridge.ReadFolder(db.Settings.Get(AnalysisBridge.ExportFolderKey));
        return (token, () =>
        {
            var (source, other, findings) = check();
            var label = other is null ? source.FileName : $"{source.FileName} · Đối chiếu C-01 với {other}";
            var bytes = Tt05CheckWorkbook.Build(source.Workbook, findings, label);
            scope.EnsureValid(token);
            return new ExportFile("tt05Check", Tt05CheckWorkbook.SuggestedName(source.FileName), bytes, 10, findings.Count, folder);
        });
    }

    // Cùng lựa chọn và thứ tự tệp cho màn hình và Excel. Địa chỉ C-01 thuộc tệp chính.
    private static Func<(Tt05Source Source, string? Other, IReadOnlyList<Tt05Finding> Findings)> PrepareCheck(
        HeadDatabase db, JsonNode? p, bool national)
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

        var stored = Stored(db, d => d.Id == id || d.Id == other).OrderByDescending(s => s.Info.Id == id).ToList();
        if (stored.Count != (other.HasValue ? 2 : 1))
        {
            throw new BridgeException("data.missing", "Không có tệp TT05 này.");
        }

        var merges = ReadMerges(db);
        return () =>
        {
            var sources = Sources(stored, merges);
            var source = sources[0];
            var findings = Tt05Checker.Check(source.Workbook, Tt05RuleSet.Default, national);
            if (sources.Count == 1)
            {
                return (source, null, findings);
            }

            var cross = Tt05Checker.CrossCheck(source.Workbook, sources[1].Workbook);
            return (source, sources[1].FileName, [.. findings, .. cross]);
        };
    }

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

    private static List<StoredFile> Stored(HeadDatabase db, Func<DatasetInfo, bool>? include = null) =>
        db.Datasets.List(DatasetKinds.Tt05).Where(d => d.Active && (include is null || include(d))).OrderBy(d => d.Id)
            .Select(d => new StoredFile(d, db.Datasets.LoadDocuments(d.Id)))
            .ToList();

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

    private static JsonObject Overview(IReadOnlyList<Tt05Source> sources, IReadOnlyList<StoredFile> stored, bool national)
    {
        var combined = Tt05Combined.Combine(sources);
        var files = new JsonArray();
        foreach (var source in sources)
        {
            var findings = Tt05Checker.Check(source.Workbook, Tt05RuleSet.Default, national);
            files.Add(new JsonObject
            {
                ["id"] = source.Id,
                ["fileName"] = source.FileName,
                ["importedAt"] = stored.First(s => s.Info.Id == source.Id).Info.ImportedAt,
                ["periods"] = Strings(source.Workbook.Labels()),
                ["readableSheets"] = source.Workbook.ReadableSheets,
                ["facilities"] = Tt05Units.HasFacilities(source.Workbook),
                ["findings"] = Counts(findings),
            });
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

    private static JsonObject Findings(Tt05Source source, IReadOnlyList<Tt05Finding> findings)
    {
        var rules = Tt05RuleSet.Default;
        return new JsonObject
        {
            ["id"] = source.Id,
            ["fileName"] = source.FileName,
            ["counts"] = Counts(findings),
            ["sheets"] = new JsonArray(source.Workbook.Sheets.Select(s => (JsonNode?)new JsonObject
            {
                ["name"] = s.Name,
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
                ["sheet"] = f.Sheet,
                ["period"] = f.Period,
                ["unit"] = f.Unit,
                ["cells"] = Strings(f.Cells),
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
