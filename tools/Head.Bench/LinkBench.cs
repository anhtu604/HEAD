// Đo tốc độ màn Ghép nối và bốn sổ đối soát (bước G6, thiết kế mục 17) trên dữ liệu giả cỡ lớn. Dữ liệu lấy từ các tệp giả
// của oracle/make-synth-linkage.cjs (chạy oracle/linkage-probes.cjs trước) rồi nhân bản: mỗi bản sao đổi họ tên (thêm hai
// chữ riêng của bản sao), số giấy tờ, số BHYT, mã hồ sơ theo cùng một cách ở cả ba nguồn, nên các cặp ghép, khớp nhiều, ca tử
// vong của tệp gốc lặp lại trong từng bản sao mà không ghép chéo giữa các bản sao. Không chạy trên dữ liệu thật.
// Chạy: dotnet run -c Release --project tools/Head.Bench -- link [số bản sao] [số lượt]
using System.Diagnostics;
using System.Text;
using Head.App;
using Head.Domain.Tables;
using Head.Engine.Hmed;
using Head.Engine.Intake;
using Head.Engine.Linkage;
using Head.Export.Linkage;
using Head.Import;

internal static class LinkBench
{
    private const int Year = 2026;

    private static readonly string[] Syllables =
    [
        "An", "Bình", "Châu", "Dung", "Giang", "Hà", "Khánh", "Lâm", "Minh", "Ngân", "Phúc", "Quang", "Sơn", "Thảo", "Uyên", "Vy",
    ];

