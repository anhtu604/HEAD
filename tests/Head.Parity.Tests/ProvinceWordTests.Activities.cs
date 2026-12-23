using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;

namespace Head.Parity.Tests;

public sealed partial class ProvinceWordTests
{
    private sealed partial class Sample
    {
        private void Activities()
        {
            d.Page("II. Kết quả hoạt động phòng chống HIV/AIDS");
            d.H("1. Triển khai giám sát ca bệnh, báo cáo định kỳ hoạt động phòng, chống HIV/AIDS");
            d.Grid("Triển khai HIV INFO", Need($"báo cáo triển khai của đơn vị trong {Period}"), [20, 16, 14, 18, 15, 17],
                ["Đơn vị", "Chức năng", "HIV INFO", "Phần mềm điều trị", "Tiến độ", "Rà soát trùng lặp"],
                Enumerable.Range(1, 5).Select(_ => new[] { "", "", "", "", "", "" }));
            foreach (var topic in new[] {"Cơ sở xét nghiệm khẳng định HIV", "Cơ sở xét nghiệm sàng lọc HIV",
                "Cơ sở điều trị HIV", "Rà soát và ghép nối dữ liệu điều trị với HIV INFO"})
            {
                d.Text(topic);
                d.Space();
            }
            d.H("2. Báo cáo kết quả triển khai báo cáo Thông tư số 05/2023/TT-BYT");
            d.Text("Phổ biến cho các đơn vị tuyến dưới");
            d.Space();
            d.Text("Triển khai phần mềm báo cáo trực tuyến xuống các tuyến dưới");
            d.Space();
            Harm();
            var quarters = Last(5);
            d.H("3.2. Điều trị MMT");
            Plot("Điều trị Methadone qua các quý", "column", quarters, [
                ("Đang điều trị",q => M("3.3",q)),("Bỏ điều trị",q => M("3.24",q))]);
            var q = quarters[^1];
            d.Comment($"Cuối {Label(q)} có {N(M("3.3", q))} người đang điều trị Methadone. Trong quý có {N(M("3.24", q))} người bỏ điều trị.");
            d.H("4. Hoạt động tư vấn xét nghiệm HIV");
            Plot("Lượt xét nghiệm và kết quả dương tính", quarters, [
                ("Lượt xét nghiệm",t => M("2.171",t)),("Lượt dương tính",t => M("2.174",t))], "Tỷ lệ HIV (+)", t => I("CS-01",t));
            var tests = I("CS-01", q);
            d.Comment(ProvinceWord.PartOf(tests.Num, tests.Den, $"{Label(q)} ghi nhận {N(tests.Num)} lượt dương tính trong {N(tests.Den)} lượt xét nghiệm.",
                $"{Label(q)} ghi {N(tests.Num)} lượt dương tính và {N(tests.Den)} lượt xét nghiệm.") + $" Quý trước có {N(M("2.174", quarters[^2]))} lượt dương tính.");
            d.H("Tư vấn, khẳng định dương tính và chuyển gửi");
            d.Text("Xét nghiệm tại cơ sở, tại cộng đồng và tự xét nghiệm");
            d.Space(4);
            Empty("Khẳng định dương tính và chuyển gửi", "sổ khẳng định và chuyển gửi của tỉnh. Bảng 2 chỉ đếm lượt xét nghiệm",
                ["Người có kết quả khẳng định dương tính tại tỉnh","Trong đó, người được chuyển gửi điều trị",
                "Bạn tình/bạn chích được chia sẻ","Bạn tình/bạn chích được xét nghiệm","Bạn tình/bạn chích được dự phòng PrEP"], $"{Year - 1}", Period);
            d.Space(4);
            TestsByGroup();
            Treatment();
            Prep();
        }

        private void Plot(string title, string kind, Tt05Span[] spans,
            (string Name, Func<Tt05Span, double?> Read)[] series, bool percent = false, string extra = "", int rates = 1)
        {
            var source = $"Nguồn TT05 · {Label(spans[0])} đến {Label(spans[^1])}. Quý kết thúc ngày 14 tháng cuối quý. " + extra;
            d.Chart(title, source, kind, [.. spans.Select(Label)],
                [.. series.Select(s => S(s.Name, spans.Select(s.Read)))], percent, rates: rates);
        }

