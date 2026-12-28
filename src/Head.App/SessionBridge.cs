using System.Text.Json.Nodes;
using Head.Session;

namespace Head.App;

/// <summary>
/// Các phương thức <c>session.*</c> (thiết kế mục 11, 12.1) và <c>prefs.*</c> (tùy chọn giao diện lưu trong CSDL, chỉ đọc,
/// ghi được khi phiên mở) của cầu nối.
/// </summary>
internal sealed class SessionBridge(SessionManager session)
{
    /// <summary>
    /// Ghi yêu cầu mạng hoặc điều hướng bị chặn vào nhật ký (thiết kế 12.1). Chỉ giữ scheme và máy chủ của địa chỉ, không
    /// giữ đường dẫn hay tham số. Phiên khóa thì chỉ còn dòng ghi ra luồng lỗi.
    /// </summary>
    public void AuditBlocked(string via, string? target)
    {
        var origin = Uri.TryCreate(target, UriKind.Absolute, out var uri) ? uri.GetLeftPart(UriPartial.Authority) : "?";
        var detail = new JsonObject { ["via"] = via, ["origin"] = origin };
        session.TryAudit(Head.Data.AuditKinds.NetworkBlocked, detail.ToJsonString());
    }

    /// <summary>Tùy chọn giao diện được phép đọc, ghi qua <c>prefs.*</c>, kèm các giá trị hợp lệ.</summary>
    private static readonly Dictionary<string, string[]> Preferences = new(StringComparer.Ordinal)
    {
        ["ui.theme"] = ["light", "dark", "auto"],
        ["ui.rail"] = ["wide", "narrow"],
        // Hiện/ẩn nhãn số liệu trên biểu đồ (C10); mặc định bật khi chưa lưu.
        ["ui.chartLabels"] = ["on", "off"],
        // Lớp của bản đồ nhiều tỉnh (concept docs/concept/BanDoTinh.html): chung cho Tình hình dịch, Chất lượng dữ liệu, ảnh xuất.
        ["ui.mapLayer"] = ["province", "commune"],
        // Giữ ca phụ khi phân tích (Cài đặt › Dữ liệu, concept docs/concept/ChatLuongDot2.html); mặc định tắt như HEAD 1.0.
        [Head.App.DedupSettings.KeepSecondaryKey] = ["off", "on"],
    };

    /// <summary>
    /// Số giây của lần mở dữ liệu trước theo việc (chỉ báo đang tải: "lần trước khoảng … giây"): số nguyên 1–900, chỉ là
    /// thời gian, không có gì của dữ liệu.
    /// </summary>
    private static readonly HashSet<string> SecondPreferences = new(StringComparer.Ordinal)
    {
        "ui.loadSeconds.hivinfo", "ui.loadSeconds.hmed", "ui.loadSeconds.link",
    };

    /// <summary>Gọi khi mở được CSDL (mở khóa, tạo tài khoản): bộ cập nhật xác nhận bản vừa cập nhật chạy đạt.</summary>
    public Action? Opened { get; set; }

    /// <summary>Việc giữ lại bản cũ (QĐ-T93); chưa xong thì mọi lệnh ghi dữ liệu phải chờ. Không có thì coi như xong.</summary>
    public Task? Preparing { get; init; }

    private bool IsPreparing => Preparing is { IsCompleted: false };

    /// <summary>Phiên đang mở khóa (CSDL mở).</summary>
    public bool Unlocked => session.State == SessionState.Unlocked;

    public bool Handles(string method) =>
        method.StartsWith("session.", StringComparison.Ordinal) || method.StartsWith("prefs.", StringComparison.Ordinal);

    public JsonNode? Invoke(string method, JsonNode? p)
    {
        if (IsPreparing && method != "session.status")
        {
            throw new BridgeException("session.preparing", "HEAD đang giữ lại bản cũ. Chờ xong rồi thử lại.");
        }

        try
        {
            return method switch
            {
                "session.status" => Status(),
                "session.create" => AfterOpen(Create(p)),
                "session.unlock" => AfterOpen(Unlock(session.Unlock(Required(p, "password")))),
                "session.unlockRecovery" => AfterOpen(Unlock(session.UnlockWithRecovery(Required(p, "code")))),
                "session.setNewPassword" => KeysChanged(() => session.SetNewPassword(Required(p, "password"))),
                "session.changePassword" => KeysChanged(() => session.ChangePassword(Required(p, "current"), Required(p, "password"))),
                "session.regenerateRecovery" => new JsonObject { ["recoveryCode"] = session.RegenerateRecovery(), ["archivesFailed"] = session.Archive?.KeysFailed ?? 0 },
                "session.removeRecovery" => KeysChanged(session.RemoveRecovery),
                "session.setIdleMinutes" => Done(() => session.SetIdleTimeout(p?["minutes"]?.GetValue<int>() ?? 0)),
                "session.touch" => Done(session.Touch),
                "session.lock" => Done(() => session.Lock(LockReason.Manual)),
                "session.reset" => Done(() => session.Reset(Required(p, "confirmation"))),
                "session.identifiedExports" => IdentifiedExports(p),
                "prefs.get" => GetPreference(Required(p, "key")),
                "prefs.set" => Done(() => SetPreference(Required(p, "key"), Required(p, "value"))),
                _ => throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}"),
            };
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
        catch (Head.Data.MigrationFailedException)
        {
            // CSDL đã được trả về bản sao lưu trước khi nâng (HeadDatabase.Open). Giao diện hỏi update.status: vừa cập nhật thì
            // đề nghị quay về bản cũ (thiết kế 15.1, bước 6).
            throw new BridgeException("db.migration", "Bản HEAD này không chuyển được dữ liệu trên máy. Dữ liệu đã được khôi phục như trước khi mở.");
        }
    }

