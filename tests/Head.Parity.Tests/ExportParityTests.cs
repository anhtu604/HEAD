using System.Text.Json;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Reports;
using Head.Export.Xlsx;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp tệp Excel xuất với SheetJS 0.18.5 của HEAD 1.0 (oracle/export-probes.cjs → export.oracle.json): cùng danh sách
/// phần XML theo thứ tự trong tệp zip và cùng nội dung từng phần, cho sổ "Báo cáo 19 bảng" (hàm <c>la</c>) và cho các trang
/// có ô khó.
/// </summary>
public sealed class ExportParityTests
{
    private static JsonElement Root => Oracle.Load("export.oracle.json");

    [Fact]
    public void OracleMatchesThisWriter()
    {
        Assert.Equal(1, Root.GetProperty("format").GetInt32());
        Assert.Equal("0.18.5", Root.GetProperty("xlsx").GetString());
    }

    public static TheoryData<string> Cases()
    {
        var data = new TheoryData<string>();
        foreach (var c in Root.GetProperty("cases").EnumerateArray())
        {
            data.Add(c.GetProperty("name").GetString()!);
        }

        return data;
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void PartsMatch(string name)
    {
        var c = Root.GetProperty("cases").EnumerateArray().First(x => x.GetProperty("name").GetString() == name);
        var input = c.GetProperty("input");
        var sheets = c.GetProperty("kind").GetString() switch
        {
            "report" => ReportSheets(input),
            "quality" => QualitySheets(input),
            "dedup" => DedupSheets(input),
            _ => PlainSheets(input),
        };
        var mine = XlsxWriter.Parts(sheets);
        var theirs = c.GetProperty("parts").EnumerateArray()
            .Select(p => (Path: p.GetProperty("path").GetString()!, Content: p.GetProperty("content").GetString()!)).ToList();

        Assert.Equal(theirs.Select(p => p.Path), mine.Select(p => p.Path));
        foreach (var ((path, content), (_, expected)) in mine.Zip(theirs))
        {
            if (content != expected)
            {
                var i = 0;
                while (i < content.Length && i < expected.Length && content[i] == expected[i])
                {
                    i++;
                }

                var from = Math.Max(0, i - 120);
                Assert.Fail($"{name} · {path} khác từ ký tự {i}:\n  HEAD 2.0: …{Cut(content, from)}\n  HEAD 1.0: …{Cut(expected, from)}");
            }
        }
    }

    /// <summary>Tệp .xlsx ghi được đọc lại bằng zip của .NET, đủ các phần và nội dung như <see cref="XlsxWriter.Parts"/>.</summary>
    [Fact]
    public void ZipRoundTrip()
    {
        var c = Root.GetProperty("cases").EnumerateArray().First(x => x.GetProperty("kind").GetString() == "report");
        var sheets = ReportSheets(c.GetProperty("input"));
        var bytes = XlsxWriter.Write(sheets);
        using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(bytes));
        var parts = XlsxWriter.Parts(sheets);
        Assert.Equal(parts.Select(p => p.Path), zip.Entries.Select(e => e.FullName));
        foreach (var (path, content) in parts)
        {
            using var reader = new StreamReader(zip.GetEntry(path)!.Open());
            Assert.Equal(content, reader.ReadToEnd());
        }

        Assert.Equal(bytes, XlsxWriter.Write(sheets));
    }

    private static string Cut(string s, int from) => s.Substring(from, Math.Min(240, s.Length - from));

