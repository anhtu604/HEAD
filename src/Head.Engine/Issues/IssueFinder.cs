using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Dates;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Issues;

/// <summary>Một cảnh báo của tab Vấn đề (<c>Mt</c> của HEAD 1.0).</summary>
/// <param name="Kind">Loại cảnh báo.</param>
/// <param name="Level">"red" hoặc "yellow".</param>
/// <param name="Problem">Lời mô tả vấn đề.</param>
/// <param name="Subset">Hồ sơ liên quan, theo thứ tự của tập nền.</param>
/// <param name="Check">"Kiểm tra trước khi kết luận" (<c>Gt</c>) hoặc khoanh vùng (<c>Vn</c>), như HEAD 1.0.</param>
/// <param name="Key">Khóa phân biệt các cảnh báo cùng loại: khóa xã (PHCR, HTCT theo xã) hoặc tên tỉnh (HTCT theo tỉnh).</param>
/// <param name="Phcr">Kết quả PHCR của xã (chỉ loại PHCR).</param>
public sealed record Issue(
    IssueKind Kind, string Level, string Problem, IReadOnlyList<CaseRecord> Subset, string Check, string? Key = null, PhcrCommune? Phcr = null)
{
    public string Code => Kind.Code;
}

/// <summary>Dữ liệu vào của <see cref="IssueFinder.Find"/>.</summary>
/// <param name="Records">Dữ liệu sau bộ lọc chung, kỳ, ngày chốt (At, dn).</param>
/// <param name="Quality">Tổng hợp chất lượng (<c>mn().Q</c>): số dòng gộp trùng, số hồ sơ thô.</param>
/// <param name="Cells">Bộ tổng hợp chất lượng của bảng (ô gốc, cột nhận diện được).</param>
/// <param name="State">Trạng thái trùng lặp của lần nạp.</param>
/// <param name="Thresholds">Ngưỡng của tuyến (<c>config.thresholds</c>); null khi chưa chọn tuyến.</param>
/// <param name="Phcr">Tham số PHCR.</param>
/// <param name="Today">Hôm nay (tháng T mặc định khi không có ngày chốt và không có ngày chẩn đoán).</param>
public sealed record IssueInputs(
    FilteredRecords Records, QualitySummary Quality, QualityAggregator Cells, DuplicateState State, JsonObject? Thresholds, PhcrSettings Phcr,
    DateOnly Today);

/// <summary>Kết quả của <see cref="IssueFinder.Find"/>: cảnh báo đã sắp xếp và kết quả PHCR của mọi xã.</summary>
public sealed record IssueResult(IReadOnlyList<Issue> Issues, PhcrResult Phcr);

/// <summary>
/// Tab Vấn đề của HEAD 1.0 (hàm <c>sa</c>): bảy loại cảnh báo tính được từ HIV INFO, mức Đỏ/Vàng theo ngưỡng của tuyến
/// (<c>getTierThreshold</c>, giá trị thiếu lấy mặc định như HEAD 1.0), sắp theo mức, trọng số, nhóm.
/// </summary>
public static class IssueFinder
{
    private static readonly Regex ResidenceReview = JsRegex.Create("không (có )?thực tế|mất dấu|chưa xác định|không xác định", ignoreCase: true);
    private static readonly Regex TbOrAidsRisk = JsRegex.Create("lao|nghi ngờ.*aids|triệu chứng.*aids", ignoreCase: true);
    private static readonly Regex RecentDone = JsRegex.Create("có|duong|dương|positive", ignoreCase: true);

