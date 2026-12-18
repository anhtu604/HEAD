using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Hmed;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>
/// <c>hmed.run</c> (bước H4): phân tích các tệp HMED đã nạp như tính thẳng bằng <see cref="HmedMerge"/>,
/// <see cref="HmedReporter"/> (đã khớp HEAD 1.0 ở <c>HmedParityTests</c>); ngày chốt mặc định, bộ lọc, lựa chọn bộ lọc, bản
/// đồ xã, tham số sai, không có tệp, đổi tệp, khóa phiên; kết quả không chứa định danh. Dùng tệp HMED giả của
/// <c>oracle/make-synth-hmed.cjs</c>. Bước H5: <c>hmed.exportExcel</c>, <c>hmed.exportSlides</c> dựng hai tệp từ cùng phân tích
/// (nội dung đã khớp HEAD 1.0 ở <c>HmedExportParityTests</c>), kiểm ảnh biểu đồ và chế độ xu hướng gửi kèm.
/// </summary>
public sealed class HmedBridgeTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 2, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly Today = new(2026, 12, 13);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-hmedrun-");
    private readonly SessionManager session;
    private readonly WorkBridge work;
    private readonly HmedBridge hmed;

    public HmedBridgeTests()
    {
        session = new SessionManager(dir.FullName, "2.0.0-test", kdf: Fast);
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        work = new WorkBridge(session, dir.FullName, new FixedClock(Now));
        hmed = new HmedBridge(session, new FixedClock(Now));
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

    private static string Source(string name)
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
        {
            if (File.Exists(Path.Combine(d.FullName, "Head.slnx")))
            {
                var path = Path.Combine(d.FullName, "oracle", "out", "hmed", name);
                return File.Exists(path)
                    ? path
                    : throw new InvalidOperationException($"Thiếu {path}. Chạy 'node oracle/hmed-probes.cjs' ở thư mục gốc repo trước.");
            }
        }

        throw new InvalidOperationException("Không tìm thấy thư mục gốc repo.");
    }

    private void Import(bool replace, params string[] names)
    {
        var paths = names.Select(n =>
        {
            var path = Path.Combine(dir.FullName, n);
            File.Copy(Source(n), path, overwrite: true);
            return path;
        }).ToList();
        work.EnsureCanImport(DatasetKinds.Hmed);
        work.CommitHmedImport(work.PrepareHmedImport(paths, replace, work.HmedKnownFiles()));
    }

    private JsonNode Run(JsonObject? p = null) => hmed.Begin("hmed.run", p ?? new JsonObject())()!;

    private static JsonNode? Node<T>(T value) => JsonSerializer.SerializeToNode(value, typeof(T), HmedJson.Default);

    [Fact]
    public void Run_matches_engine_and_has_no_identifiers()
    {
        Import(replace: true, "HMED_BinhDuong_T11.xlsx", "HMED_DongNai_T11.xlsx");
        var result = Run();

        // Cùng kết quả khi gộp, chuẩn bị, tính thẳng từ các tệp đã lưu.
        var merged = HmedMerge.Merge(work.LoadHmedSources(), Today.Year);
        var cutoff = merged.MaxVisitDate;
        Assert.Equal(cutoff, result["cutoff"]!.GetValue<string>());
        Assert.Equal(cutoff, result["defaultCutoff"]!.GetValue<string>());
        var prepared = HmedReporter.Prepare(merged.Patients, cutoff, Today);
        var report = HmedReporter.Compute(prepared, new HmedFilters());
        Assert.True(JsonNode.DeepEquals(Node(report), result["report"]));
        Assert.Equal(2, result["source"]!["files"]!.GetValue<int>());
        Assert.Equal(merged.Patients.Count, result["source"]!["patients"]!.GetValue<int>());
        Assert.Equal(HmedMerge.Summary(merged.Meta, merged.Patients.Count, 2), result["source"]!["summary"]!.GetValue<string>());

        // Lựa chọn bộ lọc theo bản ghi đã chuẩn bị; bản đồ của tỉnh có nhiều bệnh nhân đang quản lý nhất trong các tỉnh của cơ sở.
        Assert.True(JsonNode.DeepEquals(Node(HmedView.Options(prepared, null)), result["options"]));
        Assert.True(JsonNode.DeepEquals(Node(HmedView.Map(report, null, CommuneShapes.Default)), result["map"]));
        var map = result["map"]!;
        Assert.NotEqual("", map["shapeKey"]!.GetValue<string>());
        Assert.True(map["matched"]!.GetValue<int>() > 0);

        // Không có UUID, mã bệnh án, họ tên hay số giấy tờ của bệnh nhân nào trong kết quả.
        var text = result.ToJsonString();
        foreach (var p in merged.Patients)
        {
            if (p.Uuid.Length > 0)
            {
                Assert.DoesNotContain(p.Uuid, text, StringComparison.Ordinal);
            }

            if (p.Name.Length > 0)
            {
                Assert.DoesNotContain(JsonSerializer.Serialize(p.Name)[1..^1], text, StringComparison.Ordinal);
            }
        }
    }

    [Fact]
    public void LECH24_HmedDistinguishesExplicitEmptySelectionFromLegacyEmptyArray()
    {
        Import(replace: true, "HMED_BinhDuong_T11.xlsx");
        int Count(JsonNode? selection) => Run(new JsonObject
        {
            ["filter"] = new JsonObject { ["sexes"] = selection },
        })["report"]!["kpi"]!["total"]!.GetValue<int>();

        var all = Count(null);
        Assert.True(all > 0);
        Assert.Equal(0, Count(JsonValue.Create(false)));
        Assert.Equal(all, Count(new JsonArray()));
    }

    [Fact]
    public void Filters_cutoff_and_map_province_follow_the_request()
    {
        Import(replace: true, "HMED_BinhDuong_T11.xlsx", "HMED_HoChiMinh_T11.xlsx");
        var merged = HmedMerge.Merge(work.LoadHmedSources(), Today.Year);
        var prepared = HmedReporter.Prepare(merged.Patients, "2025-12-31", Today);
        var filters = new HmedFilters(Sexes: new HashSet<string> { "Nữ" }, ArvFrom: "2018-01-01");
        var result = Run(new JsonObject
        {
            ["cutoff"] = "2025-12-31",
            ["filter"] = new JsonObject { ["sexes"] = new JsonArray("Nữ"), ["risks"] = new JsonArray(), ["arvFrom"] = "2018-01-01", ["arvTo"] = "" },
        });
        Assert.Equal("2025-12-31", result["cutoff"]!.GetValue<string>());
        Assert.Equal(merged.MaxVisitDate, result["defaultCutoff"]!.GetValue<string>());
        Assert.True(JsonNode.DeepEquals(Node(HmedReporter.Compute(prepared, filters)), result["report"]));

        // Xã thường trú chỉ của các tỉnh đang chọn, không ghi tên tỉnh khi chọn đúng một tỉnh.
        var province = prepared.Items.GroupBy(r => r.PermProvDisplay).OrderByDescending(g => g.Count()).First().Key;
        var one = Run(new JsonObject { ["filter"] = new JsonObject { ["provinces"] = new JsonArray(province) } });
        var communes = one["options"]!["communes"]!.AsArray();
        Assert.NotEmpty(communes);
        Assert.All(communes, c =>
        {
            Assert.StartsWith(province + "|", c!["value"]!.GetValue<string>(), StringComparison.Ordinal);
            Assert.Equal("", c["hint"]!.GetValue<string>());
        });

        // Tỉnh của bản đồ: tỉnh đã chọn; khóa không có trong danh sách thì về tỉnh mặc định.
        var all = Run();
        var provinces = all["map"]!["provinces"]!.AsArray();
        Assert.True(provinces.Count > 1);
        var other = provinces.First(p => p!["key"]!.GetValue<string>() != all["map"]!["province"]!.GetValue<string>())!["key"]!.GetValue<string>();
        Assert.Equal(other, Run(new JsonObject { ["mapProvince"] = other })["map"]!["province"]!.GetValue<string>());
        Assert.Equal(all["map"]!["province"]!.GetValue<string>(), Run(new JsonObject { ["mapProvince"] = "khong co tinh nay" })["map"]!["province"]!.GetValue<string>());
    }

    [Fact]
    public void Errors_no_files_new_files_and_lock()
    {
        var none = Assert.Throws<BridgeException>(() => Run());
        Assert.Equal("hmed.noData", none.Code);

        Import(replace: true, "HMED_LongAn_T09.xlsx");
        foreach (var bad in new JsonObject[]
        {
            new() { ["cutoff"] = "2026-13-01" },
            new() { ["cutoff"] = 20261201 },
            new() { ["filter"] = new JsonObject { ["arvFrom"] = "31/12/2020" } },
            new() { ["filter"] = new JsonObject { ["sexes"] = new JsonArray(1) } },
        })
        {
            Assert.Equal("hmed.invalid", Assert.Throws<BridgeException>(() => Run(bad)).Code);
        }

        var first = Run()["source"]!["patients"]!.GetValue<int>();
        Import(replace: false, "HMED_DongNai_T11.xlsx");
        var second = Run()["source"]!;
        Assert.Equal(2, second["files"]!.GetValue<int>());
        Assert.True(second["patients"]!.GetValue<int>() > first);

        Assert.Equal("unknown_method", Assert.Throws<BridgeException>(() => hmed.Begin("hmed.nope", null)).Code);
        session.Lock(LockReason.Manual);
        Assert.Throws<BridgeException>(() => Run());
    }

    /// <summary>PNG nhỏ đủ chữ ký (C# chỉ nhúng nguyên byte, không giải mã ảnh).</summary>
    private static readonly string Png = Convert.ToBase64String([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 1, 2, 3]);

    private static Dictionary<string, string> Unzip(byte[] bytes)
    {
        using var zip = new ZipArchive(new MemoryStream(bytes), ZipArchiveMode.Read);
        return zip.Entries.Where(e => !e.FullName.EndsWith('/')).ToDictionary(
            e => e.FullName,
            e =>
            {
                using var r = new StreamReader(e.Open(), Encoding.UTF8);
                return e.FullName.EndsWith(".png", StringComparison.Ordinal) ? "png" : r.ReadToEnd();
            });
    }

    private static string Sheets(Dictionary<string, string> book) =>
        string.Concat(book.Where(p => p.Key.StartsWith("xl/worksheets/sheet", StringComparison.Ordinal)).OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => p.Value));

    [Fact]
    public void Exports_build_summary_workbook_and_slides()
    {
        Import(replace: true, "HMED_LongAn_T09.xlsx");
        var cutoff = Run()["cutoff"]!.GetValue<string>();
        var day = cutoff.Replace("-", "", StringComparison.Ordinal);
        JsonObject Request(string? mode) => new()
        {
            ["trendMode"] = mode,
            ["images"] = new JsonObject
            {
                ["status"] = new JsonObject { ["png"] = Png, ["ratio"] = 0.4 },
                ["trend"] = new JsonObject { ["png"] = Png, ["ratio"] = 0.5 },
            },
        };

        var excel = hmed.BeginExport("hmed.exportExcel", Request("quarter"), tier: null)();
        Assert.Equal("hmedSummary", excel.Kind);
        Assert.Equal($"Tong_hop_HMED_{day}.xlsx", excel.FileName);
        Assert.Equal(8, excel.Sheets);
        var book = Unzip(excel.Bytes);
        Assert.Equal(2, book.Keys.Count(k => k.StartsWith("xl/media/", StringComparison.Ordinal)));
        Assert.Contains("xl/drawings/drawing1.xml", book.Keys);
        Assert.Contains("Toàn bộ dữ liệu HMED", Sheets(book), StringComparison.Ordinal);


        var slides = hmed.BeginExport("hmed.exportSlides", Request(null), tier: null)();
        Assert.Equal("hmedSlides", slides.Kind);
        Assert.Equal($"Trinh_chieu_HMED_{day}.pptx", slides.FileName);
        var deck = Unzip(slides.Bytes);
        // Bìa, KPI, hai trang ảnh, trang cuối.
        Assert.Equal(5, slides.Sheets);
        Assert.Equal(5, deck.Keys.Count(k => k.StartsWith("ppt/slides/slide", StringComparison.Ordinal) && k.EndsWith(".xml", StringComparison.Ordinal)));
        Assert.Equal(2, deck.Keys.Count(k => k.StartsWith("ppt/media/", StringComparison.Ordinal)));
        Assert.Contains("Calibri Light", deck["ppt/theme/theme1.xml"], StringComparison.Ordinal);

        // Như HEAD 1.0, chế độ xu hướng chỉ đổi phụ đề trang ảnh xu hướng (sổ Excel giữ nguyên).
        var yearly = Unzip(hmed.BeginExport("hmed.exportSlides", Request("year"), tier: null)().Bytes);
        var trend = deck.Keys.Where(k => k.StartsWith("ppt/slides/slide", StringComparison.Ordinal) && k.EndsWith(".xml", StringComparison.Ordinal))
            .Where(k => deck[k] != yearly[k]).ToList();
        Assert.Equal(["ppt/slides/slide3.xml"], trend);
    }

    [Fact]
    public void Exports_reject_bad_pictures_trend_mode_and_method()
    {
        Import(replace: true, "HMED_LongAn_T09.xlsx");
        var notPng = Convert.ToBase64String("not a png file"u8.ToArray());
        foreach (var bad in new JsonObject[]
        {
            new() { ["trendMode"] = "month" },
            new() { ["trendMode"] = 1 },
            new() { ["images"] = new JsonArray() },
            new() { ["images"] = new JsonObject { ["cover"] = new JsonObject { ["png"] = Png, ["ratio"] = 0.5 } } },
            new() { ["images"] = new JsonObject { ["map"] = new JsonObject { ["png"] = Png, ["ratio"] = 0 } } },
            new() { ["images"] = new JsonObject { ["map"] = new JsonObject { ["png"] = Png } } },
            new() { ["images"] = new JsonObject { ["map"] = new JsonObject { ["png"] = "@@@", ["ratio"] = 0.5 } } },
            new() { ["images"] = new JsonObject { ["map"] = new JsonObject { ["png"] = notPng, ["ratio"] = 0.5 } } },
        })
        {
            var ex = Assert.Throws<BridgeException>(() => hmed.BeginExport("hmed.exportSlides", bad, tier: null));
            Assert.Equal("hmed.invalid", ex.Code);
        }

        Assert.Equal("unknown_method", Assert.Throws<BridgeException>(() => hmed.BeginExport("hmed.run", null, tier: null)).Code);
    }

    // Chỉ báo khi mở dữ liệu (15/12/2026): gộp lại thì báo merge rồi compute, dùng lại kết quả gộp thì không báo.
    [Fact]
    public void Progress_reports_merge_only_when_merging()
    {
        Import(replace: true, "HMED_LongAn_T09.xlsx");
        var stages = new List<string>();
        hmed.Progress = (job, stage) =>
        {
            Assert.Equal("hmed", job);
            stages.Add(stage);
        };
        Run();
        Assert.Equal(["merge", "compute"], stages);
        stages.Clear();
        Run();
        Assert.Empty(stages);
    }
}
