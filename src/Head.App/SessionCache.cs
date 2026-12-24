using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Session;

namespace Head.App;

/// <summary>
/// Thẻ thế hệ của một phiên đang mở. Đổi ngay khi phiên khóa hoặc mở lại phiên mới; tác vụ nền mang theo thẻ chụp lúc
/// bắt đầu để kiểm tra trước khi đọc/ghi bộ đệm, trả kết quả, ghi tệp hay ghi CSDL.
/// </summary>
internal readonly record struct SessionToken(long Generation, object? Epoch);

/// <summary>Ô lưu trữ theo phiên được <see cref="SessionScope"/> xóa đồng thời dưới cùng một khóa khi phiên khóa.</summary>
internal interface ISessionCacheSlot
{
    void ClearLocked();
    object? PeekValue();
}

/// <summary>
/// Phạm vi bộ nhớ đệm dùng chung cho toàn phiên (mọi cầu nối gắn vào cùng một <see cref="SessionManager"/> chia sẻ một
/// <see cref="SessionScope"/> và một khóa <see cref="Lock"/> duy nhất).
/// <para>
/// Dùng <see cref="SessionManager.Workspace"/> (bị đặt về null ngay trong khóa nội bộ của <see cref="SessionManager.Lock"/>)
/// làm dấu phiên duy nhất (epoch) để chặn tuyệt đối cửa sổ đua giữa <c>CloseInternal()</c> và sự kiện
/// <see cref="SessionManager.Locked"/> cũng như trường hợp khóa → mở khóa lại nhanh (ABA). Thứ tự khóa luôn một chiều
/// <c>scope.gate</c> → <c>session.gate</c>, không thể deadlock.
/// </para>
/// </summary>
internal sealed class SessionScope
{
    private static readonly ConditionalWeakTable<SessionManager, SessionScope> Scopes = new();

    private readonly SessionManager session;
    private readonly Lock gate = new();
    private readonly List<WeakReference<ISessionCacheSlot>> slots = [];
    private long generation;
    private object? currentEpoch;

    private SessionScope(SessionManager session)
    {
        this.session = session;
        session.Locked += _ => Invalidate();
    }

    public static SessionScope For(SessionManager session) =>
        Scopes.GetValue(session, static s => new SessionScope(s));

    public static BridgeException Locked() => new("locked", "Phiên đang khóa.");

    /// <summary>Tên tài khoản hiện tại của máy (ghi vào nhật ký xuất định danh).</summary>
    public string UserName => session.UserName ?? "";

    /// <summary>Bộ đếm thế hệ hiện tại (tăng mỗi lần khóa phiên hoặc bắt đầu một phiên mở mới).</summary>
    public long Generation => ReadLocked(() => generation);

    /// <summary>
    /// Chụp thẻ thế hệ của phiên đang mở (gọi trên luồng giao diện khi bắt đầu thao tác). Phiên đang khóa thì ném
    /// <see cref="BridgeException"/> mã <c>locked</c>.
    /// </summary>
    public SessionToken Capture()
    {
        lock (gate)
        {
            SyncEpochLocked();
            var ws = session.Workspace;
            if (ws is null)
            {
                ws = new object();
                try
                {
                    session.Workspace = ws;
                }
                catch (SessionException ex)
                {
                    throw new BridgeException(ex.Code, ex.Message);
                }
            }

            if (!ReferenceEquals(ws, currentEpoch))
            {
                ClearAllLocked();
                currentEpoch = ws;
                generation++;
            }

            return new SessionToken(generation, ws);
        }
    }

    /// <summary>Kiểm tra <paramref name="token"/> có còn thuộc đúng phiên đang mở hiện tại hay không.</summary>
    public bool IsValid(SessionToken token)
    {
        lock (gate)
        {
            return IsValidLocked(token);
        }
    }

