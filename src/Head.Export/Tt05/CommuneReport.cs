using System.Globalization;
using Head.Engine.Tt05;
using Head.Export.Nd30;

namespace Head.Export.Tt05;

/// <summary>
/// Báo cáo Word một quý của xã, phường, đặc khu, 1 đến 2 trang. Mọi số và câu so sánh lấy từ <see cref="Tt05CommuneReport"/>, đúng như màn hình;
/// ở đây chỉ trình bày. Chỉ ghi tổng số lượt dương tính, không tách theo nhóm, giới hay đơn vị.
/// </summary>
public sealed class CommuneReport(Tt05CommuneReport view, string? banner = null)
{
    private const string None = "Chưa có số";
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    /// <summary>Bảng gọn để cả báo cáo nằm trong hai trang.</summary>
    private static readonly GridLook Look = new(Pad: 30);
    private readonly ProvinceWord d = new();
    private readonly Tt05CommunePeriod now = view.Periods.Single(p => p.Id == view.Period);

    private static string N(double? v) => v?.ToString("#,0.####", Vi) ?? None;
    private static string Lower(string s) => char.ToLower(s[0], Vi) + s[1..];

    /// <summary>"Xã Giả Định" viết giữa câu là "xã Giả Định".</summary>
    private string Place => Lower(view.Commune);

    public byte[] Render(double createdUtcMs)
    {
        if (view.Open) throw new InvalidOperationException("Chưa chọn tệp cho quý này.");
        // Tên cơ quan như báo cáo Nghị định 30 của xã (Nd30Xa).
        d.Header(["ỦY BAN NHÂN DÂN", view.Commune.ToUpper(Vi)], ["TRẠM Y TẾ", view.Commune.ToUpper(Vi)], "Số:       /BC-TYT", "……", $"Công tác phòng, chống HIV/AIDS {Place} · {view.Label}");
        if (banner is not null) d.Note(banner);
        Results();
        Harm();
        Tests();
        Status();
        d.H("5. Nhận xét, kiến nghị");
        d.Space();
        d.Signature("Trưởng trạm");
        return d.Build($"Báo cáo HIV/AIDS {Place} · {view.Label}", createdUtcMs);
    }

    private void Results()
    {
        d.H($"1. Kết quả trong {view.Label}");
        d.Grid("Kết quả chính", $"Nguồn: Thông tư 05, dòng số liệu của {Place}. Một người xét nghiệm hoặc dự truyền thông hai lần được tính hai lượt. Lượt xét nghiệm của phụ nữ mang thai đã nằm trong tổng số lượt.",
            [45, 13, 42], ["Nội dung", "Số lượt", "So với quý trước"], view.Rows.Select(r => new[] { r.Title, N(r.Value), r.Text }), look: Look);
    }

    private void Harm()
    {
        d.H("2. Can thiệp giảm hại");
        if (view.Harm is not { } h)
        {
            d.Text($"{None} về can thiệp giảm hại trong {view.Label}.");
            return;
        }

        var span = $"từ đầu năm đến hết Quý {now.Quarter}";
        if (h.Zero)
        {
            d.Text($"Tính {span}, xã ghi 0 người nhận bơm kim tiêm, bao cao su và chất bôi trơn.");
            return;
        }

        var rows = h.Groups.Select(g => (g.Name, g.Items)).Append((Name: "Tổng", h.Items)).ToList();
        var all = rows.SelectMany(r => r.Items).Where(i => i.Value is not null).Select(i => i.Added).ToList();
        var fresh = all.Any(a => a.Value is not null || a.Wrong);
        // Quý 1: người mới chính là số từ đầu năm, không lặp thành hai cột.
        if (now.Quarter == 1 || !fresh)
            d.Grid($"Số người nhận dịch vụ, tính {span}", Notes(h, now.Quarter == 1 ? [] : all), [40, 20, 20, 20],
                ["Nhóm", .. h.Items.Select(i => i.Name)], rows.Select(r => (string[])[r.Name, .. r.Items.Select(i => N(i.Value))]), look: Look);
        else
            d.Grid($"Số người nhận dịch vụ, tính {span}, và người mới trong Quý {now.Quarter}", Notes(h, all), [34, 11, 11, 11, 11, 11, 11],
                ["Nhóm", .. h.Items.SelectMany(_ => new[] { "Từ đầu năm", "Người mới" })],
                rows.Select(r => (string[])[r.Name, .. r.Items.SelectMany(i => new[] { N(i.Value), i.Added.Value is { } v ? N(v) : "" })]), [.. h.Items.Select(i => (i.Name, 2))], Look);
    }

