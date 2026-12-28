using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Session;
using Head.Update;
using Head.Session.Platform;
using Photino.NET;

namespace Head.App;

/// <summary>
/// Vỏ ứng dụng HEAD 2.0 (thiết kế mục 4, 12.1). Ở P0 đây là bản thử nghiệm: mở webview, phục vụ giao diện nhúng
/// qua app://head/, chặn mạng, đặt thư mục tạm riêng cho webview và trả lời cầu nối.
/// Tham số dòng lệnh dùng cho kiểm thử tự động:
///   --report &lt;tệp&gt;        ghi kết quả kiểm tra do giao diện gửi về vào tệp JSON
///   --exit-after-report    đóng cửa sổ sau khi nhận kết quả
///   --devtools             bật DevTools (chỉ khi phát triển)
///   --escape-probe &lt;url&gt;   địa chỉ mà giao diện thử thoát tới (máy chủ ghi nhận yêu cầu của CI)
///   --exit-after-seconds &lt;n&gt; đóng cửa sổ sau n giây nếu giao diện chưa gửi kết quả
///   --data-dir &lt;thư mục&gt;   dùng thư mục dữ liệu khác thư mục mặc định (kiểm thử)
///   --session-probe        tạo tài khoản thử với mật khẩu ngẫu nhiên trong thư mục dữ liệu rỗng và để phiên mở, để kiểm
///                          tra việc đóng CSDL khi đóng cửa sổ (sau khi thoát không còn tệp head.db-wal)
///   --restarted            lần chạy do bộ cập nhật khởi động lại: chờ bản cũ nhả khóa thư mục dữ liệu (SingleInstance)
/// </summary>
public static class Program
{
    /// <summary>
    /// Nguồn gốc của giao diện. WebView2 (Windows) không điều hướng tới scheme tự đặt, nên ở đó HEAD chặn http:// và
    /// phục vụ máy chủ head.localhost từ tài nguyên nhúng; yêu cầu tới máy chủ khác đi tiếp ra proxy chặn mạng và hỏng.
    /// macOS và Linux dùng scheme app://head/ (thiết kế mục 12.1).
    /// </summary>
    public static readonly string Scheme = OperatingSystem.IsWindows() ? "http" : "app";
    public static readonly string Host = OperatingSystem.IsWindows() ? "head.localhost" : "head";
    public static string StartUrl => $"{Scheme}://{Host}/index.html";

