namespace Head.Security;

/// <summary>
/// Chờ sau khi nhập sai nhiều lần (thiết kế mục 11.2): sau 5 lần sai chờ 30 giây,
/// mỗi 5 lần sai tiếp theo thời gian chờ tăng gấp đôi, tối đa 15 phút.
/// Bộ đếm nằm trong keystore không mã hóa nên chỉ làm chậm người dùng tại chỗ;
/// lớp bảo vệ chính chống dò mật khẩu là chi phí Argon2id.
/// </summary>
public static class LockoutPolicy
{
    public const int FailuresPerStep = 5;
    public static readonly TimeSpan FirstDelay = TimeSpan.FromSeconds(30);
    public static readonly TimeSpan MaxDelay = TimeSpan.FromMinutes(15);

    public static bool IsLocked(LockoutState state, DateTimeOffset now) =>
        state.LockedUntil is { } until && until > now;

    public static TimeSpan RemainingDelay(LockoutState state, DateTimeOffset now) =>
        state.LockedUntil is { } until && until > now ? until - now : TimeSpan.Zero;

    public static LockoutState RegisterFailure(LockoutState state, DateTimeOffset now)
    {
        var failed = state.FailedCount + 1;
        if (failed % FailuresPerStep != 0)
        {
            return state with { FailedCount = failed };
        }

        var step = failed / FailuresPerStep - 1;
        var seconds = FirstDelay.TotalSeconds * Math.Pow(2, Math.Min(step, 10));
        var delay = TimeSpan.FromSeconds(Math.Min(seconds, MaxDelay.TotalSeconds));
        return new LockoutState(failed, now + delay);
    }

    public static LockoutState RegisterSuccess() => LockoutState.None;
}
