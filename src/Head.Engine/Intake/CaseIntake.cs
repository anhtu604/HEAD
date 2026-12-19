using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Dates;
using Head.Engine.Geo;
using Head.Engine.Quality;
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
/// <param name="RawRecords">Bản ghi chuẩn hóa của dữ liệu thô sau khi loại ca phụ (<c>dt</c> của HEAD 1.0), có 15 cờ lỗi logic.</param>
/// <param name="DedupedRecords">Bản ghi chuẩn hóa của dữ liệu đã gộp trùng (<c>j</c> của HEAD 1.0).</param>
/// <param name="SecondaryRecords">Bản ghi chuẩn hóa của các ca phụ đã loại (<c>secRemovedRecs</c>).</param>
/// <param name="DefaultCutoff">Ngày chốt mặc định: Ngày XNKĐ mới nhất trên dữ liệu đã gộp trùng.</param>
/// <param name="DedupBaseline">Gộp trùng không có quyết định gỡ (bằng <paramref name="Dedup"/> khi không gỡ gì).</param>
/// <param name="Exclusions">Cặp loại trừ đã áp theo quyết định gỡ trùng của người dùng.</param>
/// <param name="Unmerged">Dòng đã gỡ khỏi gộp trùng theo quyết định người dùng.</param>
/// <param name="KeepSecondary">Đã giữ ca phụ (không loại trước khi gộp trùng).</param>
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
    IReadOnlyList<CaseRecord> DedupedRecords,
    IReadOnlyList<CaseRecord> SecondaryRecords,
    DateOnly? DefaultCutoff,
    DedupResult DedupBaseline,
    IReadOnlyList<DedupPair> Exclusions,
    IReadOnlyList<int> Unmerged,
    bool KeepSecondary);

/// <summary>Tham số của các bước nạp dữ liệu.</summary>
/// <param name="ExportDate">Ngày xuất dữ liệu: ngày sửa tệp theo giờ Việt Nam, không có thì ngày hiện tại (như HEAD 1.0).</param>
/// <param name="CurrentYear">Năm hiện tại, mốc trên của năm sinh hợp lệ.</param>
/// <param name="KeepSecondary">Giữ ca phụ (cờ <c>__HEAD_KEEP_SECONDARY__</c> của HEAD 1.0).</param>
/// <param name="Communes">Danh mục xã; mặc định là danh mục nhúng.</param>
/// <param name="Decisions">Quyết định gỡ trùng đã lưu; null khi không có.</param>
/// <param name="Progress">
/// Báo bước đang chạy cho chỉ báo khi mở dữ liệu: <c>check</c> khi gộp trùng, nghi trùng, trùng CCCD đã xong (chuẩn hóa, 15 cờ
/// chạy đồng thời và còn đang chạy). Không đổi kết quả.
/// </param>
/// <param name="UseTableHeaders">Bảng đã ghép tay nhận diện theo tiêu đề, kể cả khi ô đầu tiên trống.</param>
public sealed record IntakeOptions(
    DateOnly ExportDate, int CurrentYear, bool KeepSecondary = false, CommuneLookup? Communes = null, Action<string>? Progress = null,
    DedupDecisions? Decisions = null, bool UseTableHeaders = false, bool SkipDedup = false);

/// <summary>
/// Các bước đầu của hàm <c>Bi</c> trong HEAD 1.0: nhận diện cột, kiểm tra cột bắt buộc, loại ca phụ, cảnh báo định dạng
/// ngày, gộp trùng 3 bước, tìm nhóm nghi trùng, tìm trùng CCCD khác người, chuẩn hóa bản ghi, cờ lỗi logic, ngày chốt
/// mặc định.
/// </summary>
public static class CaseIntake
{
    private static bool IsPrimaryCaseLink(string? value)
    {
        var code = Text.TextNormalizer.Clean(value);
        return code.Length > 1 && char.IsAsciiLetterOrDigit(code[0])
            && code.Any(char.IsAsciiDigit)
            && code.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.' or '/');
    }

