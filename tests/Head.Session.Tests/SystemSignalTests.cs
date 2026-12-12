using Head.Session.Platform;

namespace Head.Session.Tests;

public sealed class SystemSignalTests
{
    [Fact]
    public void Suspend_detector_flags_only_large_gaps()
    {
        var d = new SuspendDetector(TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(60));
        var t = new DateTimeOffset(2026, 12, 12, 8, 0, 0, TimeSpan.Zero);
        Assert.False(d.Tick(t));
        Assert.False(d.Tick(t.AddSeconds(5)));
        Assert.False(d.Tick(t.AddSeconds(70)));
        Assert.True(d.Tick(t.AddSeconds(136)));
        Assert.False(d.Tick(t.AddSeconds(100)));
        d.Reset();
        Assert.False(d.Tick(t.AddHours(5)));
    }

    [Theory]
    [InlineData("/org/freedesktop/login1: org.freedesktop.login1.Manager.PrepareForSleep (true,)", LockReason.SystemSleep)]
    [InlineData("/org/freedesktop/login1/session/_32: org.freedesktop.login1.Session.Lock ()", LockReason.ScreenLocked)]
    [InlineData("/org/gnome/ScreenSaver: org.gnome.ScreenSaver.ActiveChanged (true,)", LockReason.ScreenLocked)]
    [InlineData("/ScreenSaver: org.freedesktop.ScreenSaver.ActiveChanged (true,)", LockReason.ScreenLocked)]
    public void Dbus_lock_signals_are_recognised(string line, LockReason expected) =>
        Assert.Equal(expected, DbusSignalParser.Parse(line));

    [Theory]
    [InlineData("/org/freedesktop/login1: org.freedesktop.login1.Manager.PrepareForSleep (false,)")]
    [InlineData("/org/gnome/ScreenSaver: org.gnome.ScreenSaver.ActiveChanged (false,)")]
    [InlineData("/org/freedesktop/login1/session/_32: org.freedesktop.login1.Session.Unlock ()")]
    [InlineData("The name org.gnome.ScreenSaver is owned by :1.42")]
    [InlineData("")]
    public void Other_dbus_lines_are_ignored(string line) => Assert.Null(DbusSignalParser.Parse(line));

    [Fact]
    public void Monitor_locks_after_clock_jump()
    {
        var clock = new ManualClock(new DateTimeOffset(2026, 12, 12, 8, 0, 0, TimeSpan.Zero));
        var reasons = new List<LockReason>();
        using var monitor = SystemLockMonitor.Start(r => { lock (reasons) { reasons.Add(r); } }, clock);
        Assert.Contains("clock-jump", monitor.Sources);
        clock.Advance(TimeSpan.Zero);
        clock.Advance(TimeSpan.FromSeconds(5));
        lock (reasons)
        {
            Assert.DoesNotContain(LockReason.SystemSleep, reasons);
        }

        clock.Advance(TimeSpan.FromMinutes(20));
        lock (reasons)
        {
            Assert.Contains(LockReason.SystemSleep, reasons);
        }
    }

    [Fact]
    public void Windows_watcher_reacts_to_lock_and_suspend_messages()
    {
        if (!OperatingSystem.IsWindows())
        {
            return;
        }

        var reasons = new List<LockReason>();
        using var signal = new SemaphoreSlim(0);
        using var watcher = new WindowsSessionWatcher(r =>
        {
            lock (reasons)
            {
                reasons.Add(r);
            }

            signal.Release();
        });
        Assert.NotEqual(0, watcher.Handle);
        Assert.True(WindowsSessionWatcher.PostMessage(watcher.Handle, WindowsSessionWatcher.WmWtsSessionChange, 0x8, 0));
        Assert.True(WindowsSessionWatcher.PostMessage(watcher.Handle, WindowsSessionWatcher.WmWtsSessionChange, WindowsSessionWatcher.WtsSessionLock, 0));
        Assert.True(WindowsSessionWatcher.PostMessage(watcher.Handle, WindowsSessionWatcher.WmPowerBroadcast, WindowsSessionWatcher.PbtApmSuspend, 0));
        Assert.True(signal.Wait(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken));
        Assert.True(signal.Wait(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken));
        lock (reasons)
        {
            Assert.Equal([LockReason.ScreenLocked, LockReason.SystemSleep], reasons);
        }
    }
}
