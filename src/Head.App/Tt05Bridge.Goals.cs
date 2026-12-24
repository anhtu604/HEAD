using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;
using Head.Import;
using Head.Import.Xlsx;
using Head.Session;

namespace Head.App;

/// <summary>
/// Màn Chỉ tiêu và số ước tính của tuyến Tỉnh (G13). <c>tt05.goals</c>: mọi số đã lưu. <c>tt05.goalsImport</c>: đọc tệp Excel ba trang,
/// trả danh sách số để người dùng xem lại, chưa ghi gì. <c>tt05.saveGoals</c>: một lệnh lưu cho cả sửa tay lẫn tệp Excel; kiểm hết rồi
/// mới ghi một lần. <c>tt05.goalsTemplate</c>: tệp mẫu.
/// Chỉ tiêu ở kho mới <c>tt05.targets</c>; số người nhiễm ở kho chung của <see cref="AnalysisBridge.ReadPlhiv"/>, bốn nhóm vẫn ở <c>tt05.estimates</c>.
/// </summary>
internal sealed partial class Tt05Bridge
{
    internal const string TargetsKey = "tt05.targets";
    private static readonly string[] Kinds = ["target", "plhiv", "group"];

    /// <summary>Hộp thoại chọn tệp của cửa sổ, gọi từ luồng nền như các lệnh nạp khác.</summary>
    internal Func<string[]?>? PickGoalsFile { get; set; }

    internal static List<Tt05Target> ReadTargets(HeadDatabase db)
    {
        if (db.Settings.Get(TargetsKey) is not { } json) return [];
        try
        {
            return (JsonSerializer.Deserialize(json, Tt05Json.Default.ListTt05Target) ?? [])
                .Where(t => t is { Province: not null, Date: not null, Value: > 0, Row: >= 1 } && t.Row <= Tt05Goals.Names.Count && Math.Floor(t.Value) == t.Value)
                .GroupBy(t => (t.Province, t.Year, t.Row)).Select(g => g.Last()).ToList();
        }
        catch (JsonException)
        {
            return [];
        }
    }

    /// <summary>Các số đang lưu của một tỉnh, ở cả ba kho.</summary>
    private sealed record Saved(string Name, string Code, List<Tt05Target> Targets, List<AnalysisBridge.StoredPlhiv> Plhiv, List<AnalysisBridge.StoredPlhiv> Parts, List<Tt05TypedEstimate> Groups)
    {
        /// <summary>Số người nhiễm đã lưu, mỗi năm một mục: số được dùng, hoặc các số khác nhau chờ người dùng giữ lại một.</summary>
        public List<(int? Year, PlhivChoice Choice)> PlhivYears { get; } =
            [.. Plhiv.GroupBy(e => e.Number.Year).OrderByDescending(g => g.Key ?? 0).Select(g => (g.Key, PlhivEstimate.Pick(g.Select(e => e.Number))))];

        /// <summary>Các số khác nhau của một năm; không vướng thì null.</summary>
        public PlhivChoice? Conflict(Tt05GoalKind kind, int? year) =>
            kind == Tt05GoalKind.Plhiv && PlhivYears.Find(p => p.Year == year).Choice is { Conflict.Count: > 0 } c ? c : null;

        /// <summary>Số đã lưu của một mục và nguồn của nó.</summary>
        public (double? Value, string Source) At(Tt05GoalKind kind, int? year, string key) => kind switch
        {
            Tt05GoalKind.Target => (Targets.Find(t => t.Year == year && t.Row.ToString(CultureInfo.InvariantCulture) == key)?.Value, ""),
            Tt05GoalKind.Plhiv => PlhivYears.Find(p => p.Year == year).Choice?.Number is { } n ? (n.Value, n.Source) : (null, ""),
            _ => Groups.Find(g => g.Year == year && g.Group == key) is { } g ? (g.Value, g.Source) : (null, ""),
        };
    }

    private static Saved SavedOf(HeadDatabase db, Tier? tier)
    {
        var own = ReportProvince(tier);
        var name = TierScope.ProvinceShortName(own.Name);
        var plhiv = AnalysisBridge.ReadPlhiv(db);
        return new(name, own.Code, [.. ReadTargets(db).Where(t => t.Province == own.Code)], AnalysisBridge.PlhivOf(plhiv, name), [.. plhiv.Where(e => PlhivArea.IsPartOf(e.Area, own.Code))],
            [.. ReadEstimates(db).Where(e => e.Province == own.Code)]);
    }

