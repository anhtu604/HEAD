using System.Globalization;
using System.Text.RegularExpressions;
using Head.Domain.Tables;

namespace Head.Engine.Tt05;

/// <summary>Tệp không phải tệp "Xuất theo biểu" của TT05 (không biểu nào khớp mẫu).</summary>
public sealed class Tt05ParseException(string message) : Exception(message);

/// <summary>
/// Đọc tệp "Xuất theo biểu" của HIV-INFO (TT05) từ bảng tính đã đọc thô (<see cref="RawWorkbook"/>). Mỗi biểu được nhận theo
/// tiêu đề: thử sheet trùng tên trước, không khớp thì tìm sheet khác có đủ cột của mẫu (tệp xã đánh số lùi hai biểu cuối). Cột số liệu được nhận theo đường dẫn tiêu đề của <see cref="Tt05Catalog"/>. Biểu thiếu cột của mẫu thì không đọc
/// (S-01). Tiêu đề từ dòng 3 đến trước dòng số liệu đầu tiên (thường là dòng 8; có tệp chỉ đến dòng 7): dòng số liệu đầu tiên là
/// dòng có số ở cột A hoặc ở một cột số liệu. Từ đó: dòng có cột A trống là dòng nhãn kỳ (cột B là nhãn; tệp không có nhãn thì
/// cột B trống nhưng vẫn có số tổng), dòng có cột A là dòng đơn vị. Ô trống (kể cả chuỗi rỗng hay chỉ có khoảng trắng) là null,
/// không phải 0. Giá trị lưu sẵn của dòng nhãn kỳ (công thức SUM) không dùng làm số tổng.
/// </summary>
public static partial class Tt05Parser
{
    public static Tt05Workbook Parse(RawWorkbook workbook) => Parse(workbook, Tt05Catalog.Default);

    /// <summary>Đọc tệp; <paramref name="fileName"/> dùng để lấy kỳ cho khối không có nhãn kỳ (NT-05).</summary>
    public static Tt05Workbook Parse(RawWorkbook workbook, string? fileName) => Parse(workbook, Tt05Catalog.Default, fileName);

    public static Tt05Workbook Parse(RawWorkbook workbook, Tt05Catalog catalog, string? fileName = null)
    {
        var fallback = Tt05Period.FromFileName(fileName)?.Label;
        var sheets = Tt05Communes.Mark(ParseSheets(workbook, catalog, fallback));
        if (sheets.All(s => s.Status != Tt05SheetStatus.Ok))
        {
            if (Tt05AnnualParser.Recognizes(workbook))
            {
                throw new Tt05ParseException("Đây là báo cáo năm Thông tư 05. Nạp tệp ở mục Báo cáo năm Thông tư 05.");
            }

            throw new Tt05ParseException(
                "Không nhận ra tệp TT05. Cần tệp \"Xuất theo biểu\" (Bảng 1 đến Bảng 9) xuất từ HIV-INFO; tệp \"Xuất tổng hợp\" không dùng được.");
        }

        // Đủ 9 biểu nhưng là số cộng sẵn nhiều quý: nhận vào thì một quý thành số của cả năm.
        var labels = sheets.SelectMany(s => s.Blocks).Select(b => b.Label).Distinct(StringComparer.Ordinal).ToList();
        if (!labels.Any(l => Tt05Period.Parse(l) is not null) && labels.Select(l => Cumulative().Match(l)).FirstOrDefault(m => m.Success) is { } span)
        {
            throw new Tt05ParseException(span.Groups[1].Value is "6" or "9"
                ? $"Tệp số liệu {span.Groups[1].Value} tháng, HEAD tự cộng từ các quý. Cần tệp của từng quý."
                : "Tệp số liệu cả năm, HEAD tự cộng từ 4 quý. Cần tệp của từng quý.");
        }

        return new Tt05Workbook(sheets);
    }

