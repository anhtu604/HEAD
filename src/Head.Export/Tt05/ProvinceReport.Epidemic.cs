using Head.Domain.Js;
using Head.Engine.Tt05;

namespace Head.Export.Tt05;

public sealed partial class ProvinceReport
{
    private static readonly string[] By = ["địa bàn", "giới tính", "đường lây truyền", "nhóm đối tượng", "nhóm tuổi"];

    private int? NewIn(int year) => f.Epi?.NewCases.Get($"{year}");
    private int? DeathsIn(int year) => f.Epi?.Deaths.Get($"{year}");

    private void Epidemic()
    {
        d.H("I. Tình hình dịch HIV");
        d.H("1. Tình hình dịch chung");
        d.H($"1.1. Tóm tắt tình hình dịch HIV trên địa bàn {Place}");
        string[] Entry(string name, string value, string source) => [name, value, value.Length > 0 ? Cut.ToString("dd/MM/yyyy", Vi) : "", value.Length > 0 ? source : ""];
        string note = hiv ? Hiv + (input.Hiv!.Population > 0 ? $" {input.Hiv.PopulationNote}: {N(input.Hiv.Population)} người." : " " + Need("dân số")) : "";
        if (f.Epi is { UnknownDeath: > 0 } unclear) note += $" {N(unclear.UnknownDeath)} người tử vong không rõ ngày được tính trong số lũy tích.";
        if (!hiv || lacksPlhiv) note += (note.Length > 0 ? " " : "") + Need(hiv ? null : NeedHiv, lacksPlhiv ? NeedPlhiv : null);
        if (f.PlhivConflict.Length > 0) note += (note.Length > 0 ? " " : "") + f.PlhivConflict;
        d.Grid("Tổng quan tình hình dịch tại " + Province, note, [37, 15, 21, 27], ["Chỉ số", "Kết quả", "Thời gian lấy số liệu", "Nguồn số liệu"], [
            Entry("Lũy tích nhiễm HIV", N(f.Epi?.Total), "HIV INFO"), Entry("Còn sống", N(f.Epi?.Alive), "HIV INFO"),
            Entry("Tử vong", N(f.Epi?.Dead), "HIV INFO"), Entry("Còn sống/100.000 dân", f.AlivePer100k, "HIV INFO, dân số"),
            ["Số người nhiễm ước tính", N(f.Plhiv?.Value), f.Plhiv?.YearText ?? "", f.Plhiv?.SourceText ?? ""]]);
        if (hiv) d.Comment($"Đến {Cut:dd/MM/yyyy}, {Place} {Province} có {N(f.Epi!.Alive)} người nhiễm HIV còn sống trong {N(f.Epi.Total)} trường hợp đã ghi nhận.");
        Distribution(true);

        d.Page($"2. Tình hình dịch trong {Opening}");
        d.H("2.1. Số người nhiễm HIV mới phát hiện và tử vong từ đầu năm đến thời điểm báo cáo");
        var same = $"Nguồn HIV INFO · từ 01/01 đến {Cut:dd/MM} từng năm, chốt {Cut:dd/MM/yyyy}.";
        var rows = f.ByRegion.Select(r => (r.Name, Stats: (Head.Engine.Epi.EpiAggregate?)r.Stats))
            .Concat(hiv ? [] : input.Regions.Select(name => (name, (Head.Engine.Epi.EpiAggregate?)null)))
            .Append(("Toàn " + Place, f.Epi)).Select(pair => (string[])[pair.Item1,
                .. f.Years.SelectMany(y => new[] { N(pair.Item2?.NewCases.Get($"{y}")), N(pair.Item2?.Deaths.Get($"{y}")) })]);
        var merged = input.Regions.Count > 0;
        d.Grid($"Phát hiện mới và tử vong{(merged ? " theo khu vực" : "")}, {(Now.IsYear ? "cả năm" : $"{3 * Now.To} tháng đầu năm")}", hiv ? same : Need(NeedHiv),
            [17, .. f.Years.SelectMany(_ => new[] { 9, 8 })], [merged ? "Khu vực" : "Địa bàn", .. f.Years.SelectMany(_ => new[] { "Phát hiện mới", "Tử vong" })], rows,
            [.. f.Years.Select(y => ($"{y}", 2))]);
        if (hiv)
        {
            d.Chart("Phát hiện mới và tử vong toàn " + Place, same, "column", [.. f.Years.Select(y => Now.IsYear ? $"{y}" : $"{3 * Now.To}T/{y}")],
                [S("Phát hiện mới", f.Years.Select(y => (double?)NewIn(y))), S("Tử vong", f.Years.Select(y => (double?)DeathsIn(y)))]);
            d.Comment(Trend());
        }
        else d.Note(Need("HIV INFO để tính số phát hiện mới và tử vong cùng kỳ"));
        Distribution(false);
        Surveillance();
    }

