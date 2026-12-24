using System.Text.Json;
using Head.Engine.Tt05;
using Head.Export.Xlsx;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>G01, G02 của kế hoạch 2.1.0: đọc tệp TT05 "Xuất theo biểu", cấu trúc tỉnh và cơ sở, gợi ý và áp dụng ghép cơ sở.</summary>
public sealed class Tt05ReaderTests
{
    [Fact]
    public void LayoutMatchesOracleCopy()
    {
        var root = Oracle.RepoRoot();
        Assert.Equal(
            File.ReadAllBytes(Path.Combine(root, "oracle", "lib", "tt05-layout.json")),
            File.ReadAllBytes(Path.Combine(root, "src", "Head.Engine", "Data", "tt05-layout.json")));
    }

    [Fact]
    public void CatalogHasNineSheetsWithUniqueHeaderPaths()
    {
        var catalog = Tt05Catalog.Default;
        Assert.Equal(
            ["Bảng 1", "Bảng 2", "Bảng 3", "Bảng 4", "Bảng 5", "Bảng 6", "Bảng 7", "Bảng 8", "Bảng 9"],
            catalog.Sheets.Select(s => s.Name));
        Assert.Equal([23, 182, 26, 93, 51, 10, 14, 20, 4], catalog.Sheets.Select(s => s.Cols));
        foreach (var sheet in catalog.Sheets)
        {
            Assert.All(sheet.Columns, c => Assert.False(string.IsNullOrEmpty(c.Path)));
            Assert.Equal(sheet.Columns.Count, sheet.Columns.Select(c => (c.Path, c.Occurrence)).Distinct().Count());
        }

        // Chỗ trùng duy nhất của mẫu: khối tải lượng dưới 1000 cp/ml của mốc hằng năm (cột 87–93) trùng đường dẫn với mốc 6 tháng.
        Assert.Equal(
            Enumerable.Range(87, 7),
            catalog.Sheets.SelectMany(s => s.Columns).Where(c => c.Occurrence > 1).Select(c => c.Col));
        Assert.Equal(catalog.Sheet("Bảng 4")!.Column(73).Path, catalog.Sheet("Bảng 4")!.Column(87).Path);

        // Chữ tiêu đề có ký tự tab trong tệp thật ("NCMT\t") được gom khoảng trắng.
        Assert.Equal("Số khách hàng > Số khách hàng điều trị PrEP lần đầu trong kỳ báo cáo > NCMT", catalog.Sheet("Bảng 8")!.Column(4).Path);
        Assert.Equal("4.17", catalog.Sheet("Bảng 4")!.Column(17).Key);
    }

    /// <summary>Mọi ô của các tệp không cài lỗi khớp kết quả đọc của bộ kiểm tra tham chiếu JS (cùng trống, cùng số, cùng chữ).</summary>
    [Fact]
    public void ValuesMatchReferenceReader()
    {
        var mismatches = new Diff();
        foreach (var file in Tt05Fixture.Parsed.EnumerateObject())
        {
            var wb = Tt05Fixture.Read(file.Name);
            foreach (var sheet in file.Value.EnumerateObject())
            {
                var mine = wb.Sheet(sheet.Name)!;
                if (sheet.Value.ValueKind == JsonValueKind.Null)
                {
                    mismatches.Check($"{file.Name} {sheet.Name}", true, mine.Status != Tt05SheetStatus.Ok);
                    continue;
                }

                var blocks = sheet.Value.EnumerateArray().ToList();
                mismatches.Check($"{file.Name} {sheet.Name} số khối", blocks.Count, mine.Blocks.Count);
                for (var b = 0; b < Math.Min(blocks.Count, mine.Blocks.Count); b++)
                {
                    var (want, got) = (blocks[b], mine.Blocks[b]);
                    var at = $"{file.Name} {sheet.Name} {want.GetProperty("label").GetString()}";
                    mismatches.Check(at + " nhãn", want.GetProperty("label").GetString(), got.Label);
                    mismatches.Check(at + " dòng", want.GetProperty("row").GetInt32(), got.Row);
                    Compare(mismatches, at + " dòng nhãn", want.GetProperty("header"), got.Header, null);
                    var rows = want.GetProperty("rows").EnumerateArray().ToList();
                    mismatches.Check(at + " số dòng", rows.Count, got.Rows.Count);
                    for (var r = 0; r < Math.Min(rows.Count, got.Rows.Count); r++)
                    {
                        var u = got.Rows[r];
                        mismatches.Check(at + " tên", rows[r].GetProperty("name").GetString(), u.Name);
                        mismatches.Check(at + " dòng tệp", rows[r].GetProperty("row").GetInt32(), u.Row);
                        Compare(mismatches, $"{at} {u.Name}", rows[r].GetProperty("values"), u.Numbers, u);
                    }
                }
            }
        }

        mismatches.AssertNone();
    }

