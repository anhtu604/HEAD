using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using Photino.NET;

namespace Head.App;

/// <summary>
/// Khung cửa sổ của HEAD (concept <c>docs/concept/ThanhTieuDe.html</c>, phương án A, duyệt 15/12/2026). Trên Windows, giao
/// diện tự vẽ thanh tiêu đề: cửa sổ vẫn là cửa sổ thường của Windows (viền đổi cỡ, Snap, bóng, góc bo, hiệu ứng thu nhỏ),
/// chỉ phần thanh tiêu đề của hệ thống được gộp vào vùng nội dung (xử lý <c>WM_NCCALCSIZE</c>). Kéo cửa sổ, đổi cỡ ở mép
/// trên làm bằng thông điệp của chính Windows (<c>WM_NCLBUTTONDOWN</c>), nên kéo lên mép màn hình vẫn Snap. Không thêm gói.
/// macOS và Ubuntu giữ thanh tiêu đề của hệ thống; giao diện vẫn hiện thanh của HEAD nhưng không có nút cửa sổ.
/// </summary>
internal sealed class WindowFrame(PhotinoWindow window)
{
    public static bool Custom => OperatingSystem.IsWindows();

    private static readonly HashSet<string> Methods = new(StringComparer.Ordinal)
    {
        "window.state", "window.minimize", "window.toggleMaximize", "window.close", "window.drag", "window.resize",
    };

    private static readonly Dictionary<string, int> Edges = new(StringComparer.Ordinal)
    {
        ["left"] = HTLEFT, ["right"] = HTRIGHT, ["top"] = HTTOP, ["bottom"] = HTBOTTOM,
        ["topLeft"] = HTTOPLEFT, ["topRight"] = HTTOPRIGHT, ["bottomLeft"] = HTBOTTOMLEFT, ["bottomRight"] = HTBOTTOMRIGHT,
    };

    private IntPtr hwnd;
    private IntPtr previous;

    // Giữ tham chiếu để bộ dọn rác không thu hồi hàm Windows đang gọi.
    private WndProc? proc;
    private bool maximized;
    private bool active = true;

    public static bool Handles(string method) => Methods.Contains(method);