    /// <summary>Ném <c>locked</c> nếu <paramref name="token"/> đã hết hiệu lực (phiên khóa hoặc đã mở phiên khác).</summary>
    public void EnsureValid(SessionToken token)
    {
        if (!IsValid(token))
        {
            throw Locked();
        }
    }

    /// <summary>Lấy CSDL của phiên nếu <paramref name="token"/> còn hợp lệ; lệch thế hệ hoặc phiên khóa thì ném <c>locked</c>.</summary>
    public HeadDatabase Database(SessionToken token)
    {
        lock (gate)
        {
            if (!IsValidLocked(token))
            {
                throw Locked();
            }

            try
            {
                return session.Database;
            }
            catch (SessionException ex)
            {
                throw new BridgeException(ex.Code, ex.Message);
            }
        }
    }

    /// <summary>Tính khóa nhóm gỡ trùng (HMAC) nếu <paramref name="token"/> còn hợp lệ; lệch thế hệ thì ném <c>locked</c>.</summary>
    public string DedupGroupKey(SessionToken token, string mergeKey)
    {
        lock (gate)
        {
            if (!IsValidLocked(token))
            {
                throw Locked();
            }

            try
            {
                return session.DedupGroupKey(mergeKey);
            }
            catch (SessionException ex)
            {
                throw new BridgeException(ex.Code, ex.Message);
            }
        }
    }

    /// <summary>
    /// Đọc dữ liệu đã lưu ở luồng nền (D01): mở kết nối chỉ đọc riêng (<see cref="SessionManager.OpenReader"/>), chạy
    /// <paramref name="read"/>, đóng kết nối ngay. Kiểm tra <paramref name="token"/> trước khi mở, sau khi mở và sau khi đọc;
    /// phiên khóa giữa chừng (kết nối bị thu hồi) thì ném <c>locked</c>. Lần nạp tệp thu hồi kết nối để đổi chế độ nhật ký:
    /// khi đó chờ nạp xong rồi đọc lại. Không giữ khóa <c>gate</c> trong lúc mở hay đọc: khóa phiên chờ kết nối đọc đóng.
    /// </summary>
    public T Read<T>(SessionToken token, Func<DatabaseReader, T> read)
    {
        for (var attempt = 0; ; attempt++)
        {
            EnsureValid(token);
            DatabaseReader reader;
            try
            {
                reader = session.OpenReader();
            }
            catch (SessionException ex)
            {
                throw new BridgeException(ex.Code, ex.Message);
            }

            // Từ lúc mở tới lúc đóng kết nối đọc không gọi tới phiên (EnsureValid cần khóa của SessionManager): khóa phiên giữ khóa
            // đó trong lúc chờ kết nối đọc đóng. Thẻ phiên kiểm tra lại ngay sau khi đóng.
            T? result = default;
            var revoked = false;
            try
            {
                BeforeReadForTesting?.Invoke(reader);
                result = read(reader);
                revoked = reader.IsRevoked;
            }
            catch (Exception ex) when (reader.IsRevoked && ex is OperationCanceledException or Microsoft.Data.Sqlite.SqliteException)
            {
                revoked = true;
            }
            finally
            {
                reader.Dispose();
            }

            EnsureValid(token);
            if (!revoked)
            {
                return result!;
            }

            if (attempt >= 3)
            {
                throw new BridgeException("data.busy", "Đang nạp một tệp khác.");
            }
        }
    }

    /// <summary>Chỉ cho kiểm thử: chạy trên luồng nền ngay trước mỗi lần đọc (giả lập lần đọc chậm).</summary>
    internal Action<DatabaseReader>? BeforeReadForTesting { get; set; }

    internal void Register(ISessionCacheSlot slot)
    {
        lock (gate)
        {
            slots.Add(new WeakReference<ISessionCacheSlot>(slot));
        }
    }

    internal void RunLocked(Action action)
    {
        lock (gate)
        {
            SyncEpochLocked();
            action();
        }
    }

    internal T ReadLocked<T>(Func<T> read)
    {
        lock (gate)
        {
            SyncEpochLocked();
            return read();
        }
    }

