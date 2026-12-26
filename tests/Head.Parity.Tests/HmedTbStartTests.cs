using System.Text.Json;
using Head.Domain.Tables;
using Head.Engine.Hmed;
using Head.Import.Xlsx;

namespace Head.Parity.Tests;

/// <summary>G07e, phần nền: bộ đọc HMED giữ ngày bắt đầu điều trị lao. Chưa đối chiếu với Bảng 5.</summary>
public sealed class HmedTbStartTests
{
    private const string FirstColumn = "Ngày bắt đầu ĐT lao lần đầu";
    private const string SheetColumn = "Ngày bắt đầu điều trị lao";

    private static RawSheet Sheet(params object?[][] rows) => new(
        new SheetRange(0, 0, rows.Length - 1, rows.Max(r => r.Length) - 1), [],
        rows.Select((r, i) => (r, i)).ToDictionary(x => x.i, x => x.r));

    private static HmedParsedFile Parse(object?[][] people, object?[][]? tb, bool date1904 = false)
    {
        var sheets = new Dictionary<string, RawSheet>
        {
            ["THONG_TIN_BENH_NHAN_"] = Sheet([["Mã UUID", "Họ và tên", "Mã bệnh án", "Đang điều trị lao", FirstColumn, "Loại bệnh nhân"], .. people]),
        };
        if (tb is not null)
        {
            sheets["DIEU_TRI_LAO_"] = Sheet([["Mã UUID", "Ngày sàng lọc", "Kết quả sàng lọc lao", "Có điều trị bệnh", SheetColumn], .. tb]);
        }

        return HmedParser.Parse(new RawWorkbook([.. sheets.Keys], sheets, date1904), "gia.xlsx", 2026);
    }

    private static string Show(HmedPatient p) =>
        p.TbStarts is null ? "null" : string.Join(" ", p.TbStarts.Select(s => s.Date + (s.First ? "/đầu" : "/sheet")));

    [Fact]
    public void Dates_from_both_columns_are_kept_sorted_with_their_source()
    {
        var parsed = Parse(
            [["u1", "Người Thử A", "A1", "", "05/03/2026"], ["u2", "Người Thử B", "A2", "Có", ""], ["u3", "Người Thử C", "A3", "", ""], ["u4", "Người Thử D", "A4", "", "không rõ"]],
            [
                ["u1", "", "", "Có", "20/07/2026"], ["u1", "", "", "Có", "05/03/2026"], ["u1", "", "", "Có", "20/07/2026"],
                ["u2", "", "", "Có", ""], ["u3", "01/02/2026", "Âm tính", "Không", ""],
            ]);
        Assert.Equal(["2026-03-05/sheet 2026-03-05/đầu 2026-07-20/sheet", "", "", ""], parsed.Patients.Select(Show));

        // Có điều trị mà không ghi ngày: vẫn là có điều trị, danh sách ngày rỗng, không tự đặt ngày.
        Assert.Equal([true, true, false, false], parsed.Patients.Select(p => p.TbTreated));
    }

    [Fact]
    public void Missing_sheet_and_1904_dates_are_read_like_other_dates()
    {
        Assert.Equal("2026-03-05/đầu", Show(Parse([["u1", "Người Thử A", "A1", "", "05/03/2026"]], null).Patients[0]));
        var serial = (double)(new DateOnly(2026, 3, 5).DayNumber - new DateOnly(1904, 1, 1).DayNumber);
        Assert.Equal("2026-03-05/sheet", Show(Parse([["u1", "Người Thử A", "A1", "", ""]], [["u1", "", "", "", serial]], date1904: true).Patients[0]));
    }

    /// <summary>
    /// Hai người chung một UUID: không biết ngày ở sheet DIEU_TRI_LAO_ là của ai nên không gán cho người nào, chỉ đánh dấu còn thiếu.
    /// Đúng cả khi không ai, một người hoặc cả hai có cột đợt điều trị (HEAD 1.0 chỉ bỏ lịch sử ở trường hợp một người).
    /// </summary>
    [Theory]
    [InlineData("", "")]
    [InlineData("Bệnh nhân mới", "")]
    [InlineData("", "Bệnh nhân mới")]
    [InlineData("Bệnh nhân mới", "Bệnh nhân mới")]
    public void Shared_uuid_never_receives_dates_from_the_tb_sheet(string typeA, string typeB)
    {
        var parsed = Parse(
            [
                ["u1", "Người Thử A", "A1", "", "05/03/2026", typeA], ["u1", "Người Thử B", "A2", "", "10/04/2026", typeB],
                ["u2", "Người Thử C", "A3", "", "", ""], ["u3", "Người Thử D", "A4", "", "", ""], ["u3", "Người Thử E", "A5", "", "", ""],
            ],
            [["u1", "", "", "Có", "20/07/2026"], ["u2", "", "", "Có", "21/07/2026"], ["u3", "01/02/2026", "Âm tính", "Không", ""]]);
        Assert.Equal(["2026-03-05/đầu", "2026-04-10/đầu", "2026-07-21/sheet", "", ""], parsed.Patients.Select(Show));
        Assert.Equal([false, false, true, true, true], parsed.Patients.Select(p => p.TbStartsComplete));
    }