    [STAThread]
    public static int Main(string[] args)
    {
        var options = Options.Parse(args);
        var dataDirectory = options.DataDirectory ?? AppPaths.DataDirectory;

        // Mỗi thư mục dữ liệu một HEAD: đã có bản đang chạy thì đưa cửa sổ của nó lên trước rồi thoát.
        using var instance = SingleInstance.TryAcquire(dataDirectory, options.Restarted ? SingleInstance.RestartWait : TimeSpan.Zero);
        if (instance is null)
        {
            if (!SingleInstance.SignalRunning(dataDirectory, TimeSpan.FromSeconds(3)))
            {
                Console.Error.WriteLine("HEAD đang chạy với thư mục dữ liệu này nhưng không phản hồi.");
            }

            return 0;
        }

        // Assembly.Location rỗng đúng khi chạy trong gói một tệp: đó là điều cần biết ở đây (IL3000 cảnh báo chính việc này).
#pragma warning disable IL3000
        var singleFile = string.IsNullOrEmpty(typeof(Program).Assembly.Location);
#pragma warning restore IL3000
        var location = AppLocation.Detect(Environment.ProcessPath, singleFile, OperatingSystem.IsMacOS());

        // Giữ lại bản cũ (QĐ-T93) ngay sau khi có khóa thư mục dữ liệu, trước mọi lần ghi. Chạy nền để cửa sổ hiện được dòng đang lưu;
        // SessionBridge không nhận lệnh nào khác cho đến khi xong.
        var updateVersion = UpdateVersion(BridgeHost.AppVersion);
        var archive = new VersionArchive(dataDirectory, updateVersion);
        var previous = PreviousProgram(new UpdateInstaller(dataDirectory, location), updateVersion);
        var preparing = Task.Run(() => archive.Run(previous));

        var webviewRoot = Path.Combine(dataDirectory, "webview-tmp");
        RemoveStaleWebviewFolders(webviewRoot);
        var webviewTemp = Path.Combine(webviewRoot, Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(webviewTemp);
        if (OperatingSystem.IsLinux())
        {
            // WebKitGTK ghi dữ liệu trang (localStorage, IndexedDB, cache) vào XDG_DATA_HOME và XDG_CACHE_HOME; trỏ hai
            // thư mục này vào thư mục tạm của phiên. Phải đặt ở môi trường gốc (setenv) trước khi GTK khởi động:
            // Environment.SetEnvironmentVariable chỉ đổi bản sao của .NET.
            NativeEnvironment.Set("XDG_DATA_HOME", Path.Combine(webviewTemp, "data"));
            NativeEnvironment.Set("XDG_CACHE_HOME", Path.Combine(webviewTemp, "cache"));
        }

        var window = new PhotinoWindow()
            .SetLogVerbosity(options.DevTools ? 2 : 0)
            .SetTitle("HEAD")
            .SetUseOsDefaultSize(false)
            .SetSize(1500, 950)
            .SetMinSize(1100, 700)
            .Center()
            .SetDevToolsEnabled(options.DevTools)
            .SetContextMenuEnabled(options.DevTools)
            .SetGrantBrowserPermissions(false)
            .SetMediaStreamEnabled(false)
            .SetNotificationsEnabled(false)
            .SetFileSystemAccessEnabled(false)
            .SetJavascriptClipboardAccessEnabled(false)
            .SetTemporaryFilesPath(webviewTemp)
            .RegisterCustomSchemeHandler(Scheme, WebAssets.Serve);

        if (AppIcon(AppContext.BaseDirectory, webviewTemp) is { } icon)
        {
            window.SetIconFile(icon);
        }

        if (OperatingSystem.IsWindows())
        {
            // WebView2 dựa trên Chromium: dùng cùng bộ cờ chặn mạng như HEAD 1.0 (offline-lock.js).
            // Khi phát triển (--devtools) mở thêm cổng gỡ lỗi cục bộ để kiểm tra trang từ bên ngoài.
            window.SetBrowserControlInitParameters(options.DevTools
                ? OfflineFlags.Chromium + " --remote-debugging-port=9333"
                : OfflineFlags.Chromium);
        }

        var session = new SessionManager(dataDirectory, BridgeHost.AppVersion) { Archive = archive };
        if (options.SessionProbe)
        {
            preparing.Wait();
        }

        if (options.SessionProbe && session.State == SessionState.NoAccount)
        {
            // Mật khẩu ngẫu nhiên, không lưu ở đâu: tài khoản thử chỉ dùng để có một CSDL đang mở khi đóng cửa sổ.
            session.CreateAccount("Kiểm thử", Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(24)), withRecovery: false);
            session.Database.Settings.Set("probe", "true", DateTimeOffset.UtcNow);
        }

        // Windows: giao diện tự vẽ thanh tiêu đề (WindowFrame); gắn khi cửa sổ đã có HWND.
        var frame = new WindowFrame(window);
        window.RegisterWindowCreatedHandler((_, _) => frame.Attach());
        window.RegisterWindowCreatedHandler((_, _) => instance.Listen(() =>
        {
            try
            {
                window.Invoke(() => SingleInstance.BringToFront(window));
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
            {
                // Cửa sổ đang đóng.
            }
        }));

        // Bộ cập nhật (thiết kế 15.1): chỉ bản phát hành một tệp mới cập nhật tại chỗ được. Dọn tệp tạm của lần cập nhật trước.
        var updates = new UpdateManager(
            dataDirectory, updateVersion, location, TrustedKeyList.Embedded, SourceList.Embedded,
            new UpdateClient(UpdateClient.CreateHttpClient(BridgeHost.AppVersion)),
            previousKept: archive.HasProgram);
        // Dọn sau khi lưu xong: tệp chạy cũ chỉ được xóa khi đã nằm trong bản lưu.
        _ = preparing.ContinueWith(_ => updates.Installer.Cleanup(), TaskScheduler.Default);
        var updateBridge = new UpdateBridge(updates, session, archive) { Preparing = preparing };
        var sessionBridge = new SessionBridge(session) { Opened = updateBridge.SessionOpened, Preparing = preparing };

        var analysisBridge = new AnalysisBridge(session);
        var hmedBridge = new HmedBridge(session);
        var linkBridge = new LinkBridge(session, analysisBridge, hmedBridge);
        var tt05Bridge = new Tt05Bridge(session, analysis: analysisBridge, hmed: hmedBridge)
        {
            PickGoalsFile = () => window.ShowOpenFile("Chọn tệp chỉ tiêu và số ước tính", null, false, [("Tệp mẫu của HEAD (.xlsx)", ["*.xlsx"])]),
            Linked = linkBridge.Linked,
        };
        analysisBridge.Cascade95 = tt05Bridge.PrepareNd30;
        var host = new BridgeHost(
            window, options, webviewTemp, sessionBridge, new WorkBridge(session, dataDirectory), analysisBridge, hmedBridge,
            linkBridge, frame, updateBridge, tt05Bridge);
        analysisBridge.Progress = hmedBridge.Progress = linkBridge.Progress = host.NotifyProgress;
        host.BeforeRestart = instance.Release;
        session.Locked += host.NotifyLocked;
        var lockMonitor = SystemLockMonitor.Start(reason => session.Lock(reason));
        window.RegisterWebMessageReceivedHandler((_, message) => host.Handle(message));

        // Trên macOS, Photino kết thúc tiến trình ngay khi đóng cửa sổ: mã sau WaitForClose() không chạy (thiết kế 12.1).
        // Vì vậy khóa phiên (đóng CSDL, ghi đè khóa) ở đây. Thư mục tạm của webview còn bị webview giữ nên chỉ xóa được
        // sau WaitForClose() trên Windows và Ubuntu; trên macOS, lần chạy sau xóa thư mục còn sót.
        window.RegisterWindowClosingHandler((_, _) =>
        {
            lockMonitor.Dispose();
            session.Locked -= host.NotifyLocked;
            session.Dispose();
            return false;
        });
        window.Load(new Uri(StartUrl));
        if (options.ExitAfterSeconds is { } seconds)
        {
            // Lưới an toàn cho kiểm thử tự động: đóng cửa sổ nếu giao diện không báo kết quả.
            _ = Task.Run(async () =>
            {
                await Task.Delay(TimeSpan.FromSeconds(seconds));
                host.MarkTimedOut();
                window.Invoke(window.Close);
            });
        }

        window.WaitForClose();

        // Đóng cửa sổ theo cách khác (Close() từ mã) cũng qua trình xử lý trên; gọi lại để chắc chắn, không làm gì nếu đã khóa.
        lockMonitor.Dispose();
        session.Dispose();
        TryDelete(webviewTemp);
        return host.ExitCode;
    }

    /// <summary>
    /// Icon của cửa sổ: <c>Assets/head.ico</c> trên Windows (thanh tiêu đề, Alt+Tab), <c>Assets/head.png</c> trên Ubuntu (GTK).
    /// macOS lấy icon từ gói ứng dụng (đóng gói ở giai đoạn P5), Photino không đổi icon cửa sổ ở đó. Bản phát hành một tệp không
    /// có thư mục Assets cạnh tệp chạy: ghi icon nhúng trong tệp chạy vào <paramref name="extractTo"/> (thư mục tạm của lần chạy).
    /// Không có icon thì dùng icon mặc định, không dừng ứng dụng.
    /// </summary>
    internal static string? AppIcon(string baseDirectory, string? extractTo = null)
    {
        var name = OperatingSystem.IsWindows() ? "head.ico" : OperatingSystem.IsLinux() ? "head.png" : null;
        if (name is null)
        {
            return null;
        }

        var path = Path.Combine(baseDirectory, "Assets", name);
        if (File.Exists(path))
        {
            return path;
        }

        using var embedded = typeof(Program).Assembly.GetManifestResourceStream("assets/" + name);
        if (embedded is null || extractTo is null)
        {
            return null;
        }

        try
        {
            Directory.CreateDirectory(extractTo);
            var target = Path.Combine(extractTo, name);
            using (var file = File.Create(target))
            {
                embedded.CopyTo(file);
            }

            return target;
        }
        catch (IOException)
        {
            return null;
        }
        catch (UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>Tệp chạy của bản trước còn cạnh bản này; kèm phiên bản khi trạng thái của bộ cập nhật khớp bản đang chạy.</summary>
    internal static PreviousProgram? PreviousProgram(UpdateInstaller installer, string version)
    {
        if (installer.ReadState() is { Status: "applied" or "confirmed" } state && state.To == version)
        {
            return new PreviousProgram(state.PreviousPath, state.From);
        }

        return File.Exists(installer.PreviousPath) || Directory.Exists(installer.PreviousPath) ? new PreviousProgram(installer.PreviousPath, null) : null;
    }

    /// <summary>Phiên bản dạng SemVer cho bộ cập nhật (bỏ phần +commit); không đọc được thì coi như 0.0.0.</summary>
    private static string UpdateVersion(string informational) =>
        SemVersion.TryParse(informational, out var version) ? version.ToString() : "0.0.0";

    /// <summary>Thư mục tạm còn sót khi lần chạy trước bị dừng đột ngột; thư mục đang dùng (bị khóa) được bỏ qua.</summary>
    private static void RemoveStaleWebviewFolders(string root)
    {
        if (!Directory.Exists(root))
        {
            return;
        }

        foreach (var directory in Directory.EnumerateDirectories(root))
        {
            try
            {
                Directory.Delete(directory, recursive: true);
            }
            catch (IOException)
            {
            }
            catch (UnauthorizedAccessException)
            {
            }
        }
    }

    private static void TryDelete(string directory)
    {
        // Tiến trình webview có thể còn giữ tệp vài trăm mili giây sau khi đóng cửa sổ.
        for (var attempt = 0; attempt < 20 && Directory.Exists(directory); attempt++)
        {
            try
            {
                Directory.Delete(directory, recursive: true);
            }
            catch (IOException)
            {
                Thread.Sleep(250);
            }
            catch (UnauthorizedAccessException)
            {
                Thread.Sleep(250);
            }
        }
    }
}

internal sealed record Options(
    string? ReportPath, bool ExitAfterReport, bool DevTools, int? ExitAfterSeconds, string? EscapeProbe, string? DataDirectory, bool SessionProbe,
    bool Restarted = false)
{
    public static Options Parse(string[] args)
    {
        string? report = null;
        int? exitAfter = null;
        string? probe = null;
        string? dataDir = null;
        for (var i = 0; i < args.Length; i++)
        {
            if (args[i] == "--report" && i + 1 < args.Length)
            {
                report = args[++i];
            }
            else if (args[i] == "--data-dir" && i + 1 < args.Length)
            {
                dataDir = Path.GetFullPath(args[++i]);
            }
            else if (args[i] == "--escape-probe" && i + 1 < args.Length)
            {
                probe = args[++i];
            }
            else if (args[i] == "--exit-after-seconds" && i + 1 < args.Length)
            {
                exitAfter = int.Parse(args[++i], System.Globalization.CultureInfo.InvariantCulture);
            }
        }

        return new Options(
            report, args.Contains("--exit-after-report"), args.Contains("--devtools"), exitAfter, probe, dataDir, args.Contains("--session-probe"),
            args.Contains(SingleInstance.RestartFlag));
    }
}

internal static class AppPaths
{
    /// <summary>Thư mục dữ liệu theo hệ điều hành (thiết kế mục 10.1).</summary>
    public static string DataDirectory
    {
        get
        {
#if TT05_PREVIEW
            const string folder = "HEAD-TT05-Test";
#else
            const string folder = "HEAD";
#endif
            if (OperatingSystem.IsWindows())
            {
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), folder);
            }

            if (OperatingSystem.IsMacOS())
            {
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Library", "Application Support", folder);
            }

            var xdg = Environment.GetEnvironmentVariable("XDG_DATA_HOME");
            var root = string.IsNullOrEmpty(xdg)
                ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".local", "share")
                : xdg;
            return Path.Combine(root, folder.ToLowerInvariant());
        }
    }
}

