using System.Text.Json.Nodes;
using Head.Session;

namespace Head.App;

/// <summary>
/// Các phương thức <c>session.*</c> của cầu nối (thiết kế mục 11, 12.1). Giao diện tài khoản và màn mở khóa dựng ở bước
/// giao diện; ở đây chỉ có phần lõi.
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

    public bool Handles(string method) => method.StartsWith("session.", StringComparison.Ordinal);

    public JsonNode? Invoke(string method, JsonNode? p)
    {
        try
        {
            return method switch
            {
                "session.status" => Status(),
                "session.create" => Create(p),
                "session.unlock" => Unlock(session.Unlock(Required(p, "password"))),
                "session.unlockRecovery" => Unlock(session.UnlockWithRecovery(Required(p, "code"))),
                "session.setNewPassword" => Done(() => session.SetNewPassword(Required(p, "password"))),
                "session.changePassword" => Done(() => session.ChangePassword(Required(p, "current"), Required(p, "password"))),
                "session.regenerateRecovery" => new JsonObject { ["recoveryCode"] = session.RegenerateRecovery() },
                "session.removeRecovery" => Done(session.RemoveRecovery),
                "session.setIdleMinutes" => Done(() => session.SetIdleTimeout(p?["minutes"]?.GetValue<int>() ?? 0)),
                "session.touch" => Done(session.Touch),
                "session.lock" => Done(() => session.Lock(LockReason.Manual)),
                "session.reset" => Done(() => session.Reset(Required(p, "confirmation"))),
                _ => throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}"),
            };
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
    }

    private JsonObject Status() => new()
    {
        ["state"] = session.State.ToString(),
        ["userName"] = session.UserName,
        ["hasRecovery"] = session.HasRecovery,
        ["passwordChangeRequired"] = session.PasswordChangeRequired,
        ["idleMinutes"] = (int)session.IdleTimeout.TotalMinutes,
        ["resetPhrase"] = SessionManager.ResetPhrase,
    };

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
