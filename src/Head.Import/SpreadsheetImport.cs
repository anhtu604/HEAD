using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Import.Csv;
using Head.Import.Xlsx;

namespace Head.Import;

/// <summary>
/// Đọc tệp người dùng chọn như HEAD 1.0: tên kết thúc bằng .csv (không phân biệt hoa thường) đọc như CSV, còn lại đọc
/// như xlsx. Kết quả là các dòng <c>sheet_to_json</c> của sheet DATA (hoặc sheet đầu).
/// </summary>
public static class SpreadsheetImport
{
    private static readonly Regex CsvName = JsRegex.Create(@"\.csv$", ignoreCase: true);

    /// <exception cref="SpreadsheetReadException">Tệp hỏng hoặc dạng chưa hỗ trợ.</exception>
    public static ImportedTable Read(byte[] data, string fileName) =>
        CsvName.IsMatch(fileName) ? CsvReader.Read(data) : SheetJson.Read(data);

    /// <summary>Mọi sheet của tệp xlsx ở dạng thô, như <c>XLSX.read(bytes, {dense: true})</c> của HEAD 1.0 (tệp HMED).</summary>
    /// <exception cref="SpreadsheetReadException">Tệp hỏng hoặc dạng chưa hỗ trợ.</exception>
    public static Head.Domain.Tables.RawWorkbook ReadWorkbook(byte[] data) => XlsxReader.ReadAll(data);
}
