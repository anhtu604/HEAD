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
