using System.Diagnostics;
using System.IO.Compression;
using System.Text.Json;

namespace Head.Update;

/// <summary>
/// Chỗ của bản đang chạy. Windows, Ubuntu: tệp chạy một tệp. macOS: gói <c>HEAD.app</c> chứa tệp chạy. Bản dựng phát triển
/// (nhiều tệp .dll) không cập nhật tại chỗ.
/// </summary>
public sealed record AppLocation(bool IsBundle, string Path, string? Problem)
{
    public string Directory => System.IO.Path.GetDirectoryName(Path)!;

    /// <param name="processPath"><see cref="Environment.ProcessPath"/>.</param>
    /// <param name="singleFile">Bản phát hành một tệp (<c>Assembly.Location</c> rỗng).</param>
    public static AppLocation Detect(string? processPath, bool singleFile, bool macOS)
    {
        if (string.IsNullOrEmpty(processPath) || !singleFile)
        {
            return new AppLocation(false, processPath ?? "", "Bản đang chạy là bản dựng phát triển, không cập nhật tại chỗ được.");
        }

        if (macOS)
        {
            var macosDir = System.IO.Path.GetDirectoryName(processPath);
            var contents = System.IO.Path.GetDirectoryName(macosDir);
            var bundle = System.IO.Path.GetDirectoryName(contents);
            if (System.IO.Path.GetFileName(macosDir) == "MacOS" && System.IO.Path.GetFileName(contents) == "Contents"
                && bundle is not null && bundle.EndsWith(".app", StringComparison.OrdinalIgnoreCase))
            {
                return new AppLocation(true, bundle, null);
            }
        }

        return new AppLocation(false, processPath, null);
    }
}

/// <summary>Trạng thái của lần cập nhật gần nhất (<c>updates/state.json</c> trong thư mục dữ liệu).</summary>
/// <param name="Status"><c>applied</c>: đã đặt bản mới, chờ mở CSDL thành công; <c>confirmed</c>: bản mới chạy đạt;
/// <c>rolledBack</c>: đã quay về bản cũ.</param>
/// <param name="Notes">Ghi chú của bản mới, để hiện lại sau khi khởi động ("Xem thay đổi").</param>
public sealed record UpdateStateDocument(
    int Format, string Status, string From, string To, string AppPath, string PreviousPath, string At, bool Shown, string[]? Notes = null);

/// <summary>Lần kiểm tra cập nhật gần nhất qua mạng.</summary>
public sealed record CheckRecord(string At, string? Latest);

/// <summary>
/// Đặt bản mới vào chỗ bản đang chạy, quay về bản cũ, dọn tệp. Tên tệp chạy giữ nguyên để lối tắt vẫn dùng được; bản cũ đổi
/// tên thành <c>&lt;tên&gt;.previous</c> cạnh đó và chỉ bị xóa khi bản mới mở được CSDL (thiết kế 15.1, bước 5–6).
/// </summary>
public sealed class UpdateInstaller(string dataDirectory, AppLocation location, TimeProvider? clock = null)
{
    private readonly TimeProvider clock = clock ?? TimeProvider.System;

    /// <summary>
    /// Tệp chạy cũ đã nằm trong bản lưu chưa (QĐ-T93). Chưa có thì <see cref="Confirm"/>, <see cref="Cleanup"/> giữ lại và
    /// <see cref="Install"/> dừng để hỏi. Không đặt thì xóa như trước.
    /// </summary>
    public Func<string, bool>? PreviousKept { get; init; }

    public string UpdatesDirectory { get; } = System.IO.Path.Combine(dataDirectory, "updates");

    public AppLocation Location => location;

    private string StatePath => System.IO.Path.Combine(UpdatesDirectory, "state.json");

    public string PreviousPath
    {
        get
        {
            if (location.IsBundle)
            {
                var name = System.IO.Path.GetFileNameWithoutExtension(location.Path);
                return System.IO.Path.Combine(location.Directory, name + ".previous.app");
            }

            var stem = System.IO.Path.GetFileNameWithoutExtension(location.Path);
            return System.IO.Path.Combine(location.Directory, stem + ".previous" + System.IO.Path.GetExtension(location.Path));
        }
    }

