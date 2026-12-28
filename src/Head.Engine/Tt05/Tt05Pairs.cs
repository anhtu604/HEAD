using System.Globalization;

namespace Head.Engine.Tt05;

/// <summary>
/// Một ô góp vào phép so. <see cref="Sheet"/> là tên sheet trong tệp gốc, <see cref="Address"/> là ô trong tệp gốc (đã tính lệch cột).
/// <see cref="Sign"/> -1 khi ô bị trừ. <see cref="File"/> chỉ có khi ô thuộc tệp khác tệp đang kiểm.
/// </summary>
public sealed record Tt05Cell(string Sheet, string Address, string Period, string Name, string Unit, double? Value, int Sign = 1)
{
    public string? File { get; init; }

    /// <summary>Chữ trong ô khi ô không phải số.</summary>
    public string? Text { get; init; }
}

/// <summary>
/// Một phép so không đạt: hai số, dấu so, điều kiện đúng bằng tiếng Việt và các ô của hai vế. Hai số có ngay; danh sách ô và câu chữ chỉ
/// dựng khi có nơi cần, vì một phép cộng của tệp toàn quốc có thể gồm hàng nghìn ô.
/// </summary>
public sealed class Tt05Pair
{
    private readonly Lazy<(IReadOnlyList<Tt05Cell> Left, IReadOnlyList<Tt05Cell> Right)> cells;

    internal Tt05Pair(string op, double? left, double? right, string must, Func<(IReadOnlyList<Tt05Cell>, IReadOnlyList<Tt05Cell>)> read)
    {
        (Op, Left, Right, Must) = (op, left, right, must);
        cells = new(read);
    }

    /// <summary>Dấu giữa hai số đúng như trong tệp: ≠, &gt;, &lt; hoặc ≥.</summary>
    public string Op { get; }

    /// <summary>Hai số đem so. Null khi ô trống hoặc là chữ.</summary>
    public double? Left { get; }

    public double? Right { get; }

    /// <summary>Hai số là phần trăm (tỷ lệ và mức theo dõi); khi đó hai vế giữ các ô của tử số và mẫu số.</summary>
    public bool Percent { get; internal init; }

    /// <summary>Câu điều kiện đúng.</summary>
    public string Must { get; }

    /// <summary>Một câu nói lệch bao nhiêu.</summary>
    public string Say { get; internal init; } = "";

    /// <summary>Tên ngắn riêng của phép so này, null thì dùng tên ngắn của quy tắc.</summary>
    public string? Short { get; internal init; }

    /// <summary>Tên số bên phải khi vế phải không có ô (mức theo dõi, dân số) hoặc cần nói rõ hơn tên ô.</summary>
    public string? RightName { get; internal init; }

    public string? LeftName { get; internal init; }

    /// <summary>Nguồn của số không nằm trong tệp, ví dụ dân số.</summary>
    public string? Source { get; internal init; }

    public IReadOnlyList<Tt05Cell> LeftCells => cells.Value.Left;

    public IReadOnlyList<Tt05Cell> RightCells => cells.Value.Right;

    /// <summary>Tên của một vế: tên ô khi chỉ có một ô, còn lại là cộng bao nhiêu ô.</summary>
    public string Title(bool left)
    {
        if ((left ? LeftName : RightName) is { } own) return own;
        var (mine, other) = left ? (LeftCells, RightCells) : (RightCells, LeftCells);
        if (mine.Count == 1)
        {
            // Hai vế cùng một tên thì phân biệt bằng quý, tệp hoặc đơn vị.
            var c = mine[0];
            return other.All(o => o.Period == c.Period) ? c.Name : $"{c.Name}, {Quarter(c.Period)}";
        }

        return mine.Any(c => c.Sign < 0) ? $"Tính từ {mine.Count} ô" : $"Cộng {mine.Count} ô";
    }

    /// <summary>Số của một vế để hiện: phần trăm hoặc số; ô trống ghi "trống", ô chữ ghi "chữ".</summary>
    public string Shown(bool left)
    {
        if ((left ? Left : Right) is not { } n) return (left ? LeftCells : RightCells).Any(c => c.Text is not null) ? "chữ" : "trống";
        if (!Percent) return Number(n);
        // Tỷ lệ sát mức theo dõi: thêm chữ số cho tới khi hai số hiện khác nhau, để không thành "90% < 90%".
        var digits = 1;
        while (digits < 6 && Left != Right && Math.Round(Left!.Value, digits) == Math.Round(Right!.Value, digits)) digits++;
        return n.ToString("#,0." + new string('#', digits), Vietnamese) + "%";
    }

    /// <summary>Hai vế viết bằng địa chỉ ô, cho cột "Các ô liên quan" của Excel góp ý. Ô ở biểu, quý hoặc tệp khác thì ghi rõ.</summary>
    public string Formula(string sheet, string? period)
    {
        string Side(bool left)
        {
            var cells = left ? LeftCells : RightCells;
            if (cells.Count == 0) return Shown(left);
            string At(Tt05Cell c) => (c.Sheet == sheet ? "" : c.Sheet + "!") + c.Address
                + (string.Join(", ", new[] { c.Period == period ? null : Quarter(c.Period), c.File }.OfType<string>()) is { Length: > 0 } where ? $" ({where})" : "");
            return string.Concat(cells.Select((c, i) => (i == 0 ? c.Sign < 0 ? "-" : "" : c.Sign < 0 ? " - " : " + ") + At(c)));
        }

        return Percent ? $"({Side(true)}) / ({Side(false)}) = {Shown(true)}, mức {Shown(false)}"
            : $"{Side(true)} = {Shown(true)} {Op} {(RightCells.Count == 0 ? "" : Side(false) + " = ")}{Shown(false)}";
    }

