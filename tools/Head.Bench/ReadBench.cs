// Đo D01 (2.0.3, T1): đọc dữ liệu đã lưu ở luồng nền. Sinh bảng HIV INFO giả 71 cột (Synth71, hạt giống cố định), lưu vào
// CSDL mã hóa của một tài khoản thử, rồi chạy analysis.run qua AnalysisBridge như BridgeHost: bước begin trên "luồng giao
// diện" (luồng chính của lần đo), phần tính ở luồng nền, bước chốt và tuần tự hóa JSON lại trên luồng chính. Trong lúc luồng
// nền chạy, luồng chính gọi session.status mỗi 10 ms và ghi độ trễ lớn nhất (gồm cả lúc GC dừng mọi luồng).
// So với 2.0.2: đo thêm thời gian Datasets.Load trên luồng chính (bước begin cũ). Không chạy trên dữ liệu thật.
// Chạy: dotnet run -c Release --project tools/Head.Bench -- read [số ca] [số lượt]
using System.Diagnostics;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Security;
using Head.Session;

internal static class ReadBench
{
    public const int Seed = 20261218;

    public static void Run(string[] args)
    {
        var count = args.Length > 0 ? int.Parse(args[0]) : 250_000;
        var rounds = args.Length > 1 ? int.Parse(args[1]) : 3;
        Console.WriteLine($"D01 · {count:N0} ca × {Synth71.Headers.Length} cột giả (seed {Seed}) · {rounds} lượt · .NET {Environment.Version} · {Environment.ProcessorCount} nhân · {System.Runtime.InteropServices.RuntimeInformation.OSDescription}");
        var dir = Directory.CreateTempSubdirectory("head-bench-read-");
        try
        {
            using var env = BenchSession.Create(dir.FullName);
            var sw = Stopwatch.StartNew();
            var people = Synth71.People(count, Seed);
            var table = Synth71.HivTable(people, Seed);
            people = null;
            Console.WriteLine($"Sinh dữ liệu: {sw.Elapsed.TotalSeconds:N1} s");
            sw.Restart();
            env.SaveHiv(table);
            table = null;
            Console.WriteLine($"Lưu vào CSDL mã hóa: {sw.Elapsed.TotalSeconds:N1} s · tệp {new FileInfo(Path.Combine(dir.FullName, HeadDatabase.FileName)).Length / 1024 / 1024:N0} MB");
            env.SetTier("TINH", "79");

            for (var round = 1; round <= rounds; round++)
            {
                Console.WriteLine($"— Lượt {round}{(round == 1 ? " (gồm thời gian dịch JIT)" : "")}");
                var db = env.Session.Database;
                var info = db.Datasets.Active(DatasetKinds.HivInfo)!;

                // Cách của 2.0.2: Datasets.Load chạy trên luồng giao diện trong bước begin.
                Memory.Reset();
                var sampler = Memory.Sample();
                var old = Stopwatch.StartNew();
                var loaded = db.Datasets.Load(info);
                Console.WriteLine($"  2.0.2 · Datasets.Load trên luồng giao diện: {old.Elapsed.TotalMilliseconds:N0} ms ({loaded.Rows.Count:N0} dòng) · RAM đỉnh {sampler.Stop():N0} MB");
                loaded = null;

                // Riêng bước đọc của 2.0.3: kết nối đọc riêng ở luồng nền, đọc và giải mã theo khối.
                Memory.Reset();
                sampler = Memory.Sample();
                var token = env.Scope.Capture();
                var read = Stopwatch.StartNew();
                var decoded = Task.Run(() => env.Scope.Read(token, r => r.Datasets.ReadTable(info, r.Revoked))).Result;
                Console.WriteLine($"  2.0.3 · đọc và giải mã ở luồng nền (kết nối đọc riêng): {read.Elapsed.TotalMilliseconds:N0} ms ({decoded.Rows.Count:N0} dòng) · RAM đỉnh {sampler.Stop():N0} MB");
                decoded = null;

                // Cả analysis.run như BridgeHost.Analyze, bộ nhớ đệm trống (như sau lần tự khóa).
                env.Analysis.Forget();
                env.Analysis.Progress = (_, stage) => UiProbe.Stage = stage;
                Memory.Reset();
                var result = UiProbe.Run(env, () => env.Analysis.BeginScoped("analysis.run", new JsonObject(), env.Work.CurrentTier()), "analysis.run");
                Console.WriteLine($"  analysis.run (2.0.3): {result}");
            }
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            dir.Delete(recursive: true);
        }
    }
}

