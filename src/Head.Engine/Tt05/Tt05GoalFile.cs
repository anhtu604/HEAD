using System.Globalization;
using Head.Domain.Tables;
using Head.Engine.Text;
using Head.Engine.Tiers;

namespace Head.Engine.Tt05;

/// <summary>Một chỉ tiêu được giao trong năm.</summary>
/// <param name="Province">Mã tỉnh hiện nay.</param>
/// <param name="Row">Dòng 1–11 của <see cref="Tt05Goals.Names"/>.</param>
/// <param name="Date">Ngày nhập, yyyy-MM-dd.</param>
public sealed record Tt05Target(string Province, int Year, int Row, double Value, string Date);

/// <summary>Loại số trong màn Chỉ tiêu và số ước tính, theo thứ tự trang của tệp Excel.</summary>
public enum Tt05GoalKind
{
    Target,
    Plhiv,
    Group,
}

/// <param name="Cell">Địa chỉ ô chứa số, ví dụ "C5".</param>
/// <param name="Key">Dòng 1–11 với chỉ tiêu, mã nhóm với số ước tính nhóm, rỗng với số người nhiễm.</param>
public sealed record Tt05GoalItem(Tt05GoalKind Kind, string Cell, int Year, string Key, double Value, string Source);

public sealed record Tt05GoalError(string Sheet, string Cell, string Message);

/// <summary>
/// Đọc tệp Excel chỉ tiêu năm và số ước tính (G13). Có lỗi nào thì không trả số nào, để không lưu một phần tệp. Ô trống là chưa có
/// số, không phải lệnh xóa.
/// </summary>
public static class Tt05GoalFile
{
    public const int MinYear = 2000, MaxYear = 2100;
    public const string ProvinceLabel = "Tỉnh:";
    public static IReadOnlyList<string> Sheets { get; } = ["Chỉ tiêu năm", "Số người nhiễm ước tính", "Số ước tính 4 nhóm nguy cơ"];
    public static IReadOnlyList<string> Headers { get; } = ["STT", "Năm", "Năm"];

    public static (IReadOnlyList<Tt05GoalItem> Items, IReadOnlyList<Tt05GoalError> Errors) Read(RawWorkbook book, string province)
    {
        var items = new List<Tt05GoalItem>();
        var errors = new List<Tt05GoalError>();
        for (var i = 0; i < Sheets.Count; i++)
        {
            if (book.Sheet(Sheets[i]) is not { Range: { } range } sheet) errors.Add(new(Sheets[i], "", "Không có trang này. Dùng tệp mẫu của HEAD."));
            else new Reader((Tt05GoalKind)i, Sheets[i], sheet, range, items, errors).Run(province);
        }

        if (errors.Count == 0 && items.Count == 0) errors.Add(new("", "", "Tệp chưa có số nào."));
        return (errors.Count > 0 ? [] : items, errors);
    }

    /// <summary>Tệp số người nhiễm ước tính của Viện và Trung ương: một trang, mỗi tỉnh một dòng.</summary>
    public const string RegionSheet = "Số ước tính theo tỉnh";
    public static IReadOnlyList<string> RegionHeaders { get; } = ["Tỉnh, thành phố", "Năm", "Số ước tính", "Nguồn"];

    /// <param name="provinces">Các tỉnh hiện nay của địa bàn. Tệp có tỉnh ngoài danh sách này thì báo lỗi ở ô đó.</param>
    public static (IReadOnlyList<Tt05GoalItem> Items, IReadOnlyList<Tt05GoalError> Errors) ReadRegion(RawWorkbook book, IReadOnlyList<string> provinces, string area)
    {
        var items = new List<Tt05GoalItem>();
        var errors = new List<Tt05GoalError>();
        if (book.Sheet(RegionSheet) is not { Range: { } range } sheet) errors.Add(new(RegionSheet, "", "Không có trang này. Dùng tệp mẫu của HEAD."));
        else new Reader(Tt05GoalKind.Plhiv, RegionSheet, sheet, range, items, errors).RunRegion(provinces, area);
        if (errors.Count == 0 && items.Count == 0) errors.Add(new("", "", "Tệp chưa có số nào."));
        return (errors.Count > 0 ? [] : items, errors);
    }

    private sealed class Reader(Tt05GoalKind kind, string title, RawSheet sheet, SheetRange range, List<Tt05GoalItem> items, List<Tt05GoalError> errors)
    {
        private readonly HashSet<(int, string)> seen = [];