    internal bool TryRunLocked(SessionToken token, Action action)
    {
        lock (gate)
        {
            if (!IsValidLocked(token))
            {
                return false;
            }

            action();
            return true;
        }
    }

    private void Invalidate()
    {
        lock (gate)
        {
            SyncEpochLocked();
        }
    }

    // Gọi dưới lock (gate): nếu phiên gắn với currentEpoch đã khóa (session.Workspace đổi hoặc về null), xóa sạch mọi ô nhớ.
    private void SyncEpochLocked()
    {
        if (currentEpoch is not null && !ReferenceEquals(session.Workspace, currentEpoch))
        {
            ClearAllLocked();
            currentEpoch = null;
            generation++;
        }
    }

    private bool IsValidLocked(SessionToken token)
    {
        SyncEpochLocked();
        return token.Epoch is not null
            && token.Generation == generation
            && ReferenceEquals(token.Epoch, currentEpoch)
            && ReferenceEquals(session.Workspace, token.Epoch);
    }

    private void ClearAllLocked()
    {
        for (var i = slots.Count - 1; i >= 0; i--)
        {
            if (slots[i].TryGetTarget(out var slot))
            {
                slot.ClearLocked();
            }
            else
            {
                slots.RemoveAt(i);
            }
        }
    }
}

/// <summary>
/// Bộ nhớ đệm dùng chung gắn với <see cref="SessionScope"/>: mọi thao tác đọc/ghi kiểm tra <see cref="SessionToken"/>,
/// tự xóa đồng thời với mọi bộ nhớ đệm khác của cùng phiên ngay khi khóa phiên.
/// </summary>
internal sealed class SessionCache<T> : ISessionCacheSlot where T : class
{
    private readonly SessionScope scope;
    private T? value;

    public SessionCache(SessionScope scope)
    {
        this.scope = scope;
        scope.Register(this);
    }

    /// <summary>Ô nhớ hiện đang giữ dữ liệu hay không (sau khi đồng bộ trạng thái khóa của phiên).</summary>
    public bool HasValue => scope.ReadLocked(() => value is not null);

    /// <summary>Giá trị đang giữ phục vụ kiểm thử (không cần thẻ thế hệ; tự trả null nếu phiên đã khóa).</summary>
    public T? PeekForTesting() => scope.ReadLocked(() => value);

    object? ISessionCacheSlot.PeekValue() => PeekForTesting();

    /// <summary>Đọc giá trị nếu <paramref name="token"/> còn hợp lệ và đang có dữ liệu.</summary>
    public bool TryGet(SessionToken token, out T? current)
    {
        T? found = null;
        var ok = scope.TryRunLocked(token, () => found = value);
        current = ok ? found : null;
        return ok && found is not null;
    }

    /// <summary>Đọc giá trị hiện tại (có thể null); nếu <paramref name="token"/> lệch thế hệ thì ném <c>locked</c>.</summary>
    public T? GetOrDefault(SessionToken token)
    {
        T? found = null;
        if (!scope.TryRunLocked(token, () => found = value))
        {
            throw SessionScope.Locked();
        }

        return found;
    }

    /// <summary>Ghi giá trị nếu <paramref name="token"/> còn hợp lệ; trả false và không lưu nếu phiên đã khóa/đổi thế hệ.</summary>
    public bool TrySet(SessionToken token, T newValue) =>
        scope.TryRunLocked(token, () => value = newValue);

    /// <summary>Ghi giá trị mới hoặc ném <c>locked</c> khi <paramref name="token"/> đã hết hiệu lực.</summary>
    public void SetOrThrow(SessionToken token, T newValue)
    {
        if (!TrySet(token, newValue))
        {
            throw SessionScope.Locked();
        }
    }

    /// <summary>Cập nhật giá trị theo hàm biến đổi nếu <paramref name="token"/> còn hợp lệ.</summary>
    public bool TryUpdate(SessionToken token, Func<T?, T> updater) =>
        scope.TryRunLocked(token, () => value = updater(value));

