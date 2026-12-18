using System.Text.Json.Nodes;
using Head.App;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary><c>prefs.*</c>: chỉ các tùy chọn giao diện được phép, với giá trị hợp lệ.</summary>
public sealed class SessionPreferenceTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-prefs-");
    private readonly SessionManager session;
    private readonly SessionBridge bridge;

    public SessionPreferenceTests()
    {
        session = new SessionManager(dir.FullName, "2.0.0-test", kdf: Fast);
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        bridge = new SessionBridge(session);
    }

    public void Dispose()
    {
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private JsonNode? Get(string key) => bridge.Invoke("prefs.get", new JsonObject { ["key"] = key });

    private void Set(string key, string value) => bridge.Invoke("prefs.set", new JsonObject { ["key"] = key, ["value"] = value });

    [Fact]
    public void Rail_and_load_seconds_are_remembered()
    {
        Assert.Null(Get("ui.rail"));
        Set("ui.rail", "narrow");
        Assert.Equal("narrow", Get("ui.rail")!.GetValue<string>());

        Assert.Null(Get("ui.mapLayer"));
        Set("ui.mapLayer", "commune");
        Assert.Equal("commune", Get("ui.mapLayer")!.GetValue<string>());

        Assert.Null(Get("ui.loadSeconds.hivinfo"));
        Set("ui.loadSeconds.hivinfo", "8");
        Set("ui.loadSeconds.link", "900");
        Assert.Equal("8", Get("ui.loadSeconds.hivinfo")!.GetValue<string>());
        Assert.Equal("900", Get("ui.loadSeconds.link")!.GetValue<string>());

        Assert.Null(Get("ui.chartLabels"));
        Set("ui.chartLabels", "off");
        Assert.Equal("off", Get("ui.chartLabels")!.GetValue<string>());
        Set("ui.chartLabels", "on");
        Assert.Equal("on", Get("ui.chartLabels")!.GetValue<string>());
    }

    /// <summary>D11: màu và thang của bản đồ lưu theo tài khoản, dạng chuẩn; lần mở lại vẫn còn.</summary>
    [Fact]
    public void D11_map_styles_are_saved_per_account()
    {
        Assert.Null(Get("ui.mapStyle.epiCount"));
        Set("ui.mapStyle.epiCount", """{"palette":"purple","method":"custom","levels":4,"thresholds":[5,20,100]}""");
        var saved = Get("ui.mapStyle.epiCount")!;
        Assert.Equal("purple", saved["palette"]!.GetValue<string>());
        Assert.Equal("custom", saved["method"]!.GetValue<string>());
        Assert.Equal(4, saved["levels"]!.GetValue<int>());
        Assert.Equal([5.0, 20, 100], saved["thresholds"]!.AsArray().Select(t => t!.GetValue<double>()));
        Set("ui.mapStyle.quality", """{"palette":"traffic","method":"quantile","levels":7,"thresholds":[]}""");
        Set("ui.mapStyle.epiPercent", """{"palette":"blue","method":"default","levels":5,"thresholds":[]}""");
        Assert.Equal("quantile", Get("ui.mapStyle.quality")!["method"]!.GetValue<string>());
        Assert.Equal("default", Get("ui.mapStyle.epiPercent")!["method"]!.GetValue<string>());
    }

    /// <summary>D11: ngưỡng tự nhập không tăng dần, sai số lượng, âm, tỷ lệ quá 100%, số mức ngoài 4–7, bảng màu lạ bị từ chối.</summary>
    [Theory]
    [InlineData("ui.mapStyle.epiCount", """{"palette":"blue","method":"custom","levels":4,"thresholds":[5,5,10]}""", "Các ngưỡng phải tăng dần.")]
    [InlineData("ui.mapStyle.epiCount", """{"palette":"blue","method":"custom","levels":4,"thresholds":[20,10,30]}""", "Các ngưỡng phải tăng dần.")]
    [InlineData("ui.mapStyle.quality", """{"palette":"traffic","method":"custom","levels":5,"thresholds":[1,2,3]}""", "Cần đủ 4 ngưỡng cho 5 mức.")]
    [InlineData("ui.mapStyle.epiCount", """{"palette":"blue","method":"custom","levels":4,"thresholds":[-1,2,3]}""", "Ngưỡng phải là số không âm.")]
    [InlineData("ui.mapStyle.epiPercent", """{"palette":"blue","method":"custom","levels":4,"thresholds":[10,50,120]}""", "Ngưỡng tỷ lệ không quá 100%.")]
    [InlineData("ui.mapStyle.epiCount", """{"palette":"blue","method":"equal","levels":8,"thresholds":[]}""", "Số mức phải từ 4 đến 7.")]
    [InlineData("ui.mapStyle.epiCount", """{"palette":"blue","method":"equal","levels":3,"thresholds":[]}""", "Số mức phải từ 4 đến 7.")]
    [InlineData("ui.mapStyle.epiCount", """{"palette":"traffic","method":"equal","levels":5,"thresholds":[]}""", "Bảng màu không hợp lệ.")]
    [InlineData("ui.mapStyle.epiCount", """{"palette":"blue","method":"log","levels":5,"thresholds":[]}""", "Cách chia thang không hợp lệ.")]
    [InlineData("ui.mapStyle.epiCount", """{"palette":"blue","method":"equal","levels":5,"thresholds":[1,2,3,4]}""", "Chỉ nhập ngưỡng khi chọn Tự nhập.")]
    [InlineData("ui.mapStyle.epiCount", "không phải JSON", "Kiểu bản đồ không hợp lệ.")]
    [InlineData("ui.mapStyle.phcr", """{"palette":"blue","method":"default","levels":5,"thresholds":[]}""", "Không có tùy chọn ui.mapStyle.phcr.")]
    public void D11_bad_map_styles_are_refused(string key, string value, string message)
    {
        var e = Assert.Throws<BridgeException>(() => Set(key, value));
        Assert.Equal("invalid_params", e.Code);
        Assert.Equal(message, e.Message);
        Assert.Null(Get(key.Replace("phcr", "epiCount", StringComparison.Ordinal)));
    }

    [Theory]
    [InlineData("ui.rail", "hidden")]
    [InlineData("ui.chartLabels", "yes")]
    [InlineData("ui.chartLabels", "true")]
    [InlineData("ui.chartLabels", "")]
    [InlineData("ui.mapLayer", "district")]
    [InlineData("ui.loadSeconds.hivinfo", "0")]
    [InlineData("ui.loadSeconds.hivinfo", "901")]
    [InlineData("ui.loadSeconds.hivinfo", "08")]
    [InlineData("ui.loadSeconds.hivinfo", "-5")]
    [InlineData("ui.loadSeconds.hivinfo", "7.5")]
    [InlineData("ui.loadSeconds.hivinfo", "Xã A")]
    [InlineData("ui.loadSeconds.other", "8")]
    public void Invalid_values_and_keys_are_refused(string key, string value)
    {
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => Set(key, value)).Code);
    }
}
