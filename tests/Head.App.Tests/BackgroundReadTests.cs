using System.Diagnostics;
using System.Reflection;
using System.Text;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Geo;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

// Tách tải ghi, đóng SQLite của các lớp khác khỏi phép đo. Luồng đọc và khóa trong từng phép thử vẫn chạy đồng thời.
[CollectionDefinition(DisableParallelization = true)]
public sealed class BackgroundReadTimings;

/// <summary>
/// D01 (T1): dữ liệu đã lưu được đọc ở luồng nền qua kết nối đọc riêng. Lần đọc chậm (giả lập bằng
/// <see cref="SessionScope.BeforeReadForTesting"/>, đọc có hợp tác: dừng khi kết nối bị thu hồi, như vòng đọc thật kiểm tra
/// mỗi 256 dòng) không được chặn các lệnh khác trên luồng giao diện; khóa phiên giữa lúc đọc thì bỏ kết quả.
/// </summary>
[Collection(typeof(BackgroundReadTimings))]
public sealed class BackgroundReadTests : IDisposable
{
    private const string Password = "mat-khau-thu-nghiem-1";
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private static readonly TimeSpan WaitTimeout = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan SlowRead = TimeSpan.FromSeconds(2.5);

    /// <summary>
    /// Thời gian tối đa một lệnh thường trên luồng giao diện được phép chặn (mục tiêu D01): <c>session.status</c>, bước
    /// <c>begin</c> của <c>analysis.*</c>, <c>analysis.mapShapes</c>. Các lệnh này không chờ luồng nào khác.
    /// </summary>
    private const double UiBudgetMs = 200;

    /// <summary>
    /// Ngân sách riêng của <c>session.lock</c> (và <see cref="SessionManager.Lock"/>), bằng ngân sách của <c>session.unlock</c>.
    /// Khóa phiên phải chờ: ngắt và đóng mọi kết nối đọc, đóng kết nối chính (checkpoint WAL), xóa khóa khỏi bộ nhớ rồi mới trả
    /// về (thiết kế §17.2). Phần chờ này phụ thuộc lịch chạy luồng của máy: trên máy rảnh dưới 10 ms, nhưng trên máy CI dùng chung
    /// từng lên 205–243 ms, nên không so với 200 ms của lệnh thường. Windows chỉ báo "Not Responding" sau 5 giây.
    /// </summary>
    private const double LockBudgetMs = 1000;

    private static readonly DateTimeOffset Now = new(2026, 12, 18, 2, 0, 0, TimeSpan.Zero);

    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-bgread-");
    private readonly SessionManager session;
    private readonly SessionScope scope;
    private readonly SessionBridge sessionBridge;
    private readonly WorkBridge work;
    private readonly AnalysisBridge analysis;
    private readonly HmedBridge hmed;
    private readonly CatalogProvince province = AreaCatalog.Default.FindProvince("79")!;

    public BackgroundReadTests()
    {
        var clock = new FixedClock(Now);
        session = new SessionManager(dir.FullName, "2.0.3-test", clock: clock, kdf: Fast);
        session.CreateAccount("Cán bộ thử", Password, withRecovery: false);
        scope = SessionScope.For(session);
        sessionBridge = new SessionBridge(session);
        work = new WorkBridge(session, dir.FullName, clock);
        analysis = new AnalysisBridge(session, clock);
        hmed = new HmedBridge(session, clock);
    }

    public void Dispose()
    {
        scope.BeforeReadForTesting = null;
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private void ImportSampleHiv(string fileName = "hivinfo_bgread.csv", string firstCode = "BN001")
    {
        var a = province.Communes[0].Name;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Ngày tử vong,Đối tượng,Đường lây,Dân tộc,Số CCCD",
            $"{firstCode},Nguyễn Văn Thử,1990,Nam,{province.Name},{a},05/03/2024,,Nghiện chích ma túy,Tiêm chích ma túy,Kinh,079090000001",
            $"BN002,Trần Thị Mẫu,1985,Nữ,{province.Name},{a},10/06/2025,,,Tình dục khác giới,Kinh,079185000002",
            $"BN003,Lê Văn Giả,1970,Nam,{province.Name},{a},01/02/2023,15/08/2025,,Tình dục khác giới,Hoa,",
        ];
        var path = Path.Combine(dir.FullName, fileName);
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
    }

    private void SetProvinceTier() =>
        work.Invoke("tier.set", new JsonObject { ["id"] = "TINH", ["area"] = new JsonObject { ["provinceCode"] = province.Code } });

    private static object? PeekSlot(object target, string fieldName)
    {
        var field = target.GetType().GetField(fieldName, BindingFlags.NonPublic | BindingFlags.Instance)
            ?? throw new InvalidOperationException($"Không tìm thấy trường {fieldName}.");
        return Assert.IsAssignableFrom<ISessionCacheSlot>(field.GetValue(target)).PeekValue();
    }

    private static double Ms(Action action) => Measure(action).Ms;

