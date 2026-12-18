using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Records;

namespace Head.Engine.Issues;

/// <summary>Một tháng (năm, tháng 1–12), như đối tượng <c>makeYearMonth</c> của HEAD 1.0.</summary>
public readonly record struct YearMonth(int Year, int Month)
{
    /// <summary><c>monthIndex</c>: năm × 12 + tháng − 1.</summary>
    public int Index => (Year * 12) + Month - 1;

    /// <summary><c>ym</c>: "yyyy-MM".</summary>
    public string Ym => $"{Year}-{Month:00}";

    /// <summary><c>vi</c>: "MM/yyyy".</summary>
    public string Vi => $"{Month:00}/{Year}";

    /// <summary><c>shiftYearMonth</c>: lùi hoặc tiến một số tháng.</summary>
    public YearMonth Shift(int months)
    {
        var idx = Index + months;
        var y = (int)Math.Floor(idx / 12.0);
        var m = (((idx % 12) + 12) % 12) + 1;
        return new YearMonth(y, m);
    }

    /// <summary>Tháng của một ngày.</summary>
    public static YearMonth Of(DateOnly d) => new(d.Year, d.Month);
}

/// <summary>Bốn cửa sổ 12 tháng của PHCR (<c>getPhcrWindows</c>): X = [T−11…T], C, B, A lùi dần 12 tháng.</summary>
public sealed record PhcrWindows(YearMonth T, YearMonth XStart, YearMonth CStart, YearMonth BStart, YearMonth AStart)
{
    public YearMonth XEnd => T;

    public YearMonth CEnd => T.Shift(-12);

    public YearMonth BEnd => T.Shift(-24);

    public YearMonth AEnd => T.Shift(-36);

    public static PhcrWindows For(YearMonth t) => new(t, t.Shift(-11), t.Shift(-23), t.Shift(-35), t.Shift(-47));
}

/// <summary>Tham số PHCR của người dùng (<c>phcrState</c>), đã làm sạch như <c>sanitizePhcrStateForPref</c>.</summary>
/// <param name="ExcessOverMean">k của điều kiện X &gt; μ + k (mặc định 2).</param>
/// <param name="PopulationSd">SD tổng thể (n) thay cho SD mẫu (n − 1).</param>
/// <param name="EvalMonth">Tháng T chọn tay; null là theo ngày chốt.</param>
/// <param name="MinMonthlyByProvince">Ngưỡng ca tháng T nhập tay theo khóa tỉnh (<see cref="Phcr.ProvinceKey"/>); null là tắt.</param>
public sealed record PhcrSettings(
    double ExcessOverMean, bool PopulationSd, YearMonth? EvalMonth, IReadOnlyDictionary<string, double?> MinMonthlyByProvince)
{
    public static readonly PhcrSettings Default = new(Phcr.DefaultExcessOverMean, false, null, new Dictionary<string, double?>());

    public string SdLabel => PopulationSd ? "SD tổng thể (n)" : "SD mẫu (n−1)";
}

/// <summary>Kết quả tiêu chí PHCR trên số đếm của một xã (<c>evaluatePhcrCounts</c>).</summary>
public record PhcrCounts(
    int A, int B, int C, int X, int MonthT, double Mean, double Sd, double Threshold, double MeanPlusK, double Excess,
    double ExcessOverMean, double? MinMonthly, bool HasSufficientBaseline, string InsufficientBaselineMessage,
    bool PrimaryMet, bool SupplementMet, string? Level, string CriteriaStatus);

/// <summary>Kết quả PHCR của một xã (<c>evaluatePhcrAll</c>, phần tử của <c>communes</c>).</summary>
public sealed record PhcrCommune(
    string CommuneKey, string Province, string Commune, int TotalCases, PhcrCounts Counts, PhcrWindows Windows,
    IReadOnlyList<CaseRecord> RowsX, IReadOnlyList<CaseRecord> RowsT)
{
    /// <summary><c>subset</c>: hồ sơ 12 tháng gần nhất khi đạt tiêu chí chính, ngược lại hồ sơ tháng T.</summary>
    public IReadOnlyList<CaseRecord> Subset => Counts.PrimaryMet ? RowsX : RowsT;
}

