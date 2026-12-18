using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Dates;

namespace Head.Engine.Intake;

/// <summary>Cảnh báo định dạng ngày của một cột: số ô có dạng tháng/ngày và số ô sai khác.</summary>
/// <param name="Field">Trường của <see cref="ColumnMap"/> (dx, arv, death, aidsDate, transferSurveillanceDate).</param>
/// <param name="ColumnName">Tên cột trong tệp.</param>
/// <param name="Label">Nhãn hiển thị của HEAD 1.0.</param>
/// <param name="MonthDayCount">Số ô có dạng tháng/ngày.</param>
/// <param name="InvalidCount">Số ô không tồn tại trên lịch hoặc không nhận ra.</param>
public sealed record DateFormatWarning(string Field, string ColumnName, string Label, int MonthDayCount, int InvalidCount);

/// <summary><c>inspectDateColumns</c> của HEAD 1.0: đếm ô ngày sai định dạng trên các dòng còn lại sau khi loại ca phụ.</summary>
public static class DateColumnCheck
{
    private static readonly (string Field, string Label)[] Checks =
    [
        ("dx", "Ngày XN khẳng định"),
        ("arv", "Ngày điều trị ARV"),
        ("death", "Ngày tử vong"),
        ("aidsDate", "Ngày chẩn đoán AIDS"),
        ("transferSurveillanceDate", "Ngày chuyển GSCB"),
    ];

    /// <summary>Ô có thể dùng như ngày, không tính dấu giữ chỗ hoặc số ngắn được bỏ qua khi cảnh báo.</summary>
    public static bool IsReadableDate(string? value) => ViDateParser.Parse(value) is not null;

    public static IReadOnlyList<DateFormatWarning> Inspect(IReadOnlyList<string> columns, IReadOnlyList<ImportedRow> rows, ColumnMap map)
    {
        var table = new TableColumns(columns);
        var output = new List<DateFormatWarning>();
        foreach (var (field, label) in Checks)
        {
            var colName = map[field];
            if (colName.Length == 0)
            {
                continue;
            }

            var col = table.IndexOf(colName);
            int monthDay = 0, invalid = 0;
            foreach (var row in rows)
            {
                switch (ViDateParser.DetectFormatIssue(row.Get(col)))
                {
                    case null:
                        break;
                    case DateFormatIssue.MonthDay:
                        monthDay++;
                        break;
                    default:
                        invalid++;
                        break;
                }
            }

            if (monthDay > 0 || invalid > 0)
            {
                output.Add(new DateFormatWarning(field, colName, label, monthDay, invalid));
            }
        }

        return output;
    }
}
