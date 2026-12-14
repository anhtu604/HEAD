using System.Text;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>Cầu nối <c>tier.*</c>, <c>data.*</c>: kiểm tra địa bàn, nạp tệp giả, thay tệp, gỡ tệp.</summary>
public sealed class WorkBridgeTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-work-");
    private readonly SessionManager session;
    private readonly WorkBridge work;

    public WorkBridgeTests()
    {
        session = new SessionManager(dir.FullName, "2.0.0-test", kdf: Fast);
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        work = new WorkBridge(session, dir.FullName);
    }

    public void Dispose()
    {
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    /// <summary>Tệp CSV giả (UTF-8 có BOM), tên người và mã đều bịa.</summary>
    private string Csv(string name, params string[] lines)
    {
        var path = Path.Combine(dir.FullName, name);
        File.WriteAllText(path, string.Join("\r\n", lines), new UTF8Encoding(true));
        return path;
    }

    private string SampleCsv(string name, int extraRows = 0)
    {
        var rows = new List<string> { "Mã bệnh nhân,Họ và tên,Năm sinh,Giới tính,Tỉnh/TP hiện tại,Xã/Phường hiện tại,Ngày XNKĐ" };
        rows.Add("BN001,Nguyễn Văn Thử,1990,Nam,Tỉnh An Hòa,Phường An Lạc,05/03/2024");
        rows.Add("BN002,Trần Thị Mẫu,1985,Nữ,Tỉnh An Hòa,Xã Bình Yên,ngày lạ");
        for (var i = 0; i < extraRows; i++)
        {
            rows.Add($"BN1{i:00},Lê Văn Giả {i},1970,Nam,Tỉnh An Hòa,Xã Bình Yên,01/01/2020");
        }

        return Csv(name, rows.ToArray());
    }

    [Fact]
    public void Catalog_lists_34_provinces_and_all_communes()
    {
        var catalog = AreaCatalog.Default;
        Assert.Equal(34, catalog.Provinces.Count);
        Assert.Equal(3321, catalog.Provinces.Sum(p => p.Communes.Count));
        var json = work.Invoke("tier.catalog", null)!;
        Assert.Equal(34, json["provinces"]!.AsArray().Count);
        Assert.Equal(4, json["institutes"]!.AsArray().Count);
    }

    private static JsonObject TierRequest(string id, JsonObject area) => new() { ["id"] = id, ["area"] = area };

    [Fact]
    public void Tier_is_checked_against_the_catalog_and_names_come_from_it()
    {
        Assert.Null(work.Invoke("tier.get", null));
        var province = AreaCatalog.Default.Provinces[0];
        var commune = province.Communes[^1];

        var e = Assert.Throws<BridgeException>(() => work.Invoke("tier.set", TierRequest("XA", new JsonObject { ["provinceCode"] = province.Code })));
        Assert.Equal("tier.area", e.Code);
        Assert.Throws<BridgeException>(() => work.Invoke("tier.set", JsonNode.Parse("""{"id":"VIEN","area":{"institute":"KHONG"}}""")));
        Assert.Throws<BridgeException>(() => work.Invoke("tier.set", JsonNode.Parse("""{"id":"HUYEN"}""")));

        var set = work.Invoke("tier.set", TierRequest("XA", new JsonObject
        {
            ["provinceCode"] = province.Code,
            ["communeCode"] = commune.Code,
            ["provinceName"] = "Tên giả",
        }))!;
        Assert.Equal(province.Name, set["area"]!["provinceName"]!.GetValue<string>());
        Assert.Equal($"{commune.Name}, {province.Name}", set["areaLabel"]!.GetValue<string>());

        var got = work.Invoke("tier.get", null)!;
        Assert.Equal("XA", got["id"]!.GetValue<string>());
        Assert.Equal(commune.Code, got["area"]!["communeCode"]!.GetValue<string>());

        var vien = work.Invoke("tier.set", JsonNode.Parse("""{"id":"VIEN","area":{"institute":"IPHCM","provinceCode":"79"}}"""))!;
        Assert.Null(vien["area"]!["provinceCode"]);
        Assert.Equal("Viện Pasteur TP. Hồ Chí Minh", vien["areaLabel"]!.GetValue<string>());
    }

    [Fact]
    public void Import_replaces_previous_file_and_remove_keeps_only_file_info()
    {
        var first = work.PrepareImport(DatasetKinds.HivInfo, SampleCsv("hivinfo_thu_1.csv"));
        Assert.Equal(2, first.Table.Rows.Count);
        Assert.Contains(first.Warnings, w => w.Contains("1 ô không đọc được ngày", StringComparison.Ordinal));
        var saved = work.CommitImport(first);
        Assert.True(saved["dataset"]!["active"]!.GetValue<bool>());

        var second = work.CommitImport(work.PrepareImport(DatasetKinds.HivInfo, SampleCsv("hivinfo_thu_2.csv", extraRows: 3)));
        var secondId = second["dataset"]!["id"]!.GetValue<long>();

        var list = work.Invoke("data.list", null)!["datasets"]!.AsArray();
        Assert.Equal(2, list.Count);
        Assert.Equal(["hivinfo_thu_2.csv", "hivinfo_thu_1.csv"], list.Select(d => d!["fileName"]!.GetValue<string>()));
        Assert.Equal([true, false], list.Select(d => d!["active"]!.GetValue<bool>()));
        Assert.Equal(5, session.Database.Datasets.Load(session.Database.Datasets.Active(DatasetKinds.HivInfo)!).Rows.Count);

        work.Invoke("data.remove", new JsonObject { ["id"] = secondId });
        Assert.Null(session.Database.Datasets.Active(DatasetKinds.HivInfo));
        Assert.Equal(2, work.Invoke("data.list", null)!["datasets"]!.AsArray().Count);
        var kinds = session.Database.Audit.Recent().Select(a => a.Kind).ToArray();
        Assert.Equal(2, kinds.Count(k => k == AuditKinds.DatasetImported));
        Assert.Contains(AuditKinds.DatasetRemoved, kinds);
        Assert.DoesNotContain(session.Database.Audit.Recent(), a => a.Detail?.Contains("Nguyễn", StringComparison.Ordinal) == true);
    }

    [Fact]
    public void Files_that_cannot_be_analysed_are_refused_before_saving()
    {
        var noProvince = Csv("thieu_cot.csv", "Mã bệnh nhân,Họ và tên", "BN001,Nguyễn Văn Thử");
        Assert.Equal("file.invalid", Assert.Throws<BridgeException>(() => work.PrepareImport(DatasetKinds.HivInfo, noProvince)).Code);
        var empty = Csv("rong.csv", "Tỉnh/TP hiện tại,Xã/Phường hiện tại");
        Assert.Equal("Tệp không có dòng dữ liệu nào.", Assert.Throws<BridgeException>(() => work.PrepareImport(DatasetKinds.HivInfo, empty)).Message);
        Assert.Equal("data.unsupported", Assert.Throws<BridgeException>(() => work.EnsureCanImport(DatasetKinds.Tt05)).Code);
        Assert.Equal("file.missing", Assert.Throws<BridgeException>(() => work.PrepareImport(DatasetKinds.HivInfo, Path.Combine(dir.FullName, "khong-co.csv"))).Code);
        Assert.Empty(session.Database.Datasets.List());
    }

    [Fact]
    public void Locked_session_refuses_work()
    {
        session.Lock(LockReason.Manual);
        Assert.Equal("locked", Assert.Throws<BridgeException>(() => work.Invoke("tier.get", null)).Code);
        Assert.Equal("locked", Assert.Throws<BridgeException>(() => work.EnsureCanImport(DatasetKinds.HivInfo)).Code);
    }
}