/// <summary>Tóm tắt PHCR của một tỉnh (<c>provinceSummary</c>).</summary>
public sealed record PhcrProvince(string Province, int CommunesWithCases, int Red, int Yellow, int Alerted, double? MinMonthly)
{
    public double PercentAlerted => CommunesWithCases > 0 ? 100.0 * Alerted / CommunesWithCases : 0;
}

/// <summary>Kết quả PHCR của mọi xã trong dữ liệu (<c>evaluatePhcrAll</c>).</summary>
public sealed record PhcrResult(
    PhcrWindows Windows, string SdLabel, double ExcessOverMean, bool HasSufficientBaseline, string InsufficientBaselineMessage,
    IReadOnlyList<PhcrCommune> Communes, IReadOnlyList<PhcrCommune> Alerted, int Red, int Yellow, IReadOnlyList<PhcrProvince> Provinces);

/// <summary>
/// Cảnh báo dịch theo xã/phường PHCR của HEAD 1.0 (<c>HEADAlerts</c> trong legacy/src/app.js), theo dự thảo Hướng dẫn PHCR
/// 01/12/2026 (chưa ban hành) và phương pháp CDC 2019: so tổng ca mới 12 tháng gần nhất (X) với ba chu kỳ 12 tháng nền
/// (A, B, C). Đỏ: X &gt; μ + 2σ và X &gt; μ + k, đủ 48 tháng nền. Vàng: ca tháng T đạt ngưỡng tháng của tỉnh (nếu có).
/// </summary>
public static partial class Phcr
{
    public const double DefaultExcessOverMean = 2;

    public const string ProvinceSuggestionLabel = "Gợi ý theo dự thảo HD PHCR 01/12/2026 – chưa ban hành";

    public const string SignalDisclaimer = "Đây là tín hiệu cảnh báo, chưa khẳng định chùm ca. Cần xác minh số liệu và đánh giá dịch tễ.";

    private const double Eps = 1e-9;

    /// <summary>Ngưỡng ca tối thiểu tháng T gợi ý theo dự thảo (<c>DEFAULT_MIN_MONTHLY_BY_PROVINCE</c>).</summary>
    public static readonly IReadOnlyDictionary<string, int> SuggestedMinMonthly = new Dictionary<string, int>(StringComparer.Ordinal)
    {
        ["ho chi minh"] = 3,
        ["thanh hoa"] = 2,
        ["nghe an"] = 2,
        ["ha tinh"] = 2,
        ["quang tri"] = 2,
        ["hue"] = 2,
        ["lao cai"] = 2,
        ["lai chau"] = 2,
        ["dien bien"] = 2,
        ["son la"] = 2,
        ["tuyen quang"] = 2,
        ["cao bang"] = 2,
        ["lang son"] = 2,
        ["thai nguyen"] = 2,
        ["phu tho"] = 2,
    };

    private static readonly Regex Whitespace = JsRegex.Create("\\s+");
    private static readonly Regex ProvincePrefix = JsRegex.Create("^(?:thanh pho|tp\\.?|tinh)\\s+");
    private static readonly Regex CommunePrefix = JsRegex.Create("^(?:xã|phường|thị trấn|đặc khu)\\s", ignoreCase: true);
    private static readonly CompareInfo Vi = CultureInfo.GetCultureInfo("vi-VN").CompareInfo;

    [GeneratedRegex("^([0-9]{4})-([0-9]{1,2})$", RegexOptions.CultureInvariant)]
    private static partial Regex IsoMonth();

    [GeneratedRegex("^([0-9]{1,2})/([0-9]{4})$", RegexOptions.CultureInvariant)]
    private static partial Regex ViMonth();

    /// <summary><c>normalizeProvinceKey</c>: bỏ dấu, chữ thường, bỏ tiền tố "Tỉnh", "Thành phố", "TP".</summary>
    public static string ProvinceKey(string? name)
    {
        var d = (name ?? "").Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(d.Length);
        foreach (var c in d)
        {
            if (c is >= '̀' and <= 'ͯ')
            {
                continue;
            }

            sb.Append(c is 'đ' or 'Đ' ? 'd' : c);
        }

        var s = JsString.Trim(Whitespace.Replace(JsString.ToLower(sb.ToString()), " "));
        s = JsString.Trim(ProvincePrefix.Replace(s, "", 1));
        return s switch
        {
            "thua thien hue" => "hue",
            "tp ho chi minh" or "tphcm" => "ho chi minh",
            _ => s,
        };
    }

