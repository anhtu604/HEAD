using System.Globalization;
using System.IO.Compression;
using System.Security;
using System.Text;
using Head.Engine.Intake;
using Head.Import;
using Head.Import.Csv;
using Head.Import.Ssf;
using Head.Import.Xlsx;

namespace Head.Parity.Tests;

/// <summary>
/// Kiểm thử LECH-21 (đọc ô ngày Excel có định dạng tháng-trước-ngày sang dd/mm/yyyy theo giá trị ngày).
/// Mọi tệp .xlsx được sinh hoàn toàn bằng mã trong bộ nhớ, không lưu tệp nhị phân trong repo.
/// </summary>
public sealed class ImportDateFormatTests
{
    private static readonly DateOnly ExcelEpoch = new(1899, 12, 30);

    private static double ToSerial(DateOnly d, double dayFraction = 0) =>
        (d.DayNumber - ExcelEpoch.DayNumber) + dayFraction;

    [Fact]
    public void LECH21_SevenMatrixCases_MatchExpectedTextAndDxDate()
    {
        // Bảng 7 trường hợp ở mục 5 docs/ke-hoach/2.0.2/C01_doc_ngay.md:
        // xf 0: General (0)
        // xf 1: định dạng dựng sẵn 14 (m/d/yy)
        // xf 2: tùy chỉnh 164 (mm-dd-yy)
        // xf 3: tùy chỉnh 165 (m/d/yyyy h:mm)
        // xf 4: tùy chỉnh 166 (dd/mm/yyyy)
        var xlsx = BuildXlsx(
            customNumFmts: [(164, "mm-dd-yy"), (165, "m/d/yyyy h:mm"), (166, "dd/mm/yyyy")],
            xfNumFmtIds: [0, 14, 164, 165, 166],
            headers: ["Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XN khẳng định đầu tiên"],
            rows:
            [
                // 1. số | 14 | 15/01/2013 → "15/01/2013", 2013-01-15
                [CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(ToSerial(new(2013, 1, 15)), style: 1)],
                // 2. số | 14 | 05/01/2013 → "05/01/2013", 2013-01-05 (trước khi sửa: 2013-05-01)
                [CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(ToSerial(new(2013, 1, 5)), style: 1)],
                // 3. số | mm-dd-yy | 31/12/2020 → "31/12/2020", 2020-12-31
                [CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(ToSerial(new(2020, 12, 31)), style: 2)],
                // 4. số | m/d/yyyy h:mm | 02/03/2024 23:30 → "02/03/2024", 2024-03-02
                [CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(ToSerial(new(2024, 3, 2), 23.5 / 24.0), style: 3)],
                // 5. số | dd/mm/yyyy | 05/01/2013 → như hiện tại ("05/01/2013"), 2013-01-05
                [CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(ToSerial(new(2013, 1, 5)), style: 4)],
                // 6. chữ | (trống) | "05/01/2013" → "05/01/2013", 2013-01-05
                [CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Str("05/01/2013")],
                // 7. số | General | 41279 → như hiện tại ("41279"), DxDate như hiện tại
                [CellSpec.Str("Hà Nội"), CellSpec.Str("Ba Đình"), CellSpec.Num(41279, style: 0)],
            ]);

        var table = SpreadsheetImport.Read(xlsx, "mau-ngay.xlsx");
        var rawSheetJs = SheetJson.Read(xlsx, normalizeMonthFirstDates: false);

        Assert.Equal(7, table.Rows.Count);
        var dxCol = table.Columns.ToList().IndexOf("Ngày XN khẳng định đầu tiên");
        Assert.True(dxCol >= 0);

        string? TextAt(int r) => table.Rows[r].Values[dxCol];
        string? RawTextAt(int r) => rawSheetJs.Rows[r].Values[dxCol];

        Assert.Equal("15/01/2013", TextAt(0));
        Assert.Equal("05/01/2013", TextAt(1));
        Assert.Equal("31/12/2020", TextAt(2));
        Assert.Equal("02/03/2024", TextAt(3));
        Assert.Equal(RawTextAt(4), TextAt(4));
        Assert.Equal("05/01/2013", TextAt(4));
        Assert.Equal("05/01/2013", TextAt(5));
        Assert.Equal(RawTextAt(6), TextAt(6));
        Assert.Equal("41279", TextAt(6));

        var opts = new IntakeOptions(new DateOnly(2026, 12, 17), 2026);
        var intake = CaseIntake.Prepare(table, opts);
        var rawIntake = CaseIntake.Prepare(rawSheetJs, opts);

        Assert.Equal(new DateOnly(2013, 1, 15), intake.RawRecords[0].DxDate);
        Assert.Equal(new DateOnly(2013, 1, 5), intake.RawRecords[1].DxDate);
        Assert.Equal(new DateOnly(2020, 12, 31), intake.RawRecords[2].DxDate);
        Assert.Equal(new DateOnly(2024, 3, 2), intake.RawRecords[3].DxDate);
        Assert.Equal(new DateOnly(2013, 1, 5), intake.RawRecords[4].DxDate);
        Assert.Equal(new DateOnly(2013, 1, 5), intake.RawRecords[5].DxDate);
        Assert.Equal(rawIntake.RawRecords[6].DxDate, intake.RawRecords[6].DxDate);
    }

