using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Dates;
using Head.Engine.Geo;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Import;
using Head.Import.Csv;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp lớp nạp dữ liệu (nhận diện cột, loại ca phụ, cảnh báo ngày, gộp trùng 3 bước, nhóm nghi trùng, trùng CCCD khác
/// người, chuẩn hóa bản ghi, 15 cờ lỗi logic) với HEAD 1.0
/// (oracle/pipeline-probes.cjs → pipeline.oracle.json). Mỗi phần được viết thành JSON cùng dạng với oracle rồi so chuỗi;
/// riêng dòng dữ liệu so theo từng cột (bỏ qua thứ tự khóa của đối tượng JS).
/// </summary>
public sealed partial class IntakeParityTests
{
    private static JsonElement Root => Oracle.Load("pipeline.oracle.json");

    /// <summary>Ngày xuất dữ liệu và năm hiện tại mà oracle đã dùng.</summary>
    private static IntakeOptions Options(bool keepSecondary = false) => new(
        Oracle.Date(Root.GetProperty("exportDate"))!.Value, Root.GetProperty("currentYear").GetInt32(), keepSecondary);

    private static readonly JsonSerializerOptions Compact = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private static string Text(JsonNode? node) => node?.ToJsonString(Compact) ?? "null";

    private static string Text(JsonElement e) => Text(JsonNode.Parse(e.GetRawText()));

    private static JsonArray Ints(IEnumerable<int> values) => new(values.Select(v => (JsonNode?)v).ToArray());

    private static JsonArray Strings(IEnumerable<string> values) => new(values.Select(v => (JsonNode?)v).ToArray());

    private static JsonObject ShowMap(ColumnMap map)
    {
        var o = new JsonObject();
        foreach (var (key, value) in map.Entries())
        {
            o[key] = value is string s ? s : Strings((IReadOnlyList<string>)value);
        }

        return o;
    }

    private static JsonArray ShowWarnings(IEnumerable<DateFormatWarning> warnings) =>
        new(warnings.Select(w => (JsonNode?)new JsonObject
        {
            ["field"] = w.Field,
            ["colName"] = w.ColumnName,
            ["label"] = w.Label,
            ["mmddCount"] = w.MonthDayCount,
            ["invalidCount"] = w.InvalidCount,
        }).ToArray());

    private static JsonArray ShowAudit(IEnumerable<DedupGroup> audit) =>
        new(audit.Select(a =>
        {
            var filled = new JsonObject();
            foreach (var (col, src) in a.Filled)
            {
                filled[col] = src;
            }

            return (JsonNode?)new JsonObject
            {
                ["step"] = a.Step,
                ["key"] = a.Key,
                ["keyParts"] = new JsonObject
                {
                    ["name"] = a.KeyParts.Name,
                    ["sex"] = a.KeyParts.Sex,
                    ["birth"] = a.KeyParts.Birth,
                    ["stepValue"] = a.KeyParts.StepValue,
                },
                ["master"] = a.Master,
                ["members"] = Ints(a.Members),
                ["rows"] = Ints(a.Rows),
                ["removed"] = Ints(a.Removed),
                ["filled"] = filled,
            };
        }).ToArray());

    private static JsonArray ShowMembers(IEnumerable<SuspectMember> members) =>
        new(members.Select(m => (JsonNode?)new JsonObject { ["src"] = m.Src, ["patientCode"] = m.PatientCode }).ToArray());

    private static JsonObject ShowSuspect(SuspectHtnsg s) => new()
    {
        ["groups"] = new JsonArray(s.Groups.Select(g => (JsonNode?)new JsonObject
        {
            ["groupId"] = g.GroupId,
            ["key"] = g.Key,
            ["members"] = ShowMembers(g.Members),
        }).ToArray()),
        ["bySrc"] = new JsonObject
        {
            ["$map"] = new JsonArray(s.BySrc.Select(e => (JsonNode?)new JsonArray(
                e.Key,
                new JsonObject
                {
                    ["groupId"] = e.Value.GroupId,
                    ["key"] = e.Value.Key,
                    ["members"] = ShowMembers(e.Value.Members),
                    ["partners"] = ShowMembers(e.Value.PartnersOf(e.Key)),
                })).ToArray()),
        },
        ["groupCount"] = s.GroupCount,
        ["recordCount"] = s.RecordCount,
    };

    private static JsonObject ShowCccd(CccdConflicts c) => new()
    {
        ["same"] = new JsonObject { ["$set"] = Ints(c.Same) },
        ["conflicts"] = new JsonObject
        {
            ["$map"] = new JsonArray(c.BySrc.Select(e => (JsonNode?)new JsonArray(
                e.Key,
                new JsonObject { ["partners"] = Ints(e.Value.Partners), ["diffFields"] = Strings(e.Value.DiffFields) })).ToArray()),
        },
    };

    private static JsonNode? Day(DateOnly? d) => d is { } v ? $"{v.Year:D4}-{v.Month:D2}-{v.Day:D2}" : null;

    /// <summary>Bản ghi Ne theo thứ tự khóa của HEAD 1.0, không có _raw; ngày ghi yyyy-mm-dd.</summary>
    private static JsonObject ShowRecord(CaseRecord r) => new()
    {
        ["_src"] = r.Src,
        ["province"] = r.Province,
        ["provinceCode"] = r.ProvinceCode,
        ["region"] = r.Region,
        ["commune"] = r.Commune,
        ["communeCode"] = r.CommuneCode,
        ["communeKey"] = r.CommuneKey,
        ["dxDate"] = Day(r.DxDate),
        ["arvDate"] = Day(r.ArvDate),
        ["deathDate"] = Day(r.DeathDate),
        ["deathDateInvalid"] = r.DeathDateInvalid,
        ["arvEndDate"] = Day(r.ArvEndDate),
        ["vlDate"] = Day(r.VlDate),
        ["year"] = r.Year,
        ["month"] = r.Month,
        ["deathYear"] = r.DeathYear,
        ["deathMonth"] = r.DeathMonth,
        ["birthYear"] = r.BirthYear is { } b
            ? double.IsFinite(b) ? JsonNode.Parse(JsNumber.ToString(b)) : new JsonObject { ["$number"] = JsNumber.ToString(b) }
            : null,
        ["deathAge"] = r.DeathAge,
        ["sex"] = r.Sex,
        ["age"] = r.Age,
        ["risk"] = r.Risk,
        ["route"] = r.Route,
        ["ethnicity"] = r.Ethnicity,
        ["filterEthnicity"] = r.FilterEthnicity,
        ["diagnosisFacility"] = r.DiagnosisFacility,
        ["treatmentFacility"] = r.TreatmentFacility,
        ["residence"] = r.Residence,
        ["status"] = r.Status,
        ["art"] = r.Art,
        ["artStatus"] = r.ArtStatus,
        ["artTime"] = r.ArtTime,
        ["deathCause"] = r.DeathCause,
        ["recentStage"] = r.RecentStage,
        ["vl"] = r.Vl,
        ["aidsDate"] = Day(r.AidsDate),
        ["aidsStatus"] = r.AidsStatus,
        ["aids"] = r.Aids,
    };

    private static JsonObject ShowRecordWithFlags(CaseRecord r)
    {
        var o = ShowRecord(r);
        if (r.Flags is { } flags)
        {
            o["flags"] = new JsonArray(flags.Select(f => (JsonNode?)f).ToArray());
        }

        return o;
    }

    /// <summary>
    /// Bản ghi của oracle với ngày {"$date": "yyyy-mm-ddTHH:MM…"} rút về yyyy-mm-dd: HEAD 1.0 giữ đối tượng Date lúc 0 giờ
    /// địa phương (1 giờ khi nửa đêm bị bỏ qua do đổi múi giờ trước 1975), HEAD 2.0 giữ ngày lịch.
    /// </summary>
    private static JsonNode? DatesToDays(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject o when o.Count == 1 && o.TryGetPropertyValue("$date", out var d):
                return d!.GetValue<string>()[..10];
            case JsonObject o:
                var copy = new JsonObject();
                foreach (var (k, v) in o)
                {
                    copy[k] = DatesToDays(v?.DeepClone());
                }

                return copy;
            default:
                return node?.DeepClone();
        }
    }

    private static void CompareRecords(Mismatches miss, string where, IReadOnlyList<CaseRecord> got, JsonElement want)
    {
        var expected = want.EnumerateArray().ToArray();
        Check(miss, where, "số bản ghi", got.Count.ToString(), expected.Length.ToString());
        for (var k = 0; k < Math.Min(got.Count, expected.Length); k++)
        {
            Check(miss, where + " · bản ghi " + k, "Ne", Text(ShowRecordWithFlags(got[k])), Text(DatesToDays(JsonNode.Parse(expected[k].GetRawText()))));
        }
    }

    private const string MissingMark = "<không có khóa>";

    /// <summary>Dòng theo từng cột: giá trị, null, hoặc dấu khóa không có.</summary>
    private static JsonArray ShowRows(IReadOnlyList<string> columns, IEnumerable<ImportedRow> rows) =>
        new(rows.Select(r => (JsonNode?)new JsonArray(
            columns.Select((_, i) => r.Has(i) ? (JsonNode?)r.Values[i] : MissingMark).ToArray())).ToArray());

    private static JsonArray ShowRows(IReadOnlyList<string> columns, JsonElement rows) =>
        new(rows.EnumerateArray().Select(r => (JsonNode?)new JsonArray(
            columns.Select(c => r.TryGetProperty(c, out var v) ? (JsonNode?)v.GetString() : MissingMark).ToArray())).ToArray());

    /// <summary>Bảng như sheet_to_json trả về, từ các cột và đối tượng dòng của oracle.</summary>
    private static ImportedTable Table(IReadOnlyList<string> columns, JsonElement rows)
    {
        var list = new List<ImportedRow>();
        foreach (var r in rows.EnumerateArray())
        {
            var values = new string?[columns.Count];
            var missing = new bool[columns.Count];
            for (var i = 0; i < columns.Count; i++)
            {
                if (r.TryGetProperty(columns[i], out var v))
                {
                    values[i] = v.GetString();
                }
                else
                {
                    missing[i] = true;
                }
            }

            list.Add(new ImportedRow(values, missing.Any(m => m) ? missing : null));
        }

        return new ImportedTable("Sheet1", columns, list);
    }

    private static string[] Names(JsonElement e) => e.EnumerateArray().Select(x => x.GetString()!).ToArray();

    private static void Check(Mismatches miss, string where, string part, string got, string want) =>
        miss.Check(got == want, () => $"  {where} · {part}\n    C#: {Trim(got)}\n    JS: {Trim(want)}");

    private static string Trim(string s) => s.Length > 600 ? s[..600] + "…" : s;

    [Fact]
    public void ColumnDetection()
    {
        var miss = new Mismatches("Ti");
        foreach (var pair in Root.GetProperty("columns").EnumerateArray())
        {
            var headers = Names(pair[0]);
            Check(miss, Text(pair[0]), "colMap", Text(ShowMap(ColumnMap.Detect(headers))), Text(pair[1]));
        }

        miss.AssertNone();
    }

    [Fact]
    public void Deduplication()
    {
        var miss = new Mismatches("wi");
        var n = 0;
        foreach (var pair in Root.GetProperty("dedup").EnumerateArray())
        {
            var input = pair[0];
            var want = pair[1];
            var where = "bảng " + n++;
            var columns = Names(input.GetProperty("columns"));
            var table = Table(columns, input.GetProperty("rows"));
            var srcs = input.GetProperty("srcs").EnumerateArray().Select(x => x.GetInt32()).ToArray();
            var exclusions = input.TryGetProperty("exclusions", out var ex)
                ? ex.EnumerateArray().Select(x => new DedupPair(
                    x.GetProperty("step").GetString()!, x.GetProperty("srcA").GetInt32(), x.GetProperty("srcB").GetInt32())).ToArray()
                : null;

            var map = ColumnMap.Detect(columns);
            Check(miss, where, "colMap", Text(ShowMap(map)), Text(want.GetProperty("colMap")));
            Check(miss, where, "dateFormatWarnings",
                Text(ShowWarnings(DateColumnCheck.Inspect(columns, table.Rows, map))), Text(want.GetProperty("dateFormatWarnings")));
            var secondary = table.Rows.Select(r => (JsonNode?)(map.CaseType.Length > 0
                && Head.Engine.Dates.ViDateParser.IsSecondaryCase(r.Get(Array.IndexOf(columns, map.CaseType))))).ToArray();
            Check(miss, where, "secondary", Text(new JsonArray(secondary)), Text(want.GetProperty("secondary")));

            var result = Deduplicator.Run(columns, columns, table.Rows, map, srcs, exclusions);
            var wantDedup = want.GetProperty("dedup");
            Check(miss, where, "audit", Text(ShowAudit(result.Audit)), Text(wantDedup.GetProperty("audit")));
            Check(miss, where, "srcs", Text(Ints(result.Srcs)), Text(wantDedup.GetProperty("srcs")));
            Check(miss, where, "rows", Text(ShowRows(columns, result.Rows)), Text(ShowRows(columns, wantDedup.GetProperty("rows"))));
            Check(miss, where, "suspect",
                Text(ShowSuspect(SuspectHtnsg.Find(columns, result.Rows, result.Srcs, map))), Text(want.GetProperty("suspect")));
            Check(miss, where, "cccd",
                Text(ShowCccd(CccdConflicts.Find(columns, table.Rows, srcs, map))), Text(want.GetProperty("cccd")));
        }

        miss.AssertNone();
    }

    private static void CompareIntake(
        Mismatches miss, string where, Func<IntakeResult> run, JsonElement want, bool compareDedupRows = true)
    {
        IntakeResult got;
        try
        {
            got = run();
        }
        catch (IntakeException e)
        {
            var wantError = want.TryGetProperty("error", out var w) ? w.GetString() : "<không lỗi>";
            Check(miss, where, "error", e.Message, wantError ?? "");
            return;
        }

        if (want.TryGetProperty("error", out var err))
        {
            Check(miss, where, "error", "<không lỗi>", err.GetString()!);
            return;
        }

        Check(miss, where, "columns", Text(Strings(got.Columns)), Text(want.GetProperty("columns")));
        Check(miss, where, "colMap", Text(ShowMap(got.Map)), Text(want.GetProperty("colMap")));
        Check(miss, where, "secondary", Text(Ints(got.SecondarySrcs)), Text(want.GetProperty("secondary")));
        Check(miss, where, "keptSrcs", Text(Ints(got.KeptSrcs)), Text(want.GetProperty("keptSrcs")));
        Check(miss, where, "dateFormatWarnings", Text(ShowWarnings(got.DateFormatWarnings)), Text(want.GetProperty("dateFormatWarnings")));
        var wantDedup = want.GetProperty("dedup");
        Check(miss, where, "audit", Text(ShowAudit(got.Dedup.Audit)), Text(wantDedup.GetProperty("audit")));
        Check(miss, where, "srcs", Text(Ints(got.Dedup.Srcs)), Text(wantDedup.GetProperty("srcs")));
        if (compareDedupRows)
        {
            Check(miss, where, "rows",
                Text(ShowRows(got.Columns, got.Dedup.Rows)), Text(ShowRows(got.Columns, wantDedup.GetProperty("rows"))));
        }
        else
        {
            CompareCsvNormalizedRows(miss, where, got, wantDedup.GetProperty("rows"));
        }

        Check(miss, where, "suspect", Text(ShowSuspect(got.Suspect)), Text(want.GetProperty("suspect")));
        Check(miss, where, "cccd", Text(ShowCccd(got.Cccd)), Text(want.GetProperty("cccd")));
        CompareRecords(miss, where + " · thô", got.RawRecords, want.GetProperty("records").GetProperty("raw"));
        CompareRecords(miss, where + " · đã gộp", got.DedupedRecords, want.GetProperty("records").GetProperty("deduped"));
        Check(miss, where, "ngày chốt mặc định", Text(Day(got.DefaultCutoff)), Text(DatesToDays(JsonNode.Parse(want.GetProperty("cutoff").GetRawText()))));
        CompareQuality(miss, where, got.Columns, got.Map, got.RawRecords, DuplicateState.From(got), want.GetProperty("quality"));
    }

    private static void CompareCsvNormalizedRows(Mismatches miss, string where, IntakeResult got, JsonElement wantRows)
    {
        var expected = wantRows.EnumerateArray().ToArray();
        Check(miss, where, "số dòng sau gộp trùng", got.Dedup.Rows.Count.ToString(), expected.Length.ToString());
        var dateCols = new HashSet<string>(
            new[] { got.Map.Dx, got.Map.Arv, got.Map.Death, got.Map.AidsDate, got.Map.TransferSurveillanceDate, got.Map.VlDate }
                .Concat(got.Map.ArvEnd)
                .Where(c => c.Length > 0),
            StringComparer.Ordinal);
        for (var r = 0; r < Math.Min(got.Dedup.Rows.Count, expected.Length); r++)
        {
            var row = got.Dedup.Rows[r];
            var wantRow = expected[r];
            for (var c = 0; c < got.Columns.Count; c++)
            {
                var col = got.Columns[c];
                var gotVal = row.Has(c) ? row.Values[c] : MissingMark;
                var wantVal = wantRow.TryGetProperty(col, out var wv) ? wv.GetString() : MissingMark;
                if (dateCols.Contains(col))
                {
                    var gotDate = gotVal == MissingMark ? null : ViDateParser.Parse(gotVal);
                    var wantDate = wantVal == MissingMark ? null : ViDateParser.Parse(wantVal);
                    miss.Check(gotDate == wantDate, () => $"  {where} · dòng {r} cột {col}: ngày C# {gotVal} ({gotDate}) != JS {wantVal} ({wantDate})");
                    if (gotDate is not null && gotVal is not null && gotVal.Contains('/'))
                    {
                        miss.Check(gotVal.Length == 10 && gotVal[2] == '/' && gotVal[5] == '/',
                            () => $"  {where} · dòng {r} cột {col}: LECH-38 chưa về dd/mm/yyyy ({gotVal})");
                    }
                }
                else
                {
                    miss.Check(gotVal == wantVal, () => $"  {where} · dòng {r} cột {col}: C# {gotVal} != JS {wantVal}");
                }
            }
        }
    }

    [Fact]
    public void LogicFlagNames() =>
        Assert.Equal(Root.GetProperty("logicFlagNames").EnumerateArray().Select(e => e.GetString()!), LogicFlags.Names);

    [Fact]
    public void RecordNormalization()
    {
        var miss = new Mismatches("Ne");
        var communes = CommuneLookup.LoadDefault();
        var n = 0;
        foreach (var pair in Root.GetProperty("records").EnumerateArray())
        {
            var input = pair[0];
            var columns = Names(input.GetProperty("columns"));
            var table = Table(columns, input.GetProperty("rows"));
            var srcs = input.GetProperty("srcs").EnumerateArray().Select(x => x.GetInt32()).ToArray();
            var map = ColumnMap.Detect(columns);
            var records = new RecordNormalizer(columns, map, communes).NormalizeAll(table.Rows, srcs);
            var options = Options();
            var flags = new LogicFlags(columns, map, options.ExportDate, options.CurrentYear);
            foreach (var r in records)
            {
                r.Flags = flags.Evaluate(r);
            }

            CompareRecords(miss, "bảng " + n, records, pair[1].GetProperty("records"));
            CompareQuality(miss, "bảng " + n++, columns, map, records, State(input.GetProperty("state")), pair[1].GetProperty("quality"));
        }

        miss.AssertNone();
    }

    [Fact]
    public void IntakeTables()
    {
        var miss = new Mismatches("Bi (bảng nhỏ)");
        foreach (var pair in Root.GetProperty("tables").EnumerateArray())
        {
            var input = pair[0];
            var table = Table(Names(input.GetProperty("columns")), input.GetProperty("rows"));
            CompareIntake(miss, input.GetProperty("name").GetString()!, () => CaseIntake.Prepare(table, Options()), pair[1]);
        }

        miss.AssertNone();
    }

    [Fact]
    public void IntakeFiles()
    {
        var miss = new Mismatches("Bi (tệp giả)");
        var count = 0;
        foreach (var pair in Root.GetProperty("files").EnumerateArray())
        {
            var file = pair[0].GetProperty("file").GetString()!;
            var keep = pair[0].GetProperty("keepSecondary").GetBoolean();
            var where = file + (keep ? " (giữ ca phụ)" : "");
            var bytes = File.ReadAllBytes(Path.Combine(Oracle.OutDirectory(), "pipeline", file));
            if (file.EndsWith(".csv", StringComparison.OrdinalIgnoreCase))
            {
                // LECH-38: giữ kiểm khớp 100% với pipeline.oracle.json ở chế độ SheetJS nền (normalizeDates: false).
                var rawTable = CsvReader.Read(bytes, normalizeDates: false);
                CompareIntake(miss, where + " (SheetJS)", () => CaseIntake.Prepare(rawTable, Options(keep)), pair[1]);

                // Đường mặc định SpreadsheetImport.Read (LECH-38 bật): giữ nguyên mọi đầu ra phân tích/tổng hợp/quality,
                // chỉ chuẩn hóa chuỗi ô ngày trong dedup.rows sang dd/mm/yyyy thay vì m/d/yy.
                var table = SpreadsheetImport.Read(bytes, file);
                CompareIntake(miss, where + " (LECH-38)", () => CaseIntake.Prepare(table, Options(keep)), pair[1], compareDedupRows: false);
            }
            else
            {
                var table = SpreadsheetImport.Read(bytes, file);
                CompareIntake(miss, where, () => CaseIntake.Prepare(table, Options(keep)), pair[1]);
            }

            count++;
        }

        Assert.True(count >= 6, $"pipeline.oracle.json chỉ có {count} lượt tệp");
        miss.AssertNone();
    }
}