    /// <summary><c>parseYearMonth</c>: "yyyy-M" hoặc "M/yyyy" (sau khi bỏ khoảng trắng hai đầu); tháng ngoài 1–12 là null.</summary>
    public static YearMonth? ParseYearMonth(string? input)
    {
        if (string.IsNullOrEmpty(input))
        {
            return null;
        }

        var s = JsString.Trim(input);
        if (IsoMonth().Match(s) is { Success: true } m)
        {
            return Make(m.Groups[1].Value, m.Groups[2].Value);
        }

        return ViMonth().Match(s) is { Success: true } v ? Make(v.Groups[2].Value, v.Groups[1].Value) : null;

        static YearMonth? Make(string y, string mo)
        {
            var year = int.Parse(y, CultureInfo.InvariantCulture);
            var month = int.Parse(mo, CultureInfo.InvariantCulture);
            return month is >= 1 and <= 12 ? new YearMonth(year, month) : null;
        }
    }

    /// <summary><c>defaultEvalMonth</c>: tháng của ngày chốt nếu là ngày cuối tháng, ngược lại tháng trước đó.</summary>
    public static YearMonth DefaultEvalMonth(DateOnly d) =>
        d.Day == DateTime.DaysInMonth(d.Year, d.Month) ? new YearMonth(d.Year, d.Month)
        : d.Month == 1 ? new YearMonth(d.Year - 1, 12)
        : new YearMonth(d.Year, d.Month - 1);

    /// <summary><c>getSuggestedMinMonthly</c>.</summary>
    public static double? SuggestedFor(string? province) =>
        SuggestedMinMonthly.TryGetValue(ProvinceKey(province), out var v) ? v : null;

    /// <summary><c>getEffectiveMinMonthly</c>: số nhập tay của tỉnh (trống là tắt), không có thì số gợi ý.</summary>
    public static double? EffectiveMinMonthly(string? province, IReadOnlyDictionary<string, double?>? overrides)
    {
        var key = ProvinceKey(province);
        if (overrides is not null && key.Length > 0 && overrides.TryGetValue(key, out var v))
        {
            return v is { } n && double.IsFinite(n) && n > 0 ? n : null;
        }

        return SuggestedFor(province);
    }

    /// <summary>k hợp lệ (số hữu hạn, không âm), không thì mặc định 2.</summary>
    public static double Excess(double? value) => value is { } v && double.IsFinite(v) && v >= 0 ? v : DefaultExcessOverMean;

    /// <summary><c>formatDecVi</c>: hai chữ số thập phân, dấu phẩy.</summary>
    public static string Dec(double x) => double.IsFinite(x) ? JsNumber.ToFixed(x, 2).Replace('.', ',') : "–";

    /// <summary>Định dạng hệ số k giữ nguyên độ chính xác đã lưu với dấu phẩy thập phân tiếng Việt (không làm tròn).</summary>
    public static string FormatExcess(double x) => double.IsFinite(x) ? ReplaceFirst(JsNumber.ToString(x), ".", ",") : "–";

    /// <summary><c>evaluatePhcrCounts</c>: tiêu chí chính (Đỏ) và bổ sung (Vàng) trên số ca của các cửa sổ.</summary>
    public static PhcrCounts EvaluateCounts(
        int a, int b, int c, int x, int monthT, bool hasSufficientBaseline, string requiredFromVi, double excessOverMean,
        bool populationSd, double? minMonthly)
    {
        var mu = (a + b + c) / 3.0;
        var ss = Sq(a - mu) + Sq(b - mu) + Sq(c - mu);
        var sd = Math.Sqrt(ss / (populationSd ? 3 : 2));
        var threshold = mu + (2 * sd);
        var meanPlusK = mu + excessOverMean;
        var excess = x - mu;
        var primary = hasSufficientBaseline && x > threshold + Eps && x > meanPlusK + Eps;
        var supplement = minMonthly is { } mm && monthT >= mm;
        var level = primary ? "red" : supplement ? "yellow" : null;
        var status = primary && supplement ? "Chính + Bổ sung"
            : primary ? "Chính"
            : supplement && !hasSufficientBaseline ? "Bổ sung (Không đủ nền)"
            : supplement ? "Bổ sung"
            : !hasSufficientBaseline ? "Không đủ nền"
            : "Không";
        var message = hasSufficientBaseline ? ""
            : requiredFromVi.Length > 0 ? $"Không đủ 48 tháng dữ liệu nền (cần từ {requiredFromVi})"
            : "Không đủ 48 tháng dữ liệu nền";
        return new PhcrCounts(a, b, c, x, monthT, mu, sd, threshold, meanPlusK, excess, excessOverMean, minMonthly, hasSufficientBaseline,
            message, primary, supplement, level, status);

        static double Sq(double v) => v * v;
    }

