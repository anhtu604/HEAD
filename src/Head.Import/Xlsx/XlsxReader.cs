using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using static Head.Import.Xlsx.XmlText;

namespace Head.Import.Xlsx;

/// <summary>Lỗi đọc tệp mà HEAD 1.0 báo cho người dùng (thông điệp giữ như SheetJS).</summary>
public sealed class SpreadsheetReadException(string message) : Exception(message);

/// <summary>Ngày kiểu Date của JS: số mili giây UTC, NaN là ngày không hợp lệ.</summary>
internal readonly record struct JsDate(double Ms);

/// <summary>Một ô sau khi SheetJS đọc: kiểu (t), giá trị (v: double, string, bool, JsDate; null là undefined), chữ (w).</summary>
internal sealed class XCell
{
    public string? T;
    public object? V;
    public string? W;
}

/// <summary>Vùng ô kiểu SheetJS {s:{r,c}, e:{r,c}}; số thực để giữ NaN như JS.</summary>
internal struct CellRange
{
    public double SR;
    public double SC;
    public double ER;
    public double EC;
}

/// <summary>
/// Những gì sheet_to_json cần biết về một ô (bảng <see cref="SheetJson.Convert"/>): None là không có ô; Empty ghi ""; Null
/// ghi null (ô lỗi #NULL!); Value ghi chữ của ô; Skip bỏ qua khóa (ô "z" có giá trị); Bad là kiểu lạ, ném lỗi khi gặp.
/// </summary>
internal enum CellKind : byte
{
    None,
    Empty,
    Null,
    Value,
    Skip,
    Bad,
}

/// <summary>
/// Ô đã rút gọn: loại, chữ của ô (format_cell không truyền giá trị, cũng là chữ dùng cho hàng tiêu đề; với Value là chữ ghi
/// vào dòng), và kiểu gốc khi Bad (cho thông báo lỗi).
/// </summary>
internal readonly record struct CellEntry(CellKind Kind, string? Text, string? Type);

/// <summary>
/// Sheet đã đọc: ô theo đúng chuỗi tham chiếu trong tệp, !ref, vùng siêu liên kết (tạo ô rỗng kiểu "z"). Mỗi ô được rút
/// gọn ngay khi ghi (<see cref="Compact"/>) thay vì giữ đối tượng ô kiểu SheetJS: tệp 200.000 dòng có hơn 6 triệu ô. Địa
/// chỉ dạng chuẩn trong lưới (chữ cột tới XFD, số dòng tới 2^21) nằm trong mảng theo dòng, cột; mọi chuỗi khác (chữ
/// thường, số 0 ở đầu, "$"…) giữ theo chuỗi như bảng của SheetJS. Hai cách không chồng nhau: một chuỗi chỉ thuộc lưới khi
/// nó là địa chỉ chuẩn của đúng ô đó.
/// </summary>
internal sealed class XSheet
{
    private const int GridRows = 1 << 21;
    private const int GridCols = 16384;

    private readonly List<CellEntry[]?> grid = [];
    private readonly Dictionary<string, CellEntry> other = new(StringComparer.Ordinal);

    public string? Ref;
    public readonly List<CellRange> HyperlinkRanges = [];

    /// <summary>
    /// Bảng định dạng X của lần đọc (cho format_cell khi ô chưa có w). Chỉ mã 0 và 14 được dùng ở đó; hai mã này có sẵn từ
    /// đầu và không đổi trong lúc đọc sheet (SSF_load chỉ ghi mã chưa có trong bảng), nên rút gọn ô lúc ghi cho cùng
    /// chữ như khi sheet_to_json tính về sau.
    /// </summary>
    public Dictionary<string, string> Formats = [];

    private static readonly CellEntry Stub = new(CellKind.Empty, "", null);

    /// <summary>
    /// Chế độ giá trị thô (<see cref="XlsxReader.ReadAll"/>): ô ghi theo dòng, cột như sheet dense của SheetJS, giữ giá trị
    /// mà <c>sheet_to_json(…, {header: 1, raw: true, defval: ""})</c> trả về; null khi đọc theo cách thường.
    /// </summary>
    public Dictionary<int, object?[]>? Raw;

    /// <summary>Ô lỗi và công thức chưa lưu kết quả ở chế độ giá trị thô, không đổi giá trị trong <see cref="Raw"/>.</summary>
    public readonly Dictionary<(int, int), string> Faults = [];

    public void Fault(string address, string text)
    {
        var (r, c) = Address.DecodeCell(address);
        if (r is >= 0 and < GridRows && c is >= 0 and < GridCols) Faults[((int)r, (int)c)] = text;
    }

    /// <summary>Các vùng gộp ô (<c>!merges</c>), chỉ đọc ở chế độ giá trị thô.</summary>
    public readonly List<CellRange> Merges = [];

    /// <summary>Ghi ô (ô sau đè ô trước cùng địa chỉ, như gán thuộc tính đối tượng JS).</summary>
    public void Set(string address, XCell cell)
    {
        if (Raw is not null)
        {
            SetRaw(address, cell);
            return;
        }

        var entry = Compact(cell);
        if (TryParseGrid(address, out var r, out var c))
        {
            Put(r, c, entry);
        }
        else
        {
            other[address] = entry;
        }
    }

    /// <summary>Ô tại địa chỉ, kể cả ô rỗng của vùng siêu liên kết; null khi không có.</summary>
    public CellEntry? Get(string address)
    {
        if (TryParseGrid(address, out var r, out var c))
        {
            if (Find(r, c) is { } found)
            {
                return found;
            }
        }
        else if (other.TryGetValue(address, out var entry))
        {
            return entry;
        }

        if (HyperlinkRanges.Count > 0)
        {
            var a = Address.DecodeCell(address);
            foreach (var range in HyperlinkRanges)
            {
                if (a.R >= range.SR && a.R <= range.ER && a.C >= range.SC && a.C <= range.EC && Address.EncodeCell(a.R, a.C) == address)
                {
                    return Stub;
                }
            }
        }

        return null;
    }

    /// <summary>
    /// Đường nhanh cho ô (r, c) có địa chỉ chuẩn trong lưới: true kèm ô (null khi không có). False khi cần tra bằng chuỗi
    /// địa chỉ (ngoài lưới, hoặc ô trống mà sheet có vùng siêu liên kết).
    /// </summary>
    public bool TryGet(double r, double c, out CellEntry? entry)
    {
        entry = null;
        if (!(r >= 0 && r < GridRows && c >= 0 && c < GridCols && r == Math.Floor(r) && c == Math.Floor(c)))
        {
            return false;
        }

        entry = Find((int)r, (int)c);
        return entry is not null || HyperlinkRanges.Count == 0;
    }

    /// <summary>Mọi ô đã ghi kèm địa chỉ (cho kiểm thử).</summary>
    internal IEnumerable<(string Address, CellEntry Entry)> Entries()
    {
        for (var r = 0; r < grid.Count; r++)
        {
            if (grid[r] is not { } row)
            {
                continue;
            }

            for (var c = 0; c < row.Length; c++)
            {
                if (row[c].Kind != CellKind.None)
                {
                    yield return (Address.EncodeCol(c) + JsNumber.ToString(r + 1), row[c]);
                }
            }
        }

        foreach (var (address, entry) in other)
        {
            yield return (address, entry);
        }
    }

    private CellEntry? Find(int r, int c) =>
        r < grid.Count && grid[r] is { } row && c < row.Length && row[c].Kind != CellKind.None ? row[c] : null;

    private void Put(int r, int c, CellEntry entry)
    {
        while (grid.Count <= r)
        {
            grid.Add(null);
        }

        var row = grid[r];
        if (row is null || row.Length <= c)
        {
            var grown = new CellEntry[Math.Max(c + 1, row is null ? 32 : row.Length * 2)];
            row?.CopyTo(grown, 0);
            grid[r] = row = grown;
        }

        row[c] = entry;
    }

    // Địa chỉ chuẩn trong lưới: 1–3 chữ hoa rồi số dòng không có số 0 ở đầu, tới 7 chữ số; đúng là chuỗi mà
    // encode_col(c) + String(r + 1) sinh ra cho (r, c) trong lưới.
    private static bool TryParseGrid(string address, out int r, out int c)
    {
        r = c = 0;
        var i = 0;
        var col = 0;
        while (i < address.Length && address[i] is >= 'A' and <= 'Z')
        {
            if (i == 3)
            {
                return false;
            }

            col = (col * 26) + (address[i] - 'A' + 1);
            i++;
        }

        var digits = address.Length - i;
        if (i == 0 || digits is < 1 or > 7 || address[i] == '0')
        {
            return false;
        }

        var row = 0;
        for (; i < address.Length; i++)
        {
            if (address[i] is < '0' or > '9')
            {
                return false;
            }

            row = (row * 10) + (address[i] - '0');
        }

        if (col - 1 >= GridCols || row - 1 >= GridRows)
        {
            return false;
        }

        r = row - 1;
        c = col - 1;
        return true;
    }

