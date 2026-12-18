using System.Globalization;
using System.IO.Compression;
using System.Xml.Linq;
using Head.Domain.Tables;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Intake;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Reports;

namespace Head.Parity.Tests;

/// <summary>
/// Kiểm thử xuất Phụ lục 4 TT07/2023/TT-BYT ra Word (.docx) và Excel (.xlsx): cấu trúc OOXML hợp lệ (như
/// <see cref="Nd30RenderParityTests"/>), số liệu khớp 100% <see cref="Tt07Appendix4"/>, mục "Kính gửi" đủ cả 4 tuyến
/// (<c>XA</c>, <c>TINH</c>, <c>VIEN</c>, <c>TW</c>), chú thích Đ1–Đ6 + số ca giới tính không rõ, và "Không đủ dữ liệu"
/// (không ghi 0).
/// </summary>
public sealed class Tt07ExportTests
{
    private static readonly XNamespace W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private static readonly XNamespace S = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly DateOnly DocDate = new(2026, 12, 17);
    private static readonly double ExportMs = new DateTimeOffset(2026, 12, 17, 9, 0, 0, TimeSpan.FromHours(7)).ToUnixTimeMilliseconds();

    private static readonly Tier HcmTier = new(TierIds.Province, new TierArea(ProvinceCode: "79", ProvinceName: "Thành phố Hồ Chí Minh"));
    private static readonly Tier HaNoiTier = new(TierIds.Province, new TierArea(ProvinceCode: "01", ProvinceName: "Thành phố Hà Nội"));
    private static readonly Tier KhanhHoaTier = new(TierIds.Province, new TierArea(ProvinceCode: "56", ProvinceName: "Tỉnh Khánh Hòa"));
    private static readonly Tier DakLakTier = new(TierIds.Province, new TierArea(ProvinceCode: "66", ProvinceName: "Tỉnh Đắk Lắk"));
    private static readonly Tier XaTier = new(TierIds.Commune, new TierArea(ProvinceCode: "79", ProvinceName: "Thành phố Hồ Chí Minh", CommuneCode: "26740", CommuneName: "Phường Bến Nghé"));
    private static readonly Tier VienTier = new(TierIds.Institute, new TierArea(Institute: "IPHCM"), TierRegistry.FindInstitute("IPHCM"));
    private static readonly Tier TwTier = new(TierIds.Central, new TierArea());

