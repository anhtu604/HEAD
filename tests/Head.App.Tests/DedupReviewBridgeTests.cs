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
/// Rà soát và gỡ gộp trùng (<c>analysis.dedupGroups</c>, <c>analysis.dedupApply</c>, <c>analysis.dedupUndo</c>, tệp quyết
/// định) và thiết lập giữ ca phụ, trên tệp CSV giả.
/// </summary>
public sealed class DedupReviewBridgeTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-dedup-");
    private readonly SessionManager session;
    private readonly WorkBridge work;
    private AnalysisBridge analysis;
    private readonly CatalogProvince province = AreaCatalog.Default.FindProvince("79")!;

    public DedupReviewBridgeTests()
    {
        session = new SessionManager(dir.FullName, "2.0.0-test", kdf: Fast);
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        work = new WorkBridge(session, dir.FullName);
        analysis = new AnalysisBridge(session);
    }

    public void Dispose()
    {
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    /// <summary>
    /// Hồ sơ bịa: BN006 trùng CCCD với BN005, khác Ngày XNKĐ (chỉ gộp ở bước CCCD); BN008 cùng người với BN005 nhưng là ca phụ.
    /// Dòng nguồn: BN001 là dòng 2, BN005 dòng 6, BN006 dòng 7.
    /// </summary>
    private void Import()
    {
        var a = province.Communes[0].Name;
        string[] lines =
        [
            "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ,Ngày cập nhật,Số CCCD,Phân loại ca (Ca chính/phụ)",
            $"BN001,Nguyễn Văn Thử,1990,Nam,{province.Name},{a},05/03/2024,01/12/2025,079090000001,Ca chính",
            $"BN002,Trần Thị Mẫu,1985,Nữ,{province.Name},{a},10/06/2025,,079185000002,Ca chính",
            $"BN003,Lê Văn Giả,1970,Nam,{province.Name},{a},01/02/2023,,,Ca chính",
            $"BN004,Phạm Văn Bịa,2001,Nam,{province.Name},{a},20/09/2025,,,Ca chính",
            $"BN005,Hoàng Thị Thử,1995,Nữ,{province.Name},{a},12/04/2025,02/12/2025,079195000005,Ca chính",
            $"BN006,Hoàng Thị Thử,1995,Nữ,{province.Name},{a},13/04/2025,03/12/2025,079195000005,Ca chính",
            $"BN008,Võ Văn Phụ,1999,Nam,{province.Name},{a},12/05/2025,,,Ca phụ",
        ];
        var path = Path.Combine(dir.FullName, "hivinfo_thu.csv");
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, path));
        analysis.Forget();
    }

    private void SetTier(string id)
    {
        if (id == "TW")
        {
            work.Invoke("tier.set", new JsonObject { ["id"] = "TW" });
        }
        else
        {
            work.Invoke("tier.set", new JsonObject { ["id"] = id, ["area"] = new JsonObject { ["provinceCode"] = province.Code } });
        }
    }

    private JsonNode Call(string method, JsonObject? p = null) => analysis.Begin(method, p, work.CurrentTier())()!;

    private JsonNode Quality() => Call("analysis.run")["quality"]!;

    private JsonNode Change(string method, JsonObject? p = null, Func<string?>? readFile = null) =>
        analysis.BeginDedupChange(method, p, work.CurrentTier(), readFile)()()!;

    private static JsonObject Pick(string id, params int[] srcs) =>
        new() { ["groups"] = new JsonArray(new JsonObject { ["id"] = id, ["srcs"] = new JsonArray([.. srcs.Select(s => (JsonNode?)s)]) }) };

    [Fact]
    public void Groups_show_members_and_mask_by_tier()
    {
        Import();
        SetTier("TINH");
        var r = Call("analysis.dedupGroups");
        Assert.True(r["identified"]!.GetValue<bool>());
        Assert.Equal(1, r["steps"]!["ALL"]!.GetValue<int>());
        Assert.Equal(1, r["steps"]!["CCCD"]!.GetValue<int>());
        Assert.Equal(1, r["records"]!.GetValue<int>());
        var g = r["groups"]![0]!;
        Assert.Equal("CCCD|6", g["id"]!.GetValue<string>());
        Assert.Equal("H. T. T. | Nữ | 1995 | ********0005", g["key"]!.GetValue<string>());
        var members = g["members"]!.AsArray();
        Assert.Equal(["BN005", "BN006"], members.Select(m => m!["code"]!.GetValue<string>()));
        Assert.Equal("12/04/2025", members[0]!["dx"]!.GetValue<string>());
        Assert.Equal("03/12/2025", members[1]!["updated"]!.GetValue<string>());
        Assert.True(members[0]!["master"]!.GetValue<bool>());

        // Hiện định danh ở tuyến được phép; tìm theo mã bệnh nhân.
        var revealed = Call("analysis.dedupGroups", new JsonObject { ["reveal"] = true, ["search"] = "bn006" });
        Assert.Equal("Hoàng Thị Thử | Nữ | 1995 | 079195000005", revealed["groups"]![0]!["key"]!.GetValue<string>());
        Assert.Equal(0, Call("analysis.dedupGroups", new JsonObject { ["step"] = "CMND" })["filtered"]!.GetValue<int>());

        // Tuyến Viện (VIEN): luôn che, không tìm theo mã, không xuất hay nạp tệp quyết định.
        work.Invoke("tier.set", new JsonObject { ["id"] = "VIEN", ["area"] = new JsonObject { ["institute"] = "IPHCM" } });
        var vien = Call("analysis.dedupGroups", new JsonObject { ["reveal"] = true });
        Assert.False(vien["identified"]!.GetValue<bool>());
        Assert.False(vien["reveal"]!.GetValue<bool>());
        var vienGroup = vien["groups"]![0]!;
        Assert.DoesNotContain("Hoàng", vienGroup["key"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.All(vienGroup["members"]!.AsArray(), m => Assert.DoesNotContain("BN00", m!["code"]!.GetValue<string>(), StringComparison.Ordinal));
        Assert.Equal(0, Call("analysis.dedupGroups", new JsonObject { ["search"] = "bn006" })["filtered"]!.GetValue<int>());
        Assert.Equal(1, Call("analysis.dedupGroups", new JsonObject { ["search"] = "7" })["filtered"]!.GetValue<int>());
        Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(
            () => analysis.BeginExport("analysis.exportDedupDecisions", null, work.CurrentTier())).Code);
        Assert.Equal("analysis.forbidden", Assert.Throws<BridgeException>(
            () => analysis.BeginDedupChange("analysis.dedupImport", null, work.CurrentTier(), () => "{}")).Code);

        // LECH-22: tuyến Trung ương (TW) xem được định danh, hiện đầy đủ khóa gộp và tìm theo mã bệnh nhân.
        SetTier("TW");
        var tw = Call("analysis.dedupGroups", new JsonObject { ["reveal"] = true, ["search"] = "bn006" });
        Assert.True(tw["identified"]!.GetValue<bool>());
        Assert.True(tw["reveal"]!.GetValue<bool>());
        Assert.Equal(1, tw["filtered"]!.GetValue<int>());
        Assert.Equal("Hoàng Thị Thử | Nữ | 1995 | 079195000005", tw["groups"]![0]!["key"]!.GetValue<string>());
    }

    [Fact]
    public void Apply_unmerges_persists_follows_codes_and_undoes()
    {
        Import();
        SetTier("TINH");
        Assert.Equal(1, Quality()["dedup"]!["cccd"]!.GetValue<int>());

        Assert.Equal("analysis.stale", Assert.Throws<BridgeException>(() => Change("analysis.dedupApply", Pick("CCCD|2", 7))).Code);
        Assert.Equal(1, Change("analysis.dedupApply", Pick("CCCD|6", 7))["saved"]!.GetValue<int>());
        var q = Quality();
        Assert.Equal(0, q["dedup"]!["cccd"]!.GetValue<int>());
        Assert.Equal(1, q["unmerged"]!.GetValue<int>());
        Assert.Equal(1, q["exclusions"]!.GetValue<int>());
        Assert.Equal(0, Call("analysis.dedupGroups")["steps"]!["ALL"]!.GetValue<int>());

        // Khóa lưu là HMAC: không có mã bệnh nhân trong CSDL.
        var stored = session.Database.DedupDecisions.All();
        Assert.Single(stored);
        Assert.DoesNotContain("BN00", stored.Single().Key + stored.Single().Value, StringComparison.OrdinalIgnoreCase);

        // Mở lại ứng dụng, rồi nạp lại tệp (bộ dữ liệu mới): quyết định theo mã bệnh nhân vẫn áp dụng.
        analysis = new AnalysisBridge(session);
        Assert.Equal(1, Quality()["unmerged"]!.GetValue<int>());
        Import();
        Assert.Equal(1, Quality()["unmerged"]!.GetValue<int>());

        // Báo cáo: dòng "Đã gỡ khỏi gộp trùng theo quyết định người dùng" của bảng chất lượng.
        var tables = Call("analysis.reports")["tables"]!.AsArray();
        Assert.Contains(tables.SelectMany(t => t!["rows"]!.AsArray()), row =>
            row![0]?.GetValue<string>() == "Đã gỡ khỏi gộp trùng theo quyết định người dùng" && row[1]?.GetValue<double>() == 1);

        Assert.Equal(1, Call("analysis.dedupUndo")["removed"]!.GetValue<int>());
        q = Quality();
        Assert.Equal(1, q["dedup"]!["cccd"]!.GetValue<int>());
        Assert.Equal(0, q["unmerged"]!.GetValue<int>());
    }

    [Fact]
    public void Decision_file_round_trips()
    {
        Import();
        SetTier("TINH");
        Assert.Equal("analysis.invalid", Assert.Throws<BridgeException>(
            () => analysis.BeginExport("analysis.exportDedupDecisions", null, work.CurrentTier())()).Code);
        Change("analysis.dedupApply", Pick("CCCD|6", 7));
        var file = analysis.BeginExport("analysis.exportDedupDecisions", null, work.CurrentTier())();
        Assert.Matches(@"^HEAD_quyet_dinh_go_trung_\d{8}\.json$", file.FileName);
        var text = Encoding.UTF8.GetString(file.Bytes);
        var payload = JsonNode.Parse(text)!;
        Assert.Equal("head-dedup-exclusions", payload["schema"]!.GetValue<string>());
        var d = payload["decisions"]![0]!;
        Assert.Equal(("CCCD", "BN005", "BN006"), (d["step"]!.GetValue<string>(), d["patientCodeA"]!.GetValue<string>(), d["patientCodeB"]!.GetValue<string>()));

        Call("analysis.dedupUndo");
        Assert.True(Change("analysis.dedupImport", null, () => null)["cancelled"]!.GetValue<bool>());
        Assert.Equal("analysis.invalid", Assert.Throws<BridgeException>(() => Change("analysis.dedupImport", null, () => "{")).Code);
        var imported = Change("analysis.dedupImport", null, () => text);
        Assert.Equal((1, 0, 1), (imported["matched"]!.GetValue<int>(), imported["unmatched"]!.GetValue<int>(), imported["total"]!.GetValue<int>()));
        Assert.Equal(1, Quality()["unmerged"]!.GetValue<int>());
    }

    [Fact]
    public void Dedup_list_marks_pending_and_unmerged_rows()
    {
        Import();
        SetTier("TINH");
        var pending = analysis.BeginExport("analysis.exportDedup", new JsonObject { ["pending"] = new JsonArray(7) }, work.CurrentTier())();
        Assert.Contains("Chọn gỡ (chưa áp dụng)", XlsxText(pending.Bytes), StringComparison.Ordinal);

        Change("analysis.dedupApply", Pick("CCCD|6", 7));
        var text = XlsxText(analysis.BeginExport("analysis.exportDedup", null, work.CurrentTier())().Bytes);
        Assert.Contains("Ca chính (nhóm đã gỡ)", text, StringComparison.Ordinal);
        Assert.Contains("Đã gỡ", text, StringComparison.Ordinal);
    }

    private static string XlsxText(byte[] bytes)
    {
        using var zip = new System.IO.Compression.ZipArchive(new MemoryStream(bytes));
        var sb = new StringBuilder();
        foreach (var entry in zip.Entries.Where(e => e.FullName.EndsWith(".xml", StringComparison.Ordinal)))
        {
            using var reader = new StreamReader(entry.Open());
            sb.Append(reader.ReadToEnd());
        }

        return sb.ToString();
    }

    [Fact]
    public void Keep_secondary_setting_reloads_with_secondary_cases()
    {
        Import();
        SetTier("TINH");
        var off = Call("analysis.run");
        Assert.False(off["quality"]!["keepSecondary"]!.GetValue<bool>());
        Assert.Equal(1, off["quality"]!["secondary"]!.GetValue<int>());

        session.Database.Settings.Set(DedupSettings.KeepSecondaryKey, "\"on\"", DateTimeOffset.UtcNow);
        var on = Call("analysis.run");
        Assert.True(on["quality"]!["keepSecondary"]!.GetValue<bool>());
        Assert.Equal(off["inScope"]!.GetValue<int>() + 1, on["inScope"]!.GetValue<int>());
    }
}