    /// <param name="table">Bảng đọc từ tệp.</param>
    /// <param name="options">Ngày xuất dữ liệu, năm hiện tại, chế độ giữ ca phụ, danh mục xã.</param>
    public static IntakeResult Prepare(ImportedTable table, IntakeOptions options)
    {
        if (table.Rows.Count == 0)
        {
            throw new IntakeException("File không có dữ liệu");
        }

        var first = table.Rows[0];
        var cols = options.UseTableHeaders ? table.Columns.ToArray() : table.Columns.Where((_, i) => first.Has(i)).ToArray();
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
        var secondaryRows = new List<ImportedRow>();
        for (var idx = 0; idx < table.Rows.Count; idx++)
        {
            var row = table.Rows[idx];
            // LECH-25: cột "Ca phụ" của mẫu query mang mã liên kết. Cột phân loại vẫn đọc theo quy tắc ca chính/phụ.
            var rawCaseType = map.CaseType.Length > 0 ? lookup.Get(row, map.CaseType) : null;
            var isSecondary = map.CaseType.Length > 0 && (map.IsPrimaryIdCaseType
                ? IsPrimaryCaseLink(rawCaseType)
                : ViDateParser.IsSecondaryCase(rawCaseType));
            if (isSecondary && !options.KeepSecondary)
            {
                secondary.Add(idx + 2);
                secondaryRows.Add(row);
            }
            else
            {
                keptRows.Add(row);
                keptSrcs.Add(idx + 2);
            }
        }

        // Các bước dưới chỉ đọc dòng đầu vào (gộp trùng chép giá trị trước khi sửa) nên chạy đồng thời; Await lấy kết quả
        // theo đúng thứ tự của HEAD 1.0, nên nếu có bước lỗi thì lỗi được ném lại như khi chạy tuần tự.
        var tWarnings = Task.Run(() => DateColumnCheck.Inspect(table.Columns, keptRows, map));
        var tResolution = Task.Run(() => options.SkipDedup
            ? DedupResolution.Plain(new DedupResult(keptRows, keptSrcs, []))
            : options.Decisions is { } decisions
            ? DedupResolution.Resolve(
                ex => Deduplicator.Run(table.Columns, cols, keptRows, map, keptSrcs, ex), table.Columns, keptRows, keptSrcs, map, decisions)
            : DedupResolution.Plain(Deduplicator.Run(table.Columns, cols, keptRows, map, keptSrcs)));
        var tDedup = tResolution.ContinueWith(t => t.Result.Final, TaskScheduler.Default);
        var tSuspect = tDedup.ContinueWith(t => SuspectHtnsg.Find(table.Columns, t.Result.Rows, t.Result.Srcs, map), TaskScheduler.Default);
        var tCccd = Task.Run(() => CccdConflicts.Find(table.Columns, keptRows, keptSrcs, map));
        var tNormalizer = Task.Run(() => new RecordNormalizer(table.Columns, map, options.Communes ?? CommuneLookup.Default));
        var tRaw = tNormalizer.ContinueWith(t => t.Result.NormalizeAll(keptRows, keptSrcs), TaskScheduler.Default);
        var tFlags = Task.Run(() => new LogicFlags(table.Columns, map, options.ExportDate, options.CurrentYear));
        var tEvaluated = Task.WhenAll(tRaw, tFlags).ContinueWith(
            _ =>
            {
                var flags = tFlags.Result;
                var raw = tRaw.Result;
                var evaluated = Concurrent.Map(raw, (rec, _) => flags.Evaluate(rec));
                for (var i = 0; i < raw.Count; i++)
                {
                    raw[i].Flags = evaluated[i];
                }

                return raw;
            },
            TaskScheduler.Default);
        var tDeduped = Task.WhenAll(tNormalizer, tDedup).ContinueWith(
            _ => tNormalizer.Result.NormalizeAll(tDedup.Result.Rows, tDedup.Result.Srcs), TaskScheduler.Default);
        var tSecondary = tNormalizer.ContinueWith(t => t.Result.NormalizeAll(secondaryRows, secondary), TaskScheduler.Default);

        var warnings = Concurrent.Get(tWarnings);
        var dedup = Concurrent.Get(tDedup);
        var suspect = Concurrent.Get(tSuspect);
        var cccd = Concurrent.Get(tCccd);
        options.Progress?.Invoke("check");
        Concurrent.Get(tNormalizer);
        Concurrent.Get(tRaw);
        Concurrent.Get(tFlags);
        var rawRecords = Concurrent.Get(tEvaluated);
        var deduped = Concurrent.Get(tDeduped);
        var secondaryRecords = Concurrent.Get(tSecondary);
        var resolution = Concurrent.Get(tResolution);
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
            rawRecords,
            deduped,
            secondaryRecords,
            QualityContext.DefaultCutoff(deduped),
            resolution.Baseline,
            resolution.Exclusions,
            resolution.Unmerged,
            options.KeepSecondary);
    }
}
