using Head.Engine.Tt05;

namespace Head.Export.Tt05;

public sealed partial class ProvinceReport
{
    private void Goals()
    {
        d.H("7. Mạng lưới cơ sở dịch vụ");
        double?[] sites = [.. new[] { "opc", "vct", "mmt", "dispense", "prep" }.Select(s => f.Annual("site." + s))];
        d.Grid("Cơ sở cung cấp dịch vụ phòng, chống HIV/AIDS", Filed("Bảng 4", sites) + (sites.All(s => s is null) ? "" : " OPC là cột ARV. Cơ sở cấp phát thuốc Methadone được ghi riêng."),
            [25, 14, 13, 16, 18, 14], ["Địa bàn", "ARV (OPC)", "VCT", "Điều trị MMT", "Cấp phát MMT", "PrEP"],
            [.. input.Regions.Select(a => new[] { a, "", "", "", "", "" }), ["Tổng cộng", .. sites.Select(N)]]);
        d.Note(Need("thống kê mạng lưới theo từng địa bàn"));
        Targets();
        Cascade();
        Funds();
        d.Page($"V. Các tồn tại hiện nay của {Place} và kiến nghị");
        d.H("1. Khó khăn tồn tại");
        d.Space(10);
        d.H("2. Kiến nghị của địa phương");
        d.Space(10);
    }

    private void Targets()
    {
        d.H("8. Kết quả thực hiện chỉ tiêu được giao trong năm");
        var goals = f.Goals();
        string[] Row(Tt05GoalRow g) => [N(g.Number), g.Name, N(g.Target),
            N(g.Value) + (g.Value is null ? "" : g.ValueYear != Year ? $" ({g.ValueYear})" : g.Missing.Count > 0 ? "*" : ""),
            g.HasProgress ? ProvinceWord.Percent(g.Value, g.Target) : ""];
        var (cases, insured) = (goals[Tt05Goals.NewCases], goals[Tt05Goals.Insurance]);
        List<string> source = [];
        if (quarterly) source.Add(Tt);
        if (hiv) source.Add($"HIV INFO chốt {Cut:dd/MM/yyyy}.");
        if (f.HasTargets) source.Add($"Chỉ tiêu năm {Year} do đơn vị nhập.");
        if (insured.Value is not null) source.Add($"BHYT theo Bảng 6 báo cáo năm {f.AnnualYear}{(f.AnnualYear == Year ? "" : ", khác năm nên để trống tiến độ")}.");
        string?[] need = [quarterly ? null : NeedQuarterly, f.HasTargets ? null : $"chỉ tiêu năm {Year}", cases.Value is null ? "HIV INFO cho dòng 6" : null, insured.Value is null ? "báo cáo năm cho dòng 11" : null];
        if (need.Any(n => n is not null)) source.Add(Need(need));
        d.Grid($"Chỉ tiêu năm {Year} và kết quả {Period}", string.Join(" ", source), [8, 40, 15, 21, 16], ["STT", "Nội dung", "Chỉ tiêu", "Kết quả", "Tiến độ"], goals.Select(Row));
        if (goals.Where(g => g.Missing.Count > 0).ToList() is { Count: > 0 } partial)
            d.Note($"* Dòng {string.Join(", ", partial.Select(g => g.Number))} thiếu {Names(partial.SelectMany(g => g.Missing))}, số chỉ gồm các quý đã có nên để trống tiến độ.");
        if (goals.Where(g => g.Late).ToList() is { Count: > 0 } late)
            d.Note($"Dòng {string.Join(", ", late.Select(g => g.Number))} để trống vì thiếu số {Label(Now.End)}. HEAD không lấy số quý trước thay vào.");
        d.Note("Dòng 9 và 10 chỉ tính xét nghiệm hằng năm. Mục tiêu 95 thứ ba tính cả xét nghiệm sau 6 tháng và hằng năm.");
        if (f.InsuredTooHigh) d.Note($"Cần xem lại số có thẻ BHYT năm {f.AnnualYear} vì cao hơn số đang điều trị ARV cuối năm đó.");
    }

