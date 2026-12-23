using System.Text.Json;
using Head.Engine.Hmed;
using Head.Engine.Intake;
using Head.Engine.Linkage;
using Head.Engine.Tt05;
using Head.Export.Tt05;
using Head.Import;

namespace Head.Parity.Tests;

public sealed class Tt05SourceTests
{
    private static byte[] FileBytes(string name) => File.ReadAllBytes(Path.Combine(Oracle.OutDirectory(), "tt05-sources", name));
    private static Tt05Workbook Read(string file) => Tt05Parser.Parse(SpreadsheetImport.ReadWorkbook(FileBytes(file + ".xlsx")), file);
    private static readonly Lazy<Tt05SourceInput> Data = new(() =>
    {
        var table = SpreadsheetImport.Read(FileBytes("hiv.xlsx"), "hiv.xlsx");
        var intake = CaseIntake.Prepare(table, new IntakeOptions(new(2026, 4, 1), 2026));
        var hiv = intake.DedupedRecords.Select(r => new Tt05Hiv(r, HivLinkRecord.Map(table.Columns, r.Raw, 2026).PatientCode)).ToList();
        var parsed = HmedParser.Parse(SpreadsheetImport.ReadWorkbook(FileBytes("hmed.xlsx")), "hmed.xlsx", 2026);
        return new(HmedMerge.Merge([new(parsed, "hmed.xlsx")], 2026).Patients, hiv, "2026-04-01");
    });

    [Fact]
    public void ExcelUsesReviewLabelWithoutChangingSourceStatus()
    {
        var report = new Tt05Sources(Data.Value).Compare(Read("X-01"), []);
        var sheet = Tt05SourceWorkbook.Summary(report, new HashSet<string>());
        Assert.Contains(report.Rows, r => r.Rule.Code == "X-01" && r.Status == "Cần rà soát");
        Assert.Contains(sheet.Rows, row => row.Count > 9 && row[0]?.Text == "X-01" && row[9]?.Text == "Nên xem lại");
        Assert.DoesNotContain(sheet.Rows, row => row.Any(cell => cell?.Text == "Cần rà soát"));
    }

    [Fact]
    public void MatchesIndependentCountsAndCases()
    {
        using var doc = JsonDocument.Parse(FileBytes("manifest.json"));
        var engine = new Tt05Sources(Data.Value);
        foreach (var fixture in doc.RootElement.GetProperty("manifest").EnumerateArray())
        {
            var name = fixture.GetProperty("file").GetString()!;
            var report = engine.Compare(Read(name), []);
            foreach (var expected in fixture.GetProperty("results").EnumerateArray())
            {
                var code = expected.GetProperty("code").GetString()!;
                var r = report.Rows.Single(r => r.Unit.Facility is null && r.Rule.Code == code);
                var ids = expected.GetProperty("ids").EnumerateArray().Select(v => v.GetString()!).Order().ToArray();
                Assert.True(r.Status == expected.GetProperty("status").GetString(),
                    $"{name} {code}: {r.Status} {r.Reason}, TT05 {r.Reported}, nguồn {r.Count}");
                Assert.Equal(expected.GetProperty("tt").Deserialize<double?>(), r.Reported);
                Assert.True(ids.SequenceEqual(r.Cases.Order()), $"{name} {code}: khác tập mã");
                Assert.Equal(r.Count, r.Status == Tt05Sources.Skipped ? null : (int?)ids.Length);
            }
        }
    }

    [Fact]
    public void NoListingDoesNotUseProvinceTotalsAndTransferUsesPastEpisode()
    {
        var input = Data.Value;
        var report = new Tt05Sources(input).Compare(Read("match"), []);
        var active = report.Rows.Single(r => r.Unit.Facility is not null && r.Rule.Code == "X-01");
        Assert.Contains("TEST-1001", active.Cases);
        Assert.Equal(1, active.Unknown);
        var wb = Tt05Fixture.Read("g06c/q1.xlsx");
        var province = new Tt05Sources(input).Compare(wb, []);
        Assert.All(province.Rows.Where(r => r.Rule.Source == "HMED"), r => Assert.Contains("liệt kê", r.Reason, StringComparison.Ordinal));
        var tw = new Tt05Sources(input).Compare(Read("match"), [], true);
        Assert.Equal(["C-03", "X-05"], tw.Rows.Select(r => r.Rule.Code));
    }

    [Fact]
    public void DuplicateAndAmbiguousNamesAreNotAutomaticallyMatched()
    {
        var wb = Read("match");
        var b4 = wb.Sheet("Bảng 4")!;
        var block = b4.Blocks.Single();
        var dup = b4 with { Blocks = [block with { Rows = [.. block.Rows, block.Rows.Last()] }] };
        var result = new Tt05Sources(Data.Value).Compare(wb with { Sheets = [dup] }, []);
        Assert.Contains("trùng tên", result.Coverage["X-01"].Reasons.Keys);
        Assert.Equal(0, result.Coverage["X-01"].Ran);
        var changed = Tt05Units.ApplyMerges(wb, [new("Cần Thơ", "Điểm thử A", "Tên khác")]);
        var engine = new Tt05Sources(Data.Value);
        Assert.Equal(0, engine.Compare(changed, []).Coverage["X-01"].Ran);
        var match = engine.Compare(changed, [new(new("Cần Thơ", "Tên khác"), "HMED", "Điểm thử A")]);
        Assert.Equal(2, match.Coverage["X-01"].Ran);
    }

    [Fact]
    public void CoverageAndMissingSources()
    {
        var wb = Read("missing");
        var report = new Tt05Sources(Data.Value with { ExportDate = "2026-03-13" }).Compare(wb, []);
        Assert.Equal("2026-03-15", report.LastDiagnosis);
        Assert.Contains("Chưa ghép cơ sở", report.Coverage["X-02"].Reasons.Keys);
        Assert.Contains("Nguồn chưa phủ kỳ", report.Coverage["X-02"].Reasons.Keys);
        var provincial = report.Rows.Single(r => r.Rule.Code == "X-02" && r.Unit.Facility is null);
        Assert.Equal((2, 1, 3), (provincial.Matched, provincial.Covered, provincial.Total));
        Assert.Equal(0, provincial.Reported);
        Assert.Equal("Nguồn chưa phủ kỳ", report.Rows.Single(r => r.Rule.Code == "X-05").Reason);
        Assert.Equal(1, report.Rows.Single(r => r.Rule.Code == "C-03").Unknown);
        Assert.All(new Tt05Sources(new(null, null, null)).Compare(wb, []).Rows, r => Assert.Equal(Tt05Sources.Skipped, r.Status));
    }
}