        /// <summary>Cột số người và đường tỷ lệ trên trục phụ. Kỳ có mẫu số dưới 20 không vẽ điểm tỷ lệ, ghi tử số/mẫu số dưới biểu đồ.</summary>
        private void Plot(string title, Tt05Span[] spans, (string Name, Func<Tt05Span, double?> Read)[] bars,
            string rate, Func<Tt05Span, Tt05Result> ratio, string extra = "", (string Name, double Value)? goal = null)
        {
            (string, Func<Tt05Span, double?>)[] lines = [(rate, t => ratio(t) is { SmallDenominator: false } r ? r.Value : null),
                .. goal is { } g ? new (string, Func<Tt05Span, double?>)[] { (g.Name, _ => g.Value) } : []];
            Plot(title, "column-line", spans, [.. bars, .. lines], extra: extra, rates: lines.Length);
            var small = spans.Select(t => (t, R: ratio(t))).Where(p => p.R.SmallDenominator && p.R.Den > 0).ToList();
            if (small.Count > 0) d.Note($"Mẫu số dưới 20: {string.Join(", ", small.Select(p => $"{Label(p.t)} là {N(p.R.Num)}/{N(p.R.Den)}"))}.");
        }

        private void Harm()
        {
            d.H("3. Hoạt động can thiệp giảm hại");
            d.H("3.1. Hoạt động can thiệp giảm hại");
            var groups = Tt05Estimates.Groups;
            foreach (var t in new[] { Now.LastYear with { To = 4 }, Now })
            {
                ChartSeries Service(string name, int start) => S(name, groups.Select((_, i) => M($"1.{start + 3 * i}", t)));
                var source = $"Nguồn TT05, Bảng 1 và 2 · {Label(t)}, đến 14/{3 * t.To:00}/{t.Year}. ";
                if (full) source += t.IsYear ? $"Ước tính năm {t.Year} từ báo cáo năm và số nhập tay." : $"Ước tính nhập tay năm {t.Year}.";
                else source += Need("ước tính nhập tay hoặc báo cáo năm");
                d.Chart("Số người nhận từng dịch vụ · " + Label(t), source, "column", [.. groups.Select(g => g.Id)],
                    [S("Ước tính",groups.Select(g => estimates.Value(t.Year,Key,"estimate."+g.Id).Value)),
                    Service("Bơm kim tiêm",3),Service("Bao cao su",4),Service("Chất bôi trơn",5),
                    S("Xét nghiệm",groups.Select((_,i) => M($"2.{9+12*i}",t)))], cm: 5.4);
                d.Note("Một người có thể nhận nhiều dịch vụ, không cộng các cột. Bảng 1 và 2 đếm người sử dụng ma túy và người bán dâm, rộng hơn nhóm nghiện chích ma túy (NCMT) và phụ nữ bán dâm (PNBD) dùng để ước tính.");
            }
            d.Comment($"Trong {Period}, {N(M("1.3", Now))} người sử dụng ma túy nhận bơm kim tiêm và {N(M("1.7", Now))} người bán dâm nhận bao cao su.");
            d.H("Số người theo nhóm và dịch vụ");
            foreach (var t in new[] { Now.LastYear with { To = 4 }, Now })
            {
                string[] Row((string Id, string Name) g, int i) =>
                    [g.Id,N(estimates.Value(t.Year,Key,"estimate."+g.Id).Value),N(M($"1.{3+3*i}",t)),
                     N(M($"1.{4+3*i}",t)),N(M($"1.{5+3*i}",t)),N(M($"2.{9+12*i}",t))];
                d.Grid("Số người nhận dịch vụ · " + Label(t), $"Nguồn TT05 · Bảng 1 và 2 đến 14/{3 * t.To:00}/{t.Year}. " +
                    (full ? "Ước tính theo năm, ưu tiên số nhập tay." : Need("số ước tính theo nhóm")),
                    [15, 16, 18, 16, 18, 17], ["Nhóm", "Ước tính", "Bơm kim tiêm", "Bao cao su", "Chất bôi trơn", "Xét nghiệm"], groups.Select(Row));
            }
            d.Note("NCMT và PNBD là nhóm ước tính. Các cột dịch vụ tương ứng ghi người sử dụng ma túy và người bán dâm. MSM là nam quan hệ tình dục đồng giới, TG là người chuyển đổi giới tính.");
            d.Space();
            if (!full) return;
            var year = Tt05Span.FromStart(Year - 1, 4);
            d.H("Độ bao phủ dịch vụ giảm hại cả năm " + year.Year);
            string Coverage(string group, string service) => Rate(I("CS-03", year, group + "." + service));
            d.Grid("Độ bao phủ theo từng dịch vụ", $"Nguồn TT05 quý IV/{year.Year}, báo cáo năm và số ước tính nhập tay năm {year.Year}.",
                [24, 18, 20, 18, 20], ["Nhóm", "Ước tính", "Bơm kim tiêm", "Bao cao su", "Chất bôi trơn"],
                groups.Select(g => new[] {g.Id,N(estimates.Value(year.Year,Key,"estimate."+g.Id).Value),
                    Coverage(g.Id,"BKT"),Coverage(g.Id,"BCS"),Coverage(g.Id,"CBT")}));
            foreach (var g in groups)
                d.Text(g.Name + " · " + (estimates.Typed(year.Year, Key, g.Id)?.Note ?? $"Báo cáo năm {year.Year}, Bảng 3."));
            d.Note(estimates.FileNote(year.Year, Key) ?? "");
            d.Note("Mỗi tỷ lệ dùng số người nhận riêng dịch vụ ở Bảng 1 chia cho số ước tính của nhóm. Phạm vi hai nhóm đầu khác nhau giữa tử số và mẫu số.");
            d.Comment($"Năm {year.Year}, có {N(M("1.3", year))} người sử dụng ma túy nhận bơm kim tiêm. Số ước tính nhóm nghiện chích ma túy là {N(estimates.Value(year.Year, Key, "estimate.NCMT").Value)} người.");
        }