    private static IntakeResult BuildSampleIntake(params string[] omitColumns)
    {
        string[] headers =
        [
            "IDQL", "Họ tên", "Gioi tinh", "Nam sinh",
            "Tinh HT", "ID Tinh HT", "Xa HT", "ID Xa HT",
            "Tinh TT", "Xa TT", "Tinh XNKĐ",
            "Hiện trạng cư trú hiện tại", "Ngay XNKD", "Ngay nhap lieu", "Ngay chuyen quan ly",
            "Trang Thai NN", "Ngay tu vong", "RITA", "Ngay XNNM", "Ca phụ",
        ];
        var omit = new HashSet<string>(omitColumns, StringComparer.Ordinal);
        var cols = headers.Where(h => !omit.Contains(h)).ToArray();

        var data = new List<Dictionary<string, string>>();
        var id = 1;
        void Add(int n, string sex, string dx, string permProv = "Thành phố Hồ Chí Minh", string dxProv = "Thành phố Hồ Chí Minh",
            string status = "Còn sống", string death = "", string rita = "", string recentDate = "")
        {
            for (var i = 0; i < n; i++)
            {
                var code = $"M{id++:000}";
                data.Add(new Dictionary<string, string>(StringComparer.Ordinal)
                {
                    ["IDQL"] = code,
                    ["Họ tên"] = $"Ca mẫu {code}",
                    ["Gioi tinh"] = sex,
                    ["Nam sinh"] = "1991",
                    ["Tinh HT"] = "Thành phố Hồ Chí Minh",
                    ["ID Tinh HT"] = "79",
                    ["Xa HT"] = "Phường Bến Nghé",
                    ["ID Xa HT"] = "26740",
                    ["Tinh TT"] = permProv,
                    ["Xa TT"] = "Phường Bến Nghé",
                    ["Tinh XNKĐ"] = dxProv,
                    ["Hiện trạng cư trú hiện tại"] = "Đang ở tại địa phương",
                    ["Ngay XNKD"] = dx,
                    ["Ngay nhap lieu"] = dx,
                    ["Ngay chuyen quan ly"] = dx,
                    ["Trang Thai NN"] = status,
                    ["Ngay tu vong"] = death,
                    ["RITA"] = rita,
                    ["Ngay XNNM"] = recentDate,
                    ["Ca phụ"] = "",
                });
            }
        }

        // 120 ca giả định có đủ Nam, Nữ, Không rõ giới tính, ngoại tỉnh, RITA nhiễm mới, tử vong có ngày và không rõ ngày.
        Add(30, "Nam", "2023-04-10");
        Add(20, "Nữ", "2023-04-10");
        Add(8, "Nam", "2022-05-01", status: "Tử vong", death: "2024-06-15");
        Add(5, "Nữ", "2022-05-01", status: "Tử vong", death: "2024-06-15");
        Add(4, "Nam", "2023-09-01", status: "Tử vong", death: ""); // UnknownDeath
        Add(2, "Nữ", "2023-09-01", status: "Tử vong", death: "sai ngày"); // UnknownDeath
        Add(10, "Nam", "2026-02-15", rita: "Nhiễm mới", recentDate: "2026-02-20");
        Add(6, "Nữ", "2026-03-10", permProv: "Tỉnh Bình Dương");
        Add(12, "Nam", "2026-07-18", rita: "Nhiễm mới", recentDate: "2026-07-22");
        Add(9, "Nữ", "2026-08-12", permProv: "Tỉnh Long An");
        Add(3, "Không rõ", "2026-08-20", permProv: "Tỉnh Tây Ninh", rita: "Nhiễm mới", recentDate: "2026-08-25");
        Add(6, "Nam", "2021-10-05", status: "Tử vong", death: "2026-08-28");
        Add(5, "Nữ", "2026-05-05", status: "Tử vong", death: "2026-06-01");

        var rows = data.Select(r => new ImportedRow(cols.Select(c => (string?)r[c]).ToArray(), null)).ToArray();
        return CaseIntake.Prepare(new ImportedTable("TT07", cols, rows), new IntakeOptions(DocDate, 2026));
    }

    private static Dictionary<string, string> ReadZipXmlParts(byte[] bytes, params string[] requiredParts)
    {
        using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var entry in zip.Entries)
        {
            using var reader = new StreamReader(entry.Open());
            var text = reader.ReadToEnd();
            map[entry.FullName] = text;
            if (entry.FullName.EndsWith(".xml", StringComparison.Ordinal) || entry.FullName.EndsWith(".rels", StringComparison.Ordinal))
            {
                // Xác minh mọi tệp XML/rels đều phân tích được, không hỏng thẻ.
                _ = XDocument.Parse(text);
            }
        }

        foreach (var part in requiredParts)
        {
            Assert.True(map.ContainsKey(part), $"Thiếu thành phần bắt buộc trong gói OOXML: {part}");
        }

