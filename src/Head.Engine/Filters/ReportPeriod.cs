using System.Globalization;
using Head.Engine.Records;

namespace Head.Engine.Filters;

/// <summary>Cách so sánh giữa các năm của kỳ báo cáo (ô "So sánh theo năm").</summary>
public enum PeriodComparison
{
    /// <summary>Cùng kỳ: năm chứa ngày chốt chỉ tính đến ngày chốt, các năm khác cùng các tháng đó.</summary>
    Same,

    /// <summary>Cả năm.</summary>
    Full,
}

/// <summary>Kỳ báo cáo người dùng chọn (biến <c>A</c> của HEAD 1.0). <see cref="Y2"/> = 0 là chưa chọn kỳ.</summary>
/// <param name="Y1">Năm đầu kỳ; 0 là chưa có năm.</param>
/// <param name="Y2">Năm cuối kỳ; 0 là chưa chọn.</param>
/// <param name="M1">Tháng đầu kỳ (1–12).</param>
/// <param name="M2">Tháng cuối kỳ (1–12); nhỏ hơn <paramref name="M1"/> thì kỳ vắt qua cuối năm.</param>
/// <param name="Comparison">So sánh cùng kỳ hay cả năm.</param>
public sealed record ReportPeriod(int Y1 = 0, int Y2 = 0, int M1 = 1, int M2 = 12, PeriodComparison Comparison = PeriodComparison.Same)
{
    /// <summary>Kỳ khi chưa chọn (<c>pendingPeriod</c> ban đầu).</summary>
    public static readonly ReportPeriod None = new();
}

/// <summary>Kỳ báo cáo mặc định, nhãn kỳ và điều kiện thuộc kỳ của HEAD 1.0.</summary>
public static class ReportPeriods
{
    private static string Str(int v) => v.ToString(CultureInfo.InvariantCulture);

    /// <summary>Năm có trong dữ liệu: năm XNKĐ và năm tử vong dạng 4 chữ số, tăng dần (<c>pendingPeriod.years</c>).</summary>
    public static IReadOnlyList<int> DataYears(IEnumerable<CaseRecord> deduped)
    {
        var years = new SortedSet<int>();
        foreach (var r in deduped)
        {
            foreach (var y in (ReadOnlySpan<string>)[r.Year, r.DeathYear])
            {
                if (y.Length == 4 && y.All(char.IsAsciiDigit))
                {
                    years.Add(int.Parse(y, CultureInfo.InvariantCulture));
                }
            }
        }

        return [.. years];
    }

    /// <summary>
    /// <c>setDefaultPeriod</c>: năm cuối là năm của ngày chốt (không có thì năm cuối của dữ liệu, rồi năm hiện tại), tối đa
    /// 5 năm; tháng 1 đến tháng của ngày chốt; so sánh cùng kỳ.
    /// </summary>
    public static ReportPeriod Default(IReadOnlyList<int> years, DateOnly? cutoff, int currentYear)
    {
        var y2 = cutoff?.Year ?? (years.Count > 0 ? years[^1] : currentYear);
        var y1 = Math.Min(y2, Math.Max(years.Count > 0 ? years[0] : y2, y2 - 4));
        return new ReportPeriod(y1, y2, 1, cutoff is { } z ? z.Month : 12);
    }

    /// <summary><c>jt</c>: các năm của kỳ, không quá năm của ngày chốt.</summary>
    public static IReadOnlyList<string> Years(ReportPeriod period, DateOnly? cutoff)
    {
        if (period.Y1 == 0)
        {
            return [];
        }

        var last = Math.Min(period.Y2, cutoff?.Year ?? period.Y2);
        return [.. Enumerable.Range(0, Math.Max(0, last - period.Y1 + 1)).Select(i => Str(period.Y1 + i))];
    }

    /// <summary><c>monthInPeriod</c>.</summary>
    public static bool MonthInPeriod(int? month, ReportPeriod period) =>
        month is >= 1 and <= 12 && (period.M1 <= period.M2
            ? month >= period.M1 && month <= period.M2
            : month >= period.M1 || month <= period.M2);

    /// <summary><c>periodMonths</c>: các tháng của kỳ theo thứ tự từ tháng đầu kỳ, không quá <paramref name="limit"/>.</summary>
    public static IReadOnlyList<int> Months(ReportPeriod period, int limit = 12) =>
        [.. Enumerable.Range(0, 12).Select(i => ((period.M1 + i - 1) % 12) + 1).Where(m => m <= limit && MonthInPeriod(m, period))];

    /// <summary><c>monthLabel</c>: "tháng 1–6", "tháng 9–12 và 1–3".</summary>
    public static string MonthLabel(IReadOnlyList<int> months)
    {
        if (months.Count == 0)
        {
            return "không có tháng trước ngày chốt";
        }

        var groups = new List<List<int>>();
        foreach (var month in months)
        {
            if (groups.Count > 0 && groups[^1][^1] + 1 == month)
            {
                groups[^1].Add(month);
            }
            else
            {
                groups.Add([month]);
            }
        }

        return "tháng " + string.Join(" và ", groups.Select(g => g.Count == 1 ? Str(g[0]) : $"{Str(g[0])}–{Str(g[^1])}"));
    }

