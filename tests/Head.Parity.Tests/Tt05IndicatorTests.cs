using System.Globalization;
using System.Text.Json;
using Head.Domain.Tables;
using Head.Engine.Tt05;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>Cộng dồn kỳ, báo cáo năm và chỉ số TT05 so với bộ tính JS độc lập <c>oracle/tt05-indicators.cjs</c>.</summary>
public sealed class Tt05IndicatorTests(ITestOutputHelper output)
{
    internal static readonly Lazy<JsonElement> Expected = new(() =>
        JsonDocument.Parse(Tt05Fixture.Bytes("indicators/expected.json")).RootElement);

    private static readonly Dictionary<string, (Tt05Analytics Tt05, Tt05AnnualSeries Annual)> Loaded = [];

    internal static JsonElement Scenario(string id) =>
        Expected.Value.GetProperty("scenarios").EnumerateArray().Single(s => s.GetProperty("id").GetString() == id);

    internal static (Tt05Analytics Tt05, Tt05AnnualSeries Annual) Load(string id)
    {
        lock (Loaded)
        {
            if (Loaded.TryGetValue(id, out var done)) return done;
            var s = Scenario(id);
            var sources = Sources(id);
            var annual = new Tt05AnnualSeries(s.GetProperty("annual").EnumerateArray().Select((f, i) => ((long)i + 1, Annual("indicators/" + f.GetString()))).ToList());
            var estimates = new Tt05Estimates(annual, s.GetProperty("typed").EnumerateArray().Select(t =>
                new Tt05TypedEstimate(Tt05Units.CurrentProvince(t[0].GetString()!)!.Code, t[1].GetInt32(), t[2].GetString()!, t[3].GetDouble(), "2026-12-23", "Khảo sát giả")));
            var external = s.GetProperty("external");
            Tt05Figure Outside(string key, Tt05UnitKey unit, Tt05Period at) => unit.Facility is not null ? default
                : key.StartsWith("estimate.", StringComparison.Ordinal) ? estimates.Value(at.Year, unit.Province, key)
                : external.TryGetProperty($"{at.Year}|{unit.Province}|{key}", out var v) ? new(v.GetDouble()) : default;
            return Loaded[id] = (new(new Tt05Series(sources), Outside), annual);
        }
    }

    internal static List<Tt05Source> Sources(string id) => Scenario(id).GetProperty("files").EnumerateArray()
        .Select((f, i) => new Tt05Source(i + 1, f.GetString()!, Tt05Fixture.Read("indicators/" + f.GetString()))).ToList();

