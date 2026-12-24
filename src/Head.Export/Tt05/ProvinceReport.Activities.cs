using Head.Engine.Tt05;
using Head.Export.Nd30;

namespace Head.Export.Tt05;

public sealed partial class ProvinceReport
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

        var quarters = f.Last(5);
        var q = quarters[^1];
        d.H("3.2. Điều trị MMT");
        Plot("Điều trị Methadone qua các quý", "column", quarters, "Bảng 3", [("Đang điều trị", t => M("3.3", t)), ("Bỏ điều trị", t => M("3.24", t))]);
        Say("điều trị Methadone", $"Cuối {Label(q)} có {N(M("3.3", q).Value)} người đang điều trị Methadone. Trong quý có {N(M("3.24", q).Value)} người bỏ điều trị.", M("3.3", q), M("3.24", q));

        d.H("4. Hoạt động tư vấn xét nghiệm HIV");
        Plot("Lượt xét nghiệm và kết quả dương tính", quarters, "Bảng 2", [("Lượt xét nghiệm", t => M("2.171", t)), ("Lượt dương tính", t => M("2.174", t))],
            "Tỷ lệ HIV (+)", t => I("CS-01", t));
        var tests = I("CS-01", q);
        if (Late(tests)) d.Note(Without("lượt xét nghiệm của quý", q.End));
        Say(ProvinceWord.PartOf(tests.Num, tests.Den, $"{Label(q)} ghi nhận {N(tests.Num)} lượt dương tính trong {N(tests.Den)} lượt xét nghiệm.",
            $"{Label(q)} ghi {N(tests.Num)} lượt dương tính và {N(tests.Den)} lượt xét nghiệm.")
            + (M("2.174", quarters[^2]).Value is { } earlier ? $" Quý trước có {N(earlier)} lượt dương tính." : ""), tests.Num, tests.Den);
        d.H("Tư vấn, khẳng định dương tính và chuyển gửi");
        d.Text("Xét nghiệm tại cơ sở, tại cộng đồng và tự xét nghiệm");
        d.Space(4);
        Empty("Khẳng định dương tính và chuyển gửi", $"sổ khẳng định và chuyển gửi của {Place}. Bảng 2 chỉ đếm lượt xét nghiệm",
            [$"Người có kết quả khẳng định dương tính tại {Place}", "Trong đó, người được chuyển gửi điều trị",
            "Bạn tình/bạn chích được chia sẻ","Bạn tình/bạn chích được xét nghiệm","Bạn tình/bạn chích được dự phòng PrEP"], $"{Year - 1}", Period);
        d.Space(4);
        TestsByGroup();
        Treatment();
        Prep();
    }

    private string Label(Tt05Span span, bool partial) => Label(span) + (partial ? "*" : "");

    /// <summary>Biểu đồ số lượng theo kỳ. Kỳ cộng thiếu quý có dấu * và ghi chú thiếu quý nào.</summary>
    private void Plot(string title, string kind, Tt05Span[] spans, string sheet,
        (string Name, Func<Tt05Span, Tt05Result> Read)[] series, string extra = "", ChartSeries[]? lines = null)
    {
        var table = series.Select(s => (s.Name, Values: spans.Select(s.Read).ToArray())).ToArray();
        var missing = spans.Select((_, i) => table.Select(t => t.Values[i]).Where(r => r.Value is not null).SelectMany(r => r.MissingQuarters).Distinct().Order().ToList()).ToArray();
        var shown = Enumerable.Range(0, spans.Length).Where(i => table.Any(t => t.Values[i].Value is not null)).Select(i => spans[i]).ToArray();
        var source = shown.Length == 0 ? "" : $"Nguồn TT05, {sheet} · {(shown.Length == 1 ? Label(shown[0]) : $"{Label(shown[0])} đến {Label(shown[^1])}")}. Quý kết thúc ngày 14 tháng cuối quý. " + extra;
        ChartSeries[] all = [.. table.Select(t => S(t.Name, t.Values.Select(r => r.Value))), .. lines ?? []];
        if (!d.Chart(title, source, kind, [.. spans.Select((t, i) => Label(t, missing[i].Count > 0))], all, rates: Math.Max(1, lines?.Length ?? 0)))
        {
            d.Note($"{title}: " + char.ToLowerInvariant(Need("")[0]) + Need($"{NeedQuarterly}, {sheet}")[1..]);
            return;
        }

        var partial = spans.Select((t, i) => (t, Names: Names(missing[i]))).Where(p => p.Names.Length > 0).ToList();
        // Số cộng dồn và số cuối kỳ của kỳ nhiều quý: thiếu quý cuối thì cột để trống.
        foreach (var (t, i) in spans.Select((t, i) => (t, i)).Where(p => !p.t.Single))
            if (table.Where(s => s.Values[i].Reason == Tt05ProvinceFigures.NoEnd).Select(s => $"\"{s.Name}\"").ToList() is { Count: > 0 } blank)
                d.Note($"{Label(t)}: " + Without(string.Join(", ", blank), t.End));
        if (partial.Count > 0) d.Note($"* {string.Join(". ", partial.Select(p => $"{Label(p.t)} thiếu {p.Names}, số chỉ gồm các quý đã có"))}.");
    }

    /// <summary>
    /// Cột số người và đường tỷ lệ trên trục phụ. Kỳ có mẫu số dưới 20 không vẽ điểm tỷ lệ, ghi tử số/mẫu số dưới biểu đồ. Chỉ còn một
    /// điểm thì không vẽ đường, tỷ lệ đó cũng ghi ở dưới.
    /// </summary>
    private void Plot(string title, Tt05Span[] spans, string sheet, (string Name, Func<Tt05Span, Tt05Result> Read)[] bars,
        string rate, Func<Tt05Span, Tt05Result> ratio, string extra = "", (string Name, double Value)? goal = null)
    {
        var rates = spans.Select(ratio).ToArray();
        double?[] points = [.. rates.Select(r => r.SmallDenominator ? null : r.Value)];
        var line = points.Count(p => p is not null) > 1;
        ChartSeries[] lines = !line ? [] : goal is not { } g ? [S(rate, points)] : [S(rate, points), S(g.Name, rates.Select(r => r.Value is null ? null : (double?)g.Value))];
        Plot(title, line ? "column-line" : "column", spans, sheet, bars, extra, lines);
        var small = spans.Zip(rates).Where(p => p.Second.SmallDenominator && p.Second.Den > 0).ToList();
        if (small.Count > 0) d.Note($"Mẫu số dưới 20: {string.Join(", ", small.Select(p => $"{Label(p.First)} là {N(p.Second.Num)}/{N(p.Second.Den)}"))}.");
        if (!line && Array.FindIndex(points, p => p is not null) is >= 0 and var only)
            d.Note($"{rate} {Label(spans[only])} là {Rate(rates[only])} ({N(rates[only].Num)}/{N(rates[only].Den)}). Chỉ có một kỳ tính được tỷ lệ nên không vẽ đường.{(goal is { } aim ? " " + aim.Name + "." : "")}");
    }

    /// <summary>Số ước tính của năm lấy từ đâu; nhóm nào chưa có thì nêu tên.</summary>
    private string EstimateSource(int year)
    {
        var typed = Tt05Estimates.Groups.Where(g => input.Estimates.Typed(year, input.Key, g.Id) is not null).Select(g => g.Id).ToList();
        var lacking = Tt05Estimates.Groups.Where(g => f.Estimate(year, g.Id) is null).Select(g => g.Id).ToList();
        var filed = Tt05Estimates.Groups.Select(g => g.Id).Except(typed).Except(lacking).ToList();
        if (lacking.Count == Tt05Estimates.Groups.Count) return Need($"số ước tính năm {year}, nhập tay hoặc báo cáo năm");
        List<string> parts = [];
        if (typed.Count > 0) parts.Add($"nhập tay ({string.Join(", ", typed)})");
        if (filed.Count > 0) parts.Add($"báo cáo năm ({string.Join(", ", filed)})");
        return $"Số ước tính năm {year}: {string.Join(" và ", parts)}." + (lacking.Count > 0 ? " " + Need($"số ước tính năm {year} của {string.Join(", ", lacking)}") : "");
    }

    private void Harm()
    {
        d.H("3. Hoạt động can thiệp giảm hại");
        d.H("3.1. Hoạt động can thiệp giảm hại");
        var groups = Tt05Estimates.Groups;
        Tt05Span[] spans = [Now.LastYear with { To = 4 }, Now];

        // Bảng 1 mỗi nhóm ba cột: bơm kim tiêm, bao cao su, chất bôi trơn. Bảng 2: lượt người được xét nghiệm của nhóm.
        Tt05Result Service(Tt05Span t, int group, int service) => service == 3 ? M($"2.{9 + (12 * group)}", t) : M($"1.{3 + (3 * group) + service}", t);
        Tt05Result[] Services(Tt05Span t) => [.. Enumerable.Range(0, 4).SelectMany(g => Enumerable.Range(0, 4).Select(s => Service(t, g, s)))];
        bool Reported(Tt05Span t) => Services(t).Any(r => r.Value is not null);
        string Source(Tt05Span t) => (Reported(t) ? $"Nguồn TT05, Bảng 1 và 2 · {Label(t)}, đến {QuarterEnd(t)}." : Need($"{NeedQuarterly} năm {t.Year}, Bảng 1 và 2"))
            + " " + EstimateSource(t.Year) + Lack(Services(t))
            + (Services(t).Any(r => r.Reason == Tt05ProvinceFigures.NoEnd) ? $" Bảng 1 ghi số cộng dồn nên ba cột bơm kim tiêm, bao cao su, chất bôi trơn để trống vì thiếu số {Label(t.End)}." : "");
        foreach (var t in spans)
        {
            if (!Reported(t))
            {
                d.Note($"Số người nhận từng dịch vụ {Label(t)}. " + Need($"{NeedQuarterly} năm {t.Year}, Bảng 1 và 2"));
                continue;
            }
            ChartSeries Bar(string name, int service) => S(name, groups.Select((_, i) => Service(t, i, service).Value));
            d.Chart("Số người nhận từng dịch vụ · " + Label(t), Source(t), "column", [.. groups.Select(g => g.Id)],
                [S("Ước tính", groups.Select(g => f.Estimate(t.Year, g.Id))), Bar("Bơm kim tiêm", 0), Bar("Bao cao su", 1), Bar("Chất bôi trơn", 2), Bar("Xét nghiệm", 3)], cm: 5.4);
            d.Note("Một người có thể nhận nhiều dịch vụ, không cộng các cột. Bảng 1 và 2 đếm người sử dụng ma túy và người bán dâm, rộng hơn nhóm nghiện chích ma túy (NCMT) và phụ nữ bán dâm (PNBD) dùng để ước tính.");
        }
        var (needles, condoms) = (M("1.3", Now), M("1.7", Now));
        Say("nhận bơm kim tiêm, bao cao su", $"Trong {When(needles, condoms)}, {N(needles.Value)} người sử dụng ma túy nhận bơm kim tiêm và {N(condoms.Value)} người bán dâm nhận bao cao su.", needles, condoms);
        d.H("Số người theo nhóm và dịch vụ");
        foreach (var t in spans)
            d.Grid("Số người nhận dịch vụ · " + Label(t), Source(t),
                [15, 16, 18, 16, 18, 17], ["Nhóm", "Ước tính", "Bơm kim tiêm", "Bao cao su", "Chất bôi trơn", "Xét nghiệm"],
                groups.Select((g, i) => (string[])[g.Id, N(f.Estimate(t.Year, g.Id)), .. Enumerable.Range(0, 4).Select(s => N(Service(t, i, s).Value))]));
        d.Note("NCMT và PNBD là nhóm ước tính. Các cột dịch vụ tương ứng ghi người sử dụng ma túy và người bán dâm. MSM là nam quan hệ tình dục đồng giới, TG là người chuyển đổi giới tính.");
        d.Space();

        // Độ bao phủ chỉ chia khi số ước tính cùng năm với số người nhận dịch vụ (QĐ-T34).
        var year = f.CoverageYear;
        if (groups.All(g => f.Estimate(year.Year, g.Id) is null))
        {
            d.Note($"Độ bao phủ dịch vụ giảm hại năm {year.Year}. " + Need($"số ước tính năm {year.Year}, nhập tay hoặc báo cáo năm"));
            return;
        }
        d.H("Độ bao phủ dịch vụ giảm hại cả năm " + year.Year);
        string Coverage(string group, string service) => Rate(I("CS-03", year, group + "." + service));
        d.Grid("Độ bao phủ theo từng dịch vụ", (f.HasQuarter(year.End) ? $"Nguồn TT05 quý IV/{year.Year}, Bảng 1." : Need($"{NeedQuarterly} quý IV/{year.Year}")) + " " + EstimateSource(year.Year),
            [24, 18, 20, 18, 20], ["Nhóm", "Ước tính", "Bơm kim tiêm", "Bao cao su", "Chất bôi trơn"],
            groups.Select(g => new[] { g.Id, N(f.Estimate(year.Year, g.Id)), Coverage(g.Id, "BKT"), Coverage(g.Id, "BCS"), Coverage(g.Id, "CBT") }));
        foreach (var g in groups.Where(g => f.Estimate(year.Year, g.Id) is not null))
            d.Text(g.Name + " · " + (input.Estimates.Typed(year.Year, input.Key, g.Id)?.Note ?? $"Báo cáo năm {year.Year}, Bảng 3."));
        if (f.HasAnnual && input.Estimates.FileNote(year.Year, input.Key) is { } note) d.Note(note);
        d.Note("Mỗi tỷ lệ dùng số người nhận riêng dịch vụ ở Bảng 1 chia cho số ước tính của nhóm. Phạm vi hai nhóm đầu khác nhau giữa tử số và mẫu số.");
        var (given, people) = (M("1.3", Tt05Span.OfQuarter(year.Year, 4)).Value, f.Estimate(year.Year, "NCMT"));
        Say($"Năm {year.Year}, có {N(given)} người sử dụng ma túy nhận bơm kim tiêm. Số ước tính nhóm nghiện chích ma túy là {N(people)} người.", given, people);
    }

    /// <summary>Một bảng cho 4 quý liên tiếp gần nhất: cộng lượt của các quý rồi mới chia.</summary>
    private void TestsByGroup()
    {
        var quarters = f.Last(4);
        string from = Label(quarters[0]), to = Label(quarters[^1]);
        d.H($"Kết quả tư vấn xét nghiệm HIV theo nhóm · {from} đến {to}");
        var groups = Tt05IndicatorSet.Default["CS-01"].Variants.Where(g => g.Id is not ("PNMT_THAIKY" or "PNMT_DE"))
            .Select(v => (v.Label, Share: f.FourQuarters("CS-02", v.Id), Positive: f.FourQuarters("CS-01", v.Id))).ToList();
        var missing = Names(groups.SelectMany(g => g.Share.MissingQuarters.Concat(g.Positive.MissingQuarters)));
        d.Grid($"Lượt xét nghiệm và kết quả dương tính theo nhóm, {from} đến {to}",
            missing.Length > 0 ? Need($"{NeedQuarterly}, Bảng 2 của {missing}") + " Bảng này chỉ tính khi đủ 4 quý liên tiếp."
                : $"Nguồn TT05 · Bảng 2, cộng 4 quý {from} đến {to}, chốt {QuarterEnd(Now)}.",
            [36, 16, 16, 16, 16], ["Đối tượng", "Lượt xét nghiệm", "Tỷ trọng", "Lượt dương tính", "Tỷ lệ HIV (+)"],
            groups.Select(g => new[] { g.Label, N(g.Share.Num), Rate(g.Share), N(g.Positive.Num), Rate(g.Positive) }));
        d.Note("Tỷ trọng tính trên tổng lượt xét nghiệm. Tỷ lệ HIV (+) tính trên lượt xét nghiệm của từng dòng.");
        var all = f.FourQuarters("CS-01");
        Say(ProvinceWord.PartOf(all.Num, all.Den,
            $"Từ {from} đến {to} có {N(all.Num)} lượt dương tính trong {N(all.Den)} lượt xét nghiệm, chiếm {Rate(all)}.",
            $"Từ {from} đến {to} ghi {N(all.Num)} lượt dương tính và {N(all.Den)} lượt xét nghiệm."), all.Num, all.Den);
    }

    private void Treatment()
    {
        d.H("5. Hoạt động điều trị ARV");
        d.H("5.1. Điều trị ARV");
        Plot("Kết quả điều trị ARV toàn " + Place, "column", Years, "Bảng 4", [("Đang điều trị", t => M("4.65", t)), ("Mới điều trị", t => M("4.23", t)), ("Bỏ trị và tử vong", f.Lost)]);
        var (onArv, started) = (M("4.65", Quarter), M("4.23", Now));
        Say("đang điều trị ARV", $"Đến {QuarterEnd(Now)}, có {N(onArv.Value)} người đang điều trị ARV. Trong {When(started)} có {N(started.Value)} người bắt đầu điều trị.", onArv, started);

        d.H("Kết quả điều trị ARV tại từng cơ sở");
        var sites = f.Facilities;
        string[] Facility(Tt05UnitKey? u) =>
            [u?.Facility?.Replace(input.Key, Province, StringComparison.Ordinal) ?? "Tổng", N(f.Count("4.65", Quarter, u).Value),
                N(f.Count("4.23", Now, u).Value), "", Rate(f.Rate("CS-05", Now, at: u)), Rate(f.Rate("CS-06", Now, at: u))];
        d.Grid("Điều trị ARV theo cơ sở", (quarterly ? Tt + " Bảng 4." : Need(NeedQuarterly + ", Bảng 4")) + (sites.Count == 0 ? " " + Need("tệp TT05 liệt kê cơ sở để có số từng cơ sở") : "")
            + (Late(onArv) ? $" Cột Đang ARV để trống vì thiếu số {Label(Now.End)}." : ""), [28, 13, 12, 16, 16, 15],
            ["Cơ sở", "Đang ARV", "Mới ARV", "Tỷ lệ điều trị trong ngày", "Bỏ trị / tử vong", "TLVR < 1.000"],
            [.. sites.Select(u => Facility(u)).Where(row => row.Skip(1).Any(v => v.Length > 0)), Facility(null)]);
        // Dòng "Tổng" lấy từ dòng tỉnh, không cộng lại các cơ sở.
        string?[] gaps = [.. new[] { ("Đang ARV", "4.65", Quarter), ("Mới ARV", "4.23", Now) }.Select(p =>
            ProvinceWord.Gap(p.Item1, M(p.Item2, p.Item3).Value, sites.Select(u => f.Count(p.Item2, p.Item3, u).Value)))];
        if (gaps.Any(g => g != null)) d.Note($"Dòng \"Tổng\" lấy từ dòng tỉnh. {string.Join(". ", gaps.OfType<string>())}.");
        d.Note(Need("thông tin điều trị trong ngày (CS-04 tạm bỏ)") + " Bỏ trị và tử vong tính trên số điều trị đầu kỳ. Tỷ lệ dưới 1.000 bản sao/ml tính trên số có kết quả tải lượng. Mẫu số dưới 20 hiển thị tử số/mẫu số.");

        d.H("5.2. Điều trị dự phòng lây truyền mẹ con");
        Plot("Xét nghiệm PCR lần 1 ở trẻ dưới 18 tháng", Years, "Bảng 7", [("Trẻ được xét nghiệm", t => M("7.3", t)), ("Dương tính", t => M("7.5", t))],
            "Tỷ lệ dương tính", t => I("CS-09b", t));
        var pcr = I("CS-09b", Now);
        Say(ProvinceWord.PartOf(pcr.Num, pcr.Den, $"Trong {When(pcr)}, có {N(pcr.Num)} trẻ có kết quả dương tính trong {N(pcr.Den)} trẻ xét nghiệm PCR lần đầu.",
            $"Trong {When(pcr)}, báo cáo ghi {N(pcr.Num)} trẻ dương tính và {N(pcr.Den)} trẻ xét nghiệm PCR lần đầu."), pcr.Num, pcr.Den);

        d.H("5.3. Điều trị dự phòng Lao/HIV");
        Tt05Result Side(string id, Tt05Span t, bool num) => I(id, t) is var r ? r with { Value = num ? r.Num : r.Den } : r;
        Plot("BN mới bắt đầu ARV được điều trị LTA", Years, "Bảng 4 và 5", [("Mới điều trị ARV", t => Side("CS-08", t, false)), ("Được điều trị LTA", t => Side("CS-08", t, true))],
            "Tỷ lệ điều trị LTA", t => I("CS-08", t), "Số bắt đầu điều trị lao tiềm ẩn chia cho số bắt đầu ARV trong kỳ.", ("Mục tiêu 90%", 0.9));
        var lta = I("CS-08", Now);
        Say(ProvinceWord.PartOf(lta.Num, lta.Den, $"Trong {When(lta)}, có {N(lta.Den)} người mới điều trị ARV, trong đó {N(lta.Num)} người được điều trị lao tiềm ẩn.",
            $"Trong {When(lta)}, có {N(lta.Den)} người mới điều trị ARV và {N(lta.Num)} người được điều trị lao tiềm ẩn."), lta.Num, lta.Den);
        d.H("Điều trị lao ở người đang điều trị ARV");
        Plot("Điều trị lao ở người mắc lao", Years, "Bảng 5", [("Chẩn đoán mắc lao", t => Side("QD-T57", t, false)), ("Được điều trị lao", t => Side("QD-T57", t, true))],
            "Tỷ lệ điều trị lao", t => I("QD-T57", t),
            "Mỗi tỉnh và quý lấy số nhỏ hơn giữa số chẩn đoán mắc lao và số bắt đầu điều trị lao. Cộng các số này rồi chia tổng số chẩn đoán mắc lao.");
        var tb = I("QD-T57", Now);
        Say($"Trong {When(tb)}, có {N(tb.Den)} người được chẩn đoán mắc lao. Số được điều trị lao, sau giới hạn ở từng quý, là {N(tb.Num)}.", tb.Num, tb.Den);

        d.H("5.4. Điều trị đồng nhiễm HIV/Viêm gan C");
        var (hcv, treated) = (f.Annual("hcv.all"), f.Annual("hcvTreated.all"));
        d.Grid("Đồng nhiễm và điều trị viêm gan C", Filed("Bảng 2", hcv, treated),
            [68, 32], ["Nội dung", $"Năm {f.AnnualYear}"], [["Đồng nhiễm HIV và viêm gan C", N(hcv)], ["Bắt đầu điều trị viêm gan C", N(treated)]]);
        Say(ProvinceWord.PartOf(treated, hcv,
            $"Năm {f.AnnualYear} có {N(hcv)} người đồng nhiễm, trong đó {N(treated)} người bắt đầu điều trị viêm gan C.",
            $"Năm {f.AnnualYear} có {N(hcv)} người đồng nhiễm và {N(treated)} người bắt đầu điều trị viêm gan C."), hcv, treated);
    }

    /// <summary>Dòng nguồn của bảng lấy từ báo cáo năm; thiếu cả bảng hoặc thiếu ô thì ghi cần tệp nào.</summary>
    private string Filed(string sheet, params double?[] numbers) =>
        numbers.All(n => n is null) ? Need($"báo cáo năm TT05 {f.AnnualYear}, {sheet}")
        : $"{AnnualSource} {sheet}." + (numbers.Any(n => n is null) ? $" Ô trống là báo cáo năm {f.AnnualYear} chưa có số." : "");

    private void Prep()
    {
        d.H("6. Điều trị PrEP");
        var groups = Enumerable.Range(10, 5).Select(c => M($"8.{c}", Now)).ToArray();
        if (!d.Chart("Khách hàng dùng PrEP ít nhất một lần theo nhóm", $"{Tt} Bảng 8.{(Tt.Contains("Thiếu", StringComparison.Ordinal) ? "" : Lack(groups))}", "pie", ["NCMT", "MSM", "PNBD", "TG", "Khác"], [S("Khách hàng", groups.Select(r => r.Value))], cm: 7.4))
            d.Note(Late(groups) ? Without("khách hàng dùng PrEP theo nhóm", Now.End) : Need(NeedQuarterly + ", Bảng 8"));
        Plot("Khách hàng đang sử dụng PrEP cuối quý", "line", f.Last(6), "Bảng 8", [("Khách hàng", t => M("8.15", t))]);
        var (current, before) = (M("8.15", Quarter), M("8.15", f.Last(2)[0]));
        Say("đang sử dụng PrEP", $"Cuối {Label(Quarter)} có {N(current.Value)} người đang sử dụng PrEP, so với {N(before.Value)} người cuối quý trước.", Late(current), current, before);
        d.H($"Kết quả điều trị PrEP tại {Place} " + Province);
        var targets = Years.Select(t => f.Target(t.Year, Tt05Goals.Prep)).ToArray();
        if (targets.All(t => t is null)) d.Note(Need("chỉ tiêu năm để so với kết quả PrEP"));
        else
        {
            d.Chart("Chỉ tiêu năm và số dùng PrEP ít nhất một lần", $"{(quarterly ? "Nguồn TT05, Bảng 8." : Need(NeedQuarterly + ", Bảng 8"))} Chỉ tiêu năm do đơn vị nhập.", "column", [.. Years.Select(Label)],
                [S("Chỉ tiêu năm", targets), S("Kết quả", Years.Select(t => M("8.9", t).Value))]);
            if (Late(M("8.9", Now))) d.Note(Without("dùng PrEP ít nhất một lần", Now.End));
        }
        Plot("Sử dụng PrEP theo kỳ báo cáo", "column", Years, "Bảng 8", [("Ít nhất một lần", t => M("8.9", t)), ("Đang dùng", t => M("8.15", t)), ("Mới", t => M("8.3", t))]);
        var (ever, fresh) = (M("8.9", Now), M("8.3", Now));
        Say("dùng PrEP ít nhất một lần", ProvinceWord.PartOf(fresh.Value, ever.Value,
            $"Trong {When(ever, fresh)}, {N(ever.Value)} người dùng PrEP ít nhất một lần, trong đó {N(fresh.Value)} người bắt đầu dùng.",
            $"Trong {When(ever, fresh)}, có {N(ever.Value)} người dùng PrEP ít nhất một lần và {N(fresh.Value)} người bắt đầu dùng."), ever, fresh);
    }
}
