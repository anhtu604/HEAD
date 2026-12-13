using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Head.Engine.Columns;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp danh sách hồ sơ của tab Chất lượng với HEAD 1.0 (oracle/epi-probes.cjs → epi.oracle.json): mục <c>lists</c> của
/// mỗi lượt (<c>zzQItems</c>: nhóm, nhãn, dữ liệu đã gộp hay thô, hồ sơ theo thứ tự) và mục <c>reasons</c> của mỗi tệp
/// (<c>logicErrorDetail</c>, <c>zzDupReasons</c>).
/// </summary>
public sealed partial class IntakeParityTests
{
    private static string SrcHash(IEnumerable<int> srcs) =>
        Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join(",", srcs))));

    private static void CompareLists(
        Mismatches miss, string at, JsonElement run, FilteredRecords records, QualityAggregator quality, QualityContext context,
        DuplicateState state)
    {
        var want = run.GetProperty("lists").EnumerateArray().ToList();
        var items = quality.ListItems(context, state);
        Check(miss, at, "mục danh sách",
            string.Join("\n", items.Select(i => $"{i.Section} · {i.Label} · {i.Deduped}")),
            string.Join("\n", want.Select(w => $"{w.GetProperty("sec").GetString()} · {w.GetProperty("label").GetString()} · {w.GetProperty("dedup").GetBoolean()}")));
        foreach (var (item, w) in items.Zip(want))
        {
            var srcs = QualityAggregator.Select(item, records, context, state).Select(r => r.Src).ToList();
            var got = $"{srcs.Count} {SrcHash(srcs)}";
            var expected = $"{w.GetProperty("n").GetInt32()} {w.GetProperty("hash").GetString()}";
            if (got != expected && w.TryGetProperty("srcs", out var list))
            {
                got += " " + string.Join(",", srcs);
                expected += " " + string.Join(",", list.EnumerateArray().Select(x => x.GetInt32()));
            }

            Check(miss, at, "danh sách " + item.Id, got, expected);

            // Hồ sơ thuộc mục theo Contains khớp với danh sách (dùng cho phần "các mục khác của hồ sơ này").
            var raw = records.Raw.ToDictionary(r => r.Src);
            var analysis = records.Analysis.ToDictionary(r => r.Src);
            var byContains = raw.Keys.Union(analysis.Keys)
                .Where(src => QualityAggregator.Contains(item, raw.GetValueOrDefault(src), analysis.GetValueOrDefault(src), context))
                .Order();
            Check(miss, at, "thuộc mục " + item.Id, string.Join(",", byContains), string.Join(",", srcs.Order()));
        }
    }

    [Fact]
    public void QualityReasonsOnFiles()
    {
        var miss = new Mismatches("logicErrorDetail, zzDupReasons (tệp giả)");
        var today = Oracle.Date(EpiRoot.GetProperty("today"))!.Value;
        var exportDate = Oracle.Date(EpiRoot.GetProperty("exportDate"))!.Value;
        var rows = 0;
        foreach (var pair in EpiRoot.GetProperty("files").EnumerateArray())
        {
            var file = pair[0].GetProperty("file").GetString()!;
            var table = SpreadsheetImport.Read(File.ReadAllBytes(Path.Combine(Oracle.OutDirectory(), "epi", file)), file);
            var intake = CaseIntake.Prepare(table, new IntakeOptions(exportDate, today.Year));
            var quality = new QualityAggregator(table.Columns, intake.Map, new LogicFlags(table.Columns, intake.Map, exportDate, today.Year));
            var state = DuplicateState.From(intake);
            var details = DuplicateDetails.From(intake);
            var bySrc = intake.RawRecords.ToDictionary(r => r.Src);
            var expected = pair[0].GetProperty("reasons").EnumerateArray().ToDictionary(x => x.GetProperty("src").GetInt32());
            foreach (var row in intake.RawRecords)
            {
                var logic = row.Flags!.Select((on, i) => (on, i)).Where(x => x.on).Select(x => $"{x.i}: {quality.LogicDetail(row, x.i)}");
                var dup = quality.DuplicateReasons(row, state, details, withCodes: true);
                var got = string.Join("\n", logic.Concat(dup.Select(d => "dup: " + d)));
                var want = expected.TryGetValue(row.Src, out var w)
                    ? string.Join("\n", w.GetProperty("logic").EnumerateArray().Select(x => $"{x[0].GetInt32()}: {x[1].GetString()}")
                        .Concat(w.GetProperty("dup").EnumerateArray().Select(x => "dup: " + x.GetString())))
                    : "";
                Check(miss, file, "dòng " + row.Src, got, want);
                if (want.Length > 0)
                {
                    rows++;
                }
            }

            Assert.Equal(expected.Count, expected.Keys.Count(bySrc.ContainsKey));
        }

        Assert.True(rows >= 200, $"chỉ có {rows} dòng có lời mô tả");
        miss.AssertNone();
    }

    [Fact]
    public void LogicDetailOnTables()
    {
        var miss = new Mismatches("logicErrorDetail (bảng ngẫu nhiên)");
        var today = Oracle.Date(EpiRoot.GetProperty("today"))!.Value;
        var exportDate = Oracle.Date(EpiRoot.GetProperty("exportDate"))!.Value;
        var communes = CommuneLookup.LoadDefault();
        var kinds = new HashSet<int>();
        var n = 0;
        foreach (var pair in EpiRoot.GetProperty("tables").EnumerateArray())
        {
            var input = pair[0];
            var columns = Names(input.GetProperty("columns"));
            var table = Table(columns, input.GetProperty("rows"));
            var srcs = input.GetProperty("srcs").EnumerateArray().Select(x => x.GetInt32()).ToArray();
            var map = ColumnMap.Detect(columns);
            var flags = new LogicFlags(columns, map, exportDate, today.Year);
            var quality = new QualityAggregator(columns, map, flags);
            var bySrc = new RecordNormalizer(columns, map, communes).NormalizeAll(table.Rows, srcs).ToDictionary(r => r.Src);
            foreach (var w in input.GetProperty("reasons").EnumerateArray())
            {
                var row = bySrc[w.GetProperty("src").GetInt32()];
                row.Flags ??= flags.Evaluate(row);
                foreach (var x in w.GetProperty("logic").EnumerateArray())
                {
                    var i = x[0].GetInt32();
                    kinds.Add(i);
                    Check(miss, "bảng " + n, $"dòng {row.Src} cờ {i}", quality.LogicDetail(row, i), x[1].GetString()!);
                }
            }

            n++;
        }

        Assert.Equal(LogicFlags.Names.Count, kinds.Count);
        miss.AssertNone();
    }
}
