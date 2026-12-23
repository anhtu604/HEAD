using Head.Engine.Tt05;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

public sealed partial class ProvinceWordTests
{
    private sealed partial class Sample
    {
        private void Goals()
        {
            d.H("7. Mạng lưới cơ sở dịch vụ");
            string Site(string name) => N(Annual("site." + name));
            d.Grid("Cơ sở cung cấp dịch vụ phòng, chống HIV/AIDS", full ? AnnualSource + " Bảng 4. OPC là cột ARV. Cơ sở cấp phát thuốc Methadone được ghi riêng." : Need("báo cáo năm TT05, Bảng 4"),
                [25, 14, 13, 16, 18, 14], ["Địa bàn", "ARV (OPC)", "VCT", "Điều trị MMT", "Cấp phát MMT", "PrEP"],
                [.. Areas.Select(a => new[] { a, "", "", "", "", "" }), ["Tổng cộng", Site("opc"), Site("vct"), Site("mmt"), Site("dispense"), Site("prep")]]);
            d.Note(Need("thống kê mạng lưới theo từng địa bàn"));
            d.H("8. Kết quả thực hiện chỉ tiêu được giao trong năm");
            var last = Last(1)[0];
            double? insurance = Annual("bhyt100.all") + Annual("bhyt95.all") + Annual("bhyt80.all");
            (string Name, double? Number)[] results = [
                ("NCMT nhận bơm kim tiêm",M("1.3",last)),("PNBD nhận bao cao su",M("1.7",last)),
                ("MSM nhận bao cao su",M("1.10",last)),("Đang điều trị Methadone",M("3.3",last)),
                ("Dùng PrEP ít nhất một lần",M("8.9",Now)),("Phát hiện mới HIV",NewCount),
                ("Lượt xét nghiệm HIV",M("2.171",Now)),("Đang điều trị ARV",M("4.65",last)),
                ("Có kết quả tải lượng định kỳ",M("4.86",Now)),("Tải lượng dưới ngưỡng",M("4.93",Now)),
                ("Người điều trị ARV có thẻ BHYT",insurance)];
            string[] Row((string Name, double? Number) r, int i)
            {
                var target = targets.GetValueOrDefault(Year)?[i];
                var year = i == 10 ? AnnualYear : Year;
                var progress = year == Year && target > 0 ? r.Number / target : null;
                return [N(i + 1), r.Name, N(target), N(r.Number) + (year != Year && r.Number.HasValue ? $" ({year})" : ""), Pct(progress)];
            }
            d.Grid($"Chỉ tiêu năm {Year} và kết quả {Period}", full ? Both + $" Kế hoạch giả năm {Year}. BHYT theo Bảng 6 năm {AnnualYear}, khác năm nên để trống tiến độ." :
                Tt + " " + Need("chỉ tiêu năm, HIV INFO cho dòng 6 và báo cáo năm cho dòng 11"),
                [8, 40, 15, 21, 16], ["STT", "Nội dung", "Chỉ tiêu", "Kết quả", "Tiến độ"], results.Select(Row));
            d.Note("Dòng 9 và 10 chỉ tính xét nghiệm hằng năm. Mục tiêu 95 thứ ba tính cả xét nghiệm sau 6 tháng và hằng năm.");
            if (insurance > M("4.65", new(AnnualYear, 4, 4)))
                d.Note($"Cần xem lại số có thẻ BHYT năm {AnnualYear} vì cao hơn số đang điều trị ARV cuối năm đó.");
            d.Page("III. Mục tiêu 95 – 95 – 95");
            var suppression = I("CS-06", Now);
            var tested = I("CS-07", Now);
            double?[] num = [epi?.Alive, full ? M("4.65", Now) : null, suppression.Num];
            double?[] den = [plhiv, epi?.Alive, suppression.Den];
            string[] Values(string title, Func<double, double, string> format) =>
                [title, .. Enumerable.Range(0, 3).Select(i => num[i] is double a && den[i] is > 0 ? format(a, den[i]!.Value) : "")];
            static double Goal(double n) => (double)Math.Ceiling(0.95m * (decimal)n);
            d.Grid("Kết quả thực hiện mục tiêu 95–95–95", full ? Both + $" Ước tính theo khảo sát giả năm {Year}." :
                Tt + " " + Need("HIV INFO cho hai cột đầu và số người nhiễm ước tính cho cột đầu"),
                [34, 22, 22, 22], ["Chỉ số", "Biết tình trạng HIV", "Điều trị ARV", "Tải lượng dưới 1.000 bản sao/ml"],
                [Values("Tử số / mẫu số",(a,b)=>N(a)+" / "+N(b)),Values("Kết quả",(a,b)=>Pct(a/b)),
                Values("So với mục tiêu (điểm %)",(a,b)=>ProvinceWord.Round(100*a/b-95,1).ToString("+0.0;-0.0;0.0",Vi)),
                Values("Số tuyệt đối cần đạt",(_,b)=>N(Goal(b)))]);
            d.Note("Mẫu số lần lượt là số người nhiễm ước tính, số còn sống và số có kết quả xét nghiệm tải lượng. Số cần đạt bằng 95% mẫu số, làm tròn lên.");
            var gaps = Values("", (a, b) => N(Math.Max(0, Goal(b) - a)));
            d.Comment((full ? $"Số người còn thiếu ở ba mục tiêu lần lượt là {gaps[1]}, {gaps[2]} và {gaps[3]}." :
                $"Mục tiêu thứ ba còn thiếu {gaps[3]} người.") +
                $" Độ phủ xét nghiệm tải lượng trong 4 quý gần nhất là {Rate(tested)} ({N(tested.Num)}/{N(tested.Den)})." + (tested.Num > tested.Den ? " Hai số này cần xem lại." : ""));
            d.H("IV. Ngân sách, kinh phí hoạt động chương trình PC HIV/AIDS tại tỉnh");
            string Fund(string source)
            {
                var amount = new[] { "prevent", "treat", "test", "me", "train" }.Aggregate((double?)0, (total, item) => total + Annual($"fund.{source}.{item}"));
                return ProvinceWord.Millions(amount);
            }
            d.Grid("Kinh phí hoạt động (triệu đồng)", full ? AnnualSource + " Bảng 5, quy đổi từ đồng sang triệu đồng." : Need("báo cáo năm TT05, Bảng 5"),
                [42, 30, 28], ["Nguồn kinh phí", $"Số tiền {AnnualYear}", "Tỷ lệ so với đề án"],
                [["Ngân sách địa phương", Fund("local"), ""], ["Viện trợ", Fund("aid"), ""], ["Dự án …", "", ""], ["Dự án …", "", ""]]);
            d.Note(Need("dự toán đề án, tên và kinh phí từng dự án"));
            static string Amount(string value) => value.EndsWith("đồng", StringComparison.Ordinal) ? value : value + " triệu đồng";
            if (full) d.Comment($"Năm {AnnualYear}, ngân sách địa phương là {Amount(Fund("local"))} và viện trợ là {Amount(Fund("aid"))}.");
            d.Page("V. Các tồn tại hiện nay của tỉnh và kiến nghị");
            d.H("1. Khó khăn tồn tại");
            d.Space(10);
            d.H("2. Kiến nghị của địa phương");
            d.Space(10);
        }
    }
}