    /// <summary>Xóa riêng ô nhớ này mà không đổi thế hệ phiên (ví dụ đổi tệp dữ liệu).</summary>
    public void Clear() => scope.RunLocked(() => value = null);

    // Chỉ gọi khi đang giữ scope.gate (qua SessionScope.RunLocked / TryRunLocked).
    internal T? ValueLocked => value;
    internal void SetLocked(T? newValue) => value = newValue;
    void ISessionCacheSlot.ClearLocked() => value = null;
}

/// <summary>
/// Điều phối phần luồng nền và chốt kiểm tra <see cref="SessionToken"/> cho bốn nhóm lệnh nền của <see cref="BridgeHost"/>
/// (xuất tệp, phân tích, đổi quyết định gỡ trùng, nhập tệp). Tách khỏi <c>PhotinoWindow</c> để kiểm thử đa luồng trực tiếp.
/// </summary>
internal static class SessionCoordinator
{
    /// <summary>
    /// Chạy bước nền của lệnh xuất tệp (<see cref="BridgeHost"/> <c>SaveExport</c>): dựng tệp, mở hộp thoại chọn thư mục,
    /// kiểm tra thế hệ phiên trước và ngay sau khi ghi đĩa (lệch thì không ghi, hoặc xóa tệp nếu vừa khóa đúng lúc ghi),
    /// và trả hàm chốt chạy trên luồng giao diện (kiểm tra lại thế hệ trước khi ghi nhật ký xuất).
    /// </summary>
    public static Func<JsonNode?> PrepareExport(
        SessionScope scope,
        SessionToken token,
        Func<ExportFile> build,
        Func<ExportFile, string?> pickFolder,
        Action<SessionToken, ExportFile, string, string> onExported,
        Action<Action>? registerAbandon = null)
    {
        scope.EnsureValid(token);
        var file = build();
        scope.EnsureValid(token);

        var folder = pickFolder(file);
        // Chốt trước ExportTarget.Write: hộp thoại OS không tự đóng khi phiên tự khóa.
        scope.EnsureValid(token);

        if (string.IsNullOrEmpty(folder))
        {
            return () =>
            {
                scope.EnsureValid(token);
                return new JsonObject { ["cancelled"] = true };
            };
        }

        var saved = new List<(ExportFile File, string Name)>();
        void Cleanup()
        {
            foreach (var item in saved) TryDeleteFile(Path.Combine(folder, item.Name));
        }
        try
        {
            foreach (var part in file.Additional.Prepend(file))
            {
                scope.EnsureValid(token);
                saved.Add((part, ExportTarget.Write(folder, part.FileName, part.Bytes)));
            }
        }
        catch (Exception ex)
        {
            Cleanup();
            if (ex is IOException or UnauthorizedAccessException)
                throw new BridgeException("export.failed", "Không ghi được tệp vào thư mục này. Chọn thư mục khác.");
            throw;
        }

        // LECH-31 áp dụng cho cả gói, kể cả khi khóa phiên giữa hai tệp.
        var pending = 1;
        void Abandon()
        {
            if (Interlocked.Exchange(ref pending, 0) == 1)
            {
                Cleanup();
            }
        }

        if (!scope.IsValid(token))
        {
            Abandon();
            throw SessionScope.Locked();
        }

        registerAbandon?.Invoke(Abandon);
        return () =>
        {
            if (Interlocked.Exchange(ref pending, 0) != 1)
            {
                throw new BridgeException("export.failed", "Thao tác lưu tệp đã kết thúc.");
            }

            try
            {
                scope.EnsureValid(token);
                foreach (var item in saved) onExported(token, item.File, folder, item.Name);
                return new JsonObject { ["saved"] = true, ["fileName"] = saved.Count == 1 ? saved[0].Name : $"{saved.Count} tệp", ["folder"] = folder };
            }
            catch
            {
                Cleanup();
                throw;
            }
        };
    }