        /// <summary>Một bảng cho 4 quý liên tiếp gần nhất: cộng lượt của các quý rồi mới chia.</summary>
        private void TestsByGroup()
        {
            var quarters = Last(4);
            string from = Label(quarters[0]), to = Label(quarters[^1]);
            d.H($"Kết quả tư vấn xét nghiệm HIV theo nhóm · {from} đến {to}");
            Tt05Result Four(string id, string? variant = null) => data.LastQuarters(id, Now.End, 4, [Unit], variant);
            var groups = Tt05IndicatorSet.Default["CS-01"].Variants.Where(g => g.Id is not ("PNMT_THAIKY" or "PNMT_DE"));
            string[] Row(Tt05Variant v)
            {
                var positive = Four("CS-01", v.Id);
                var share = Four("CS-02", v.Id);
                return [v.Label, N(share.Num), Rate(share), N(positive.Num), Rate(positive)];
            }
            d.Grid($"Lượt xét nghiệm và kết quả dương tính theo nhóm, {from} đến {to}", $"Nguồn TT05 · Bảng 2, cộng 4 quý {from} đến {to}, chốt 14/{3 * Quarter:00}/{Year}.",
                [36, 16, 16, 16, 16], ["Đối tượng", "Lượt xét nghiệm", "Tỷ trọng", "Lượt dương tính", "Tỷ lệ HIV (+)"], groups.Select(Row));
            d.Note("Tỷ trọng tính trên tổng lượt xét nghiệm. Tỷ lệ HIV (+) tính trên lượt xét nghiệm của từng dòng.");
            var all = Four("CS-01");
            d.Comment(ProvinceWord.PartOf(all.Num, all.Den,
                $"Từ {from} đến {to} có {N(all.Num)} lượt dương tính trong {N(all.Den)} lượt xét nghiệm, chiếm {Rate(all)}.",
                $"Từ {from} đến {to} ghi {N(all.Num)} lượt dương tính và {N(all.Den)} lượt xét nghiệm."));
        }