    public UpdateStateDocument? ReadState()
    {
        try
        {
            return File.Exists(StatePath)
                ? JsonSerializer.Deserialize(File.ReadAllBytes(StatePath), UpdateJsonContext.Default.UpdateStateDocument)
                : null;
        }
        catch (Exception ex) when (ex is JsonException or IOException)
        {
            return null;
        }
    }

    public void WriteState(UpdateStateDocument? state)
    {
        if (state is null)
        {
            File.Delete(StatePath);
            return;
        }

        System.IO.Directory.CreateDirectory(UpdatesDirectory);
        var temp = StatePath + ".tmp";
        File.WriteAllBytes(temp, JsonSerializer.SerializeToUtf8Bytes(state, UpdateJsonContext.Default.UpdateStateDocument));
        File.Move(temp, StatePath, overwrite: true);
    }

    /// <summary>Thư mục chứa HEAD ghi được không (cần để đặt bản mới). Không ghi được thì ném <c>update.readOnly</c>.</summary>
    public void RequireWritable()
    {
        if (location.Problem is { } problem)
        {
            throw new UpdateException("update.notInstallable", problem);
        }

        var probe = System.IO.Path.Combine(location.Directory, $".head-write-{Guid.NewGuid():N}");
        try
        {
            File.WriteAllBytes(probe, []);
            File.Delete(probe);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            throw new UpdateException(
                "update.readOnly",
                $"Không ghi được vào thư mục chứa HEAD ({location.Directory}). Chép HEAD ra thư mục của người dùng, hoặc thay tệp chạy bằng tay.");
        }
    }