/// <summary>Tài khoản thử trong thư mục tạm và các cầu nối như Program.Main.</summary>
internal sealed class BenchSession : IDisposable
{
    private static readonly DateTimeOffset Now = new(2026, 12, 18, 3, 0, 0, TimeSpan.Zero);

    private BenchSession(string dir)
    {
        // Argon2id nhỏ: lần đo không đo bước mở khóa.
        Session = new SessionManager(dir, "2.0.3-bench", kdf: new KdfParameters(8 * 1024, 1));
        Session.CreateAccount("Đo hiệu năng", "mat-khau-do-hieu-nang-2026", withRecovery: false);
        Scope = SessionScope.For(Session);
        Status = new SessionBridge(Session);
        Work = new WorkBridge(Session, dir);
        Analysis = new AnalysisBridge(Session);
        Hmed = new HmedBridge(Session);
        Link = new LinkBridge(Session, Analysis, Hmed);
    }

    public SessionManager Session { get; }

    public SessionScope Scope { get; }

    public SessionBridge Status { get; }

    public WorkBridge Work { get; }

    public AnalysisBridge Analysis { get; }

    public HmedBridge Hmed { get; }

    public LinkBridge Link { get; }

    public static BenchSession Create(string dir) => new(dir);

    public void SaveHiv(Head.Domain.Tables.ImportedTable table) =>
        Session.Database.Datasets.Save(DatasetKinds.HivInfo, "HIVINFO_gia.xlsx", "gia", "2026-12-01", table, null, Now, dropPrevious: true);

    public void SaveHmed(IReadOnlyList<Head.Engine.Hmed.HmedParsedFile> files) =>
        Session.Database.Datasets.SaveDocuments(
            DatasetKinds.Hmed,
            [.. files.Select(f => WorkBridge.HmedDocuments(f, f.Meta.FileName, 0, "gia-" + f.Meta.FileName, "2026-12-01"))],
            replace: true,
            Now);

    public void SetTier(string id, string? provinceCode)
    {
        var area = new JsonObject();
        if (provinceCode is not null)
        {
            area["provinceCode"] = provinceCode;
        }

        Work.Invoke("tier.set", new JsonObject { ["id"] = id, ["area"] = area });
    }

    public void Dispose() => Session.Dispose();
}

/// <summary>Chạy một lệnh như BridgeHost.Analyze và đo phần chạy trên luồng giao diện (luồng gọi).</summary>
internal static class UiProbe
{
    /// <summary>Bước đang chạy ở luồng nền (đặt từ sự kiện tiến độ), để ghi độ trễ lớn nhất theo từng bước.</summary>
    public static volatile string Stage = "read";

