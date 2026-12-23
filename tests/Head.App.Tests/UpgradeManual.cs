using System.Text.Json;
using System.Text.Json.Nodes;

namespace Head.App.Tests;

/// <summary>
/// Các bước của <c>tools/upgrade/thu-nang-cap.sh</c>, chạy ở cả mã 2.0.3 và mã hiện tại. Không đặt HEAD_UPGRADE_DIR thì bỏ qua:
/// CI không dựng 2.0.3, phần chạy được trong CI ở UpgradeTests.
/// </summary>
public sealed partial class UpgradeManual
{
    /// <summary>Phần chỉ có ở bản hiện tại (UpgradeTests.cs); trong mã 2.0.3 không có thân nên lệnh gọi bị bỏ.</summary>
    static partial void AddTt05(UpgradeProfile profile);

    static partial void KeepOne(UpgradeProfile profile);

    private static string? Env(string name) => Environment.GetEnvironmentVariable("HEAD_UPGRADE_" + name);

    private static readonly JsonSerializerOptions Indented = new() { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    [Fact]
    public void Step()
    {
        if (Env("DIR") is not { Length: > 0 } dir) return;
        var version = Env("VERSION")!;
        using var profile = Env("STEP") is "create" or "create-one" ? UpgradeProfile.Create(dir, Env("SOURCES")!, version, Env("STEP") == "create") : UpgradeProfile.Open(dir, version);
        if (Env("STEP") == "tt05") AddTt05(profile);
        if (Env("STEP") == "keep") KeepOne(profile);
        if (Env("STEP") == "hmed") Assert.True(profile.ReloadHmed(Env("SOURCES")!) > 0, "Tệp HMED giả không có ngày điều trị lao nên không thử được gì.");
        if (Env("STEP") == "estimate")
        {
            // Sửa một số ước tính bằng chính bản đang chạy.
            profile.SetTier("TINH");
            profile.Call("analysis.estimateSet", new JsonObject { ["key"] = profile.AreaKeys().Estimate, ["value"] = 62_000 });
        }

        File.WriteAllText(Env("OUT")!, profile.Snapshot().ToJsonString(Indented));
    }
}