    /// <summary>
    /// <c>getPhcrDefaultEvalMonth</c>: tháng T mặc định theo ngày tham chiếu (ngày chốt, hoặc ngày chẩn đoán muộn nhất của dữ
    /// liệu, hoặc hôm nay).
    /// </summary>
    public static YearMonth DefaultEvalMonth(DateOnly? reference, IReadOnlyList<CaseRecord> all, DateOnly today)
    {
        var d = reference;
        if (d is null)
        {
            foreach (var r in all)
            {
                if (r.DxDate is { } dx && (d is null || dx > d))
                {
                    d = dx;
                }
            }
        }

        return DefaultEvalMonth(d ?? today);
    }

    private static (PhcrWindows Windows, bool HasBaseline, string Message, double Excess) Prepare(
        IReadOnlyList<CaseRecord> records, DateOnly? cutoff, PhcrSettings settings, YearMonth defaultMonth)
    {
        DateOnly? minDx = null;
        foreach (var r in records)
        {
            if (r.DxDate is not { } d || (cutoff is { } c && d > c))
            {
                continue;
            }

            if (minDx is null || d < minDx)
            {
                minDx = d;
            }
        }

        var excess = Excess(settings.ExcessOverMean);
        var month = settings.EvalMonth ?? defaultMonth;
        var w = PhcrWindows.For(month);
        var hasBaseline = minDx is { } earliest && YearMonth.Of(earliest).Index <= w.AStart.Index;
        var message = hasBaseline ? "" : $"Không đủ 48 tháng dữ liệu nền (cần từ {w.AStart.Vi})";
        return (w, hasBaseline, message, excess);
    }

    /// <summary>
    /// Đánh giá PHCR cho từng xã trên bản đồ (<see cref="Geo.MapAssignment"/>): dùng chung cửa sổ <paramref name="defaultMonth"/>
    /// và kiểm tra 48 tháng nền trên toàn tập bản ghi trước khi chia theo xã trên bản đồ.
    /// </summary>
    public static PhcrResult EvaluateMap(
        Geo.MapAssignment map, IReadOnlyList<CaseRecord> records, DateOnly? cutoff, PhcrSettings settings, YearMonth defaultMonth)
    {
        var (w, hasBaseline, message, excess) = Prepare(records, cutoff, settings, defaultMonth);
        var units = map.Layout.Units;
        var communes = new List<PhcrCommune>(units.Count);
        var provinces = new Dictionary<string, (int Total, int Red, int Yellow, double? MinMonthly)>(StringComparer.Ordinal);
        var provinceOrder = new List<string>();
        int red = 0, yellow = 0;

        for (var i = 0; i < units.Count; i++)
        {
            var u = units[i];
            var item = Commune(u.Commune.Code, u.Province.Name, u.Commune.Name, map.Rows[i], cutoff, w, hasBaseline, excess, settings);
            communes.Add(item);
            if (!map.InFilter[i])
            {
                continue;
            }

            var level = item.Counts.Level;
            if (level == "red")
            {
                red++;
            }
            else if (level == "yellow")
            {
                yellow++;
            }

            if (!provinces.TryGetValue(u.Province.Name, out var ps))
            {
                ps = (0, 0, 0, item.Counts.MinMonthly);
                provinceOrder.Add(u.Province.Name);
            }

            provinces[u.Province.Name] = (ps.Total + 1, ps.Red + (level == "red" ? 1 : 0), ps.Yellow + (level == "yellow" ? 1 : 0), ps.MinMonthly);
        }

        var alerted = communes
            .Where((_, idx) => map.InFilter[idx])
            .Where(c => c.Counts.Level is not null)
            .OrderBy(c => c.Counts.Level == "red" ? 0 : 1)
            .ThenByDescending(c => c.Counts.Excess)
            .ThenByDescending(c => c.Counts.X)
            .ThenByDescending(c => c.Counts.MonthT)
            .ThenBy(c => c.Commune, Comparer<string>.Create((x, y) => Vi.Compare(x, y, CompareOptions.None)))
            .ToList();
        var summary = provinceOrder
            .Select(p => (Name: p, S: provinces[p]))
            .Select(e => new PhcrProvince(e.Name, e.S.Total, e.S.Red, e.S.Yellow, e.S.Red + e.S.Yellow, e.S.MinMonthly))
            .OrderByDescending(p => p.Alerted)
            .ThenByDescending(p => p.Red)
            .ThenBy(p => p.Province, Comparer<string>.Create((x, y) => Vi.Compare(x, y, CompareOptions.None)))
            .ToList();
        return new PhcrResult(w, settings.SdLabel, excess, hasBaseline, message, communes, alerted, red, yellow, summary);
    }

