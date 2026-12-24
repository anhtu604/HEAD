using System.Text;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Geo;
using Head.Engine.Text;

namespace Head.App;

internal sealed partial class WorkBridge
{
    private sealed record ImportSource(string Kind, string Name, string Hash, DateOnly ExportDate, int Year, ImportedTable Table);
    private sealed record PendingImport(string Id, ImportSource Source, DateTimeOffset Expires);
    private const string ColumnPrefix = "import.columnMap.";
    private static readonly TimeSpan PendingLifetime = TimeSpan.FromMinutes(15);
    private static readonly string[] Recommended = ["patientCode", "sex", "birth", "arv", "death", "status"];
    private readonly SessionCache<PendingImport> pending = new(SessionScope.For(session));

    internal static string Signature(IReadOnlyList<string> columns) => DatasetStore.Hash(Encoding.UTF8.GetBytes(
        string.Join('\n', columns.Select(TextNormalizer.HeaderSignatureKey).Order(StringComparer.Ordinal))))[..16];

    private static BridgeException InvalidMapping(string text) => new("invalid_params", text);

    private static IReadOnlyList<ColumnAssignment> ReadManual(JsonNode? node)
    {
        if (node is not JsonArray items)
        {
            throw InvalidMapping("Thiếu danh sách ghép cột.");
        }

        return items.Select(item =>
        {
            if (item is not JsonObject pair ||
                pair["column"] is not JsonValue c || !c.TryGetValue<string>(out var column) ||
                pair["field"] is not JsonValue f || !f.TryGetValue<string>(out var field))
            {
                throw InvalidMapping("Cặp ghép cột không hợp lệ.");
            }

            return new ColumnAssignment(column, field);
        }).ToArray();
    }

    internal static IReadOnlyList<ColumnAssignment> StoredManual(string? json) =>
        json is not null && JsonNode.Parse(json) is JsonObject map && map["manual"] is JsonArray array ? ReadManual(array) : [];

    private static JsonArray ManualJson(IReadOnlyList<ColumnAssignment> manual) =>
        new(manual.Select(m => (JsonNode)new JsonObject { ["column"] = m.Column, ["field"] = m.Field }).ToArray());

    private static string[] Missing(ColumnMap map, bool allowMissingDx = false)
    {
        List<string> missing = [];
        if (map.Province.Length == 0) missing.Add("province");
        if (map.Commune.Length == 0 && map.CommuneCode.Length == 0) missing.Add("commune");
        if (!allowMissingDx && map.Dx.Length == 0) missing.Add("dx"); // LECH-40
        return [.. missing];
    }

    private static void Validate(ImportedTable table, IReadOnlyList<ColumnAssignment> manual, bool edit, bool allowMissingDx)
    {
        var auto = ColumnMap.Detect(table.Columns);
        if (manual.Any(m => !ManualColumns.Names.ContainsKey(m.Field) || !table.Columns.Contains(m.Column, StringComparer.Ordinal)))
        {
            throw InvalidMapping("Có trường hoặc cột không tồn tại trong tệp.");
        }

        if (manual.GroupBy(m => m.Column).Any(g => g.Count() > 1) ||
            manual.GroupBy(m => m.Field).Any(g => g.Count() > (g.Key == "arvEnd" ? ManualColumns.Names[g.Key].Length : 1)))
        {
            throw InvalidMapping("Có cột hoặc trường được ghép nhiều lần.");
        }

        foreach (var m in manual)
        {
            if (!edit && (m.Field == "arvEnd" ? auto.ArvEnd.Count > 0
                : ManualColumns.Detected(auto, m.Field).Length > 0 && ManualColumns.Detected(auto, m.Field) != m.Column))
            {
                throw InvalidMapping("Chỉ được ghép đè trong chế độ xem và sửa.");
            }

            if (ManualColumns.Names.Keys.Any(key => key != m.Field &&
                (key == "arvEnd" ? auto.ArvEnd.Contains(m.Column) : ManualColumns.Detected(auto, key) == m.Column)))
            {
                throw InvalidMapping("Cột đã được dùng cho trường khác.");
            }
        }

        if (Missing(ColumnMap.Detect(ManualColumns.Apply(table, manual).Columns), allowMissingDx).Length > 0)
        {
            throw InvalidMapping("Chưa ghép đủ cột bắt buộc.");
        }
    }