    public static void Run(string[] args)
    {
        var copies = args.Length > 0 ? int.Parse(args[0]) : 180;
        var rounds = args.Length > 1 ? int.Parse(args[1]) : 3;
        var dir = Path.Combine(FindRoot(), "oracle", "out", "linkage");
        var (hiv0, hmed0, a60, cutoff, maxVisit) = Load(dir);
        Console.WriteLine($"Tệp gốc: {hiv0.Count:N0} hồ sơ HIV INFO, {hmed0.Count:N0} bệnh nhân HMED, {a60.Count:N0} dòng Sổ A6 · {copies} bản sao · {rounds} lượt");

        var hiv = new List<HivLinkRecord>(hiv0.Count * copies);
        var hmed = new List<HmedPatient>(hmed0.Count * copies);
        var a6 = new List<A6Row>(a60.Count * copies);
        for (var j = 0; j < copies; j++)
        {
            foreach (var r in hiv0)
            {
                hiv.Add(r with
                {
                    PatientCode = Code(r.PatientCode, j), Name = Name(r.Name, j), Cccd = Digits(r.Cccd, j, 6), Cmnd = Digits(r.Cmnd, j, 5),
                    Bhyt = Digits(r.Bhyt, j, 5),
                });
            }

            foreach (var p in hmed0)
            {
                var c = p.Copy();
                c.Idx = hmed.Count;
                c.CaseCode = Code(p.CaseCode, j);
                c.Uuid = Code(p.Uuid, j);
                c.Name = Name(p.Name, j);
                c.Id = Digits(p.Id, j, p.Id.Length >= 12 ? 6 : 5);
                c.Cccd = Digits(p.Cccd, j, 6);
                c.Cmnd = Digits(p.Cmnd, j, 5);
                c.Bhyt = Digits(p.Bhyt, j, 5);
                hmed.Add(c);
            }

            foreach (var a in a60)
            {
                var c = a.Copy();
                c.Idx = a6.Count;
                c.Name = Name(a.Name, j);
                c.Cccd = Digits(a.Cccd, j, 6);
                c.Cmnd = Digits(a.Cmnd, j, 5);
                c.Bhyt = Digits(a.Bhyt, j, 5);
                a6.Add(c);
            }
        }

        Console.WriteLine($"Sau nhân bản: {hiv.Count:N0} hồ sơ HIV INFO, {hmed.Count:N0} bệnh nhân HMED, {a6.Count:N0} dòng Sổ A6");
        for (var round = 1; round <= rounds; round++)
        {
            Console.WriteLine($"— Lượt {round}");
            var total = Stopwatch.StartNew();
            var link = Time("Ghép 5 tầng", () => Linker.Link([.. hiv.Select(LinkIdentity.Of)], [.. hmed.Select(LinkIdentity.Of)], Year));
            var combined = Time("Bộ dữ liệu chung", () => CombinedSet.Build(hiv, hmed, link, cutoff, "", maxVisit));
            var deaths = Time("Đối soát tử vong", () =>
            {
                var d = DeathReconciler.Reconcile(hiv, hmed, a6, link, cutoff, maxVisit, Year);
                DeathReconciler.AddViews(d, hiv, hmed, a6);
                return d;
            });
            var comparisons = Time("So sánh từng cặp", () => LinkCheck.Comparisons(hiv, hmed, link, cutoff));
            var population = Time("Quần thể 95-95-95", () => Cascade.Population(hiv, hmed, link, deaths, cutoff, cutoff, maxVisit));
            var opc = Time("Trạng thái OPC", () => HmedAnalyzer.Analyze(hmed, cutoff, maxVisit));
            Console.WriteLine($"    Cộng phần ghép: {total.Elapsed.TotalSeconds:N2} s · {link.Pairs.Count:N0} cặp, {link.Ambiguous.Count:N0} nhóm khớp nhiều, {deaths.Cases.Count:N0} ca tử vong");
            var parallel = Time("Cả phần ghép như link.run (song song)", () => LinkBridge.Compute(hiv, hmed, a6, cutoff, "", maxVisit, cutoff, Year, true, true));
            if (parallel.Link.Pairs.Count != link.Pairs.Count || parallel.Deaths.Cases.Count != deaths.Cases.Count
                || parallel.Comparisons.Count != comparisons.Count || parallel.Combined.Count != combined.Count
                || parallel.Population!.Count != population.Count)
            {
                Console.WriteLine("    LỖI: chạy song song cho kết quả khác chạy lần lượt.");
                Environment.ExitCode = 1;
            }

            var snapshot = new LinkSnapshot(
                "bench", hiv, hmed, a6, link, combined, deaths, comparisons, population, opc, cutoff, cutoff, cutoff, "", [], 6, 3, 0, "HIVINFO_GhepNoi.xlsx");
            var result = Time("Kết quả gửi giao diện (JSON)", () => LinkBridge.RunJson(snapshot, null));
            // link.run chỉ trả số liệu tổng (danh sách theo trang ở link.rows): kết quả không lớn theo số hồ sơ.
            var size = Encoding.UTF8.GetByteCount(result.ToJsonString());
            Console.WriteLine($"    JSON {size / 1024.0:N1} KB");
            if (size > 256 * 1024)
            {
                Console.WriteLine("    LỖI: kết quả link.run vượt 256 KB.");
                Environment.ExitCode = 1;
            }
            foreach (var (list, filter) in new[] { ("compare", ""), ("compare", "risk"), ("unmatched", "hiv"), ("deaths", "verify"), ("cmnd9", "") })
            {
                var page = Time($"Trang link.rows {list}/{filter}", () => LinkBridge.RowsJson(snapshot, new LinkRowsRequest(list, filter, 5_000, 50)));
                Console.WriteLine($"    {page["total"]} dòng, trang {Encoding.UTF8.GetByteCount(page.ToJsonString()) / 1024.0:N0} KB");
            }

            foreach (var kind in LinkExportKinds.All)
            {
                var data = new LinkExportData(hiv, hmed, a6, link, comparisons, combined, deaths, cutoff, "HIVINFO_GhepNoi.xlsx", ["HMED.xlsx"], ["A6.xlsx"], true);
                var bytes = Time("Sổ " + kind, () => LinkWorkbooks.Write(kind, data));
                Console.WriteLine($"    {bytes.Length / 1024.0 / 1024.0:N1} MB");
            }

            Console.WriteLine($"    Bộ nhớ đang dùng: {GC.GetTotalMemory(false) / 1024 / 1024:N0} MB");
        }
    }