        private static string Address(int row, int col)
        {
            var name = "";
            for (var c = col + 1; c > 0; c = (c - 1) / 26) name = (char)('A' + (c - 1) % 26) + name;
            return name + (row + 1).ToString(CultureInfo.InvariantCulture);
        }

        private void Wrong(int row, int col, string message) => errors.Add(new(title, Address(row, col), message));

        private string Text(int row, int col) => sheet.Cell(row, col) switch
        {
            string s => string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)),
            double d => d.ToString("R", CultureInfo.InvariantCulture),
            null => "",
            bool b => b ? "TRUE" : "FALSE",
            _ => "#",
        };

        public void Run(string province)
        {
            var header = Enumerable.Range(0, Math.Min(range.EndRow + 1, 20)).FirstOrDefault(r => Same(Text(r, 0), Headers[(int)kind]), -1);
            if (header < 0)
            {
                Wrong(0, 0, $"Không thấy dòng tiêu đề bắt đầu bằng \"{Headers[(int)kind]}\". Dùng tệp mẫu của HEAD.");
                return;
            }

            // Tệp của tỉnh khác không được ghi vào tỉnh đang dùng.
            var named = Enumerable.Range(0, header).FirstOrDefault(r => Text(r, 0).StartsWith(ProvinceLabel, StringComparison.OrdinalIgnoreCase), -1);
            var name = named < 0 ? "" : Text(named, 0)[ProvinceLabel.Length..].Trim();
            if (Tt05Units.CurrentProvince(name)?.Code != Tt05Units.CurrentProvince(province)!.Code)
            {
                Wrong(Math.Max(named, 0), 0, name.Length == 0 ? $"Thiếu dòng \"{ProvinceLabel} {province}\"." : $"Tệp ghi tỉnh {name}, HEAD đang dùng cho {province}.");
                return;
            }

            if (kind == Tt05GoalKind.Target) Targets(header);
            else Estimates(header);
        }

        private void Targets(int header)
        {
            var years = new List<(int Col, int Year)>();
            for (var c = 2; c <= range.EndCol; c++)
            {
                if (Text(header, c).Length == 0)
                {
                    for (var r = header + 1; r <= range.EndRow; r++)
                        if (Text(r, c).Length > 0) Wrong(r, c, "Cột này chưa ghi năm ở dòng tiêu đề.");
                    continue;
                }

                if (Year(header, c) is not { } y) continue;
                if (years.Any(x => x.Year == y)) Wrong(header, c, $"Năm {y} có hai cột.");
                else years.Add((c, y));
            }

            var rows = new HashSet<int>();
            for (var r = header + 1; r <= range.EndRow; r++)
            {
                if (Enumerable.Range(0, range.EndCol + 1).All(c => Text(r, c).Length == 0)) continue;
                if (!int.TryParse(Text(r, 0), NumberStyles.None, CultureInfo.InvariantCulture, out var stt) || stt < 1 || stt > Tt05Goals.Names.Count)
                {
                    Wrong(r, 0, $"STT phải từ 1 đến {Tt05Goals.Names.Count}.");
                    continue;
                }

                if (!Same(Text(r, 1), Tt05Goals.Names[stt - 1])) Wrong(r, 1, $"Dòng {stt} phải là \"{Tt05Goals.Names[stt - 1]}\".");
                if (!rows.Add(stt)) Wrong(r, 0, $"STT {stt} bị lặp.");
                foreach (var (c, year) in years)
                    if (Number(r, c) is { } n) items.Add(new(kind, Address(r, c), year, stt.ToString(CultureInfo.InvariantCulture), n, ""));
            }
        }

        private void Estimates(int header)
        {
            var group = kind == Tt05GoalKind.Group;
            var (number, note) = group ? (2, 3) : (1, 2);
            for (var r = header + 1; r <= range.EndRow; r++)
            {
                if (Enumerable.Range(0, note + 1).All(c => Text(r, c).Length == 0)) continue;
                // Dòng mẫu đã điền sẵn năm và nhóm nhưng chưa có số thì bỏ qua.
                var source = Text(r, note);
                if (Text(r, number).Length == 0)
                {
                    if (source.Length > 0) Wrong(r, number, Tt05Estimates.SourceOnly + ".");
                    continue;
                }

                var year = Year(r, 0);
                var key = "";
                if (group)
                {
                    var g = Tt05Estimates.Groups.FirstOrDefault(g => Same(Text(r, 1), g.Name) || Same(Text(r, 1), g.Id));
                    if (g.Id is null) Wrong(r, 1, "Nhóm phải là một trong: " + string.Join(", ", Tt05Estimates.Groups.Select(x => x.Name)) + ".");
                    else key = g.Id;
                }

                if (source.Length > Tt05Estimates.MaxSource) Wrong(r, note, $"Nguồn dài quá {Tt05Estimates.MaxSource} ký tự.");
                var value = Number(r, number);
                if (year is not { } y || value is not { } n || group && key.Length == 0) continue;
                if (!seen.Add((y, key))) Wrong(r, 0, $"Năm {y}{(group ? " của nhóm này" : "")} bị lặp.");
                else items.Add(new(kind, Address(r, number), y, key, n, source));
            }
        }

        public void RunRegion(IReadOnlyList<string> provinces, string area)
        {
            var header = Enumerable.Range(0, Math.Min(range.EndRow + 1, 20)).FirstOrDefault(r => Enumerable.Range(0, RegionHeaders.Count).All(c => Same(Text(r, c), RegionHeaders[c])), -1);
            if (header < 0)
            {
                Wrong(0, 0, $"Không thấy dòng tiêu đề \"{string.Join("\", \"", RegionHeaders)}\". Dùng tệp mẫu của HEAD.");
                return;
            }

            for (var r = header + 1; r <= range.EndRow; r++)
            {
                if (Enumerable.Range(0, RegionHeaders.Count).All(c => Text(r, c).Length == 0)) continue;
                var source = Text(r, 3);
                // Dòng mẫu đã điền sẵn tên tỉnh và năm nhưng chưa có số thì bỏ qua.
                if (Text(r, 2).Length == 0)
                {
                    if (source.Length > 0) Wrong(r, 2, Tt05Estimates.SourceOnly + ".");
                    continue;
                }

                var province = Province(r, provinces, area);
                var year = Year(r, 1);
                var value = Number(r, 2);
                if (source.Length > Tt05Estimates.MaxSource) Wrong(r, 3, $"Nguồn dài quá {Tt05Estimates.MaxSource} ký tự.");
                if (province is null || year is not { } y || value is not { } n) continue;
                if (!seen.Add((y, province))) Wrong(r, 0, $"{province} năm {y} bị lặp.");
                else items.Add(new(kind, Address(r, 2), y, province, n, source));
            }
        }

        /// <summary>Chỉ nhận tên tỉnh hiện nay. Tên tỉnh trước sáp nhập chỉ là một phần của tỉnh mới nên không dùng được.</summary>
        private string? Province(int row, IReadOnlyList<string> provinces, string area)
        {
            var text = Text(row, 0);
            if (text.Length == 0) Wrong(row, 0, "Chưa ghi tên tỉnh.");
            else if (Tt05Units.CurrentProvince(text) is not { } p) Wrong(row, 0, $"Không có tỉnh \"{text}\" trong danh mục.");
            else if (PlhivArea.Whole(text) is null) Wrong(row, 0, $"\"{text}\" nay là một phần của {TierScope.ProvinceShortName(p.Name)}. Nhập số của cả tỉnh hiện nay.");
            else if (provinces.FirstOrDefault(x => Tt05Units.CurrentProvince(x)?.Code == p.Code) is { } own) return own;
            else Wrong(row, 0, $"{TierScope.ProvinceShortName(p.Name)} không thuộc {area}.");
            return null;
        }

        private int? Year(int row, int col)
        {
            var text = Text(row, col);
            if (text.StartsWith("Năm ", StringComparison.OrdinalIgnoreCase)) text = text[4..];
            if (int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out var y) && y is >= MinYear and <= MaxYear) return y;
            Wrong(row, col, $"Năm phải từ {MinYear} đến {MaxYear}.");
            return null;
        }

        private double? Number(int row, int col)
        {
            var cell = sheet.Cell(row, col);
            if (cell is double d ? d > 0 && Math.Floor(d) == d && d < 1e12 : cell is null) return cell as double?;
            if (cell is string s && Tt05Estimates.TryRead(s, out var n)) return n;
            Wrong(row, col, Tt05Estimates.NotANumber);
            return null;
        }

        private static bool Same(string a, string b) => TextNormalizer.HeaderKey(a) == TextNormalizer.HeaderKey(b);
    }
}