    private JsonObject GoalsJson(HeadDatabase db, Tier? tier)
    {
        var s = SavedOf(db, tier);
        var year = time.GetUtcNow().AddHours(7).Year;
        return new JsonObject
        {
            ["province"] = s.Name,
            ["scope"] = Tt05Estimates.Former(s.Name).Count > 1 ? Tt05Estimates.Scope(s.Name) : null,
            ["years"] = new JsonArray(new[] { year - 1, year, year + 1 }.Concat(s.Targets.Select(t => t.Year)).Concat(s.Groups.Select(g => g.Year)).Concat(s.Plhiv.Select(p => p.Number.Year).OfType<int>())
                .Distinct().OrderDescending().Select(y => (JsonNode?)y).ToArray()),
            ["year"] = s.Targets.Count > 0 ? s.Targets.Max(t => t.Year) : year,
            ["names"] = Strings(Tt05Goals.Names),
            ["targets"] = new JsonArray(s.Targets.Select(t => (JsonNode?)new JsonObject { ["year"] = t.Year, ["key"] = $"{t.Row}", ["value"] = Tt05Text.Number(t.Value) }).ToArray()),
            ["plhiv"] = new JsonArray(s.PlhivYears.Select(y => (JsonNode?)PlhivYearJson(y.Year, y.Choice, s.Plhiv)).ToArray()),
            ["plhivParts"] = PlhivParts(s.Parts),
            ["groups"] = new JsonArray(s.Groups.OrderByDescending(g => g.Year).Select(g => (JsonNode?)new JsonObject
            {
                ["year"] = g.Year, ["key"] = g.Group, ["value"] = Tt05Text.Number(g.Value), ["source"] = g.Source, ["date"] = g.Day,
            }).ToArray()),
            ["groupNames"] = new JsonArray(Tt05Estimates.Groups.Select(g => (JsonNode?)new JsonObject { ["id"] = g.Id, ["name"] = g.Name }).ToArray()),
        };
    }

    private static JsonArray PlhivParts(IEnumerable<AnalysisBridge.StoredPlhiv> parts) => Strings(parts.OrderBy(e => e.Key, StringComparer.Ordinal).Select(e =>
        $"Đã có số nhập cho {string.Join(", ", PlhivArea.Names(e.Area))}{(e.Number.Year is { } y ? $", năm {y}" : "")}: {Tt05Text.Number(e.Number.Value)}. Chưa dùng vì chưa gồm cả tỉnh hiện nay."));

    /// <summary>Số người nhiễm của một năm: số được dùng, hoặc các số khác nhau kèm tên đã lưu.</summary>
    private static JsonObject PlhivYearJson(int? year, PlhivChoice choice, IEnumerable<AnalysisBridge.StoredPlhiv> own)
    {
        static JsonObject Plhiv(PlhivEstimate e) => new() { ["year"] = e.Year, ["value"] = Tt05Text.Number(e.Value), ["source"] = e.Source, ["date"] = Day(e.Date) };
        return choice.Number is { } n ? Plhiv(n) : new JsonObject
        {
            ["year"] = year, ["value"] = "", ["source"] = "", ["date"] = "",
            ["conflict"] = new JsonObject
            {
                ["text"] = $"Có {choice.CountText} số khác nhau, giữ lại một số.",
                ["numbers"] = new JsonArray(own.Where(e => e.Number.Year == year).OrderBy(e => e.Key, StringComparer.Ordinal).Select(e =>
                {
                    var number = Plhiv(e.Number);
                    number["area"] = string.Join(", ", PlhivArea.Names(e.Area));
                    return (JsonNode?)number;
                }).ToArray()),
            },
        };
    }

