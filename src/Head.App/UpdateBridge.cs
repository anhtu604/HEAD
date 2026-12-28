using System.Text.Json.Nodes;
using Head.Session;
using Head.Update;

namespace Head.App;

/// <summary>
/// Cầu nối <c>update.*</c> (thiết kế 15.1, concept <c>docs/concept/CapNhat.html</c>). Chỉ chạy khi người dùng bấm: không tự
/// kiểm tra lúc mở ứng dụng.
/// <list type="bullet">
/// <item><c>update.status</c>: phiên bản, lần kiểm tra gần nhất, bản mới, bản đã tải, lần cập nhật vừa rồi.</item>
/// <item><c>update.check</c>, <c>update.download</c>, <c>update.openFile</c>: chạy nền (BridgeHost); tải có sự kiện
/// <c>update.progress</c>, hủy bằng <c>update.cancel</c>.</item>
/// <item><c>update.discard</c>: bỏ bản đã tải. <c>update.ack</c>: đã hiện thông báo về lần cập nhật vừa rồi.</item>
/// <item><c>update.apply</c>: khóa phiên, đặt bản mới, chạy bản mới, đóng cửa sổ. <c>update.rollback</c>: bản vừa cập nhật
/// không nâng được CSDL (lỗi <c>db.migration</c> khi mở khóa), quay về bản cũ; dùng được khi phiên đang khóa.</item>
/// </list>
/// Mọi lệnh trừ <c>status</c>, <c>ack</c>, <c>rollback</c> cần phiên đang mở (chỉ có trong Cài đặt).
/// </summary>
internal sealed class UpdateBridge(UpdateManager manager, SessionManager session, VersionArchive? archive = null)
{
    /// <summary>Việc giữ lại bản cũ (QĐ-T93); chưa xong thì không thay tệp chạy.</summary>
    public Task? Preparing { get; init; }

    public static readonly HashSet<string> BackgroundMethods = new(StringComparer.Ordinal) { "update.check", "update.download", "update.openFile" };

    public static readonly HashSet<string> RestartMethods = new(StringComparer.Ordinal) { "update.apply", "update.rollback" };

    private int busy;
    private CancellationTokenSource? downloadCancel;

    public static bool Handles(string method) => method.StartsWith("update.", StringComparison.Ordinal);

    public UpdateManager Manager => manager;