    // Sheet dense: l[K.r][K.c] = A với K = decode_cell(địa chỉ). Chỉ số âm (địa chỉ không có số dòng hoặc chữ cột) thành
    // thuộc tính của mảng, sheet_to_json không bao giờ đọc tới.
    private void SetRaw(string address, XCell cell)
    {
        var (r, c) = Address.DecodeCell(address);
        if (r < 0 || c < 0 || r > int.MaxValue || c > GridCols * 64)
        {
            return;
        }

        var row = (int)r;
        var col = (int)c;
        if (!Raw!.TryGetValue(row, out var cells) || cells.Length <= col)
        {
            var grown = new object?[Math.Max(col + 1, cells is null ? 16 : cells.Length * 2)];
            cells?.CopyTo(grown, 0);
            Raw[row] = cells = grown;
        }

        cells[col] = RawValue(cell);
    }

    // Giá trị make_json_row ghi với raw: true, defval: "": ô lỗi #NULL! là null, ô lỗi khác và ô không có giá trị là defval
    // (ghi null ở đây, đọc ra chuỗi rỗng); kiểu lạ ném lỗi khi đọc tới.
    private static object? RawValue(XCell p) => p.T switch
    {
        "e" => p.V is double code && code == 0 ? Head.Domain.Tables.JsNull.Value : null,
        "s" or "d" or "b" or "n" => p.V switch
        {
            JsDate d => d.Ms,
            var v => v,
        },
        _ => new Head.Domain.Tables.BadCell(p.T ?? "undefined"),
    };

    // Phần của sheet_to_json phụ thuộc từng ô (nhánh theo kiểu, format_cell), tính một lần khi ghi.
    private CellEntry Compact(XCell p)
    {
        var text = Text(p);
        return p.T switch
        {
            "z" => new CellEntry(p.V is not null ? CellKind.Skip : CellKind.Empty, text, null),
            "e" => new CellEntry(p.V is double code && code == 0 ? CellKind.Null : CellKind.Empty, text, null),
            "s" or "d" or "b" or "n" => new CellEntry(p.V is null ? CellKind.Empty : CellKind.Value, text, null),
            _ => new CellEntry(CellKind.Bad, text, p.T),
        };
    }

    // Pa (format_cell) không truyền giá trị: ô "z" là "", có w thì dùng w, ô lỗi dùng mã chữ, còn lại Fa với v của ô. Với
    // ô có giá trị, sheet_to_json truyền đúng v của ô nên cho cùng chữ.
    private string? Text(XCell e)
    {
        if (e.T is null or "z")
        {
            return "";
        }

        if (e.W is not null)
        {
            return e.W;
        }

        if (e.T == "e")
        {
            return e.V is double code && XlsxReader.ErrorTexts.TryGetValue(code, out var text) ? text : e.V as string;
        }

        return XlsxReader.FormatFallback(this, e, e.V);
    }
}

/// <summary>Mã hóa, giải mã địa chỉ ô như SheetJS (encode_cell, decode_cell, decode_range, encode_range, encode_col).</summary>
internal static class Address
{
    // Ra (encode_cell)
    public static string EncodeCell(double r, double c) => CellColumn(c) + JsNumber.ToString(r + 1);

    /// <summary>Phần chữ cột của <see cref="EncodeCell"/> (vòng lặp của encode_cell, khác encode_col ở cách làm tròn).</summary>
    public static string CellColumn(double c)
    {
        var x = c + 1;
        var t = "";
        while (x != 0 && !double.IsNaN(x))
        {
            t = JsNumber.FromCharCode(((x - 1) % 26) + 65) + t;
            x = JsNumber.ToInt32((x - 1) / 26);
        }

        return t;
    }

    // Oa (decode_cell)
    public static (double R, double C) DecodeCell(string e)
    {
        double r = 0, t = 0;
        foreach (var ch in e)
        {
            if (ch is >= '0' and <= '9')
            {
                r = (10 * r) + (ch - 48);
            }
            else if (ch is >= 'A' and <= 'Z')
            {
                t = (26 * t) + (ch - 64);
            }
        }

        return (r - 1, t - 1);
    }

    // Da (decode_range)
    public static CellRange DecodeRange(string e)
    {
        var r = default(CellRange);
        double t = 0;
        var a = 0;
        var n = 0;
        var i = e.Length;
        for (t = 0; a < i; ++a)
        {
            if ((n = e[a] - 64) < 1 || n > 26)
            {
                break;
            }

            t = (26 * t) + n;
        }

        r.SC = --t;
        for (t = 0; a < i; ++a)
        {
            if ((n = e[a] - 48) < 0 || n > 9)
            {
                break;
            }

            t = (10 * t) + n;
        }

        r.SR = --t;
        if (a == i || n != 10)
        {
            r.EC = r.SC;
            r.ER = r.SR;
            return r;
        }

        ++a;
        for (t = 0; a != i; ++a)
        {
            if ((n = e[a] - 64) < 1 || n > 26)
            {
                break;
            }

            t = (26 * t) + n;
        }

        r.EC = --t;
        for (t = 0; a != i; ++a)
        {
            if ((n = e[a] - 48) < 0 || n > 9)
            {
                break;
            }

            t = (10 * t) + n;
        }

        r.ER = --t;
        return r;
    }

    // Na (encode_range)
    public static string EncodeRange(CellRange r)
    {
        var s = EncodeCell(r.SR, r.SC);
        var e = EncodeCell(r.ER, r.EC);
        return s == e ? s : s + ":" + e;
    }

    // ya (encode_col)
    public static string EncodeCol(double c)
    {
        if (c < 0)
        {
            throw new SpreadsheetReadException("invalid column " + JsNumber.ToString(c));
        }

        var r = "";
        for (++c; c != 0 && !double.IsNaN(c); c = Math.Floor((c - 1) / 26))
        {
            r = JsNumber.FromCharCode(((c - 1) % 26) + 65) + r;
        }

        return r;
    }
}

/// <summary>
/// Đọc tệp xlsx như SheetJS 0.18.5 với <c>{type: "array", cellDates: true}</c>, rồi chọn sheet như HEAD 1.0 (sheet
/// tên DATA nếu có, không thì sheet đầu). Chỉ dựng sheet được chọn: các sheet khác không ảnh hưởng kết quả.
/// </summary>
internal sealed class XlsxReader
{
    private const string NsContentTypes = "http://schemas.openxmlformats.org/package/2006/content-types";

    private static readonly string[] SpreadsheetNamespaces =
    [
        "http://schemas.openxmlformats.org/spreadsheetml/2006/main", "http://purl.oclc.org/ooxml/spreadsheetml/main",
        "http://schemas.microsoft.com/office/excel/2006/main", "http://schemas.microsoft.com/office/excel/2006/2",
    ];

    private static readonly string[] WorksheetRelTypes =
    [
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet",
        "http://purl.oclc.org/ooxml/officeDocument/relationships/worksheet",
    ];

    private static readonly Dictionary<string, string> ContentTypeKinds = new(StringComparer.Ordinal)
    {
        ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"] = "workbooks",
        ["application/vnd.ms-excel.sheet.macroEnabled.main+xml"] = "workbooks",
        ["application/vnd.ms-excel.sheet.binary.macroEnabled.main"] = "workbooks",
        ["application/vnd.ms-excel.addin.macroEnabled.main+xml"] = "workbooks",
        ["application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml"] = "workbooks",
        ["application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"] = "strs",
        ["application/vnd.ms-excel.sharedStrings"] = "strs",
        ["application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"] = "styles",
        ["application/vnd.ms-excel.styles"] = "styles",
    };

    private static readonly Dictionary<string, double> ErrorCodes = new(StringComparer.Ordinal)
    {
        ["#NULL!"] = 0, ["#DIV/0!"] = 7, ["#VALUE!"] = 15, ["#REF!"] = 23, ["#NAME?"] = 29, ["#NUM!"] = 36, ["#N/A"] = 42,
        ["#GETTING_DATA"] = 43, ["#WTF?"] = 255,
    };

    internal static readonly Dictionary<double, string> ErrorTexts = new()
    {
        [0] = "#NULL!", [7] = "#DIV/0!", [15] = "#VALUE!", [23] = "#REF!", [29] = "#NAME?", [36] = "#NUM!", [42] = "#N/A",
        [43] = "#GETTING_DATA", [255] = "#WTF?",
    };

    // 1899-12-30 00:00 giờ địa phương (sr) và getTimezoneOffset của nó; "bây giờ" có độ lệch −420 (cr).
    private static readonly double BaseDate = JsLocalTime.FromLocal(1899, 11, 30);
    private static readonly double BaseOffset = JsLocalTime.TimezoneOffset(BaseDate);
    private const double NowOffset = -420;
    private static readonly double LocalBase = BaseDate + ((NowOffset - BaseOffset) * 60000);

