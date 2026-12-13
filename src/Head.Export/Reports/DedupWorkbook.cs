using Head.Domain.Js;
using Head.Engine.Intake;
using Head.Export.Xlsx;

namespace Head.Export.Reports;

/// <summary>
/// Sổ "Danh sách gộp trùng" của HEAD 1.0 (hàm <c>exportDedupExcel</c>): một trang "Danh sach gop trung", mỗi thành viên của
/// nhóm đã gộp một dòng. Có thông tin định danh: chỉ xuất ở tuyến được phép.
/// </summary>
public static class DedupWorkbook
{
    private static readonly string[] Header =
        ["Nhóm", "Bước", "Khóa đầy đủ", "Vai trò", "Dòng file", "Mã BN", "Họ tên", "Giới", "Năm sinh", "CCCD", "CMND", "Ngày XNKĐ", "Trạng thái gỡ"];

    private static readonly double[] Widths = [8, 12, 44, 11, 11, 16, 24, 9, 10, 16, 14, 13, 22];

    /// <summary>Tên tệp mặc định: HEAD_DS_gop_trung_yyyymmdd.xlsx theo ngày (giờ Việt Nam) lúc tạo.</summary>
    public static string FileName(double createdUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(createdUtcMs));
        return $"HEAD_DS_gop_trung_{f.Year:0000}{f.Month + 1:00}{f.Day:00}.xlsx";
    }

    /// <summary>Trang duy nhất của sổ.</summary>
    public static IReadOnlyList<XlsxSheet> Sheets(IReadOnlyList<DedupListRow> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var aoa = new List<IReadOnlyList<XlsxCell?>> { ReportWorkbook.Row(Header) };
        foreach (var r in rows)
        {
            aoa.Add(
            [
                XlsxCell.Num(r.Group), XlsxCell.Str(r.Step), XlsxCell.Str(r.Key), XlsxCell.Str(r.Role), XlsxCell.Num(r.Src),
                XlsxCell.Str(r.PatientCode), XlsxCell.Str(r.Name), XlsxCell.Str(r.Sex), XlsxCell.Str(r.Birth),
                XlsxCell.Str(r.Cccd), XlsxCell.Str(r.Cmnd),
                r.DxDate is { } d ? ReportWorkbook.DateCell(d, "") : XlsxCell.Str(r.DxText),
                XlsxCell.Str(r.Status),
            ]);
        }

        return [new XlsxSheet("Danh sach gop trung", aoa, Widths)];
    }
}