    public void ClearPending(SessionToken token)
    {
        if (!SessionScope.For(session).TryRunLocked(token, () => { pending.SetLocked(null); pendingCommune.SetLocked(null); }))
        {
            throw SessionScope.Locked();
        }
    }

    internal Func<JsonNode?> BeginHivImport(SessionToken token, string path, AnalysisBridge analysis)
    {
        var scope = SessionScope.For(session);
        var source = ReadImport(DatasetKinds.HivInfo, path);
        if (source.Table.Rows.Count == 0)
        {
            throw new BridgeException("file.invalid", "Tệp không có dòng dữ liệu nào.");
        }

        var key = ColumnPrefix + Signature(source.Table.Columns);
        var saved = scope.Read(token, r => r.Settings.Get(key));
        var auto = ColumnMap.Detect(source.Table.Columns);
        if (saved is not null)
        {
            var entry = JsonNode.Parse(saved)!;
            // Dấu bộ tiêu đề không phân biệt dấu/chữ hoa. Đổi tên lưu về đúng tiêu đề hiện tại khi khóa duy nhất.
            var manual = ReadManual(entry["manual"]).Select(m =>
            {
                var matching = source.Table.Columns.Where(c => TextNormalizer.HeaderSignatureKey(c) == TextNormalizer.HeaderSignatureKey(m.Column)).ToArray();
                return !source.Table.Columns.Contains(m.Column) && matching.Length == 1 ? m with { Column = matching[0] } : m;
            }).ToArray();
            try
            {
                Validate(source.Table, manual, edit: true, entry["allowMissingDx"]?.GetValue<bool>() ?? false);
                var mapped = BuildImport(source, manual);
                return () =>
                {
                    scope.EnsureValid(token);
                    var result = FinishMapped(token, mapped, manual.Length, analysis);
                    scope.Database(token).Settings.Set(key, saved, time.GetUtcNow());
                    result["reusedMapping"] = true;
                    return result;
                };
            }
            catch (BridgeException ex) when (ex.Code == "invalid_params")
            {
                // Một cách ghép cũ có thể mơ hồ nếu nhiều tiêu đề có cùng khóa chuẩn hóa.
            }
        }

        if (Missing(auto).Length == 0)
        {
            var plan = BuildImport(source, []);
            return () => FinishMapped(token, plan, 0, analysis);
        }

        var id = Guid.NewGuid().ToString("N");
        var view = Describe(source.Name, source.Table, []);
        view["needsMapping"] = true;
        view["pending"] = id;
        return () =>
        {
            pending.SetOrThrow(token, new PendingImport(id, source, time.GetUtcNow() + PendingLifetime));
            _ = ExpirePending(token, id);
            return view;
        };
    }

    private async Task ExpirePending(SessionToken token, string id)
    {
        await Task.Delay(PendingLifetime, time).ConfigureAwait(false);
        SessionScope.For(session).TryRunLocked(token, () =>
        {
            if (pending.ValueLocked?.Id == id) pending.SetLocked(null);
        });
    }

    private PendingImport RequirePending(SessionToken token, JsonNode? p)
    {
        var id = Required(p, "pending");
        var current = pending.GetOrDefault(token);
        if (current is not null && current.Expires <= time.GetUtcNow())
        {
            pending.Clear();
            current = null;
        }

        return current is not null && current.Id == id ? current
            : throw new BridgeException("data.pendingGone", "Tệp đang chờ đã hết hạn hoặc đã bị bỏ. Chọn lại tệp.");
    }