    /// <summary>Chạy bước nền của lệnh phân tích (<c>analysis.*</c>, <c>hmed.*</c>, <c>link.*</c>) và kiểm tra thế hệ trước khi trả kết quả.</summary>
    public static Func<JsonNode?> PrepareAnalyze(SessionScope scope, SessionToken token, Func<JsonNode?> compute)
    {
        scope.EnsureValid(token);
        var result = compute();
        scope.EnsureValid(token);
        return () =>
        {
            scope.EnsureValid(token);
            return result;
        };
    }

    /// <summary>Chạy bước nền của lệnh đổi quyết định gỡ trùng và kiểm tra thế hệ trước khi ghi CSDL trên luồng giao diện.</summary>
    public static Func<JsonNode?> PrepareDedupChange(SessionScope scope, SessionToken token, Func<Func<JsonNode?>> compute)
    {
        scope.EnsureValid(token);
        var commit = compute();
        scope.EnsureValid(token);
        return () =>
        {
            scope.EnsureValid(token);
            return commit();
        };
    }

    /// <summary>
    /// Chạy bước nền của <c>data.import</c>: chọn tệp, kiểm tra thế hệ trước khi đọc đĩa và chuẩn bị gói nhập, rồi trả hàm
    /// ghi CSDL / <see cref="AnalysisBridge.Adopt(SessionToken, long, int, Head.Engine.Intake.IntakeResult)"/> chạy trên luồng giao diện.
    /// </summary>
    public static Func<JsonNode?> PrepareImport(
        SessionScope scope,
        SessionToken token,
        string kind,
        bool replace,
        IReadOnlyList<HmedKnownFile> known,
        Func<string[]?> pickFiles,
        WorkBridge work,
        AnalysisBridge analysis,
        bool national = false)
    {
        scope.EnsureValid(token);
        work.ClearPending(token);
        var paths = pickFiles();
        scope.EnsureValid(token);

        if (paths is not { Length: > 0 } || string.IsNullOrEmpty(paths[0]))
        {
            return () =>
            {
                scope.EnsureValid(token);
                return new JsonObject { ["cancelled"] = true };
            };
        }

        if (kind == DatasetKinds.Hmed)
        {
            var plan = work.PrepareHmedImport(paths.Where(x => !string.IsNullOrEmpty(x)).ToList(), replace, known);
            scope.EnsureValid(token);
            return () =>
            {
                scope.EnsureValid(token);
                return work.CommitHmedImport(plan);
            };
        }

        if (kind == DatasetKinds.A6)
        {
            var plan = work.PrepareA6Import(paths.Where(x => !string.IsNullOrEmpty(x)).ToList(), replace, known);
            scope.EnsureValid(token);
            return () =>
            {
                scope.EnsureValid(token);
                return work.CommitHmedImport(plan);
            };
        }

        if (kind == DatasetKinds.Tt05Commune)
        {
            var plan = work.PrepareTt05CommuneImport(token, paths.Where(x => !string.IsNullOrEmpty(x)).ToList(), replace, known);
            scope.EnsureValid(token);
            return () =>
            {
                scope.EnsureValid(token);
                return work.CommitTt05Commune(token, plan);
            };
        }

        if (kind is DatasetKinds.Tt05 or DatasetKinds.Tt05Annual)
        {
            var files = paths.Where(x => !string.IsNullOrEmpty(x)).ToList();
            var plan = kind == DatasetKinds.Tt05
                ? work.PrepareTt05Import(files, replace, known, national)
                : work.PrepareTt05AnnualImport(files, replace, known);
            scope.EnsureValid(token);
            return () =>
            {
                scope.EnsureValid(token);
                return work.CommitHmedImport(plan);
            };
        }

        return work.BeginHivImport(token, paths[0], analysis);
    }

    private static void TryDeleteFile(string path)
    {
        try
        {
            if (File.Exists(path))
            {
                File.Delete(path);
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
        }
    }
}
