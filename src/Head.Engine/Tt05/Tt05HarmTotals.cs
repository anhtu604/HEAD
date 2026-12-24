namespace Head.Engine.Tt05;

/// <summary>Cách đọc ô Tổng của Bảng 1, dùng chung cho cả bốn tuyến (QĐ-T84).</summary>
internal static class Tt05HarmTotals
{
    internal const string Sheet = "Bảng 1";
    internal const int Total = 21, Services = 3;
    private static readonly int[] Groups = [3, 6, 9, 12, 15, 18];

    /// <summary>
    /// HIV-INFO để trống ô Tổng (cột 21, 22, 23) khi cả sáu nhóm ghi 0. Chỉ trường hợp đó được đọc là 0; có nhóm khác 0 hoặc có nhóm trống thì
    /// ô Tổng vẫn là chưa có số, không tự cộng. Trả dòng mới, số đã đọc từ tệp giữ nguyên. Bộ kiểm tra dùng ô gốc, không gọi hàm này.
    /// </summary>
    internal static Tt05Row Read(string sheet, Tt05Row row)
    {
        if (sheet != Sheet) return row;
        var blank = Enumerable.Range(0, Services).Where(i => row.IsBlank(Total + i) && Groups.All(g => row.Numbers[g + i] == 0)).ToList();
        if (blank.Count == 0) return row;
        var numbers = row.Numbers.ToArray();
        foreach (var i in blank) numbers[Total + i] = 0;
        return row with { Numbers = numbers };
    }
}
