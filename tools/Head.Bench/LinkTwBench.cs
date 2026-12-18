using System.Diagnostics;
using System.Text.Json.Nodes;
using Head.Data;

/// <summary>
/// D02: <c>link.run</c> ở tuyến Trung ương trên dữ liệu giả nhiều tỉnh (mặc định 250.000 ca HIV INFO × 100.000 bệnh nhân HMED,
/// hạt giống cố định), "Toàn quốc" và một tỉnh tham chiếu. Mỗi lượt xả bộ nhớ đệm của cả ba màn (như sau lần tự khóa) nên đo
/// đủ: đọc HIV INFO và HMED đã lưu, gộp trùng, gộp HMED, ghép 5 tầng, bộ dữ liệu chung, đối soát, chuỗi 95-95-95.
/// </summary>
internal static class LinkTwBench
{
    public static void Run(string[] args)
    {
        var hivCount = args.Length > 0 ? int.Parse(args[0]) : 250_000;
        var hmedCount = args.Length > 1 ? int.Parse(args[1]) : 100_000;
        var rounds = args.Length > 2 ? int.Parse(args[2]) : 2;
        Console.WriteLine($"D02 · link.run tuyến Trung ương · {hivCount:N0} ca HIV INFO × {hmedCount:N0} bệnh nhân HMED giả (seed {ReadBench.Seed}) · {rounds} lượt · .NET {Environment.Version} · {Environment.ProcessorCount} nhân · {System.Runtime.InteropServices.RuntimeInformation.OSDescription}");
        var dir = Directory.CreateTempSubdirectory("head-bench-linktw-");
        try
        {
            using var env = BenchSession.Create(dir.FullName);
            var sw = Stopwatch.StartNew();
            var people = Synth71.People(hivCount, ReadBench.Seed);
            var table = Synth71.HivTable(people, ReadBench.Seed);
            var files = Synth71.HmedFiles(people, hmedCount, ReadBench.Seed);
            people = null;
            Console.WriteLine($"Sinh dữ liệu: {sw.Elapsed.TotalSeconds:N1} s · {files.Count} tệp HMED ({string.Join(", ", files.Select(f => f.Patients.Count.ToString("N0")))} bệnh nhân)");
            sw.Restart();
            env.SaveHiv(table);
            env.SaveHmed(files);
            table = null;
            files = null;
            Console.WriteLine($"Lưu vào CSDL mã hóa: {sw.Elapsed.TotalSeconds:N1} s");
            env.SetTier("TW", null);
            env.Analysis.Progress = (_, stage) => UiProbe.Stage = "hiv:" + stage;
            env.Hmed.Progress = (_, stage) => UiProbe.Stage = "hmed:" + stage;
            env.Link.Progress = (_, stage) => UiProbe.Stage = "link:" + stage;

            string? province = null;
            for (var round = 1; round <= rounds; round++)
            {
                foreach (var reference in new[] { "", province ?? "" }.Distinct())
                {
                    env.Analysis.Forget();
                    env.Hmed.Forget();
                    env.Link.Forget();
                    Memory.Reset();
                    var p = new JsonObject { ["localProvince"] = reference };
                    JsonNode? last = null;
                    var line = UiProbe.Run(env, () =>
                    {
                        var (token, compute) = env.Link.BeginScoped("link.run", p, env.Work.CurrentTier());
                        return (token, () => last = compute());
                    }, "link.run");
                    var label = reference.Length == 0 ? "Toàn quốc" : reference;
                    Console.WriteLine($"— Lượt {round}{(round == 1 ? " (gồm dịch JIT)" : "")} · {label}: {line}");
                    if (last is { } r)
                    {
                        Console.WriteLine($"      cặp ghép {r["link"]!["pairs"]} · khớp nhiều {r["link"]!["ambiguous"]} · chưa ghép HIV {r["link"]!["unmatchedHiv"]} / HMED {r["link"]!["unmatchedHmed"]} · tỉnh chọn được {r["source"]!["provinceChoices"]!.AsArray().Count} · link.run tự đo {r["elapsedMs"]} ms");
                        province ??= r["source"]!["provinceChoices"]!.AsArray()[0]!.GetValue<string>();
                    }
                }
            }
        }
        finally
        {
            Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
            dir.Delete(recursive: true);
        }
    }
}