    internal Func<JsonNode?> PrepareMapped(SessionToken token, JsonNode? p, AnalysisBridge analysis)
    {
        var current = RequirePending(token, p);
        var manual = ReadManual(p?["manual"]);
        var allow = p?["allowMissingDx"]?.GetValue<bool>() == true;
        var save = p?["save"]?.GetValue<bool>() == true;
        Validate(current.Source.Table, manual, edit: false, allow);
        var plan = BuildImport(current.Source, manual);
        return () =>
        {
            RequirePending(token, p);
            var result = FinishMapped(token, plan, manual.Count, analysis);
            pending.Clear();
            if (save) SaveMapping(current.Source.Table.Columns, manual, allow);
            return result;
        };
    }

    private JsonObject FinishMapped(SessionToken token, ImportPlan plan, int count, AnalysisBridge analysis)
    {
        SessionScope.For(session).EnsureValid(token);
        var result = CommitImport(plan);
        analysis.Forget();
        analysis.Adopt(token, result["dataset"]!["id"]!.GetValue<long>(), plan.CurrentYear, plan.Intake);
        result["appliedManual"] = count;
        AuditMapping(count);
        return result;
    }

    private JsonObject CancelMapping(JsonNode? p)
    {
        var token = SessionScope.For(session).Capture();
        if (pending.GetOrDefault(token)?.Id == Required(p, "pending")) pending.Clear();
        if (pendingCommune.GetOrDefault(token)?.Id == Required(p, "pending")) pendingCommune.Clear();
        return new JsonObject { ["cancelled"] = true };
    }

    private DatasetInfo ActiveMappingDataset(JsonNode? p)
    {
        var id = p?["id"]?.GetValue<long>() ?? throw InvalidMapping("Thiếu mã bộ dữ liệu.");
        var info = session.Database.Datasets.Active(DatasetKinds.HivInfo);
        return info?.Id == id ? info : throw new BridgeException("data.missing", "Không có bộ HIV INFO đang dùng.");
    }

    internal (SessionToken Token, Func<JsonNode?> Compute) BeginColumns(JsonNode? p)
    {
        var scope = SessionScope.For(session);
        var token = scope.Capture();
        var info = ActiveMappingDataset(p);
        return (token, () =>
        {
            var table = scope.Read(token, r => r.Datasets.ReadTable(info, r.Revoked));
            return Describe(info.FileName, table, StoredManual(info.ColumnMap));
        });
    }

    internal JsonObject SetColumns(JsonNode? p)
    {
        var info = ActiveMappingDataset(p);
        var table = new ImportedTable(null, info.Columns, []);
        var manual = ReadManual(p?["manual"]);
        var effective = ColumnMap.Detect(ManualColumns.Apply(table, StoredManual(info.ColumnMap)).Columns);
        var allow = effective.Dx.Length == 0;
        Validate(table, manual, edit: true, allow);
        var map = new JsonObject { ["manual"] = ManualJson(manual) };
        var newMap = ColumnMap.Detect(ManualColumns.Apply(table, manual).Columns);
        foreach (var (key, value) in newMap.Entries())
        {
            map[key] = value is IReadOnlyList<string> list ? new JsonArray(list.Select(x => (JsonNode?)x).ToArray()) : value.ToString();
        }

        if (!session.Database.Datasets.SetColumnMap(info.Id, map.ToJsonString()))
        {
            throw new BridgeException("data.missing", "Không có bộ HIV INFO đang dùng.");
        }

        if (p?["save"]?.GetValue<bool>() == true) SaveMapping(info.Columns, manual, allow);
        AuditMapping(manual.Count);
        return new JsonObject { ["appliedManual"] = manual.Count };
    }

    private void AuditMapping(int count)
    {
        if (count > 0)
        {
            session.Database.Audit.Append("dataset.columnsMapped", new JsonObject { ["count"] = count }.ToJsonString(), time.GetUtcNow());
        }
    }