    public static IssueResult Find(IssueInputs input)
    {
        var records = input.Records;
        var e = records.Analysis;
        var cutoff = records.Cutoff;
        var life = records.LifeCutoff;
        var alive = records.Raw.Where(r => CaseLife.AtCutoff(r, life) == LifeState.Alive).ToList();
        var th = input.Thresholds;
        var t = new List<Issue>();

        // Xu hướng ca mới chung: năm cuối kỳ so với năm trước (cùng khoảng tháng).
        var years = ReportPeriods.Years(records.Period, cutoff);
        var s = years.Skip(Math.Max(0, years.Count - 2)).ToList();
        var comparable = s.Count == 2 && !(records.Period.Comparison == PeriodComparison.Full && s[1] == ReportPeriods.PartialCutoffYear(cutoff));
        if (comparable)
        {
            var matches = ReportPeriods.Matcher(records.Period, cutoff, annual: true);
            var n = e.Where(r => matches(r.Year, r.Month, r.DxDate)).ToList();
            var c = s[1];
            var h = s[0];
            var d = n.Where(g => g.Year == c).ToList();
            var u = n.Count(g => g.Year == h);
            var rule = Rule(th, IssueCatalog.Trend);
            string? lvl = null;
            var diff = d.Count - u;
            var absDiff = Math.Abs(diff);
            var g = u != 0 ? 100.0 * diff / u : 0;
            if (Mode(rule) == "small_sample_hybrid")
            {
                if (u < Num(rule, 10, "minDenomForPct"))
                {
                    if (absDiff >= Num(rule, 5, "smallSample", "red", "minAbsDiff") && d.Count >= Num(rule, 8, "smallSample", "red", "minCurr"))
                    {
                        lvl = "red";
                    }
                    else if (absDiff >= Num(rule, 3, "smallSample", "yellow", "minAbsDiff") && d.Count >= Num(rule, 5, "smallSample", "yellow", "minCurr"))
                    {
                        lvl = "yellow";
                    }
                }
                else if (Math.Abs(g) >= Num(rule, 50, "red", "absPct") && absDiff >= Num(rule, 5, "red", "minAbsDiff"))
                {
                    lvl = "red";
                }
                else if (Math.Abs(g) >= Num(rule, 25, "yellow", "absPct") && absDiff >= Num(rule, 3, "yellow", "minAbsDiff"))
                {
                    lvl = "yellow";
                }
            }
            else
            {
                var minPrev = Num(rule, 1, "minPrev");
                var yPct = Num(rule, 10, "yellow", "absPct");
                var rPct = Num(rule, 20, "red", "absPct");
                if (u >= minPrev && Math.Abs(g) >= yPct)
                {
                    lvl = Math.Abs(g) >= rPct ? "red" : "yellow";
                }
            }

            if (lvl is not null)
            {
                var change = u != 0 ? JsNumber.ToFixed(Math.Abs(g), 0) + "%" : absDiff + " ca";
                t.Add(new Issue(IssueCatalog.Get(IssueCatalog.Trend), lvl,
                    $"Ca HIV mới phát hiện trong kỳ {c} {(diff >= 0 ? "TĂNG" : "GIẢM")} {change} so với {h} ({W(d.Count)} so với {W(u)} ca). "
                    + $"{ReportPeriods.ComparisonLabel(records.Period, cutoff)}. Các tháng gần nhất cần được xem là số liệu có thể chưa hoàn tất.",
                    d, Check(d, input)));
            }
        }

        // Cảnh báo dịch theo xã/phường (PHCR).
        var phcr = Phcr.EvaluateAll(e, cutoff ?? life, input.Phcr, Phcr.DefaultEvalMonth(cutoff ?? life, records.Deduped, input.Today));
        if (phcr.Alerted.Count > 0)
        {
            var multi = e.Select(r => r.Province).Where(p => p.Length > 0 && p != RecordNormalizer.UnknownPlace).Distinct(StringComparer.Ordinal).Count() > 1;
            foreach (var item in phcr.Alerted)
            {
                t.Add(new Issue(IssueCatalog.Get(IssueCatalog.Phcr), item.Counts.Level!, Phcr.Message(item, multi), item.Subset,
                    Check(item.Subset, input), item.CommuneKey, item));
            }
        }

        if (life is { } a)
        {
            // Tử vong sớm: chẩn đoán trong 24 tháng gần nhất, tử vong trong 12 tháng sau chẩn đoán.
            var b = MinusYears(a, 2);
            var dx24 = e.Where(f => f.DxDate is { } dx && dx >= b && dx <= a).ToList();
            var dead = dx24.Where(f => CaseLife.ValidDeathEvent(f) && f.DeathDate!.Value <= a
                && LocalMs(f.DeathDate.Value) - LocalMs(f.DxDate!.Value) <= 365 * JsLocalTime.MsPerDay).ToList();
            var tvRule = Rule(th, IssueCatalog.EarlyDeath);
            string? tvLvl = null;
            var percentMode = Mode(tvRule) == "percent";
            if (percentMode)
            {
                var pct = Pct(dead.Count, dx24.Count);
                if (dx24.Count >= Num(tvRule, 50, "minDenom"))
                {
                    tvLvl = pct >= Num(tvRule, 10, "red", "pct") ? "red" : pct >= Num(tvRule, 5, "yellow", "pct") ? "yellow" : null;
                }
            }
            else if (dead.Count >= Num(tvRule, 10, "yellow", "minCount"))
            {
                tvLvl = dead.Count >= Num(tvRule, 50, "red", "minCount") ? "red" : "yellow";
            }

            if (tvLvl is not null)
            {
                var text = percentMode
                    ? $"{R(Pct(dead.Count, dx24.Count))}% ({W(dead.Count)}/{W(dx24.Count)}) người chẩn đoán trong 24 tháng gần nhất đã tử vong trong vòng 12 tháng sau chẩn đoán."
                    : $"{W(dead.Count)} người được chẩn đoán trong 24 tháng gần nhất đã tử vong trong vòng 12 tháng sau chẩn đoán.";
                t.Add(new Issue(IssueCatalog.Get(IssueCatalog.EarlyDeath), tvLvl, text, dead, Check(dead, input)));
            }

            // Ca mới 12 tháng gần nhất chưa kết nối ARV trong 30 ngày (cần cột ngày ARV).
            if (input.Cells.Map.Arv.Length > 0)
            {
                var f = MinusYears(a, 1);
                var m = e.Where(k => k.DxDate is { } dx && dx >= f && dx <= a).ToList();
                var x = m.Where(k => k.ArvDate is not { } arv || arv > a || arv < k.DxDate!.Value
                    || LocalMs(arv) - LocalMs(k.DxDate!.Value) > 30 * JsLocalTime.MsPerDay).ToList();
                var arvRule = Rule(th, IssueCatalog.NoArv);
                var k = Pct(x.Count, m.Count);
                string? arvLvl = null;
                if (Mode(arvRule) == "small_sample_hybrid")
                {
                    if (m.Count < Num(arvRule, 10, "minDenomForPct"))
                    {
                        arvLvl = x.Count >= Num(arvRule, 4, "smallSample", "red", "minCount") ? "red"
                            : x.Count >= Num(arvRule, 2, "smallSample", "yellow", "minCount") ? "yellow" : null;
                    }
                    else
                    {
                        arvLvl = k >= Num(arvRule, 50, "red", "pct") && x.Count >= Num(arvRule, 4, "red", "minCount") ? "red"
                            : k >= Num(arvRule, 20, "yellow", "pct") && x.Count >= Num(arvRule, 2, "yellow", "minCount") ? "yellow" : null;
                    }
                }
                else
                {
                    var yPct = Num(arvRule, 20, "yellow", "pct");
                    if (m.Count >= Num(arvRule, 20, "minDenom") && k >= yPct)
                    {
                        arvLvl = k >= Num(arvRule, 50, "red", "pct") ? "red" : "yellow";
                    }
                }

                if (arvLvl is not null)
                {
                    t.Add(new Issue(IssueCatalog.Get(IssueCatalog.NoArv), arvLvl,
                        $"{JsNumber.ToFixed(k, 0)}% ca mới chẩn đoán 12 tháng gần nhất chưa có bằng chứng điều trị ARV trong vòng 30 ngày "
                        + $"({x.Count}/{m.Count} ca; trong đó {x.Count(r => r.ArvDate is null)} ca chưa có ngày điều trị ARV).",
                        x, Check(x, input)));
                }
            }
        }

        // Xã (hoặc tỉnh) có nhiều người còn sống với hiện trạng cư trú cần rà soát.
        var htctRule = Rule(th, IssueCatalog.Residence);
        var byProvince = Str(htctRule, "unit") == "province";
        var groups = new Dictionary<string, (string Name, List<CaseRecord> All, List<CaseRecord> Bad)>(StringComparer.Ordinal);
        var order = new List<string>();
        var resCol = input.Cells.Map.ResCurrent;
        foreach (var c in alive)
        {
            var key = byProvince ? c.Province : c.CommuneKey;
            if (!groups.TryGetValue(key, out var grp))
            {
                grp = (byProvince ? c.Province : c.Commune, [], []);
                groups[key] = grp;
                order.Add(key);
            }

            grp.All.Add(c);
            if (ResidenceReview.IsMatch(TextNormalizer.Clean(input.Cells.Cell(c, resCol))))
            {
                grp.Bad.Add(c);
            }
        }

        foreach (var key in order)
        {
            var (name, all, bad) = groups[key];
            var h = Pct(bad.Count, all.Count);
            string? lvl = null;
            if (Mode(htctRule) == "small_sample_hybrid")
            {
                if (all.Count < Num(htctRule, 10, "minDenomForPct"))
                {
                    lvl = bad.Count >= Num(htctRule, 5, "smallSample", "red", "minCount") ? "red"
                        : bad.Count >= Num(htctRule, 3, "smallSample", "yellow", "minCount") ? "yellow" : null;
                }
                else
                {
                    lvl = h >= Num(htctRule, 50, "red", "pct") ? "red" : h >= Num(htctRule, 25, "yellow", "pct") ? "yellow" : null;
                }
            }
            else
            {
                var yPct = Num(htctRule, 30, "yellow", "pct");
                if (all.Count >= Num(htctRule, 20, "minDenom") && h >= yPct)
                {
                    lvl = h >= Num(htctRule, 60, "red", "pct") ? "red" : "yellow";
                }
            }

            if (lvl is not null)
            {
                t.Add(new Issue(IssueCatalog.Get(IssueCatalog.Residence), lvl,
                    $"{name}: {JsNumber.ToFixed(h, 0)}% người còn sống có hiện trạng cư trú cần rà soát ({bad.Count}/{all.Count}: không có thực tế, mất dấu, chưa xác định).",
                    bad, Where(bad), key));
            }
        }

        // Hồ sơ thô còn sống có cờ lỗi logic.
        var o = alive.Where(c => c.AnyLogic).ToList();
        var logicRule = Rule(th, IssueCatalog.Logic);
        var logicPct = Pct(o.Count, alive.Count);
        string? logicLvl = null;
        switch (Mode(logicRule))
        {
            case "small_sample_hybrid":
                if (alive.Count < Num(logicRule, 10, "minDenomForPct"))
                {
                    logicLvl = o.Count >= Num(logicRule, 3, "smallSample", "red", "minCount") ? "red"
                        : o.Count >= Num(logicRule, 1, "smallSample", "yellow", "minCount") ? "yellow" : null;
                }
                else
                {
                    logicLvl = logicPct >= Num(logicRule, 10, "red", "pct") && o.Count >= Num(logicRule, 3, "red", "minCount") ? "red"
                        : o.Count >= Num(logicRule, 1, "yellow", "minCount") ? "yellow" : null;
                }

                break;
            case "percent":
                if (alive.Count >= Num(logicRule, 100, "minDenom"))
                {
                    logicLvl = logicPct >= Num(logicRule, 8, "red", "pct") ? "red" : logicPct >= Num(logicRule, 2, "yellow", "pct") ? "yellow" : null;
                }

                break;
            default:
                if (o.Count >= Num(logicRule, 1, "yellow", "minCount"))
                {
                    logicLvl = logicPct >= Num(logicRule, 10, "red", "pct") ? "red" : "yellow";
                }

                break;
        }

        if (logicLvl is not null)
        {
            t.Add(new Issue(IssueCatalog.Get(IssueCatalog.Logic), logicLvl,
                $"{W(o.Count)} hồ sơ dữ liệu thô còn sống có ít nhất 1 cờ logic cần xác minh ({R(logicPct)}%). Cờ là tín hiệu rà soát, không mặc nhiên là sai.",
                o, Where(o) + " " + Check(o, input)));
        }

        // Bản ghi đã gộp qua gộp trùng 3 bước.
        var q = input.Quality;
        var l = q.Dedup.Sum();
        var dupRule = Rule(th, IssueCatalog.Duplicate);
        string? dupLvl = null;
        var dupPercent = Mode(dupRule) == "percent";
        if (dupPercent)
        {
            var dupPct = Pct(l, q.Records);
            if (q.Records >= Num(dupRule, 100, "minDenom"))
            {
                dupLvl = dupPct >= Num(dupRule, 5, "red", "pct") ? "red" : dupPct >= Num(dupRule, 1, "yellow", "pct") ? "yellow" : null;
            }
        }
        else if (l >= Num(dupRule, 1, "yellow", "minCount"))
        {
            dupLvl = l >= Num(dupRule, 100, "red", "minCount") ? "red" : "yellow";
        }

        if (dupLvl is not null)
        {
            t.Add(new Issue(IssueCatalog.Get(IssueCatalog.Duplicate), dupLvl,
                dupPercent
                    ? $"{W(l)} bản ghi ({R(Pct(l, q.Records))}%) đã được gộp/loại qua gộp trùng 3 bước CCCD → CMND → Ngày XNKĐ."
                    : $"{W(l)} bản ghi đã được gộp/loại qua gộp trùng 3 bước CCCD → CMND → Ngày XNKĐ.",
                [],
                "Kiểm tra hồ sơ nghi trùng bằng CCCD, mã MPI và cơ sở khẳng định; hồ sơ master ưu tiên Ngày XNKĐ cũ nhất."));
        }

        // Đỏ trước Vàng, trọng số cao trước, rồi theo nhóm (sắp xếp ổn định như Array.prototype.sort).
        var sorted = t.OrderBy(i => i.Level == "red" ? 0 : 1)
            .ThenByDescending(i => i.Kind.Weight)
            .ThenBy(i => i.Kind.Group, StringComparer.Create(System.Globalization.CultureInfo.InvariantCulture, false))
            .ToList();
        return new IssueResult(sorted, phcr);
    }

