using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;

namespace Head.Session.Platform;

/// <summary>
/// Theo dõi máy ngủ và khóa màn hình để khóa phiên (thiết kế mục 11.3), không dùng gói ngoài:
/// <list type="bullet">
/// <item>Windows: cửa sổ ẩn nhận <c>WM_POWERBROADCAST/PBT_APMSUSPEND</c> (sắp ngủ) và
/// <c>WM_WTSSESSION_CHANGE/WTS_SESSION_LOCK</c> (khóa màn hình).</item>
/// <item>macOS: hỏi trạng thái phiên đồ họa (<c>CGSessionCopyCurrentDictionary</c>, khóa <c>CGSSessionScreenIsLocked</c>)
/// mỗi 2 giây.</item>
/// <item>Ubuntu: đọc tín hiệu D-Bus qua <c>gdbus monitor</c> (logind <c>PrepareForSleep</c>, <c>Session.Lock</c>,
/// <c>ScreenSaver.ActiveChanged</c>); không có <c>gdbus</c> thì bỏ qua.</item>
/// <item>Cả ba: <see cref="SuspendDetector"/> nhận ra máy vừa ngủ dậy khi tín hiệu riêng không tới.</item>
/// </list>
/// Hàm gọi lại chạy trên luồng nền; <see cref="SessionManager.Lock"/> an toàn khi gọi từ nhiều luồng và không làm gì khi
/// phiên đã khóa.
/// </summary>
public sealed class SystemLockMonitor : IDisposable
{
    private readonly List<IDisposable> parts = [];

    private SystemLockMonitor()
    {
    }

    /// <summary>Các nguồn tín hiệu đã bật (để ghi nhật ký kỹ thuật).</summary>
    public IReadOnlyList<string> Sources { get; private set; } = [];

    public static SystemLockMonitor Start(Action<LockReason> onLock, TimeProvider? clock = null)
    {
        clock ??= TimeProvider.System;
        var monitor = new SystemLockMonitor();
        var sources = new List<string>();
        void Safe(LockReason reason)
        {
            try
            {
                onLock(reason);
            }
            catch (Exception)
            {
                // Lỗi khi khóa không được làm dừng luồng theo dõi.
            }
        }

        var detector = new SuspendDetector();
        monitor.parts.Add(clock.CreateTimer(
            _ =>
            {
                if (detector.Tick(clock.GetUtcNow()))
                {
                    Safe(LockReason.SystemSleep);
                }
            },
            null,
            TimeSpan.Zero,
            detector.Period));
        sources.Add("clock-jump");

        try
        {
            if (OperatingSystem.IsWindows())
            {
                monitor.parts.Add(new WindowsSessionWatcher(Safe));
                sources.Add("win32");
            }
            else if (OperatingSystem.IsMacOS())
            {
                monitor.parts.Add(new MacScreenLockPoller(Safe, clock));
                sources.Add("cgsession");
            }
            else if (OperatingSystem.IsLinux())
            {
                foreach (var (bus, dest) in GdbusWatcher.Targets)
                {
                    if (GdbusWatcher.TryStart(bus, dest, Safe) is { } watcher)
                    {
                        monitor.parts.Add(watcher);
                        sources.Add($"gdbus:{dest}");
                    }
                }
            }
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException or Win32Exception or InvalidOperationException)
        {
            // Thiếu API của hệ điều hành: vẫn còn bộ hẹn giờ phát hiện ngủ dậy và tự khóa khi không thao tác.
        }

        monitor.Sources = sources;
        return monitor;
    }

    public void Dispose()
    {
        foreach (var part in parts)
        {
            try
            {
                part.Dispose();
            }
            catch (Exception)
            {
            }
        }

        parts.Clear();
    }
}

/// <summary>Cửa sổ Win32 ẩn (cấp cao nhất, không hiện) chạy vòng thông điệp riêng trên một luồng nền.</summary>
[SupportedOSPlatform("windows")]
public sealed class WindowsSessionWatcher : IDisposable
{
    public const uint WmWtsSessionChange = 0x02B1;
    public const uint WmPowerBroadcast = 0x0218;
    public const nint WtsSessionLock = 0x7;
    public const nint PbtApmSuspend = 0x4;
    private const uint WmClose = 0x0010;
    private const uint WmDestroy = 0x0002;
    private const int NotifyForThisSession = 0;

    private readonly Action<LockReason> onLock;
    private readonly WndProc proc;
    private readonly Thread thread;
    private readonly ManualResetEventSlim ready = new();
    private readonly string className = "HEAD.SessionWatcher." + Guid.NewGuid().ToString("N");
    private Exception? startError;