    private static (List<HivLinkRecord> Hiv, List<HmedPatient> Hmed, List<A6Row> A6, string Cutoff, string MaxVisit) Load(string dir)
    {
        var hivFile = Path.Combine(dir, "HIVINFO_GhepNoi.xlsx");
        if (!File.Exists(hivFile))
        {
            throw new FileNotFoundException("Chưa có tệp giả: chạy node oracle/linkage-probes.cjs trước.", hivFile);
        }

        var table = SpreadsheetImport.Read(File.ReadAllBytes(hivFile), "HIVINFO_GhepNoi.xlsx");
        var intake = CaseIntake.Prepare(table, new IntakeOptions(new DateOnly(2026, 12, 1), Year));
        var hiv = intake.DedupedRecords.Select(r => HivLinkRecord.Map(table.Columns, r.Raw, Year)).ToList();
        var hmedSources = Directory.GetFiles(dir, "HMED_*.xlsx").Concat(Directory.GetFiles(dir, "Ghep_*.xlsx")).Order(StringComparer.Ordinal)
            .Select(f => new HmedSource(HmedParser.Parse(SpreadsheetImport.ReadWorkbook(File.ReadAllBytes(f)), Path.GetFileName(f), Year), Path.GetFileName(f)))
            .ToList();
        var merged = HmedMerge.Merge(hmedSources, Year);
        var a6 = A6Register.Merge(Directory.GetFiles(dir, "A6_*.xlsx").Order(StringComparer.Ordinal)
            .Select(f =>
            {
                try
                {
                    return A6Register.Parse(SpreadsheetImport.ReadWorkbook(File.ReadAllBytes(f)), Year);
                }
                catch (A6ParseException)
                {
                    return [];
                }
            }));
        var maxVisit = merged.MaxVisitDate ?? "";
        return (hiv, merged.Patients, a6, maxVisit, maxVisit);
    }

    private static string Name(string name, int j) =>
        name.Length == 0 ? name : name + " " + Syllables[j % Syllables.Length] + " " + Syllables[j / Syllables.Length % Syllables.Length];

    private static string Code(string code, int j) => code.Length == 0 ? code : code + "-" + j;

    /// <summary>Đổi <paramref name="tail"/> chữ số cuối theo bản sao, giữ phần đầu (mã tỉnh, thế kỷ, năm sinh của CCCD).</summary>
    private static string Digits(string value, int j, int tail)
    {
        if (value.Length < tail || !value.All(char.IsAsciiDigit))
        {
            return value.Length == 0 || j == 0 ? value : value + "-" + j;
        }

        var mod = (int)Math.Pow(10, tail);
        var last = int.Parse(value[^tail..], System.Globalization.CultureInfo.InvariantCulture);
        return value[..^tail] + ((last + (j * 7919)) % mod).ToString(new string('0', tail), System.Globalization.CultureInfo.InvariantCulture);
    }

    private static T Time<T>(string label, Func<T> work)
    {
        var sw = Stopwatch.StartNew();
        var result = work();
        Console.WriteLine($"  {label}: {sw.Elapsed.TotalMilliseconds:N0} ms");
        return result;
    }

    private static string FindRoot()
    {
        foreach (var start in new[] { Environment.CurrentDirectory, AppContext.BaseDirectory })
        {
            for (var d = new DirectoryInfo(start); d is not null; d = d.Parent)
            {
                if (File.Exists(Path.Combine(d.FullName, "Head.slnx")))
                {
                    return d.FullName;
                }
            }
        }

        throw new DirectoryNotFoundException("Không tìm thấy thư mục gốc (Head.slnx).");
    }
}