    private string Trend() => $"Trong {Period}, {Province} ghi nhận {N(NewIn(Year))} trường hợp phát hiện mới và {N(DeathsIn(Year))} trường hợp tử vong. Cùng kỳ năm {Year - 1}, hai số này lần lượt là {N(NewIn(Year - 1))} và {N(DeathsIn(Year - 1))}.";

    private void Distribution(bool living)
    {
        string who = living ? "còn sống" : "mới phát hiện";
        int[] order = living ? [0, 1, 2, 3, 4] : [1, 0, 2, 3, 4];
        string source = Hiv + (living ? "" : $" Phát hiện từ 01/01/{Year}.");
        foreach (int i in order)
        {
            d.H($"{(living ? "1" : "2")}.{Array.IndexOf(order, i) + 2}. Phân bố người nhiễm HIV {who} theo {By[i]}");
            if (!hiv)
            {
                if (i == 0 && living)
                    d.Grid("Xã/phường có số người còn sống cao nhất", Need($"HIV INFO đến ngày chốt {Cut:dd/MM/yyyy}"),
                        [12, 58, 30], ["STT", "Xã/phường", "Số người"], Enumerable.Range(1, 10).Select(j => new[] { N(j), "", "" }));
                else d.Space();
                continue;
            }

            var shares = f.Shares(living, i);
            if (shares.Total == 0)
            {
                d.Comment($"HIV INFO không ghi nhận người {who} nào{(living ? "" : " trong " + Period)}.");
                continue;
            }

            // Tỉnh không sáp nhập thì phần địa bàn chỉ có bảng xã/phường.
            var drawn = i != 0 || input.Regions.Count > 0;
            if (drawn)
                d.Chart($"Số người {who} theo " + (i == 0 ? "khu vực (tỉnh cũ)" : By[i]), source, i == 1 ? "pie" : "column",
                    [.. shares.Groups.Select(g => g.Name)], [S("Người", shares.Groups.Select(g => (double?)g.Count))], cm: !living && i is 1 or 4 ? 8.7 : 6.1);
            var most = shares.Most;
            var kind = i == 0 ? "khu vực" : "nhóm";
            if (i == 0)
            {
                var (top, unknown) = f.Communes(living);
                d.Grid($"10 xã/phường có số người {who} cao nhất", source + (unknown > 0 ? $" {N(unknown)} người chưa rõ xã/phường, không đưa vào bảng." : ""), [10, 60, 30], ["STT", "Xã/phường", "Số người"],
                    top.Select((g, j) => new[] { N(j + 1), g.Name, N(g.Count) }));
                if (!drawn && top.Count > 0) (most, kind) = (top[0], "địa bàn");
            }
            if (!living && i is 1 or 4)
                d.Grid($"Phát hiện mới theo {By[i]}", source, [44, 28, 28], ["Nhóm", "Số người", "Tỷ trọng"],
                    shares.Groups.Select(g => new[] { g.Name, N(g.Count), ProvinceWord.Percent(g.Count, shares.Total) }));
            if (most.Name == Tt05ProvinceFigures.NoRegion || (!drawn && kind != "địa bàn")) d.Space();
            else d.Comment($"Trong {N(shares.Total)} người {who}, {kind} {most.Name} có {N(most.Count)} người, chiếm {Share(most.Count, shares.Total)}.");
        }
        if (!hiv) d.Note(Need($"tệp HIV INFO toàn {Place} để phân bố theo địa bàn, giới, đường lây, đối tượng và tuổi"));
    }