    public JsonNode? Invoke(string method, JsonNode? p) => Guard(() => method switch
    {
        "update.status" => Status(),
        "update.cancel" => Cancel(),
        "update.discard" => Unlocked(() =>
        {
            RequireIdle();
            manager.Discard();
            return Status();
        }),
        "update.ack" => Ack(),
        _ => throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}"),
    });

    /// <summary>
    /// Bắt đầu một lệnh chạy nền. Kiểm tra (phiên, đang bận) trên luồng giao diện; việc chạy trả về kết quả hoặc ném
    /// <see cref="BridgeException"/>.
    /// </summary>
    /// <param name="pickFile">Mở hộp thoại chọn tệp <c>.headupdate</c> (gọi ở luồng nền, Photino chuyển về luồng giao diện).</param>
    /// <param name="progress">Báo tiến độ tải (đã nhận, tổng).</param>
    public Task<JsonNode?> Start(string method, Func<string?> pickFile, Action<long, long> progress)
    {
        Guard(() => Unlocked(() => (JsonNode?)null));
        if (Interlocked.CompareExchange(ref busy, 1, 0) != 0)
        {
            throw new BridgeException("update.busy", "Đang kiểm tra hoặc tải bản cập nhật.");
        }

        CancellationTokenSource? cancel = null;
        if (method == "update.download")
        {
            cancel = new CancellationTokenSource();
            downloadCancel = cancel;
        }

        return Task.Run(async () =>
        {
            try
            {
                switch (method)
                {
                    case "update.check":
                        await manager.CheckAsync(CancellationToken.None).ConfigureAwait(false);
                        return (JsonNode?)Status();
                    case "update.download":
                        await manager.DownloadAsync(new Progress(received => progress(received, manager.Latest?.Package.Size ?? 0)), cancel!.Token)
                            .ConfigureAwait(false);
                        return Status();
                    default:
                        var path = pickFile();
                        if (path is null)
                        {
                            return new JsonObject { ["cancelled"] = true };
                        }

                        manager.StageFile(path);
                        var status = Status();
                        status["fileName"] = Path.GetFileName(path);
                        return status;
                }
            }
            catch (UpdateException ex)
            {
                throw new BridgeException(ex.Code, ex.Message);
            }
            catch (OperationCanceledException)
            {
                throw new BridgeException("update.cancelled", "Đã hủy tải.");
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                throw new BridgeException("update.io", "Không đọc, ghi được tệp cập nhật: " + ex.Message);
            }
            finally
            {
                if (cancel is not null)
                {
                    downloadCancel = null;
                    cancel.Dispose();
                }

                Volatile.Write(ref busy, 0);
            }
        });
    }

    /// <summary>
    /// <c>update.apply</c>: khóa phiên rồi đặt bản đã tải vào chỗ bản đang chạy. <c>update.rollback</c>: đặt lại bản cũ.
    /// Trả về chỗ cần chạy; BridgeHost chạy rồi đóng cửa sổ.
    /// </summary>
    /// <param name="p"><c>discardPrevious</c>: người dùng đồng ý bỏ tệp chạy cũ chưa lưu được.</param>
    public AppLocation PrepareRestart(string method, JsonNode? p = null)
    {
        if (Preparing is { IsCompleted: false })
        {
            throw new BridgeException("session.preparing", "HEAD đang giữ lại bản cũ. Chờ xong rồi thử lại.");
        }

        Guard(() =>
        {
            if (method == "update.apply")
            {
                Unlocked(() => (JsonNode?)null);
                RequireIdle();
                var discard = p?["discardPrevious"] is JsonValue v && v.TryGetValue<bool>(out var yes) && yes;
                if (!discard)
                {
                    // Hỏi trước khi khóa phiên, để người dùng chọn không cập nhật thì vẫn làm việc tiếp.
                    manager.Installer.RequirePreviousKept();
                }

                if (manager.Staged is null)
                {
                    throw new BridgeException("update.nothing", "Chưa có bản mới đã tải.");
                }

                session.Lock(LockReason.WindowClosing);
                manager.Apply(discard);
            }
            else
            {
                manager.Installer.Rollback(manager.CurrentText);
            }

            return null;
        });
        return manager.Installer.Location;
    }

    /// <summary>Mở được CSDL (mở khóa, tạo tài khoản): bản vừa cập nhật chạy đạt, xóa bản cũ.</summary>
    public void SessionOpened()
    {
        try
        {
            manager.Installer.Confirm(manager.CurrentText);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.Error.WriteLine($"[update] confirm: {ex.GetType().Name}");
        }
    }

    public JsonObject Status()
    {
        var download = manager.Download;
        var state = manager.Installer.ReadState();
        var notice = archive?.Notice;
        if (state is null && notice is { Reason: VersionArchive.NewVersion })
        {
            // Cập nhật bằng install.ps1 hoặc thay tệp bằng tay: bộ cập nhật không biết, bản lưu cho biết vừa đổi phiên bản.
            state = new UpdateStateDocument(1, "confirmed", notice.From ?? "", notice.To, "", "", "", false);
        }

        return new JsonObject
        {
            ["current"] = manager.CurrentText,
            ["installable"] = manager.Installer.Location.Problem is null,
            ["problem"] = manager.Installer.Location.Problem,
            ["hasKeys"] = manager.HasKeys,
            ["hasSources"] = manager.HasSources,
            ["platform"] = UpdatePlatform.Label(manager.Rid),
            ["lastCheck"] = manager.LastCheck?.At,
            ["latest"] = Release(manager.Latest),
            ["staged"] = manager.Staged is { } staged ? Staged(staged) : null,
            ["download"] = download is { } d ? new JsonObject { ["received"] = d.Received, ["total"] = d.Total } : null,
            ["minimumRequired"] = manager.RequiredMinimum?.ToString(),
            ["last"] = state is null
                ? null
                : new JsonObject
                {
                    ["status"] = state.Status,
                    ["from"] = state.From,
                    ["to"] = state.To,
                    ["notes"] = new JsonArray((state.Notes ?? []).Select(n => (JsonNode?)JsonValue.Create(n)).ToArray()),
                },
            ["archive"] = archive is null || (notice is null && archive.KeysFailed == 0)
                ? null
                : new JsonObject
                {
                    ["path"] = notice?.Path,
                    ["error"] = notice?.Error,
                    ["dataDirectory"] = archive.DataDirectory,
                    ["keysFailed"] = archive.KeysFailed,
                },
            ["canRollback"] = manager.Installer.CanRollback(manager.CurrentText),
        };
    }

    private JsonObject Cancel()
    {
        downloadCancel?.Cancel();
        return Status();
    }

    private JsonObject Ack()
    {
        manager.Installer.Acknowledge();
        archive?.Acknowledge();
        return Status();
    }

    private static JsonObject? Release(ReleaseInfo? info) => info is null
        ? null
        : new JsonObject
        {
            ["version"] = info.Manifest.Version,
            ["published"] = info.Manifest.Published,
            ["notes"] = new JsonArray(info.Manifest.Notes.Select(n => (JsonNode?)JsonValue.Create(n)).ToArray()),
            ["size"] = info.Package.Size,
            ["keyRole"] = info.Key.Role,
            ["keyLabel"] = info.Key.Label,
        };

    private static JsonObject Staged(StagedUpdate staged)
    {
        var json = Release(staged.Release)!;
        json["origin"] = staged.Origin.StartsWith("file:", StringComparison.Ordinal) ? "file" : "network";
        json["fileName"] = staged.Origin.StartsWith("file:", StringComparison.Ordinal) ? staged.Origin[5..] : null;
        return json;
    }

    private void RequireIdle()
    {
        if (Volatile.Read(ref busy) != 0)
        {
            throw new BridgeException("update.busy", "Đang kiểm tra hoặc tải bản cập nhật.");
        }
    }

    private JsonNode? Unlocked(Func<JsonNode?> run) =>
        session.State == SessionState.Unlocked ? run() : throw new BridgeException("locked", "Phiên đang khóa.");

    private static JsonNode? Guard(Func<JsonNode?> run)
    {
        try
        {
            return run();
        }
        catch (UpdateException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
    }

    private sealed class Progress(Action<long> report) : IProgress<long>
    {
        public void Report(long value) => report(value);
    }
}