    private static void Compare(Diff m, string at, JsonElement want, double?[] numbers, Tt05Row? row)
    {
        var c = Tt05Catalog.FirstValueCol;
        foreach (var v in want.EnumerateArray())
        {
            var label = $"{at} cột {c}";
            switch (v.ValueKind)
            {
                case JsonValueKind.Null:
                    m.Check(label, "trống", numbers[c] is null && row?.Text(c) is null ? "trống" : "có giá trị");
                    break;
                case JsonValueKind.Number:
                    m.Check(label, v.GetDouble(), numbers[c] ?? double.NaN);
                    break;
                default:
                    m.Check(label, v.GetString(), row?.Text(c));
                    break;
            }

            c++;
        }
    }

    [Fact]
    public void BlanksStayBlankAndHeaderRowIsNotAUnit()
    {
        var file = Tt05Fixture.Files.First(f => f.GetProperty("kind").GetString() == "tinh").GetProperty("file").GetString()!;
        var b4 = Tt05Fixture.Read(file).Sheet("Bảng 4")!;
        Assert.Equal(["Quý 2 - Năm 2026", "Quý 1 - Năm 2026", "Quý 3 - Năm 2026"], b4.Blocks.Select(b => b.Label));
        Assert.All(b4.Blocks, block =>
        {
            var row = Assert.Single(block.Rows);
            Assert.All(Enumerable.Range(10, 7), c => Assert.Null(row.Numbers[c])); // khối "trong kỳ báo cáo" luôn trống
            Assert.NotNull(row.Numbers[65]);
            Assert.True(Tt05Units.IsProvince(row.Name));
        });
        Assert.Equal(new Tt05Period(2026, 2), b4.Blocks[0].Period);
        Assert.Equal(new Tt05Period(2026, 1), new Tt05Period(2026, 2).Previous);
        Assert.Equal(new Tt05Period(2025, 4), new Tt05Period(2026, 1).Previous);
        Assert.Null(Tt05Period.Parse("Quý 5 - Năm 2026"));
    }

    [Fact]
    public void SwappedColumnsReadTheSameValues()
    {
        var plain = Tt05Fixture.Read(PlainFile());
        var swapped = Tt05Fixture.Read("doi-cot.xlsx");
        Assert.Equal([0, 0, 0, 4, 3], swapped.Sheet("Bảng 1")!.FileColumns.Take(5));
        Assert.Empty(Tt05Checker.CrossCheck(swapped, plain));
        Assert.Empty(Tt05Checker.CrossCheck(plain, swapped));
    }

    [Fact]
    public void MissingSheetAndRenamedHeaderAreReported()
    {
        var missing = Tt05Fixture.Read("loi/S-01.xlsx");
        Assert.Equal(Tt05SheetStatus.Missing, missing.Sheet("Bảng 9")!.Status);
        Assert.Equal(8, missing.ReadableSheets);

        var renamed = Tt05Fixture.Read("loi/S-01-2.xlsx").Sheet("Bảng 3")!;
        Assert.Equal(Tt05SheetStatus.Mismatch, renamed.Status);
        Assert.Equal(
            ["Số bệnh nhân HIV (+) > Tổng", "Số bệnh nhân HIV (+) > Nam", "Số bệnh nhân HIV (+) > Nữ"],
            renamed.MissingColumns);
        Assert.Empty(renamed.Blocks);
    }