    /// <summary><c>Vn</c>: nhóm đối tượng, nhóm tuổi, giới nhiều nhất trong các hồ sơ liên quan.</summary>
    public static string Where(IReadOnlyList<CaseRecord> t)
    {
        if (t.Count == 0)
        {
            return "Không có hồ sơ liên quan.";
        }

        var (e, n) = Top(t, o => HivClassifier.RiskGroup(o.Risk));
        var (i, s) = Top(t, o => o.Age);
        var (a, r) = Top(t, o => o.Sex);
        return $"Trong {W(t.Count)} hồ sơ liên quan: đối tượng nhiều nhất {e} ({W(n)}, {JsNumber.ToFixed(Pct(n, t.Count), 0)}%); "
            + $"nhóm tuổi nhiều nhất {i} ({JsNumber.ToFixed(Pct(s, t.Count), 0)}%); giới nhiều nhất {a} ({JsNumber.ToFixed(Pct(r, t.Count), 0)}%).";
    }

    /// <summary><c>Gt</c>: các kiểm tra trước khi kết luận (XNNM nhóm lao/nghi AIDS, cờ trùng, độ trễ chuyển GSCB).</summary>
    public static string Check(IReadOnlyList<CaseRecord> t, IssueInputs input)
    {
        if (t.Count == 0)
        {
            return "Không có hồ sơ để kiểm tra.";
        }

        var cells = input.Cells;
        var map = cells.Map;
        int e = 0, n = 0, i = 0, s = 0, a = 0;
        foreach (var r in t)
        {
            if (input.State.IsDuplicateRelated(r.Src))
            {
                e++;
            }

            var o = map.TransferSurveillanceDate.Length > 0 ? ViDateParser.Parse(cells.Cell(r, map.TransferSurveillanceDate)) : null;
            if (o is { } transfer && r.DxDate is { } dx && transfer >= dx)
            {
                i++;
                if ((LocalMs(transfer) - LocalMs(dx)) / JsLocalTime.MsPerDay > 30)
                {
                    n++;
                }
            }

            if (r.DxDate is { } l && l.Year >= 2017 && TbOrAidsRisk.IsMatch(TextNormalizer.Clean(cells.Cell(r, map.Risk))))
            {
                a++;
                if (RecentDone.IsMatch(TextNormalizer.Clean(cells.Cell(r, map.RecentDone))))
                {
                    s++;
                }
            }
        }

        var xnnm = a != 0 ? $"{s}/{a} hồ sơ nhóm Lao/nghi AIDS có ghi nhận XNNM" : "không có mẫu số XNNM phù hợp để diễn giải";
        var delay = i != 0 ? $"{R(Pct(n, i))}% ({n}/{i}) có độ trễ chuyển GSCB >30 ngày" : "không đủ cặp ngày để tính độ trễ";
        return $"Kiểm tra trước khi kết luận: {xnnm}; cờ trùng/xung đột CCCD trong nhóm: {e}; {delay}. "
            + "Các yếu tố nguồn phát hiện/ngoại tỉnh chỉ kết luận khi có trường dữ liệu phù hợp.";
    }