    private void SaveMapping(IReadOnlyList<string> columns, IReadOnlyList<ColumnAssignment> manual, bool allow)
    {
        var now = time.GetUtcNow();
        var settings = session.Database.Settings;
        var key = ColumnPrefix + Signature(columns);
        var entry = new JsonObject
        {
            ["columns"] = columns.Count, ["manual"] = ManualJson(manual),
            ["savedAt"] = now.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture),
        };
        if (allow) entry["allowMissingDx"] = true;
        settings.Set(key, entry.ToJsonString(), now);
        var saved = settings.ListPrefix(ColumnPrefix);
        foreach (var (old, _) in saved.Where(x => x.Key != key).Take(Math.Max(0, saved.Count - 50)))
        {
            settings.Remove(old);
        }
    }

    private JsonArray SavedColumns() => new(session.Database.Settings.ListPrefix(ColumnPrefix).Reverse().Select(item =>
    {
        var entry = JsonNode.Parse(item.Value)!.AsObject();
        entry["id"] = item.Key[ColumnPrefix.Length..];
        entry["labels"] = new JsonObject(ReadManual(entry["manual"]).Select(m => m.Field).Distinct()
            .Select(field => KeyValuePair.Create(field, (JsonNode?)Label(field))));
        return (JsonNode)entry;
    }).ToArray());

    private JsonObject RemoveSavedColumns(JsonNode? p)
    {
        var id = Required(p, "id");
        if (id.Length != 16 || !id.All(char.IsAsciiHexDigit)) throw InvalidMapping("Dấu bộ tiêu đề không hợp lệ.");
        session.Database.Settings.Remove(ColumnPrefix + id);
        return new JsonObject { ["removed"] = true };
    }

    private static string Label(string key) => key switch
    {
        "province" => "Tỉnh/TP hiện tại", "commune" => "Xã/Phường hiện tại", "dx" => "Ngày XNKĐ",
        "screeningProvince" => "Tỉnh sàng lọc", _ => ManualColumns.Names[key][0],
    };

    private static JsonObject Describe(string fileName, ImportedTable table, IReadOnlyList<ColumnAssignment> manual)
    {
        var catalog = AreaCatalog.Default.Provinces;
        var areas = catalog.SelectMany(p => p.Communes.SelectMany(c => new[] { c.Code, TextNormalizer.AlnumKey(c.Name) })
            .Concat([p.Code, TextNormalizer.AlnumKey(p.Name)])).ToHashSet(StringComparer.Ordinal);
        var auto = ColumnMap.Detect(table.Columns);
        var map = ColumnMap.Detect(ManualColumns.Apply(table, manual).Columns);
        return new JsonObject
        {
            ["fileName"] = fileName,
            ["rows"] = table.Rows.Count,
            ["manual"] = ManualJson(manual),
            ["missing"] = new JsonArray(Missing(map).Select(x => (JsonNode?)x).ToArray()),
            ["columns"] = new JsonArray(table.Columns.Select((name, i) =>
            {
                int filled = 0, dates = 0, places = 0;
                foreach (var row in table.Rows)
                {
                    var value = row.Get(i);
                    if (string.IsNullOrWhiteSpace(value)) continue;
                    filled++;
                    if (Head.Engine.Intake.DateColumnCheck.IsReadableDate(value)) dates++;
                    if (areas.Contains(TextNormalizer.AlnumKey(value))) places++;
                }

                return (JsonNode)new JsonObject
                {
                    ["name"] = name, ["filled"] = filled,
                    ["dateShare"] = filled == 0 ? 0d : (double)dates / filled,
                    ["areaShare"] = filled == 0 ? 0d : (double)places / filled,
                };
            }).ToArray()),
            ["fields"] = new JsonArray(ManualColumns.Names.Keys.Select(key =>
            {
                var required = key is "province" or "commune" or "communeCode" or "dx";
                var found = key == "arvEnd" ? auto.ArvEnd : [ManualColumns.Detected(auto, key)];
                return (JsonNode)new JsonObject
                {
                    ["key"] = key, ["label"] = Label(key), ["required"] = required,
                    ["group"] = required ? "required" : Recommended.Contains(key) ? "recommended" : "other",
                    ["column"] = found.FirstOrDefault() ?? "",
                    ["columns"] = new JsonArray(found.Where(x => x.Length > 0).Select(x => (JsonNode?)x).ToArray()),
                };
            }).ToArray()),
        };
    }
}
