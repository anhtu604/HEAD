using Head.Engine.Tt05;
using Head.Export.Xlsx;

namespace Head.Export.Tt05;

/// <summary>Tệp Excel mẫu ba trang để nhập chỉ tiêu năm và số ước tính, điền sẵn các số đã lưu.</summary>
public static class Tt05GoalWorkbook
{
    public static byte[] Build(string province, IReadOnlyList<int> years, IReadOnlyList<Tt05Target> targets, IReadOnlyList<PlhivEstimate> plhiv, IReadOnlyList<Tt05TypedEstimate> groups)
    {
        static XlsxCell? Cell(double? n) => n is { } v ? XlsxCell.Num(v, "#,##0") : (XlsxCell?)null;
        static XlsxCell? Text(string? s) => string.IsNullOrEmpty(s) ? (XlsxCell?)null : XlsxCell.Str(s);
        IReadOnlyList<XlsxCell?>[] Head(string title, string help, params XlsxCell?[] header) =>
            [[title], [$"{Tt05GoalFile.ProvinceLabel} {province}"], [help], header];

        var goalYears = years.Concat(targets.Select(t => t.Year)).Distinct().Order().ToList();
        var goals = new XlsxSheet(Tt05GoalFile.Sheets[0],
            [.. Head("CHỈ TIÊU ĐƯỢC GIAO TRONG NĂM", "Số nguyên lớn hơn 0. Ô trống là chưa có chỉ tiêu. Thêm năm bằng cách thêm cột.", ["STT", "Chỉ tiêu", .. goalYears.Select(y => (XlsxCell?)y)]),
             .. Tt05Goals.Names.Select((n, i) => (IReadOnlyList<XlsxCell?>)[i + 1, n, .. goalYears.Select(y => Cell(targets.FirstOrDefault(t => t.Year == y && t.Row == i + 1)?.Value))])],
            [6, 34, .. goalYears.Select(_ => 14d)]) { Freeze = (2, 4) };

        var dated = plhiv.Where(e => e.Year is not null).ToDictionary(e => e.Year!.Value);
        var living = new XlsxSheet(Tt05GoalFile.Sheets[1],
            [.. Head("SỐ NGƯỜI NHIỄM HIV ƯỚC TÍNH", "Dùng cho mục tiêu 95 thứ nhất. Nhập số của toàn tỉnh hiện nay.", "Năm", "Số ước tính", "Nguồn"),
             .. years.Concat(dated.Keys).Distinct().Order().Select(y => (IReadOnlyList<XlsxCell?>)[y, Cell(dated.GetValueOrDefault(y)?.Value), Text(dated.GetValueOrDefault(y)?.Source)])],
            [10, 16, 60]) { Freeze = (0, 4) };

        var people = new XlsxSheet(Tt05GoalFile.Sheets[2],
            [.. Head("SỐ ƯỚC TÍNH BỐN NHÓM NGUY CƠ", "Dùng cho độ bao phủ giảm hại. Nhập số của toàn tỉnh hiện nay.", "Năm", "Nhóm", "Số ước tính", "Nguồn"),
             .. from y in years.Concat(groups.Select(g => g.Year)).Distinct().Order()
                from g in Tt05Estimates.Groups
                let own = groups.FirstOrDefault(e => e.Year == y && e.Group == g.Id)
                select (IReadOnlyList<XlsxCell?>)[y, g.Name, Cell(own?.Value), Text(own?.Source)]],
            [10, 32, 16, 60]) { Freeze = (0, 4) };
        return XlsxWriter.Write([goals, living, people]);
    }

    /// <summary>Tệp mẫu của Viện và Trung ương: mỗi tỉnh một dòng, điền sẵn số đã lưu của năm.</summary>
    public static byte[] Region(string area, int year, IReadOnlyList<(string Province, PlhivEstimate? Number)> rows) => XlsxWriter.Write([new XlsxSheet(Tt05GoalFile.RegionSheet,
        [["SỐ NGƯỜI NHIỄM HIV ƯỚC TÍNH THEO TỈNH"], [$"Địa bàn: {area}"], ["Dùng cho mục tiêu 95 thứ nhất. Số nguyên lớn hơn 0, của cả tỉnh hiện nay. Ô trống là chưa có số."],
         [.. Tt05GoalFile.RegionHeaders.Select(h => (XlsxCell?)h)],
         .. rows.Select(r => (IReadOnlyList<XlsxCell?>)[r.Province, year, r.Number is { } n ? XlsxCell.Num(n.Value, "#,##0") : (XlsxCell?)null, string.IsNullOrEmpty(r.Number?.Source) ? (XlsxCell?)null : XlsxCell.Str(r.Number.Source)])],
        [26, 10, 16, 60]) { Freeze = (1, 4) }]);
}
