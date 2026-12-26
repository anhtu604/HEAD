using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using System.Xml.Linq;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

// Sổ Excel báo cáo TT05 ba tuyến (4b): đọc lại tệp đã ghi, so mọi ô số với cách tính thứ hai ở oracle/tt05-region.cjs.
public sealed class ReportWorkbookTests
{
    private static readonly XNamespace X = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    internal static readonly double Created = new DateTimeOffset(2026, 10, 1, 0, 0, 0, TimeSpan.Zero).ToUnixTimeMilliseconds();
    public static TheoryData<string> Cases => new(RegionWordTests.Expected.GetProperty("cases").EnumerateObject().Select(c => c.Name));

    internal sealed record Cell(string? Text, double? Number, string Format, bool Quoted);
    internal sealed record Page(string Name, IReadOnlyDictionary<string, Cell> Cells, XElement Xml)
    {
        public Cell? At(int row, int col) => Cells.GetValueOrDefault(Head.Export.Xlsx.XlsxWriter.ColumnName(col) + row);
        public int Last => Cells.Keys.Max(k => int.Parse(k.TrimStart([.. "ABCDEFGHIJKLMNOPQRSTUVWXYZ"]), CultureInfo.InvariantCulture));
    }

    /// <summary>Đủ các phần của một báo cáo, từ một tình huống của bộ tính đối chứng.</summary>
    internal static (Tt05RegionInput Input, Tt05RegionFigures Figures, RegionHeading Heading, ReportProvince? Own) Parts(string id, Func<string, Tt05Period?, string?, Tt05Row, Tt05Row>? edit = null)
    {
        var area = RegionWordTests.Expected.GetProperty("cases").GetProperty(id).GetProperty("area").GetString()!;
        var input = RegionWordTests.Input(id, edit);
        var figures = new Tt05RegionFigures(input);
        var institute = TierRegistry.Institutes.FirstOrDefault(i => i.Id == area);
        var heading = RegionHeading.Of(institute) with { Banner = "BẢN THỬ · DỮ LIỆU GIẢ · không dùng để báo cáo" };
        if (area == "TW" || institute is not null) return (input, figures, heading, null);
        var province = new Tt05ProvinceInput
        {
            Province = area, Key = area, City = area is "Huế", Now = input.Now, Cut = input.Cut, Quarterly = input.Quarterly, Annual = new([]), Estimates = new(new([]), []), Plhiv = input.Plhiv[area],
            Hiv = input.Hiv is { } h ? new(h.Aggregator, [.. h.People.Where(r => r.Province == area)], 0, "") : null,
            Targets = new Dictionary<int, double?[]> { [2026] = [.. RegionWordTests.Expected.GetProperty("targets").EnumerateArray().Select(v => v.ValueKind == JsonValueKind.Null ? (double?)null : v.GetDouble())] },
        };
        return (input, figures, heading, new(province, new(province)));
    }

    internal static byte[] Book(string id, Func<string, Tt05Period?, string?, Tt05Row, Tt05Row>? edit = null)
    {
        var (input, figures, heading, own) = Parts(id, edit);
        return new ReportWorkbook(input, figures, heading, own).Render(Created);
    }

    internal static IReadOnlyList<Page> Read(byte[] bytes)
    {
        using var zip = new ZipArchive(new MemoryStream(bytes));
        XElement Xml(string name)
        {
            using var stream = zip.GetEntry(name)!.Open();
            return XDocument.Load(stream).Root!;
        }

        var styles = Xml("xl/styles.xml");
        var formats = styles.Descendants(X + "numFmt").ToDictionary(n => (int)n.Attribute("numFmtId")!, n => (string)n.Attribute("formatCode")!);
        var looks = styles.Element(X + "cellXfs")!.Elements(X + "xf").Select(x => (Format: formats.GetValueOrDefault((int)x.Attribute("numFmtId")!, ""), Quoted: (string?)x.Attribute("quotePrefix") == "1")).ToList();
        return [.. Xml("xl/workbook.xml").Descendants(X + "sheet").Select((s, i) =>
        {
            var xml = Xml($"xl/worksheets/sheet{i + 1}.xml");
            Assert.Empty(xml.Descendants(X + "f"));
            return new Page((string)s.Attribute("name")!, xml.Descendants(X + "c").Where(c => c.HasElements).ToDictionary(c => (string)c.Attribute("r")!, c =>
            {
                var (format, quoted) = looks[(int)c.Attribute("s")!];
                return c.Element(X + "is") is { } text ? new Cell(text.Value, null, format, quoted) : new Cell(null, double.Parse(c.Element(X + "v")!.Value, CultureInfo.InvariantCulture), format, quoted);
            }), xml);
        })];
    }