    /// <summary>Gắn vào cửa sổ vừa tạo (trên luồng giao diện).</summary>
    public void Attach()
    {
        if (!Custom || hwnd != IntPtr.Zero)
        {
            return;
        }

        hwnd = window.WindowHandle;
        proc = Hook;
        previous = SetWindowLongPtr(hwnd, GWLP_WNDPROC, Marshal.GetFunctionPointerForDelegate(proc));
        maximized = IsZoomed(hwnd);

        // Tính lại vùng không phải nội dung theo Hook: thanh tiêu đề hệ thống biến mất, webview phủ lên chỗ đó.
        SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0, SWP_FRAMECHANGED | SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE);
    }

    public JsonNode? Invoke(string method, JsonNode? p)
    {
        if (method == "window.state")
        {
            return State();
        }

        if (!Custom || hwnd == IntPtr.Zero)
        {
            throw new BridgeException("window.native", "Cửa sổ dùng thanh tiêu đề của hệ điều hành.");
        }

        switch (method)
        {
            case "window.minimize":
                ShowWindow(hwnd, SW_MINIMIZE);
                break;
            case "window.toggleMaximize":
                ShowWindow(hwnd, IsZoomed(hwnd) ? SW_RESTORE : SW_MAXIMIZE);
                break;
            case "window.close":
                // Như bấm nút đóng: qua trình xử lý đóng cửa sổ của HEAD (khóa phiên, dọn thư mục tạm).
                PostMessage(hwnd, WM_SYSCOMMAND, SC_CLOSE, IntPtr.Zero);
                break;
            case "window.drag":
                Begin(HTCAPTION);
                break;
            case "window.resize":
                var edge = p?["edge"] is JsonValue v && v.TryGetValue<string>(out var e) && Edges.TryGetValue(e, out var hit)
                    ? hit
                    : throw new BridgeException("invalid_params", "Mép cửa sổ không hợp lệ.");
                if (!IsZoomed(hwnd))
                {
                    Begin(edge);
                }

                break;
        }

        return State();
    }

    private JsonObject State() => new()
    {
        ["frame"] = Custom ? "custom" : "native",
        ["maximized"] = maximized,
        ["active"] = active,
    };

    /// <summary>Kéo hoặc đổi cỡ như khi bấm giữ vào thanh tiêu đề, mép cửa sổ của Windows.</summary>
    private void Begin(int hit)
    {
        GetCursorPos(out var point);
        ReleaseCapture();
        var position = (IntPtr)((point.Y & 0xFFFF) << 16 | (point.X & 0xFFFF));
        PostMessage(hwnd, WM_NCLBUTTONDOWN, (IntPtr)hit, position);
    }

    private IntPtr Hook(IntPtr handle, uint message, IntPtr wParam, IntPtr lParam)
    {
        switch (message)
        {
            case WM_NCCALCSIZE when wParam != IntPtr.Zero:
            {
                // Để Windows tính viền như cửa sổ thường (giữ viền đổi cỡ trái, phải, dưới), rồi trả phần thanh tiêu đề
                // cho vùng nội dung. Khi phóng to, cửa sổ tràn ra ngoài màn hình đúng bằng bề dày viền: chừa phần đó.
                var top = Marshal.ReadInt32(lParam, 4);
                var result = CallWindowProc(previous, handle, message, wParam, lParam);
                if (IsZoomed(handle))
                {
                    var dpi = GetDpiForWindow(handle);
                    top += GetSystemMetricsForDpi(SM_CYSIZEFRAME, dpi) + GetSystemMetricsForDpi(SM_CXPADDEDBORDER, dpi);
                }

                Marshal.WriteInt32(lParam, 4, top);
                return result;
            }

            case WM_SIZE:
            {
                var now = wParam == SIZE_MAXIMIZED;
                if (wParam != SIZE_MINIMIZED && now != maximized)
                {
                    maximized = now;
                    Notify();
                }

                break;
            }

            case WM_ACTIVATE:
            {
                var now = (wParam.ToInt64() & 0xFFFF) != WA_INACTIVE;
                if (now != active)
                {
                    active = now;
                    Notify();
                }

                break;
            }
        }

        return CallWindowProc(previous, handle, message, wParam, lParam);
    }

    /// <summary>Báo giao diện trạng thái cửa sổ (đổi biểu tượng phóng to, làm mờ thanh khi cửa sổ không được chọn).</summary>
    private void Notify()
    {
        var message = new JsonObject { ["event"] = "window.state", ["payload"] = State() }.ToJsonString();
        ThreadPool.QueueUserWorkItem(_ =>
        {
            try
            {
                window.Invoke(() => window.SendWebMessage(message));
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
            {
                // Cửa sổ đang đóng.
            }
        });
    }

    private delegate IntPtr WndProc(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    private struct Point
    {
        public int X;
        public int Y;
    }

    private const int GWLP_WNDPROC = -4;
    private const uint WM_SIZE = 0x0005;
    private const uint WM_ACTIVATE = 0x0006;
    private const uint WM_NCCALCSIZE = 0x0083;
    private const uint WM_NCLBUTTONDOWN = 0x00A1;
    private const uint WM_SYSCOMMAND = 0x0112;
    private const int SC_CLOSE = 0xF060;
    private const int WA_INACTIVE = 0;
    private const int SIZE_MINIMIZED = 1;
    private const int SIZE_MAXIMIZED = 2;
    private const int SW_MAXIMIZE = 3;
    private const int SW_MINIMIZE = 6;
    private const int SW_RESTORE = 9;
    private const int HTCAPTION = 2;
    private const int HTLEFT = 10;
    private const int HTRIGHT = 11;
    private const int HTTOP = 12;
    private const int HTTOPLEFT = 13;
    private const int HTTOPRIGHT = 14;
    private const int HTBOTTOM = 15;
    private const int HTBOTTOMLEFT = 16;
    private const int HTBOTTOMRIGHT = 17;
    private const int SM_CYSIZEFRAME = 33;
    private const int SM_CXPADDEDBORDER = 92;
    private const uint SWP_NOSIZE = 0x0001;
    private const uint SWP_NOMOVE = 0x0002;
    private const uint SWP_NOZORDER = 0x0004;
    private const uint SWP_NOACTIVATE = 0x0010;
    private const uint SWP_FRAMECHANGED = 0x0020;

    [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")]
    private static extern IntPtr SetWindowLongPtr(IntPtr hwnd, int index, IntPtr value);

    [DllImport("user32.dll", EntryPoint = "CallWindowProcW")]
    private static extern IntPtr CallWindowProc(IntPtr previous, IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ShowWindow(IntPtr hwnd, int command);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsZoomed(IntPtr hwnd);

    [DllImport("user32.dll", EntryPoint = "PostMessageW")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool PostMessage(IntPtr hwnd, uint message, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetCursorPos(out Point point);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr hwnd);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetricsForDpi(int index, uint dpi);
}