    [Fact]
    public void LECH21_HundredRowsFormat14_ViaCaseIntake_HasZeroNullDxDateAndZeroWarnings()
    {
        var expectedDates = new List<DateOnly>(100);
        var rows = new List<CellSpec[]>(100);
        var start = new DateOnly(2024, 1, 1);
        for (var i = 0; i < 100; i++)
        {
            // Rải đều suốt 366 ngày năm 2024 (có đủ cả ngày <= 12 lẫn ngày > 12 ở cả 12 tháng).
            var d = start.AddDays((i * 365) / 99);
            expectedDates.Add(d);
            rows.Add(
            [
                CellSpec.Str($"Bệnh nhân {i + 1:000}"),
                CellSpec.Num(1980 + (i % 30)),
                CellSpec.Str(i % 2 == 0 ? "Nam" : "Nữ"),
                CellSpec.Str("Hà Nội"),
                CellSpec.Str("Ba Đình"),
                CellSpec.Num(ToSerial(d), style: 1),
            ]);
        }

        var xlsx = BuildXlsx(
            customNumFmts: [],
            xfNumFmtIds: [0, 14],
            headers: ["Họ và tên", "Năm sinh", "Giới tính", "Tỉnh/TP hiện tại", "Xã/Phường hiện tại", "Ngày XN khẳng định đầu tiên"],
            rows: rows);

        var table = SpreadsheetImport.Read(xlsx, "hivinfo-100-fmt14.xlsx");
        var intake = CaseIntake.Prepare(table, new IntakeOptions(new DateOnly(2026, 12, 17), 2026));

        Assert.Equal(100, intake.RawRecords.Count);
        Assert.Equal(0, intake.RawRecords.Count(r => r.DxDate is null));
        for (var i = 0; i < 100; i++)
        {
            Assert.Equal(expectedDates[i], intake.RawRecords[i].DxDate);
        }

        Assert.DoesNotContain(
            intake.DateFormatWarnings,
            w => string.Equals(w.ColumnName, "Ngày XN khẳng định đầu tiên", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("m/d/yy", 45292, true)]
    [InlineData("m/d/yy h:mm", 45292.5, true)]
    [InlineData("mm-dd-yy", 45292, true)]
    [InlineData("m/d/yyyy h:mm", 45353.979, true)]
    [InlineData("mmm d yyyy", 45292, true)]
    [InlineData("[Red]mm/dd/yyyy", 45292, true)]
    [InlineData("[$-409]m/d/yy;@", 45292, true)]
    [InlineData("[$-F800]dddd, mmmm dd, yyyy", 45292, true)]
    [InlineData("\"Ngày \"m/d/yyyy", 45292, true)]
    [InlineData("yy-mm-dd", 45292, true)]
    [InlineData("[>=100]m/d/yy;dd/mm/yyyy", 45292, true)]
    [InlineData("[>=100]m/d/yy;dd/mm/yyyy", 50, false)]
    [InlineData("dd/mm/yyyy", 45292, false)]
    [InlineData("d/m/yy", 45292, false)]
    [InlineData("d-mmm-yy", 45292, false)]
    [InlineData("d-mmm", 45292, false)]
    [InlineData("mmm-yy", 45292, false)]
    [InlineData("dddd, d mmmm yyyy", 45292, false)]
    [InlineData("\"m/d/yyyy\" dd/mm/yyyy", 45292, false)]
    [InlineData("yyyy-mm-dd", 45292, false)]
    [InlineData("yyyy/m/d", 45292, false)]
    [InlineData("h:mm", 0.5, false)]
    [InlineData("h:mm:ss", 0.5, false)]
    [InlineData("h:mm AM/PM", 0.5, false)]
    [InlineData("hh\"g\"mm", 0.5, false)]
    [InlineData("mm:ss", 0.5, false)]
    [InlineData("mmss.0", 0.5, false)]
    [InlineData("[h]:mm:ss", 1.5, false)]
    [InlineData("General", 45292, false)]
    [InlineData("0.0E+00", 45292, false)]
    [InlineData("BAD[", 45292, false)]
    [InlineData("m/d/yyyy\"unterminated", 45292, false)]
    public void LECH21_SsfIsMonthFirstDate_ClassifiesFormatsAccurately(string fmt, double serial, bool expected)
    {
        Assert.Equal(expected, Ssf.IsMonthFirstDate(fmt, serial));
    }

    [Fact]
    public void LECH21_SsfFormatDdMmYyyy_HandlesDate1904AndBoundariesSafely()
    {
        Assert.Equal("15/01/2013", Ssf.FormatDdMmYyyy(ToSerial(new(2013, 1, 15)), date1904: false));
        Assert.Equal("02/03/2024", Ssf.FormatDdMmYyyy(ToSerial(new(2024, 3, 2), 23.5 / 24.0), date1904: false));
        Assert.Equal("02/01/2024", Ssf.FormatDdMmYyyy(45292.999999999, date1904: false)); // làm tròn sát nửa đêm
        Assert.Equal("29/02/1900", Ssf.FormatDdMmYyyy(60, date1904: false));
        Assert.Null(Ssf.FormatDdMmYyyy(0, date1904: false)); // 1900-01-00 không hợp lệ
        Assert.Null(Ssf.FormatDdMmYyyy(0.5, date1904: false));
        Assert.Equal("01/01/1904", Ssf.FormatDdMmYyyy(0, date1904: true));
        Assert.Equal("01/01/2024", Ssf.FormatDdMmYyyy(43830, date1904: true));
        Assert.Null(Ssf.FormatDdMmYyyy(2957004, date1904: true)); // năm 10000
        Assert.Null(Ssf.FormatDdMmYyyy(double.NaN, date1904: false));
        Assert.Null(Ssf.FormatDdMmYyyy(double.PositiveInfinity, date1904: false));
        Assert.Null(Ssf.FormatDdMmYyyy(-1, date1904: false));
        Assert.Null(Ssf.FormatDdMmYyyy(2958466, date1904: false));
    }

    [Fact]
    public void LECH21_DateTypeCellAndDate1904AndIsolationOfRawAndCsv()
    {
        var xlsx = BuildXlsx(
            customNumFmts: [(164, "[$-F800]dddd, mmmm dd, yyyy"), (165, "yyyy-mm-dd")],
            xfNumFmtIds: [0, 14, 164, 165],
            headers: ["IsoDateD", "BadDateD", "LocaleMdy", "IsoYmd"],
            rows:
            [
                [
                    CellSpec.IsoDate("2026-04-03T07:00:00+07:00", style: 1),
                    CellSpec.IsoDate("2026-13-01", style: 1),
                    CellSpec.Num(ToSerial(new(2024, 3, 2)), style: 2),
                    CellSpec.Num(ToSerial(new(2024, 3, 2)), style: 3),
                ],
            ]);

        var table = SpreadsheetImport.Read(xlsx, "edge.xlsx");
        Assert.Equal("03/04/2026", table.Rows[0].Values[0]);
        Assert.Equal("1/0/00", table.Rows[0].Values[1]);
        Assert.Equal("02/03/2024", table.Rows[0].Values[2]);
        Assert.Equal("2024-03-02", table.Rows[0].Values[3]);

        // Sổ tính hệ ngày 1904: serial 0 là 01/01/1904, serial 43830 là 01/01/2024.
        var xlsx1904 = BuildXlsx(
            customNumFmts: [],
            xfNumFmtIds: [0, 14],
            headers: ["Ngay1904"],
            rows: [[CellSpec.Num(0, style: 1)], [CellSpec.Num(43830, style: 1)]],
            date1904: true);
        var table1904 = SpreadsheetImport.Read(xlsx1904, "date1904-test.xlsx");
        Assert.Equal("01/01/1904", table1904.Rows[0].Values[0]);
        Assert.Equal("01/01/2024", table1904.Rows[1].Values[0]);

        // ReadAll (chế độ raw: true của HMED/Sổ A6) vẫn giữ số serial thô, không đổi thành chuỗi ngày.
        var rawWb = SpreadsheetImport.ReadWorkbook(xlsx);
        var rawSheet = rawWb.Sheets["DATA"];
        Assert.Equal(ToSerial(new(2024, 3, 2)), rawSheet.Cell(1, 2));

        // CSV giữ hành vi LECH-14 khi tắt chuẩn hóa (normalizeDates: false); mặc định bật LECH-38 đổi sang dd/mm/yyyy.
        var csvBytes = Encoding.UTF8.GetBytes("Ngay\n03/04/2026\n");
        var rawCsv = CsvReader.Read(csvBytes, normalizeDates: false);
        Assert.Equal("3/4/26", rawCsv.Rows[0].Values[0]);
        var csv = SpreadsheetImport.Read(csvBytes, "test.csv");
        Assert.Equal("03/04/2026", csv.Rows[0].Values[0]);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void LECH26_IsoDateAndSerialUseTheSameCalendarDay(bool date1904)
    {
        var day = new DateOnly(2024, 1, 15);
        var xlsx = BuildXlsx(
            customNumFmts: [],
            xfNumFmtIds: [0, 14],
            headers: ["Ngày ISO", "Ngày dạng số"],
            rows: [[CellSpec.IsoDate("2024-01-15T00:00:00Z", style: 1),
                CellSpec.Num(ToSerial(day) - (date1904 ? 1462 : 0), style: 1)]],
            date1904: date1904);

        var row = Assert.Single(SpreadsheetImport.Read(xlsx, "ngay-gia.xlsx").Rows);
        Assert.Equal("15/01/2024", row.Values[0]);
        Assert.Equal(row.Values[0], row.Values[1]);
    }

    [Fact]
    public void LECH38_CsvDatesNormalizeToDdMmYyyyAndPreserveVietnameseDayFirst()
    {
        var csvText = string.Join("\n",
            "Họ và tên,Năm sinh,Giới tính,Số CCCD,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Cơ sở khẳng định đầu tiên,Ghi chú,Ngày XN khẳng định đầu tiên,Số mẫu",
            "Nguyễn Văn An,1990,Nam,001085012345,Hà Nội,Ba Đình,Bệnh viện Đa khoa,Không rõ,2013-01-15,41289",
            "Trần Thị Bình,1990,Nữ,001085012346,Hà Nội,Ba Đình,Bệnh viện Đa khoa,Không rõ,15/01/2013,41289",
            "Lê Văn Cường,1990,Nam,001085012347,Hà Nội,Ba Đình,Bệnh viện Đa khoa,Không rõ,05/06/2013,41289",
            "Phạm Thị Dung,1990,Nữ,001085012348,Hà Nội,Ba Đình,Bệnh viện Đa khoa,Không rõ,15-01-2013,41289",
            "Hoàng Văn Em,1990,Nam,001085012349,Hà Nội,Ba Đình,Bệnh viện Đa khoa,Không rõ,05-06-2013,41289",
            "Đỗ Thị Hoa,1990,Nữ,001085012350,Hà Nội,Ba Đình,Bệnh viện Đa khoa,Không rõ,5/6/13,41289",
            "Vũ Văn Khang,1990,Nam,001085012351,Hà Nội,Ba Đình,Bệnh viện Đa khoa,Không rõ,2013-01-15 10:20,41289") + "\n";

        var table = SpreadsheetImport.Read(Encoding.UTF8.GetBytes(csvText), "ca-benh.csv");
        Assert.Equal(7, table.Rows.Count);

        int Col(string name) => table.Columns.ToList().IndexOf(name);
        var dxCol = Col("Ngày XN khẳng định đầu tiên");
        Assert.Equal("15/01/2013", table.Rows[0].Values[dxCol]);
        Assert.Equal("15/01/2013", table.Rows[1].Values[dxCol]);
        Assert.Equal("05/06/2013", table.Rows[2].Values[dxCol]);
        Assert.Equal("15/01/2013", table.Rows[3].Values[dxCol]);
        Assert.Equal("05/06/2013", table.Rows[4].Values[dxCol]);
        Assert.Equal("05/06/2013", table.Rows[5].Values[dxCol]);
        Assert.Equal("15/01/2013", table.Rows[6].Values[dxCol]);

        // Ô chữ thường và ô số giữ nguyên chữ gốc.
        Assert.Equal("Hà Nội", table.Rows[0].Values[Col("Tỉnh/TP hiện tại")]);
        Assert.Equal("Bệnh viện Đa khoa", table.Rows[0].Values[Col("Cơ sở khẳng định đầu tiên")]);
        Assert.Equal("Không rõ", table.Rows[0].Values[Col("Ghi chú")]);
        Assert.Equal("1990", table.Rows[0].Values[Col("Năm sinh")]);
        Assert.Equal("41289", table.Rows[0].Values[Col("Số mẫu")]);
        Assert.Equal("001085012345", table.Rows[0].Values[Col("Số CCCD")]);

        var opts = new IntakeOptions(new DateOnly(2026, 12, 17), 2026);
        var intake = CaseIntake.Prepare(table, opts);
        Assert.Empty(intake.DateFormatWarnings);
        Assert.Equal(new DateOnly(2013, 1, 15), intake.RawRecords[0].DxDate);
        Assert.Equal(new DateOnly(2013, 1, 15), intake.RawRecords[1].DxDate);
        Assert.Equal(new DateOnly(2013, 6, 5), intake.RawRecords[2].DxDate);
        Assert.Equal(new DateOnly(2013, 1, 15), intake.RawRecords[3].DxDate);
        Assert.Equal(new DateOnly(2013, 6, 5), intake.RawRecords[4].DxDate);
        Assert.Equal(new DateOnly(2013, 6, 5), intake.RawRecords[5].DxDate);
        Assert.Equal(new DateOnly(2013, 1, 15), intake.RawRecords[6].DxDate);

        // Ngày kiểu Mỹ (tháng 15) không được xoay qua FuzzyDate: giữ nguyên chuỗi gốc để DateColumnCheck báo MonthDayCount == 1.
        var badCsv = Encoding.UTF8.GetBytes("Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XN khẳng định đầu tiên\nHà Nội,Ba Đình,01/15/2013\n");
        var badTable = SpreadsheetImport.Read(badCsv, "ngay-my.csv");
        Assert.Equal("01/15/2013", badTable.Rows[0].Values[2]);

        var badIntake = CaseIntake.Prepare(badTable, opts);
        Assert.Null(badIntake.RawRecords[0].DxDate);
        var warning = Assert.Single(badIntake.DateFormatWarnings);
        Assert.Equal("dx", warning.Field);
        Assert.Equal(1, warning.MonthDayCount);
        Assert.Equal(0, warning.InvalidCount);
        var checkedWarning = Assert.Single(DateColumnCheck.Inspect(badTable.Columns, badTable.Rows, badIntake.Map));
        Assert.Equal(1, checkedWarning.MonthDayCount);
    }

    internal readonly record struct CellSpec(string Kind, string Value, int Style)
    {
        public static CellSpec Str(string v, int style = 0) => new("s", v, style);

        public static CellSpec Num(double v, int style = 0) => new("n", v.ToString("R", CultureInfo.InvariantCulture), style);

        public static CellSpec IsoDate(string v, int style = 0) => new("d", v, style);
    }

    /// <summary>Sinh tệp .xlsx tối giản trong bộ nhớ với bảng styles tùy chỉnh để kiểm thử định dạng ô.</summary>
    internal static byte[] BuildXlsx(
        IReadOnlyList<(int Id, string Code)> customNumFmts,
        IReadOnlyList<int> xfNumFmtIds,
        IReadOnlyList<string> headers,
        IReadOnlyList<CellSpec[]> rows,
        bool date1904 = false)
    {
        using var ms = new MemoryStream();
        using (var zip = new ZipArchive(ms, ZipArchiveMode.Create, leaveOpen: true))
        {
            WriteEntry(zip, "[Content_Types].xml", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
                  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                  <Default Extension="xml" ContentType="application/xml"/>
                  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
                  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
                  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
                </Types>
                """);

            WriteEntry(zip, "_rels/.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
                </Relationships>
                """);

            var wbPr = date1904 ? "<workbookPr date1904=\"1\"/>" : "";
            WriteEntry(zip, "xl/workbook.xml", $"""
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
                  {wbPr}
                  <sheets><sheet name="DATA" sheetId="1" r:id="rId1"/></sheets>
                </workbook>
                """);

            WriteEntry(zip, "xl/_rels/workbook.xml.rels", """
                <?xml version="1.0" encoding="UTF-8" standalone="yes"?>
                <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
                  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
                  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
                </Relationships>
                """);

            var styles = new StringBuilder();
            styles.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
            styles.Append("<styleSheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\">");
            if (customNumFmts.Count > 0)
            {
                styles.Append(CultureInfo.InvariantCulture, $"<numFmts count=\"{customNumFmts.Count}\">");
                foreach (var (id, code) in customNumFmts)
                {
                    styles.Append(CultureInfo.InvariantCulture, $"<numFmt numFmtId=\"{id}\" formatCode=\"{XmlEsc(code)}\"/>");
                }

                styles.Append("</numFmts>");
            }

            styles.Append("<fonts count=\"1\"><font/></fonts>");
            styles.Append("<fills count=\"1\"><fill/></fills>");
            styles.Append("<borders count=\"1\"><border/></borders>");
            styles.Append(CultureInfo.InvariantCulture, $"<cellXfs count=\"{xfNumFmtIds.Count}\">");
            foreach (var id in xfNumFmtIds)
            {
                styles.Append(CultureInfo.InvariantCulture, $"<xf numFmtId=\"{id}\" applyNumberFormat=\"1\"/>");
            }

            styles.Append("</cellXfs></styleSheet>");
            WriteEntry(zip, "xl/styles.xml", styles.ToString());

            var sheet = new StringBuilder();
            sheet.Append("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>");
            sheet.Append("<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData>");
            sheet.Append("<row r=\"1\">");
            for (var c = 0; c < headers.Count; c++)
            {
                sheet.Append(CultureInfo.InvariantCulture, $"<c r=\"{ColRef(c)}1\" t=\"inlineStr\"><is><t>{XmlEsc(headers[c])}</t></is></c>");
            }

            sheet.Append("</row>");
            for (var r = 0; r < rows.Count; r++)
            {
                var rowNum = r + 2;
                sheet.Append(CultureInfo.InvariantCulture, $"<row r=\"{rowNum}\">");
                var row = rows[r];
                for (var c = 0; c < row.Length; c++)
                {
                    var cell = row[c];
                    var addr = $"{ColRef(c)}{rowNum}";
                    var sAttr = cell.Style > 0 ? $" s=\"{cell.Style}\"" : "";
                    switch (cell.Kind)
                    {
                        case "s":
                            sheet.Append(CultureInfo.InvariantCulture, $"<c r=\"{addr}\"{sAttr} t=\"inlineStr\"><is><t>{XmlEsc(cell.Value)}</t></is></c>");
                            break;
                        case "d":
                            sheet.Append(CultureInfo.InvariantCulture, $"<c r=\"{addr}\"{sAttr} t=\"d\"><v>{XmlEsc(cell.Value)}</v></c>");
                            break;
                        default:
                            sheet.Append(CultureInfo.InvariantCulture, $"<c r=\"{addr}\"{sAttr}><v>{XmlEsc(cell.Value)}</v></c>");
                            break;
                    }
                }

                sheet.Append("</row>");
            }

            sheet.Append("</sheetData></worksheet>");
            WriteEntry(zip, "xl/worksheets/sheet1.xml", sheet.ToString());
        }

        return ms.ToArray();
    }

    private static string ColRef(int colIndex)
    {
        var sb = new StringBuilder();
        var n = colIndex + 1;
        while (n > 0)
        {
            n--;
            sb.Insert(0, (char)('A' + (n % 26)));
            n /= 26;
        }

        return sb.ToString();
    }

    private static string XmlEsc(string s) => SecurityElement.Escape(s) ?? "";

    private static void WriteEntry(ZipArchive zip, string path, string content)
    {
        var entry = zip.CreateEntry(path, CompressionLevel.Fastest);
        using var writer = new StreamWriter(entry.Open(), new UTF8Encoding(encoderShouldEmitUTF8Identifier: false));
        writer.Write(content);
    }
}
