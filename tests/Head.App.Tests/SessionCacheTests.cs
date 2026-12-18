using System.Reflection;
using System.Text;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>
/// Kiểm thử đồng bộ đa luồng cho <see cref="SessionScope"/>, <see cref="SessionCache{T}"/> và
/// <see cref="SessionCoordinator"/>: khóa phiên (và khóa → mở khóa lại nhanh) giữa lúc phân tích, ghép nối liên cầu nối,
/// xuất tệp (khi đang dựng tệp, khi mở hộp thoại chọn thư mục, và trước bước chốt UI), đổi quyết định gỡ trùng và nhập tệp.
/// Dùng <see cref="ManualResetEventSlim"/> xác định, không phụ thuộc thời gian ngủ.
/// </summary>
public sealed class SessionCacheTests : IDisposable
{
    private const string Password = "mat-khau-thu-nghiem-1";
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private static readonly TimeSpan WaitTimeout = TimeSpan.FromSeconds(10);
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 2, 0, 0, TimeSpan.Zero);

    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-session-cache-");
    private readonly SessionManager session;
    private readonly SessionScope scope;
    private readonly WorkBridge work;
    private readonly AnalysisBridge analysis;
    private readonly HmedBridge hmed;
    private readonly LinkBridge link;
    private readonly CatalogProvince province = AreaCatalog.Default.FindProvince("79")!;

    public SessionCacheTests()
    {
        var clock = new FixedClock(Now);
        session = new SessionManager(dir.FullName, "2.0.2-test", clock: clock, kdf: Fast);
        session.CreateAccount("Cán bộ thử", Password, withRecovery: false);
        scope = SessionScope.For(session);
        work = new WorkBridge(session, dir.FullName, clock);
        analysis = new AnalysisBridge(session, clock);
        hmed = new HmedBridge(session, clock);
        link = new LinkBridge(session, analysis, hmed, clock);
    }

    public void Dispose()
    {
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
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

    private string WriteSampleHivCsv(string fileName = "hivinfo_cache_test.csv")
    {
        var a = province.Communes[0].Name;
        var b = province.Communes[1].Name;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Ngày tử vong,Đối tượng,Đường lây,Dân tộc,Số CCCD",
            $"BN001,Nguyễn Văn Thử,1990,Nam,{province.Name},{a},05/03/2024,,Nghiện chích ma túy,Tiêm chích ma túy,Kinh,079090000001",
            $"BN002,Trần Thị Mẫu,1985,Nữ,{province.Name},{a},10/06/2025,,,Tình dục khác giới,Kinh,079185000002",
            $"BN003,Lê Văn Giả,1970,Nam,{province.Name},{b},01/02/2023,15/08/2025,,Tình dục khác giới,Hoa,",
            $"BN004,Phạm Văn Bịa,2001,Nam,{province.Name},{b},20/09/2025,,MSM,Tình dục đồng giới nam,Kinh,123",
            $"BN005,Hoàng Thị Thử,1995,Nữ,{province.Name},{b},12/04/2025,,,Tình dục khác giới,,079195000005",
            $"BN006,Hoàng Thị Thử,1995,Nữ,{province.Name},{b},12/04/2025,,,Tình dục khác giới,,079195000005",
        ];
        var path = Path.Combine(dir.FullName, fileName);
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        return path;
    }

    private void ImportSampleHiv()
    {
        var path = WriteSampleHivCsv();
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
    }

    private void ImportHmedSample(string folder, string fileName)
    {
        var src = Path.Combine(RepoRoot(), "oracle", "out", folder, fileName);
        Assert.True(File.Exists(src), $"Thiếu {src}. Chạy các script oracle trước.");
        var copy = Path.Combine(dir.FullName, fileName);
        File.Copy(src, copy, overwrite: true);
        work.EnsureCanImport(DatasetKinds.Hmed);
        work.CommitHmedImport(work.PrepareHmedImport([copy], replace: true, work.HmedKnownFiles()));
    }

    private void ImportA6Sample(string fileName)
    {
        var src = Path.Combine(RepoRoot(), "oracle", "out", "linkage", fileName);
        Assert.True(File.Exists(src), $"Thiếu {src}. Chạy 'node oracle/linkage-probes.cjs' trước.");
        var copy = Path.Combine(dir.FullName, fileName);
        File.Copy(src, copy, overwrite: true);
        work.EnsureA6Tier();
        work.CommitHmedImport(work.PrepareA6Import([copy], replace: true, work.KnownFiles(DatasetKinds.A6)));
    }

    private void SetProvinceTier() =>
        work.Invoke("tier.set", new JsonObject { ["id"] = "TINH", ["area"] = new JsonObject { ["provinceCode"] = province.Code } });

    private void SetCommuneTier() =>
        work.Invoke("tier.set", new JsonObject
        {
            ["id"] = "XA",
            ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[0].Code },
        });

    private static object? PeekSlot(object target, string fieldName)
    {
        var field = target.GetType().GetField(fieldName, BindingFlags.NonPublic | BindingFlags.Instance)
            ?? throw new InvalidOperationException($"Không tìm thấy trường {fieldName} trên {target.GetType().Name}.");
        var slot = Assert.IsAssignableFrom<ISessionCacheSlot>(field.GetValue(target));
        return slot.PeekValue();
    }

    private void AssertAnalysisSlotsEmpty()
    {
        Assert.Null(PeekSlot(analysis, "loaded"));
        Assert.Null(PeekSlot(analysis, "adopted"));
        Assert.Null(PeekSlot(analysis, "nd30Headers"));
    }

    private void AssertAllBridgeSlotsEmpty()
    {
        AssertAnalysisSlotsEmpty();
        Assert.Null(PeekSlot(hmed, "merged"));
        Assert.Null(PeekSlot(hmed, "prepared"));
        Assert.Null(PeekSlot(link, "snapshot"));
        Assert.Null(PeekSlot(link, "a6Cache"));
    }

    private void EnsureUnlocked()
    {
        if (session.State == SessionState.Locked)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }
    }

    [Fact]
    public void SessionScope_shares_one_generation_is_ABA_proof_and_Forget_keeps_nd30Headers()
    {
        Assert.Same(scope, analysis.Scope);
        Assert.Same(scope, SessionScope.For(session));

        var slot = new SessionCache<string>(scope);
        var t1 = scope.Capture();
        Assert.True(slot.TrySet(t1, "v1"));
        Assert.True(slot.HasValue);
        Assert.True(slot.TryGet(t1, out var v1));
        Assert.Equal("v1", v1);

        // Khóa phiên: xóa cache ngay và vô hiệu thẻ cũ.
        session.Lock(LockReason.Manual);
        Assert.False(slot.HasValue);
        Assert.False(scope.IsValid(t1));
        Assert.False(slot.TrySet(t1, "stale"));
        Assert.False(slot.TryGet(t1, out _));

        // Mở khóa lại nhanh (ABA): thẻ t1 của phiên cũ vẫn tuyệt đối không hợp lệ.
        Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        Assert.False(scope.IsValid(t1));
        Assert.False(slot.TrySet(t1, "resurrected"));
        Assert.False(slot.HasValue);

        var t2 = scope.Capture();
        Assert.True(t2.Generation > t1.Generation);
        Assert.False(ReferenceEquals(t1.Epoch, t2.Epoch));
        Assert.True(slot.TrySet(t2, "v2"));
        Assert.True(slot.TryGet(t2, out var v2));
        Assert.Equal("v2", v2);

        // AnalysisBridge.Forget() chỉ xóa loaded/adopted, KHÔNG xóa nd30Headers; khóa phiên xóa sạch cả 3.
        ImportSampleHiv();
        SetProvinceTier();
        var header = new JsonObject { ["parentAgency"] = "SỞ Y TẾ GIỮ LẠI", ["issuingAgency"] = "TTKSBT", ["signerTitle"] = "GIÁM ĐỐC" };
        analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "docx", ["header"] = header }, work.CurrentTier())();
        Assert.NotNull(PeekSlot(analysis, "loaded"));
        Assert.NotNull(PeekSlot(analysis, "nd30Headers"));

        analysis.Forget();
        Assert.Null(PeekSlot(analysis, "loaded"));
        Assert.Null(PeekSlot(analysis, "adopted"));
        Assert.NotNull(PeekSlot(analysis, "nd30Headers"));

        session.Lock(LockReason.Manual);
        AssertAnalysisSlotsEmpty();
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Lock_during_analysis_run_discards_result_clears_all_slots_and_forces_reload(bool rapidUnlock)
    {
        ImportSampleHiv();
        SetProvinceTier();
        // Lưu thêm thể thức NĐ30 để xác nhận khóa phiên xóa sạch cả nd30Headers.
        var header = new JsonObject { ["parentAgency"] = "SỞ Y TẾ THỬ", ["issuingAgency"] = "TT", ["signerTitle"] = "" };
        analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "docx", ["header"] = header }, work.CurrentTier())();
        analysis.Forget();

        using var entered = new ManualResetEventSlim(false);
        using var resume = new ManualResetEventSlim(false);
        analysis.Progress = (_, stage) =>
        {
            if (stage == "compute")
            {
                entered.Set();
                Assert.True(resume.Wait(WaitTimeout), "Hết thời gian chờ thả luồng phân tích.");
            }
        };

        var (token, compute) = analysis.BeginScoped("analysis.run", new JsonObject(), work.CurrentTier());
        var worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(scope, token, compute)(), TestContext.Current.CancellationToken);

        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng phân tích không đi tới bước compute.");
        session.Lock(LockReason.Manual);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        resume.Set();

        var ex = await Assert.ThrowsAsync<BridgeException>(() => worker);
        Assert.Equal("locked", ex.Code);
        AssertAnalysisSlotsEmpty();

        EnsureUnlocked();
        var stages = new List<string>();
        analysis.Progress = (_, stage) =>
        {
            lock (stages)
            {
                stages.Add(stage);
            }
        };
        var fresh = analysis.Begin("analysis.run", new JsonObject(), work.CurrentTier())();
        Assert.NotNull(fresh);
        Assert.Equal(["dedup", "check", "compute"], stages);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Lock_during_hmed_run_discards_result_clears_hmed_caches_and_forces_reload(bool rapidUnlock)
    {
        ImportHmedSample("hmed", "HMED_LongAn_T09.xlsx");

        using var entered = new ManualResetEventSlim(false);
        using var resume = new ManualResetEventSlim(false);
        hmed.Progress = (_, stage) =>
        {
            if (stage == "merge")
            {
                entered.Set();
                Assert.True(resume.Wait(WaitTimeout), "Hết thời gian chờ thả luồng HMED.");
            }
        };

        var (token, compute) = hmed.BeginScoped("hmed.run", new JsonObject());
        var worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(scope, token, compute)(), TestContext.Current.CancellationToken);

        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng HMED không đi tới bước merge.");
        session.Lock(LockReason.Idle);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        resume.Set();

        var ex = await Assert.ThrowsAsync<BridgeException>(() => worker);
        Assert.Equal("locked", ex.Code);
        Assert.Null(PeekSlot(hmed, "merged"));
        Assert.Null(PeekSlot(hmed, "prepared"));

        EnsureUnlocked();
        var stages = new List<string>();
        hmed.Progress = (_, stage) =>
        {
            lock (stages)
            {
                stages.Add(stage);
            }
        };
        var fresh = hmed.Begin("hmed.run", new JsonObject())();
        Assert.NotNull(fresh);
        Assert.Equal(["merge", "compute"], stages);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Lock_during_cross_bridge_link_run_clears_hiv_hmed_a6_and_snapshot_caches(bool rapidUnlock)
    {
        SetCommuneTier();
        var hivSrc = Path.Combine(RepoRoot(), "oracle", "out", "linkage", "HIVINFO_GhepNoi.xlsx");
        Assert.True(File.Exists(hivSrc), $"Thiếu {hivSrc}. Chạy 'node oracle/linkage-probes.cjs' trước.");
        var hivCopy = Path.Combine(dir.FullName, "HIVINFO_GhepNoi.xlsx");
        File.Copy(hivSrc, hivCopy, overwrite: true);
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, hivCopy));
        ImportHmedSample("linkage", "HMED_HoChiMinh_GhepNoi_T11.xlsx");
        ImportA6Sample("A6_Xa_gon.xlsx");

        using var entered = new ManualResetEventSlim(false);
        using var resume = new ManualResetEventSlim(false);
        link.Progress = (_, stage) =>
        {
            if (stage == "link")
            {
                entered.Set();
                Assert.True(resume.Wait(WaitTimeout), "Hết thời gian chờ thả luồng ghép nối.");
            }
        };

        var (token, compute) = link.BeginScoped("link.run", new JsonObject(), work.CurrentTier());
        var worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(scope, token, compute)(), TestContext.Current.CancellationToken);

        // Khi vào bước "link", cả 3 chặng trước (hivLoad, hmedLoad, a6Load) đã ghi vào 3 bộ nhớ đệm của 3 cầu nối.
        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng ghép nối không đi tới bước link.");
        Assert.NotNull(PeekSlot(analysis, "loaded"));
        Assert.NotNull(PeekSlot(hmed, "merged"));
        Assert.NotNull(PeekSlot(link, "a6Cache"));

        session.Lock(LockReason.Idle);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        resume.Set();

        var ex = await Assert.ThrowsAsync<BridgeException>(() => worker);
        Assert.Equal("locked", ex.Code);
        AssertAllBridgeSlotsEmpty();

        EnsureUnlocked();
        var stages = new List<string>();
        link.Progress = (_, stage) =>
        {
            lock (stages)
            {
                stages.Add(stage);
            }
        };
        var fresh = link.Begin("link.run", new JsonObject(), work.CurrentTier())();
        Assert.NotNull(fresh);
        Assert.Equal(["hiv", "hmed", "link"], stages);
    }

    [Fact]
    public async Task Lock_during_export_build_never_opens_folder_dialog_or_writes_file()
    {
        ImportSampleHiv();
        SetProvinceTier();
        var exportDir = Directory.CreateDirectory(Path.Combine(dir.FullName, "xuat-build")).FullName;

        using var entered = new ManualResetEventSlim(false);
        using var resume = new ManualResetEventSlim(false);
        analysis.Progress = (_, stage) =>
        {
            if (stage == "compute")
            {
                entered.Set();
                Assert.True(resume.Wait(WaitTimeout), "Hết thời gian chờ thả luồng dựng tệp xuất.");
            }
        };

        var dialogCalled = false;
        var (token, build) = analysis.BeginExportScoped("analysis.exportQuality", new JsonObject(), work.CurrentTier());
        var worker = Task.Run(() => SessionCoordinator.PrepareExport(
            scope,
            token,
            build,
            _ =>
            {
                dialogCalled = true;
                return exportDir;
            },
            analysis.Exported), TestContext.Current.CancellationToken);

        Assert.True(entered.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Luồng xuất không đi tới bước compute.");
        session.Lock(LockReason.Manual);
        resume.Set();

        var ex = await Assert.ThrowsAsync<BridgeException>(() => worker);
        Assert.Equal("locked", ex.Code);
        Assert.False(dialogCalled);
        Assert.Empty(Directory.GetFiles(exportDir));
        AssertAnalysisSlotsEmpty();

        EnsureUnlocked();
        Assert.DoesNotContain(session.Database.Audit.Recent(), a => a.Kind is AuditKinds.Export or AuditKinds.IdentifiedExport);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Lock_while_export_folder_dialog_is_open_writes_zero_files_and_zero_audit_rows(bool rapidUnlock)
    {
        ImportSampleHiv();
        SetProvinceTier();
        var exportDir = Directory.CreateDirectory(Path.Combine(dir.FullName, "xuat-dialog")).FullName;

        using var inDialog = new ManualResetEventSlim(false);
        using var resumeDialog = new ManualResetEventSlim(false);
        var (token, build) = analysis.BeginExportScoped("analysis.exportQuality", new JsonObject(), work.CurrentTier());
        var worker = Task.Run(() =>
        {
            var finish = SessionCoordinator.PrepareExport(
                scope,
                token,
                build,
                _ =>
                {
                    inDialog.Set();
                    Assert.True(resumeDialog.Wait(WaitTimeout), "Hết thời gian chờ đóng hộp thoại chọn thư mục.");
                    return exportDir;
                },
                analysis.Exported);
            return finish();
        }, TestContext.Current.CancellationToken);

        Assert.True(inDialog.Wait(WaitTimeout, TestContext.Current.CancellationToken), "Không tới bước mở hộp thoại chọn thư mục.");
        session.Lock(LockReason.Idle);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        resumeDialog.Set();

        var ex = await Assert.ThrowsAsync<BridgeException>(() => worker);
        Assert.Equal("locked", ex.Code);
        Assert.Empty(Directory.GetFiles(exportDir));
        AssertAnalysisSlotsEmpty();

        EnsureUnlocked();
        Assert.DoesNotContain(session.Database.Audit.Recent(), a => a.Kind is AuditKinds.Export or AuditKinds.IdentifiedExport);

        // Lần xuất sau khi mở khóa lại phải nạp lại từ CSDL và ghi tệp thành công.
        var stages = new List<string>();
        analysis.Progress = (_, stage) => stages.Add(stage);
        var (nextToken, nextBuild) = analysis.BeginExportScoped("analysis.exportQuality", new JsonObject(), work.CurrentTier());
        var nextFinish = SessionCoordinator.PrepareExport(scope, nextToken, nextBuild, _ => exportDir, analysis.Exported);
        var saved = nextFinish();
        Assert.True(saved?["saved"]?.GetValue<bool>());
        Assert.Equal(["dedup", "check", "compute"], stages);
        Assert.Single(Directory.GetFiles(exportDir));
        Assert.Single(session.Database.Audit.Recent(), a => a.Kind == AuditKinds.IdentifiedExport);
    }

    [Fact]
    public void LECH31_ExportAuditFailureRemovesTheWrittenFile()
    {
        var folder = Directory.CreateDirectory(Path.Combine(dir.FullName, "xuat-nhat-ky-loi")).FullName;
        var scopeToken = scope.Capture();
        var finish = SessionCoordinator.PrepareExport(scope, scopeToken,
            () => new ExportFile("test", "so-lieu-gia.txt", [1, 2], 0, 0, folder),
            _ => folder,
            (_, _, _, _) => throw new InvalidOperationException("Lỗi nhật ký giả lập."));
        Assert.Single(Directory.GetFiles(folder));
        Assert.Throws<InvalidOperationException>(() => finish());
        Assert.Empty(Directory.GetFiles(folder));
    }

    [Fact]
    public void LECH31_ClosingTheWindowBeforeFinishingExportRemovesTheWrittenFile()
    {
        var folder = Directory.CreateDirectory(Path.Combine(dir.FullName, "xuat-cua-so-dong")).FullName;
        var scopeToken = scope.Capture();
        Action? abandon = null;
        var auditCalls = 0;
        var finish = SessionCoordinator.PrepareExport(scope, scopeToken,
            () => new ExportFile("test", "so-lieu-gia.txt", [1, 2], 0, 0, folder),
            _ => folder,
            (_, _, _, _) => auditCalls++,
            cleanup => abandon = cleanup);
        Assert.Single(Directory.GetFiles(folder));

        Assert.NotNull(abandon);
        abandon();
        Assert.Empty(Directory.GetFiles(folder));
        Assert.Throws<BridgeException>(() => finish());
        Assert.Equal(0, auditCalls);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Lock_between_export_write_and_ui_commit_deletes_written_file_and_writes_no_audit(bool rapidUnlock)
    {
        ImportSampleHiv();
        SetProvinceTier();
        var exportDir = Directory.CreateDirectory(Path.Combine(dir.FullName, "xuat-commit")).FullName;

        var (token, build) = analysis.BeginExportScoped("analysis.exportQuality", new JsonObject(), work.CurrentTier());
        var finish = SessionCoordinator.PrepareExport(scope, token, build, _ => exportDir, analysis.Exported);
        Assert.Single(Directory.GetFiles(exportDir));

        // Giả lập phiên khóa (hoặc khóa → mở khóa lại nhanh) đúng lúc kết quả chờ chạy trên luồng giao diện.
        session.Lock(LockReason.Idle);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        var ex = Assert.Throws<BridgeException>(() => finish());
        Assert.Equal("locked", ex.Code);
        Assert.Empty(Directory.GetFiles(exportDir));

        EnsureUnlocked();
        Assert.DoesNotContain(session.Database.Audit.Recent(), a => a.Kind is AuditKinds.Export or AuditKinds.IdentifiedExport);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Lock_and_rapid_unlock_during_import_blocks_commit_and_adopt(bool rapidUnlock)
    {
        var csv = WriteSampleHivCsv("hivinfo_import_race.csv");

        // Trường hợp 1: khóa trong lúc hộp thoại chọn tệp đang mở → không đọc tệp, không lưu CSDL.
        using var inPicker = new ManualResetEventSlim(false);
        using var resumePicker = new ManualResetEventSlim(false);
        var token1 = scope.Capture();
        var pickerWorker = Task.Run(() => SessionCoordinator.PrepareImport(
            scope,
            token1,
            DatasetKinds.HivInfo,
            replace: true,
            known: [],
            pickFiles: () =>
            {
                inPicker.Set();
                Assert.True(resumePicker.Wait(WaitTimeout), "Hết thời gian chờ đóng hộp thoại nhập.");
                return [csv];
            },
            work,
            analysis), TestContext.Current.CancellationToken);

        Assert.True(inPicker.Wait(WaitTimeout, TestContext.Current.CancellationToken));
        session.Lock(LockReason.Idle);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        resumePicker.Set();
        var ex1 = await Assert.ThrowsAsync<BridgeException>(() => pickerWorker);
        Assert.Equal("locked", ex1.Code);
        EnsureUnlocked();
        Assert.Empty(session.Database.Datasets.List(DatasetKinds.HivInfo));
        Assert.Null(PeekSlot(analysis, "adopted"));

        // Trường hợp 2: luồng nền đã chuẩn bị xong ImportPlan, nhưng phiên khóa → mở khóa lại trước khi chốt trên luồng giao diện.
        var token2 = scope.Capture();
        var finish = SessionCoordinator.PrepareImport(
            scope,
            token2,
            DatasetKinds.HivInfo,
            replace: true,
            known: [],
            pickFiles: () => [csv],
            work,
            analysis);

        session.Lock(LockReason.Manual);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        var ex2 = Assert.Throws<BridgeException>(() => finish());
        Assert.Equal("locked", ex2.Code);
        EnsureUnlocked();
        Assert.Empty(session.Database.Datasets.List(DatasetKinds.HivInfo));
        Assert.Null(PeekSlot(analysis, "adopted"));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Lock_and_rapid_unlock_during_dedup_change_blocks_database_write(bool rapidUnlock)
    {
        ImportSampleHiv();
        SetProvinceTier();

        // Trường hợp 1: analysis.dedupImport khóa giữa lúc mở hộp thoại chọn tệp JSON.
        using var inRead = new ManualResetEventSlim(false);
        using var resumeRead = new ManualResetEventSlim(false);
        var (tokenImport, workImport) = analysis.BeginDedupChangeScoped(
            "analysis.dedupImport",
            null,
            work.CurrentTier(),
            readFile: () =>
            {
                inRead.Set();
                Assert.True(resumeRead.Wait(WaitTimeout), "Hết thời gian chờ hộp thoại quyết định gỡ trùng.");
                return """{"version":1,"decisions":[{"step":"cccd","a":"BN005","b":"BN006"}]}""";
            });

        var importTask = Task.Run(() => SessionCoordinator.PrepareDedupChange(scope, tokenImport, workImport)(), TestContext.Current.CancellationToken);
        Assert.True(inRead.Wait(WaitTimeout, TestContext.Current.CancellationToken));
        session.Lock(LockReason.Idle);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        resumeRead.Set();
        var exImport = await Assert.ThrowsAsync<BridgeException>(() => importTask);
        Assert.Equal("locked", exImport.Code);

        EnsureUnlocked();
        Assert.Empty(session.Database.DedupDecisions.All());

        // Trường hợp 2: analysis.dedupApply đã tính xong entries ở luồng nền, khóa → mở khóa lại trước khi chốt trên luồng giao diện.
        var groups = analysis.Begin("analysis.dedupGroups", new JsonObject(), work.CurrentTier())()!["groups"]!.AsArray();
        var first = Assert.Single(groups)!;
        var pick = new JsonObject
        {
            ["groups"] = new JsonArray(new JsonObject
            {
                ["id"] = first["id"]!.GetValue<string>(),
                ["srcs"] = first["removed"]!.DeepClone(),
            }),
        };

        var (tokenApply, workApply) = analysis.BeginDedupChangeScoped("analysis.dedupApply", pick, work.CurrentTier());
        var commitApply = SessionCoordinator.PrepareDedupChange(scope, tokenApply, workApply);

        session.Lock(LockReason.Manual);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        var exApply = Assert.Throws<BridgeException>(() => commitApply());
        Assert.Equal("locked", exApply.Code);

        EnsureUnlocked();
        Assert.Empty(session.Database.DedupDecisions.All());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void Cache_hit_captured_before_lock_cannot_resurrect_zombie_cache(bool rapidUnlock)
    {
        ImportSampleHiv();
        SetProvinceTier();

        // Nạp đầy bộ nhớ đệm ở phiên 1.
        Assert.NotNull(analysis.Begin("analysis.run", new JsonObject(), work.CurrentTier())());
        Assert.NotNull(PeekSlot(analysis, "loaded"));

        // Chụp tác vụ trúng cache trên luồng giao diện, nhưng phiên bị khóa trước khi luồng nền chạy.
        var (token, compute) = analysis.BeginScoped("analysis.run", new JsonObject(), work.CurrentTier());
        session.Lock(LockReason.Manual);
        if (rapidUnlock)
        {
            Assert.Equal(UnlockOutcome.Success, session.Unlock(Password).Outcome);
        }

        var ex = Assert.Throws<BridgeException>(() => SessionCoordinator.PrepareAnalyze(scope, token, compute)());
        Assert.Equal("locked", ex.Code);
        Assert.Null(PeekSlot(analysis, "loaded"));
    }
}
