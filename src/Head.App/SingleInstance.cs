using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using Photino.NET;

namespace Head.App;

/// <summary>
/// Mỗi thư mục dữ liệu chỉ một HEAD chạy (thiết kế 12.1). Hai tiến trình cùng mở một <c>head.db</c> thì phiên, tự khóa và việc
/// ghi giẫm lên nhau.
/// <list type="bullet">
/// <item>Khóa: tệp <c>head.lock</c> trong thư mục dữ liệu, mở độc quyền (<see cref="FileShare.None"/>; trên macOS, Ubuntu .NET
/// dùng <c>flock</c>). Hệ điều hành nhả khóa khi tiến trình thoát, kể cả khi bị tắt ngang, nên không có khóa "mồ côi".
/// Khóa theo thư mục dữ liệu, không theo tệp chạy: hai bản HEAD ở hai chỗ khác nhau vẫn dùng chung dữ liệu nên cũng bị chặn;
/// <c>--data-dir</c> khác thì chạy song song được (kiểm thử, CI).</item>
/// <item>Bản mở sau gửi "show" qua kênh nội bộ (named pipe; Unix socket trên macOS, Ubuntu), chỉ người dùng hiện tại kết nối
/// được (<see cref="PipeOptions.CurrentUserOnly"/>); bản đang chạy đưa cửa sổ lên trước, bản mở sau thoát.</item>
/// <item>Khởi động lại để cập nhật: bản cũ nhả khóa rồi mới chạy bản mới kèm <see cref="RestartFlag"/>; bản mới chờ khóa tối
/// đa <see cref="RestartWait"/> thay vì coi mình là bản thứ hai.</item>
/// </list>
/// </summary>
internal sealed class SingleInstance : IDisposable
{
    public const string LockFileName = "head.lock";

    /// <summary>Tham số dòng lệnh của lần chạy do bộ cập nhật khởi động lại.</summary>
    public const string RestartFlag = "--restarted";

    public static readonly TimeSpan RestartWait = TimeSpan.FromSeconds(15);

    /// <summary>Kênh vừa nhận tín hiệu và kênh kế tiếp cùng mở trong chốc lát, để lúc nào cũng có kênh đang nghe.</summary>
    private const int MaxServers = 2;

    private static readonly byte[] ShowMessage = "show\n"u8.ToArray();

    private readonly string pipeName;
    private readonly CancellationTokenSource stop = new();

    /// <summary>Các kênh đang mở, tối đa <see cref="MaxServers"/>. Khóa bằng chính nó: sau <see cref="Release"/> không mở thêm kênh nào.</summary>
    private readonly HashSet<NamedPipeServerStream> servers = [];
    private FileStream? lockStream;

    private SingleInstance(FileStream lockStream, string pipeName)
    {
        this.lockStream = lockStream;
        this.pipeName = pipeName;
    }

    /// <summary>
    /// Lấy khóa của thư mục dữ liệu; đang có tiến trình khác giữ thì thử lại tới hết <paramref name="wait"/>, rồi trả về null.
    /// </summary>
    public static SingleInstance? TryAcquire(string dataDirectory, TimeSpan wait)
    {
        Directory.CreateDirectory(dataDirectory);
        var path = Path.Combine(dataDirectory, LockFileName);
        var until = DateTime.UtcNow + wait;
        while (true)
        {
            try
            {
                var stream = new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
                return new SingleInstance(stream, PipeName(dataDirectory));
            }
            catch (IOException) when (DateTime.UtcNow < until)
            {
                Thread.Sleep(200);
            }
            catch (IOException)
            {
                return null;
            }
        }
    }