    private void Surveillance()
    {
        d.H($"3. Giám sát trọng điểm (nếu {Place} có triển khai)");
        var cols = f.Years.Select(y => $"{y}").ToArray();
        string[] risk = ["NCMT", "MSM", "PNBD"];
        d.H("3.1. Báo cáo kết quả triển khai giám sát trọng điểm HIV");
        Empty("Tỷ lệ nhiễm HIV (%)", "kết quả giám sát trọng điểm HIV", risk, cols);
        d.H("3.2. Báo cáo kết quả triển khai giám sát trọng điểm bệnh giang mai");
        Empty("Tỷ lệ nhiễm giang mai (%)", "kết quả giám sát giang mai", risk, cols);
        d.H("3.3. Báo cáo kết quả triển khai giám sát trọng điểm HIV lồng ghép hành vi");
        Empty("Kết quả giám sát hành vi (%)", "kết quả điều tra hành vi",
            ["Dùng bao cao su khi quan hệ lần gần nhất","Dùng bơm kim tiêm sạch lần gần nhất","Từng xét nghiệm HIV",
             "Xét nghiệm và biết kết quả trong 12 tháng qua","Từng điều trị Methadone","Nhận bao cao su miễn phí trong 6 tháng qua","Nhận bơm kim tiêm miễn phí trong 6 tháng qua"], cols);
        d.H("4. Ước tính quần thể nguy cơ cao");
        var estimates = f.GroupEstimates;
        var lacking = estimates.Where(e => e.Value is null).Select(e => e.Name).ToList();
        var older = estimates.Any(e => e.Year < Year);
        d.Grid("Số lượng đối tượng nhóm nguy cơ cao", lacking.Count == estimates.Count ? Need("số ước tính nhập tay hoặc báo cáo năm")
                : "Số ước tính nhập tay được dùng trước báo cáo năm." + (older ? $" Nhóm chưa có số năm {Year} lấy năm gần nhất trước đó." : "")
                    + (lacking.Count > 0 ? " " + Need("số ước tính của " + string.Join(", ", lacking)) : ""),
            [34, 14, 39, 13], ["Đối tượng", "Ước tính", "Phương pháp / nguồn", "Năm"],
            estimates.Select(e => new[] { e.Name, N(e.Value), e.Source, e.Year is { } y ? $"{y}" : "" }));
        d.H("5. Kết quả triển khai hoạt động xét nghiệm nhiễm mới (nếu có)");
        Empty("Kết quả xét nghiệm nhiễm mới", "báo cáo xét nghiệm nhiễm mới",
            ["Khẳng định dương tính tại tỉnh", "Mẫu yêu cầu xét nghiệm nhiễm mới", "Mẫu đã xét nghiệm", "Mẫu nhiễm mới RTRI", "Mẫu đã xét nghiệm tải lượng vi rút", "Ca nhiễm mới RITA"], cols[2..]);
        Empty("Phân bố ca nhiễm mới RITA theo địa chỉ hiện tại", "số ca RITA theo địa bàn",
            input.Regions.Count > 0 ? [.. input.Regions] : ["Xã/phường …", "Xã/phường …"], cols[1..]);
        d.H("6. Đánh giá chung về tình hình dịch tại địa phương");
        if (hiv)
        {
            static string Top((string Name, int Now, int Before)? g) => $"{g!.Value.Name} ({N(g.Value.Now)} so với {N(g.Value.Before)})";
            d.Comment(Trend() + (f.Leading(1) is not { } sex ? "" :
                $" So với cùng kỳ {Year - 1}, các nhóm có nhiều ca phát hiện nhất kỳ này theo giới, tuổi và đường lây là {Top(sex)}, {Top(f.Leading(4))} và {Top(f.Leading(2))}."));
        }
        else d.Note(Need("HIV INFO để đánh giá xu hướng"));
        d.Text("Nguy cơ cảnh báo dịch");
        d.Space();
    }
}