    /// <summary>
    /// Đặt gói đã kiểm tra (<paramref name="package"/>) vào chỗ bản đang chạy và ghi trạng thái <c>applied</c>. Trả về đường
    /// dẫn cần chạy (tệp chạy hoặc gói .app). Lỗi giữa chừng thì trả bản cũ về chỗ.
    /// </summary>
    /// <param name="discardPrevious">Người dùng đồng ý bỏ tệp chạy cũ chưa lưu được.</param>
    public string Install(string package, string fromVersion, string toVersion, string[]? notes = null, bool discardPrevious = false)
    {
        RequireWritable();
        if (!discardPrevious)
        {
            RequirePreviousKept();
        }

        var previous = PreviousPath;
        DeletePath(previous);
        var incoming = location.IsBundle ? ExtractBundle(package, toVersion) : CopyExecutable(package, toVersion);
        PreloadAssemblies();
        try
        {
            Move(location.Path, previous);
            try
            {
                Move(incoming, location.Path);
            }
            catch
            {
                Move(previous, location.Path);
                throw;
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            DeletePath(incoming);
            throw new UpdateException("update.install", $"Không đặt được bản mới vào {location.Directory}: {ex.Message}");
        }

        WriteState(new UpdateStateDocument(1, "applied", fromVersion, toVersion, location.Path, previous, Stamp(), false, notes));
        return location.Path;
    }

    /// <summary>Tệp chạy của bản trước chưa lưu được thì ném <c>update.previousKept</c>; đặt bản mới sẽ xóa tệp này.</summary>
    public void RequirePreviousKept()
    {
        if (Exists(PreviousPath) && !MayDelete(PreviousPath))
        {
            throw new UpdateException("update.previousKept", $"Chưa lưu được tệp chạy của bản HEAD cũ ({PreviousPath}). Cập nhật tiếp thì tệp này bị thay.");
        }
    }

    private bool MayDelete(string path) => PreviousKept is null || !Exists(path) || PreviousKept(path);

    /// <summary>
    /// Bản mới mở được CSDL: xóa bản cũ, gói đã tải, chuyển trạng thái sang <c>confirmed</c> (còn hiện thông báo "Đã cập
    /// nhật"). Không có cập nhật đang chờ thì không làm gì.
    /// </summary>
    public void Confirm(string currentVersion)
    {
        var state = ReadState();
        if (state is not { Status: "applied" } || state.To != currentVersion)
        {
            return;
        }

        if (MayDelete(state.PreviousPath))
        {
            DeletePath(state.PreviousPath);
        }

        DeletePath(System.IO.Path.Combine(UpdatesDirectory, "staged"));
        WriteState(state with { Status = "confirmed" });
    }

    /// <summary>Có thể quay về bản cũ không: bản này là bản vừa cập nhật và bản cũ còn đó.</summary>
    public bool CanRollback(string currentVersion) =>
        ReadState() is { Status: "applied" } state && state.To == currentVersion && Exists(state.PreviousPath);

    /// <summary>
    /// Bản mới không mở được CSDL (migration lỗi, đã khôi phục bản sao lưu): đặt bản cũ trở lại, ghi <c>rolledBack</c>.
    /// Trả về đường dẫn cần chạy.
    /// </summary>
    public string Rollback(string currentVersion)
    {
        var state = ReadState();
        if (state is not { Status: "applied" } || state.To != currentVersion || !Exists(state.PreviousPath))
        {
            throw new UpdateException("update.noRollback", "Không còn bản cũ để quay về.");
        }

        var failed = Hidden(location.IsBundle ? ".failed.app" : ".failed" + System.IO.Path.GetExtension(location.Path), state.To);
        DeletePath(failed);
        Move(location.Path, failed);
        Move(state.PreviousPath, location.Path);
        WriteState(state with { Status = "rolledBack", Shown = false });
        return location.Path;
    }

    /// <summary>Đã hiện thông báo về lần cập nhật (đạt hoặc quay về): xóa trạng thái.</summary>
    public void Acknowledge()
    {
        if (ReadState() is { Status: "confirmed" or "rolledBack" })
        {
            WriteState(null);
        }
    }

    /// <summary>Lúc khởi động: xóa các tệp tạm còn sót (bản mới chép dở, bản lỗi đã thay).</summary>
    public void Cleanup()
    {
        if (location.Problem is not null || !System.IO.Directory.Exists(location.Directory))
        {
            return;
        }

        try
        {
            foreach (var path in System.IO.Directory.EnumerateFileSystemEntries(location.Directory, ".head-update-*"))
            {
                DeletePath(path);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }

        // Không còn trạng thái mà vẫn còn tệp cũ: lần trước chưa lưu được nên giữ lại, nay đã nằm trong bản lưu thì xóa.
        var state = ReadState();
        var leftover = state is { Status: "confirmed" } ? state.PreviousPath : state is null && PreviousKept is not null ? PreviousPath : null;
        if (leftover is not null && MayDelete(leftover))
        {
            DeletePath(leftover);
        }
    }

    /// <summary>Chạy bản vừa đặt (hoặc bản cũ khi quay về) với cùng tham số dòng lệnh, rồi người gọi đóng cửa sổ.</summary>
    /// <summary>
    /// Nạp sẵn mọi thư viện mà bản đang chạy tham chiếu. Gói một tệp nạp thư viện theo đường dẫn của tệp chạy khi cần lần đầu;
    /// sau khi đổi tên, đường dẫn ấy là bản mới, nên một thư viện chưa nạp (ví dụ System.Diagnostics.Process để chạy bản mới) sẽ
    /// không nạp được (thử thật trên Windows: FileNotFoundException). Gọi trước khi hoán đổi.
    /// </summary>
    internal static int PreloadAssemblies()
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var queue = new Queue<System.Reflection.Assembly>(AppDomain.CurrentDomain.GetAssemblies());
        _ = typeof(Process).Assembly;
        _ = typeof(System.ComponentModel.Win32Exception).Assembly;
        while (queue.Count > 0)
        {
            var assembly = queue.Dequeue();
            if (assembly.IsDynamic || !seen.Add(assembly.GetName().Name ?? ""))
            {
                continue;
            }

            foreach (var reference in assembly.GetReferencedAssemblies())
            {
                if (seen.Contains(reference.Name ?? ""))
                {
                    continue;
                }

                try
                {
                    queue.Enqueue(System.Reflection.Assembly.Load(reference));
                }
                catch (Exception ex) when (ex is FileNotFoundException or FileLoadException or BadImageFormatException)
                {
                    // Tham chiếu không có trong gói (thư viện chỉ dùng trên hệ điều hành khác): bỏ qua.
                    seen.Add(reference.Name ?? "");
                }
            }
        }

        return seen.Count;
    }

    public static void Launch(AppLocation location, IEnumerable<string> arguments)
    {
        ProcessStartInfo start;
        if (location.IsBundle)
        {
            start = new ProcessStartInfo("/usr/bin/open") { UseShellExecute = false };
            start.ArgumentList.Add("-n");
            start.ArgumentList.Add(location.Path);
            var rest = arguments.ToList();
            if (rest.Count > 0)
            {
                start.ArgumentList.Add("--args");
                rest.ForEach(start.ArgumentList.Add);
            }
        }
        else
        {
            start = new ProcessStartInfo(location.Path) { UseShellExecute = false, WorkingDirectory = location.Directory };
            foreach (var argument in arguments)
            {
                start.ArgumentList.Add(argument);
            }
        }

        using var process = Process.Start(start) ?? throw new UpdateException("update.launch", "Không chạy được bản mới.");
    }

    private string CopyExecutable(string package, string version)
    {
        var target = Hidden(".new" + System.IO.Path.GetExtension(location.Path), version);
        File.Copy(package, target, overwrite: true);
        if (!OperatingSystem.IsWindows())
        {
            File.SetUnixFileMode(target, (UnixFileMode)0b111_101_101);
        }

        return target;
    }

    private string ExtractBundle(string package, string version)
    {
        var folder = Hidden(".new", version);
        DeletePath(folder);
        System.IO.Directory.CreateDirectory(folder);
        try
        {
            // ExtractToDirectory từ chối mục trỏ ra ngoài thư mục đích; trên macOS giữ quyền Unix ghi trong zip.
            ZipFile.ExtractToDirectory(package, folder);
        }
        catch (InvalidDataException)
        {
            DeletePath(folder);
            throw PackageFile.Corrupt();
        }

        var apps = System.IO.Directory.GetDirectories(folder, "*.app");
        if (apps.Length != 1)
        {
            DeletePath(folder);
            throw PackageFile.Corrupt();
        }

        var bundle = apps[0];
        var executables = System.IO.Path.Combine(bundle, "Contents", "MacOS");
        if (!OperatingSystem.IsWindows() && System.IO.Directory.Exists(executables))
        {
            foreach (var file in System.IO.Directory.GetFiles(executables))
            {
                File.SetUnixFileMode(file, (UnixFileMode)0b111_101_101);
            }
        }

        // Đưa gói ra cạnh thư mục tạm để đổi tên được (cùng ổ đĩa), rồi bỏ thư mục tạm.
        var target = Hidden(".new.app", version);
        DeletePath(target);
        System.IO.Directory.Move(bundle, target);
        DeletePath(folder);
        return target;
    }

    // Tệp tạm cạnh bản đang chạy: .head-update-<phiên bản><đuôi>; lần khởi động sau dọn nếu còn sót.
    private string Hidden(string suffix, string version) =>
        System.IO.Path.Combine(location.Directory, $".head-update-{version}{suffix}");

    private string Stamp() => clock.GetUtcNow().UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture);

    private static bool Exists(string path) => File.Exists(path) || System.IO.Directory.Exists(path);

    private static void Move(string from, string to)
    {
        if (System.IO.Directory.Exists(from))
        {
            System.IO.Directory.Move(from, to);
        }
        else
        {
            File.Move(from, to);
        }
    }

    internal static void DeletePath(string path)
    {
        try
        {
            if (System.IO.Directory.Exists(path))
            {
                System.IO.Directory.Delete(path, recursive: true);
            }
            else if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            // Tệp còn bị giữ (bản cũ chưa thoát hẳn): lần khởi động sau dọn tiếp.
        }
    }
}