        private void Treatment()
        {
            d.H("5. Hoạt động điều trị ARV");
            d.H("5.1. Điều trị ARV");
            Plot("Kết quả điều trị ARV toàn tỉnh", "column", Years, [("Đang điều trị",t=>M("4.65",t)),
                ("Mới điều trị",t=>M("4.23",t)),("Bỏ trị và tử vong",t=>M("4.51",t)+M("4.58",t))]);
            d.Comment($"Đến 14/{3 * Quarter:00}/{Year}, có {N(M("4.65", Now))} người đang điều trị ARV. Trong {Period} có {N(M("4.23", Now))} người bắt đầu điều trị.");
            d.H("Kết quả điều trị ARV tại từng cơ sở");
            var sites = data.Series.Facilities(Key);
            string[] Facility(Tt05UnitKey u)
            {
                string Ratio(string code) => Rate(data.Indicator(code, Now, [u]));
                return [u.Facility?.Replace(Key,Province,StringComparison.Ordinal) ?? "Tổng",N(data.Measure("4.65",Now,[u]).Value),
                    N(data.Measure("4.23",Now,[u]).Value),"",Ratio("CS-05"),Ratio("CS-06")];
            }
            d.Grid("Điều trị ARV theo cơ sở", Tt + " Tệp liệt kê cơ sở, Bảng 4.", [28, 13, 12, 16, 16, 15],
                ["Cơ sở", "Đang ARV", "Mới ARV", "Tỷ lệ điều trị trong ngày", "Bỏ trị / tử vong", "TLVR < 1.000"],
                [.. sites.Select(Facility).Where(row => row.Skip(1).Any(v => v.Length > 0)), Facility(Unit)]);
            // Dòng "Tổng" lấy từ dòng tỉnh, không cộng lại các cơ sở.
            string?[] gaps = [.. new[] { ("Đang ARV", "4.65"), ("Mới ARV", "4.23") }.Select(p =>
                ProvinceWord.Gap(p.Item1, M(p.Item2, Now), sites.Select(u => data.Measure(p.Item2, Now, [u]).Value)))];
            if (gaps.Any(g => g != null)) d.Note($"Dòng \"Tổng\" lấy từ dòng tỉnh. {string.Join(". ", gaps.OfType<string>())}.");
            d.Note(Need("thông tin điều trị trong ngày (CS-04 tạm bỏ)") + " Bỏ trị và tử vong tính trên số điều trị đầu kỳ. Tỷ lệ dưới 1.000 bản sao/ml tính trên số có kết quả tải lượng. Mẫu số dưới 20 hiển thị tử số/mẫu số.");
            d.H("5.2. Điều trị dự phòng lây truyền mẹ con");
            Plot("Xét nghiệm PCR lần 1 ở trẻ dưới 18 tháng", Years, [("Trẻ được xét nghiệm",t=>M("7.3",t)),
                ("Dương tính",t=>M("7.5",t))], "Tỷ lệ dương tính", t => I("CS-09b",t));
            var pcr = I("CS-09b", Now);
            d.Comment(ProvinceWord.PartOf(pcr.Num, pcr.Den, $"Trong {Period}, có {N(pcr.Num)} trẻ có kết quả dương tính trong {N(pcr.Den)} trẻ xét nghiệm PCR lần đầu.",
                $"Trong {Period}, báo cáo ghi {N(pcr.Num)} trẻ dương tính và {N(pcr.Den)} trẻ xét nghiệm PCR lần đầu."));
            d.H("5.3. Điều trị dự phòng Lao/HIV");
            Plot("BN mới bắt đầu ARV được điều trị LTA", Years, [("Mới điều trị ARV",t=>I("CS-08",t).Den),("Được điều trị LTA",t=>I("CS-08",t).Num)],
                "Tỷ lệ điều trị LTA", t => I("CS-08",t), "Số bắt đầu điều trị lao tiềm ẩn chia cho số bắt đầu ARV trong kỳ.", ("Mục tiêu 90%", 0.9));
            var lta = I("CS-08", Now);
            d.Comment(ProvinceWord.PartOf(lta.Num, lta.Den, $"Trong {Period}, có {N(lta.Den)} người mới điều trị ARV, trong đó {N(lta.Num)} người được điều trị lao tiềm ẩn.",
                $"Trong {Period}, có {N(lta.Den)} người mới điều trị ARV và {N(lta.Num)} người được điều trị lao tiềm ẩn."));
            d.H("Điều trị lao ở người đang điều trị ARV");
            Plot("Điều trị lao ở người mắc lao", Years, [("Chẩn đoán mắc lao",t=>I("QD-T57",t).Den),("Được điều trị lao",t=>I("QD-T57",t).Num)],
                "Tỷ lệ điều trị lao", t => I("QD-T57", t),
                "Mỗi tỉnh và quý lấy số nhỏ hơn giữa số chẩn đoán mắc lao và số bắt đầu điều trị lao. Cộng các số này rồi chia tổng số chẩn đoán mắc lao.");
            var tb = I("QD-T57", Now);
            d.Comment($"Trong {Period}, có {N(tb.Den)} người được chẩn đoán mắc lao. Số được điều trị lao, sau giới hạn ở từng quý, là {N(tb.Num)}.");
            d.H("5.4. Điều trị đồng nhiễm HIV/Viêm gan C");
            d.Grid("Đồng nhiễm và điều trị viêm gan C", full ? AnnualSource + " Bảng 2." : Need("báo cáo năm TT05, Bảng 2"),
                [68, 32], ["Nội dung", $"Năm {AnnualYear}"], [["Đồng nhiễm HIV và viêm gan C",N(Annual("hcv.all"))],
                ["Bắt đầu điều trị viêm gan C",N(Annual("hcvTreated.all"))]]);
            if (full) d.Comment(ProvinceWord.PartOf(Annual("hcvTreated.all"), Annual("hcv.all"),
                $"Năm {AnnualYear} có {N(Annual("hcv.all"))} người đồng nhiễm, trong đó {N(Annual("hcvTreated.all"))} người bắt đầu điều trị viêm gan C.",
                $"Năm {AnnualYear} có {N(Annual("hcv.all"))} người đồng nhiễm và {N(Annual("hcvTreated.all"))} người bắt đầu điều trị viêm gan C."));
            else d.Space();
        }

