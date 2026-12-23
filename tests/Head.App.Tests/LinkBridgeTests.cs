using System.IO.Compression;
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
/// Màn Ghép nối HMED và Tử vong A6 (bước G4): nạp tệp HIV INFO, HMED, Sổ A6 giả của <c>oracle/make-synth-linkage.cjs</c> qua
/// <see cref="WorkBridge"/> như người dùng, rồi so <c>link.run</c>, <c>link.cascade</c> với kết quả HEAD 1.0 của từng lượt
/// trong <c>oracle/out/linkage.oracle.json</c> (cặp ghép, so sánh song song, bộ dữ liệu chung, đối soát tử vong, chuỗi
/// 95-95-95 theo bộ lọc), và bốn sổ đối soát của <c>link.export</c> (bước G5) với tệp HEAD 1.0 ghi ra. Thêm: tệp Sổ A6 lỗi bị
/// từ chối khi nạp kèm lý do của HEAD 1.0, tuyến kiểm tra ở C#, thiếu nguồn, tham số sai, khóa phiên.
/// </summary>
public sealed partial class LinkBridgeTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);

    // Đồng hồ của oracle: 01/12/2026 15:30 giờ Việt Nam.
    private static readonly DateTimeOffset Now = new(2026, 12, 1, 8, 30, 0, TimeSpan.Zero);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-link-");
    private readonly SessionManager session;
    private readonly WorkBridge work;
    private readonly AnalysisBridge analysis;
    private readonly HmedBridge hmed;
    private readonly LinkBridge link;
    private readonly CatalogProvince province = AreaCatalog.Default.FindProvince("79")!;

    public LinkBridgeTests()
    {
        session = new SessionManager(dir.FullName, "2.0.0-test", kdf: Fast);
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        var clock = new FixedClock(Now);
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

    private static readonly Lazy<JsonNode> Oracle = new(() =>
    {
        var path = Path.Combine(RepoRoot(), "oracle", "out", "linkage.oracle.json");
        return File.Exists(path)
            ? JsonNode.Parse(File.ReadAllText(path))!
            : throw new InvalidOperationException($"Thiếu {path}. Chạy 'node oracle/linkage-probes.cjs' ở thư mục gốc repo trước.");
    });

    /// <summary>Chép tệp giả vào thư mục thử; ngày sửa tệp là 01/12/2026 giờ Việt Nam (ngày xuất của oracle).</summary>
    private string Copy(string name)
    {
        var path = Path.Combine(dir.FullName, name);
        File.Copy(Path.Combine(RepoRoot(), "oracle", "out", "linkage", name), path, overwrite: true);
        File.SetLastWriteTimeUtc(path, new DateTime(2026, 11, 30, 20, 0, 0, DateTimeKind.Utc));
        return path;
    }

    private void ImportHiv() => work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, Copy("HIVINFO_GhepNoi.xlsx")));

    private void ImportHmed()
    {
        var names = Oracle.Value["hmed"]!["files"]!.AsArray().Select(f => f is JsonObject o ? o["name"]!.GetValue<string>() : f!.GetValue<string>()).ToList();
        work.CommitHmedImport(work.PrepareHmedImport([.. names.Select(Copy)], true, work.HmedKnownFiles()));
    }

    private JsonObject ImportA6(bool replace, params string[] names)
    {
        work.EnsureA6Tier();
        return work.CommitHmedImport(work.PrepareA6Import([.. names.Select(Copy)], replace, work.KnownFiles(DatasetKinds.A6)));
    }

    private void SetTier(string id)
    {
        var area = new JsonObject { ["provinceCode"] = province.Code };
        if (id == "XA")
        {
            area["communeCode"] = province.Communes[0].Code;
        }

        work.Invoke("tier.set", id is "XA" or "TINH" ? new JsonObject { ["id"] = id, ["area"] = area } : new JsonObject { ["id"] = id });
    }

    private JsonNode Call(string method, JsonObject? p = null) => link.Begin(method, p ?? new JsonObject(), work.CurrentTier())()!;

    /// <summary>Mọi dòng của một danh sách qua <c>link.rows</c>, từng trang 200 dòng; kiểm tổng và vị trí của mỗi trang.</summary>
    private JsonArray AllRows(string list, string filter, JsonObject p)
    {
        var all = new JsonArray();
        int? total = null;
        do
        {
            var q = (JsonObject)p.DeepClone();
            q["list"] = list;
            q["filter"] = filter;
            q["offset"] = all.Count;
            q["limit"] = 200;
            var page = Call("link.rows", q);
            Assert.Equal(all.Count, page["offset"]!.GetValue<int>());
            total ??= page["total"]!.GetValue<int>();
            Assert.Equal(total, page["total"]!.GetValue<int>());
            var rows = page["rows"]!.AsArray();
            Assert.True(rows.Count == Math.Min(200, total.Value - all.Count), $"{list}/{filter}: trang {rows.Count} dòng");
            foreach (var row in rows)
            {
                all.Add(row!.DeepClone());
            }
        }
        while (all.Count < total);
        return all;
    }

    /// <summary>Số đếm trong <c>link.run</c> bằng tổng dòng của <c>link.rows</c> với cùng danh sách, bộ lọc.</summary>
    private void CountsMatchRows(JsonNode r, JsonObject p, string what)
    {
        var counts = r["counts"]!;
        int Total(string list, string filter = "")
        {
            var q = (JsonObject)p.DeepClone();
            q["list"] = list;
            q["filter"] = filter;
            q["limit"] = 1;
            return Call("link.rows", q)["total"]!.GetValue<int>();
        }

        Assert.Equal(counts["pairs"]!.GetValue<int>(), Total("compare"));
        foreach (var (key, value) in counts["warnings"]!.AsObject())
        {
            Assert.True(value!.GetValue<int>() == Total("compare", key), $"{what} cảnh báo {key}");
        }

        for (var t = 1; t <= 5; t++)
        {
            Assert.Equal(r["tiers"]![t - 1]!["count"]!.GetValue<int>(), Total("compare", "tier" + t));
        }

        Assert.Equal(counts["cmnd9"]!.GetValue<int>(), Total("cmnd9"));
        Assert.Equal(counts["mismatch"]!.GetValue<int>(), Total("mismatch"));
        Assert.Equal(counts["identities"]!.GetValue<int>(), Total("identities"));
        foreach (var (key, value) in counts["unmatched"]!.AsObject())
        {
            Assert.True(value!.GetValue<int>() == Total("unmatched", key), $"{what} chưa ghép được {key}");
        }

        Assert.Equal(counts["opcDeaths"]!["discrepancies"]!.GetValue<int>(), Total("opcDeaths"));
        foreach (var (key, value) in counts["deathScopes"]!.AsObject())
        {
            Assert.True(value!.GetValue<int>() == Total("deaths", key), $"{what} phạm vi tử vong {key}");
        }
    }

    private ExportFile Export(string kind, JsonObject? p = null)
    {
        var q = p is null ? new JsonObject() : (JsonObject)p.DeepClone();
        q["kind"] = kind;
        return link.BeginExport("link.export", q, work.CurrentTier())();
    }

    /// <summary>Các phần của gói zip theo thứ tự thư mục trung tâm, so với phần HEAD 1.0 ghi ra.</summary>
    private static void SameParts(JsonNode expected, byte[] xlsx, string what)
    {
        using var zip = new ZipArchive(new MemoryStream(xlsx), ZipArchiveMode.Read);
        var mine = zip.Entries.Select(e =>
        {
            using var r = new StreamReader(e.Open(), Encoding.UTF8);
            return (Path: e.FullName, Content: r.ReadToEnd());
        }).ToList();
        var theirs = expected.AsArray().Select(x => (Path: x!["path"]!.GetValue<string>(), Content: x["content"]!.GetValue<string>())).ToList();
        Assert.Equal(theirs.Select(x => x.Path), mine.Select(x => x.Path));
        foreach (var (m, t) in mine.Zip(theirs))
        {
            Assert.True(m.Content == t.Content, $"{what} · {m.Path} khác tệp HEAD 1.0");
        }
    }

    private static JsonNode? Clean(JsonNode? node, params string[] drop)
    {
        var copy = node?.DeepClone();
        void Walk(JsonNode? n)
        {
            switch (n)
            {
                case JsonObject o:
                    foreach (var k in drop)
                    {
                        o.Remove(k);
                    }

                    foreach (var (_, v) in o)
                    {
                        Walk(v);
                    }

                    break;
                case JsonArray a:
                    foreach (var v in a)
                    {
                        Walk(v);
                    }

                    break;
            }
        }

        Walk(copy);
        return copy is null ? null : JsonNode.Parse(copy.ToJsonString());
    }

    private static void Same(JsonNode? expected, JsonNode? actual, string what) =>
        Assert.True(JsonNode.DeepEquals(expected, actual), $"{what}: HEAD 1.0 {Short(expected)} ≠ C# {Short(actual)}");

    private static string Short(JsonNode? n) => n?.ToJsonString() is { } s && s.Length > 400 ? s[..400] + "…" : n?.ToJsonString() ?? "null";

    [Fact]
    public void Runs_match_head10_through_the_app()
    {
        SetTier("XA");
        ImportHiv();
        ImportHmed();
        string? a6Set = null;
        var checkedRuns = 0;
        foreach (var run in Oracle.Value["runs"]!.AsArray())
        {
            var name = run!["name"]!.GetValue<string>();
            var job = run["job"]!;
            var tier = job["tier"]!.GetValue<string>();
            var files = job["a6Files"]!.AsArray().Select(f => f!.GetValue<string>()).ToArray();
            SetTier("XA");
            if (run["error"] is { } error)
            {
                // HEAD 2.0 đọc Sổ A6 khi nạp: tệp không có tiêu đề bị từ chối, lý do như lỗi của HEAD 1.0.
                var bad = files[^1];
                var reply = ImportA6(false, bad);
                Assert.Empty(reply["accepted"]!.AsArray());
                var reason = reply["rejected"]!.AsArray().Single()!["reason"]!.GetValue<string>();
                Assert.EndsWith(": " + reason, error.GetValue<string>(), StringComparison.Ordinal);
                continue;
            }

            if (tier == "XA" && string.Join(",", files) != a6Set)
            {
                if (files.Length == 0)
                {
                    work.Invoke("data.removeAll", new JsonObject { ["kind"] = DatasetKinds.A6 });
                }
                else
                {
                    ImportA6(true, files);
                }

                a6Set = string.Join(",", files);
            }

            SetTier(tier);
            var p = new JsonObject
            {
                ["cutoff"] = job["cutoff"]!.GetValue<string>(),
                ["localProvince"] = job["localProvince"]!.GetValue<string>(),
                ["dataCutoff"] = job["dataCutoff"]!.GetValue<string>(),
            };
            var r = Call("link.run", (JsonObject)p.DeepClone());
            var expected = run["result"]!;

            Assert.Equal(tier == "XA", r["tier"]!["a6"]!.GetValue<bool>());
            Assert.Equal(tier == "TINH", r["tier"]!["cascade"]!.GetValue<bool>());
            Assert.Equal(job["cutoff"]!.GetValue<string>(), r["cutoff"]!.GetValue<string>());
            Assert.Equal(job["dataCutoff"]!.GetValue<string>(), r["dataCutoff"]!.GetValue<string>());
            Assert.Equal(tier == "XA" ? run["a6Rows"]!.AsArray().Count : 0, r["source"]!["a6Rows"]!.GetValue<int>());

            var l = expected["link"]!;
            Assert.Equal(l["pairs"]!.AsArray().Count, r["link"]!["pairs"]!.GetValue<int>());
            Assert.Equal(l["ambiguous"]!.AsArray().Count, r["link"]!["ambiguous"]!.GetValue<int>());
            Assert.Equal(l["unmatchedHiv"]!.AsArray().Count, r["link"]!["unmatchedHiv"]!.GetValue<int>());
            Assert.Equal(l["unmatchedHmed"]!.AsArray().Count, r["link"]!["unmatchedHmed"]!.GetValue<int>());

            // So sánh song song: mỗi cặp với các trường và kết quả đối soát của HEAD 1.0.
            var comparisons = expected["comparisons"]!.AsArray().Select(c => (JsonNode?)new JsonObject
            {
                ["hivIdx"] = c!["hivIdx"]!.DeepClone(),
                ["hmedIdx"] = c["hmedIdx"]!.DeepClone(),
                ["tier"] = c["tier"]!.DeepClone(),
                ["left"] = c["left"]!.DeepClone(),
                ["right"] = c["right"]!.DeepClone(),
                ["cmnd9"] = c["cmnd9"]!.DeepClone(),
                ["flags"] = c["check"]!["flags"]!.DeepClone(),
                ["statusFlags"] = c["check"]!["statusFlags"]!.DeepClone(),
                ["hivStatus"] = c["check"]!["hivStatus"]!.DeepClone(),
                ["hivTreatment"] = c["check"]!["hivTreatment"]!.DeepClone(),
                ["hmedStatus"] = c["check"]!["hmedStatus"]!.DeepClone(),
            }).ToArray();
            Same(Clean(new JsonArray(comparisons)), Clean(AllRows("compare", "", p), "hivCode", "hmedCode", "name"), name + " so sánh song song");

            // Bộ dữ liệu chung: gộp theo nguồn hồ sơ, trạng thái, phạm vi như bảng của tab Ghép nối.
            var groups = new List<JsonObject>();
            foreach (var c in expected["combinedSummary"]!["counts"]!.AsArray())
            {
                var g = groups.FirstOrDefault(x => x["nhom"]!.GetValue<string>() == c!["nhom"]!.GetValue<string>()
                    && x["subGroup"]!.GetValue<string>() == c["subGroup"]!.GetValue<string>()
                    && x["jurisdiction"]!.GetValue<string>() == c["jurisdiction"]!.GetValue<string>());
                if (g is null)
                {
                    groups.Add(new JsonObject
                    {
                        ["nhom"] = c!["nhom"]!.DeepClone(),
                        ["subGroup"] = c["subGroup"]!.DeepClone(),
                        ["jurisdiction"] = c["jurisdiction"]!.DeepClone(),
                        ["count"] = c["count"]!.GetValue<int>(),
                    });
                }
                else
                {
                    g["count"] = g["count"]!.GetValue<int>() + c!["count"]!.GetValue<int>();
                }
            }

            Same(Clean(new JsonArray([.. groups])), Clean(r["combined"]!["groups"]), name + " bộ dữ liệu chung");
            Same(Clean(expected["combinedSummary"]!["treatmentConnection"]), Clean(r["combined"]!["connection"]), name + " kết nối điều trị");
            var unmatched = expected["combined"]!.AsArray().Count(c => c!["hivIdx"] is null || c["hmedIdx"] is null);
            Assert.Equal(unmatched, r["counts"]!["unmatched"]![""]!.GetValue<int>());

            // Đối soát tử vong (kèm nhóm Mã VN, nhân khẩu như bộ xử lý nền của HEAD 1.0): phần tổng trong link.run, danh sách ca
            // theo trang ở link.rows.
            var deaths = r["deaths"]!.DeepClone().AsObject();
            Assert.Null(deaths["cases"]);
            deaths["cases"] = AllRows("deaths", "", p);
            Same(Clean(expected["a6Summary"], "compareDays"), Clean(deaths, "hivCode", "hmedCode", "name"), name + " đối soát tử vong");
            CountsMatchRows(r, p, name);
            Assert.Null(r["comparisons"]);
            Assert.Null(r["unmatched"]);

            if (tier == "TINH")
            {
                foreach (var c in run["cascades"]!.AsArray())
                {
                    var q = (JsonObject)p.DeepClone();
                    q["filters"] = c!["filters"]!.DeepClone();
                    q["estimate"] = c["estimate"]!.DeepClone();
                    var cascade = Call("link.cascade", q);
                    Same(Clean(c["result"]), Clean(cascade["result"]), $"{name} 95-95-95 {c["name"]}");
                }
            }
            else
            {
                Assert.Equal("link.forbidden", Assert.Throws<BridgeException>(() => Call("link.cascade", p)).Code);
            }

            checkedRuns++;
        }

        Assert.Equal(8, checkedRuns);
    }

    [Fact]
    public void Exports_match_head10_through_the_app()
    {
        SetTier("XA");
        ImportHiv();
        ImportHmed();
        var compared = 0;
        foreach (var run in Oracle.Value["runs"]!.AsArray())
        {
            if (run!["exports"] is not JsonObject exports)
            {
                continue;
            }

            var name = run["name"]!.GetValue<string>();
            var job = run["job"]!;
            var tier = job["tier"]!.GetValue<string>();
            if (tier == "XA")
            {
                SetTier("XA");
                ImportA6(true, [.. job["a6Files"]!.AsArray().Select(f => f!.GetValue<string>())]);
            }

            SetTier(tier);
            var p = new JsonObject
            {
                ["cutoff"] = job["cutoff"]!.GetValue<string>(),
                ["localProvince"] = job["localProvince"]!.GetValue<string>(),
                ["dataCutoff"] = job["dataCutoff"]!.GetValue<string>(),
            };
            foreach (var (kind, parts) in exports)
            {
                if (kind == "deathsError")
                {
                    var ex = Assert.Throws<BridgeException>(() => Export("deaths", p));
                    Assert.Equal("link.forbidden", ex.Code);
                    Assert.Equal(parts!.GetValue<string>(), ex.Message);
                    continue;
                }

                var file = Export(kind, p);
                SameParts(parts!, file.Bytes, $"{name} · {kind}");
                Assert.EndsWith("_2026-12-01.xlsx", file.FileName, StringComparison.Ordinal);
                Assert.Equal("link-" + kind, file.Kind);
                compared++;
            }
        }

        Assert.Equal(7, compared);
    }

    [Fact]
    public void Exports_are_checked_in_csharp()
    {
        SetTier("XA");
        ImportHiv();
        Assert.Equal("link.noSource", Assert.Throws<BridgeException>(() => Export("combined")).Code);
        ImportHmed();

        // Tuyến xã chưa có Sổ A6: không có ca tử vong A6 để xuất; các sổ khác vẫn xuất được.
        Assert.Equal("link.noA6Deaths", Assert.Throws<BridgeException>(() => Export("deaths")).Code);
        Assert.Equal("HEAD_Bo_du_lieu_chung_2026-12-01.xlsx", Export("combined").FileName);

        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Export("all")).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Export("warnings", new JsonObject { ["cutoff"] = "31/12/2025" })).Code);
        Assert.Equal("unknown_method", Assert.Throws<BridgeException>(() =>
            link.BeginExport("link.run", new JsonObject { ["kind"] = "combined" }, work.CurrentTier())).Code);

        SetTier("TINH");
        Assert.Equal("link.forbidden", Assert.Throws<BridgeException>(() => Export("deaths")).Code);

        // Trung ương ghép nối được (D02) nhưng Sổ A6 vẫn chỉ ở tuyến xã; tuyến Viện vẫn không có màn Ghép nối.
        SetTier("TW");
        Assert.Equal("link.forbidden", Assert.Throws<BridgeException>(() => Export("deaths")).Code);
        Assert.Equal("HEAD_Bo_du_lieu_chung_2026-12-01.xlsx", Export("combined").FileName);
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = Head.Engine.Tiers.TierRegistry.Institutes[0].Id } });
        var forbidden = Assert.Throws<BridgeException>(() => Export("combined"));
        Assert.Equal("link.forbidden", forbidden.Code);
        Assert.Equal("Ghép nối chỉ dùng ở tuyến xã, tuyến tỉnh và tuyến Trung ương.", forbidden.Message);

        SetTier("TINH");
        session.Lock(LockReason.Manual);
        Assert.Equal("locked", Assert.Throws<BridgeException>(() => Export("combined")).Code);
    }

    [Fact]
    public void Tier_and_sources_are_checked_in_csharp()
    {
        SetTier("TINH");
        Assert.Equal("analysis.noData", Assert.Throws<BridgeException>(() => Call("link.run")).Code);
        ImportHiv();
        Assert.Equal("link.noSource", Assert.Throws<BridgeException>(() => Call("link.run")).Code);

        // Sổ A6 chỉ nạp được ở tuyến xã; ở tuyến xã có Sổ A6 là đủ để ghép.
        Assert.Equal("data.forbidden", Assert.Throws<BridgeException>(() => work.EnsureA6Tier()).Code);
        SetTier("XA");
        var reply = ImportA6(true, "A6_Xa_mau_so.xlsx");
        var saved = reply["accepted"]!.AsArray().Single()!;
        Assert.Equal(DatasetKinds.A6, saved["kind"]!.GetValue<string>());
        Assert.NotEqual("", saved["a6"]!["maxDeathDate"]!.GetValue<string>());
        var xa = Call("link.run");
        Assert.True(xa["tier"]!["a6"]!.GetValue<bool>());
        Assert.False(xa["tier"]!["cascade"]!.GetValue<bool>());
        Assert.True(xa["source"]!["a6Rows"]!.GetValue<int>() > 0);
        Assert.Null(xa["opc"]);
        Assert.Equal(0, xa["link"]!["pairs"]!.GetValue<int>());

        // Tệp trùng bị bỏ qua.
        var again = ImportA6(false, "A6_Xa_mau_so.xlsx");
        Assert.Single(again["skipped"]!.AsArray());

        // Tuyến tỉnh không dùng Sổ A6 đã nạp: vẫn thiếu nguồn.
        SetTier("TINH");
        Assert.Equal("link.noSource", Assert.Throws<BridgeException>(() => Call("link.run")).Code);
        ImportHmed();
        var tinh = Call("link.run");
        Assert.Equal(0, tinh["source"]!["a6Rows"]!.GetValue<int>());

        // Ngày chốt mặc định: ngày khám mới nhất của các tệp HMED (HEAD 1.0), không phải ngày chốt của HIV INFO.
        var maxVisit = Oracle.Value["hmed"]!["maxVisitDate"]!.GetValue<string>();
        Assert.Equal(maxVisit, tinh["defaultCutoff"]!.GetValue<string>());
        Assert.Equal(maxVisit, tinh["cutoff"]!.GetValue<string>());
        Assert.NotEqual(maxVisit, tinh["dataCutoff"]!.GetValue<string>());
        Assert.True(tinh["opc"]!["total"]!.GetValue<int>() > 0);

        // Tuyến Viện không có màn Ghép nối (tuyến Trung ương có từ 2.0.3, xem Trung_uong_*).
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = Head.Engine.Tiers.TierRegistry.Institutes[0].Id } });
        Assert.Equal("link.forbidden", Assert.Throws<BridgeException>(() => Call("link.run")).Code);
        Assert.Equal("link.forbidden", Assert.Throws<BridgeException>(() => Call("link.rows", new JsonObject { ["list"] = "compare" })).Code);
    }

    [Fact]
    public void Bad_params_unknown_methods_and_lock_are_refused()
    {
        SetTier("TINH");
        ImportHiv();
        ImportHmed();
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Call("link.run", new JsonObject { ["cutoff"] = "31/12/2025" })).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Call("link.run", new JsonObject { ["localProvince"] = 3 })).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() =>
            Call("link.cascade", new JsonObject { ["filters"] = new JsonObject { ["residence"] = "x" } })).Code);
        Assert.Equal("unknown_method", Assert.Throws<BridgeException>(() => Call("link.export")).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Call("link.rows", new JsonObject { ["list"] = "all" })).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Call("link.rows", new JsonObject { ["list"] = "compare", ["filter"] = "tier6" })).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Call("link.rows", new JsonObject { ["list"] = "deaths", ["filter"] = "TH7" })).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Call("link.rows", new JsonObject { ["list"] = "mismatch", ["filter"] = "x" })).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Call("link.rows", new JsonObject { ["list"] = "compare", ["limit"] = 201 })).Code);
        Assert.Equal("link.invalid", Assert.Throws<BridgeException>(() => Call("link.rows", new JsonObject { ["list"] = "compare", ["offset"] = -1 })).Code);
        var past = Call("link.rows", new JsonObject { ["list"] = "compare", ["offset"] = 1_000_000 });
        Assert.Empty(past["rows"]!.AsArray());
        Assert.True(past["total"]!.GetValue<int>() > 0);

        var first = Call("link.run");
        var cascade = Call("link.cascade", new JsonObject { ["filters"] = new JsonObject { ["residence"] = "permanent" }, ["estimate"] = "1500" });
        Assert.Equal(1500, cascade["result"]!["estimate"]!.GetValue<double>());
        Assert.NotEmpty(cascade["options"]!["provinces"]!.AsArray());

        // Đổi ngày chốt: tính lại; ngày chốt mặc định là ngày khám mới nhất của HMED.
        Assert.Equal(first["defaultCutoff"]!.GetValue<string>(), first["cutoff"]!.GetValue<string>());
        var other = Call("link.run", new JsonObject { ["cutoff"] = "2025-12-31" });
        Assert.Equal("2025-12-31", other["cutoff"]!.GetValue<string>());

        session.Lock(LockReason.Manual);
        Assert.Equal("locked", Assert.Throws<BridgeException>(() => Call("link.run")).Code);
    }

    // Chỉ báo khi mở dữ liệu (15/12/2026): link.run báo các bước thật sự chạy, mỗi bước một lần; link.rows không báo.
    [Fact]
    public void Progress_reports_link_stages()
    {
        SetTier("XA");
        ImportHiv();
        ImportHmed();
        var stages = new List<string>();
        link.Progress = (job, stage) =>
        {
            Assert.Equal("link", job);
            stages.Add(stage);
        };
        Call("link.run");
        Assert.Equal(["hiv", "hmed", "link"], stages);

        stages.Clear();
        Call("link.run");
        Assert.Empty(stages);
    }

    [Fact]
    public void Lech22_LinkExport_ExcludesSummarySheets_MarksIdentified_And_StillBlocksInstitute()
    {
        // LECH-22: mở định danh cho TW ở màn Chất lượng/Vấn đề. Từ 2.0.3 (D02) Ghép nối HMED mở cho TW; Sổ A6 vẫn chỉ ở XA.
        SetTier("XA");
        ImportHiv();
        ImportHmed();
        ImportA6(true, "A6_Xa_gon.xlsx");

        // Đếm dòng của link-combined, link-deaths, link-reconciliation phải loại trừ sheet "Ghi chu" và "Tong_hop_trang_thai".
        var combined = Export("combined");
        Assert.True(combined.Identified);
        Assert.Equal("XA", combined.TierId);
        Assert.Equal("Tuyến xã", combined.TierLabel);
        Assert.True(combined.Rows > 0);
        Assert.Equal(DataSheetRows(combined.Bytes, skipFirstSheet: true), combined.Rows);
        Assert.True(combined.Rows < DataSheetRows(combined.Bytes, skipFirstSheet: false));

        var deaths = Export("deaths");
        Assert.True(deaths.Identified);
        Assert.Equal(DataSheetRows(deaths.Bytes, skipFirstSheet: true), deaths.Rows);
        Assert.True(deaths.Rows < DataSheetRows(deaths.Bytes, skipFirstSheet: false));

        var recon = Export("reconciliation");
        Assert.True(recon.Identified);
        Assert.Equal(DataSheetRows(recon.Bytes, skipFirstSheet: true), recon.Rows);
        Assert.True(recon.Rows < DataSheetRows(recon.Bytes, skipFirstSheet: false));

        // Ghi nhật ký xuất định danh đúng 1 dòng cho mỗi lần xuất link.export.
        var exportFolder = Directory.CreateDirectory(Path.Combine(dir.FullName, "xuat-link")).FullName;
        var saved = ExportTarget.Write(exportFolder, combined.FileName, combined.Bytes);
        analysis.Exported(combined, exportFolder, saved);
        var audit = Assert.Single(session.Database.Audit.RecentByKind(AuditKinds.IdentifiedExport));
        Assert.Contains("\"tier\":\"XA\"", audit.Detail);
        Assert.Contains("\"type\":\"link-combined\"", audit.Detail);
        Assert.Contains($"\"rows\":{combined.Rows}", audit.Detail);
        Assert.DoesNotContain("xuat-link", audit.Detail);

        // VIEN vẫn bị từ chối mọi thao tác ghép nối.
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        Assert.Equal("link.forbidden", Assert.Throws<BridgeException>(() => Call("link.run")).Code);
        Assert.Equal("link.forbidden", Assert.Throws<BridgeException>(() => Export("combined")).Code);
    }

    private static JsonObject Job(string localProvince) => new()
    {
        ["cutoff"] = Oracle.Value["hmed"]!["maxVisitDate"]!.GetValue<string>(),
        ["localProvince"] = localProvince,
    };

    /// <summary>Phần của <c>link.run</c> không phụ thuộc tuyến: so tuyến Trung ương với tuyến tỉnh cùng tỉnh tham chiếu.</summary>
    private static string Body(JsonNode r)
    {
        var o = (JsonObject)r.DeepClone();
        foreach (var k in new[] { "tier", "elapsedMs", "source" })
        {
            o.Remove(k);
        }

        return o.ToJsonString();
    }

    /// <summary>Bước 3B: có kết quả ghép với HMED thì báo cáo NĐ30 giữ nguồn đó dù đã nạp TT05; gỡ tệp HMED thì thôi dùng.</summary>
    [Fact]
    public void Nd30_prefers_the_linked_result_over_tt05()
    {
        work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        ImportHiv();
        ImportHmed();
        var quarterly = Path.Combine(dir.FullName, "tt05.xlsx");
        File.Copy(Path.Combine(RepoRoot(), "oracle", "out", "tt05", "indicators", "toan-quoc-1.xlsx"), quarterly);
        work.CommitHmedImport(work.PrepareTt05Import([quarterly], true, work.KnownFiles(DatasetKinds.Tt05), true));
        var tt05 = new Tt05Bridge(session, analysis: analysis, hmed: hmed) { Linked = link.Linked };
        analysis.Cascade95 = tt05.PrepareNd30;
        string Word()
        {
            var bytes = analysis.BeginExport("analysis.exportNd30", new JsonObject { ["format"] = "docx", ["cutoff"] = "2026-11-30" }, work.CurrentTier())().Bytes;
            using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(bytes));
            using var reader = new StreamReader(zip.GetEntry("word/document.xml")!.Open());
            return reader.ReadToEnd();
        }

        Assert.Contains("Số báo cáo TT05 (Bảng 4)", Word(), StringComparison.Ordinal);
        Call("link.run", Job(""));
        var linked = Word();
        var expected = Call("link.cascade", Job(""))["result"]!;
        Assert.Contains("Bản ghi sau ghép HIV INFO – HMED", linked, StringComparison.Ordinal);
        Assert.DoesNotContain("TT05 (Bảng 4)", linked, StringComparison.Ordinal);
        Assert.Contains("HMED (đã nạp và ghép nối)", linked, StringComparison.Ordinal);
        Assert.Contains("Mẫu số là số đang điều trị ARV", linked, StringComparison.Ordinal);
        Assert.Contains($">{expected["treated"]!.GetValue<double>():0}<", linked.Replace(".", "", StringComparison.Ordinal), StringComparison.Ordinal);

        foreach (var file in session.Database.Datasets.List(DatasetKinds.Hmed)) work.Invoke("data.remove", new JsonObject { ["id"] = file.Id });
        Assert.Contains("Số báo cáo TT05 (Bảng 4)", Word(), StringComparison.Ordinal);
    }

    [Fact]
    public void Trung_uong_links_with_national_or_one_reference_province()
    {
        SetTier("TINH");
        ImportHiv();
        ImportHmed();
        var provinces = Call("link.run", Job(""))["source"]!["hmedProvinces"]!.AsArray().Select(x => x!.GetValue<string>()).ToList();
        Assert.True(provinces.Count >= 2, "dữ liệu giả cần HMED nhiều tỉnh");
        // Tỉnh tham chiếu thử: tỉnh HMED có cả người nhiễm trong HIV INFO (có trong bộ lọc tỉnh của chuỗi 95-95-95).
        var cascadeKeys = Call("link.cascade", Job(""))["options"]!["provinces"]!.AsArray().Select(x => x!["value"]!.GetValue<string>()).ToList();
        var reference = provinces.First(p => cascadeKeys.Contains(Head.Engine.Hmed.HmedText.NormalizeAddress(p)));
        var tinhOne = Call("link.run", Job(reference));
        var tinhAll = Call("link.run", Job(""));

        SetTier("TW");

        // "Toàn quốc" (mặc định): không tỉnh tham chiếu; HMED nhiều tỉnh nên kết quả như tuyến tỉnh để trống tỉnh tham chiếu.
        var all = Call("link.run");
        var tier = all["tier"]!;
        Assert.False(tier["a6"]!.GetValue<bool>());
        Assert.True(tier["cascade"]!.GetValue<bool>());
        Assert.True(tier["reference"]!.GetValue<bool>());
        Assert.True(tier["national"]!.GetValue<bool>());
        Assert.Equal("", tier["provinceKey"]!.GetValue<string>());
        Assert.Equal(0, all["source"]!["a6Rows"]!.GetValue<int>());
        Assert.Equal(Body(tinhAll), Body(Call("link.run", Job(""))));

        // Danh sách tỉnh chọn được: gồm mọi tỉnh của HMED, thêm tỉnh của HIV INFO, không trùng.
        var choices = all["source"]!["provinceChoices"]!.AsArray().Select(x => x!.GetValue<string>()).ToList();
        Assert.Equal(choices.Count, choices.Select(Head.Engine.Hmed.HmedText.NormalizeAddress).Distinct().Count());
        foreach (var p in provinces)
        {
            Assert.Contains(Head.Engine.Hmed.HmedText.NormalizeAddress(p), choices.Select(Head.Engine.Hmed.HmedText.NormalizeAddress));
        }

        // Một tỉnh: như tuyến tỉnh với cùng tỉnh tham chiếu; chuỗi 95-95-95 lọc sẵn được theo khóa tỉnh trả về.
        var one = Call("link.run", Job(reference));
        Assert.False(one["tier"]!["national"]!.GetValue<bool>());
        Assert.Equal(Body(tinhOne), Body(one));
        var key = one["tier"]!["provinceKey"]!.GetValue<string>();
        Assert.NotEqual("", key);
        var q = Job(reference);
        q["filters"] = new JsonObject { ["province"] = key };
        var cascade = Call("link.cascade", q);
        Assert.Contains(key, cascadeKeys);
        Assert.True(cascade["result"]!.ToJsonString() != Call("link.cascade", Job(reference))["result"]!.ToJsonString(), "lọc theo tỉnh phải thu hẹp mẫu số");
        Assert.Equal("link.forbidden", Assert.Throws<BridgeException>(() => Export("deaths")).Code);
    }

    [Fact]
    public void Trung_uong_national_never_splits_by_reference_province()
    {
        // LECH-33: HMED chỉ một tỉnh, để trống tỉnh tham chiếu. Tuyến tỉnh (như HEAD 1.0) lấy tỉnh đó làm tỉnh tham chiếu;
        // tuyến Trung ương "Toàn quốc" không chia trong tỉnh / ngoại tỉnh.
        SetTier("TINH");
        ImportHiv();
        work.CommitHmedImport(work.PrepareHmedImport([Copy("HMED_HoChiMinh_GhepNoi_T11.xlsx")], true, work.HmedKnownFiles()));
        static Dictionary<string, int> Jurisdictions(JsonNode r) => r["combined"]!["groups"]!.AsArray()
            .Where(g => g!["jurisdiction"]!.GetValue<string>().Length > 0)
            .GroupBy(g => g!["jurisdiction"]!.GetValue<string>())
            .ToDictionary(x => x.Key, x => x.Sum(g => g!["count"]!.GetValue<int>()));
        var tinh = Call("link.run", Job(""));
        Assert.Single(tinh["source"]!["hmedProvinces"]!.AsArray());
        var split = Jurisdictions(tinh);
        Assert.True(split.GetValueOrDefault("Trong tỉnh") > 0, string.Join(",", split));

        SetTier("TW");
        var tw = Call("link.run", Job(""));
        var national = Jurisdictions(tw);
        Assert.False(national.ContainsKey("Trong tỉnh"));
        Assert.False(national.ContainsKey("Ngoại tỉnh"));
        Assert.Equal(split.Values.Sum(), national.Values.Sum());
        Assert.Equal(tinh["link"]!.ToJsonString(), tw["link"]!.ToJsonString());
    }

    [Fact]
    public void Trung_uong_exports_log_identified_with_five_fields()
    {
        SetTier("TW");
        ImportHiv();
        ImportHmed();
        var folder = Directory.CreateDirectory(Path.Combine(dir.FullName, "xuat-tw")).FullName;
        var kinds = new[] { "reconciliation", "warnings", "combined" };
        var files = new List<ExportFile>();
        foreach (var kind in kinds)
        {
            var file = Export(kind);
            Assert.True(file.Identified, kind);
            Assert.Equal("TW", file.TierId);
            files.Add(file);
            analysis.Exported(file, folder, ExportTarget.Write(folder, file.FileName, file.Bytes));
        }

        var audits = session.Database.Audit.RecentByKind(AuditKinds.IdentifiedExport);
        Assert.Equal(kinds.Length, audits.Count);
        foreach (var file in files)
        {
            var detail = audits.Select(a => JsonNode.Parse(a.Detail ?? "{}")!.AsObject())
                .Single(d => d["type"]!.GetValue<string>() == file.Kind);
            Assert.Equal(["account", "rows", "tier", "tierLabel", "type"], detail.Select(kv => kv.Key).Order(StringComparer.Ordinal));
            Assert.Equal("TW", detail["tier"]!.GetValue<string>());
            Assert.Equal(file.TierLabel, detail["tierLabel"]!.GetValue<string>());
            Assert.NotEqual("", file.TierLabel);
            Assert.Equal("Cán bộ thử", detail["account"]!.GetValue<string>());
            Assert.Equal(file.Rows, detail["rows"]!.GetValue<int>());
            Assert.DoesNotContain("xuat-tw", detail.ToJsonString());
        }
    }

    private static int DataSheetRows(byte[] xlsx, bool skipFirstSheet)
    {
        using var zip = new ZipArchive(new MemoryStream(xlsx), ZipArchiveMode.Read);
        var total = 0;
        for (var i = skipFirstSheet ? 2 : 1; ; i++)
        {
            var entry = zip.GetEntry($"xl/worksheets/sheet{i}.xml");
            if (entry is null)
            {
                break;
            }

            using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
            var xml = reader.ReadToEnd();
            var rows = System.Text.RegularExpressions.Regex.Matches(xml, "<row ").Count;
            total += Math.Max(0, rows - 1);
        }

        return total;
    }
}
