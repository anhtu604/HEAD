using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Dates;
using Head.Engine.Geo;
using Head.Engine.Records;

namespace Head.Engine.Intake;

/// <summary>Tệp không dùng được để phân tích; thông báo giống HEAD 1.0.</summary>
public sealed class IntakeException(string message) : Exception(message);

/// <summary>Kết quả các bước nạp dữ liệu trước khi chuẩn hóa bản ghi.</summary>
/// <param name="Columns">Khóa của dòng đầu (<c>Object.keys(rawAll[0])</c>).</param>
/// <param name="Map">Cột nhận diện được.</param>
/// <param name="KeptRows">Các dòng còn lại sau khi loại ca phụ.</param>
/// <param name="KeptSrcs">Số dòng nguồn (dòng tiêu đề là 1) của <paramref name="KeptRows"/>.</param>
/// <param name="SecondarySrcs">Số dòng nguồn của các ca phụ đã loại.</param>
/// <param name="DateFormatWarnings">Cảnh báo định dạng ngày.</param>
/// <param name="Dedup">Kết quả gộp trùng 3 bước.</param>
/// <param name="Suspect">Nhóm nghi trùng Họ tên + Năm sinh + Giới tính.</param>
/// <param name="Cccd">Trùng CCCD khác người, trên dữ liệu thô sau khi loại ca phụ.</param>
/// <param name="RawRecords">Bản ghi chuẩn hóa của dữ liệu thô sau khi loại ca phụ (<c>dt</c> của HEAD 1.0).</param>
/// <param name="DedupedRecords">Bản ghi chuẩn hóa của dữ liệu đã gộp trùng (<c>j</c> của HEAD 1.0).</param>
public sealed record IntakeResult(
    IReadOnlyList<string> Columns,
    ColumnMap Map,
    IReadOnlyList<ImportedRow> KeptRows,
    IReadOnlyList<int> KeptSrcs,
    IReadOnlyList<int> SecondarySrcs,
    IReadOnlyList<DateFormatWarning> DateFormatWarnings,
    DedupResult Dedup,
    SuspectHtnsg Suspect,
    CccdConflicts Cccd,
    IReadOnlyList<CaseRecord> RawRecords,
    IReadOnlyList<CaseRecord> DedupedRecords);

/// <summary>
/// Các bước đầu của hàm <c>Bi</c> trong HEAD 1.0: nhận diện cột, kiểm tra cột bắt buộc, loại ca phụ, cảnh báo định dạng
/// ngày, gộp trùng 3 bước, tìm nhóm nghi trùng, tìm trùng CCCD khác người, chuẩn hóa bản ghi.
/// </summary>
public static class CaseIntake
{
    private static readonly Lazy<CommuneLookup> DefaultCommunes = new(CommuneLookup.LoadDefault);

    /// <param name="table">Bảng đọc từ tệp.</param>
    /// <param name="keepSecondary">Giữ ca phụ (cờ <c>__HEAD_KEEP_SECONDARY__</c> của HEAD 1.0).</param>
    /// <param name="communes">Danh mục xã; mặc định là danh mục nhúng.</param>
    public static IntakeResult Prepare(ImportedTable table, bool keepSecondary = false, CommuneLookup? communes = null)
    {
        if (table.Rows.Count == 0)
        {
            throw new IntakeException("File không có dữ liệu");
        }

        var first = table.Rows[0];
        var cols = table.Columns.Where((_, i) => first.Has(i)).ToArray();
        var map = ColumnMap.Detect(cols);
        if (map.Province.Length == 0)
        {
            throw new IntakeException("Không nhận diện được Tỉnh/TP hiện tại.");
        }

        if (map.Commune.Length == 0 && map.CommuneCode.Length == 0)
        {
            throw new IntakeException("Không nhận diện được tên hoặc mã Xã/Phường hiện tại.");
        }

        var lookup = new TableColumns(table.Columns);
        var keptRows = new List<ImportedRow>();
        var keptSrcs = new List<int>();
        var secondary = new List<int>();
        for (var idx = 0; idx < table.Rows.Count; idx++)
        {
            var row = table.Rows[idx];
            if (map.CaseType.Length > 0 && !keepSecondary && ViDateParser.IsSecondaryCase(lookup.Get(row, map.CaseType)))
            {
                secondary.Add(idx + 2);
            }
            else
            {
                keptRows.Add(row);
                keptSrcs.Add(idx + 2);
            }
        }

        var warnings = DateColumnCheck.Inspect(table.Columns, keptRows, map);
        var dedup = Deduplicator.Run(table.Columns, cols, keptRows, map, keptSrcs);
        var suspect = SuspectHtnsg.Find(table.Columns, dedup.Rows, dedup.Srcs, map);
        var cccd = CccdConflicts.Find(table.Columns, keptRows, keptSrcs, map);
        var normalizer = new RecordNormalizer(table.Columns, map, communes ?? DefaultCommunes.Value);
        return new IntakeResult(
            cols,
            map,
            keptRows,
            keptSrcs,
            secondary,
            warnings,
            dedup,
            suspect,
            cccd,
            normalizer.NormalizeAll(keptRows, keptSrcs),
            normalizer.NormalizeAll(dedup.Rows, dedup.Srcs));
    }
}