        private void Prep()
        {
            d.H("6. Điều trị PrEP");
            d.Chart("Khách hàng dùng PrEP ít nhất một lần theo nhóm", Tt + " Bảng 8.", "pie", ["NCMT", "MSM", "PNBD", "TG", "Khác"],
                [S("Khách hàng", Enumerable.Range(10, 5).Select(c => M($"8.{c}", Now)))], cm: 7.4);
            Plot("Khách hàng đang sử dụng PrEP cuối quý", "line", Last(6), [("Khách hàng", t => M("8.15", t))]);
            d.Comment($"Cuối {Label(Last(1)[0])} có {N(M("8.15", Now))} người đang sử dụng PrEP, so với {N(M("8.15", Last(2)[0]))} người cuối quý trước.");
            d.H("Kết quả điều trị PrEP tại tỉnh " + Province);
            if (full) Plot("Chỉ tiêu năm và số dùng PrEP ít nhất một lần", "column", Years, [
                ("Chỉ tiêu năm",t=>targets[t.Year][4]),("Kết quả",t=>M("8.9",t))], extra: "Chỉ tiêu theo kế hoạch năm giả lập.");
            else d.Note(Need("tệp chỉ tiêu năm để so với kết quả PrEP"));
            Plot("Sử dụng PrEP theo kỳ báo cáo", "column", Years, [("Ít nhất một lần", t => M("8.9", t)), ("Đang dùng", t => M("8.15", t)), ("Mới", t => M("8.3", t))]);
            d.Comment(ProvinceWord.PartOf(M("8.3", Now), M("8.9", Now),
                $"Trong {Period}, {N(M("8.9", Now))} người dùng PrEP ít nhất một lần, trong đó {N(M("8.3", Now))} người bắt đầu dùng.",
                $"Trong {Period}, có {N(M("8.9", Now))} người dùng PrEP ít nhất một lần và {N(M("8.3", Now))} người bắt đầu dùng."));
        }
    }
}
