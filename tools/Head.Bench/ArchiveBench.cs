// Đo QĐ-T93: lần mở đầu tiên sau khi cập nhật chép CSDL giả cỡ toàn quốc và tệp chạy cũ mất bao lâu, và lần mở sau (không lưu) mất
// bao lâu. Dữ liệu giả có hạt giống cố định (Synth71). Tệp chạy cũ là tệp ngẫu nhiên cùng cỡ.
// Chạy: dotnet run -c Release --project tools/Head.Bench -- archive [số ca] [cỡ tệp chạy, MB]
using System.Diagnostics;
using Head.Data;
using Head.Session;

internal static class ArchiveBench
{
    public static void Run(string[] args)
    {
        var count = args.Length > 0 ? int.Parse(args[0]) : 250_000;
        var programSize = args.Length > 1 ? int.Parse(args[1]) : 60;
        Console.WriteLine($"QĐ-T93 · {count:N0} ca giả (seed {ReadBench.Seed}) · .NET {Environment.Version} · {Environment.ProcessorCount} nhân · {System.Runtime.InteropServices.RuntimeInformation.OSDescription}");
        var dir = Directory.CreateTempSubdirectory("head-bench-archive-");
        try
        {
            var data = dir.CreateSubdirectory("data").FullName;
            using (var env = BenchSession.Create(data))
            {
                env.SaveHiv(Synth71.HivTable(Synth71.People(count, ReadBench.Seed), ReadBench.Seed));
            }

            var program = Path.Combine(dir.FullName, "HEAD.previous.exe");
            var bytes = new byte[programSize << 20];
            new Random(ReadBench.Seed).NextBytes(bytes);
            File.WriteAllBytes(program, bytes);
            Console.WriteLine($"CSDL {new FileInfo(Path.Combine(data, HeadDatabase.FileName)).Length >> 20:N0} MB · tệp chạy {programSize:N0} MB");
            for (var round = 1; round <= 3; round++)
            {
                var archive = new VersionArchive(data, $"2.{round}.0");
                var sw = Stopwatch.StartNew();
                archive.Run(new PreviousProgram(program, $"2.{round - 1}.0"));
                Console.WriteLine($"  Lượt {round}: giữ lại bản cũ {sw.Elapsed.TotalMilliseconds:N0} ms · {(archive.Notice?.Error is { } e ? "LỖI " + e : "đạt")}");
                sw.Restart();
                new VersionArchive(data, $"2.{round}.0").Run(null);
                Console.WriteLine($"          mở lại cùng phiên bản {sw.Elapsed.TotalMilliseconds:N1} ms");
            }
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            dir.Delete(recursive: true);
        }
    }
}