    private static string Day(string iso) => DateOnly.TryParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) : "";

    private static string GoalName(Tt05GoalKind kind, string key) => kind switch
    {
        Tt05GoalKind.Target => Tt05Goals.Names[int.Parse(key, CultureInfo.InvariantCulture) - 1],
        Tt05GoalKind.Plhiv => "Số người nhiễm ước tính",
        _ => Tt05Estimates.Groups.First(g => g.Id == key).Name,
    };

    private Func<ExportFile> PrepareGoalsTemplate(HeadDatabase db, Tier? tier, string? folder)
    {
        var s = SavedOf(db, tier);
        var year = time.GetUtcNow().AddHours(7).Year;
        return () => new ExportFile("tt05Goals", $"Chi_tieu_uoc_tinh_{Nd30Tier.FileSlug(s.Name)}.xlsx",
            Tt05GoalWorkbook.Build(s.Name, [year - 1, year], s.Targets, [.. s.PlhivYears.Select(y => y.Choice.Number).OfType<PlhivEstimate>()], s.Groups), 3, 0, folder);
    }

    private Func<JsonNode?> PrepareGoalsImport(HeadDatabase db, Tier? tier)
    {
        // Chụp số đã lưu trên luồng giao diện; phần đọc tệp chạy ở luồng nền.
        Func<Head.Domain.Tables.RawWorkbook, (IReadOnlyList<Tt05GoalItem>, IReadOnlyList<Tt05GoalError>, Func<Tt05GoalItem, JsonObject?>)> read;
        if (IsRegion(tier))
        {
            var region = RegionSavedOf(db, tier);
            read = book => ReadRegionFile(book, region);
        }
        else
        {
            var own = SavedOf(db, tier);
            read = book =>
            {
                var (found, wrong) = Tt05GoalFile.Read(book, own.Name);
                return (found, wrong, i =>
                {
                    var (old, source) = own.At(i.Kind, i.Year, i.Key);
                    return ImportRow(i, Tt05GoalFile.Sheets[(int)i.Kind], GoalName(i.Kind, i.Key), old, source, own.Conflict(i.Kind, i.Year));
                });
            };
        }

        var pick = PickGoalsFile ?? throw new BridgeException("unknown_method", "Không mở được hộp thoại chọn tệp.");
        return () =>
        {
            if (pick() is not { Length: > 0 } paths || string.IsNullOrEmpty(paths[0])) return new JsonObject { ["cancelled"] = true };
            var file = new FileInfo(paths[0]);
            Head.Domain.Tables.RawWorkbook book;
            try
            {
                if (file.Length > MaxGoalsBytes) throw new BridgeException("data.invalid", "Tệp lớn hơn 10 MB, không phải tệp mẫu chỉ tiêu.");
                book = SpreadsheetImport.ReadWorkbook(File.ReadAllBytes(file.FullName));
            }
            catch (Exception ex) when (ex is SpreadsheetReadException or IOException or UnauthorizedAccessException or InvalidDataException)
            {
                throw new BridgeException("data.invalid", "Không đọc được tệp. Tệp phải là .xlsx, không đặt mật khẩu và đang không bị khóa.");
            }

            var (items, errors, row) = read(book);
            var same = 0;
            var rows = new JsonArray();
            foreach (var i in items)
            {
                if (row(i) is { } changed) rows.Add(changed);
                else same++;
            }

            return new JsonObject
            {
                ["fileName"] = file.Name,
                ["years"] = new JsonArray(items.Select(i => i.Year).Distinct().Order().Select(y => (JsonNode?)y).ToArray()),
                ["same"] = same,
                ["items"] = rows,
                ["errors"] = new JsonArray(errors.Select(e => (JsonNode?)new JsonObject { ["sheet"] = e.Sheet, ["cell"] = e.Cell, ["message"] = e.Message }).ToArray()),
            };
        };
    }

    /// <summary>Một số trong tệp để người dùng xem lại; giống số đã lưu thì null.</summary>
    private static JsonObject? ImportRow(Tt05GoalItem i, string sheet, string name, double? old, string oldSource, PlhivChoice? clash)
    {
        // Ô nguồn trống không xóa nguồn đã lưu khi số không đổi.
        if (old == i.Value && (i.Source.Length == 0 || i.Source == oldSource)) return null;
        return new JsonObject
        {
            ["kind"] = Kinds[(int)i.Kind], ["sheet"] = sheet, ["cell"] = i.Cell, ["year"] = i.Year, ["key"] = i.Key, ["name"] = name,
            ["old"] = clash?.Values ?? (old is { } o ? Tt05Text.Number(o) : null), ["value"] = Tt05Text.Number(i.Value), ["source"] = i.Source, ["oldSource"] = oldSource,
            ["conflict"] = clash is not null || old is { } before && before != i.Value,
        };
    }

    /// <summary>Số và nguồn của một mục gửi lên lưu, sau khi kiểm.</summary>
    private static (double? Value, string Source) TypedNumber(JsonNode? item, string name)
    {
        var source = string.Join(' ', Field(item, "source").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));
        if (item?["value"] is not JsonValue cell || !cell.TryGetValue<string>(out var text) || !Tt05Estimates.TryRead(text, out var value)) throw new BridgeException("invalid_params", $"{name}: {Tt05Estimates.NotANumber}");
        if (value is null && source.Length > 0) throw new BridgeException("invalid_params", $"{name}: {Tt05Estimates.SourceOnly}.");
        if (source.Length > Tt05Estimates.MaxSource) throw new BridgeException("invalid_params", $"{name}: nguồn dài quá {Tt05Estimates.MaxSource} ký tự.");
        return (value, source);
    }

    private const long MaxGoalsBytes = 10L * 1024 * 1024;

    /// <summary>{ items: [{ kind, year, key, value, source }] }. Giá trị trống là xóa số đã lưu. Năm null chỉ dùng cho số người nhiễm cũ chưa ghi năm.</summary>
    private void SaveGoals(HeadDatabase db, JsonNode? p, Tier? tier)
    {
        var s = SavedOf(db, tier);
        if (p?["items"] is not JsonArray { Count: > 0 } items) throw new BridgeException("invalid_params", "Không có số nào cần lưu.");
        var now = time.GetUtcNow();
        var today = now.AddHours(7).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var changes = new List<(Tt05GoalKind Kind, int? Year, string Key, double? Value, string Source)>();
        foreach (var item in items)
        {
            var kind = Array.IndexOf(Kinds, Field(item, "kind")) is >= 0 and var k ? (Tt05GoalKind)k : throw new BridgeException("invalid_params", "Loại số không hợp lệ.");
            var key = kind == Tt05GoalKind.Plhiv ? "" : Field(item, "key");
            if (kind == Tt05GoalKind.Target && !(int.TryParse(key, NumberStyles.None, CultureInfo.InvariantCulture, out var row) && row >= 1 && row <= Tt05Goals.Names.Count && key == $"{row}")
                || kind == Tt05GoalKind.Group && !Tt05Estimates.Groups.Any(g => g.Id == key))
                throw new BridgeException("invalid_params", "Dòng chỉ tiêu hoặc nhóm không hợp lệ.");
            int? year = kind == Tt05GoalKind.Plhiv && item?["year"] is null ? null : EstimateYear(item);
            var name = GoalName(kind, key) + (year is null ? "" : $" năm {year}");
            var clash = s.Conflict(kind, year) is not null;
            if (year is null && !clash && s.At(kind, null, "").Value is null) throw new BridgeException("invalid_params", $"{name}: cần ghi năm.");
            var (value, source) = TypedNumber(item, name);
            if (changes.Any(c => c.Kind == kind && c.Year == year && c.Key == key)) throw new BridgeException("invalid_params", $"{name} gửi hai lần.");
            if (!clash && s.At(kind, year, key) is var old && old.Value == value && (kind == Tt05GoalKind.Target || old.Source == source)) continue;
            changes.Add((kind, year, key, value, source));
        }

        // Từ đây không còn lỗi nhập nào nữa mới ghi.
        IEnumerable<(Tt05GoalKind Kind, int? Year, string Key, double? Value, string Source)> Of(Tt05GoalKind kind) => changes.Where(c => c.Kind == kind);
        db.Settings.InTransaction(() =>
        {
            if (Of(Tt05GoalKind.Target).Any())
            {
                var all = ReadTargets(db);
                foreach (var c in Of(Tt05GoalKind.Target))
                {
                    var row = int.Parse(c.Key, CultureInfo.InvariantCulture);
                    all.RemoveAll(t => t.Province == s.Code && t.Year == c.Year && t.Row == row);
                    if (c.Value is { } n) all.Add(new(s.Code, c.Year!.Value, row, n, today));
                }

                if (all.Count == 0) db.Settings.Remove(TargetsKey);
                else db.Settings.Set(TargetsKey, JsonSerializer.Serialize(all.OrderBy(t => t.Province, StringComparer.Ordinal).ThenBy(t => t.Year).ThenBy(t => t.Row).ToList(), Tt05Json.Default.ListTt05Target), now);
            }

            if (Of(Tt05GoalKind.Plhiv).Any())
                AnalysisBridge.WritePlhiv(db, Of(Tt05GoalKind.Plhiv).Select(c => (s.Name, c.Year,
                    c.Value is { } n ? new PlhivEstimate(c.Year, n, c.Source, today) : null)), now);

            if (Of(Tt05GoalKind.Group).Any())
            {
                var all = ReadEstimates(db);
                foreach (var c in Of(Tt05GoalKind.Group))
                {
                    all.RemoveAll(e => e.Province == s.Code && e.Year == c.Year && e.Group == c.Key);
                    if (c.Value is { } n) all.Add(new(s.Code, c.Year!.Value, c.Key, n, today, c.Source));
                }

                WriteEstimates(db, all);
            }
        });
    }
}