    internal static string Quarter(string label) => Tt05Period.Parse(label) is { } p ? $"quý {p.Quarter}/{p.Year}" : label;

    private static readonly CultureInfo Vietnamese = new("vi-VN");

    /// <summary>Số cho người đọc: phân nhóm nghìn, không làm tròn số nguyên.</summary>
    public static string Number(double n) => n.ToString("#,0.##", Vietnamese);
}

/// <summary>Tên ngắn, dễ hiểu của từng cột trong chín biểu. Đường dẫn tiêu đề của mẫu quá dài để đọc trong khung chi tiết.</summary>
public static class Tt05ColumnNames
{
    private static readonly string[] Ages = ["dưới 15 tuổi", "nam dưới 15 tuổi", "nữ dưới 15 tuổi", "từ 15 tuổi", "nam từ 15 tuổi", "nữ từ 15 tuổi", "tổng"];
    private static readonly string[] Sexes = ["tổng", "nam", "nữ"];

    private static readonly Dictionary<string, string[]> Names = new(StringComparer.Ordinal)
    {
        ["Bảng 1"] = Cross(
            ["người sử dụng ma túy", "người bán dâm", "người quan hệ đồng giới", "người chuyển giới", "bạn tình, bạn chích", "đối tượng khác", "tổng"],
            ["Bơm kim tiêm", "Bao cao su", "Chất bôi trơn"], (group, service) => $"{service}, {group}"),
        ["Bảng 2"] = Cross(
            ["người sử dụng ma túy", "người bán dâm", "người quan hệ đồng giới", "người chuyển giới", "bạn tình, bạn chích", "phụ nữ mang thai", "trong thai kỳ",
             "khi chuyển dạ, đẻ", "bệnh nhân lao", "phạm nhân", "bệnh lây qua đường tình dục", "khám nghĩa vụ quân sự", "đối tượng khác", "trẻ dưới 15 tuổi", "mọi nhóm"],
            Cross(["Lượt xét nghiệm", "Lượt dương tính", "Người xét nghiệm", "Người dương tính"], Sexes, (measure, sex) => measure + "|" + sex),
            (group, measure) => $"{measure.Split('|')[0]}, {group}, {measure.Split('|')[1]}"),
        ["Bảng 3"] = Cross(
            ["Đang điều trị Methadone", "Điều trị trên 6 tháng", "Điều trị trên 12 tháng", "Người nhiễm HIV", "Nhận thuốc ở cơ sở điều trị", "Nhận thuốc ở cơ sở cấp phát",
             "Được cấp thuốc nhiều ngày", "Bỏ điều trị"], Sexes, Join),
        ["Bảng 4"] = Cross(
            ["Đầu quý", "Điều trị trong quý", "Mới điều trị lần đầu", "Điều trị lại", "Chuyển đến", "Chuyển đi", "Bỏ trị", "Tử vong", "Cuối quý", "Có kết quả mốc 6 tháng",
             "Dưới 1.000 mốc 6 tháng", "Có kết quả hằng năm", "Dưới 1.000 hằng năm"], Ages, Join),
        ["Bảng 5"] = Cross(
            ["Mới ARV, bắt đầu điều trị lao tiềm ẩn", "Mới ARV, hoàn thành lao tiềm ẩn", "Đang ARV, điều trị lao tiềm ẩn", "Đang ARV, hoàn thành lao tiềm ẩn",
             "Đang ARV, chẩn đoán mắc lao", "Đang ARV, bắt đầu điều trị lao", "Người bệnh lao bắt đầu ARV"], Ages, Join),
        ["Bảng 6"] = ["Phụ nữ mang thai điều trị ARV", "ARV từ trước khi có thai", "Bắt đầu ARV trong thai kỳ", "Bắt đầu ARV khi chuyển dạ, đẻ", "Trẻ đẻ sống", "Trẻ dự phòng ARV",
            "Trẻ dự phòng cotrimoxazole", "Trẻ điều trị ARV khi PCR dương tính"],
        ["Bảng 7"] = Cross(["PCR lần 1", "Xét nghiệm trong 2 tháng tuổi", "Xét nghiệm từ 2 đến 18 tháng tuổi"], ["tổng", "âm tính", "dương tính", "không xác định"], Join),
        ["Bảng 8"] = Cross(["PrEP lần đầu", "PrEP ít nhất 1 lần", "PrEP đang dùng cuối quý"],
            ["tổng", "nghiện chích ma túy", "nam quan hệ đồng giới", "phụ nữ bán dâm", "người chuyển giới", "nhóm khác"], Join),
        ["Bảng 9"] = ["Lượt truyền thông", "Lượt người được truyền thông"],
    };

    /// <summary>Tên chủ đề của biểu, dùng cạnh số bảng.</summary>
    private static readonly string[] Topics = ["Giảm hại", "Xét nghiệm HIV", "Methadone", "Điều trị ARV", "Lao và HIV", "Mẹ con", "PCR trẻ em", "PrEP", "Truyền thông"];

    public static string Topic(string sheet) => sheet.Length == 6 && sheet[5] is >= '1' and <= '9' ? Topics[sheet[5] - '1'] : "";

    public static string Of(string sheet, int col) => Names[sheet][col - Tt05Catalog.FirstValueCol];

    private static string Join(string group, string part) => $"{group}, {part}";

    private static string[] Cross(string[] groups, string[] parts, Func<string, string, string> name) =>
        [.. groups.SelectMany(g => parts.Select(p => name(g, p)))];
}