    public static string Run(BenchSession env, Func<(SessionToken Token, Func<JsonNode?> Compute)> begin, string label)
    {
        Stage = "read";
        var byStage = new Dictionary<string, double>();
        var total = Stopwatch.StartNew();
        var sw = Stopwatch.StartNew();
        var (token, compute) = begin();
        var beginMs = sw.Elapsed.TotalMilliseconds;
        var worker = Task.Run(() => SessionCoordinator.PrepareAnalyze(env.Scope, token, compute));

        // Trong lúc luồng nền chạy: session.status mỗi 10 ms; ghi thời gian gọi và độ trễ so với lịch (gồm lúc GC dừng mọi luồng).
        var maxCall = 0.0;
        var maxLate = 0.0;
        var calls = 0;
        var pause0 = GC.GetTotalPauseDuration();
        var gc0 = (GC.CollectionCount(0), GC.CollectionCount(1), GC.CollectionCount(2));
        var maxPause = TimeSpan.Zero;
        var gcIndex = GC.GetGCMemoryInfo(GCKind.Any).Index;
        var sampler = Memory.Sample();
        var tick = Stopwatch.StartNew();
        var next = 10.0;
        while (!worker.IsCompleted)
        {
            var wait = next - tick.Elapsed.TotalMilliseconds;
            if (wait > 0)
            {
                worker.Wait(TimeSpan.FromMilliseconds(wait));
                if (worker.IsCompleted)
                {
                    break;
                }
            }

            var late = tick.Elapsed.TotalMilliseconds - next;
            maxLate = Math.Max(maxLate, late);
            var st = Stage;
            byStage[st] = Math.Max(byStage.GetValueOrDefault(st), late);
            foreach (var kind in new[] { GCKind.Ephemeral, GCKind.FullBlocking, GCKind.Background })
            {
                var gi = GC.GetGCMemoryInfo(kind);
                if (gi.Index <= gcIndex)
                {
                    continue;
                }

                foreach (var d in gi.PauseDurations)
                {
                    if (d > maxPause)
                    {
                        maxPause = d;
                    }
                }
            }

            sw.Restart();
            env.Status.Invoke("session.status", null);
            maxCall = Math.Max(maxCall, sw.Elapsed.TotalMilliseconds);
            calls++;
            next = tick.Elapsed.TotalMilliseconds + 10;
        }

        var backgroundMs = tick.Elapsed.TotalMilliseconds;
        sw.Restart();
        var finish = worker.Result;
        var json = new JsonObject { ["id"] = 1, ["result"] = finish() }.ToJsonString();
        var finishMs = sw.Elapsed.TotalMilliseconds;
        var uiMax = Math.Max(Math.Max(beginMs, finishMs), Math.Max(maxCall, maxLate));
        var peak = sampler.Stop();
        var gcs = (GC.CollectionCount(0) - gc0.Item1, GC.CollectionCount(1) - gc0.Item2, GC.CollectionCount(2) - gc0.Item3);
        var pauses = GC.GetTotalPauseDuration() - pause0;
        return $"tổng {total.Elapsed.TotalMilliseconds:N0} ms · luồng nền {backgroundMs:N0} ms · luồng giao diện: begin {beginMs:N0} ms, "
            + $"chốt + JSON {finishMs:N0} ms ({json.Length / 1024.0:N0} KB), {calls} lần session.status (lâu nhất {maxCall:N1} ms, trễ lịch lớn nhất {maxLate:N0} ms) "
            + $"→ bị chặn lâu nhất {uiMax:N0} ms · GC {gcs.Item1}/{gcs.Item2}/{gcs.Item3} lần (thế hệ 0/1/2), tổng dừng {pauses.TotalMilliseconds:N0} ms, lần dừng lâu nhất {maxPause.TotalMilliseconds:N0} ms · RAM đỉnh {peak:N0} MB"
            + $"\n      trễ lịch lớn nhất theo bước: {string.Join(", ", byStage.Select(kv => $"{kv.Key} {kv.Value:N0} ms"))}";
    }
}

/// <summary>RAM đỉnh của tiến trình. Trên Linux đặt lại đỉnh (VmHWM) trước mỗi phép đo qua /proc/self/clear_refs.</summary>
internal static class Memory
{
    public static void Reset()
    {
        GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, blocking: true, compacting: true);
        GC.WaitForPendingFinalizers();
        if (OperatingSystem.IsLinux())
        {
            try
            {
                File.WriteAllText("/proc/self/clear_refs", "5");
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
            }
        }
    }

    /// <summary>Lấy mẫu bộ nhớ làm việc mỗi 20 ms (Process.PeakWorkingSet64 không đặt lại được trên mọi hệ điều hành).</summary>
    public static Sampler Sample() => new();

    internal sealed class Sampler
    {
        private readonly CancellationTokenSource stop = new();
        private readonly Task<long> task;

        public Sampler()
        {
            task = Task.Run(() =>
            {
                long peak = 0;
                using var p = Process.GetCurrentProcess();
                while (!stop.IsCancellationRequested)
                {
                    p.Refresh();
                    peak = Math.Max(peak, p.WorkingSet64);
                    Thread.Sleep(20);
                }

                return peak / 1024 / 1024;
            });
        }

        public long Stop()
        {
            stop.Cancel();
            return task.Result;
        }
    }

    public static long PeakMb()
    {
        using var p = Process.GetCurrentProcess();
        return p.PeakWorkingSet64 / 1024 / 1024;
    }
}