    private readonly List<ZipArchiveEntry> entries;
    private readonly Dictionary<string, string> formats; // X: bảng định dạng theo khóa JS
    private List<string?> sharedStrings = [];
    private List<object?>? cellXfNumFmt; // null: không có cellXfs (R sai)
    private bool date1904;

    // Số dòng tối thiểu của một khối để quét song song (sheet không có công thức). Test đặt 0 (luôn song song) hoặc
    // int.MaxValue (luôn tuần tự) để so hai cách.
    private readonly int parallelMinRows;

    // Chế độ đọc mọi sheet với giá trị thô, không đổi ô ngày thành Date (XLSX.read với {dense: true}, không cellDates).
    private readonly bool raw;

    // LECH-21: đổi ô ngày có định dạng tháng-trước-ngày sang dd/mm/yyyy theo giá trị ngày.
    private readonly bool normalizeMonthFirstDates;

    private XlsxReader(List<ZipArchiveEntry> entries, int parallelMinRows, bool raw = false, bool normalizeMonthFirstDates = true)
    {
        this.entries = entries;
        this.parallelMinRows = parallelMinRows;
        this.raw = raw;
        this.normalizeMonthFirstDates = normalizeMonthFirstDates;
        formats = Ssf.Ssf.BuiltIn.ToDictionary(p => JsNumber.ToString(p.Key), p => p.Value, StringComparer.Ordinal);
    }

    /// <summary>Đọc và trả sheet được chọn (null nếu không có hoặc SheetJS bỏ sheet vì lỗi), kèm tên sheet.</summary>
    public static (XSheet? Sheet, string? Name, bool Date1904) Read(byte[] data) => Read(data, parallelMinRows: 64);

    internal static (XSheet? Sheet, string? Name, bool Date1904) Read(
        byte[] data, int parallelMinRows, bool normalizeMonthFirstDates = true)
    {
        CheckSignature(data);
        using var archive = OpenZip(data);
        var reader = new XlsxReader(
            archive.Entries.Where(e => !e.FullName.EndsWith('/')).ToList(),
            parallelMinRows,
            normalizeMonthFirstDates: normalizeMonthFirstDates);
        var (names, sheets, date1904) = reader.ReadWorkbook(all: false);
        var chosen = names.Contains("DATA") ? "DATA" : names.Count > 0 ? names[0] : null;
        return (chosen is not null ? sheets.LastOrDefault(s => s.Name == chosen).Sheet : null, chosen, date1904);
    }

    /// <summary>
    /// Đọc mọi sheet như <c>XLSX.read(bytes, {type: "array", dense: true})</c> của HEAD 1.0 (tệp HMED): giá trị thô của ô,
    /// ô ngày giữ dạng số, kèm vùng gộp ô. Sheet SheetJS bỏ vì lỗi đọc không có trong <see cref="RawWorkbook.Sheets"/>.
    /// </summary>
    public static Head.Domain.Tables.RawWorkbook ReadAll(byte[] data) => ReadAll(data, parallelMinRows: 64);

    internal static Head.Domain.Tables.RawWorkbook ReadAll(byte[] data, int parallelMinRows)
    {
        CheckSignature(data);
        using var archive = OpenZip(data);
        var reader = new XlsxReader(archive.Entries.Where(e => !e.FullName.EndsWith('/')).ToList(), parallelMinRows, raw: true);
        var (names, sheets, date1904) = reader.ReadWorkbook(all: true);
        var result = new Dictionary<string, Head.Domain.Tables.RawSheet>(StringComparer.Ordinal);
        foreach (var (name, sheet) in sheets)
        {
            result[name] = ToRaw(sheet);
        }

        return new Head.Domain.Tables.RawWorkbook(names, result, date1904);
    }

    private static Head.Domain.Tables.RawSheet ToRaw(XSheet sheet)
    {
        Head.Domain.Tables.SheetRange? range = null;
        if (sheet.Ref is { } refText)
        {
            range = ToRange(Address.DecodeRange(refText));
        }

        return new Head.Domain.Tables.RawSheet(range, [.. sheet.Merges.Select(ToRange)], sheet.Raw!, sheet.Faults);
    }

    private static Head.Domain.Tables.SheetRange ToRange(CellRange r) =>
        new(ToIndex(r.SR), ToIndex(r.SC), ToIndex(r.ER), ToIndex(r.EC));

    private static int ToIndex(double x) =>
        double.IsNaN(x) ? -1 : x > int.MaxValue ? int.MaxValue : x < int.MinValue ? int.MinValue : (int)x;

    private static void CheckSignature(byte[] data)
    {
        if (data.Length >= 8 && data.AsSpan(0, 8).SequenceEqual(CfbSignature))
        {
            throw new SpreadsheetReadException(ResaveHint("Tệp Excel 97-2003 (.xls)"));
        }

        if (data.Length < 2 || data[0] != 0x50 || data[1] != 0x4B)
        {
            throw new SpreadsheetReadException("Định dạng tệp chưa được hỗ trợ. HEAD chỉ đọc tệp .xlsx và .csv.");
        }
    }

    // Chữ ký tệp phức hợp OLE (CFB) của .xls: D0 CF 11 E0 A1 B1 1A E1. Quyết định QĐ-09: chưa đọc .xls.
    private static readonly byte[] CfbSignature = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

    private static string ResaveHint(string kind) =>
        kind + " chưa được hỗ trợ. Mở tệp bằng Excel, lưu lại dạng Excel Workbook (.xlsx) rồi nạp lại.";

    private static ZipArchive OpenZip(byte[] data)
    {
        try
        {
            return new ZipArchive(new MemoryStream(data, writable: false), ZipArchiveMode.Read);
        }
        catch (InvalidDataException ex)
        {
            throw new SpreadsheetReadException("Tệp zip hỏng: " + ex.Message);
        }
    }

    // ---------------------------------------------------------------- zip

    // _r: tìm tệp không phân biệt hoa thường, "/" và "\" như nhau.
    private ZipArchiveEntry? Find(string path)
    {
        var a = JsString.ToLower(path).Replace('/', '\\');
        var n = a.Replace('\\', '/');
        foreach (var entry in entries)
        {
            var s = JsString.ToLower(entry.FullName);
            if (s == a || s == n)
            {
                return entry;
            }
        }

        return null;
    }

