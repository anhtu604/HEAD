namespace Head.Session;

/// <summary>
/// Phát hiện máy vừa ngủ dậy bằng bước nhảy của đồng hồ: bộ hẹn giờ chạy đều mỗi <see cref="Period"/>; khi máy ngủ,
/// tiến trình bị đóng băng nên khoảng cách giữa hai lần chạy liền nhau vượt xa chu kỳ. Lớp này là lưới an toàn chung cho cả
/// ba hệ điều hành, bổ sung cho tín hiệu riêng của từng hệ điều hành (báo trước khi ngủ). Ngưỡng 60 giây để macOS
/// (App Nap) dồn bộ hẹn giờ của ứng dụng chạy nền không bị hiểu nhầm là ngủ; tự khóa khi không thao tác ngắn nhất là 5 phút.
/// </summary>
public sealed class SuspendDetector(TimeSpan period, TimeSpan tolerance)
{
    public static readonly TimeSpan DefaultPeriod = TimeSpan.FromSeconds(5);
    public static readonly TimeSpan DefaultTolerance = TimeSpan.FromSeconds(60);

    private DateTimeOffset? last;

    public SuspendDetector()
        : this(DefaultPeriod, DefaultTolerance)
    {
    }

    public TimeSpan Period { get; } = period;

    /// <summary>Ghi nhận một lần chạy của bộ hẹn giờ. Trả về true khi khoảng cách từ lần trước cho thấy máy vừa ngủ.</summary>
    public bool Tick(DateTimeOffset now)
    {
        var previous = last;
        last = now;
        return previous is { } p && now - p > Period + tolerance;
    }

    /// <summary>
    /// Đồng hồ hệ thống bị chỉnh lùi cũng làm khoảng cách âm; không coi là ngủ. Gọi khi bắt đầu theo dõi lại (sau khi mở khóa).
    /// </summary>
    public void Reset() => last = null;
}

/// <summary>
/// Đọc dòng của <c>gdbus monitor</c> trên Ubuntu (không cần thư viện D-Bus): tín hiệu <c>PrepareForSleep (true,)</c> của
/// logind (máy sắp ngủ), <c>Lock ()</c> của phiên logind và <c>ActiveChanged (true,)</c> của trình bảo vệ màn hình
/// (khóa màn hình).
/// </summary>
public static class DbusSignalParser
{
    public static LockReason? Parse(string line)
    {
        if (string.IsNullOrEmpty(line))
        {
            return null;
        }

        if (line.Contains(".PrepareForSleep (true", StringComparison.Ordinal))
        {
            return LockReason.SystemSleep;
        }

        if (line.Contains("ScreenSaver.ActiveChanged (true", StringComparison.Ordinal)
            || line.Contains("login1.Session.Lock ()", StringComparison.Ordinal))
        {
            return LockReason.ScreenLocked;
        }

        return null;
    }
}