    private static string FormatOf(string kind, double value) => kind[0] switch
    {
        'N' => "#,##0" + (kind.Length > 1 ? $"\"{kind[1..]}\"" : ""),
        'P' => "0.0%" + (kind.Length > 1 ? $"\"{kind[1..]}\"" : ""),
        'G' => "0%",
        _ => Math.Abs(value) < 0.0005 ? "0.0%;0.0%" : "+0.0%;-0.0%",
    };

    [Theory]
    [MemberData(nameof(Cases))]
    public void EveryCellMatchesTheSecondCalculation(string id)
    {
        var bytes = Book(id);
        if (Environment.GetEnvironmentVariable("HEAD_PREVIEW_DIR") is { } dir) File.WriteAllBytes(Path.Combine(dir, id + ".xlsx"), bytes);
        Assert.Empty(Schema.Errors(bytes));
        var pages = Read(bytes);
        var area = RegionWordTests.Expected.GetProperty("cases").GetProperty(id).GetProperty("area").GetString()!;
        string[] order = area == "TW" ? ["Đọc trước", "Tổng hợp", "Theo Viện", "Số theo tỉnh", "Tỷ lệ theo tỉnh", "Xếp thứ tự", "Theo quý", "Số phát hiện", "Cần rà soát", "Cách tính"]
            : TierRegistry.Institutes.Any(i => i.Id == area) ? ["Đọc trước", "Tổng hợp", "Số theo tỉnh", "Tỷ lệ theo tỉnh", "Xếp thứ tự", "Theo quý", "Số phát hiện", "Cần rà soát", "Cách tính"]
            : ["Đọc trước", "Tổng hợp", "Theo cơ sở", "Tiến độ chỉ tiêu", "Theo quý", "Cần rà soát", "Cách tính"];
        Assert.Equal(order, pages.Select(p => p.Name));

        var want = RegionWordTests.Expected.GetProperty("cases").GetProperty(id).GetProperty("excel");
        Assert.Equal(order.Except(["Đọc trước", "Cách tính"]).Order(StringComparer.Ordinal), want.EnumerateObject().Select(s => s.Name).Order(StringComparer.Ordinal));
        var numbers = 0;
        foreach (var sheet in want.EnumerateObject())
        {
            var page = pages.Single(p => p.Name == sheet.Name);
            var rows = sheet.Value.EnumerateArray().ToList();
            Assert.Equal(5 + rows.Count, page.Last);
            if (sheet.Name is "Theo cơ sở" or "Số theo tỉnh" or "Tỷ lệ theo tỉnh" or "Số phát hiện")
            {
                var filter = page.Xml.Element(X + "autoFilter");
                if (rows.Count <= 1) Assert.Null(filter);
                else Assert.Equal($"A5:{Head.Export.Xlsx.XlsxWriter.ColumnName(rows[0].GetArrayLength() - 1)}{page.Last - 1}", (string?)filter?.Attribute("ref"));
            }
            if (sheet.Name == "Cần rà soát")
            {
                var keys = area == "TW" ? 5 : 6;
                Assert.Equal(rows.Select(r => r.GetString()!).Order(StringComparer.Ordinal), Enumerable.Range(6, rows.Count).Select(r => string.Join("|", Enumerable.Range(0, keys).Select(c => page.At(r, c)!.Text))).Order(StringComparer.Ordinal));
                Assert.All(Enumerable.Range(6, rows.Count), r => Assert.All(new[] { keys, keys + 2 }, c => Assert.NotNull(page.At(r, c)?.Text)));
                Assert.DoesNotContain(page.Cells.Values, c => c.Number is not null);
                continue;
            }

            for (var r = 0; r < rows.Count; r++)
            {
                var cells = rows[r].EnumerateArray().ToList();
                for (var c = 0; c < cells.Count; c++)
                {
                    var (got, at) = (page.At(6 + r, c), $"{id} · {sheet.Name} · {Head.Export.Xlsx.XlsxWriter.ColumnName(c)}{6 + r}");
                    if (cells[c].ValueKind == JsonValueKind.Null) Assert.True(got is null, $"{at}: phải để trống, đang ghi {got}");
                    else if (cells[c].ValueKind == JsonValueKind.Array)
                    {
                        numbers++;
                        var value = cells[c][0].GetDouble();
                        // So đúng giá trị nhị phân: tỷ lệ là một phép chia, không làm tròn trước.
                        Assert.True(got?.Number == value, $"{at}: cần {value:R}, đang ghi {got?.Number:R}");
                        Assert.True(got!.Format == FormatOf(cells[c][1].GetString()!, value), $"{at}: {got.Format} khác {cells[c][1]}");
                    }
                    else if (cells[c].GetString() is "~") Assert.True(got?.Text is { Length: > 3 }, $"{at}: thiếu lý do");
                    else if (cells[c].GetString() is not "?") Assert.Equal(cells[c].GetString(), got?.Text);
                }

                Assert.Null(page.At(6 + r, cells.Count));
            }

            // Không số nào nằm ngoài các ô đã so.
            Assert.All(page.Cells.Where(c => c.Value.Number is not null), c => Assert.True(int.Parse(c.Key.TrimStart([.. "ABCDEFGHIJKLMNOPQRSTUVWXYZ"]), CultureInfo.InvariantCulture) >= 6));
        }

        Assert.Equal(numbers, pages.Sum(p => p.Cells.Values.Count(c => c.Number is not null)));
        Assert.All(pages.SelectMany(p => p.Cells), c => Assert.DoesNotMatch(@"\p{L}  \p{L}| [,.;](?!\.)|\(\)|\( |//|NaN|∞|[\p{L}\d%)]\.\.(?!\.)|;;|: ;|: $|; $", c.Value.Text ?? ""));
        // Mọi trang: tiêu đề, dòng số giả, cố định đầu bảng, lặp dòng 5 khi in.
        Assert.All(pages, p =>
        {
            Assert.NotNull(p.At(1, 0)?.Text);
            Assert.Contains("DỮ LIỆU GIẢ", p.At(3, 0)?.Text);
            Assert.Equal("5", (string?)p.Xml.Descendants(X + "pane").Single().Attribute("ySplit"));
        });
    }