    [Fact]
    public void NonTt05WorkbookIsRejected()
    {
        var bytes = XlsxWriter.Write([new XlsxSheet("DATA", [new XlsxCell?[] { "Mã bệnh nhân", "Họ và tên" }])]);
        var ex = Assert.Throws<Tt05ParseException>(() => Tt05Parser.Parse(SpreadsheetImport.ReadWorkbook(bytes)));
        Assert.Contains("Xuất theo biểu", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void ListingFileGroupsFacilitiesUnderProvince()
    {
        var (file, entry) = Listing();
        var wb = Tt05Fixture.Read(file);
        Assert.True(Tt05Units.HasFacilities(wb));
        Assert.False(Tt05Units.HasFacilities(Tt05Fixture.Read(PlainFile())));
        Assert.False(Tt05Units.HasFacilities(Tt05Fixture.Read("tw.xlsx")));

        var facilities = entry.GetProperty("facilities").EnumerateArray().Select(f => f.GetString()!).ToList();
        var q2 = Tt05Units.Group(wb.Sheet("Bảng 1")!.Blocks.Single(b => b.Label == "Quý 2 - Năm 2026"));
        var group = Assert.Single(q2);
        Assert.Equal(entry.GetProperty("units")[0].GetString(), group.Province.Name);
        Assert.Equal(facilities, group.Facilities.Select(f => f.Name));
        Assert.Equal(34, Tt05Units.Group(Tt05Fixture.Read("tw.xlsx").Sheet("Bảng 1")!.Blocks[0]).Count);
    }

    [Fact]
    public void MergeSuggestionsAndConfirmedMergesFixProvinceTotals()
    {
        var (file, _) = Listing();
        var wb = Tt05Fixture.Read(file);
        var merges = Tt05Units.SuggestMerges(wb);
        Assert.Equal(2, merges.Count);
        Assert.All(merges, m =>
        {
            Assert.Contains("(tên cũ)", m.OldName, StringComparison.Ordinal);
            Assert.Equal(m.OldName.Replace("Giả (tên cũ)", "Giả", StringComparison.Ordinal), m.NewName);
        });

        var before = Tt05Checker.Check(wb);
        Assert.Contains(before, f => f.Code == "S-08" && f.Period == "Quý 1 - Năm 2026");
        Assert.Contains(before, f => f.Code == "S-05");

        var merged = Tt05Units.ApplyMerges(wb, merges);
        var after = Tt05Checker.Check(merged);
        Assert.DoesNotContain(after, f => f.Code is "S-08" or "S-05");
        Assert.Contains(after, f => f.Code == "S-03"); // hai cơ sở khác nhau cùng tên: không ghép
        var q1 = merged.Sheet("Bảng 4")!.Blocks.Single(b => b.Label == "Quý 1 - Năm 2026");
        Assert.DoesNotContain(q1.Rows, r => r.Name.Contains("(tên cũ)", StringComparison.Ordinal));
        Assert.Equal(
            wb.Sheet("Bảng 4")!.Blocks.Single(b => b.Label == "Quý 1 - Năm 2026").Rows.Count - 2,
            q1.Rows.Count);

        // Lưu, đọc lại danh sách ghép (CSDL lưu dạng JSON).
        var json = JsonSerializer.Serialize(merges.ToList(), Tt05Json.Default.ListTt05FacilityMerge);
        Assert.Equal(merges, JsonSerializer.Deserialize(json, Tt05Json.Default.ListTt05FacilityMerge));
    }

    [Fact]
    public void WorkbookRoundTripsThroughJson()
    {
        var (file, _) = Listing();
        var wb = Tt05Fixture.Read(file);
        foreach (var sheet in wb.Sheets)
        {
            var back = JsonSerializer.Deserialize(JsonSerializer.Serialize(sheet, Tt05Json.Default.Tt05Sheet), Tt05Json.Default.Tt05Sheet)!;
            Assert.Equal(sheet.Status, back.Status);
            Assert.Equal(sheet.FileColumns, back.FileColumns);
            Assert.Equal(sheet.Blocks.Count, back.Blocks.Count);
            for (var b = 0; b < sheet.Blocks.Count; b++)
            {
                Assert.Equal(sheet.Blocks[b].Header, back.Blocks[b].Header);
                Assert.Equal(sheet.Blocks[b].Rows.Select(r => (r.Name, r.Row, r.Stt)), back.Blocks[b].Rows.Select(r => (r.Name, r.Row, r.Stt)));
                for (var r = 0; r < sheet.Blocks[b].Rows.Count; r++)
                {
                    Assert.Equal(sheet.Blocks[b].Rows[r].Numbers, back.Blocks[b].Rows[r].Numbers);
                }
            }
        }

        var s06 = Tt05Fixture.Read("loi/S-06-2.xlsx").Sheet("Bảng 6")!;
        var again = JsonSerializer.Deserialize(JsonSerializer.Serialize(s06, Tt05Json.Default.Tt05Sheet), Tt05Json.Default.Tt05Sheet)!;
        Assert.Equal("12a", again.Blocks[0].Rows[0].Text(7));
    }

    /// <summary>Gom chỗ lệch với bộ đọc tham chiếu JS để báo một lần (tối đa 25 ví dụ).</summary>
    private sealed class Diff
    {
        private readonly List<string> items = [];
        private int count;

        public void Check<T>(string at, T want, T got)
        {
            count++;
            if (!EqualityComparer<T>.Default.Equals(want, got))
            {
                items.Add($"{at}: cần {want}, có {got}");
            }
        }

        public void AssertNone()
        {
            Assert.True(count > 0, "parsed.json không có ô nào");
            Assert.True(items.Count == 0, $"lệch {items.Count}/{count} với bộ đọc tham chiếu\n" + string.Join('\n', items.Take(25)));
        }
    }

    internal static string PlainFile() =>
        Tt05Fixture.Files.First(f => f.GetProperty("kind").GetString() == "tinh").GetProperty("file").GetString()!;

    internal static (string File, JsonElement Entry) Listing()
    {
        var entry = Tt05Fixture.Files.First(f => f.GetProperty("kind").GetString() == "lietke");
        return (entry.GetProperty("file").GetString()!, entry);
    }    [Fact]
    public void FormerProvinceNamesAreProvincesOfTheMergedProvince()
    {
        Assert.Equal(63, Head.Engine.Geo.AreaCatalog.Default.FormerProvinces.Count);
        foreach (var name in new[] { "Tỉnh Thừa Thiên Huế", "Tỉnh Hoà Bình", "Tỉnh Hòa Bình", "Tỉnh Bà Rịa Vũng Tàu", "Tỉnh Đắk Nông", "Thành phố Cần Thơ" })
        {
            Assert.True(Tt05Units.IsProvince(name), name);
        }

        Assert.Equal("Tỉnh Tây Ninh", Tt05Units.CurrentProvince("Tỉnh Long An")!.Name);
        Assert.Equal("Tỉnh Đồng Nai", Tt05Units.CurrentProvince("Tỉnh Bình Phước")!.Name);
        Assert.True(Tt05Units.IsFormerProvince("Tỉnh Long An"));
        Assert.False(Tt05Units.IsFormerProvince("Tỉnh Lâm Đồng"));
        Assert.False(Tt05Units.IsProvince("TTYT KV Giả 01"));
        Assert.False(Tt05Units.IsProvince("6"));

        // Tệp Viện cũ: dòng đầu là tỉnh còn tên, các dòng sau là tỉnh cũ; không dòng nào bị coi là cơ sở.
        var wb = Tt05Fixture.Read("vien-tinh-cu.xlsx");
        Assert.False(Tt05Units.HasFacilities(wb));
        Assert.Equal("B7-05", Assert.Single(Tt05Checker.Check(wb)).Code);
    }

    [Theory]
    [InlineData("BaoCaoBieuQuy_q1.24.xlsx", 2024, 1)]
    [InlineData("BaoCaoBieuQuy_pmmoi_q4.25.xlsx", 2025, 4)]
    [InlineData("BaoCaoBieuQuyII.2026.xlsx", 2026, 2)]
    [InlineData("BaoCaoBieuQuyIII.2026.xlsx", 2026, 3)]
    [InlineData("BaoCaoQuyI.2023_pmmoi.xlsx", 2023, 1)]
    [InlineData("Quy 1_2023.xls", 2023, 1)]
    [InlineData("Quý IV năm 2024.xlsx", 2024, 4)]
    [InlineData("khong-nhan_q2.26.xlsx", 2026, 2)]
    public void PeriodIsReadFromFileName(string name, int year, int quarter) =>
        Assert.Equal(new Tt05Period(year, quarter), Tt05Period.FromFileName(name));

    [Theory]
    [InlineData("BaoCaoBieu1Nam.xlsx")]
    [InlineData("BaoCaoBieuQuy_I IV 2023_pm moi.xlsx")]
    [InlineData("xuat theo bieu_tinh.xlsx")]
    [InlineData("S-02-2.xlsx")]
    [InlineData(null)]
    public void FileNameWithoutOneQuarterGivesNoPeriod(string? name) => Assert.Null(Tt05Period.FromFileName(name));

    [Fact]
    public void ShortHeaderAndMissingLabelAreRead()
    {
        var shortHeader = Tt05Fixture.Read("tieu-de-ngan.xlsx");
        Assert.Equal(Tt05SheetStatus.Ok, shortHeader.Sheet("Bảng 3")!.Status);
        Assert.Equal(9, shortHeader.Sheet("Bảng 3")!.Blocks[0].Rows[0].Row);
        Assert.Empty(Tt05Checker.Check(shortHeader));

        var noLabel = Tt05Fixture.Read("khong-nhan_q2.26.xlsx");
        Assert.All(noLabel.Sheets, s => Assert.True(s.Blocks.Single().LabelFromFileName));
        Assert.Equal(["Quý 2 - Năm 2026"], noLabel.Labels());

        // Cùng tệp, không biết tên tệp: khối vẫn đọc được, nhãn trống (S-02).
        var raw = SpreadsheetImport.ReadWorkbook(Tt05Fixture.Bytes("khong-nhan_q2.26.xlsx"));
        var unnamed = Tt05Parser.Parse(raw);
        Assert.All(unnamed.Sheets, s => Assert.Equal("", s.Blocks.Single().Label));
        Assert.Contains(Tt05Checker.Check(unnamed), f => f.Code == "S-02" && f.Period == "");
    }


}