    public WindowsSessionWatcher(Action<LockReason> onLock)
    {
        this.onLock = onLock;
        proc = WindowProc;
        thread = new Thread(Run) { IsBackground = true, Name = "HEAD session watcher" };
        thread.Start();
        if (!ready.Wait(TimeSpan.FromSeconds(5)))
        {
            throw new InvalidOperationException("Không tạo được cửa sổ theo dõi phiên.");
        }

        if (startError is not null)
        {
            throw new InvalidOperationException("Không tạo được cửa sổ theo dõi phiên.", startError);
        }
    }

    private delegate nint WndProc(nint hwnd, uint msg, nint wParam, nint lParam);

    /// <summary>Cửa sổ ẩn (để kiểm thử gửi thông điệp giả lập).</summary>
    public nint Handle { get; private set; }

    public void Dispose()
    {
        if (Handle != 0)
        {
            PostMessage(Handle, WmClose, 0, 0);
            thread.Join(TimeSpan.FromSeconds(2));
        }

        ready.Dispose();
    }

    private void Run()
    {
        try
        {
            var instance = GetModuleHandle(null);
            var wc = new WndClassEx
            {
                Size = (uint)Marshal.SizeOf<WndClassEx>(),
                WndProc = Marshal.GetFunctionPointerForDelegate(proc),
                Instance = instance,
                ClassName = className,
            };
            if (RegisterClassEx(ref wc) == 0)
            {
                throw new Win32Exception(Marshal.GetLastPInvokeError());
            }

            Handle = CreateWindowEx(0, className, "HEAD", 0, 0, 0, 0, 0, 0, 0, instance, 0);
            if (Handle == 0)
            {
                throw new Win32Exception(Marshal.GetLastPInvokeError());
            }

            if (!WTSRegisterSessionNotification(Handle, NotifyForThisSession))
            {
                throw new Win32Exception(Marshal.GetLastPInvokeError());
            }
        }
        catch (Exception ex)
        {
            startError = ex;
            ready.Set();
            return;
        }

        ready.Set();
        while (GetMessage(out var msg, 0, 0, 0) > 0)
        {
            TranslateMessage(ref msg);
            DispatchMessage(ref msg);
        }
    }