    /// <summary>
    /// <c>evaluatePhcrAll</c>: PHCR của từng xã có hồ sơ (khóa xã của hồ sơ) cho tháng T (chọn tay hoặc
    /// <paramref name="defaultMonth"/>); bỏ hồ sơ chẩn đoán sau ngày chốt. Đủ nền khi hồ sơ chẩn đoán sớm nhất không muộn hơn
    /// tháng đầu của cửa sổ A.
    /// </summary>
    public static PhcrResult EvaluateAll(IReadOnlyList<CaseRecord> records, DateOnly? cutoff, PhcrSettings settings, YearMonth defaultMonth)
    {
        var (w, hasBaseline, message, excess) = Prepare(records, cutoff, settings, defaultMonth);

        var groups = new Dictionary<string, (string Province, string Commune, List<CaseRecord> Rows)>(StringComparer.Ordinal);
        var order = new List<string>();
        foreach (var r in records)
        {
            var prov = JsString.Trim(r.Province) is { Length: > 0 } p ? p : RecordNormalizer.UnknownPlace;
            var comm = JsString.Trim(r.Commune) is { Length: > 0 } cm ? cm : RecordNormalizer.UnknownPlace;
            var key = r.CommuneKey.Length > 0 ? r.CommuneKey : prov + "|" + comm;
            if (!groups.TryGetValue(key, out var g))
            {
                g = (prov, comm, []);
                groups[key] = g;
                order.Add(key);
            }

            g.Rows.Add(r);
        }

        var communes = new List<PhcrCommune>();
        var provinces = new Dictionary<string, (int Total, int Red, int Yellow, double? MinMonthly)>(StringComparer.Ordinal);
        var provinceOrder = new List<string>();
        int red = 0, yellow = 0;
        foreach (var key in order)
        {
            var g = groups[key];
            var item = Commune(key, g.Province, g.Commune, g.Rows, cutoff, w, hasBaseline, excess, settings);
            communes.Add(item);
            var level = item.Counts.Level;
            if (level == "red")
            {
                red++;
            }
            else if (level == "yellow")
            {
                yellow++;
            }

            if (!provinces.TryGetValue(g.Province, out var ps))
            {
                ps = (0, 0, 0, item.Counts.MinMonthly);
                provinceOrder.Add(g.Province);
            }

            provinces[g.Province] = (ps.Total + 1, ps.Red + (level == "red" ? 1 : 0), ps.Yellow + (level == "yellow" ? 1 : 0), ps.MinMonthly);
        }

        var alerted = communes
            .Where(c => c.Counts.Level is not null)
            .OrderBy(c => c.Counts.Level == "red" ? 0 : 1)
            .ThenByDescending(c => c.Counts.Excess)
            .ThenByDescending(c => c.Counts.X)
            .ThenByDescending(c => c.Counts.MonthT)
            .ThenBy(c => c.Commune, Comparer<string>.Create((x, y) => Vi.Compare(x, y, CompareOptions.None)))
            .ToList();
        var summary = provinceOrder
            .Select(p => (Name: p, S: provinces[p]))
            .Select(e => new PhcrProvince(e.Name, e.S.Total, e.S.Red, e.S.Yellow, e.S.Red + e.S.Yellow, e.S.MinMonthly))
            .OrderByDescending(p => p.Alerted)
            .ThenByDescending(p => p.Red)
            .ThenBy(p => p.Province, Comparer<string>.Create((x, y) => Vi.Compare(x, y, CompareOptions.None)))
            .ToList();
        return new PhcrResult(w, settings.SdLabel, excess, hasBaseline, message, communes, alerted, red, yellow, summary);
    }