    private static Tt05AnnualReport Annual(string file) => Tt05AnnualParser.Parse(SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes(file)));

    internal static List<Tt05UnitKey> Units(JsonElement scenario, string unit)
    {
        var units = scenario.GetProperty("units");
        IEnumerable<Tt05UnitKey> Facilities() => units.GetProperty("facilities").EnumerateArray().Select(f => new Tt05UnitKey(f[0].GetString()!, f[1].GetString()));
        return unit switch
        {
            "*" => units.GetProperty("provinces").EnumerateArray().Select(p => new Tt05UnitKey(p.GetString()!, null)).ToList(),
            "cs" => Facilities().ToList(),
            _ when unit.Split('|') is [var p, var f] => [new(p, f)],
            _ => [new(unit, null)],
        };
    }

    private static Tt05UnitKey Province(string name) => new(name, null);

    [Fact]
    public void EveryValueMatchesTheIndependentCalculator()
    {
        var compared = 0;
        var values = 0;
        var wrong = new List<string>();
        foreach (var scenario in Expected.Value.GetProperty("scenarios").EnumerateArray())
        {
            var id = scenario.GetProperty("id").GetString()!;
            var (tt05, _) = Load(id);
            var units = new Dictionary<string, List<Tt05UnitKey>>();
            foreach (var c in scenario.GetProperty("cases").EnumerateArray())
            {
                var name = c[0].GetString()!;
                if (!units.TryGetValue(name, out var list)) units[name] = list = Units(scenario, name);
                var code = c[1].GetString()!;
                var span = new Tt05Span(c[3][0].GetInt32(), c[3][1].GetInt32(), c[3][2].GetInt32());
                var r = char.IsDigit(code[0]) ? tt05.Measure(code, span, list) : tt05.Indicator(code, span, list, c[2].GetString());
                static double? Num(JsonElement e) => e.ValueKind == JsonValueKind.Null ? null : e.GetDouble();
                var missing = string.Join(";", r.MissingQuarters.Select(q => $"{q.Year},{q.Quarter}"));
                var wantMissing = string.Join(";", c[9].EnumerateArray().Select(q => $"{q[0]},{q[1]}"));
                compared++;
                if (r.Value is not null) values++;
                if (!Same(r.Value, Num(c[4])) || !Same(r.Num, Num(c[5])) || !Same(r.Den, Num(c[6])) || r.UnitsUsed != c[7].GetInt32() ||
                    r.OneSided != c[8].GetInt32() || missing != wantMissing || r.Complete != c[10].GetBoolean())
                    wrong.Add($"{id} {name} {code} {c[2]} {c[3]}: C# {r.Num}/{r.Den} đv {r.UnitsUsed}, lẻ {r.OneSided}, thiếu [{missing}], đủ {r.Complete}; JS {c[5]}/{c[6]} đv {c[7]}, lẻ {c[8]}, thiếu [{wantMissing}], đủ {c[10]}");
            }
        }

        output.WriteLine($"Đã so {compared} kết quả ({values} có giá trị), lệch {wrong.Count}.");
        Assert.True(values > 50_000, "Bộ số chuẩn quá ít giá trị");
        Assert.True(wrong.Count == 0, $"Lệch {wrong.Count}/{compared}:\n" + string.Join("\n", wrong.Take(15)));
    }

    private static bool Same(double? a, double? b) => a is null || b is null ? a is null == b is null : Math.Abs(a.Value - b.Value) <= 1e-9 * Math.Max(1, Math.Abs(b.Value));

    [Fact]
    public void AnnualReportSeparatesManagedFromEstimated()
    {
        var estimates = 0;
        foreach (var scenario in Expected.Value.GetProperty("scenarios").EnumerateArray())
        {
            var annual = Load(scenario.GetProperty("id").GetString()!).Annual;
            foreach (var file in scenario.GetProperty("annual").EnumerateArray())
            {
                var report = Annual("indicators/" + file.GetString());
                Assert.Equal(6, report.Sheets.Count);
                Assert.All(report.Sheets, s => Assert.Equal(Tt05SheetStatus.Ok, s.Status));
            }

            foreach (var p in scenario.GetProperty("annualValues").EnumerateObject())
            {
                var parts = p.Name.Split('|');
                double? want = p.Value.ValueKind == JsonValueKind.Number ? p.Value.GetDouble() : null;
                Assert.Equal(want, annual.Value(int.Parse(parts[0], CultureInfo.InvariantCulture), parts[1], parts[2]).Value);
                estimates++;
            }
        }

        output.WriteLine($"Đã so {estimates} số của báo cáo năm.");
        Assert.True(estimates > 5_000);
        var one = Load("tinh").Annual;
        Assert.Equal(5000, one.Value(2025, "Hà Tĩnh", "managed.NCMT").Value);
        Assert.Equal(1100, one.Estimate(2025, "Hà Tĩnh", "NCMT").Value);

        // Ghi 0 nghĩa là không làm ước tính; ô trống là chưa có số.
        Assert.Null(one.Estimate(2025, "Hà Tĩnh", "TG").Value);
        Assert.Null(one.Estimate(2025, "Hà Tĩnh", "PNBD").Value);
        Assert.Equal("Chưa có số ước tính năm 2026", one.Estimate(2026, "Hà Tĩnh", "NCMT").Reason);
    }

    /// <summary>Số mong đợi tính tay từ các số viết tay trong tình huống 6, 7 của bộ tính JS, không lấy từ expected.json.</summary>
    [Fact]
    public void CoverageUsesEveryFormerProvinceInTheDenominator()
    {
        var (tt05, annual) = Load("nam-tinh-cu");
        Tt05Result Coverage(int year, params string[] names) =>
            tt05.Indicator("CS-03", Tt05Span.FromStart(year, 4), names.Select(Province).ToList(), "NCMT.BKT");

        // Phú Thọ hiện nay gồm Phú Thọ, Vĩnh Phúc, Hòa Bình: (120 + 90 + 40) / (400 + 350 + 250) = 25%, không phải 250 / 400.
        var phuTho = Coverage(2024, "Phú Thọ");
        Assert.Equal((250d, 1000d, 0.25), (phuTho.Num, phuTho.Den, phuTho.Value));
        Assert.Contains("Số ước tính cộng từ 3 tỉnh trước sáp nhập", phuTho.Notes);

        // Lào Cai và Yên Bái: (30 + 45) / (100 + 150) = 30%. Cao Bằng không sáp nhập: 20 / 80 = 25%.
        Assert.Equal((75d, 250d, 0.3), (Coverage(2024, "Lào Cai").Num, Coverage(2024, "Lào Cai").Den, Coverage(2024, "Lào Cai").Value));
        Assert.Equal(0.25, Coverage(2024, "Cao Bằng").Value);

        // Cần Thơ có Sóc Trăng ghi 0, An Giang có Kiên Giang để trống: không cộng một phần.
        Assert.Null(Coverage(2024, "Cần Thơ").Value);
        Assert.Equal("Chưa có số ước tính của 1 trong 3 tỉnh trước sáp nhập", Coverage(2024, "Cần Thơ").Reason);
        Assert.Equal("Chưa có số ước tính của 1 trong 2 tỉnh trước sáp nhập", Coverage(2024, "An Giang").Reason);

        // Nhóm tỉnh: (250 + 75 + 20) / (1000 + 250 + 80); hai tỉnh thiếu số ước tính không góp cả tử số.
        var all = Coverage(2024, "Phú Thọ", "Cần Thơ", "An Giang", "Lào Cai", "Cao Bằng");
        Assert.Equal((345d, 1330d, 3, 2), (all.Num, all.Den, all.UnitsUsed, all.OneSided));
        Assert.Contains("Chưa có số ước tính của 1 trong 3 tỉnh trước sáp nhập", all.Notes);

        // Năm 2025 có tệp theo tỉnh mới: chỉ dùng dòng mới (330 / 1100), kể cả khi dòng đó ghi 0 mà tệp tỉnh cũ có số.
        Assert.Equal((330d, 1100d, 0.3), (Coverage(2025, "Phú Thọ").Num, Coverage(2025, "Phú Thọ").Den, Coverage(2025, "Phú Thọ").Value));
        Assert.Equal("Chưa có số ước tính năm 2025", Coverage(2025, "Lào Cai").Reason);
        Assert.Equal(11, annual.Estimate(2025, "Cao Bằng", "NCMT").Value);

        // Năm 2024 chỉ có một dòng "Phú Thọ": không đoán.
        var unclear = Load("nam-chua-ro");
        Assert.Equal("Chưa rõ số ước tính năm 2024 theo địa giới trước hay sau sáp nhập",
            unclear.Tt05.Indicator("CS-03", Tt05Span.FromStart(2024, 4), [Province("Phú Thọ")], "NCMT.BKT").Reason);
        Assert.Null(unclear.Annual.Value(2024, "Phú Thọ", "site.opc").Value);
    }

    [Fact]
    public void AnnualTotalsAreRecomputedFromTheirParts()
    {
        var annual = Load("nam-tinh-cu").Annual;

        // Bảng 2 của Cao Bằng: 10 + 40 đồng nhiễm, 6 + 14 đã điều trị; cột 15 của tệp ghi 70.
        Assert.Equal((50, 20), (annual.Value(2024, "Cao Bằng", "hcv.all").Value, annual.Value(2024, "Cao Bằng", "hcvTreated.all").Value));

        // Bảng 1: Vĩnh Phúc trống cột PNBD nên tổng của Phú Thọ hiện nay trống.
        Assert.Equal("Chưa có số của 1 trong 3 tỉnh trước sáp nhập", annual.Value(2024, "Phú Thọ", "start.all").Reason);
        Assert.NotNull(annual.Value(2024, "Phú Thọ", "start.MSM").Value);

        var differences = Annual("indicators/nam-tinh-cu-nam.xlsx").Sheets.SelectMany(s => s.Differences).ToList();
        Assert.Equal([("Yên Bái", 1, 7d), ("Cao Bằng", 6, -5d)], differences.Select(d => (d.Province, d.Table, d.Written - d.Computed)));
        Assert.StartsWith("C", differences[0].Cell, StringComparison.Ordinal);
        Assert.StartsWith("I", differences[1].Cell, StringComparison.Ordinal);
        Assert.DoesNotContain(Tt05AnnualParser.Tables.Single(t => t.Number == 2).Totals, t => t.Side.Length > 0);
    }

    [Theory]
    [InlineData("12 tháng năm 2024", "Tệp số liệu cả năm, HEAD tự cộng từ 4 quý")]
    [InlineData("Năm - 2024", "Tệp số liệu cả năm, HEAD tự cộng từ 4 quý")]
    [InlineData("6 tháng đầu năm 2024", "Tệp số liệu 6 tháng, HEAD tự cộng từ các quý")]
    public void CumulativeFileIsNotReadAsAQuarter(string label, string message)
    {
        var raw = SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes("indicators/sap-nhap-2.xlsx"));
        var changed = raw with
        {
            Sheets = raw.Sheets.ToDictionary(p => p.Key, p => new RawSheet(p.Value.Range, p.Value.Merges,
                Enumerable.Range(0, p.Value.Range!.Value.EndRow + 1).ToDictionary(r => r, r => Enumerable.Range(0, p.Value.Range.Value.EndCol + 1)
                    .Select(c => p.Value.Cell(r, c) is string s && s.StartsWith("Quý ", StringComparison.Ordinal) ? label : p.Value.Cell(r, c)).ToArray()))),
        };
        Assert.StartsWith(message, Assert.Throws<Tt05ParseException>(() => Tt05Parser.Parse(changed, "quy-4-2024.xlsx")).Message, StringComparison.Ordinal);
    }

    /// <summary>
    /// Tiêu đề và ô gộp chép từ tệp hệ thống xuất, đã bỏ hết số và tên tỉnh. Mỗi ô số ghi 100 cộng số thứ tự cột của nó, nên giá trị đọc
    /// được chính là cột mà bộ đọc đã chọn. Vị trí mong đợi viết tay.
    /// </summary>
    [Fact]
    public void AnnualReportFindsEveryColumnUnderTheExportedHeaders()
    {
        using var stream = typeof(Tt05IndicatorTests).Assembly.GetManifestResourceStream("tt05-annual-headers.json")!;
        using var doc = JsonDocument.Parse(stream);
        var sheets = new Dictionary<string, RawSheet>();
        foreach (var sheet in doc.RootElement.EnumerateObject())
        {
            const int Width = 32;
            var first = sheet.Value.GetProperty("firstRow").GetInt32();
            var rows = Enumerable.Range(0, first + 2).ToDictionary(r => r, _ => new object?[Width]);
            foreach (var c in sheet.Value.GetProperty("cells").EnumerateArray()) rows[c[0].GetInt32()][c[1].GetInt32()] = c[2].GetString();
            rows[first][1] = "Năm - 2025";
            rows[first + 1] = Enumerable.Range(1, Width).Select(c => c == 2 ? "Hà Tĩnh" : (object)(100d + c)).ToArray();
            var merges = sheet.Value.GetProperty("merges").EnumerateArray().Select(m => new SheetRange(m[0].GetInt32(), m[1].GetInt32(), m[2].GetInt32(), m[3].GetInt32())).ToList();
            sheets[sheet.Name] = new(new SheetRange(0, 0, first + 1, Width - 1), merges, rows);
        }

        var report = Tt05AnnualParser.Parse(new RawWorkbook(sheets.Keys.ToList(), sheets, false));
        Assert.All(report.Sheets, s => Assert.Equal((Tt05SheetStatus.Ok, 1), (s.Status, s.Blocks.Single().Rows.Count)));
        IEnumerable<int> Read(int table) => Tt05AnnualParser.Tables.Single(t => t.Number == table).Columns
            .Select(c => (int)report.Sheets.Single(s => s.Number == table).Blocks.Single().Rows.Single().Values[c.Key] - 100);
        Assert.Equal([4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 16, 17, 18, 19, 20], Read(1));
        Assert.Equal(Enumerable.Range(3, 12), Read(2));
        var risk = report.Sheets.Single(s => s.Number == 3).Blocks.Single().Rows.Single().Values;

        // Hai cột ước tính PNBD (7), MSM (10) lưu đúng theo tiêu đề; đổi chỗ khi tra số của năm 2025 (QĐ-T62).
        Assert.Equal((104, 107, 110, 113), (risk["estimate.NCMT"], risk["column.PNBD"], risk["column.MSM"], risk["estimate.TG"]));
        Assert.Equal((103, 106, 109, 112), (risk["managed.NCMT"], risk["managed.PNBD"], risk["managed.MSM"], risk["managed.TG"]));
        var annual = new Tt05AnnualSeries([(1, report)]);
        Assert.Equal((104, 110, 107, 113), (Estimate(annual, 2025, "NCMT"), Estimate(annual, 2025, "PNBD"), Estimate(annual, 2025, "MSM"), Estimate(annual, 2025, "TG")));
        Assert.Contains("năm 2025", annual.Estimate(2025, "Hà Tĩnh", "PNBD").Note, StringComparison.Ordinal);
        Assert.Contains("đổi lại", annual.Estimate(2025, "Hà Tĩnh", "MSM").Note, StringComparison.Ordinal);
        Assert.Null(annual.Estimate(2025, "Hà Tĩnh", "NCMT").Note);
        Assert.Null(annual.Value(2025, "Hà Tĩnh", "managed.MSM").Note);

        // Cách đọc lấy từ danh sách năm: "theo tiêu đề" thì không đổi chỗ và không ghi chú.
        var header = new Tt05AnnualSeries([(1, report)], Tt05EstimateColumns.Default with { Years = new Dictionary<int, Tt05EstimateReading> { [2025] = Tt05EstimateReading.Header } });
        Assert.Equal((107, 110), (Estimate(header, 2025, "PNBD"), Estimate(header, 2025, "MSM")));
        Assert.Null(header.Estimate(2025, "Hà Tĩnh", "PNBD").Note);

        // Tệp nạp bằng bản cũ không lưu cột theo tiêu đề: không đoán, yêu cầu nạp lại.
        var old = new Tt05AnnualReport(report.Sheets.Select(s => s with
        {
            Blocks = s.Blocks.Select(b => b with { Rows = b.Rows.Select(r => r with { Values = r.Values.ToDictionary(v => v.Key.Replace("column.", "estimate.", StringComparison.Ordinal), v => v.Value) }).ToList() }).ToList(),
        }).ToList());
        var stale = new Tt05AnnualSeries([(1, old)]);
        Assert.StartsWith("Nạp lại tệp báo cáo năm 2025", stale.Estimate(2025, "Hà Tĩnh", "MSM").Reason, StringComparison.Ordinal);
        Assert.Equal(104, Estimate(stale, 2025, "NCMT"));

        // Cột Tổng ghi sẵn được tìm thấy ở cả sáu chỗ: số giả (thứ tự cột) khác tổng tự cộng.
        Assert.Equal(["C8", "I8", "O8", "I8", "P8", "W8"], report.Sheets.SelectMany(s => s.Differences).Select(d => d.Cell));
    }

    private static double? Estimate(Tt05AnnualSeries annual, int year, string group) => annual.Estimate(year, "Hà Tĩnh", group).Value;

    /// <summary>Chỉ năm 2025 được đổi chỗ. Năm 2024 tệp có số nhưng chưa xác nhận cột: để trống, nêu lý do; NCMT và TG vẫn tính.</summary>
    [Fact]
    public void EstimatesOfUnconfirmedYearsAreLeftBlank()
    {
        const string Reason = "Chưa xác nhận cột số ước tính của phụ nữ bán dâm và nam quan hệ tình dục đồng giới năm 2024";
        var (tt05, annual) = Load("nam-tinh-cu");
        Tt05Result Coverage(int year, string variant, params string[] names) =>
            tt05.Indicator("CS-03", Tt05Span.FromStart(year, 4), names.Select(Province).ToList(), variant);
        foreach (var name in new[] { "Cao Bằng", "Phú Thọ" })
        {
            foreach (var variant in new[] { "PNBD.BCS", "MSM.BCS" })
            {
                var blank = Coverage(2024, variant, name);
                Assert.Equal((null, Reason), (blank.Value, blank.Reason));
            }

            Assert.True(annual.HasUnconfirmed(2024, name));
            Assert.NotNull(Coverage(2024, "NCMT.BKT", name).Value);
            Assert.NotNull(annual.Estimate(2024, name, "TG").Value);
        }

        Assert.Equal(Reason, Coverage(2024, "MSM.BCS", "Cao Bằng", "Phú Thọ").Reason);
        Assert.False(annual.HasUnconfirmed(2025, "Phú Thọ"));
        Assert.NotNull(annual.Estimate(2025, "Phú Thọ", "MSM").Value);

        // Không có tệp của năm đó thì là chưa có số, không phải chưa xác nhận.
        Assert.Equal("Chưa có số ước tính năm 2026", annual.Estimate(2026, "Cao Bằng", "MSM").Reason);
    }

    /// <summary>QĐ-T63: số nhập tay thay số của tệp và thay phép cộng tỉnh cũ. Mẫu số viết tay, không lấy từ expected.json.</summary>
    [Fact]
    public void TypedEstimatesComeBeforeTheFileForTheirOwnYearAndGroupOnly()
    {
        const string Typed = "Số ước tính nhập tay ngày 23/12/2026. Nguồn: Khảo sát giả";
        var (tt05, _) = Load("nhap-tay");
        Tt05Result Of(Tt05Analytics from, int year, string variant, params string[] names) =>
            from.Indicator("CS-03", Tt05Span.FromStart(year, 4), names.Select(Province).ToList(), variant);

        // Phú Thọ: 250 / 500 thay cho 250 / (400 + 350 + 250). Cần Thơ thiếu một tỉnh cũ: nhập tay xong có số, 140 / 700.
        var phuTho = Of(tt05, 2024, "NCMT.BKT", "Phú Thọ");
        Assert.Equal((250d, 500d, 0.5, Typed), (phuTho.Num, phuTho.Den, phuTho.Value, phuTho.Typed));
        Assert.DoesNotContain(phuTho.Notes, n => n.StartsWith("Số ước tính cộng từ", StringComparison.Ordinal));
        Assert.Equal((140d, 700d, 0.2), (Of(tt05, 2024, "NCMT.BKT", "Cần Thơ").Num, Of(tt05, 2024, "NCMT.BKT", "Cần Thơ").Den, Of(tt05, 2024, "NCMT.BKT", "Cần Thơ").Value));

        // Năm khác, nhóm khác của cùng tỉnh vẫn theo tệp.
        Assert.Equal((330d, 1100d, null), (Of(tt05, 2025, "NCMT.BKT", "Phú Thọ").Num, Of(tt05, 2025, "NCMT.BKT", "Phú Thọ").Den, Of(tt05, 2025, "NCMT.BKT", "Phú Thọ").Typed));
        Assert.Equal((432d, 640d), (Of(tt05, 2025, "PNBD.BCS", "Phú Thọ").Den, Of(tt05, 2024, "MSM.BCS", "Phú Thọ").Den));
        Assert.StartsWith("Chưa xác nhận cột", Of(tt05, 2024, "PNBD.BCS", "Phú Thọ").Reason, StringComparison.Ordinal);

        // Nhiều tỉnh: ghi số tỉnh dùng số nhập tay, không liệt kê từng nguồn.
        var all = Of(tt05, 2024, "NCMT.BKT", "Phú Thọ", "Cần Thơ", "Lào Cai");
        Assert.Equal((465d, 1450d, "Có 2 tỉnh dùng số nhập tay"), (all.Num, all.Den, all.Typed));
        Assert.DoesNotContain(all.Notes, n => n.Contains("Khảo sát giả", StringComparison.Ordinal));

        // Chỉ có tệp quý: 330 / 660. Năm 2024 chưa nhập thì để trống, không lấy số năm 2025.
        var quarterly = Load("nhap-tay-khong-tep").Tt05;
        Assert.Equal(0.5, Of(quarterly, 2025, "NCMT.BKT", "Phú Thọ").Value);
        Assert.Equal((null, "Chưa có số ước tính năm 2024"), (Of(quarterly, 2024, "NCMT.BKT", "Phú Thọ").Value, Of(quarterly, 2024, "NCMT.BKT", "Phú Thọ").Reason));
        Assert.Null(Of(quarterly, 2025, "MSM.BCS", "Phú Thọ").Value);
    }

    [Fact]
    public void FileColumnBesideTheTypedNumberSaysWhyItIsBlank()
    {
        var e = new Tt05Estimates(Load("nam-tinh-cu").Annual, []);
        Assert.Equal((new(1000, "1.000"), new(null, "Thiếu số của 1 trong 3 tỉnh cũ"), new(null, "Thiếu số của 1 trong 2 tỉnh cũ")),
            (e.InFile(2024, "Phú Thọ", "NCMT"), e.InFile(2024, "Cần Thơ", "NCMT"), e.InFile(2024, "An Giang", "NCMT")));
        Assert.Equal(new(null, "Tệp có số nhưng chưa xác nhận đúng cột"), e.InFile(2024, "Phú Thọ", "MSM"));
        Assert.Equal(new(null, "Chưa có số"), e.InFile(2026, "Phú Thọ", "MSM"));
        Assert.Equal("Chưa có số", new Tt05Estimates(new([]), []).InFile(2025, "Cao Bằng", "NCMT").Text);
        Assert.Contains("đã đổi lại", e.FileNote(2025, "Phú Thọ"), StringComparison.Ordinal);
        Assert.Equal("Nhập tay số ước tính của hai nhóm chưa xác nhận để tính độ bao phủ năm 2024.", e.FileNote(2024, "Phú Thọ"));
        Assert.Equal("Chưa nạp báo cáo năm 2026. Vẫn tính được độ bao phủ bằng số nhập tay.", e.FileNote(2026, "Phú Thọ"));

        Assert.Equal("Nhập số của toàn tỉnh hiện nay, gồm Đồng Nai và Bình Phước trước sáp nhập", Tt05Estimates.Scope("Đồng Nai"));
        Assert.StartsWith("Nhập số của toàn tỉnh hiện nay, gồm Phú Thọ, ", Tt05Estimates.Scope("Phú Thọ"), StringComparison.Ordinal);
        var provinces = Head.Engine.Geo.AreaCatalog.Default.Provinces;
        Assert.Equal(23, provinces.Count(p => Tt05Estimates.Scope(p.Name) is not null)); // 34 tỉnh, 11 tỉnh không sáp nhập
        Assert.Null(Tt05Estimates.Scope("Cao Bằng"));
        Assert.Null(Tt05Estimates.Scope("Huế"));
    }

    [Theory]
    [InlineData("", null), InlineData("  ", null), InlineData("1", 1d), InlineData("1200", 1200d), InlineData("1.200", 1200d), InlineData("1 200", 1200d), InlineData("1\u00a0200", 1200d), InlineData("1.200.000", 1200000d)]
    public void TypedNumbersAreRead(string text, double? want)
    {
        Assert.True(Tt05Estimates.TryRead(text, out var value));
        Assert.Equal(want, value);
    }

    [Theory]
    [InlineData("0"), InlineData("000"), InlineData("-5"), InlineData("12.5"), InlineData("12,5"), InlineData("1.20"), InlineData("1.200 000"), InlineData("khoảng 300"), InlineData("1e3"), InlineData("1234567890123")]
    public void AnythingElseIsRefused(string text) => Assert.False(Tt05Estimates.TryRead(text, out _));

    [Fact]
    public void AnnualReportRefusesAColumnItCannotIdentify()
    {
        var raw = SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes("indicators/tinh-nam.xlsx"));
        var sheet = raw.Sheet("Bảng 3")!;
        var rows = Enumerable.Range(0, sheet.Range!.Value.EndRow + 1)
            .ToDictionary(r => r, r => Enumerable.Range(0, sheet.Range.Value.EndCol + 1)
                .Select(c => sheet.Cell(r, c) is string s ? s.Replace("Số ước tính (2)", "Số người (2)", StringComparison.Ordinal) : sheet.Cell(r, c)).ToArray());
        var changed = raw with { Sheets = raw.Sheets.ToDictionary(p => p.Key, p => p.Key == "Bảng 3" ? new(sheet.Range, sheet.Merges, rows) : p.Value) };
        var annual = Tt05AnnualParser.Parse(changed);
        var risk = annual.Sheets.Single(s => s.Number == 3);
        Assert.Equal(Tt05SheetStatus.Mismatch, risk.Status);
        Assert.Equal(4, risk.Problems.Count);
        Assert.Null(new Tt05AnnualSeries([(1, annual)]).Value(2025, "Hà Tĩnh", "managed.NCMT").Value);
        Assert.All(annual.Sheets.Where(s => s.Number != 3), s => Assert.Equal(Tt05SheetStatus.Ok, s.Status));

        var quarterly = SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes("indicators/tinh-1.xlsx"));
        Assert.Contains("báo cáo năm", Assert.Throws<Tt05ParseException>(() => Tt05Parser.Parse(raw, "nam.xlsx")).Message, StringComparison.Ordinal);
        Assert.False(Tt05AnnualParser.Recognizes(quarterly));
        Assert.Throws<Tt05ParseException>(() => Tt05AnnualParser.Parse(quarterly));
    }

    [Fact]
    public void MissingQuarterIsNamedAndNeverCalledAFullPeriod()
    {
        var (tt05, _) = Load("thieu-quy");
        Tt05UnitKey[] unit = [Province("Lạng Sơn")];
        var year = tt05.Measure("2.171", Tt05Span.FromStart(2024, 4), unit);
        Assert.Equal("Quý 1, Quý 3, Quý 4 năm 2024", year.PeriodLabel);
        Assert.Equal(["Thiếu kỳ báo cáo Quý 2 năm 2024"], year.Notes);
        Assert.False(year.Complete);
        Assert.Equal("Quý 1 năm 2024", tt05.Measure("2.171", Tt05Span.FromStart(2024, 2), unit).PeriodLabel);

        // Số ở cuối kỳ không phụ thuộc quý ở giữa.
        var current = tt05.Measure("4.65", Tt05Span.FromStart(2024, 4), unit);
        Assert.True(current.Complete);
        Assert.Equal("Cả năm 2024", current.PeriodLabel);
        Assert.Equal("Quý 3 năm 2025", tt05.Measure("4.65", Tt05Span.FromStart(2025, 4), unit).PeriodLabel);

        var none = tt05.Measure("2.171", Tt05Span.OfQuarter(2026, 1), unit);
        Assert.Null(none.Value);
        Assert.Equal(Tt05Analytics.NoValue, none.Reason);

        // Độ bao phủ cần Quý IV; độ phủ tải lượng cần đủ 4 quý.
        Assert.Equal("Chưa đủ quý để tính", tt05.Indicator("CS-03", Tt05Span.FromStart(2025, 4), unit, "NCMT.BKT").Reason);
        Assert.Equal("Chỉ tính theo năm", tt05.Indicator("CS-03", Tt05Span.OfQuarter(2024, 4), unit, "NCMT.BKT").Reason);
        Assert.Equal("Chưa đủ quý để tính", tt05.Indicator("CS-07", Tt05Span.OfQuarter(2024, 4), unit).Reason);

        // Bỏ trị, tử vong: thiếu Quý 1 thì mẫu số là đầu kỳ của quý đầu tiên được cộng.
        var lost = tt05.Indicator("CS-05", Tt05Span.FromStart(2026, 2), unit);
        Assert.Equal(tt05.Measure("4.9", Tt05Span.OfQuarter(2026, 2), unit).Value, lost.Den);
        Assert.False(lost.Complete);
    }

    [Fact]
    public void RatioOver100IsKeptWithAReason()
    {
        var (tt05, _) = Load("o-trong");
        Tt05UnitKey[] unit = [Province("Cao Bằng")];
        var over = tt05.Indicator("CS-08", Tt05Span.OfQuarter(2024, 1), unit);
        Assert.Equal(1.5, over.Value);
        Assert.Contains(over.Notes, n => n.StartsWith("Trên 100%.", StringComparison.Ordinal));
        Assert.Equal("Mẫu số bằng 0", tt05.Indicator("CS-08", Tt05Span.OfQuarter(2025, 1), unit).Reason);
        Assert.Equal(1, tt05.Indicator("QD-T57", Tt05Span.OfQuarter(2024, 2), unit).Value);
        Assert.Null(tt05.Indicator("CS-06", Tt05Span.OfQuarter(2024, 1), unit).Value);
    }

    [Fact]
    public void ManyUnitsReportHowManyHaveData()
    {
        var (tt05, _) = Load("toan-quoc");
        var quarter = tt05.Measure("4.65", Tt05Span.OfQuarter(2026, 4), Tt05Series.AllProvinces);
        Assert.Equal((33, 34), (quarter.UnitsUsed, quarter.UnitsTotal));
        var sum = tt05.Measure("2.171", Tt05Span.FromStart(2026, 4), Tt05Series.AllProvinces);
        Assert.Equal([Province("Sơn La")], sum.PartialUnits.Keys);
        Assert.False(sum.Complete);
        Assert.Contains("1 đơn vị thiếu một số quý", sum.Notes);
        Assert.NotEqual("Cả năm 2026", sum.PeriodLabel);

        var tpt = tt05.Indicator("CS-08", Tt05Span.OfQuarter(2025, 4), Tt05Series.AllProvinces);
        Assert.Equal(2, tpt.OneSided);
        Assert.Contains("2 đơn vị chỉ có tử số hoặc mẫu số, không đưa vào tỷ lệ", tpt.Notes);
        Assert.Equal(Tt05Exclusion.OnlyDenominator, tpt.Excluded[Province("Lai Châu")]);

        Assert.Contains("Có quý cộng từ số của các tỉnh trước sáp nhập", tt05.Measure("4.65", Tt05Span.OfQuarter(2025, 1), Tt05Series.AllProvinces).Notes);
        Assert.NotNull(Tt05Analytics.Compare(tpt, tpt).Change);
        Assert.NotNull(Tt05Analytics.Compare(quarter, tt05.Measure("4.65", Tt05Span.OfQuarter(2025, 3), Tt05Series.AllProvinces)).Reason);
    }

    [Fact]
    public void MergedProvinceNeedsEveryFormerProvince()
    {
        var (tt05, _) = Load("sap-nhap");
        var second = tt05.Measure("4.65", Tt05Span.OfQuarter(2025, 2), [Province("Cần Thơ")]);
        Assert.Null(second.Value);
        Assert.Contains("Có quý không dùng được: thiếu số của 1 trong 3 tỉnh trước sáp nhập", second.Notes);
        Assert.Contains("Chưa rõ số của một số quý theo địa giới trước hay sau sáp nhập",
            tt05.Measure("4.65", Tt05Span.OfQuarter(2024, 4), [Province("Cần Thơ")]).Notes);
    }

    [Fact]
    public void ProgressAgainstTheYearlyTarget()
    {
        var (tt05, _) = Load("tinh");
        var result = tt05.Measure("4.23", Tt05Span.FromStart(2026, 3), [Province("Hà Tĩnh")]);
        var progress = Tt05Analytics.Progress(result, 400);
        Assert.Equal(result.Value / 400, progress.Value);
        Assert.Equal("9 tháng năm 2026", progress.PeriodLabel);
        Assert.Equal("Chưa có chỉ tiêu", Tt05Analytics.Progress(result, null).Reason);
        Assert.Null(Tt05Analytics.Progress(result, 0).Value);
        Assert.Null(Tt05Analytics.Progress(new Tt05Result(), 400).Value);
    }

    [Fact]
    public void DuplicateRowsAreNotChosenAtRandom()
    {
        var row = new Tt05Row("Hà Tĩnh", 10, 1, Enumerable.Repeat<double?>(5, 94).ToArray(), null);
        var sheet = new Tt05Sheet("Bảng 4", Tt05SheetStatus.Ok, [], [], [new("Quý 1 - Năm 2026", 9, [], [row, row with { Row = 11 }])]);
        var tt05 = new Tt05Analytics(new Tt05Series([new(1, "a.xlsx", new([sheet]))]));
        var result = tt05.Measure("4.65", Tt05Span.OfQuarter(2026, 1), [Province("Hà Tĩnh")]);
        Assert.Null(result.Value);
        Assert.Contains("Có quý không dùng được: trùng tên", result.Notes);
        Assert.Throws<ArgumentException>(() => tt05.Measure("4.10", Tt05Span.OfQuarter(2026, 1), [Province("Hà Tĩnh")]));
    }

    [Fact]
    public void IndicatorListIsConsistentAndMatchesThePublishedGuide()
    {
        var set = Tt05IndicatorSet.Default;
        Assert.Equal(["CS-01", "CS-02", "CS-05"], set.Indicators.Where(i => i.WordOnly).Select(i => i.Id));
        Assert.DoesNotContain(set.Indicators, i => i.Code == "CS-04");
        Assert.Equal(set.Indicators.Count, set.Indicators.Select(i => i.Id).Distinct().Count());
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(dir.FullName, "Head.slnx"))) dir = dir.Parent!;
        var guide = File.ReadAllText(Path.Combine(dir.FullName, "docs/ke-hoach/2.1.0/CHI_SO_TT05.md"));
        var vi = CultureInfo.GetCultureInfo("vi-VN");
        foreach (var i in set.Indicators)
        {
            var e = i.Explanation;
            string[] fields = [i.Code, e.Name, e.About, e.Formula, e.Source, e.Example, e.Note];
            Assert.DoesNotContain(fields, string.IsNullOrWhiteSpace);
            Assert.Contains("| " + string.Join(" | ", fields) + " |", guide, StringComparison.Ordinal);

            // Ví dụ phải ra đúng kết quả đã ghi.
            var ratio = i.ExampleNum / i.ExampleDen;
            Assert.EndsWith("= " + (i.Percent ? (100 * ratio).ToString("0.#", vi) + "%." : ratio.ToString("0.0#", vi) + "."), e.Example, StringComparison.Ordinal);

            // Hai mục trong một vế phải có cùng cách cộng dồn.
            foreach (var side in i.Variants.SelectMany(v => new[] { v.Num, v.Den }).Where(s => !s[0].StartsWith("ext:", StringComparison.Ordinal)))
            {
                var kinds = side.Select(k => Tt05Catalog.Default.Column(k).Accumulation).Distinct().ToList();
                Assert.Single(kinds);
                Assert.NotEqual(Tt05Accumulation.None, kinds[0]);
            }
        }
    }
}