    private static IReadOnlyList<XlsxSheet> ReportSheets(JsonElement input)
    {
        var m = input.GetProperty("meta");
        var meta = new TierMeta(
            Str(m, "id"), Str(m, "label"), Str(m, "shortLabel"), Str(m, "areaLabel"), Str(m, "fullLabel"), Str(m, "compareLabel"));
        var info = new ReportExportInfo(
            meta,
            input.TryGetProperty("kvpn", out var k) && k.ValueKind == JsonValueKind.Object ? Kvpn(k) : null,
            input.GetProperty("source").GetString()!,
            Date(input.GetProperty("lifeCutoff")),
            Date(input.GetProperty("cutoff")),
            input.GetProperty("created").GetDouble(),
            [.. input.GetProperty("filters").EnumerateArray().Select(f => (f[0].GetString()!, f[1].GetString()!))],
            input.GetProperty("period").GetString()!,
            input.GetProperty("comparison").GetString()!,
            input.GetProperty("unmerged").GetInt32());
        var tables = input.GetProperty("tables").EnumerateArray().Select(t => new ReportTable(
            t.GetProperty("title").GetString()!,
            [.. t.GetProperty("headers").EnumerateArray().Select(h => h.GetString()!)],
            [.. t.GetProperty("rows").EnumerateArray().Select(r => (IReadOnlyList<ReportCell>)[.. r.EnumerateArray().Select(Cell)])])).ToList();
        return ReportWorkbook.Sheets(info, tables);
    }

    private static IReadOnlyList<XlsxSheet> QualitySheets(JsonElement input)
    {
        var info = new QualityExportInfo(
            Meta(input.GetProperty("meta")),
            input.GetProperty("source").GetString()!,
            Date(input.GetProperty("lifeCutoff")),
            Date(input.GetProperty("cutoff")),
            input.GetProperty("created").GetDouble(),
            [.. input.GetProperty("filters").EnumerateArray().Select(f => (f[0].GetString()!, f[1].GetString()!))],
            input.GetProperty("period").GetString()!,
            input.GetProperty("comparison").GetString()!);
        var items = input.GetProperty("items").EnumerateArray().Select(i => new QualityExportItem(
            i.GetProperty("sec").GetString()!,
            i.GetProperty("label").GetString()!,
            i.GetProperty("n").GetInt32(),
            i.GetProperty("table").ValueKind == JsonValueKind.Object ? QualityTableOf(i.GetProperty("table")) : null)).ToList();
        return QualityWorkbook.Sheets(info, items);
    }

    private static Head.Engine.Quality.QualityTable QualityTableOf(JsonElement t) => new(
        [.. t.GetProperty("headers").EnumerateArray().Select(h => h.GetString()!)],
        [.. t.GetProperty("rows").EnumerateArray().Select(r => (IReadOnlyList<Head.Engine.Quality.QualityCell>)[.. r.EnumerateArray().Select(QualityCellOf)])],
        [.. t.GetProperty("highlights").EnumerateArray().Select(h => (IReadOnlySet<int>)h.EnumerateArray().Select(x => x.GetInt32()).ToHashSet())],
        t.GetProperty("hasLogic").GetBoolean(),
        t.GetProperty("patientCode").GetBoolean());

    private static Head.Engine.Quality.QualityCell QualityCellOf(JsonElement c)
    {
        if (c.TryGetProperty("s", out var s))
        {
            return Head.Engine.Quality.QualityCell.Str(s.GetString()!);
        }

        if (c.TryGetProperty("n", out var n))
        {
            return Head.Engine.Quality.QualityCell.Num(n.GetDouble());
        }

        var f = Head.Domain.Js.JsLocalTime.Fields(Head.Domain.Js.JsLocalTime.UtcToLocal(c.GetProperty("d").GetDouble()));
        return Head.Engine.Quality.QualityCell.Day(new DateOnly((int)f.Year, f.Month + 1, f.Day));
    }

    private static readonly Dictionary<string, Head.Engine.Intake.IntakeResult> Intakes = [];