    [GeneratedRegex(@"^(?:(\d{1,2}) tháng|cả năm|năm)\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Cumulative();

    private static List<Tt05Sheet> ParseSheets(RawWorkbook workbook, Tt05Catalog catalog, string? fallback)
    {
        var sheets = catalog.Sheets.Select(spec => ParseSheet(workbook.Sheet(spec.Name), spec, fallback)).ToList();
        var used = sheets.Where(s => s.Status == Tt05SheetStatus.Ok).Select(s => s.Name).ToHashSet(StringComparer.Ordinal);
        for (var i = 0; i < sheets.Count; i++)
        {
            if (sheets[i].Status == Tt05SheetStatus.Ok) continue;
            foreach (var name in workbook.SheetNames.Where(n => !used.Contains(n)))
            {
                var found = ParseSheet(workbook.Sheet(name), catalog.Sheets[i], fallback);
                if (found.Status != Tt05SheetStatus.Ok) continue;
                sheets[i] = found with { FileName = name };
                used.Add(name);
                break;
            }
        }

        // Sheet trùng tên biểu này đã nhận là biểu khác theo tiêu đề: tệp không có biểu này, không phải sai tiêu đề.
        return [.. sheets.Select(s => s.Status == Tt05SheetStatus.Mismatch && used.Contains(s.Name)
            ? new Tt05Sheet(s.Name, Tt05SheetStatus.Missing, [], [], [])
            : s)];
    }

    private static Tt05Sheet ParseSheet(RawSheet? raw, Tt05SheetSpec spec, string? fallbackLabel)
    {
        if (raw?.Range is not { } range)
        {
            return new Tt05Sheet(spec.Name, Tt05SheetStatus.Missing, [], [], []);
        }

        var cols = range.EndCol + 1;
        var merges = raw.Merges.Select(m => (m.StartRow + 1, m.StartCol + 1, m.EndRow + 1, m.EndCol + 1));
        var firstData = FirstDataRow(raw, range);
        var paths = Tt05Catalog.HeaderPaths(cols, (r, c) => TextOf(raw.Cell(r - 1, c - 1)), merges, Math.Min(firstData - 1, Tt05Catalog.LastHeaderRow));

        // Cột mẫu → cột tệp: cột đầu tiên chưa dùng có cùng đường dẫn tiêu đề.
        var fileCol = new int[spec.Cols + 1];
        var used = new bool[cols + 1];
        var missing = new List<string>();
        foreach (var column in spec.Columns)
        {
            var found = 0;
            for (var k = Tt05Catalog.FirstValueCol; k <= cols; k++)
            {
                if (!used[k] && paths[k] == column.Path)
                {
                    found = k;
                    break;
                }
            }

            if (found == 0)
            {
                missing.Add(column.Path);
            }
            else
            {
                used[found] = true;
                fileCol[column.Col] = found;
            }
        }

        if (missing.Count > 0)
        {
            return new Tt05Sheet(spec.Name, Tt05SheetStatus.Mismatch, missing, fileCol, []);
        }

        var blocks = new List<Tt05Block>();
        List<Tt05Row>? rows = null;
        List<Tt05LooseRow>? loose = null;
        (string Label, int Row, double?[] Header)? open = null;
        for (var r = firstData - 1; r <= range.EndRow; r++)
        {
            var a = raw.Cell(r, 0);
            var b = raw.Cell(r, 1);
            var aBlank = IsBlank(a);
            // Dòng tổng không nhãn đầu tiên có thể chỉ gồm công thức lỗi hoặc chưa lưu kết quả; vẫn là đầu của khối.
            if (aBlank && IsBlank(b) && !HasNumber(raw, r, range.EndCol) && !(rows is null && HasFault(raw, r, range.EndCol)))
            {
                continue;
            }

            if (aBlank)
            {
                Close();
                var header = new double?[spec.Cols + 1];
                for (var c = Tt05Catalog.FirstValueCol; c <= spec.Cols; c++)
                {
                    header[c] = raw.Cell(r, fileCol[c] - 1) is double d ? d : null;
                }

                open = (TextOf(b) ?? "", r + 1, header);
                rows = [];
                continue;
            }

            if (rows is null)
            {
                // Dòng đơn vị trước nhãn kỳ đầu tiên: không thuộc kỳ nào. Dòng mẫu chỉ có số thứ tự thì không phải là báo cáo.
                if (!IsBlank(b) || Enumerable.Range(Tt05Catalog.FirstValueCol - 1, range.EndCol - 1).Any(c => !IsBlank(raw.Cell(r, c)) || raw.Fault(r, c) is not null))
                    (loose ??= []).Add(new(TextOf(b) ?? "", r + 1));
                continue;
            }

            var numbers = new double?[spec.Cols + 1];
            Dictionary<int, string>? texts = null;
            for (var c = Tt05Catalog.FirstValueCol; c <= spec.Cols; c++)
            {
                if (raw.Fault(r, fileCol[c] - 1) is { } fault)
                {
                    (texts ??= [])[c] = fault;
                    continue;
                }

                switch (raw.Cell(r, fileCol[c] - 1))
                {
                    case double d:
                        numbers[c] = d;
                        break;
                    case string s when s.Trim().Length == 0:
                    case null:
                        break;
                    case var other:
                        (texts ??= [])[c] = Display(other);
                        break;
                }
            }

            rows.Add(new Tt05Row(TextOf(b) ?? "", r + 1, a is double stt ? stt : null, numbers, texts));
        }

        Close();

        // Tệp không có nhãn kỳ: chỉ lấy kỳ từ tên tệp khi biểu có đúng một khối không nhãn.
        if (fallbackLabel is not null && blocks.Count(x => x.Label.Length == 0) == 1)
        {
            blocks = blocks.Select(x => x.Label.Length == 0 ? x with { Label = fallbackLabel, LabelFromFileName = true } : x).ToList();
        }

        return new Tt05Sheet(spec.Name, Tt05SheetStatus.Ok, [], fileCol, blocks) { Loose = loose };

        void Close()
        {
            if (open is { } o && rows is not null)
            {
                blocks.Add(new Tt05Block(o.Label, o.Row, o.Header, rows));
            }
        }
    }

    /// <summary>
    /// Dòng số liệu đầu tiên (từ 1): dòng đầu tiên sau dòng 3 có số ở cột A hoặc ở cột thứ 3 trở đi. Không có thì dòng 9 như mẫu.
    /// </summary>
    private static int FirstDataRow(RawSheet raw, SheetRange range)
    {
        for (var r = Tt05Catalog.FirstHeaderRow; r <= Math.Min(range.EndRow, Tt05Catalog.FirstDataRow - 1); r++)
        {
            if (raw.Cell(r, 0) is double || HasNumber(raw, r, range.EndCol))
            {
                return r + 1;
            }
        }

        return Tt05Catalog.FirstDataRow;
    }

    private static bool HasNumber(RawSheet raw, int r, int endCol)
    {
        for (var c = Tt05Catalog.FirstValueCol - 1; c <= endCol; c++)
        {
            if (raw.Cell(r, c) is double)
            {
                return true;
            }
        }

        return false;
    }

    private static bool HasFault(RawSheet raw, int r, int endCol) =>
        Enumerable.Range(Tt05Catalog.FirstValueCol - 1, endCol - 1).Any(c => raw.Fault(r, c) is not null);

    private static bool IsBlank(object? v) => v is null || (v is string s && s.Trim().Length == 0);

    private static string? TextOf(object? v) => v switch
    {
        null => null,
        string s => Tt05Catalog.Normalize(s),
        double d => d.ToString(CultureInfo.InvariantCulture),
        _ => Display(v),
    };

    private static string Display(object v) => v switch
    {
        string s => s.Trim(),
        bool b => b ? "TRUE" : "FALSE",
        JsNull => "#NULL!",
        BadCell => "#lỗi",
        _ => Convert.ToString(v, CultureInfo.InvariantCulture) ?? "",
    };
}
