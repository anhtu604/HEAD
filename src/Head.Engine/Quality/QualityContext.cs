namespace Head.Engine.Quality;

/// <summary>Kỳ báo cáo người dùng chọn (biến <c>A</c> của HEAD 1.0). <see cref="Y2"/> = 0 là chưa chọn kỳ.</summary>
/// <param name="Y1">Năm đầu kỳ.</param>
/// <param name="Y2">Năm cuối kỳ; 0 là chưa chọn.</param>
/// <param name="M1">Tháng đầu kỳ (1–12).</param>
/// <param name="M2">Tháng cuối kỳ (1–12).</param>
public sealed record ReportPeriod(int Y1 = 0, int Y2 = 0, int M1 = 1, int M2 = 12)
{
    /// <summary>Kỳ mặc định khi chưa chọn (<c>pendingPeriod</c>).</summary>
    public static readonly ReportPeriod None = new();
}

/// <summary>
/// Ngữ cảnh tổng hợp của HEAD 1.0 (hàm <c>Ee</c>): ngày chốt, ngày chốt tính còn sống/tử vong (không quá cuối kỳ báo
/// cáo) và khoảng 12 tháng tính thời gian chuyển giám sát ca bệnh.
/// </summary>
/// <param name="Cutoff">Ngày chốt (<c>z</c>); null khi dữ liệu không có Ngày XNKĐ và người dùng chưa nhập.</param>
/// <param name="LifeCutoff">Ngày tính còn sống/tử vong (<c>reportLifeCutoff() || z || hôm nay</c>).</param>
/// <param name="Year">Năm của ngày chốt, không có thì năm hiện tại (<c>cy</c>).</param>
/// <param name="TransferStart">Đầu khoảng 12 tháng (<c>dlStart</c>): ngày sau ngày tương ứng của năm trước.</param>
/// <param name="TransferEnd">Cuối khoảng 12 tháng (<c>dlEnd</c>), bằng <paramref name="LifeCutoff"/>.</param>
public sealed record QualityContext(DateOnly? Cutoff, DateOnly LifeCutoff, int Year, DateOnly TransferStart, DateOnly TransferEnd)
{
    /// <param name="cutoff">Ngày chốt.</param>
    /// <param name="period">Kỳ báo cáo.</param>
    /// <param name="today">Ngày hiện tại theo giờ Việt Nam (HEAD 1.0 đọc đồng hồ máy khi không có ngày chốt).</param>
    public static QualityContext Create(DateOnly? cutoff, ReportPeriod period, DateOnly today)
    {
        var e = cutoff ?? today;
        var life = ReportLifeCutoff(cutoff, period) ?? e;
        return new QualityContext(cutoff, life, e.Year, PriorYearDate(life, 1), life);
    }

    /// <summary><c>reportLifeCutoff</c>: ngày chốt, nhưng không quá ngày cuối của tháng cuối kỳ báo cáo.</summary>
    public static DateOnly? ReportLifeCutoff(DateOnly? cutoff, ReportPeriod period)
    {
        if (cutoff is not { } z || period.Y2 == 0)
        {
            return cutoff;
        }

        // new Date(y2, m2, 0): ngày cuối của tháng m2 (1–12); năm 0–99 được hiểu là 1900–1999 như JS.
        var year = period.Y2 is >= 0 and <= 99 ? 1900 + period.Y2 : period.Y2;
        var end = new DateOnly(year, 1, 1).AddMonths(period.M2).AddDays(-1);
        return end < z ? end : z;
    }

    /// <summary><c>priorYearDate</c>: cùng ngày năm trước (ngày lớn hơn số ngày của tháng thì lấy ngày cuối tháng), cộng thêm ngày.</summary>
    public static DateOnly PriorYearDate(DateOnly date, int offsetDays)
    {
        var year = date.Year - 1;
        var day = Math.Min(date.Day, DateTime.DaysInMonth(year, date.Month));
        return new DateOnly(year, date.Month, day).AddDays(offsetDays);
    }

    /// <summary>Ngày chốt mặc định: Ngày XNKĐ mới nhất trên dữ liệu đã gộp trùng.</summary>
    public static DateOnly? DefaultCutoff(IEnumerable<Records.CaseRecord> deduped)
    {
        DateOnly? z = null;
        foreach (var rec in deduped)
        {
            if (rec.DxDate is { } d && (z is null || d > z))
            {
                z = d;
            }
        }

        return z;
    }
}