internal static partial class NativeEnvironment
{
    [System.Runtime.InteropServices.DllImport("libc", EntryPoint = "setenv", SetLastError = true)]
    private static extern int SetEnv(string name, string value, int overwrite);

    public static void Set(string name, string value)
    {
        if (SetEnv(name, value, 1) != 0)
        {
            throw new InvalidOperationException($"setenv {name} lỗi {Marshal.GetLastPInvokeError()}");
        }
    }
}

internal static class OfflineFlags
{
    public const string Chromium =
        "--proxy-server=127.0.0.1:9 --proxy-bypass-list=<-loopback> " +
        "--host-resolver-rules=\"MAP * ~NOTFOUND\" " +
        "--disable-background-networking --disable-component-update --disable-domain-reliability " +
        "--disable-sync --no-pings --dns-prefetch-disable --disable-quic --disable-breakpad " +
        "--disable-features=AutofillServerCommunication,OptimizationHints,MediaRouter";
}

internal static class WebAssets
{
    private static readonly Assembly Assembly = typeof(WebAssets).Assembly;

    private static readonly Dictionary<string, string> ContentTypes = new(StringComparer.OrdinalIgnoreCase)
    {
        [".html"] = "text/html; charset=utf-8",
        [".js"] = "text/javascript; charset=utf-8",
        [".css"] = "text/css; charset=utf-8",
        [".json"] = "application/json",
        [".svg"] = "image/svg+xml",
        [".png"] = "image/png",
        [".woff"] = "font/woff",
        [".woff2"] = "font/woff2",
    };