    private string Notes(Tt05CommuneHarm h, IReadOnlyList<Tt05CommuneAdded> added)
    {
        List<string> notes = ["Một người có thể nhận nhiều loại nên không cộng ba loại với nhau."];
        if (added.Any(a => a.Value is not null)) notes.Add($"Người mới là người lần đầu nhận trong năm, bằng số từ đầu năm đến hết Quý {now.Quarter} trừ số đến hết Quý {now.Quarter - 1}.");
        var why = added.Where(a => a.Value is null).Select(a => a.Reason).Distinct().ToList();
        if (why.Count > 0) notes.Add($"Người mới trong Quý {now.Quarter}{(added.All(a => a.Value is null) ? "" : ", ô trống")}: {string.Join("; ", why.Select(Lower))}.");
        if (h.ZeroGroups.Count > 0) notes.Add($"Nhóm ghi 0 người: {string.Join("; ", h.ZeroGroups)}.");
        if (h.BlankGroups.Count > 0) notes.Add($"Nhóm chưa có số: {string.Join("; ", h.BlankGroups)}.");
        return string.Join(" ", notes);
    }

    private void Tests()
    {
        d.H("3. Xét nghiệm HIV");
        if (view.Groups is not { } g)
        {
            d.Text($"{None} về xét nghiệm HIV trong {view.Label}.");
            return;
        }

        static double[] Data(IEnumerable<double?> v) => [.. v.Select(x => x ?? double.NaN)];
        // Dưới hai quý có số thì biểu đồ không cho biết gì thêm so với bảng.
        if (view.Trend.Count(p => p.Tests is not null) > 1)
        {
            var gaps = view.Trend.Where(p => p.Tests is null).Select(p => $"{p.Label} {Lower(p.Reason)}").ToList();
            d.Chart("Lượt xét nghiệm HIV theo quý", string.Join(" ", new[] { "Nguồn: Thông tư 05, số lượt trong từng quý.", gaps.Count > 0 ? string.Join("; ", gaps) + "." : "", view.TrendNote }.Where(t => t.Length > 0)), "column",
                [.. view.Trend.Select(p => p.Label)],
                [new("Tất cả", null, Data(view.Trend.Select(p => p.Tests))), new("Trong đó phụ nữ mang thai", null, Data(view.Trend.Select(p => p.Pregnant)))], cm: 3.6);
        }

        var rest = string.Join(" ", new[] { g.Zero.Count > 0 ? $"Nhóm ghi 0 lượt: {string.Join("; ", g.Zero)}." : "", g.Blank.Count > 0 ? $"Nhóm chưa có số: {string.Join("; ", g.Blank)}." : "" }.Where(t => t.Length > 0));
        if (g.Bars.Count > 0) d.Grid($"Lượt xét nghiệm HIV theo nhóm, {view.Label}", rest, [70, 30], ["Nhóm", "Số lượt"], g.Bars.Select(b => new[] { b.Name, N(b.Value) }), look: Look);
        else d.Text(g.Zero.Count == 0 ? "Chưa có số xét nghiệm theo nhóm." : g.Blank.Count == 0 ? "Xã ghi 0 lượt ở mọi nhóm." : rest);
    }

    private void Status()
    {
        d.H("4. Tình trạng số liệu");
        foreach (var (state, name) in new[] { ("number", "có số khác 0"), ("zero", "ghi 0, nghĩa là không có hoạt động"), ("blank", "chưa có số") })
            if (view.Tables.Where(t => t.State == state).Select(t => t.Name).ToList() is { Count: > 0 } list)
                d.Text($"{list.Count} bảng {name}: {string.Join("; ", list)}.");
        if (view.Other.Count > 0) d.Note($"Báo cáo này chưa nêu số của {string.Join("; ", view.Other.Select(o => o.Split(" · ")[^1]))}.");
        if (view.Second.Count > 0) d.Note($"Tệp có thêm một dòng cũng ghi {view.Commune} và có số khác 0. Chưa rõ là số của nơi nào nên báo cáo không dùng dòng này.");
    }
}