    /// <summary><c>oi</c>: "2022" hoặc "2022–2026".</summary>
    public static string YearRange(IReadOnlyList<string> years) =>
        years.Count == 0 ? "" : years[0] == years[^1] ? years[0] : $"{years[0]}–{years[^1]}";

    /// <summary><c>gn</c>: nhãn kỳ báo cáo, ví dụ "2022–2026, tháng 1–12".</summary>
    public static string PeriodLabel(ReportPeriod period, DateOnly? cutoff)
    {
        var years = Years(period, cutoff);
        return years.Count > 0 ? $"{YearRange(years)}, {MonthLabel(Months(period))}" : "Chưa có năm";
    }

    /// <summary><c>comparisonMonthLimit</c>: tháng của ngày chốt khi năm chốt nằm trong kỳ, không thì 12.</summary>
    public static int ComparisonMonthLimit(ReportPeriod period, DateOnly? cutoff) =>
        cutoff is { } z && period.Y1 <= z.Year && z.Year <= period.Y2 ? z.Month : 12;

    /// <summary><c>partialCutoffYear</c>: năm của ngày chốt khi ngày chốt không phải 31/12.</summary>
    public static string? PartialCutoffYear(DateOnly? cutoff) =>
        cutoff is { } z && (z.Month != 12 || z.Day != 31) ? Str(z.Year) : null;

    private static string ViDate(DateOnly d) => d.ToString("dd'/'MM'/'yyyy", CultureInfo.InvariantCulture);

    /// <summary><c>comparisonYearLabel</c>: năm chốt dở dang khi so sánh cả năm được ghi "(đến dd/mm/yyyy)".</summary>
    public static string ComparisonYearLabel(string year, ReportPeriod period, DateOnly? cutoff) =>
        period.Comparison == PeriodComparison.Full && year == PartialCutoffYear(cutoff) ? $"{year} (đến {ViDate(cutoff!.Value)})" : year;

    /// <summary><c>comparisonLabel</c>: nhãn "So sánh theo năm".</summary>
    public static string ComparisonLabel(ReportPeriod period, DateOnly? cutoff)
    {
        if (period.Comparison == PeriodComparison.Full)
        {
            var year = PartialCutoffYear(cutoff);
            return year is not null && Years(period, cutoff).Contains(year)
                ? $"Cả năm • {ComparisonYearLabel(year, period, cutoff)}"
                : "Cả năm";
        }

        var months = Months(period, ComparisonMonthLimit(period, cutoff));
        if (months.Count == 0)
        {
            return "So sánh cùng kỳ • Không có tháng trước ngày chốt";
        }

        var partialDay = cutoff is { } z && Years(period, cutoff).Contains(Str(z.Year)) && months.Contains(z.Month)
            && z.Day < DateTime.DaysInMonth(z.Year, z.Month);
        return $"So sánh cùng kỳ {MonthLabel(months)} các năm"
            + (partialDay ? $" (đến ngày {Str(cutoff!.Value.Day)}/{Str(cutoff.Value.Month)})" : "");
    }

    /// <summary>
    /// <c>periodMatcher</c>: sự kiện (năm, tháng, ngày) thuộc kỳ và không sau ngày chốt. <paramref name="annual"/> là cách
    /// đếm theo năm của biểu đồ so sánh: cùng kỳ thì mọi năm chỉ lấy đến tháng và ngày của ngày chốt; cả năm thì lấy đủ 12
    /// tháng.
    /// </summary>
    public static Func<string, int?, DateOnly?, bool> Matcher(ReportPeriod period, DateOnly? cutoff, bool annual = false)
    {
        var cutoffYear = cutoff?.Year ?? 0;
        var cutoffMonth = cutoff?.Month ?? 12;
        // Ngày kế tiếp ngày chốt; ngày chốt 31/12/9999 thì mọi ngày đều trước ngày kế tiếp.
        var nextDay = cutoff is { } c && c < DateOnly.MaxValue ? c.AddDays(1) : (DateOnly?)null;
        var full = annual && period.Comparison == PeriodComparison.Full;
        var same = annual && !full && cutoff is not null && period.Y1 <= cutoffYear && cutoffYear <= period.Y2;
        var monthLimit = same ? cutoffMonth : 12;
        return (year, month, date) =>
        {
            // Number(""): 0; năm của bản ghi luôn rỗng hoặc là số.
            var y = year.Length == 0 ? 0 : double.Parse(year, CultureInfo.InvariantCulture);
            return y >= period.Y1 && y <= period.Y2 && month >= 1 && month <= monthLimit
                && (!full ? MonthInPeriod(month, period) : month <= 12)
                && (cutoff is null || y < cutoffYear || (y == cutoffYear && month <= cutoffMonth && (date is null || nextDay is null || date < nextDay)))
                && (!same || month != cutoffMonth || date is null || date.Value.Day <= cutoff!.Value.Day);
        };
    }
}