    /// <summary><c>jn</c>: nhóm nhiều nhất (số giảm dần, rồi tên theo thứ tự tiếng Việt), giá trị trống là "Không rõ".</summary>
    private static (string Key, int Count) Top(IReadOnlyList<CaseRecord> t, Func<CaseRecord, string> key)
    {
        var counts = new Dictionary<string, int>(StringComparer.Ordinal);
        var order = new List<string>();
        foreach (var r in t)
        {
            var k = key(r) is { Length: > 0 } v ? v : "Không rõ";
            if (!counts.TryGetValue(k, out var c))
            {
                order.Add(k);
            }

            counts[k] = c + 1;
        }

        return order.Select(k => (k, counts[k])).OrderByDescending(x => x.Item2).ThenBy(x => x.k, ViCollation.Instance).First();
    }

    /// <summary>Lùi số năm như <c>Date.prototype.setFullYear</c>: 29/2 sang năm không nhuận thành 1/3.</summary>
    internal static DateOnly MinusYears(DateOnly d, int years)
    {
        var y = d.Year - years;
        return d.Month == 2 && d.Day == 29 && !DateTime.IsLeapYear(y) ? new DateOnly(y, 3, 1) : new DateOnly(y, d.Month, d.Day);
    }

    private static double LocalMs(DateOnly d) => JsLocalTime.FromLocal(d.Year, d.Month - 1, d.Day);

    /// <summary><c>$t</c>: phần trăm, mẫu số 0 thì 0.</summary>
    private static double Pct(int part, int whole) => whole != 0 ? 100.0 * part / whole : 0;

    /// <summary><c>R</c>: một chữ số thập phân, dấu phẩy.</summary>
    private static string R(double x) => JsNumber.ToFixed(x, 1).Replace('.', ',');

    private static string W(long n) => Kpi.Number(n);

    private static JsonObject? Rule(JsonObject? thresholds, string code) => thresholds?[code] as JsonObject;

    private static string? Mode(JsonObject? rule) => Str(rule, "mode");

    private static string? Str(JsonObject? rule, string name) =>
        rule?[name] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    /// <summary>Giá trị số theo đường dẫn trong luật (<c>rule?.a?.b ?? fallback</c>): thiếu hoặc null thì lấy mặc định.</summary>
    private static double Num(JsonObject? rule, double fallback, params string[] path)
    {
        JsonNode? node = rule;
        foreach (var p in path)
        {
            node = node is JsonObject o ? o[p] : null;
        }

        return node is JsonValue v && v.TryGetValue<double>(out var x) ? x : fallback;
    }
}