    private nint WindowProc(nint hwnd, uint msg, nint wParam, nint lParam)
    {
        switch (msg)
        {
            case WmWtsSessionChange when wParam == WtsSessionLock:
                onLock(LockReason.ScreenLocked);
                break;
            case WmPowerBroadcast when wParam == PbtApmSuspend:
                onLock(LockReason.SystemSleep);
                break;
            case WmClose:
                DestroyWindow(hwnd);
                return 0;
            case WmDestroy:
                WTSUnRegisterSessionNotification(hwnd);
                PostQuitMessage(0);
                return 0;
        }

        return DefWindowProc(hwnd, msg, wParam, lParam);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WndClassEx
    {
        public uint Size;
        public uint Style;
        public nint WndProc;
        public int ClassExtra;
        public int WindowExtra;
        public nint Instance;
        public nint Icon;
        public nint Cursor;
        public nint Background;
        public string? MenuName;
        public string ClassName;
        public nint IconSmall;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Msg
    {
        public nint Hwnd;
        public uint Message;
        public nint WParam;
        public nint LParam;
        public uint Time;
        public int X;
        public int Y;
        public uint Private;
    }

#pragma warning disable SYSLIB1054 // Cấu trúc có chuỗi: dùng DllImport cho gọn, không cần mã sinh.
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern ushort RegisterClassEx(ref WndClassEx wc);

    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern nint CreateWindowEx(
        uint exStyle, string className, string windowName, uint style, int x, int y, int width, int height, nint parent, nint menu, nint instance, nint param);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern nint DefWindowProc(nint hwnd, uint msg, nint wParam, nint lParam);

    [DllImport("user32.dll")]
    private static extern int GetMessage(out Msg msg, nint hwnd, uint min, uint max);

    [DllImport("user32.dll")]
    private static extern bool TranslateMessage(ref Msg msg);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern nint DispatchMessage(ref Msg msg);

    [DllImport("user32.dll")]
    private static extern bool DestroyWindow(nint hwnd);

    [DllImport("user32.dll")]
    private static extern void PostQuitMessage(int exitCode);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern bool PostMessage(nint hwnd, uint msg, nint wParam, nint lParam);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern nint GetModuleHandle(string? moduleName);

    [DllImport("wtsapi32.dll", SetLastError = true)]
    private static extern bool WTSRegisterSessionNotification(nint hwnd, int flags);

    [DllImport("wtsapi32.dll")]
    private static extern bool WTSUnRegisterSessionNotification(nint hwnd);
#pragma warning restore SYSLIB1054
}

/// <summary>
/// macOS: <c>CGSessionCopyCurrentDictionary</c> chứa khóa <c>CGSSessionScreenIsLocked</c> = true khi màn hình đang khóa.
/// Chỉ dùng hàm C của CoreGraphics và CoreFoundation, không cần cầu nối Objective-C.
/// </summary>
[SupportedOSPlatform("macos")]
internal sealed class MacScreenLockPoller : IDisposable
{
    private const string CoreGraphics = "/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics";
    private const string CoreFoundation = "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation";
    private const uint Utf8 = 0x08000100;

    private readonly ITimer timer;
    private readonly nint lockedKey;
    private bool wasLocked;

    public MacScreenLockPoller(Action<LockReason> onLock, TimeProvider clock)
    {
        lockedKey = CFStringCreateWithCString(0, "CGSSessionScreenIsLocked", Utf8);
        wasLocked = IsScreenLocked();
        timer = clock.CreateTimer(
            _ =>
            {
                var locked = IsScreenLocked();
                if (locked && !wasLocked)
                {
                    onLock(LockReason.ScreenLocked);
                }

                wasLocked = locked;
            },
            null,
            TimeSpan.FromSeconds(2),
            TimeSpan.FromSeconds(2));
    }

    public void Dispose()
    {
        timer.Dispose();
        if (lockedKey != 0)
        {
            CFRelease(lockedKey);
        }
    }

    private bool IsScreenLocked()
    {
        var dict = CGSessionCopyCurrentDictionary();
        if (dict == 0)
        {
            return false;
        }

        try
        {
            var value = CFDictionaryGetValue(dict, lockedKey);
            return value != 0 && CFGetTypeID(value) == CFBooleanGetTypeID() && CFBooleanGetValue(value) != 0;
        }
        finally
        {
            CFRelease(dict);
        }
    }

#pragma warning disable SYSLIB1054
    [DllImport(CoreGraphics)]
    private static extern nint CGSessionCopyCurrentDictionary();

    [DllImport(CoreFoundation, CharSet = CharSet.Ansi)]
    private static extern nint CFStringCreateWithCString(nint allocator, string value, uint encoding);

    [DllImport(CoreFoundation)]
    private static extern nint CFDictionaryGetValue(nint dict, nint key);

    [DllImport(CoreFoundation)]
    private static extern nuint CFGetTypeID(nint value);

    [DllImport(CoreFoundation)]
    private static extern nuint CFBooleanGetTypeID();

    [DllImport(CoreFoundation)]
    private static extern byte CFBooleanGetValue(nint value);

    [DllImport(CoreFoundation)]
    private static extern void CFRelease(nint value);
#pragma warning restore SYSLIB1054
}

/// <summary>Ubuntu: một tiến trình <c>gdbus monitor</c> cho mỗi dịch vụ D-Bus; dừng tiến trình khi Dispose.</summary>
internal sealed class GdbusWatcher : IDisposable
{
    public static readonly (string Bus, string Dest)[] Targets =
    [
        ("--system", "org.freedesktop.login1"),
        ("--session", "org.gnome.ScreenSaver"),
        ("--session", "org.freedesktop.ScreenSaver"),
    ];

    private readonly Process process;

    private GdbusWatcher(Process process) => this.process = process;

    public static GdbusWatcher? TryStart(string bus, string dest, Action<LockReason> onLock)
    {
        var info = new ProcessStartInfo("gdbus")
        {
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        foreach (var arg in new[] { "monitor", bus, "--dest", dest })
        {
            info.ArgumentList.Add(arg);
        }

        var process = new Process { StartInfo = info };
        process.OutputDataReceived += (_, e) =>
        {
            if (e.Data is { } line && DbusSignalParser.Parse(line) is { } reason)
            {
                onLock(reason);
            }
        };
        process.ErrorDataReceived += (_, _) => { };
        try
        {
            if (!process.Start())
            {
                process.Dispose();
                return null;
            }
        }
        catch (Win32Exception)
        {
            process.Dispose();
            return null;
        }

        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        return new GdbusWatcher(process);
    }

    public void Dispose()
    {
        try
        {
            if (!process.HasExited)
            {
                process.Kill();
                process.WaitForExit(1000);
            }
        }
        catch (InvalidOperationException)
        {
        }

        process.Dispose();
    }
}