    /// <summary>Danh sách gộp trùng của tệp giả trong out/epi, nạp như <see cref="EpiParityTests"/>.</summary>
    private static IReadOnlyList<XlsxSheet> DedupSheets(JsonElement input)
    {
        var file = input.GetProperty("file").GetString()!;
        Head.Engine.Intake.IntakeResult intake;
        lock (Intakes)
        {
            if (!Intakes.TryGetValue(file, out intake!))
            {
                var epi = Oracle.Load("epi.oracle.json");
                var today = Oracle.Date(epi.GetProperty("today"))!.Value;
                var exportDate = Oracle.Date(epi.GetProperty("exportDate"))!.Value;
                var table = Head.Import.SpreadsheetImport.Read(File.ReadAllBytes(Path.Combine(Oracle.OutDirectory(), "epi", file)), file);
                intake = Head.Engine.Intake.CaseIntake.Prepare(table, new Head.Engine.Intake.IntakeOptions(exportDate, today.Year));
                Intakes[file] = intake;
            }
        }

        var scope = input.GetProperty("scope").EnumerateArray().Select(x => x.GetInt32()).ToHashSet();
        return DedupWorkbook.Sheets(Head.Engine.Intake.DedupList.Rows(intake, scope));
    }

    private static TierMeta Meta(JsonElement m) =>
        new(Str(m, "id"), Str(m, "label"), Str(m, "shortLabel"), Str(m, "areaLabel"), Str(m, "fullLabel"), Str(m, "compareLabel"));

    private static ReportCell Cell(JsonElement v) => v.ValueKind switch
    {
        JsonValueKind.Number => v.GetDouble(),
        JsonValueKind.String => v.GetString()!,
        _ => new ReportCell(null, null),
    };

    private static KvpnComparison Kvpn(JsonElement k)
    {
        var levels = k.TryGetProperty("activeLevels", out var a) && a.ValueKind == JsonValueKind.Array
            ? a.EnumerateArray().Select(l => new KvpnLevel(
                Str(l, "label"), Str(l, "noteName"), true, Num(l, "alive"), Num(l, "dead"),
                new KvpnDate(Str(l, "refDate"), Str(l, "refDateLabel"), l.TryGetProperty("diffDays", out var d) ? d.GetInt32() : 0, false, "", "")))
                .ToList()
            : [];
        return new KvpnComparison(
            Str(k, "mode"), Str(k, "title"), Str(k, "name"), Str(k, "localName"), null, null, levels, null, null,
            k.GetProperty("missing").GetBoolean(), Str(k, "missingNote"), Str(k, "refDate"), Str(k, "refDateLabel"),
            Str(k, "periodNote"), Str(k, "warnNote"), 0, false, []);
    }

    private static IReadOnlyList<XlsxSheet> PlainSheets(JsonElement input) =>
    [
        .. input.GetProperty("sheets").EnumerateArray().Select(s => new XlsxSheet(
            s.GetProperty("name").GetString()!,
            [.. s.GetProperty("rows").EnumerateArray().Select(r => (IReadOnlyList<XlsxCell?>)[.. r.EnumerateArray().Select(PlainCell)])],
            s.TryGetProperty("cols", out var cols) ? [.. cols.EnumerateArray().Select(w => w.GetDouble())] : null)),
    ];

    private static XlsxCell? PlainCell(JsonElement c)
    {
        if (c.ValueKind == JsonValueKind.Null)
        {
            return null;
        }

        if (c.TryGetProperty("s", out var s))
        {
            return XlsxCell.Str(s.GetString()!);
        }

        if (c.TryGetProperty("n", out var n))
        {
            return XlsxCell.Num(n.ValueKind == JsonValueKind.String ? -0.0 : n.GetDouble());
        }

        return XlsxCell.Date(c.GetProperty("d").GetDouble(), c.GetProperty("z").GetString()!);
    }

    private static string Str(JsonElement o, string key) =>
        o.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";

    private static double? Num(JsonElement o, string key) =>
        o.TryGetProperty(key, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : null;

    private static DateOnly? Date(JsonElement v) =>
        v.ValueKind == JsonValueKind.String ? DateOnly.ParseExact(v.GetString()!, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) : null;
}