    /// <summary>Quyết định của chủ dự án: 23/80 lưu đúng 0,2875 và hiện 28,8%.</summary>
    [Fact]
    public void RatesKeepTheExactQuotient()
    {
        // Quý III: 80 trẻ đẻ sống (6.7), 23 trẻ được dự phòng (6.8); hai quý đầu bằng 0.
        var book = Book("tinh", (sheet, at, province, row) =>
        {
            if (sheet != "Bảng 6" || province?.EndsWith("Nghệ An", StringComparison.Ordinal) != true || at?.Year != 2026) return row;
            var numbers = row.Numbers.ToArray();
            (numbers[7], numbers[8]) = at.Value.Quarter == 3 ? (80, 23) : (0, 0);
            return row with { Numbers = numbers };
        });
        var row = Read(book).Single(p => p.Name == "Tổng hợp");
        Assert.Equal((23d, 80d, 0.2875, "0.0%"), (row.At(17, 1)!.Number, row.At(17, 2)!.Number, row.At(17, 3)!.Number, row.At(17, 3)!.Format));
    }

    /// <summary>Tên lấy từ tệp nguồn bắt đầu bằng = + - @ phải nằm trong ô chữ, có dấu bắt buộc là chữ khi sửa ô.</summary>
    [Fact]
    public void NamesThatLookLikeFormulasStayText()
    {
        string[] bad = ["=HYPERLINK(\"http://x\")", "+84 cơ sở", "-1", "@SUM(A1)"];
        var seen = new List<string>();
        var pages = Read(Book("tinh", (_, at, province, row) =>
        {
            if (province?.EndsWith("Nghệ An", StringComparison.Ordinal) != true || at != new Tt05Period(2026, 3) || !row.Name.StartsWith("TTYT", StringComparison.Ordinal)) return row;
            if (!seen.Contains(row.Name)) seen.Add(row.Name);
            return seen.IndexOf(row.Name) is var i && i < bad.Length ? row with { Name = bad[i] } : row;
        }));
        var names = pages.Single(p => p.Name == "Theo cơ sở").Cells.Where(c => c.Key[0] == 'A' && int.Parse(c.Key[1..], CultureInfo.InvariantCulture) > 5).Select(c => c.Value).ToList();
        Assert.All(bad, b => Assert.Contains(names, c => c.Text == b && c.Quoted));
        Assert.Contains(names, c => c is { Text: "Toàn tỉnh", Quoted: false });
    }
}