    /// <summary>Thời gian chạy và thời gian GC dừng mọi luồng trong lúc đó (để thông báo trượt nói rõ nguyên nhân).</summary>
    private static (double Ms, double GcPauseMs) Measure(Action action)
    {
        var gc = GC.GetTotalPauseDuration();
        var sw = Stopwatch.StartNew();
        action();
        return (sw.Elapsed.TotalMilliseconds, (GC.GetTotalPauseDuration() - gc).TotalMilliseconds);
    }

    /// <summary>Lần đọc chậm có hợp tác: chờ <paramref name="delay"/> hoặc tới khi kết nối đọc bị thu hồi.</summary>
    private void SlowReads(TimeSpan delay, ManualResetEventSlim entered, WaitHandle? resume = null)
    {
        scope.BeforeReadForTesting = reader =>
        {
            entered.Set();
            WaitHandle[] handles = resume is null ? [reader.Revoked.WaitHandle] : [reader.Revoked.WaitHandle, resume];
            WaitHandle.WaitAny(handles, delay);
        };
    }

    [Fact]
    public async Task Slow_read_does_not_block_status_other_analysis_or_lock_and_unlock()
    {
        ImportSampleHiv();
        SetProvinceTier();
        analysis.Forget();

        using var entered = new ManualResetEventSlim(false);
        SlowReads(SlowRead, entered);

        // Bước begin trên luồng giao diện không còn đọc dòng gốc.
        var run = (Token: default(SessionToken), Compute: (Func<JsonNode?>)(() => null));
        var beginMs = Ms(() => run = analysis.BeginScoped("analysis.run", new JsonObject(), work.CurrentTier()));
        Assert.True(beginMs < UiBudgetMs, $"begin chặn luồng giao diện {beginMs:N0} ms.");
        var started = Stopwatch.StartNew();
        var worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(scope, run.Token, run.Compute)(), TestContext.Current.CancellationToken);
        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng nền không tới bước đọc.");

        // Trong lúc đọc: session.status, một lệnh analysis.* khác (begin và cả lệnh không cần dòng gốc) trả lời ngay.
        var statusMs = Ms(() => Assert.Equal("Unlocked", sessionBridge.Invoke("session.status", null)!["state"]!.GetValue<string>()));
        var otherBeginMs = Ms(() => analysis.BeginScoped("analysis.issues", new JsonObject(), work.CurrentTier()));
        var shapesMs = Ms(() => analysis.Begin("analysis.mapShapes", new JsonObject { ["key"] = province.Code }, work.CurrentTier())());
        Assert.False(worker.IsCompleted);
        Assert.True(statusMs < UiBudgetMs, $"session.status {statusMs:N0} ms.");
        Assert.True(otherBeginMs < UiBudgetMs, $"analysis.issues (begin) {otherBeginMs:N0} ms.");
        Assert.True(shapesMs < UiBudgetMs, $"analysis.mapShapes {shapesMs:N0} ms.");

        // Lần đọc chậm chạy hết rồi trả kết quả.
        Assert.NotNull(await worker);
        Assert.True(started.Elapsed >= SlowRead - TimeSpan.FromMilliseconds(100), "Lần đọc giả lập không chậm như mong đợi.");
        Assert.Equal(0, session.Database.Readers.ActiveCount);

