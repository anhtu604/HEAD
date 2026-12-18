using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace Head.App;

/// <summary>
/// Ghi chữ vào bộ nhớ tạm của hệ điều hành cho lệnh <c>app.copyText</c> ("Chép bảng") và ảnh PNG cho lệnh
/// <c>app.copyImage</c> ("Chép ảnh" bản đồ, 2.0.3). Webview tắt quyền dùng bộ nhớ tạm từ JavaScript (để trang không đọc được
/// bộ nhớ tạm), nên giao diện chép qua cầu nối. Không thêm gói: Windows dùng user32 (chữ: CF_UNICODETEXT; ảnh: định dạng
/// "PNG" kèm CF_DIB), macOS dùng <c>pbcopy</c> cho chữ và NSPasteboard (public.png) cho ảnh, Linux dùng <c>wl-copy</c>
/// (Wayland) hoặc <c>xclip</c>, <c>xsel</c> (X11, ảnh chỉ <c>xclip</c>) nếu máy có. Chỉ ghi, không bao giờ đọc bộ nhớ tạm.
/// </summary>
internal static partial class Clipboard
{
    /// <summary>Giới hạn độ dài chữ chép (ký tự): đủ cho bảng lớn nhất của tab Báo cáo.</summary>
    public const int MaxLength = 2_000_000;

    /// <summary>Ghi <paramref name="text"/>; <paramref name="owner"/> là cửa sổ HEAD (Windows cần cửa sổ sở hữu bộ nhớ tạm).</summary>
    public static void Write(string text, IntPtr owner)
    {
        if (text.Length > MaxLength)
        {
            throw new BridgeException("invalid_params", "Nội dung quá dài để chép.");
        }

        var ok = OperatingSystem.IsWindows() ? WriteWindows(text, owner)
            : OperatingSystem.IsMacOS() ? Pipe("pbcopy", [], text)
            : WriteLinux(text);
        if (!ok)
        {
            throw new BridgeException(
                "clipboard.failed",
                OperatingSystem.IsLinux()
                    ? "Không chép được. Máy cần có wl-copy (Wayland) hoặc xclip, xsel (X11)."
                    : "Không chép được. Thử lại sau giây lát.");
        }
    }

    private static bool WriteLinux(string text)
    {
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WAYLAND_DISPLAY")) && Pipe("wl-copy", [], text))
        {
            return true;
        }

        return Pipe("xclip", ["-selection", "clipboard"], text) || Pipe("xsel", ["--clipboard", "--input"], text);
    }

    /// <summary>Chạy công cụ chép của hệ điều hành, đưa chữ UTF-8 vào đầu vào chuẩn.</summary>
    private static bool Pipe(string tool, string[] args, string text) => Pipe(tool, args, new UTF8Encoding(false).GetBytes(text));

    /// <summary>Chạy công cụ chép của hệ điều hành, đưa <paramref name="bytes"/> vào đầu vào chuẩn.</summary>
    private static bool Pipe(string tool, string[] args, byte[] bytes)
    {
        var info = new ProcessStartInfo(tool)
        {
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        foreach (var a in args)
        {
            info.ArgumentList.Add(a);
        }

        // pbcopy đọc theo bảng mã của môi trường: đặt UTF-8 để chữ Việt không hỏng.
        info.Environment["LANG"] = "en_US.UTF-8";
        try
        {
            using var process = Process.Start(info);
            if (process is null)
            {
                return false;
            }

            process.StandardInput.BaseStream.Write(bytes);
            process.StandardInput.Close();
            if (!process.WaitForExit(5000))
            {
                // xclip, wl-copy tự chạy nền để giữ bộ nhớ tạm; tiến trình chính không thoát thì coi như không chép được.
                process.Kill(entireProcessTree: false);
                return false;
            }

            return process.ExitCode == 0;
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or IOException or InvalidOperationException)
        {
            return false;
        }
    }

    private const uint UnicodeText = 13;
    private const uint Moveable = 0x0002;

    private static bool WriteWindows(string text, IntPtr owner)
    {
        // Ứng dụng khác có thể đang giữ bộ nhớ tạm: thử lại vài lần.
        var opened = false;
        for (var i = 0; i < 10 && !(opened = OpenClipboard(owner)); i++)
        {
            Thread.Sleep(20);
        }

        if (!opened)
        {
            return false;
        }

        try
        {
            if (!EmptyClipboard())
            {
                return false;
            }

            var bytes = (text.Length + 1) * 2;
            var memory = GlobalAlloc(Moveable, (nuint)bytes);
            if (memory == IntPtr.Zero)
            {
                return false;
            }

            var target = GlobalLock(memory);
            if (target == IntPtr.Zero)
            {
                GlobalFree(memory);
                return false;
            }

            try
            {
                Marshal.Copy(text.ToCharArray(), 0, target, text.Length);
                Marshal.WriteInt16(target, text.Length * 2, 0);
            }
            finally
            {
                GlobalUnlock(memory);
            }

            // Thành công thì hệ điều hành giữ vùng nhớ; không thành công thì phải tự giải phóng.
            if (SetClipboardData(UnicodeText, memory) == IntPtr.Zero)
            {
                GlobalFree(memory);
                return false;
            }

            return true;
        }
        finally
        {
            CloseClipboard();
        }
    }

#pragma warning disable SYSLIB1054 // Như Head.Session: DllImport để không phải bật mã unsafe cho Head.App.
    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool OpenClipboard(IntPtr owner);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseClipboard();

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EmptyClipboard();

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetClipboardData(uint format, IntPtr memory);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GlobalAlloc(uint flags, nuint bytes);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GlobalLock(IntPtr memory);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalUnlock(IntPtr memory);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GlobalFree(IntPtr memory);
#pragma warning restore SYSLIB1054
}
