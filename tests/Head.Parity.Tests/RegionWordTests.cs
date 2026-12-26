using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using System.Xml.Linq;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Geo;
using Head.Engine.Records;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

// Báo cáo Word Viện và Trung ương (4a) trên dữ liệu giả 34 tỉnh, so với cách tính thứ hai viết riêng ở oracle/tt05-region.cjs.
public sealed class RegionWordTests
{
    internal static readonly JsonElement Expected = JsonDocument.Parse(Tt05Fixture.Bytes("region/expected.json")).RootElement;
    private static readonly XNamespace W = Nd30Word.NsW, C = Nd30Word.NsC;
    private static readonly string[] Columns = ["Tỉnh HT", "Ngày XNKĐ", "Ngày tử vong", "Trạng thái người nhiễm"];
    private static readonly ColumnMap Map = ColumnMap.Detect(Columns);
    private static readonly DateOnly Cut = new(2026, 9, 30);

    private static readonly Lazy<IReadOnlyList<Tt05Source>> Files = new(() =>
        [.. Expected.GetProperty("files").EnumerateArray().Select((f, i) => new Tt05Source(i + 1, f.GetString()!, Tt05Fixture.Read("region/" + f.GetString())))]);

    /// <summary>Danh sách ca giả: mỗi nhóm một hồ sơ chuẩn hóa, lặp theo số người của nhóm.</summary>
    private static readonly Lazy<IReadOnlyList<CaseRecord>> People = new(() =>
    {
        var normalizer = new RecordNormalizer(Columns, Map, CommuneLookup.Default);
        static string? Day(JsonElement e) => e.GetString() is { } iso ? DateOnly.ParseExact(iso, "yyyy-MM-dd", CultureInfo.InvariantCulture).ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) : null;
        return [.. Expected.GetProperty("people").EnumerateArray().SelectMany((p, i) => Enumerable.Repeat(
            normalizer.Normalize(new([p[0].GetString(), Day(p[1]), Day(p[2]), p[2].GetString() is null ? "Còn sống" : "Tử vong"], null), i), p[3].GetInt32()))];
    });

    /// <summary>Các tình huống của Viện và Trung ương. Tình huống tuyến Tỉnh dùng cho Excel và PowerPoint.</summary>
    public static TheoryData<string> Cases => new(Expected.GetProperty("cases").EnumerateObject().Where(c => OneProvince(c.Value) is null).Select(c => c.Name));

    private static (Institute Institute, InstituteProvince Province)? OneProvince(JsonElement want) =>
        TierRegistry.Institutes.SelectMany(i => i.Provinces, (i, p) => ((Institute, InstituteProvince)?)(i, p)).FirstOrDefault(x => x!.Value.Item2.Name == want.GetProperty("area").GetString());

    private static Institute? InstituteOf(JsonElement want) => want.GetProperty("area").GetString() is { } id and not "TW" ? TierRegistry.Institutes.FirstOrDefault(i => i.Id == id) : null;

    /// <param name="edit">Sửa từng dòng của tệp trước khi tính: (biểu, kỳ, tỉnh, dòng).</param>
    internal static Tt05RegionInput Input(string id, Func<string, Tt05Period?, string?, Tt05Row, Tt05Row>? edit = null)
    {
        var want = Expected.GetProperty("cases").GetProperty(id);
        var institute = InstituteOf(want);
        var one = OneProvince(want);
        IReadOnlyList<Institute> parts = one is { } home ? [home.Institute with { Provinces = [home.Province] }] : institute is null ? TierRegistry.Institutes : [institute];
        var drop = want.GetProperty("drop").EnumerateArray().Select(d => (Province: d[0].GetString()!, At: At(d[1].GetInt32()))).ToHashSet();
        var blank = want.GetProperty("blank").EnumerateArray().Select(d => (Province: Tt05Units.CurrentProvince(d[0].GetString()!)!.Code, At: At(d[1].GetInt32()), Column: Tt05Catalog.Default.Column(d[2].GetString()!))).ToList();
        IReadOnlyList<Tt05Source> sources = !want.GetProperty("tt05").GetBoolean() ? [] : [.. Files.Value.Select(s => s with
        {
            Workbook = s.Workbook with
            {
                Sheets = [.. s.Workbook.Sheets.Select(x => x with { Blocks = [.. x.Blocks.Select(b => Cut(b, x.Name))] })],
            },
        })];
        Tt05Block Cut(Tt05Block b, string sheet)
        {
            var rows = new List<Tt05Row>();
            var skip = false;
            foreach (var row in b.Rows)
            {
                if (Tt05Units.CurrentProvince(row.Name) is { } place) skip = drop.Any(d => d.At == b.Period && (d.Province == "*" || Tt05Units.CurrentProvince(d.Province)!.Code == place.Code));
                if (skip) continue;
                var own = Tt05Units.CurrentProvince(row.Name)?.Code;
                var gone = blank.Where(x => x.At == b.Period && x.Column.Sheet == sheet && x.Province == own).Select(x => x.Column.Col).ToList();
                rows.Add(gone.Count == 0 ? row : Blank(row, gone));
            }

            string? home = null;
            return b with { Rows = edit is null ? rows : [.. rows.Select(r => { home = Tt05Units.CurrentProvince(r.Name)?.Name ?? home; return edit(sheet, b.Period, home, r); })] };
        }

        var series = new Tt05Series(sources);
        var checks = new Tt05Checks(Files.Value);
        var estimates = want.GetProperty("estimates").EnumerateObject().ToDictionary(e => e.Name, e => (IReadOnlyList<PlhivEstimate>)(e.Value.ValueKind switch
        {
            JsonValueKind.Null => [],
            JsonValueKind.Array => [.. e.Value.EnumerateArray().Select((v, i) => new PlhivEstimate(2026, v.GetDouble(), "Khảo sát giả " + i, "2026-08-20"))],
            _ => [new PlhivEstimate(2026, e.Value.GetDouble(), "Khảo sát giả", "2026-08-20")],
        }), StringComparer.Ordinal);
        var absent = want.GetProperty("noHiv").EnumerateArray().Select(p => p.GetString()).ToHashSet();
        return new()
        {
            Provinces = [.. parts.SelectMany(i => i.Provinces).Select(p => new Tt05RegionProvince(p.Name, p.Name, p.Code))],
            Groups = institute is null && one is null ? [.. parts.Select(i => new Tt05RegionGroup(i.ShortName, [.. i.Provinces.Select(p => p.Name)]))] : [],
            Now = new(2026, 1, 3), Cut = RegionWordTests.Cut,
            Quarterly = new(series, (_, _, _) => default),
            Hiv = want.GetProperty("hiv").GetBoolean() ? (new EpiAggregator(Columns, Map, false), [.. People.Value.Where(r => !absent.Contains(r.Province))]) : null,
            Plhiv = estimates,
            Flags = sources.Count == 0 ? null : new(sources, series, Files.Value.Select(s => (s.Id, checks.Run(s.Id, institute is null && one is null).Findings))),
        };
    }

    private static Tt05Period At(int i) => new(2024 + ((i - 1) / 4), ((i - 1) % 4) + 1);

    private static Tt05Row Blank(Tt05Row row, List<int> columns)
    {
        var numbers = row.Numbers.ToArray();
        foreach (var c in columns) numbers[c] = null;
        return row with { Numbers = numbers };
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void EveryTableAndChartMatchesTheSecondCalculation(string id)
    {
        var want = Expected.GetProperty("cases").GetProperty(id);
        var input = Input(id);
        var figures = new Tt05RegionFigures(input);
        var institute = InstituteOf(want);
        var bytes = new RegionReport(input, RegionHeading.Of(institute) with { Banner = "BẢN THỬ · DỮ LIỆU GIẢ · không dùng để báo cáo" }, figures)
            .Render(new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds());
        if (Environment.GetEnvironmentVariable("HEAD_PREVIEW_DIR") is { } dir) File.WriteAllBytes(Path.Combine(dir, id + ".docx"), bytes);

        using var zip = new ZipArchive(new MemoryStream(bytes));
        XDocument Read(string name)
        {
            using var stream = zip.GetEntry(name)!.Open();
            return XDocument.Load(stream);
        }

        var body = Read("word/document.xml").Root!.Element(W + "body")!;
        var text = string.Join("\n", body.Descendants(W + "p").Select(p => string.Concat(p.Descendants(W + "t").Select(t => t.Value))));
        Assert.DoesNotMatch(@"\p{L}  \p{L}| [,.;](?!\.)|\(\)|\( |//|NaN|∞|[\p{L}\d%)]\.\.(?!\.)", text);

        // Mọi bảng số: đủ dòng, đúng thứ tự, đúng từng chữ.
        var tables = body.Elements(W + "p").Where(p => p.Value.StartsWith("Bảng ", StringComparison.Ordinal) && p.ElementsAfterSelf().First().Name == W + "tbl")
            .ToDictionary(p => p.Value[(p.Value.IndexOf(". ", StringComparison.Ordinal) + 2)..], p => p.ElementsAfterSelf().First().Elements(W + "tr").Skip(1)
                .Select(r => r.Elements(W + "tc").Select(c => c.Value).ToArray()).ToArray());
        foreach (var table in want.GetProperty("tables").EnumerateObject())
        {
            Assert.True(tables.TryGetValue(table.Name, out var got), $"Thiếu bảng: {table.Name}");
            Assert.Equal(table.Value.EnumerateArray().Select(r => string.Join(" | ", r.EnumerateArray().Select(c => c.GetString()))), got.Select(r => string.Join(" | ", r)));
        }

        string[] free = ["nhiều phát hiện nhất", "Cơ sở cần rà soát", "Cách tính từng tỷ lệ"];
        Assert.Equal(want.GetProperty("tables").EnumerateObject().Select(t => t.Name).Order(StringComparer.Ordinal),
            tables.Keys.Where(t => !free.Any(f => t.Contains(f, StringComparison.Ordinal))).Order(StringComparer.Ordinal));
        foreach (var note in want.GetProperty("notes").EnumerateArray()) Assert.Contains(note.GetString()!, text, StringComparison.Ordinal);

        // Mọi biểu đồ: đúng tên nhóm, đúng số, vạch đúng chỗ.
        var charts = want.GetProperty("charts").EnumerateArray().ToList();
        Assert.Equal(charts.Count, zip.Entries.Count(e => e.FullName.StartsWith("word/charts/chart", StringComparison.Ordinal)));
        for (var i = 0; i < charts.Count; i++)
        {
            var title = charts[i].GetProperty("title").GetString()!;
            Assert.Contains($"Biểu đồ {i + 1}. {title}", text, StringComparison.Ordinal);
            var chart = Read($"word/charts/chart{i + 1}.xml");
            var series = chart.Descendants(C + "ser").ToList();
            var wanted = charts[i].GetProperty("series").EnumerateArray().ToList();
            Assert.Equal(wanted.Select(s => s.GetProperty("name").GetString()), series.Select(s => s.Element(C + "tx")!.Descendants(C + "v").Single().Value));
            Assert.Equal(charts[i].GetProperty("categories").EnumerateArray().Select(c => c.GetString()), series[0].Element(C + "cat")!.Descendants(C + "v").Select(v => v.Value));
            for (var k = 0; k < wanted.Count; k++)
            {
                var points = series[k].Element(C + "val")!.Descendants(C + "pt").ToDictionary(p => (int)p.Attribute("idx")!, p => (double)p.Element(C + "v")!);
                var values = wanted[k].GetProperty("values").EnumerateArray().ToList();
                for (var j = 0; j < values.Count; j++)
                {
                    if (values[j].ValueKind == JsonValueKind.Null) Assert.DoesNotContain(j, points);
                    else Assert.Equal(values[j].GetDouble(), points[j], 12);
                }
            }

            var marks = charts[i].TryGetProperty("marks", out var m) ? m.EnumerateArray().Select(x => x.GetString()!).Order(StringComparer.Ordinal).ToList() : [];
            if (marks.Count == 0) Assert.Null(zip.GetEntry($"word/drawings/drawing{i + 1}.xml"));
            else
            {
                XNamespace a = "http://schemas.openxmlformats.org/drawingml/2006/main";
                Assert.Equal(marks, Read($"word/drawings/drawing{i + 1}.xml").Descendants(a + "t").Select(t => t.Value).Order(StringComparer.Ordinal));
            }
        }

        // Thứ tự và lý do không xếp.
        foreach (var (metric, key) in new[] { (Tt05RegionMetric.OnArv, "k2"), (Tt05RegionMetric.LowViral, "low"), (Tt05RegionMetric.LatentTb, "tb"), (Tt05RegionMetric.PrepKept, "kept") })
        {
            var rank = want.GetProperty("ranks").GetProperty(key);
            var got = figures.Rankings.Single(r => r.Metric == metric);
            Assert.Equal(rank.GetProperty("order").EnumerateArray().Select(r => (r[0].GetString()!, r[1].GetDouble(), r[2].GetDouble())), got.Rows.Select(r => (r.Province, r.Num, r.Den)));
            var outside = rank.GetProperty("out").EnumerateArray().ToList();
            Assert.Equal(outside.Select(o => o.GetProperty("province").GetString()), got.Skipped.Select(s => s.Province));
            foreach (var (o, s) in outside.Zip(got.Skipped))
                Assert.All(o.GetProperty("why").EnumerateArray().Select(w => w.GetString()!), w => Assert.Contains(w, s.Reason, StringComparison.Ordinal));
        }

        if (input.Flags is not null)
            Assert.Equal(want.GetProperty("issues").EnumerateObject().Select(p => (p.Name, p.Value[0].GetInt32(), p.Value[1].GetInt32())), figures.Issues.Select(i => (i.Province, i.Fix, i.Review)));
    }

    /// <summary>So cùng kỳ chỉ tính tỉnh đủ số ở cả hai kỳ: tỉnh thiếu một quý năm trước bị loại dù kỳ trước vẫn có số cộng dở.</summary>
    [Fact]
    public void LastYearComparisonLeavesOutProvincesMissingAQuarterThen()
    {
        var (full, gap) = (new Tt05RegionFigures(Input("vienDu")), new Tt05RegionFigures(Input("thieuCungKy")));
        foreach (var m in new[] { Tt05RegionMetric.Tests, Tt05RegionMetric.ArvStart }) Assert.True(gap.Total(m).Full == gap.Names.Count);
        // Lượt xét nghiệm loại Lào Cai và Sơn La, mới điều trị ARV chỉ loại Lào Cai; số cuối kỳ không cần quý II.
        Assert.Equal((full.Names.Count - 2, full.Names.Count - 1, full.Names.Count),
            (gap.Change(Tt05RegionMetric.Tests).Provinces, gap.Change(Tt05RegionMetric.ArvStart).Provinces, gap.Change(Tt05RegionMetric.Arv).Provinces));
        Assert.Equal(full.Change(Tt05RegionMetric.Tests).Now - full.At("Lào Cai", Tt05RegionMetric.Tests).Num - full.At("Sơn La", Tt05RegionMetric.Tests).Num, gap.Change(Tt05RegionMetric.Tests).Now);
        Assert.Equal(full.Change(Tt05RegionMetric.ArvStart).Now - full.At("Lào Cai", Tt05RegionMetric.ArvStart).Num, gap.Change(Tt05RegionMetric.ArvStart).Now);
    }

    // Số của một tỉnh ở báo cáo Trung ương phải bằng số in trong Word của chính tỉnh đó, cùng kỳ và cùng ngày chốt.
    [Fact]
    public void EachProvinceMatchesItsOwnWordReport()
    {
        var input = Input("trungUong");
        var f = new Tt05RegionFigures(input);
        foreach (var p in input.Provinces)
        {
            var own = new Tt05ProvinceInput
            {
                Province = p.Name, Key = p.Name, Now = input.Now, Cut = input.Cut, Quarterly = input.Quarterly, Annual = new([]), Estimates = new(new([]), []), Targets = new Dictionary<int, double?[]>(),
                Hiv = new(new(Columns, Map, false), [.. input.Hiv!.Value.People.Where(r => r.Province == p.Name)], 1_000_000, "Dân số giả"),
                Plhiv = [.. input.Plhiv[p.Name]], Regions = [],
            };
            using var zip = new ZipArchive(new MemoryStream(new ProvinceReport(own).Render(0)));
            using var stream = zip.GetEntry("word/document.xml")!.Open();
            var tables = XDocument.Load(stream).Descendants(W + "tbl").Select(t => t.Elements(W + "tr").Select(r => r.Elements(W + "tc").Select(c => c.Value).ToArray()).ToArray()).ToArray();
            string Goal(string name) => tables.SelectMany(t => t).First(r => r.Length == 5 && r[1] == name)[3];
            Assert.Equal(N(Tt05RegionMetric.NewCases), Goal("Phát hiện mới HIV"));
            Assert.Equal(N(Tt05RegionMetric.Tests), Goal("Lượt xét nghiệm HIV"));
            Assert.Equal(N(Tt05RegionMetric.Methadone), Goal("Đang điều trị Methadone"));
            Assert.Equal(N(Tt05RegionMetric.Arv), Goal("Đang điều trị ARV"));
            Assert.Equal(N(Tt05RegionMetric.PrepEver), Goal("Dùng PrEP ít nhất một lần"));
            var three = tables.SelectMany(t => t).Single(r => r[0] == "Kết quả" && r.Length == 4);
            Assert.Equal(new[] { Tt05RegionMetric.Known, Tt05RegionMetric.OnArv, Tt05RegionMetric.LowViral }.Select(m => ProvinceWord.Percent(f.At(p.Name, m).Num, f.At(p.Name, m).Den)), three.Skip(1).Select(v => v.TrimEnd('*', '†')));

            string N(Tt05RegionMetric m) => f.At(p.Name, m) is { Num: { } v } c ? v.ToString("N0", CultureInfo.GetCultureInfo("vi-VN")) + (c.Partial ? "*" : "") : "";
        }
    }
}