        // Đọc chậm lần nữa; khóa và mở khóa trong lúc đó cũng trả lời ngay (khóa thu hồi kết nối đọc).
        analysis.Forget();
        entered.Reset();
        SlowReads(TimeSpan.FromSeconds(30), entered);
        run = analysis.BeginScoped("analysis.run", new JsonObject(), work.CurrentTier());
        worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(scope, run.Token, run.Compute)(), TestContext.Current.CancellationToken);
        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng nền không tới bước đọc.");
        var locking = Measure(() => sessionBridge.Invoke("session.lock", null));
        var lockTimings = session.LastLockTimings;
        Assert.Equal(1, lockTimings!.Readers.Readers);
        // Khi session.lock trả về: kết nối đọc đã đóng (không hết thời gian chờ), phiên đã khóa.
        Assert.True(lockTimings.Readers.Wait < TimeSpan.FromSeconds(5), $"Kết nối đọc không đóng: {lockTimings}.");
        Assert.Equal("Locked", sessionBridge.Invoke("session.status", null)!["state"]!.GetValue<string>());
        var unlockMs = Ms(() => Assert.Equal("Success", sessionBridge.Invoke("session.unlock", new JsonObject { ["password"] = Password })!["outcome"]!.GetValue<string>()));
        Assert.True(locking.Ms < LockBudgetMs, $"session.lock {locking.Ms:N0} ms ({lockTimings}; GC dừng {locking.GcPauseMs:N0} ms).");
        Assert.True(unlockMs < LockBudgetMs, $"session.unlock {unlockMs:N0} ms.");
        var ex = await Assert.ThrowsAsync<BridgeException>(() => worker);
        Assert.Equal("locked", ex.Code);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Lock_during_read_discards_result_and_caches_nothing(bool rapidUnlock)
    {
        ImportSampleHiv();
        SetProvinceTier();
        analysis.Forget();

        using var entered = new ManualResetEventSlim(false);
        using var resume = new ManualResetEventSlim(false);
        SlowReads(WaitTimeout, entered, resume.WaitHandle);
        var stages = new List<string>();
        analysis.Progress = (_, stage) =>
        {
            lock (stages)
            {
                stages.Add(stage);
            }
        };

        var (token, compute) = analysis.BeginScoped("analysis.run", new JsonObject(), work.CurrentTier());
        var worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(scope, token, compute)(), TestContext.Current.CancellationToken);
        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng nền không tới bước đọc.");

        var locking = Measure(() => session.Lock(LockReason.Idle));
        Assert.Equal(1, session.LastLockTimings!.Readers.Readers);
        Assert.True(locking.Ms < LockBudgetMs, $"Khóa phiên chờ kết nối đọc {locking.Ms:N0} ms ({session.LastLockTimings}; GC dừng {locking.GcPauseMs:N0} ms).");
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        resume.Set();
        var ex = await Assert.ThrowsAsync<BridgeException>(() => worker);
        Assert.Equal("locked", ex.Code);

        // Không bước nạp nào chạy sau lần đọc bị bỏ, không gì vào bộ nhớ đệm.
        Assert.Empty(stages);
        Assert.Null(PeekSlot(analysis, "loaded"));
        Assert.Null(PeekSlot(analysis, "adopted"));

        if (!rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        Assert.Equal(0, session.Database.Readers.ActiveCount);
        scope.BeforeReadForTesting = null;
        Assert.NotNull(analysis.Begin("analysis.run", new JsonObject(), work.CurrentTier())());
        Assert.NotNull(PeekSlot(analysis, "loaded"));
    }

    [Fact]
    public async Task Lock_during_hmed_read_discards_result()
    {
        var src = Path.Combine(RepoRoot(), "oracle", "out", "hmed", "HMED_LongAn_T09.xlsx");
        Assert.True(File.Exists(src), $"Thiếu {src}. Chạy các script oracle trước.");
        var copy = Path.Combine(dir.FullName, Path.GetFileName(src));
        File.Copy(src, copy, overwrite: true);
        work.EnsureCanImport(DatasetKinds.Hmed);
        work.CommitHmedImport(work.PrepareHmedImport([copy], replace: true, work.HmedKnownFiles()));

        using var entered = new ManualResetEventSlim(false);
        SlowReads(WaitTimeout, entered);
        var (token, compute) = hmed.BeginScoped("hmed.run", new JsonObject());
        var worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(scope, token, compute)(), TestContext.Current.CancellationToken);
        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng nền không tới bước đọc.");
        session.Lock(LockReason.Manual);

        var ex = await Assert.ThrowsAsync<BridgeException>(() => worker);
        Assert.Equal("locked", ex.Code);
        Assert.Null(PeekSlot(hmed, "merged"));
    }

    [Fact]
    public async Task Import_during_read_revokes_reader_without_waiting_for_busy_timeout_and_read_retries()
    {
        ImportSampleHiv();
        SetProvinceTier();
        analysis.Forget();

        using var entered = new ManualResetEventSlim(false);
        var attempts = 0;
        scope.BeforeReadForTesting = reader =>
        {
            if (Interlocked.Increment(ref attempts) == 1)
            {
                entered.Set();
                reader.Revoked.WaitHandle.WaitOne(WaitTimeout);
            }
        };

        var (token, compute) = analysis.BeginScoped("analysis.run", new JsonObject(), work.CurrentTier());
        var worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(scope, token, compute)(), TestContext.Current.CancellationToken);
        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng nền không tới bước đọc.");

        // Lần nạp đổi chế độ nhật ký: một kết nối khác đang mở thì SQLite chờ tới 30 giây. Kết nối đọc phải bị thu hồi ngay.
        var importMs = Ms(() => ImportSampleHiv("hivinfo_bgread_2.csv", "BN009"));
        Assert.True(importMs < 5000, $"Nạp tệp chờ kết nối đọc {importMs:N0} ms.");

        // Lần đọc bị thu hồi được đọc lại sau khi nạp xong: kết thúc bằng kết quả hoặc lỗi nghiệp vụ, không treo, không lỗi SQLite.
        var done = await Task.WhenAny(worker, Task.Delay(WaitTimeout, TestContext.Current.CancellationToken));
        Assert.Same(worker, done);
        Assert.True(attempts >= 2, "Lần đọc bị thu hồi không được thử lại.");
        if (worker.IsFaulted)
        {
            Assert.IsType<BridgeException>(worker.Exception!.InnerException);
        }

        Assert.Equal(0, session.Database.Readers.ActiveCount);
    }

    private static string RepoRoot()
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
        {
            if (File.Exists(Path.Combine(d.FullName, "Head.slnx")))
            {
                return d.FullName;
            }
        }

        throw new InvalidOperationException("Không tìm thấy thư mục gốc repo.");
    }
}
