
namespace Head.Domain.Js;

/// <summary>
/// Giờ địa phương kiểu đối tượng Date của JS, múi giờ cố định Asia/Ho_Chi_Minh như oracle (TZ=Asia/Ho_Chi_Minh).
/// Thời điểm là số mili giây kể từ 1970-01-01T00:00Z (double, NaN là ngày không hợp lệ). Lịch chuyển múi giờ lấy từ
/// ICU của Node: trước 1911-04-30T16:53:30Z là giờ địa phương trung bình +7:06:30 (getTimezoneOffset trả −426).
/// </summary>
public static class JsLocalTime
{
    public const double MsPerDay = 86400000;

    private const double LmtMinutes = 426.5;

    // (thời điểm UTC bắt đầu, độ lệch so với UTC tính bằng phút)
    private static readonly (double Utc, double Offset)[] Transitions =
    [
        (Utc(1911, 4, 30, 16, 53, 30), 420),
        (Utc(1942, 12, 31, 16, 0, 0), 480),
        (Utc(1945, 3, 14, 15, 0, 0), 540),
        (Utc(1945, 9, 1, 15, 0, 0), 420),
        (Utc(1947, 3, 31, 17, 0, 0), 480),
        (Utc(1955, 6, 30, 17, 0, 0), 420),
        (Utc(1959, 12, 31, 16, 0, 0), 480),
        (Utc(1975, 6, 12, 16, 0, 0), 420),
    ];

    private static double Utc(int y, int mo, int d, int h, int mi, int s) =>
        (MakeDay(y, mo - 1, d) * MsPerDay) + (((h * 60) + mi) * 60000.0) + (s * 1000.0);

    /// <summary>Độ lệch giờ địa phương so với UTC (phút, có thể lẻ) tại một thời điểm.</summary>
    public static double OffsetMinutes(double utcMs)
    {
        var offset = LmtMinutes;
        foreach (var (start, after) in Transitions)
        {
            if (utcMs >= start)
            {
                offset = after;
            }
            else
            {
                break;
            }
        }

        return offset;
    }

    /// <summary><c>Date.prototype.getTimezoneOffset()</c>: số phút nguyên (V8 cắt phần lẻ), NaN nếu ngày không hợp lệ.</summary>
    public static double TimezoneOffset(double utcMs) => double.IsNaN(utcMs) ? double.NaN : -Math.Truncate(OffsetMinutes(utcMs)) + 0.0;

    /// <summary>
    /// Đổi giờ địa phương sang UTC. Giờ rơi vào khoảng bị nhảy qua hoặc lặp lại khi đổi múi dùng độ lệch trước lúc đổi
    /// (như V8).
    /// </summary>
    public static double LocalToUtc(double localMs)
    {
        if (!double.IsFinite(localMs))
        {
            return double.NaN;
        }

        var offset = LmtMinutes;
        foreach (var (start, after) in Transitions)
        {
            if (localMs - (offset * 60000) >= start && localMs - (after * 60000) >= start)
            {
                offset = after;
            }
        }

        return localMs - (offset * 60000);
    }

    /// <summary>Giờ địa phương (mili giây "địa phương" kể từ 1970) của một thời điểm UTC.</summary>
    public static double UtcToLocal(double utcMs) => utcMs + (OffsetMinutes(utcMs) * 60000);

    /// <summary>TimeClip của ECMAScript.</summary>
    public static double TimeClip(double t)
    {
        if (!double.IsFinite(t) || Math.Abs(t) > 8.64e15)
        {
            return double.NaN;
        }

        return Math.Truncate(t) + 0.0;
    }

    /// <summary>MakeDay(năm, tháng tính từ 0, ngày) của ECMAScript, trả số ngày kể từ 1970-01-01.</summary>
    public static double MakeDay(double year, double month, double date)
    {
        if (!double.IsFinite(year) || !double.IsFinite(month) || !double.IsFinite(date))
        {
            return double.NaN;
        }

        var y = Math.Truncate(year);
        var m = Math.Truncate(month);
        var dt = Math.Truncate(date);
        var ym = y + Math.Floor(m / 12);
        var mn = ((m % 12) + 12) % 12;
        if (Math.Abs(ym) > 400000)
        {
            return double.NaN;
        }

        var days = DaysFromCivil((long)ym, (int)mn + 1, 1);
        return days + dt - 1;
    }

    /// <summary>MakeTime của ECMAScript (mili giây trong ngày, có thể âm hoặc vượt một ngày).</summary>
    public static double MakeTime(double hour, double min, double sec, double ms)
    {
        if (!double.IsFinite(hour) || !double.IsFinite(min) || !double.IsFinite(sec) || !double.IsFinite(ms))
        {
            return double.NaN;
        }

        return (Math.Truncate(hour) * 3600000) + (Math.Truncate(min) * 60000) + (Math.Truncate(sec) * 1000) + Math.Truncate(ms);
    }

    /// <summary><c>new Date(y, m, d, h, mi, s, ms)</c> theo giờ địa phương.</summary>
    public static double FromLocal(double y, double m, double d, double h = 0, double mi = 0, double s = 0, double ms = 0)
    {
        if (double.IsFinite(y))
        {
            var yi = Math.Truncate(y);
            if (yi is >= 0 and <= 99)
            {
                y = 1900 + yi;
            }
        }

        return TimeClip(LocalToUtc((MakeDay(y, m, d) * MsPerDay) + MakeTime(h, mi, s, ms)));
    }

    private static long DaysFromCivil(long y, int m, int d)
    {
        y -= m <= 2 ? 1 : 0;
        var era = (y >= 0 ? y : y - 399) / 400;
        var yoe = y - (era * 400);
        var doy = ((153 * (m + (m > 2 ? -3 : 9))) + 2) / 5 + d - 1;
        var doe = (yoe * 365) + (yoe / 4) - (yoe / 100) + doy;
        return (era * 146097) + doe - 719468;
    }

    /// <summary>Các thành phần lịch (năm, tháng 0–11, ngày, giờ, phút, giây, ms, thứ) của một giờ "địa phương" tính bằng ms.</summary>
    public static (double Year, int Month, int Day, int Hour, int Minute, int Second, int Ms, int WeekDay) Fields(double localMs)
    {
        var days = Math.Floor(localMs / MsPerDay);
        var msInDay = localMs - (days * MsPerDay);
        var z = (long)days + 719468;
        var era = (z >= 0 ? z : z - 146096) / 146097;
        var doe = z - (era * 146097);
        var yoe = (doe - (doe / 1460) + (doe / 36524) - (doe / 146096)) / 365;
        var y = yoe + (era * 400);
        var doy = doe - ((365 * yoe) + (yoe / 4) - (yoe / 100));
        var mp = ((5 * doy) + 2) / 153;
        var d = doy - (((153 * mp) + 2) / 5) + 1;
        var m = mp < 10 ? mp + 3 : mp - 9;
        var weekDay = (int)((((long)days % 7) + 11) % 7);
        var ms = (long)msInDay;
        return (m <= 2 ? y + 1 : y, (int)m - 1, (int)d, (int)(ms / 3600000), (int)(ms / 60000 % 60), (int)(ms / 1000 % 60), (int)(ms % 1000), weekDay);
    }
}