    // Or / Rr: nội dung tệp dạng chuỗi nhị phân; soft thì trả null khi thiếu.
    private string? ReadText(string? path, bool soft = false)
    {
        if (path is null)
        {
            return soft ? null : throw new SpreadsheetReadException("Cannot find file undefined in zip");
        }

        var entry = Find(path);
        if (entry is null)
        {
            return soft ? null : throw new SpreadsheetReadException("Cannot find file " + path + " in zip");
        }

        byte[] bytes;
        try
        {
            using var stream = entry.Open();
            using var ms = new MemoryStream();
            stream.CopyTo(ms);
            bytes = ms.ToArray();
        }
        catch (InvalidDataException ex)
        {
            if (soft)
            {
                return null;
            }

            throw new SpreadsheetReadException("Tệp zip hỏng: " + ex.Message);
        }

        if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE)
        {
            return Binary(Encoding.UTF8.GetBytes(Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2)));
        }

        if (bytes.Length >= 2 && bytes[0] == 0xFE && bytes[1] == 0xFF)
        {
            return Binary(Encoding.UTF8.GetBytes(Encoding.BigEndianUnicode.GetString(bytes, 2, bytes.Length - 2)));
        }

        return Binary(bytes);
    }

    private static string StripSlash(string p) => p.Length > 0 && p[0] == '/' ? p[1..] : p;

    // ---------------------------------------------------------------- workbook

    // Đọc sổ tính: tên mọi sheet theo thứ tự, các sheet đã dựng (mọi sheet, hoặc chỉ sheet HEAD 1.0 chọn: DATA nếu có,
    // không thì sheet đầu), cờ date1904.
    private (List<string> Names, List<(string Name, XSheet Sheet)> Sheets, bool Date1904) ReadWorkbook(bool all)
    {
        if (Find("META-INF/manifest.xml") is not null || Find("objectdata.xml") is not null || Find("Index/Document.iwa") is not null)
        {
            throw new SpreadsheetReadException(ResaveHint("Tệp OpenDocument hoặc Numbers"));
        }

        if (Find("[Content_Types].xml") is null)
        {
            throw new SpreadsheetReadException("Unsupported ZIP file");
        }

        var (workbooks, strs, styles) = ParseContentTypes(ReadText("[Content_Types].xml")!);
        if (workbooks.Count == 0 && !string.IsNullOrEmpty(ReadText("xl/workbook.xml", soft: true)))
        {
            workbooks.Add("xl/workbook.xml");
        }

        if (workbooks.Count == 0 || workbooks[0].EndsWith("bin", StringComparison.Ordinal))
        {
            throw new SpreadsheetReadException(ResaveHint("Tệp Excel nhị phân (.xlsb)"));
        }

        if (strs.Count > 0)
        {
            try
            {
                sharedStrings = ParseSharedStrings(ReadText(StripSlash(strs[0]))!);
            }
            catch (Exception)
            {
                sharedStrings = [];
            }
        }

        if (styles.Count > 0)
        {
            ParseStyles(ReadText(StripSlash(styles[0]))!);
        }

        var wbPath = workbooks[0];
        var sheets = ParseWorkbook(ReadText(StripSlash(wbPath)));

        var slash = wbPath.LastIndexOf('/');
        var relsPath = StripSlash(wbPath[..(slash + 1)] + "_rels/" + wbPath[(slash + 1)..] + ".rels");

        if (Find(relsPath) is null)
        {
            relsPath = "xl/_rels/workbook.xml.rels";
        }

        var rels = ParseRels(ReadText(relsPath, soft: true));
        List<(string Target, string Kind)>? sheetRels = null;
        try
        {
            sheetRels = [];
            foreach (var s in sheets)
            {
                var id = string.IsNullOrEmpty(s.Id) ? s.StrRelId : s.Id;
                if (!rels.TryGetValue(id ?? "undefined", out var rel))
                {
                    throw new KeyNotFoundException();
                }

                sheetRels.Add((rel.Target!, SheetKind(rel.Type)));
            }

            if (sheetRels.Count == 0)
            {
                sheetRels = null;
            }
        }
        catch (KeyNotFoundException)
        {
            sheetRels = null;
        }

        if (sheetRels is not null && sheetRels.Any(r => r.Target is null))
        {
            // S[m][1].replace(...) trên Target undefined: lỗi ngoài khối try của từng sheet.
            throw new SpreadsheetReadException("TypeError: Cannot read properties of undefined (reading 'replace')");
        }

        var names = sheets.Select(s => s.Name).ToList();
        var chosen = names.Contains("DATA") ? "DATA" : names.Count > 0 ? names[0] : null;
        var built = new List<(string Name, XSheet Sheet)>();
        if (chosen is null)
        {
            return (names, built, date1904);
        }

        var zeroBased = Find("xl/worksheets/sheet.xml") is not null ? 1 : 0;
        for (var m = 0; m < sheets.Count; m++)
        {
            if (!all && names[m] != chosen)
            {
                continue;
            }

            string path;
            var kind = "sheet";
            if (sheetRels is not null)
            {
                var target = sheetRels[m].Target;
                path = "xl/" + XlPrefix.Replace(target, "", 1);
                if (Find(path) is null)
                {
                    path = target;
                }

                if (Find(path) is null)
                {
                    path = RelsSuffix.Replace(relsPath, "", 1) + target;
                }

                kind = sheetRels[m].Kind;
            }
            else
            {
                path = "xl/worksheets/sheet" + (m + 1 - zeroBased) + ".xml";
                path = path.Replace("sheet0.", "sheet.", StringComparison.Ordinal);
            }

            try
            {
                if (kind != "sheet")
                {
                    // Chartsheet, macro, dialog: SheetJS dựng sheet không có ô; kết quả sheet_to_json như sheet rỗng.
                    throw new SpreadsheetReadException("Unrecognized sheet type " + kind);
                }

                var parsed = ParseSheet(ReadText(path)!);
                built.RemoveAll(b => b.Name == names[m]);
                built.Add((names[m], parsed));
            }
            catch (Exception)
            {
                // Gb nuốt mọi lỗi khi đọc một sheet: sheet đó không có trong Sheets.
            }
        }

        return (names, built, date1904);
    }

    private static readonly Regex XlPrefix = JsRegex.Create(@"[\/]?xl\/");
    private static readonly Regex RelsSuffix = JsRegex.Create(@"_rels\/.*$");

    private static string SheetKind(string? type)
    {
        if (type is not null && WorksheetRelTypes.Contains(type))
        {
            return "sheet";
        }

        return type switch
        {
            "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chartsheet" => "chart",
            "http://schemas.openxmlformats.org/officeDocument/2006/relationships/dialogsheet" => "dialog",
            "http://schemas.microsoft.com/office/2006/relationships/xlMacrosheet" => "macro",
            null or "" => "sheet",
            _ => type,
        };
    }

    private static readonly Regex AnyNsPrefix = JsRegex.Create(@"<\w*:");
    private static readonly Regex TagPrefixName = JsRegex.Create(@"<(\w+):");

    // Kn (parse_ct)
    private static (List<string> Workbooks, List<string> Strs, List<string> Styles) ParseContentTypes(string data)
    {
        var lists = new Dictionary<string, List<string>>(StringComparer.Ordinal)
        {
            ["workbooks"] = [], ["strs"] = [], ["styles"] = [],
        };
        string? xmlns = "";
        foreach (Match t in Tag.Matches(data))
        {
            var a = Attributes(t.Value);
            switch (AnyNsPrefix.Replace(a["0"], "<", 1))
            {
                case "<Types":
                    var pm = TagPrefixName.Match(a["0"]);
                    xmlns = a.GetValueOrDefault("xmlns" + (pm.Success ? pm.Groups[1].Value : ""));
                    break;
                case "<Override":
                    if (a.TryGetValue("ContentType", out var ct) && ContentTypeKinds.TryGetValue(ct, out var kind))
                    {
                        lists[kind].Add(a.GetValueOrDefault("PartName") ?? "undefined");
                    }

                    break;
            }
        }

        if (xmlns != NsContentTypes)
        {
            throw new SpreadsheetReadException("Unknown Namespace: " + (xmlns ?? "undefined"));
        }

        return (lists["workbooks"], lists["strs"], lists["styles"]);
    }

    private sealed record Rel(string? Type, string? Target);

    // Qn (parse_rels): chỉ cần bảng theo Id.
    private static Dictionary<string, Rel> ParseRels(string? data)
    {
        var result = new Dictionary<string, Rel>(StringComparer.Ordinal);
        if (string.IsNullOrEmpty(data))
        {
            return result;
        }

        foreach (Match t in Tag.Matches(data))
        {
            var n = Attributes(t.Value);
            if (n["0"] == "<Relationship")
            {
                result[n.GetValueOrDefault("Id") ?? "undefined"] = new Rel(n.GetValueOrDefault("Type"), n.GetValueOrDefault("Target"));
            }
        }

        return result;
    }

    private sealed record SheetEntry(string Name, string? Id, string? StrRelId);

    private static readonly Regex PrefixedWorkbook = JsRegex.Create(@"<\w+:workbook");

    // eg (parse_wb_xml): tên sheet, r:id, date1904.
    private List<SheetEntry> ParseWorkbook(string? data)
    {
        if (string.IsNullOrEmpty(data))
        {
            throw new SpreadsheetReadException("Could not find file");
        }

        var sheets = new List<SheetEntry>();
        string? xmlns = "";
        var xmlnsKey = "xmlns";
        var wbDate1904 = false;
        foreach (Match t in Tag.Matches(data))
        {
            var o = t.Value;
            var c = Attributes(o);
            switch (StripNs(c["0"]))
            {
                case "<workbook":
                    if (PrefixedWorkbook.IsMatch(o))
                    {
                        xmlnsKey = "xmlns" + TagPrefixName.Match(o).Groups[1].Value;
                    }

                    xmlns = c.GetValueOrDefault(xmlnsKey);
                    break;
                case "<workbookPr":
                case "<workbookPr/>":
                    if (c.TryGetValue("date1904", out var d1904))
                    {
                        wbDate1904 = ParseBool(d1904);
                    }

                    if (c.TryGetValue("codeName", out var codeName) && codeName.Length > 0)
                    {
                        _ = Utf8Read(codeName);
                    }

                    break;
                case "<sheet":
                    var name = Unescape(Utf8Read(c.GetValueOrDefault("name")));
                    sheets.Add(new SheetEntry(name, c.GetValueOrDefault("id"), c.GetValueOrDefault("strRelID")));
                    break;
                case "<definedName":
                    _ = Utf8Read(c.GetValueOrDefault("name"));
                    break;
            }
        }

        if (xmlns is null || !SpreadsheetNamespaces.Contains(xmlns))
        {
            throw new SpreadsheetReadException("Unknown Namespace: " + (xmlns ?? "undefined"));
        }

        date1904 = wbDate1904;
        return sheets;
    }

    // ---------------------------------------------------------------- chuỗi dùng chung

    private static readonly Regex SstRegex = JsRegex.Create(@"<(?:\w+:)?sst([^>]*)>([\s\S]*)<\/(?:\w+:)?sst>");
    private static readonly Regex SiOpen = JsRegex.Create(@"<(?:\w+:)?(?:si|sstItem)>");
    private static readonly Regex SiClose = JsRegex.Create(@"<\/(?:\w+:)?(?:si|sstItem)>");
    private static readonly Regex PlainT = JsRegex.Create(@"^\s*<(?:\w+:)?t[^>]*>");
    private static readonly Regex TClose = JsRegex.Create(@"<\/(?:\w+:)?t>");
    private static readonly Regex RunOpen = JsRegex.Create(@"<(?:\w+:)?r>");
    private static readonly Regex RunClose = JsRegex.Create(@"<\/(?:\w+:)?r>");
    private static readonly Regex Phonetic = JsRegex.Create(@"<(?:\w+:)?rPh.*?>([\s\S]*?)<\/(?:\w+:)?rPh>");
    private static readonly Regex RunText = JsRegex.Create(@"<(?:\w+:)?t[^>]*>([^<]*)<\/(?:\w+:)?t>");
    private static readonly Regex TElement = JsRegex.Create(@"<(?:\w+:)?t(?: xml:space=""preserve"")?(?:[^>]*)>([\s\S]*?)<\/(?:\w+:)?t>");
    private static readonly Regex RPrElement = JsRegex.Create(@"<(?:\w+:)?rPr(?: xml:space=""preserve"")?(?:[^>]*)>([\s\S]*?)<\/(?:\w+:)?rPr>");
    private static readonly Regex AnyPrefixGlobal = JsRegex.Create(@"\w*:");

    // Bo (parse_sst_xml)
    private static List<string?> ParseSharedStrings(string data)
    {
        var result = new List<string?>();
        var m = SstRegex.Match(data);
        if (!m.Success)
        {
            return result;
        }

        foreach (var item in SiClose.Split(SiOpen.Replace(m.Groups[2].Value, "")))
        {
            result.Add(ParseStringItem(JsString.Trim(item)));
        }

        return result;
    }

    /// <summary>Po (parse_si): chữ của một mục chuỗi; null là undefined. Ném lỗi như SheetJS khi dựng HTML định dạng.</summary>
    internal static string? ParseStringItem(string e)
    {
        if (e.Length == 0)
        {
            return "";
        }

        if (PlainT.IsMatch(e))
        {
            var after = e[(e.IndexOf('>') + 1)..];
            var close = TClose.Match(after);
            var first = close.Success ? after[..close.Index] : after;
            return Unescape(Utf8Read(first));
        }

        if (RunOpen.IsMatch(e))
        {
            var rich = Utf8Read(e);
            var texts = new StringBuilder();
            foreach (Match t in RunText.Matches(Phonetic.Replace(e, "")))
            {
                texts.Append(t.Value);
            }

            var text = Unescape(Utf8Read(Tag.Replace(texts.ToString(), "")));
            CheckRichRuns(rich);
            return text;
        }

        return null;
    }

    // Ro + Oo (parse_rs, parse_rpr): chỉ giữ phần có thể ném lỗi.
    private static readonly HashSet<string> KnownRunProperties =
    [
        "<condense", "<extend", "<shadow", "<shadow>", "<shadow/>", "</shadow>", "<charset", "<outline", "<outline>", "<outline/>",
        "</outline>", "<rFont", "<sz", "<strike", "<strike>", "<strike/>", "</strike>", "<u", "<u>", "<u/>", "</u>", "<b", "<b>",
        "<b/>", "</b>", "<i", "<i>", "<i/>", "</i>", "<color", "<color>", "<color/>", "</color>", "<family", "<family>",
        "<family/>", "</family>", "<vertAlign", "<vertAlign>", "<vertAlign/>", "</vertAlign>", "<scheme", "<scheme>",
        "<scheme/>", "</scheme>", "<extLst", "<extLst>", "</extLst>",
    ];

    private static void CheckRichRuns(string rich)
    {
        foreach (var run in RunClose.Split(RunOpen.Replace(rich, "")))
        {
            if (!TElement.IsMatch(run))
            {
                continue;
            }

            var rPr = RPrElement.Match(run);
            if (!rPr.Success)
            {
                continue;
            }

            var inExt = false;
            foreach (Match tag in Tag.Matches(rPr.Groups[1].Value))
            {
                var name = AnyPrefixGlobal.Replace(Attributes(tag.Value)["0"], "");
                if (name == "<ext")
                {
                    inExt = true;
                }
                else if (name == "</ext>")
                {
                    inExt = false;
                }
                else if (!KnownRunProperties.Contains(name) && JsString.CodeAt(name, 1) != 47 && !inExt)
                {
                    throw new SpreadsheetReadException("Unrecognized rich format " + name);
                }
            }
        }
    }

    // ---------------------------------------------------------------- styles

    private static readonly Regex Comments = JsRegex.Create(@"<!--([\s\S]*?)-->");
    private static readonly Regex Doctype = JsRegex.Create(@"<!DOCTYPE[^\[]*\[[^\]]*\]>");
    private static readonly Regex NumFmtsBlock = JsRegex.Create(@"<(?:\w+:)?numFmts([^>]*)>[\S\s]*?<\/(?:\w+:)?numFmts>");
    private static readonly Regex CellXfsBlock = JsRegex.Create(@"<(?:\w+:)?cellXfs([^>]*)>[\S\s]*?<\/(?:\w+:)?cellXfs>");

    // Xl (parse_sty_xml): định dạng số tùy chỉnh và numFmtId của từng cellXfs.
    private void ParseStyles(string data)
    {
        data = Doctype.Replace(Comments.Replace(data, ""), "");
        Dictionary<string, string?>? numberFmt = null;
        var nf = NumFmtsBlock.Match(data);
        if (nf.Success)
        {
            numberFmt = formats.ToDictionary(p => p.Key, p => (string?)p.Value, StringComparer.Ordinal);
            foreach (Match t in Tag.Matches(nf.Value))
            {
                var s = Attributes(t.Value);
                if (StripNs(s["0"]) != "<numFmt")
                {
                    continue;
                }

                var f = Unescape(Utf8Read(s.GetValueOrDefault("formatCode")));
                var o = JsNumber.ParseInt(s.GetValueOrDefault("numFmtId"), 10);
                numberFmt[JsNumber.ToString(o)] = f;
                if (o > 0)
                {
                    if (o > 392)
                    {
                        for (o = 392; o > 60; --o)
                        {
                            if (numberFmt.GetValueOrDefault(JsNumber.ToString(o)) is null)
                            {
                                break;
                            }
                        }

                        numberFmt[JsNumber.ToString(o)] = f;
                    }

                    formats[JsNumber.ToString(o)] = f;
                }
            }
        }

        var xfs = CellXfsBlock.Match(data);
        if (!xfs.Success)
        {
            return;
        }

        cellXfNumFmt = [];
        foreach (Match t in Tag.Matches(xfs.Value))
        {
            var a = Attributes(t.Value);
            var name = StripNs(a["0"]);
            if (name is not ("<xf" or "<xf/>"))
            {
                continue;
            }

            object? id = null;
            if (a.TryGetValue("numFmtId", out var raw))
            {
                id = raw.Length > 0 ? JsNumber.ParseInt(raw, 10) : raw;
            }

            if (numberFmt is not null && id is double d && d > 392)
            {
                var current = numberFmt.GetValueOrDefault(JsNumber.ToString(d));
                for (var s = 392; s > 60; --s)
                {
                    if (current == numberFmt.GetValueOrDefault(JsNumber.ToString(s)))
                    {
                        id = (double)s;
                        break;
                    }
                }
            }

            cellXfNumFmt.Add(id);
        }
    }

    // ---------------------------------------------------------------- sheet

    private static readonly Regex SheetData = JsRegex.Create(@"<(?:\w+:)?sheetData[^>]*>([\s\S]*)<\/(?:\w+:)?sheetData>");
    private static readonly Regex Dimension = JsRegex.Create(@"<(?:\w*:)?dimension");
    private static readonly Regex DimensionRef = JsRegex.Create(@"""(\w*:\w*)""");
    private static readonly Regex Hyperlink = JsRegex.Create(@"<(?:\w:)?hyperlink [^>]*>");
    private static readonly Regex MergeCell = JsRegex.Create(@"<(?:\w:)?mergeCell ref=""[A-Z0-9:]+""\s*[\/]?>");
    internal static readonly Regex RowClose = JsRegex.Create(@"<\/(?:\w+:)?row>");
    internal static readonly Regex CellOpen = JsRegex.Create(@"<(?:\w+:)?c[ \/>]");
    internal static readonly Regex RAttr = JsRegex.Create(@"r=[""']([^""']*)[""']");
    private static readonly Regex InlineIs = JsRegex.Create(@"<(?:\w+:)?is>([\S\s]*?)<\/(?:\w+:)?is>");
    private static readonly Regex RefAttr = JsRegex.Create(@"ref=[""']([^""']*)[""']");
    internal static readonly Regex VElement = JsRegex.Create(@"<(?:\w+:)?v(?: xml:space=""preserve"")?(?:[^>]*)>([\s\S]*?)<\/(?:\w+:)?v>");
    internal static readonly Regex FElement = JsRegex.Create(@"<(?:\w+:)?f(?: xml:space=""preserve"")?(?:[^>]*)>([\s\S]*?)<\/(?:\w+:)?f>");
    internal static readonly Regex FSelfClosing = JsRegex.Create(@"<f[^>]*\/>");

    // Yd (parse_ws_xml)
    private XSheet ParseSheet(string data)
    {
        var sheet = new XSheet { Formats = formats, Raw = raw ? [] : null };
        var bounds = new CellRange { SR = 2e6, SC = 2e6, ER = 0, EC = 0 };
        string head, tail;
        var h = SheetData.Match(data);
        if (h.Success)
        {
            head = data[..h.Index];
            tail = data[(h.Index + h.Length)..];
        }
        else
        {
            head = tail = data;
        }

        var dm = Dimension.Match(head);
        if (dm.Success && dm.Index > 0)
        {
            var v = DimensionRef.Match(JsString.Slice(head, dm.Index, dm.Index + 50));
            if (v.Success)
            {
                var t = Address.DecodeRange(v.Groups[1].Value);
                if (t.SR <= t.ER && t.SC <= t.EC && t.SR >= 0 && t.SC >= 0)
                {
                    sheet.Ref = Address.EncodeRange(t);
                }
            }
        }

        if (h.Success)
        {
            // Quét thẳng trên chuỗi tệp theo khoảng của nhóm 1, không chép nội dung sheetData (hàng trăm MB với tệp lớn).
            var body = h.Groups[1];
            ParseSheetData(data, body.Index, body.Index + body.Length, sheet, ref bounds);
        }

        if (raw)
        {
            // k[d] = decode_range(T[d].slice(T[d].indexOf('"') + 1)) với T là các thẻ mergeCell trong phần sau sheetData.
            foreach (Match merge in MergeCell.Matches(tail))
            {
                sheet.Merges.Add(Address.DecodeRange(merge.Value[(merge.Value.IndexOf('"') + 1)..]));
            }

            // Ô rỗng của vùng siêu liên kết (kiểu "z", không có giá trị) đọc ra như ô không có: bỏ qua.
            if (sheet.Ref is null && bounds.EC >= bounds.SC && bounds.ER >= bounds.SR)
            {
                sheet.Ref = Address.EncodeRange(bounds);
            }

            return sheet;
        }

        foreach (Match link in Hyperlink.Matches(tail))
        {
            var a = Attributes(Utf8Read(link.Value), skipTag: true);
            if (!a.TryGetValue("ref", out var refText) || refText.Length == 0)
            {
                break;
            }

            sheet.HyperlinkRanges.Add(Address.DecodeRange(refText));
        }

        if (sheet.Ref is null && bounds.EC >= bounds.SC && bounds.ER >= bounds.SR)
        {
            sheet.Ref = Address.EncodeRange(bounds);
        }

        return sheet;
    }

    // dv (parse_ws_xml_data)
    // Một ô sau bước quét XML (chưa đổi kiểu, chưa định dạng). Body chỉ giữ khi còn cần: inlineStr hoặc có thể có công thức.
    private readonly record struct ScannedCell(
        string Address, double Col, string? Type, string? Style, string? Value, string? Body, double Number);

    private readonly record struct RowSlice(string Text, int CellsFrom);

    // Số dòng mỗi khối khi quét song song: đủ lớn để bõ công chia việc, đủ nhỏ để không giữ cả sheet đã quét trong bộ nhớ.
    private const int ScanBlock = 2048;

    private void ParseSheetData(string o, int start, int end, XSheet sheet, ref CellRange h)
    {
        // Quét ô chỉ đọc chuỗi của dòng và không đụng trạng thái chung, nên chạy song song được; riêng công thức (shared,
        // array) phụ thuộc thứ tự ô, nên sheet có công thức thì quét tuần tự. Dựng ô luôn tuần tự, đúng thứ tự trong tệp.
        var parallel = XmlScan.HasNoFormula(o.AsSpan(start, end - start));
        double rowNum = 0;
        var arrayRanges = new List<CellRange>();
        var shared = new Dictionary<string, (string Formula, string Master)>(StringComparer.Ordinal);
        var block = new List<(RowSlice Row, double RowNum)>(ScanBlock);
        var scanned = new List<ScannedCell>[ScanBlock];
        var bounds = h;
        foreach (var rowText in XmlScan.SplitRows(o, start, end))
        {
            var p = JsString.Trim(rowText);
            var z = p.Length;
            if (z == 0)
            {
                continue;
            }

            var tagStart = 0;
            var v = 0;
            for (; v < z; ++v)
            {
                if (p[v] == '>')
                {
                    if (v == 0 || p[v - 1] != '/')
                    {
                        ++v;
                        break;
                    }
                }
                else if (p[v] == '<')
                {
                    tagStart = v;
                }
            }

            if (tagStart >= v)
            {
                break;
            }

            var rowAttrs = Attributes(p[tagStart..v], skipTag: true);
            rowNum = rowAttrs.TryGetValue("r", out var rText) ? JsNumber.ParseInt(rText, 10) : rowNum + 1;
            if (bounds.SR > rowNum - 1)
            {
                bounds.SR = rowNum - 1;
            }

            if (bounds.ER < rowNum - 1)
            {
                bounds.ER = rowNum - 1;
            }

            block.Add((new RowSlice(p, v), rowNum));
            if (block.Count == ScanBlock)
            {
                Flush();
            }
        }

        Flush();
        h = bounds;

        void Flush()
        {
            if (block.Count == 0)
            {
                return;
            }

            if (parallel && block.Count > parallelMinRows)
            {
                Parallel.For(0, block.Count, i => scanned[i] = ScanRow(block[i].Row, block[i].RowNum));
            }
            else
            {
                for (var i = 0; i < block.Count; i++)
                {
                    scanned[i] = ScanRow(block[i].Row, block[i].RowNum);
                }
            }

            for (var i = 0; i < block.Count; i++)
            {
                foreach (var c in scanned[i])
                {
                    BuildCell(c, sheet, ref bounds, arrayRanges, shared);
                }

                scanned[i] = null!;
            }

            block.Clear();
        }
    }

    // Quét các ô của một dòng: địa chỉ, cột, thuộc tính t và s, nội dung thẻ v. Không đọc, không ghi trạng thái của lần đọc.
    private static List<ScannedCell> ScanRow(RowSlice row, double rowNum)
    {
        var result = new List<ScannedCell>(32);
        double col = -1;
        var pieces = XmlScan.SplitAt(row.Text[row.CellsFrom..], XmlScan.CellOpenAt);
        var g = 0;
        for (; g != pieces.Length; ++g)
        {
            if (JsString.CharAt(JsString.Trim(pieces[g]), 0) != "<")
            {
                break;
            }
        }

        for (var ci = g; ci < pieces.Length; ci++)
        {
            var cellText = JsString.Trim(pieces[ci]);
            if (cellText.Length == 0)
            {
                continue;
            }

            if (XmlScan.FindRAttr(cellText, out var letters))
            {
                double b = 0;
                for (var w = 0; w != letters.Length; ++w)
                {
                    var k = letters[w] - 64;
                    if (k < 1 || k > 26)
                    {
                        break;
                    }

                    b = (26 * b) + k;
                }

                col = b - 1;
            }
            else
            {
                ++col;
            }

            // Bản gốc ghép "<c " (thêm ">" khi ô mở đầu bằng "<") rồi cắt ở dấu ">" đầu tiên: thẻ là phần tới ">" đó,
            // body là phần sau. Tách thẳng trên chuỗi ô cho cùng hai phần, khỏi chép cả ô.
            string tag, body;
            if (cellText[0] == '<')
            {
                tag = "<c >";
                body = cellText;
            }
            else
            {
                var gt = cellText.IndexOf('>');
                tag = gt < 0 ? "<c " + cellText : "<c " + cellText[..(gt + 1)];
                body = gt < 0 ? "" : cellText[(gt + 1)..];
            }

            if (!TryCellAttributes(tag, out var address, out var type, out var style))
            {
                var e = Attributes(tag, skipTag: true);
                address = e.GetValueOrDefault("r");
                type = e.GetValueOrDefault("t");
                style = e.GetValueOrDefault("s");
            }

            if (string.IsNullOrEmpty(address))
            {
                address = Address.EncodeCell(rowNum - 1, col);
            }

            string? raw;
            if (XmlScan.TryPlainValue(body, out var plain))
            {
                raw = plain;
            }
            else
            {
                var vm = VElement.Match(body);
                raw = vm.Success ? vm.Groups[1].Value : null;
            }

            var keepBody = type == "inlineStr" || !XmlScan.HasNoFormula(body);
            var value = raw is { Length: > 0 } ? Unescape(raw) : null;

            // Đổi chuỗi sang số ngay khi quét (hàm thuần): giá trị của ô số, chỉ số của ô chuỗi dùng chung.
            var number = double.NaN;
            if (value is not null)
            {
                if (type is null or "" or "n")
                {
                    number = JsNumber.ParseFloat(value);
                }
                else if (type == "s")
                {
                    number = JsNumber.ParseInt(value, 10);
                }
            }

            result.Add(new ScannedCell(address, col, type, style, value, keepBody ? body : null, number));
        }

        return result;
    }

    // Dựng một ô đã quét: công thức, kiểu, định dạng, ngày; ghi vào sheet. Chạy tuần tự theo thứ tự ô trong tệp.
    private void BuildCell(
        ScannedCell scan, XSheet sheet, ref CellRange h, List<CellRange> arrayRanges, Dictionary<string, (string Formula, string Master)> shared)
    {
        var address = scan.Address;
        var col = scan.Col;
        var body = scan.Body ?? "";
        var cell = new XCell { T = "", V = scan.Value };

        // A.f / A.F của SheetJS: chỉ cần biết có "truthy" hay không (ô chỉ có công thức thành số 0).
        var hasFormula = false;
        var fm = XmlScan.HasNoFormula(body) ? Match.Empty : FElement.Match(body);
        if (fm.Success && fm.Groups[1].Value.Length > 0)
        {
            var formula = FormulaText(fm.Groups[1].Value);
            hasFormula = formula.Length > 0;
            if (fm.Value.Contains("t=\"array\"", StringComparison.Ordinal))
            {
                var refMatch = RefAttr.Match(body);
                if (!refMatch.Success)
                {
                    throw new SpreadsheetReadException("TypeError: Cannot read properties of undefined (reading 'indexOf')");
                }

                hasFormula = refMatch.Groups[1].Value.Length > 0;
                if (refMatch.Groups[1].Value.Contains(':'))
                {
                    arrayRanges.Add(Address.DecodeRange(refMatch.Groups[1].Value));
                }
            }
            else if (fm.Value.Contains("t=\"shared\"", StringComparison.Ordinal))
            {
                var fa = Attributes(fm.Value);
                shared[JsNumber.ToString(JsNumber.ParseInt(fa.GetValueOrDefault("si"), 10))] = (formula, address);
            }
        }
        else if (!XmlScan.HasNoFormula(body))
        {
            var fs = FSelfClosing.Match(body);
            if (fs.Success)
            {
                var fa = Attributes(fs.Value);
                if (shared.TryGetValue(fa.GetValueOrDefault("si") ?? "undefined", out var master))
                {
                    CheckShift(master.Formula, master.Master, address);
                    hasFormula = master.Formula.Length > 0;
                }
            }
        }

        if (arrayRanges.Count > 0)
        {
            var here = Address.DecodeCell(address);
            foreach (var r in arrayRanges)
            {
                if (here.R >= r.SR && here.R <= r.ER && here.C >= r.SC && here.C <= r.EC)
                {
                    hasFormula = true;
                }
            }
        }

        var type = scan.Type;
        if (type is null && cell.V is null)
        {
            if (!hasFormula)
            {
                return;
            }

            cell.V = 0.0;
            cell.T = "n";
        }
        else
        {
            cell.T = string.IsNullOrEmpty(type) ? "n" : type;
        }

        if (h.SC > col)
        {
            h.SC = col;
        }

        if (h.EC < col)
        {
            h.EC = col;
        }

        switch (cell.T)
        {
            case "n":
                if (cell.V is null or 0.0 or "")
                {
                    if (raw && hasFormula)
                    {
                        sheet.Fault(address, Head.Domain.Tables.RawSheet.NoResult);
                    }

                    return;
                }

                cell.V = scan.Number; // = parseFloat(v): ở đây v là chuỗi của ô, kiểu null, "" hoặc "n"
                break;
            case "s":
                if (cell.V is null)
                {
                    return;
                }

                var idx = scan.Number; // = parseInt(v, 10) của chuỗi v
                if (double.IsNaN(idx) || idx < 0 || idx >= sharedStrings.Count || idx != Math.Floor(idx))
                {
                    throw new SpreadsheetReadException("TypeError: Cannot read properties of undefined (reading 't')");
                }

                cell.V = sharedStrings[(int)idx];
                break;
            case "str":
                cell.T = "s";
                cell.V = cell.V is string sv ? Utf8Read(sv) : "";
                break;
            case "inlineStr":
                var im = InlineIs.Match(body);
                cell.T = "s";
                cell.V = im.Success ? ParseStringItem(im.Groups[1].Value) : "";
                break;
            case "b":
                cell.V = ParseBool(cell.V as string);
                break;
            case "d":
                if (raw)
                {
                    // Không cellDates: A.v = datenum(parseDate(v, 1)), A.t = "n".
                    cell.V = DateToNumber(ParseDateString(cell.V as string));
                    cell.T = "n";
                }
                else
                {
                    cell.V = new JsDate(ParseDateString(cell.V as string));
                }

                break;
            case "e":
                cell.W = cell.V as string;
                cell.V = cell.W is not null && ErrorCodes.TryGetValue(cell.W, out var code) ? code : null;
                if (raw)
                {
                    sheet.Fault(address, string.IsNullOrWhiteSpace(cell.W) ? "#lỗi" : cell.W);
                }

                break;
        }

        if (raw)
        {
            // sheet_to_json với raw: true chỉ đọc giá trị: chữ định dạng (w) không dùng tới, và không cellDates thì không
            // đổi ô số mang định dạng ngày.
            sheet.Set(address, cell);
            return;
        }

        object numFmt = 0.0;
        if (cellXfNumFmt is not null && scan.Style is { } styleText && IsArrayIndex(styleText, out var xf)
            && xf < cellXfNumFmt.Count && cellXfNumFmt[(int)xf] is { } id)
        {
            numFmt = id;
        }

        SafeFormat(cell, numFmt);
        var isDate = IsDateCell(cell, numFmt);
        // LECH-21: ô ngày có định dạng tháng-trước-ngày (14, m/d/yy, mm-dd-yy, m/d/yyyy h:mm…) đổi chữ sang dd/mm/yyyy
        // theo chính giá trị ngày (bỏ giờ), không sửa định dạng ngày-trước-tháng, ISO yyyy-mm-dd, General hay ô chữ.
        if (normalizeMonthFirstDates && (isDate || cell.T == "d") && cell.W is not null && numFmt is not 0.0)
        {
            var fmt = numFmt as string ?? FormatAt(numFmt);
            if (fmt is not null)
            {
                var serial = isDate ? (double)cell.V! : DateToNumber(((JsDate)cell.V!).Ms);
                // LECH-26: mốc 1904 chỉ áp dụng cho ô số. Ô ISO đã mang ngày lịch.
                if (IsMonthFirst(fmt, serial) && Ssf.Ssf.FormatDdMmYyyy(serial, isDate && date1904) is { } dmy)
                {
                    cell.W = dmy;
                }
            }
        }

        if (isDate)
        {
            cell.T = "d";
            cell.V = new JsDate(NumberToDate((double)cell.V!));
        }

        sheet.Set(address, cell);
    }

    private static readonly Regex Xlfn = JsRegex.Create(@"_xlfn\.");

    // Yr(lt(f)) rồi bỏ "_xlfn." (Nh); việc dời tham chiếu của công thức dùng chung không đổi độ rỗng.
    private static string FormulaText(string raw) => Xlfn.Replace(Unescape(Utf8Read(raw)).Replace("\r\n", "\n", StringComparison.Ordinal), "");

    private static readonly Regex FormulaRef = JsRegex.Create(
        @"(^|[^._A-Z0-9])([$]?)([A-Z]{1,2}|[A-W][A-Z]{2}|X[A-E][A-Z]|XF[A-D])([$]?)(10[0-3]\d{4}|104[0-7]\d{3}|1048[0-4]\d{2}|10485[0-6]\d|104857[0-6]|[1-9]\d{0,5})(?![_.\(A-Za-z0-9])");

    // Rh/Oh (dời công thức dùng chung sang ô khác): chỉ giữ chỗ có thể ném lỗi, cột tương đối bị dời sang trái cột A.
    private static void CheckShift(string formula, string master, string target)
    {
        var from = Address.DecodeCell(master.Contains(':') ? master[..master.IndexOf(':')] : master);
        var to = Address.DecodeCell(target);
        var dc = to.C - from.C;
        foreach (Match m in FormulaRef.Matches(formula))
        {
            if (m.Groups[2].Value == "$")
            {
                continue;
            }

            double c = 0;
            foreach (var ch in m.Groups[3].Value)
            {
                c = (26 * c) + ch - 64;
            }

            _ = Address.EncodeCol(c - 1 + dc);
        }
    }

    // gr(s, 1): new Date(s) rồi cộng getTimezoneOffset.
    private static double ParseDateString(string? s)
    {
        var t = s is null ? double.NaN : JsDateParser.Parse(s);
        return JsLocalTime.TimeClip(t + (JsLocalTime.TimezoneOffset(t) * 60000));
    }

    // hr (numdate)
    internal static double NumberToDate(double v)
    {
        var r = JsLocalTime.TimeClip((v * JsLocalTime.MsPerDay) + LocalBase);
        var tzo = JsLocalTime.TimezoneOffset(r);
        if (tzo != NowOffset)
        {
            r = JsLocalTime.TimeClip(r + ((tzo - NowOffset) * 60000));
        }

        return r;
    }

    // fr (datenum) không có date1904.
    internal static double DateToNumber(double t)
    {
        var a = BaseDate + ((JsLocalTime.TimezoneOffset(t) - BaseOffset) * 60000);
        return (t - a) / JsLocalTime.MsPerDay;
    }

    private static bool IsArrayIndex(string s, out double index)
    {
        index = 0;
        if (s.Length == 0 || s.Length > 10 || (s.Length > 1 && s[0] == '0'))
        {
            return false;
        }

        foreach (var ch in s)
        {
            if (ch is < '0' or > '9')
            {
                return false;
            }

            index = (index * 10) + (ch - '0');
        }

        return index < 4294967295;
    }

    // Mã định dạng là số nguyên nhỏ ở hầu hết mọi ô: dùng sẵn chuỗi thay vì đổi số thành chuỗi ở mỗi ô.
    private static readonly string[] SmallKeys = [.. Enumerable.Range(0, 1024).Select(i => JsNumber.ToString(i))];

    private static string Key(object id) => id switch
    {
        double d when d >= 0 && d < SmallKeys.Length && d == Math.Floor(d) => SmallKeys[(int)d],
        double d => JsNumber.ToString(d),
        _ => (string)id,
    };

    // Ssf.Format là hàm thuần của (chuỗi định dạng, giá trị, date1904); ô ngày, ô số cùng định dạng lặp lại rất nhiều nên
    // giữ kết quả theo cặp (định dạng, bit của số). Có giới hạn để cột số toàn giá trị khác nhau không làm phình bộ nhớ.
    private readonly Dictionary<(string Fmt, long Bits), string> formatted = [];
    private readonly Dictionary<string, bool> dateFormats = new(StringComparer.Ordinal);
    private readonly Dictionary<string, bool> monthFirstSections = new(StringComparer.Ordinal);
    private const int FormattedLimit = 200_000;

    // LECH-21: bộ đệm nhận diện phân đoạn định dạng ngày tháng-trước-ngày theo chuỗi phân đoạn đã chọn.
    private bool IsMonthFirst(string fmt, double serial)
    {
        var section = !fmt.Contains(';') && !fmt.Contains('@') ? fmt : Ssf.Ssf.ResolveSection(fmt, serial);
        if (section is null)
        {
            return false;
        }

        if (!monthFirstSections.TryGetValue(section, out var result))
        {
            result = Ssf.Ssf.IsMonthFirstDateSection(section);
            monthFirstSections[section] = result;
        }

        return result;
    }

    private string SsfFormat(string fmt, object? value)
    {
        if (value is not double d)
        {
            return Ssf.Ssf.Format(fmt, value, date1904);
        }

        var key = (fmt, BitConverter.DoubleToInt64Bits(d));
        if (formatted.TryGetValue(key, out var text))
        {
            return text;
        }

        text = Ssf.Ssf.Format(fmt, value, date1904);
        if (formatted.Count < FormattedLimit)
        {
            formatted[key] = text;
        }

        return text;
    }

    private string? FormatAt(object id) => formats.GetValueOrDefault(Key(id));

    // Be với mã định dạng (số) hoặc chuỗi định dạng.
    private string Format(object id, object? value)
    {
        if (id is string fmt)
        {
            return SsfFormat(fmt, value);
        }

        var d = (double)id;
        var a = FormatAt(id);
        if (a is null && d == Math.Floor(d) && d is >= int.MinValue and <= int.MaxValue
            && Ssf.Ssf.DefaultMapOf((int)d) is { } alt)
        {
            a = formats.GetValueOrDefault(JsNumber.ToString(alt));
        }

        if (a is null && d == Math.Floor(d) && d is >= int.MinValue and <= int.MaxValue)
        {
            a = Ssf.Ssf.DefaultStringOf((int)d);
        }

        return SsfFormat(a ?? "General", value);
    }

    // We (SSF_load): mã số được gán thẳng; mã không phải số tìm ô trống hoặc ô cùng định dạng trong 0..391.
    private void LoadFormat(string fmt, object id)
    {
        if (id is double d)
        {
            formats[JsNumber.ToString(d)] = fmt;
            return;
        }

        // Mã không phải số chỉ có thể là "" (numFmtId="" không qua parseInt): +"" || -1 là -1.
        var r = -1.0;
        for (var t = 0; t < 392; ++t)
        {
            var existing = formats.GetValueOrDefault(JsNumber.ToString(t));
            if (existing is null)
            {
                if (r < 0)
                {
                    r = t;
                }

                continue;
            }

            if (existing == fmt)
            {
                r = t;
                break;
            }
        }

        if (r < 0)
        {
            r = 391;
        }

        formats[JsNumber.ToString(r)] = fmt;
    }

    // Pd (safe_format) với cellText mặc định; lỗi bị nuốt, w giữ undefined.
    private void SafeFormat(XCell cell, object numFmt)
    {
        if (cell.T == "z")
        {
            return;
        }

        try
        {
            if (FormatAt(numFmt) is null)
            {
                var implicitFmt = numFmt is double d && d == Math.Floor(d) && d is >= 0 and <= int.MaxValue
                    ? Ssf.Ssf.Implicit.GetValueOrDefault((int)d)
                    : null;
                LoadFormat(implicitFmt ?? "General", numFmt);
            }

            if (cell.T == "e")
            {
                cell.W ??= cell.V is double code && ErrorTexts.TryGetValue(code, out var text) ? text : null;
            }
            else if (numFmt is 0.0)
            {
                switch (cell.T)
                {
                    case "n":
                        var n = (double)cell.V!;
                        cell.W = JsNumber.IsInt32(n) ? JsNumber.ToString(n) : Ssf.Ssf.GeneralNum(n);
                        break;
                    case "d":
                        var f = DateToNumber(((JsDate)cell.V!).Ms);
                        cell.W = JsNumber.IsInt32(f) ? JsNumber.ToString(f) : Ssf.Ssf.GeneralNum(f);
                        break;
                    default:
                        if (cell.V is null)
                        {
                            return;
                        }

                        cell.W = Ssf.Ssf.General(cell.V, date1904);
                        break;
                }
            }
            else if (cell.T == "d")
            {
                cell.W = Format(numFmt, DateToNumber(((JsDate)cell.V!).Ms));
            }
            else
            {
                cell.W = Format(numFmt, cell.V);
            }
        }
        catch (Exception)
        {
            // Pd nuốt lỗi định dạng.
        }
    }

    // Sau Pd: cellDates và có cellXfs, ô số mang định dạng ngày thành Date. Fe(undefined) ném lỗi (mã định dạng rỗng).
    private bool IsDateCell(XCell cell, object numFmt)
    {
        if (cellXfNumFmt is null || cell.T != "n")
        {
            return false;
        }

        var fmt = FormatAt(numFmt)
            ?? throw new SpreadsheetReadException("TypeError: Cannot read properties of undefined (reading 'length')");
        if (!dateFormats.TryGetValue(fmt, out var isDate))
        {
            isDate = Ssf.Ssf.IsDate(fmt);
            dateFormats[fmt] = isDate;
        }

        return isDate;
    }

    /// <summary>Fa (format_cell khi chưa có w): Be(14 hoặc 0, giá trị) với bảng X của lần đọc.</summary>
    internal static string? FormatFallback(XSheet sheet, XCell cell, object? r)
    {
        var isDate = cell.T == "d" && r is JsDate;
        try
        {
            if (isDate)
            {
                var fmt = sheet.Formats.GetValueOrDefault("14") ?? "m/d/yy";
                return Ssf.Ssf.Format(fmt, DateToNumber(((JsDate)r!).Ms), date1904: false);
            }

            return Ssf.Ssf.Format(sheet.Formats.GetValueOrDefault("0") ?? "General", r, date1904: false);
        }
        catch (Exception)
        {
            return r switch
            {
                null => "undefined",
                double d => JsNumber.ToString(d),
                bool b => b ? "true" : "false",
                JsDate jd => DateString(jd.Ms),
                _ => r.ToString(),
            };
        }
    }

    private static readonly string[] WeekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    private static readonly string[] Months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    /// <summary>String(date) của V8 với TZ=Asia/Ho_Chi_Minh.</summary>
    internal static string DateString(double ms)
    {
        if (double.IsNaN(ms))
        {
            return "Invalid Date";
        }

        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(ms));
        var year = f.Year < 0 ? "-" + Math.Abs(f.Year).ToString("0000", CultureInfo.InvariantCulture) : f.Year.ToString("0000", CultureInfo.InvariantCulture);
        var off = (int)Math.Truncate(JsLocalTime.OffsetMinutes(ms));
        var sign = off < 0 ? "-" : "+";
        off = Math.Abs(off);
        return string.Create(CultureInfo.InvariantCulture,
            $"{WeekDays[f.WeekDay]} {Months[f.Month]} {f.Day:00} {year} {f.Hour:00}:{f.Minute:00}:{f.Second:00} GMT{sign}{off / 60:00}{off % 60:00} (Indochina Time)");
    }
}