    private static HmedParsedFile New(string date) => Parse([["u1", "Người Thử A", "A1", "Có", ""]], [["u1", "", "", "Có", date]]);

    private static HmedParsedFile Stored(HmedParsedFile file) =>
        JsonSerializer.Deserialize(JsonSerializer.Serialize(file, HmedJson.Default.HmedParsedFile), HmedJson.Default.HmedParsedFile)!;

    /// <summary>Tệp đã lưu từ bản trước: JSON không có trường ngày lao nào.</summary>
    private static HmedParsedFile Old()
    {
        var old = New("01/01/2026");
        old.Patients[0].TbStarts = null;
        Assert.DoesNotContain("tbStarts", JsonSerializer.Serialize(old, HmedJson.Default.HmedParsedFile), StringComparison.Ordinal);
        return Stored(old);
    }

    private static HmedPatient Merged(params HmedParsedFile[] files) =>
        Assert.Single(HmedMerge.Merge([.. files.Select((f, i) => new HmedSource(f, $"tep{i}.xlsx"))], 2026).Patients);

    private static string State(HmedPatient p)
    {
        Assert.Equal(p.TbStarts is not null && !p.TbStartsPartial, p.TbStartsComplete);
        return Show(p) + (p.TbStartsComplete ? " | đủ" : " | còn tệp chưa giữ ngày");
    }

    [Fact]
    public void Merge_joins_dates_and_marks_files_that_never_kept_them()
    {
        Assert.Equal("2026-02-10/sheet 2026-08-01/sheet | đủ", State(Merged(New("01/08/2026"), New("10/02/2026"), New("01/08/2026"))));
        Assert.Equal(" | đủ", State(Merged(New(""), New(""))));
        Assert.Equal("null | còn tệp chưa giữ ngày", State(Merged(Old(), Old())));
        Assert.Equal("null | còn tệp chưa giữ ngày", State(Old().Patients[0]));

        // Thứ tự nạp tệp cũ và tệp mới không làm đổi kết quả.
        foreach (var (date, expected) in new[] { ("01/08/2026", "2026-08-01/sheet | còn tệp chưa giữ ngày"), ("", " | còn tệp chưa giữ ngày") })
        {
            Assert.Equal(expected, State(Merged(Old(), New(date))));
            Assert.Equal(expected, State(Merged(New(date), Old())));
        }
    }

    [Fact]
    public void Missing_file_mark_survives_storage_and_repeated_merges()
    {
        var file = new HmedParsedFile { Patients = [Merged(Old(), New("01/08/2026"))], Meta = New("").Meta };
        for (var round = 0; round < 3; round++)
        {
            file = Stored(file);
            Assert.Equal("2026-08-01/sheet | còn tệp chưa giữ ngày", State(file.Patients[0]));
            file = new HmedParsedFile { Patients = [round == 1 ? Merged(New(""), file) : Merged(file, New("01/08/2026"))], Meta = file.Meta };
        }

        Assert.Equal("2026-08-01/sheet | còn tệp chưa giữ ngày", State(file.Patients[0]));
        Assert.Equal("2026-08-01/sheet | còn tệp chưa giữ ngày", State(Merged(file)));
    }

    /// <summary>Trên các tệp HMED giả: có ngày thì phải là có điều trị, và ngày còn nguyên sau khi lưu rồi đọc lại.</summary>
    [Fact]
    public void Synthetic_files_keep_dates_through_storage_and_agree_with_the_treated_flag()
    {
        int sheet = 0, first = 0, flagOnly = 0;
        foreach (var name in new[] { "HMED_DongNai_T11.xlsx", "HMED_BinhDuong_T11.xlsx", "HMED_HoChiMinh_T11.xlsx", "HMED_LongAn_T09.xlsx" })
        {
            var bytes = File.ReadAllBytes(Path.Combine(Oracle.OutDirectory(), "hmed", name));
            foreach (var p in HmedParser.Parse(XlsxReader.ReadAll(bytes), name, 2026).Patients)
            {
                Assert.NotNull(p.TbStarts);
                Assert.True(p.TbStarts.Count == 0 || p.TbTreated);
                var back = JsonSerializer.Deserialize(JsonSerializer.Serialize(p, HmedJson.Default.HmedPatient), HmedJson.Default.HmedPatient)!;
                Assert.Equal(p.TbStarts, back.TbStarts);
                sheet += p.TbStarts.Count(s => !s.First);
                first += p.TbStarts.Count(s => s.First);
                flagOnly += p.TbTreated && p.TbStarts.Count == 0 ? 1 : 0;
            }
        }

        Assert.True(sheet > 0 && first > 0 && flagOnly > 0, $"sheet {sheet}, lần đầu {first}, chỉ có cờ {flagOnly}");
    }
}