    public static Stream? Serve(object sender, string scheme, string url, out string contentType)
    {
        var uri = new Uri(url);
        contentType = "text/plain; charset=utf-8";
        if (!string.Equals(uri.Host, Program.Host, StringComparison.OrdinalIgnoreCase))
        {
            // Không phải giao diện của HEAD: không trả lời, để yêu cầu đi tới proxy chặn mạng.
            return null;
        }

        var path = uri.AbsolutePath.TrimStart('/');
        if (path.Length == 0)
        {
            path = "index.html";
        }

        var resource = Assembly.GetManifestResourceStream("web/" + path)
            ?? Assembly.GetManifestResourceStream("web/" + path.Replace('/', '\\'));
        if (resource is null || path.Contains("..", StringComparison.Ordinal))
        {
            return new MemoryStream("Không tìm thấy"u8.ToArray());
        }

        contentType = ContentTypes.GetValueOrDefault(Path.GetExtension(path), "application/octet-stream");
        return resource;
    }
}

/// <summary>Xử lý tin nhắn từ giao diện: { id, method, params } → { id, result } hoặc { id, error }.</summary>
internal sealed class BridgeHost(
    PhotinoWindow window, Options options, string webviewTemp, SessionBridge session, WorkBridge work, AnalysisBridge analysis, HmedBridge hmed,
    LinkBridge link, WindowFrame frame, UpdateBridge update, Tt05Bridge tt05)
{
    private readonly SessionScope scope = analysis.Scope;

    public static string AppVersion =>
        typeof(Program).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "?";

    public static string AppCopyright =>
        typeof(Program).Assembly.GetCustomAttribute<AssemblyCopyrightAttribute>()?.Copyright
        ?? "© 2026 · Bản quyền thuộc Cục Phòng bệnh, với sự tham gia đóng góp của Viện Pasteur Thành phố Hồ Chí Minh, Viện Vệ sinh dịch tễ Trung ương, U.S. CDC tại Việt Nam.";

    public int ExitCode { get; private set; } = 2;

    /// <summary>Gọi ngay trước khi chạy bản mới (hoặc bản cũ khi quay về): nhả khóa thư mục dữ liệu.</summary>
    public Action? BeforeRestart { get; set; }

    public void MarkTimedOut()
    {
        if (ExitCode == 2)
        {
            Console.Error.WriteLine("Hết thời gian chờ: giao diện không gửi kết quả kiểm tra.");
        }
    }

    public void Handle(string raw)
    {
        JsonNode? request;
        try
        {
            request = JsonNode.Parse(raw);
        }
        catch (JsonException)
        {
            return;
        }

        var id = request?["id"]?.GetValue<int>() ?? 0;
        var method = request?["method"]?.GetValue<string>() ?? "";
        var p = request?["params"];
        if (method == "data.import")
        {
            Import(id, p);
            return;
        }

        if (method == "data.importMapped")
        {
            ImportMapped(id, method, p);
            return;
        }

        if (method == "data.columns")
        {
            Analyze(id, method, () => work.BeginColumns(p));
            return;
        }

        if (method == "data.setColumns")
        {
            Respond(id, method, () =>
            {
                var result = work.Invoke(method, p);
                analysis.Forget();
                link.Forget();
                return result;
            });
            return;
        }

        if (UpdateBridge.BackgroundMethods.Contains(method))
        {
            UpdateBackground(id, method);
            return;
        }

        if (UpdateBridge.RestartMethods.Contains(method))
        {
            UpdateRestart(id, method, p);
            return;
        }

        if (AnalysisBridge.ExportMethods.Contains(method))
        {
            SaveExport(id, method, () => analysis.BeginExportScoped(method, p, work.CurrentTier()));
            return;
        }

        if (HmedBridge.ExportMethods.Contains(method))
        {
            SaveExport(id, method, () => hmed.BeginExportScoped(method, p, work.CurrentTier()));
            return;
        }

        if (LinkBridge.ExportMethods.Contains(method))
        {
            SaveExport(id, method, () => link.BeginExportScoped(method, p, work.CurrentTier()));
            return;
        }

        if (Tt05Bridge.ExportMethods.Contains(method))
        {
            SaveExport(id, method, () => tt05.BeginExportScoped(method, p, work.CurrentTier()));
            return;
        }

        if (Tt05Bridge.Handles(method))
        {
            Analyze(id, method, () => tt05.BeginScoped(method, p, work.CurrentTier()));
            return;
        }

        if (AnalysisBridge.DedupChangeMethods.Contains(method))
        {
            DedupChange(id, method, p);
            return;
        }

        if (AnalysisBridge.Handles(method))
        {
            Analyze(id, method, () => analysis.BeginScoped(method, p, work.CurrentTier()));
            return;
        }

        if (HmedBridge.Handles(method))
        {
            Analyze(id, method, () => hmed.BeginScoped(method, p));
            return;
        }

        if (LinkBridge.Handles(method))
        {
            Analyze(id, method, () => link.BeginScoped(method, p, work.CurrentTier()));
            return;
        }

        if (method is "data.remove" && (p?["id"]?.GetValue<long>() is not { } removing
            || work.KindOf(removing) is not (Head.Data.DatasetKinds.Hmed or Head.Data.DatasetKinds.A6 or Head.Data.DatasetKinds.Tt05 or Head.Data.DatasetKinds.Tt05Commune or Head.Data.DatasetKinds.Tt05Annual)))
        {
            // Bộ HIV INFO đổi: bỏ dữ liệu phân tích đang giữ trong bộ nhớ. Đổi tuyến thì không cần: analysis.run so tuyến
            // và chỉ tính lại phần theo tuyến. Gỡ tệp HMED không đổi phân tích HIV INFO.
            analysis.Forget();
        }

        Respond(id, method, () =>
            session.Handles(method) ? session.Invoke(method, p)
            : work.Handles(method) ? work.Invoke(method, p)
            : WindowFrame.Handles(method) ? frame.Invoke(method, p)
            : UpdateBridge.Handles(method) ? update.Invoke(method, p)
            : method switch
            {
                "host.info" => HostInfo(),
                "host.report" => Report(p),
                "host.log" => Log(p),
                "app.copyText" => CopyText(p),
                "app.copyImage" => CopyImage(p),
                "app.openFeedback" => Feedback.Open(),
                _ => throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}"),
            });
    }

    /// <summary>
    /// <c>app.copyText { text }</c>: chép chữ vào bộ nhớ tạm của hệ điều hành ("Chép bảng"). Chỉ khi phiên đang mở, vì chữ
    /// chép lấy từ dữ liệu đã giải mã.
    /// </summary>
    private JsonNode? CopyText(JsonNode? p)
    {
        if (!session.Unlocked)
        {
            throw new BridgeException("locked", "Phiên đang khóa.");
        }

        var text = p?["text"] is JsonValue v && v.TryGetValue<string>(out var t)
            ? t
            : throw new BridgeException("invalid_params", "Thiếu nội dung cần chép.");
        Clipboard.Write(text, window.WindowHandle);
        return new JsonObject { ["copied"] = true };
    }

    /// <summary>
    /// <c>app.copyImage { png }</c> ("Chép ảnh" bản đồ, D12): <c>png</c> là tệp PNG dạng base64, không có tiền tố data:. Chỉ
    /// khi phiên đang mở, vì ảnh vẽ từ dữ liệu đã giải mã.
    /// </summary>
    private JsonNode? CopyImage(JsonNode? p)
    {
        if (!session.Unlocked)
        {
            throw new BridgeException("locked", "Phiên đang khóa.");
        }

        var text = p?["png"] is JsonValue v && v.TryGetValue<string>(out var t) && t.Length > 0
            ? t
            : throw new BridgeException("invalid_params", "Thiếu ảnh cần chép.");
        if (text.Length > (long)Clipboard.MaxImageBytes * 4 / 3 + 4)
        {
            throw new BridgeException("invalid_params", "Ảnh quá lớn để chép.");
        }

        byte[] png;
        try
        {
            png = Convert.FromBase64String(text);
        }
        catch (FormatException)
        {
            throw new BridgeException("invalid_params", "Ảnh chép không phải PNG.");
        }

        Clipboard.WriteImage(png, window.WindowHandle);
        return new JsonObject { ["copied"] = true };
    }

    /// <summary>Chạy lệnh và gửi kết quả hoặc lỗi. Phải gọi trên luồng giao diện.</summary>
    private void Respond(int id, string method, Func<JsonNode?> run)
    {
        try
        {
            var result = run();
            Reply(new JsonObject { ["id"] = id, ["result"] = result });
        }
        catch (BridgeException ex)
        {
            Reply(new JsonObject { ["id"] = id, ["error"] = new JsonObject { ["code"] = ex.Code, ["message"] = ex.Message } });
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            // Lỗi ngoài dự kiến không được làm sập cửa sổ; chi tiết chỉ ghi ra luồng lỗi, không gửi kèm dữ liệu.
            Console.Error.WriteLine($"[bridge] {method}: {ex.GetType().Name}");
            Reply(new JsonObject { ["id"] = id, ["error"] = new JsonObject { ["code"] = "internal", ["message"] = "Lỗi nội bộ." } });
        }
    }

    private int importing;
    private int exporting;

    /// <summary>
    /// <c>update.check</c>, <c>update.download</c>, <c>update.openFile</c>: chạy ở luồng nền, trả kết quả trên luồng giao diện.
    /// Hộp thoại chọn tệp mở từ luồng nền (Photino chuyển về luồng giao diện), như <c>data.import</c>. Xong thì báo thêm sự kiện
    /// <c>update.changed</c>.
    /// </summary>
    private void UpdateBackground(int id, string method)
    {
        Task<JsonNode?> task;
        try
        {
            task = update.Start(method, PickUpdateFile, NotifyUpdateProgress);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Respond(id, method, () => throw ex);
            return;
        }

        _ = task.ContinueWith(t =>
        {
            try
            {
                // update.changed: thẻ Cập nhật mở lại giữa chừng (rời Cài đặt trong lúc tải) cũng biết đã xong.
                var changed = new JsonObject { ["event"] = "update.changed", ["payload"] = null }.ToJsonString();
                window.Invoke(() =>
                {
                    Respond(id, method, () => t.IsFaulted ? throw t.Exception!.InnerException! : t.Result);
                    window.SendWebMessage(changed);
                });
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
            {
                // Cửa sổ đang đóng.
            }
        }, TaskScheduler.Default);
    }

    private string? PickUpdateFile()
    {
        var paths = window.ShowOpenFile("Chọn tệp cập nhật HEAD", null, false, [("Tệp cập nhật HEAD (.headupdate)", ["*.headupdate"])]);
        return paths is { Length: > 0 } && !string.IsNullOrEmpty(paths[0]) ? paths[0] : null;
    }

    /// <summary>
    /// <c>update.apply</c>, <c>update.rollback</c>: đặt bản mới (hoặc bản cũ), chạy nó với cùng tham số dòng lệnh, rồi đóng
    /// cửa sổ. Bản vừa chạy tự xác nhận khi mở được CSDL.
    /// </summary>
    private void UpdateRestart(int id, string method, JsonNode? p)
    {
        AppLocation location;
        try
        {
            location = update.PrepareRestart(method, p);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Respond(id, method, () => ex is IOException or UnauthorizedAccessException
                ? throw new BridgeException("update.install", "Không đặt được bản mới: " + ex.Message)
                : throw ex);
            return;
        }

        try
        {
            // Nhả khóa thư mục dữ liệu trước (phiên đã khóa, CSDL đã đóng); bản mới chờ khóa nhờ --restarted.
            BeforeRestart?.Invoke();
            UpdateInstaller.Launch(location, SingleInstance.RestartArguments(Environment.GetCommandLineArgs().Skip(1)));
        }
        catch (Exception ex) when (ex is UpdateException or System.ComponentModel.Win32Exception or IOException)
        {
            // Bản mới đã ở đúng chỗ: người dùng mở lại HEAD bằng tay.
            Console.Error.WriteLine($"[update] launch: {ex.GetType().Name}: {ex.Message}");
        }

        Respond(id, method, () => new JsonObject { ["restarting"] = true });
        window.Close();
    }

    /// <summary>Sự kiện <c>update.progress { received, total }</c> khi tải bản mới (gọi từ luồng nền).</summary>
    private void NotifyUpdateProgress(long received, long total)
    {
        var message = new JsonObject
        {
            ["event"] = "update.progress",
            ["payload"] = new JsonObject { ["received"] = received, ["total"] = total },
        }.ToJsonString();
        try
        {
            window.Invoke(() => window.SendWebMessage(message));
        }
        catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
        {
        }
    }

    /// <summary>
    /// Lệnh xuất tệp (<c>analysis.exportReport</c>, <c>analysis.exportQuality</c>, <c>analysis.exportDedup</c>,
    /// <c>analysis.exportNd30</c>, <c>analysis.exportCharts</c>, <c>analysis.exportSlides</c>, <c>analysis.exportEmbed</c>,
    /// <c>hmed.exportExcel</c>, <c>hmed.exportSlides</c>, <c>link.export</c>): dựng tệp ở luồng nền, mở hộp thoại chọn thư mục (Photino không điền sẵn được tên tệp trong
    /// hộp thoại lưu, nên HEAD đặt tên mặc định như HEAD 1.0), ghi tệp mới không ghi đè, rồi ghi nhật ký và nhớ thư mục trên luồng giao diện. Mỗi lúc chỉ một lần xuất.
    /// </summary>
    private void SaveExport(int id, string method, Func<(SessionToken Token, Func<ExportFile> Build)> begin)
    {
        SessionToken token;
        Func<ExportFile> build;
        try
        {
            (token, build) = begin();
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Respond(id, method, () => throw ex);
            return;
        }

        if (Interlocked.CompareExchange(ref exporting, 1, 0) != 0)
        {
            Respond(id, method, () => throw new BridgeException("export.busy", "Đang lưu một tệp khác."));
            return;
        }

        _ = Task.Run(() =>
        {
            Func<JsonNode?> finish;
            Action? abandon = null;
            try
            {
                finish = SessionCoordinator.PrepareExport(
                    scope,
                    token,
                    build,
                    file =>
                    {
                        var start = file.Folder is { } f && Directory.Exists(f) && !ExportTarget.IsNetwork(f)
                            ? f
                            : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
                        var folders = window.ShowOpenFolder("Chọn thư mục lưu " + file.FileName, start, false);
                        return folders is { Length: > 0 } && !string.IsNullOrEmpty(folders[0]) ? folders[0] : null;
                    },
                    analysis.Exported,
                    cleanup => abandon = cleanup);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                finish = () => throw ex;
            }

            try
            {
                window.Invoke(() =>
                {
                    try
                    {
                        Respond(id, method, finish);
                    }
                    finally
                    {
                        Volatile.Write(ref exporting, 0);
                    }
                });
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
            {
                // Cửa sổ đang đóng.
                abandon?.Invoke();
                Volatile.Write(ref exporting, 0);
            }
        });
    }

    /// <summary>
    /// <c>analysis.*</c>, <c>hmed.*</c>, <c>link.*</c>: đọc tuyến và dữ liệu đã lưu trên luồng giao diện (<paramref name="begin"/>), tính ở
    /// luồng nền, gửi kết quả trên luồng giao diện. Các lần gọi độc lập với nhau; giao diện chỉ dùng kết quả của lần gọi mới nhất.
    /// </summary>
    private void ImportMapped(int id, string method, JsonNode? p)
    {
        SessionToken token;
        try
        {
            token = scope.Capture();
        }
        catch (BridgeException ex)
        {
            Respond(id, method, () => throw ex);
            return;
        }

        if (Interlocked.CompareExchange(ref importing, 1, 0) != 0)
        {
            Respond(id, method, () => throw new BridgeException("data.busy", "Đang nạp một tệp khác."));
            return;
        }

        _ = Task.Run(() =>
        {
            Func<JsonNode?> finish;
            try
            {
                finish = work.PrepareMapped(token, p, analysis);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                finish = () => throw ex;
            }

            try
            {
                window.Invoke(() =>
                {
                    Respond(id, method, finish);
                    link.Forget();
                });
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
            {
                // Cửa sổ đang đóng.
            }
            finally
            {
                Volatile.Write(ref importing, 0);
            }
        });
    }

    private void Analyze(int id, string method, Func<(SessionToken Token, Func<JsonNode?> Compute)> begin)
    {
        SessionToken token;
        Func<JsonNode?> compute;
        try
        {
            (token, compute) = begin();
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Respond(id, method, () => throw ex);
            return;
        }

        _ = Task.Run(() =>
        {
            Func<JsonNode?> finish;
            try
            {
                finish = SessionCoordinator.PrepareAnalyze(scope, token, compute);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                finish = () => throw ex;
            }

            try
            {
                window.Invoke(() => Respond(id, method, finish));
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
            {
                // Cửa sổ đang đóng.
            }
        });
    }

    /// <summary>
    /// <c>analysis.dedupApply</c>, <c>analysis.dedupImport</c>: kiểm tra trên luồng giao diện, nạp dữ liệu và tính cặp loại trừ
    /// ở luồng nền (lệnh nạp mở hộp thoại chọn tệp .json ở đây), rồi ghi quyết định vào CSDL trên luồng giao diện. Dùng chung
    /// cờ <c>importing</c> với lệnh nạp tệp.
    /// </summary>
    private void DedupChange(int id, string method, JsonNode? p)
    {
        SessionToken token = default;
        Func<string?>? readFile = method == "analysis.dedupImport"
            ? () =>
            {
                var paths = window.ShowOpenFile("Chọn tệp quyết định gỡ trùng", null, false, [("Quyết định gỡ trùng (.json)", ["*.json"])]);
                scope.EnsureValid(token);
                if (paths is not { Length: > 0 } || string.IsNullOrEmpty(paths[0]))
                {
                    return null;
                }

                var info = new FileInfo(paths[0]);
                if (!info.Exists || info.Length > AnalysisBridge.DedupImportMaxBytes)
                {
                    throw new BridgeException("analysis.invalid", "Tệp quá lớn hoặc không đọc được.");
                }

                try
                {
                    return File.ReadAllText(info.FullName);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    throw new BridgeException("analysis.invalid", "Không đọc được tệp.");
                }
            }
            : null;

        Func<Func<JsonNode?>> compute;
        try
        {
            (token, compute) = analysis.BeginDedupChangeScoped(method, p, work.CurrentTier(), readFile);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            Respond(id, method, () => throw ex);
            return;
        }

        if (Interlocked.CompareExchange(ref importing, 1, 0) != 0)
        {
            Respond(id, method, () => throw new BridgeException("data.busy", "Đang nạp một tệp khác."));
            return;
        }

        _ = Task.Run(() =>
        {
            Func<JsonNode?> finish;
            try
            {
                finish = SessionCoordinator.PrepareDedupChange(scope, token, compute);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                finish = () => throw ex;
            }

            try
            {
                window.Invoke(() =>
                {
                    try
                    {
                        Respond(id, method, finish);
                    }
                    finally
                    {
                        Volatile.Write(ref importing, 0);
                    }
                });
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
            {
                Volatile.Write(ref importing, 0);
            }
        });
    }

    /// <summary>
    /// <c>data.import</c>: mở hộp thoại chọn tệp, đọc và kiểm tra tệp ở luồng nền, rồi lưu vào CSDL trên luồng giao diện.
    /// Hộp thoại mở sau khi trình xử lý tin nhắn trả về (Photino tự chuyển lời gọi về luồng giao diện), để không chặn webview
    /// trong lúc xử lý sự kiện. Mỗi lúc chỉ một lần nạp.
    /// </summary>
    private void Import(int id, JsonNode? p)
    {
        var kind = p?["kind"]?.GetValue<string>() ?? "";
        SessionToken token;
        try
        {
            work.EnsureCanImport(kind);
            token = scope.Capture();
        }
        catch (BridgeException ex)
        {
            Respond(id, "data.import", () => throw ex);
            return;
        }

        if (Interlocked.CompareExchange(ref importing, 1, 0) != 0)
        {
            Respond(id, "data.import", () => throw new BridgeException("data.busy", "Đang nạp một tệp khác."));
            return;
        }

        var hmed = kind == Head.Data.DatasetKinds.Hmed;
        var a6 = kind == Head.Data.DatasetKinds.A6;
        var annual = kind == Head.Data.DatasetKinds.Tt05Annual;
        var tt05 = annual || kind == Head.Data.DatasetKinds.Tt05;
        var national = false;
        var replace = p?["mode"]?.GetValue<string>() != "append";
        IReadOnlyList<HmedKnownFile> known = [];
        if (hmed || a6 || tt05)
        {
            try
            {
                scope.EnsureValid(token);
                if (a6)
                {
                    work.EnsureA6Tier();
                }

                if (tt05)
                {
                    kind = work.Tt05ImportKind(kind);
                    national = work.CurrentTier()?.Id == "TW";
                }

                known = work.KnownFiles(kind);
            }
            catch (BridgeException ex)
            {
                Volatile.Write(ref importing, 0);
                Respond(id, "data.import", () => throw ex);
                return;
            }
        }

        _ = Task.Run(() =>
        {
            Func<JsonNode?> finish;
            try
            {
                finish = SessionCoordinator.PrepareImport(
                    scope,
                    token,
                    kind,
                    replace,
                    known,
                    () => hmed
                        ? window.ShowOpenFile("Chọn tệp HMED", null, true, [("Bảng tính HMED (.xlsx)", ["*.xlsx"])])
                        : a6
                        ? window.ShowOpenFile("Chọn tệp Sổ A6", null, true, [("Sổ A6 (.xlsx)", ["*.xlsx"])])
                        : annual
                        ? window.ShowOpenFile("Chọn tệp báo cáo năm Thông tư 05", null, true, [("Báo cáo năm TT05 (.xlsx)", ["*.xlsx"])])
                        : tt05
                        ? window.ShowOpenFile("Chọn tệp TT05 \"Xuất theo biểu\"", null, true, [("Báo cáo TT05 (.xlsx)", ["*.xlsx"])])
                        : window.ShowOpenFile("Chọn tệp HIV INFO", null, false, [("Bảng tính HIV INFO (.xlsx, .csv)", ["*.xlsx", "*.csv"])]),
                    work,
                    analysis,
                    national);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                finish = () => throw ex;
            }

            try
            {
                window.Invoke(() =>
                {
                    try
                    {
                        Respond(id, "data.import", finish);
                    }
                    finally
                    {
                        Volatile.Write(ref importing, 0);
                    }
                });
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
            {
                // Cửa sổ đang đóng.
                Volatile.Write(ref importing, 0);
            }
        });
    }

    private JsonNode HostInfo() => new JsonObject
    {
        ["appVersion"] = AppVersion,
        ["copyright"] = AppCopyright,
        ["runtime"] = RuntimeInformation.FrameworkDescription,
        ["os"] = RuntimeInformation.OSDescription + " " + RuntimeInformation.OSArchitecture,
        ["webview"] = OperatingSystem.IsWindows() ? "WebView2" : OperatingSystem.IsMacOS() ? "WKWebView" : "WebKitGTK",
        // custom: giao diện vẽ thanh tiêu đề và nút cửa sổ (Windows); native: hệ điều hành giữ thanh tiêu đề.
        ["frame"] = WindowFrame.Custom ? "custom" : "native",
        ["tempPath"] = webviewTemp,
        ["escapeProbe"] = options.EscapeProbe,
        // Có --report: giao diện chạy màn tự kiểm tra P0 (shell-smoke) thay cho giao diện sản phẩm.
        ["selfCheck"] = options.ReportPath is not null,
        // D12: máy chép được ảnh vào bộ nhớ tạm không (Linux cần wl-copy hoặc xclip); không thì giao diện ẩn nút "Chép ảnh".
        ["clipboardImage"] = Clipboard.ImageSupport().Supported,
    };

    private JsonNode? Report(JsonNode? checks)
    {
        var failed = checks?.AsArray().Count(c => c?["status"]?.GetValue<string>() is not ("pass" or "warn")) ?? 1;
        ExitCode = failed == 0 ? 0 : 1;
        if (options.ReportPath is { } path)
        {
            var report = new JsonObject
            {
                ["host"] = HostInfo(),
                ["checks"] = checks?.DeepClone(),
                ["failed"] = failed,
            };
            File.WriteAllText(path, report.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        }

        if (options.ExitAfterReport)
        {
            _ = Task.Run(async () =>
            {
                await Task.Delay(300);
                window.Invoke(window.Close);
            });
        }

        return null;
    }

    private JsonNode? Log(JsonNode? entry)
    {
        var level = entry?["level"]?.ToString();
        Console.Error.WriteLine($"[web:{level}] {entry?["message"]} {entry?["source"]}");
        if (level is "csp" or "navigation")
        {
            // message: cách bị chặn (offline-guard.js) hoặc chỉ thị CSP; source: địa chỉ đích.
            session.AuditBlocked(level + ":" + entry?["message"], entry?["source"]?.ToString());
        }

        return null;
    }

    /// <summary>Báo giao diện phiên vừa khóa để xóa dữ liệu đang hiển thị và chuyển sang màn mở khóa (thiết kế 11.3).</summary>
    public void NotifyLocked(LockReason reason)
    {
        var message = new JsonObject
        {
            ["event"] = "session.locked",
            ["payload"] = new JsonObject { ["reason"] = reason.ToString() },
        }.ToJsonString();
        try
        {
            window.Invoke(() => window.SendWebMessage(message));
        }
        catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
        {
            // Cửa sổ đang đóng.
        }
    }

    /// <summary>
    /// Sự kiện <c>load.progress { job, stage }</c>: bước đang chạy khi mở dữ liệu (chỉ báo đang tải, duyệt 15/12/2026). Gọi từ
    /// luồng nền; chỉ có tên việc và tên bước, không có số liệu.
    /// </summary>
    public void NotifyProgress(string job, string stage)
    {
        var message = new JsonObject
        {
            ["event"] = "load.progress",
            ["payload"] = new JsonObject { ["job"] = job, ["stage"] = stage },
        }.ToJsonString();
        try
        {
            window.Invoke(() => window.SendWebMessage(message));
        }
        catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException)
        {
            // Cửa sổ đang đóng.
        }
    }

    private void Reply(JsonObject message) => window.SendWebMessage(message.ToJsonString());
}

internal sealed class BridgeException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}