    private void Cascade()
    {
        d.Page("III. Mục tiêu 95 – 95 – 95");
        var three = f.Cascade();
        string[] Values(string title, Func<Tt05Goal95, string> format) => [title, .. three.Select(g => g.Has ? format(g) : "")];
        List<string> source = [];
        if (three[1].Num is not null || three[2].Has) source.Add(Tt);
        if (hiv) source.Add($"HIV INFO chốt {Cut:dd/MM/yyyy}.");
        if (f.Plhiv is { } p) source.Add($"Số người nhiễm ước tính {(p.Year is null ? "chưa ghi năm" : "năm " + p.YearText)}: {p.SourceText.TrimEnd('.')}.");
        string?[] need = [hiv ? null : "HIV INFO cho hai cột đầu", lacksPlhiv ? NeedPlhiv + " cho cột đầu" : null, three[1].Num is null && three[2].Has && LacksEnd ? $"tệp TT05 {Label(Now.End)} cho cột điều trị ARV" : three[1].Num is null || !three[2].Has ? NeedQuarterly + " cho hai cột sau" : null];
        if (need.Any(n => n is not null)) source.Add(Need(need));
        if (f.PlhivConflict.Length > 0) source.Add(f.PlhivConflict);
        d.Grid("Kết quả thực hiện mục tiêu 95–95–95", string.Join(" ", source), [34, 22, 22, 22], ["Chỉ số", "Biết tình trạng HIV", "Điều trị ARV", "Tải lượng dưới 1.000 bản sao/ml"],
            [Values("Tử số / mẫu số", g => N(g.Num) + " / " + N(g.Den)), Values("Kết quả", g => ProvinceWord.Percent(g.Num, g.Den)),
            Values("So với mục tiêu (điểm %)", g => g.Points!.Value.ToString("+0.0;-0.0;0.0", Vi)), Values("Số tuyệt đối cần đạt", g => N(g.Need))]);
        if (f.Plhiv is { Year: { } y } && y < Year) d.Note($"Chưa có số người nhiễm ước tính năm {Year}, cột đầu dùng số năm {y}.");
        d.Note("Mẫu số lần lượt là số người nhiễm ước tính, số còn sống và số có kết quả xét nghiệm tải lượng. Số cần đạt bằng 95% mẫu số, làm tròn lên.");

        string[] names = ["thứ nhất", "thứ hai", "thứ ba"];
        var tested = I("CS-07", Quarter);
        List<string> say = [];
        if (three.All(g => g.Has)) say.Add($"Số người còn thiếu ở ba mục tiêu lần lượt là {N(three[0].Lacking)}, {N(three[1].Lacking)} và {N(three[2].Lacking)}.");
        else say.AddRange(three.Zip(names).Where(g => g.First.Has).Select(g => $"Mục tiêu {g.Second} còn thiếu {N(g.First.Lacking)} người."));
        if (tested.Value is not null) say.Add($"Độ phủ xét nghiệm tải lượng trong 4 quý gần nhất là {Rate(tested)} ({N(tested.Num)}/{N(tested.Den)})." + (tested.Num > tested.Den ? " Hai số này cần xem lại." : ""));
        else if (quarterly) d.Note($"Chưa tính được độ phủ xét nghiệm tải lượng vì cần đủ 4 quý liên tiếp{(Names(tested.MissingQuarters) is { Length: > 0 } m ? ", đang thiếu " + m : "")}.");
        if (say.Count > 0) d.Comment(string.Join(" ", say));
        else d.Space();
    }

    private void Funds()
    {
        d.H($"IV. Ngân sách, kinh phí hoạt động chương trình PC HIV/AIDS tại {Place}");
        var (local, aid) = (f.Fund("local"), f.Fund("aid"));
        d.Grid("Kinh phí hoạt động (triệu đồng)", Filed("Bảng 5", local, aid) + (local is null && aid is null ? "" : " Quy đổi từ đồng sang triệu đồng."),
            [42, 30, 28], ["Nguồn kinh phí", $"Số tiền {f.AnnualYear}", "Tỷ lệ so với đề án"],
            [["Ngân sách địa phương", ProvinceWord.Millions(local), ""], ["Viện trợ", ProvinceWord.Millions(aid), ""], ["Dự án …", "", ""], ["Dự án …", "", ""]]);
        d.Note(Need("dự toán đề án, tên và kinh phí từng dự án"));
        static string Amount(double? dong) => ProvinceWord.Millions(dong) is var v && v.EndsWith("đồng", StringComparison.Ordinal) ? v : v + " triệu đồng";
        Say($"Năm {f.AnnualYear}, ngân sách địa phương là {Amount(local)} và viện trợ là {Amount(aid)}.", local, aid);
    }
}
