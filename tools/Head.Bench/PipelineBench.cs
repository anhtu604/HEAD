// Đo tốc độ nạp tệp HIV INFO (thiết kế mục 17): đọc tệp, từng bước của CaseIntake, lưu và đọc lại dòng gốc trong CSDL
// mã hóa. Chỉ dùng tệp giả do oracle/make-synth-hivinfo.cjs sinh ra; không chạy trên dữ liệu thật.
// Chạy: dotnet run -c Release --project tools/Head.Bench -- pipeline <tệp .xlsx hoặc .csv> [số lượt] [read]
// Mỗi bước in số nhỏ nhất qua các lượt (máy dùng chung với Docker nên số đo dao động); "read" chỉ đo bước đọc tệp;
// "lean" bỏ phần đo riêng từng bước của CaseIntake (đỡ giữ hai bản dữ liệu khi đo tệp lớn); "steps" chỉ đo từng bước.
using System.Diagnostics;
using Head.Data;
using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Geo;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Import;
using Head.Security;

internal static class PipelineBench
{
    public static void Run(string[] args)
    {
        var file = args.Length > 0 ? args[0] : throw new ArgumentException("Cần đường dẫn tệp giả.");
        var rounds = args.Length > 1 ? int.Parse(args[1]) : 3;
        var readOnly = args.Length > 2 && args[2] == "read";
        var lean = args.Length > 2 && args[2] == "lean";
        var stepsOnly = args.Length > 2 && args[2] == "steps";
        var bytes = File.ReadAllBytes(file);
        var name = Path.GetFileName(file);
        Console.WriteLine($"Tệp {name} · {bytes.Length / 1024 / 1024:N0} MB · {rounds} lượt (lượt đầu gồm thời gian dịch JIT)");
        var exportDate = new DateOnly(2026, 12, 1);
        var communes = CommuneLookup.LoadDefault();

        for (var round = 1; round <= rounds; round++)
        {
            Console.WriteLine($"— Lượt {round}");
            var total = Stopwatch.StartNew();
            var table = Time("Đọc tệp", () => SpreadsheetImport.Read(bytes, name));
            if (round == 1)
            {
                Console.WriteLine($"    {table.Rows.Count:N0} dòng × {table.Columns.Count} cột");
            }

            if (readOnly)
            {
                continue;
            }

            if (!lean)
            {
                Steps(table, communes, exportDate);
            }

            if (stepsOnly)
            {
                continue;
            }

            var intake = Time("CaseIntake.Prepare (cả khối)", () => CaseIntake.Prepare(table, new IntakeOptions(exportDate, 2026, Communes: communes)));
            if (round == 1)
            {
                Console.WriteLine($"    {intake.DedupedRecords.Count:N0} hồ sơ sau gộp trùng, {intake.SecondarySrcs.Count:N0} ca phụ");
            }

            var dir = Path.Combine(Path.GetTempPath(), "head-bench-pipeline-" + Guid.NewGuid().ToString("N"));
            var key = EncryptedDatabase.RandomKey();
            try
            {
                using (var db = HeadDatabase.Open(dir, key, "bench", DateTimeOffset.UtcNow))
                {
                    var id = Time("Lưu vào CSDL mã hóa", () => db.Datasets.Save("hivinfo", name, "bench", "2026-12-01", table, null, DateTimeOffset.UtcNow));
                    var info = db.Datasets.List("hivinfo").First(d => d.Id == id);
                    Time("Đọc lại dòng gốc", () => db.Datasets.Load(info));
                }
            }
            finally
            {
                Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
                Directory.Delete(dir, recursive: true);
            }

            Console.WriteLine($"    Tổng lượt: {total.Elapsed.TotalSeconds:N1} s · bộ nhớ quản lý {GC.GetTotalMemory(false) / 1024 / 1024:N0} MB · đỉnh tiến trình {Process.GetCurrentProcess().PeakWorkingSet64 / 1024 / 1024:N0} MB");
        }

        Console.WriteLine("— Nhỏ nhất qua các lượt");
        foreach (var (label, times) in Best)
        {
            Console.WriteLine($"  {label,-32} {times.Min(),9:N0} ms");
        }
    }

    // Các bước của CaseIntake.Prepare chạy riêng, tuần tự, theo đúng thứ tự, để biết bước nào tốn thời gian.
    private static void Steps(ImportedTable table, CommuneLookup communes, DateOnly exportDate)
    {
        var first = table.Rows[0];
        var cols = table.Columns.Where((_, i) => first.Has(i)).ToArray();
        var map = Time("Nhận diện cột", () => ColumnMap.Detect(cols));
        var rows = table.Rows;
        var srcs = Enumerable.Range(2, rows.Count).ToList();
        Time("Cảnh báo định dạng ngày", () => DateColumnCheck.Inspect(table.Columns, rows, map));
        var dedup = Time("Gộp trùng 3 bước", () => Deduplicator.Run(table.Columns, cols, rows, map, srcs));
        Time("Nghi trùng HTNSG", () => SuspectHtnsg.Find(table.Columns, dedup.Rows, dedup.Srcs, map));
        Time("Trùng CCCD khác người", () => CccdConflicts.Find(table.Columns, rows, srcs, map));
        var normalizer = new RecordNormalizer(table.Columns, map, communes);
        var raw = Time("Chuẩn hóa dữ liệu thô", () => normalizer.NormalizeAll(rows, srcs));
        var flags = new LogicFlags(table.Columns, map, exportDate, 2026);
        Time("15 cờ lỗi logic", () =>
        {
            foreach (var r in raw)
            {
                r.Flags = flags.Evaluate(r);
            }

            return 0;
        });
        var deduped = Time("Chuẩn hóa dữ liệu đã gộp", () => normalizer.NormalizeAll(dedup.Rows, dedup.Srcs));
        Time("Ngày chốt mặc định", () => QualityContext.DefaultCutoff(deduped));
    }

    private static readonly List<(string Label, List<double> Times)> Best = [];

    private static T Time<T>(string label, Func<T> work)
    {
        var cpu = Process.GetCurrentProcess().TotalProcessorTime;
        var pause = GC.GetTotalPauseDuration();
        var gen2 = GC.CollectionCount(2);
        var sw = Stopwatch.StartNew();
        var result = work();
        var ms = sw.Elapsed.TotalMilliseconds;
        var cpuMs = (Process.GetCurrentProcess().TotalProcessorTime - cpu).TotalMilliseconds;
        var gcMs = (GC.GetTotalPauseDuration() - pause).TotalMilliseconds;
        Console.WriteLine($"  {label,-32} {ms,9:N0} ms · CPU {cpuMs,7:N0} ms · GC dừng {gcMs,6:N0} ms ({GC.CollectionCount(2) - gen2} lần gen2)");
        var slot = Best.FindIndex(b => b.Label == label);
        if (slot < 0)
        {
            Best.Add((label, [ms]));
        }
        else
        {
            Best[slot].Times.Add(ms);
        }
        return result;
    }
}