        return map;
    }

    private static List<List<string>> ExtractWordDataTableRows(string documentXml)
    {
        var doc = XDocument.Parse(documentXml);
        var tables = doc.Descendants(W + "tbl").ToList();
        // Bảng 0: đầu văn bản; Bảng 1: bảng chỉ tiêu Phụ lục 4; Bảng 2: chữ ký.
        Assert.Equal(3, tables.Count);
        var dataTable = tables[1];
        return dataTable.Elements(W + "tr")
            .Select(tr => tr.Elements(W + "tc")
                .Select(tc => string.Concat(tc.Descendants(W + "t").Select(t => t.Value)).Trim())
                .ToList())
            .ToList();
    }

    private static Dictionary<string, (string? Type, string Value)> ExtractSheetCells(string sheetXml)
    {
        var doc = XDocument.Parse(sheetXml);
        var cells = new Dictionary<string, (string? Type, string Value)>(StringComparer.Ordinal);
        foreach (var c in doc.Descendants(S + "c"))
        {
            var r = c.Attribute("r")?.Value;
            var t = c.Attribute("t")?.Value;
            var v = c.Element(S + "v")?.Value ?? "";
            if (r is not null)
            {
                cells[r] = (t, v);
            }
        }

        return cells;
    }

    [Fact]
    public void C12_Docx_ValidOoxmlStructure_And_MatchesCalculatedNumbers_QuarterAndYear()
    {
        var intake = BuildSampleIntake();
        var cutoff = new DateOnly(2026, 9, 30);
        var q3 = Tt07Appendix4.Compute(intake.DedupedRecords, intake.Columns, intake.Map, HcmTier, CaseFilter.All, Tt07Period.ForQuarter(2026, 3), cutoff);
        var info = new Tt07ExportInfo(HcmTier, "GSCB_Mau_2026.xlsx", [("Đối tượng", "Tất cả")], DocDate, ExportMs);

        var bytes = Tt07Export.Docx(q3, info);
        var parts = ReadZipXmlParts(
            bytes,
            "[Content_Types].xml", "_rels/.rels", "word/_rels/document.xml.rels",
            "word/document.xml", "word/styles.xml", "word/header1.xml", "word/header2.xml", "docProps/core.xml");

        var docXml = parts["word/document.xml"];
        var plainText = string.Join(" ", XDocument.Parse(docXml).Descendants(W + "t").Select(t => t.Value));
        Assert.Contains("SỞ Y TẾ THÀNH PHỐ HỒ CHÍ MINH", plainText, StringComparison.Ordinal);
        Assert.Contains("TRUNG TÂM KIỂM SOÁT BỆNH TẬT", plainText, StringComparison.Ordinal);
        Assert.Contains("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", docXml, StringComparison.Ordinal);
        Assert.Contains("PHỤ LỤC 4", docXml, StringComparison.Ordinal);
        Assert.Contains("Kính gửi: ", docXml, StringComparison.Ordinal);
        Assert.Contains("Cục Phòng bệnh – Bộ Y tế; Viện Pasteur TP. Hồ Chí Minh", docXml, StringComparison.Ordinal);
        Assert.Contains("Thời gian chốt số liệu: ", docXml, StringComparison.Ordinal);
        Assert.Contains("30/09/2026", docXml, StringComparison.Ordinal);
        Assert.Contains("Nơi nhận:", docXml, StringComparison.Ordinal);
        Assert.Contains("GIÁM ĐỐC", docXml, StringComparison.Ordinal);
        Assert.Contains("Giới tính không rõ", docXml, StringComparison.Ordinal);
        Assert.Contains("6 ca tử vong không rõ ngày", docXml, StringComparison.Ordinal);
        foreach (var formula in q3.FormulaDescriptions)
        {
            Assert.Contains(formula.Replace("\"", "&quot;", StringComparison.Ordinal), docXml, StringComparison.Ordinal);
        }

        // Khớp 100% mọi ô số trong bảng Word với Tt07Appendix4 (1 dòng tiêu đề + 3 dòng mục + 11 dòng số liệu = 15 dòng).
        var tableRows = ExtractWordDataTableRows(docXml);
        Assert.Equal(15, tableRows.Count);
        Assert.Equal(["TT", "Chỉ tiêu", "Nam", "Nữ", "Tổng"], tableRows[0]);

        var rowIdx = 1;
        foreach (var sec in q3.Sections)
        {
            Assert.Equal([$"{sec.Roman}. {sec.Title}"], tableRows[rowIdx++]);
            foreach (var row in sec.Rows)
            {
                Assert.Equal(
                    [row.Order, row.Label, Kpi.Number(row.Male!.Value), Kpi.Number(row.Female!.Value), Kpi.Number(row.Total!.Value)],
                    tableRows[rowIdx++]);
            }
        }

        // Báo cáo Năm: bỏ Mục I (1 tiêu đề + 2 dòng mục + 7 dòng số liệu = 10 dòng).
        var y2026 = Tt07Appendix4.Compute(intake.DedupedRecords, intake.Columns, intake.Map, HcmTier, CaseFilter.All, Tt07Period.ForYear(2026), cutoff);
        var yearParts = ReadZipXmlParts(Tt07Export.Docx(y2026, info), "word/document.xml");
        var yearRows = ExtractWordDataTableRows(yearParts["word/document.xml"]);
        Assert.Equal(10, yearRows.Count);
        Assert.DoesNotContain("I. Trong quý", yearParts["word/document.xml"], StringComparison.Ordinal);
        Assert.Contains("II. Từ 01/01 đến cuối kỳ", yearParts["word/document.xml"], StringComparison.Ordinal);
        Assert.Contains("III. Đến cuối kỳ", yearParts["word/document.xml"], StringComparison.Ordinal);
    }

    [Fact]
    public void C12_Xlsx_ValidOoxmlStructure_And_MatchesCalculatedNumbers()
    {
        var intake = BuildSampleIntake();
        var cutoff = new DateOnly(2026, 9, 30);
        var q3 = Tt07Appendix4.Compute(intake.DedupedRecords, intake.Columns, intake.Map, HcmTier, CaseFilter.All, Tt07Period.ForQuarter(2026, 3), cutoff);
        var info = new Tt07ExportInfo(HcmTier, "GSCB_Mau_2026.xlsx", [("Giới tính", "Tất cả")], DocDate, ExportMs);

        var bytes = Tt07Export.Xlsx(q3, info);
        var parts = ReadZipXmlParts(
            bytes,
            "[Content_Types].xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml");

        Assert.Contains("Phu_luc_4_TT07", parts["xl/workbook.xml"], StringComparison.Ordinal);
        Assert.Contains("Cong_thuc_Bo_loc", parts["xl/workbook.xml"], StringComparison.Ordinal);

        var sheet1 = parts["xl/worksheets/sheet1.xml"];
        var sheet2 = parts["xl/worksheets/sheet2.xml"];
        Assert.Contains("Kính gửi: Cục Phòng bệnh – Bộ Y tế; Viện Pasteur TP. Hồ Chí Minh", sheet1, StringComparison.Ordinal);
        Assert.Contains("Thời gian chốt số liệu: 30/09/2026", sheet1, StringComparison.Ordinal);
        Assert.Contains("Giới tính không rõ", sheet1, StringComparison.Ordinal);
        foreach (var formula in q3.FormulaDescriptions)
        {
            Assert.Contains(formula.Replace("\"", "&quot;", StringComparison.Ordinal), sheet1, StringComparison.Ordinal);
        }

        Assert.Contains("Bộ lọc – Giới tính", sheet2, StringComparison.Ordinal);

        // Tìm dòng tiêu đề bảng "TT" | "Chỉ tiêu" | "Nam" | "Nữ" | "Tổng" và đối chiếu từng ô số (XlsxCell.Num -> t == null).
        var cells = ExtractSheetCells(sheet1);
        var headerRow = cells.First(kv => kv.Key.StartsWith("A", StringComparison.Ordinal) && kv.Value.Value == "TT").Key;
        var r = int.Parse(headerRow[1..], CultureInfo.InvariantCulture) + 1;

        foreach (var sec in q3.Sections)
        {
            Assert.Equal($"{sec.Roman}. {sec.Title}", cells[$"A{r}"].Value);
            r++;
            foreach (var row in sec.Rows)
            {
                Assert.Equal(row.Order, cells[$"A{r}"].Value);
                Assert.Equal(row.IsSubRow ? "   " + row.Label : row.Label, cells[$"B{r}"].Value);
                Assert.Null(cells[$"C{r}"].Type); // ô số
                Assert.Null(cells[$"D{r}"].Type);
                Assert.Null(cells[$"E{r}"].Type);
                Assert.Equal(row.Male!.Value.ToString(CultureInfo.InvariantCulture), cells[$"C{r}"].Value);
                Assert.Equal(row.Female!.Value.ToString(CultureInfo.InvariantCulture), cells[$"D{r}"].Value);
                Assert.Equal(row.Total!.Value.ToString(CultureInfo.InvariantCulture), cells[$"E{r}"].Value);
                r++;
            }
        }
    }

    [Fact]
    public void C12_RecipientAndHeader_MatchAllFourTiers_And_HeaderOverrideApplies()
    {
        var intake = BuildSampleIntake();
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        (Tier Tier, string ExpectedRecipient, string ExpectedSigner)[] cases =
        [
            (XaTier, "Trung tâm Kiểm soát bệnh tật Thành phố Hồ Chí Minh", "TRƯỞNG TRẠM"),
            (HcmTier, "Cục Phòng bệnh – Bộ Y tế; Viện Pasteur TP. Hồ Chí Minh", "GIÁM ĐỐC"),
            (HaNoiTier, "Cục Phòng bệnh – Bộ Y tế; Viện Vệ sinh dịch tễ Trung ương", "GIÁM ĐỐC"),
            (KhanhHoaTier, "Cục Phòng bệnh – Bộ Y tế; Viện Pasteur Nha Trang", "GIÁM ĐỐC"),
            (DakLakTier, "Cục Phòng bệnh – Bộ Y tế; Viện Vệ sinh dịch tễ Tây Nguyên", "GIÁM ĐỐC"),
            (VienTier, "Cục Phòng bệnh – Bộ Y tế", "VIỆN TRƯỞNG"),
            (TwTier, "Bộ Y tế", "CỤC TRƯỞNG"),
        ];

        foreach (var (tier, expectedRecipient, expectedSigner) in cases)
        {
            Assert.Equal(expectedRecipient, Tt07Export.Recipient(tier));
            var res = Tt07Appendix4.Compute(intake.DedupedRecords, intake.Columns, intake.Map, tier, CaseFilter.All, period, cutoff);
            var info = new Tt07ExportInfo(tier, "mau.xlsx", [], DocDate, ExportMs);

            var wordXml = ReadZipXmlParts(Tt07Export.Docx(res, info), "word/document.xml")["word/document.xml"];
            var xlsxXml = ReadZipXmlParts(Tt07Export.Xlsx(res, info), "xl/worksheets/sheet1.xml")["xl/worksheets/sheet1.xml"];
            Assert.Contains(expectedRecipient, wordXml, StringComparison.Ordinal);
            Assert.Contains(expectedSigner, wordXml, StringComparison.Ordinal);
            Assert.Contains(expectedRecipient, xlsxXml, StringComparison.Ordinal);
            Assert.Contains(expectedSigner, xlsxXml, StringComparison.Ordinal);
        }

        // Ghi đè thể thức (HeaderOverride) xuất hiện trong cả Word và Excel.
        var customRes = Tt07Appendix4.Compute(intake.DedupedRecords, intake.Columns, intake.Map, HcmTier, CaseFilter.All, period, cutoff);
        var customInfo = new Tt07ExportInfo(
            HcmTier, "mau.xlsx", [], DocDate, ExportMs,
            new Tt07HeaderOverride("SỞ Y TẾ TỈNH THỬ", "TRUNG TÂM KSBT TỈNH THỬ", "PHÓ GIÁM ĐỐC"));
        var customWord = ReadZipXmlParts(Tt07Export.Docx(customRes, customInfo), "word/document.xml")["word/document.xml"];
        var customXlsx = ReadZipXmlParts(Tt07Export.Xlsx(customRes, customInfo), "xl/worksheets/sheet1.xml")["xl/worksheets/sheet1.xml"];
        Assert.Contains("SỞ Y TẾ TỈNH THỬ", customWord, StringComparison.Ordinal);
        Assert.Contains("TRUNG TÂM KSBT TỈNH THỬ", customWord, StringComparison.Ordinal);
        Assert.Contains("PHÓ GIÁM ĐỐC", customWord, StringComparison.Ordinal);
        Assert.Contains("SỞ Y TẾ TỈNH THỬ", customXlsx, StringComparison.Ordinal);
        Assert.Contains("PHÓ GIÁM ĐỐC", customXlsx, StringComparison.Ordinal);
    }

    [Fact]
    public void C12_MissingColumns_RenderInsufficientData_NeverZero_InWordAndExcel()
    {
        var cutoff = new DateOnly(2026, 9, 30);
        var period = Tt07Period.ForQuarter(2026, 3);

        // 1. Thiếu cột Tinh XNKĐ -> dòng ngoại tỉnh (I.1a, II.1a) gộp 3 cột trong Word ghi "Không đủ dữ liệu" và ghi chuỗi trong Excel.
        var noProvDx = BuildSampleIntake("Tinh XNKĐ");
        var resNoDx = Tt07Appendix4.Compute(noProvDx.DedupedRecords, noProvDx.Columns, noProvDx.Map, HcmTier, CaseFilter.All, period, cutoff);
        var info = new Tt07ExportInfo(HcmTier, "mau_chuan_29cot.xlsx", [], DocDate, ExportMs);

        var wordXml = ReadZipXmlParts(Tt07Export.Docx(resNoDx, info), "word/document.xml")["word/document.xml"];
        Assert.Contains("<w:gridSpan w:val=\"3\"/>", wordXml, StringComparison.Ordinal);
        var wordRows = ExtractWordDataTableRows(wordXml);
        Assert.Equal(["", "Trong đó: ngoại tỉnh", "Không đủ dữ liệu"], wordRows[3]); // I.1a
        Assert.Equal(["", "Trong đó: ngoại tỉnh", "Không đủ dữ liệu"], wordRows[8]); // II.1a

        var sheet1 = ReadZipXmlParts(Tt07Export.Xlsx(resNoDx, info), "xl/worksheets/sheet1.xml")["xl/worksheets/sheet1.xml"];
        var cells = ExtractSheetCells(sheet1);
        var outRow = cells.First(kv => kv.Key.StartsWith("B", StringComparison.Ordinal) && kv.Value.Value.Contains("Trong đó: ngoại tỉnh", StringComparison.Ordinal)).Key[1..];
        Assert.Equal("str", cells[$"C{outRow}"].Type);
        Assert.Equal("Không đủ dữ liệu", cells[$"C{outRow}"].Value);
        Assert.Equal("Không đủ dữ liệu", cells[$"D{outRow}"].Value);
        Assert.Equal("Không đủ dữ liệu", cells[$"E{outRow}"].Value);

        // 2. Thiếu cột Gioi tinh với Đ6 mặc định -> Nam/Nữ ghi "Không đủ dữ liệu", Tổng vẫn ghi đúng số.
        var noSex = BuildSampleIntake("Gioi tinh");
        var resNoSex = Tt07Appendix4.Compute(noSex.DedupedRecords, noSex.Columns, noSex.Map, HcmTier, CaseFilter.All, period, cutoff);
        var noSexWordRows = ExtractWordDataTableRows(ReadZipXmlParts(Tt07Export.Docx(resNoSex, info), "word/document.xml")["word/document.xml"]);
        var s3TotalRow = noSexWordRows.First(r => r.Count == 5 && r[1] == "Lũy tích");
        Assert.Equal("Không đủ dữ liệu", s3TotalRow[2]);
        Assert.Equal("Không đủ dữ liệu", s3TotalRow[3]);
        Assert.Equal(Kpi.Number(resNoSex.SectionIII.Row("III.1").Total!.Value), s3TotalRow[4]);
    }
}