    private JsonObject AfterOpen(JsonObject result)
    {
        if (session.State == SessionState.Unlocked)
        {
            Opened?.Invoke();
        }

        return result;
    }

    /// <summary>Đổi mật khẩu, mã khôi phục: kèm số bản lưu chưa đổi được khóa theo, để giao diện báo rõ.</summary>
    private JsonObject KeysChanged(Action run)
    {
        run();
        return new JsonObject { ["archivesFailed"] = session.Archive?.KeysFailed ?? 0 };
    }

    private JsonObject Status() => new()
    {
        ["preparing"] = IsPreparing,
        ["archiveError"] = !IsPreparing && session.Archive?.Notice is { Error: { } error } ? new JsonObject { ["error"] = error, ["dataDirectory"] = session.Archive.DataDirectory } : null,
        ["state"] = session.State.ToString(),
        ["userName"] = session.UserName,
        ["hasRecovery"] = session.HasRecovery,
        ["passwordChangeRequired"] = session.PasswordChangeRequired,
        ["idleMinutes"] = (int)session.IdleTimeout.TotalMinutes,
        ["resetPhrase"] = SessionManager.ResetPhrase,
        ["lastLockReason"] = session.LastLockReason?.ToString(),
        ["lastLockedAt"] = session.LastLockedAt?.ToString("O", System.Globalization.CultureInfo.InvariantCulture),
    };

    /// <summary>
    /// <c>session.identifiedExports</c>: nhật ký xuất tệp có định danh từ bảng <c>audit_log</c> (chỉ đọc khi phiên mở).
    /// Mỗi mục chỉ có 5 trường: thời điểm (<c>at</c>), tuyến (<c>tier</c>/<c>tierLabel</c>), tài khoản (<c>account</c>),
    /// loại tệp (<c>type</c>), số dòng (<c>rows</c>); không có nội dung hồ sơ hay đường dẫn tệp.
    /// </summary>
    private JsonArray IdentifiedExports(JsonNode? p)
    {
        var limit = p?["limit"] is JsonValue lv && lv.TryGetValue<int>(out var n) ? Math.Clamp(n, 1, 500) : 200;
        var entries = session.Database.Audit.RecentByKind(Head.Data.AuditKinds.IdentifiedExport, limit);
        var list = new JsonArray();
        foreach (var e in entries)
        {
            JsonObject? detail = null;
            if (!string.IsNullOrEmpty(e.Detail))
            {
                try
                {
                    detail = JsonNode.Parse(e.Detail) as JsonObject;
                }
                catch (System.Text.Json.JsonException)
                {
                }
            }

            list.Add(new JsonObject
            {
                ["id"] = e.Id,
                ["at"] = e.At,
                ["tier"] = detail?["tier"]?.GetValue<string>() ?? "",
                ["tierLabel"] = detail?["tierLabel"]?.GetValue<string>() ?? "",
                ["account"] = detail?["account"]?.GetValue<string>() ?? "",
                ["type"] = detail?["type"]?.GetValue<string>() ?? "",
                ["rows"] = detail?["rows"]?.GetValue<int>() ?? 0,
            });
        }

        return list;
    }

    private JsonNode? GetPreference(string key)
    {
        if (!SecondPreferences.Contains(key) && !MapStyles.Handles(key))
        {
            AllowedValues(key);
        }

        var stored = session.Database.Settings.Get(key);
        return stored is null ? null : JsonNode.Parse(stored);
    }

    private void SetPreference(string key, string value)
    {
        // Màu, thang của bản đồ (D11): đối tượng JSON, kiểm ở MapStyles.
        if (MapStyles.Handles(key))
        {
            session.Database.Settings.Set(key, MapStyles.Normalize(key, value).ToJsonString(), DateTimeOffset.UtcNow);
            return;
        }

        if (SecondPreferences.Contains(key))
        {
            if (!int.TryParse(value, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var seconds)
                || seconds is < 1 or > 900 || value.Length > 3 || value[0] == '0')
            {
                throw new BridgeException("invalid_params", $"Giá trị không hợp lệ cho {key}.");
            }

            session.Database.Settings.Set(key, JsonValue.Create(value).ToJsonString(), DateTimeOffset.UtcNow);
            return;
        }

        if (!AllowedValues(key).Contains(value, StringComparer.Ordinal))
        {
            throw new BridgeException("invalid_params", $"Giá trị không hợp lệ cho {key}.");
        }

        session.Database.Settings.Set(key, JsonValue.Create(value).ToJsonString(), DateTimeOffset.UtcNow);
    }

    private static string[] AllowedValues(string key) =>
        Preferences.TryGetValue(key, out var values) ? values : throw new BridgeException("invalid_params", $"Không có tùy chọn {key}.");

    private JsonObject Create(JsonNode? p) => new()
    {
        ["recoveryCode"] = session.CreateAccount(
            Required(p, "userName"),
            Required(p, "password"),
            p?["withRecovery"]?.GetValue<bool>() ?? false),
    };

    private static JsonObject Unlock(UnlockResult r) => new()
    {
        ["outcome"] = r.Outcome.ToString(),
        ["retryAfterSeconds"] = (int)Math.Ceiling(r.RetryAfter.TotalSeconds),
        ["failedCount"] = r.FailedCount,
    };

    private static JsonNode? Done(Action action)
    {
        action();
        return null;
    }

    private static string Required(JsonNode? p, string name) =>
        p?[name]?.GetValue<string>() ?? throw new BridgeException("invalid_params", $"Thiếu tham số {name}.");
}
