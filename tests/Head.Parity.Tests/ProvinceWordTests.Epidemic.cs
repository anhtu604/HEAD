using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Epi;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Tt05;

namespace Head.Parity.Tests;

public sealed partial class ProvinceWordTests
{
    private sealed partial class Sample
    {
        private static readonly string[] Areas = ["Bắc An", "Nam Hòa"];
        private static string Area(CaseRecord r) => Areas[r.Commune is "Xã An Bình" or "Xã Bình Minh" or "Xã Hoà Lạc" or "Xã Phú Lâm" or "Xã Tân Thành" or "Xã Minh Tâm" ? 0 : 1];
        private readonly int[] years = [.. Enumerable.Range(Year - 4, 5)];
        private static bool Alive(CaseRecord r) => CaseLife.AtCutoff(r, Cut) == LifeState.Alive;
        private static bool New(CaseRecord r) => r.DxDate?.Year == Year && r.DxDate <= Cut;

        private void Epidemic()
        {
            d.H("I. Tình hình dịch HIV");
            d.H("1. Tình hình dịch chung");
            d.H("1.1. Tóm tắt tình hình dịch HIV trên địa bàn tỉnh");
            var pop = Population.Estimate([Province], new Dictionary<string, double> { [Province] = population });
            string[] Entry(string name, string value, string source) => [name, value, full ? Cut.ToString("dd/MM/yyyy", Vi) : "", full ? source : ""];
            d.Grid("Tổng quan tình hình dịch tại " + Province, full ? Hiv + $" Dân số nhập tay năm {Year} là {N(pop.Value)} người." :
                Need("HIV INFO và số người nhiễm ước tính"), [37, 15, 21, 27], ["Chỉ số", "Kết quả", "Thời gian lấy số liệu", "Nguồn số liệu"], [
                Entry("Lũy tích nhiễm HIV",N(epi?.Total),"HIV INFO"), Entry("Còn sống",N(epi?.Alive),"HIV INFO"),
                Entry("Tử vong",N(epi?.Dead),"HIV INFO"), Entry("Còn sống/100.000 dân",epi == null ? "" : Population.RatePer100k(epi.Alive,pop.Value),"HIV INFO, dân số"),
                ["Số người nhiễm ước tính",N(plhiv),full ? $"{Year}" : "",full ? "Khảo sát giả toàn tỉnh" : ""]]);
            if (epi != null) d.Comment($"Đến {Cut:dd/MM/yyyy}, tỉnh {Province} có {N(epi.Alive)} người nhiễm HIV còn sống trong {N(epi.Total)} trường hợp đã ghi nhận.");
            Distribution(true);
            d.Page($"2. Tình hình dịch trong {Cut.Month} tháng đầu năm {Year}");
            d.H("2.1. Số người nhiễm HIV mới phát hiện và tử vong từ đầu năm đến thời điểm báo cáo");
            var same = $"Nguồn HIV INFO · từ 01/01 đến {Cut:dd/MM} từng năm, chốt {Cut:dd/MM/yyyy}.";
            var rows = Areas.Select(a => (a, Stats: full ? aggregator.Compute(people.Where(r => Area(r) == a), context) : null))
                .Append(("Toàn tỉnh", epi)).Select(pair => (string[])[pair.Item1,
                    ..years.SelectMany(y => new[] { N(pair.Item2?.NewCases.Get($"{y}")), N(pair.Item2?.Deaths.Get($"{y}")) })]);
            d.Grid($"Phát hiện mới và tử vong theo khu vực, {Cut.Month} tháng đầu năm", full ? same : Need("HIV INFO"),
                [17, .. years.SelectMany(_ => new[] { 9, 8 })], ["Khu vực", .. years.SelectMany(_ => new[] { "Phát hiện mới", "Tử vong" })], rows,
                [.. years.Select(y => ($"{y}", 2))]);
            if (epi != null)
            {
                d.Chart("Phát hiện mới và tử vong toàn tỉnh", same, "column", [.. years.Select(y => $"{Cut.Month}T/{y}")],
                    [S("Phát hiện mới", years.Select(y => (double?)epi.NewCases.Get($"{y}"))), S("Tử vong", years.Select(y => (double?)epi.Deaths.Get($"{y}")))]);
                d.Comment(Trend());
            }
            else d.Note(Need("HIV INFO để tính số phát hiện mới và tử vong cùng kỳ"));
            Distribution(false);
            Surveillance();
        }

        private string Trend() => $"Trong {Period}, {Province} ghi nhận {N(NewCount)} trường hợp phát hiện mới và {N(epi!.Deaths.Get($"{Year}"))} trường hợp tử vong. Cùng kỳ năm {Year - 1}, hai số này lần lượt là {N(epi!.NewCases.Get($"{Year - 1}"))} và {N(epi!.Deaths.Get($"{Year - 1}"))}.";

        /// <summary>QĐ-T67: người còn sống tính tuổi theo ngày chốt, người mới phát hiện theo ngày phát hiện.</summary>
        private static string ReportAge(CaseRecord r, bool living) => HivClassifier.ReportAgeGroup(r.BirthYear, living ? Cut : r.DxDate);