    /// <summary>Tên kênh theo thư mục dữ liệu (băm, không lộ đường dẫn); Windows, macOS không phân biệt hoa thường.</summary>
    public static string PipeName(string dataDirectory)
    {
        var full = Path.TrimEndingDirectorySeparator(Path.GetFullPath(dataDirectory));
        if (!OperatingSystem.IsLinux())
        {
            full = full.ToUpperInvariant();
        }

        return "HEAD-" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(full)))[..24];
    }

    /// <summary>
    /// Báo bản đang chạy đưa cửa sổ lên trước. Trả về false khi không kết nối được (bản kia đang khởi động hoặc bị treo).
    /// </summary>
    public static bool SignalRunning(string dataDirectory, TimeSpan timeout)
    {
        if (OperatingSystem.IsWindows())
        {
            // Bản mở sau đang là cửa sổ người dùng vừa mở: cho phép bản kia giành quyền lên trước, nếu không Windows chỉ cho
            // nút trên thanh tác vụ nhấp nháy.
            AllowSetForegroundWindow(ASFW_ANY);
        }

        try
        {
            using var client = new NamedPipeClientStream(".", PipeName(dataDirectory), PipeDirection.Out, PipeOptions.CurrentUserOnly);
            client.Connect((int)timeout.TotalMilliseconds);
            client.Write(ShowMessage);
            client.Flush();
            return true;
        }
        catch (Exception ex) when (ex is TimeoutException or IOException or UnauthorizedAccessException)
        {
            return false;
        }
    }

    /// <summary>
    /// Nghe tín hiệu của bản mở sau; <paramref name="onShow"/> chạy ở luồng nền. Kênh kế tiếp mở và nhận ngay trước khi kênh vừa dùng
    /// đóng: trên Linux, macOS, đóng kênh cuối cùng là bỏ luôn các kết nối đang chờ, bên gửi vẫn tưởng đã báo được.
    /// </summary>
    public void Listen(Action onShow)
    {
        var token = stop.Token;
        _ = Task.Run(async () =>
        {
            var server = await OpenAsync(CreateServer, token).ConfigureAwait(false);
            var receiving = ReceiveAsync(server, token);
            while (server is not null)
            {
                var show = await receiving.ConfigureAwait(false);
                var used = server;
                server = TryOpen(NewServer);
                receiving = ReceiveAsync(server, token);
                Close(used);

                if (show && !token.IsCancellationRequested)
                {
                    try
                    {
                        onShow();
                    }
                    catch (Exception)
                    {
                        // Không đưa được cửa sổ lên lần này; lần sau vẫn phải nghe được.
                    }
                }

                if (server is null)
                {
                    server = await OpenAsync(NewServer, token).ConfigureAwait(false);
                    receiving = ReceiveAsync(server, token);
                }
            }
        }, CancellationToken.None);
    }

    /// <summary>
    /// Thôi nghe rồi nhả khóa (trước khi chạy bản mới khi cập nhật). Đóng kênh xong mới nhả khóa: trên Linux, macOS, đóng kênh là xóa tệp
    /// socket, làm sau thì xóa nhầm socket của bản vừa lấy khóa. Gọi nhiều lần không sao.
    /// </summary>
    public void Release()
    {
        if (!stop.IsCancellationRequested)
        {
            stop.Cancel();
        }

        lock (servers)
        {
            foreach (var server in servers)
            {
                server.Dispose();
            }

            servers.Clear();
        }

        Interlocked.Exchange(ref lockStream, null)?.Dispose();
    }

    /// <summary>Như <see cref="Release"/>. Không hủy nguồn hủy: vòng nghe có thể còn đọc mã hủy sau khi được báo dừng.</summary>
    public void Dispose() => Release();

    /// <summary>Đưa cửa sổ lên trước: bỏ thu nhỏ; Windows dùng SetForegroundWindow, macOS và Ubuntu tạm đặt trên cùng.</summary>
    public static void BringToFront(PhotinoWindow window)
    {
        if (window.Minimized)
        {
            window.Minimized = false;
        }

        if (OperatingSystem.IsWindows())
        {
            var hwnd = window.WindowHandle;
            if (IsIconic(hwnd))
            {
                ShowWindow(hwnd, SW_RESTORE);
            }

            SetForegroundWindow(hwnd);
        }
        else
        {
            window.SetTopMost(true);
            window.SetTopMost(false);
        }
    }

    /// <summary>Tham số cho lần chạy lại: như lần này, thêm <see cref="RestartFlag"/> (một lần).</summary>
    public static IEnumerable<string> RestartArguments(IEnumerable<string> current) =>
        current.Where(a => a != RestartFlag).Append(RestartFlag);

    /// <summary>Mở kênh, chưa được thì thử lại; null khi đã <see cref="Release"/>.</summary>
    private async Task<NamedPipeServerStream?> OpenAsync(Func<NamedPipeServerStream> create, CancellationToken token)
    {
        while (!token.IsCancellationRequested)
        {
            if (TryOpen(create) is { } server)
            {
                return server;
            }

            await Task.Delay(200, CancellationToken.None).ConfigureAwait(false);
        }

        return null;
    }

    private NamedPipeServerStream? TryOpen(Func<NamedPipeServerStream> create)
    {
        lock (servers)
        {
            if (stop.IsCancellationRequested)
            {
                return null;
            }

            try
            {
                var server = create();
                servers.Add(server);
                return server;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                return null;
            }
        }
    }

    private void Close(NamedPipeServerStream server)
    {
        lock (servers)
        {
            if (servers.Remove(server))
            {
                server.Dispose();
            }
        }
    }

    /// <summary>Chờ một kết nối và đọc hết tín hiệu; mọi lỗi của lượt này (bên gửi ngắt, sai nội dung, kênh đã đóng) đều là false.</summary>
    private static async Task<bool> ReceiveAsync(NamedPipeServerStream? server, CancellationToken token)
    {
        if (server is null)
        {
            return false;
        }

        try
        {
            await server.WaitForConnectionAsync(token).ConfigureAwait(false);
            return await ReadMessageAsync(server, token).ConfigureAwait(false);
        }
        catch (Exception)
        {
            return false;
        }
    }

    /// <summary>Kênh đầu tiên. Các kênh sau dùng <see cref="NewServer"/>, vì hàm này có thể xóa socket đang nghe.</summary>
    private NamedPipeServerStream CreateServer()
    {
        try
        {
            return NewServer();
        }
        catch (IOException) when (!OperatingSystem.IsWindows())
        {
            // Unix socket còn sót khi lần chạy trước bị tắt ngang (đã giữ khóa nên chắc chắn không ai dùng): xóa rồi tạo lại.
            File.Delete(Path.Combine(Path.GetTempPath(), "CoreFxPipe_" + pipeName));
            return NewServer();
        }
    }

    private NamedPipeServerStream NewServer() => new(
        pipeName, PipeDirection.In, MaxServers, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);

    /// <summary>Đọc tối đa vài byte trong 2 giây; đúng "show\n" thì true.</summary>
    private static async Task<bool> ReadMessageAsync(Stream stream, CancellationToken token)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromSeconds(2));
        var buffer = new byte[ShowMessage.Length];
        var read = 0;
        try
        {
            while (read < buffer.Length)
            {
                var n = await stream.ReadAsync(buffer.AsMemory(read), timeout.Token).ConfigureAwait(false);
                if (n == 0)
                {
                    break;
                }

                read += n;
            }
        }
        catch (OperationCanceledException) when (!token.IsCancellationRequested)
        {
            return false;
        }

        return read == buffer.Length && buffer.AsSpan().SequenceEqual(ShowMessage);
    }

    private const int ASFW_ANY = -1;
    private const int SW_RESTORE = 9;

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool AllowSetForegroundWindow(int processId);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetForegroundWindow(IntPtr hwnd);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsIconic(IntPtr hwnd);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ShowWindow(IntPtr hwnd, int command);
}