    private static PhcrCommune Commune(
        string key, string province, string commune, IReadOnlyList<CaseRecord> rows, DateOnly? cutoff, PhcrWindows w, bool hasBaseline,
        double excess, PhcrSettings settings)
    {
        int a = 0, b = 0, c = 0, x = 0, monthT = 0;
        var rowsX = new List<CaseRecord>();
        var rowsT = new List<CaseRecord>();
        foreach (var r in rows)
        {
            if (r.DxDate is not { } d || (cutoff is { } co && d > co))
            {
                continue;
            }

            var m = YearMonth.Of(d).Index;
            if (m >= w.XStart.Index && m <= w.T.Index)
            {
                x++;
                rowsX.Add(r);
                if (m == w.T.Index)
                {
                    monthT++;
                    rowsT.Add(r);
                }
            }
            else if (m >= w.CStart.Index && m <= w.CEnd.Index)
            {
                c++;
            }
            else if (m >= w.BStart.Index && m <= w.BEnd.Index)
            {
                b++;
            }
            else if (m >= w.AStart.Index && m <= w.AEnd.Index)
            {
                a++;
            }
        }

        var counts = EvaluateCounts(a, b, c, x, monthT, hasBaseline, w.AStart.Vi, excess, settings.PopulationSd,
            EffectiveMinMonthly(province, settings.MinMonthlyByProvince));
        return new PhcrCommune(key, province, commune, rows.Count, counts, w, rowsX, rowsT);
    }

    /// <summary><c>formatPhcrMessage</c>: lời mô tả cảnh báo của một xã (tên tỉnh kèm theo khi dữ liệu có nhiều tỉnh).</summary>
    public static string Message(PhcrCommune item, bool multiProvince) =>
        Message(item.Commune, item.Province, item.Counts, item.Windows, multiProvince);

    /// <summary><c>formatPhcrMessage</c> trên số đếm và cửa sổ.</summary>
    public static string Message(string? commune, string? province, PhcrCounts k, PhcrWindows? w, bool multiProvince)
    {
        var rawComm = JsString.Trim(string.IsNullOrEmpty(commune) ? RecordNormalizer.UnknownPlace : commune);
        var baseName = CommunePrefix.IsMatch(rawComm) ? rawComm : "Xã " + rawComm;
        var label = multiProvince && !string.IsNullOrEmpty(province) && province != RecordNormalizer.UnknownPlace
            ? $"{baseName} ({province})"
            : baseName;
        var tVi = w?.T.Vi ?? "";
        var supp = k.SupplementMet && k.MinMonthly is { } mm ? $"; tháng {tVi}: {k.MonthT} ca ≥ {JsNumber.ToString(mm)}" : "";
        if (!k.HasSufficientBaseline)
        {
            return $"{label}: {k.InsufficientBaselineMessage}{supp}. {SignalDisclaimer}";
        }

        var kText = FormatExcess(k.ExcessOverMean);
        return $"{label}: 12 tháng gần nhất ({w?.XStart.Vi ?? ""}–{w?.XEnd.Vi ?? ""}) {k.X} ca; nền A/B/C = {k.A}/{k.B}/{k.C}; "
            + $"TB {Dec(k.Mean)}; SD {Dec(k.Sd)}; ngưỡng TB+2SD {Dec(k.Threshold)}; vượt TB {Dec(k.Excess)} ca (X > TB + {kText}){supp}. "
            + SignalDisclaimer;
    }

    private static string ReplaceFirst(string s, string find, string with)
    {
        var i = s.IndexOf(find, StringComparison.Ordinal);
        return i < 0 ? s : s[..i] + with + s[(i + find.Length)..];
    }
}