        private void Distribution(bool living)
        {
            string who = living ? "còn sống" : "mới phát hiện";
            string[] by = ["địa bàn", "giới tính", "đường lây truyền", "nhóm đối tượng", "nhóm tuổi"];
            var set = people.Where(living ? Alive : New).ToArray();
            string Group(CaseRecord r, int i) => i switch
            {
                0 => Area(r),
                1 => r.Sex,
                2 => r.Route,
                3 => r.Risk,
                _ => ReportAge(r, living)
            };
            int[] order = living ? [0, 1, 2, 3, 4] : [1, 0, 2, 3, 4];
            foreach (int i in order)
            {
                string title = $"{(living ? "1" : "2")}.{Array.IndexOf(order, i) + 2}. Phân bố người nhiễm HIV {who} theo {by[i]}";
                d.H(title);
                if (!full)
                {
                    if (i == 0 && living)
                        d.Grid("Xã/phường có số người còn sống cao nhất", Need("HIV INFO đến ngày chốt " + Cut.ToString("dd/MM/yyyy", Vi)),
                            [12, 58, 30], ["STT", "Xã/phường", "Số người"], Enumerable.Range(1, 10).Select(j => new[] { N(j), "", "" }));
                    else d.Space();
                    continue;
                }
                var groups = set.GroupBy(r => Group(r, i)).OrderByDescending(g => g.Count()).Select(g => (g.Key, Count: g.Count())).ToList();
                // Nhóm tuổi xếp theo tuổi và đủ 5 nhóm của mẫu; "Không rõ" chỉ hiện khi có.
                if (i == 4)
                    groups = [.. HivClassifier.ReportAgeGroups.Append(HivClassifier.Unknown).Select(k => (k, groups.Find(g => g.Key == k).Count))
                        .Where(g => g.k != HivClassifier.Unknown || g.Count > 0)];
                var most = groups.MaxBy(g => g.Count);
                string source = Hiv + (living ? "" : $" Phát hiện từ 01/01/{Year}.");
                if (i != 0 || groups.Count > 1)
                    d.Chart($"Số người {who} theo " + (i == 0 ? "khu vực (tỉnh cũ)" : by[i]), source, i == 1 ? "pie" : "column",
                        [.. groups.Select(g => g.Key)], [S("Người", groups.Select(g => (double?)g.Count))], cm: !living && i is 1 or 4 ? 8.7 : 6.1);
                if (i == 0)
                {
                    var top = set.GroupBy(r => r.Commune).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).Take(10);
                    d.Grid($"10 xã/phường có số người {who} cao nhất", source, [10, 60, 30], ["STT", "Xã/phường", "Số người"],
                        top.Select((g, j) => new[] { N(j + 1), g.Key, N(g.Count()) }));
                }
                if (!living && i is 1 or 4)
                    d.Grid($"Phát hiện mới theo {by[i]}", source, [44, 28, 28], ["Nhóm", "Số người", "Tỷ trọng"],
                        groups.Select(g => new[] { g.Key, N(g.Count), Pct((double)g.Count / set.Length) }));
                d.Comment($"Trong {N(set.Length)} người {who}, {(i == 0 ? "khu vực" : "nhóm")} {most.Key} có {N(most.Count)} người, chiếm {Pct((double)most.Count / set.Length)}.");
            }
            if (!full) d.Note(Need("tệp HIV INFO toàn tỉnh để phân bố theo địa bàn, giới, đường lây, đối tượng và tuổi"));
        }

        private void Surveillance()
        {
            d.H("3. Giám sát trọng điểm (nếu tỉnh có triển khai)");
            var cols = years.Select(y => $"{y}").ToArray();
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
            d.Grid("Số lượng đối tượng nhóm nguy cơ cao", full ? $"Nguồn số ước tính nhập tay · {Year}." : Need("số ước tính nhập tay hoặc báo cáo năm"),
                [34, 14, 39, 13], ["Đối tượng", "Ước tính", "Phương pháp / nguồn", "Năm"],
                Tt05Estimates.Groups.Select(g => new[] {g.Name,N(estimates.Value(Year,Key,"estimate."+g.Id).Value),
                    estimates.Typed(Year,Key,g.Id)?.Source ?? "",full ? $"{Year}" : ""}));
            d.H("5. Kết quả triển khai hoạt động xét nghiệm nhiễm mới (nếu có)");
            Empty("Kết quả xét nghiệm nhiễm mới", "báo cáo xét nghiệm nhiễm mới",
                ["Khẳng định dương tính tại tỉnh", "Mẫu yêu cầu xét nghiệm nhiễm mới", "Mẫu đã xét nghiệm", "Mẫu nhiễm mới RTRI", "Mẫu đã xét nghiệm tải lượng vi rút", "Ca nhiễm mới RITA"], cols[2..]);
            Empty("Phân bố ca nhiễm mới RITA theo địa chỉ hiện tại", "số ca RITA theo địa bàn", Areas, cols[1..]);
            d.H("6. Đánh giá chung về tình hình dịch tại địa phương");
            if (epi != null)
            {
                string Top(Func<CaseRecord, string> key)
                {
                    var g = people.Where(New).GroupBy(key).MaxBy(g => g.Count())!;
                    var before = people.Count(r => r.DxDate?.Year == Year - 1 && r.DxDate <= Cut.AddYears(-1) && key(r) == g.Key);
                    return $"{g.Key} ({N(g.Count())} so với {N(before)})";
                }
                d.Comment(Trend() + $" So với cùng kỳ {Year - 1}, các nhóm có nhiều ca phát hiện nhất kỳ này theo giới, tuổi và đường lây là {Top(r => r.Sex)}, {Top(r => ReportAge(r, false))} và {Top(r => r.Route)}.");
            }
            else d.Note(Need("HIV INFO để đánh giá xu hướng"));
            d.Text("Nguy cơ cảnh báo dịch");
            d.Space();
        }
    }
}
