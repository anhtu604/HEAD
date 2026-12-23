using System.IO.Compression;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;

namespace Head.App.Tests;

public sealed partial class UpgradeManual
{
    static partial void AddTt05(UpgradeProfile profile) => UpgradeTests.AddTt05(profile);
}

/// <summary>
/// Nâng cấp từ 2.0.3: thư mục dữ liệu mẫu <c>Fixtures/head-2.0.3</c> do chính mã 2.0.3 (commit <c>2bd15d6</c>) tạo từ tệp giả bằng
/// <c>tools/upgrade/thu-nang-cap.sh</c>, kèm bản chụp mọi số của 2.0.3. Bản hiện tại mở bản sao, phải ra đúng các số đó.
/// </summary>
public sealed class UpgradeTests : IDisposable
{
    private const string Version = "2.1.0-test";
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-nang-cap-");

    public UpgradeTests()
    {
        foreach (var name in new[] { "head.db", "keystore.json" }) File.Copy(Path.Combine(Fixture, name), Path.Combine(dir.FullName, name));
    }

    public void Dispose()
    {
        Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private static string Root
    {
        get
        {
            var d = new DirectoryInfo(AppContext.BaseDirectory);
            while (d is not null && !File.Exists(Path.Combine(d.FullName, "Head.slnx"))) d = d.Parent;
            return d?.FullName ?? throw new InvalidOperationException("Không tìm thấy thư mục gốc repo.");
        }
    }

    private static string Fixture => Path.Combine(Root, "tests", "Head.App.Tests", "Fixtures", "head-2.0.3");

    private static JsonObject Expected()
    {
        using var gzip = new GZipStream(File.OpenRead(Path.Combine(Fixture, "snapshot.json.gz")), CompressionMode.Decompress);
        return JsonNode.Parse(gzip)!.AsObject();
    }

    private T Use<T>(Func<UpgradeProfile, T> action)
    {
        using var profile = UpgradeProfile.Open(dir.FullName, Version);
        return action(profile);
    }

    private static string? Text(JsonNode? n) => n?.ToJsonString();

    /// <summary>Chỗ khác nhau giữa hai bản chụp. Trường bản mới thêm vào thì không tính, trường mất hoặc đổi thì có.</summary>
    private static IEnumerable<string> Changes(JsonNode? old, JsonNode? now, string path = "$") => (old, now) switch
    {
        (JsonObject a, JsonObject b) => a.SelectMany(p => b.ContainsKey(p.Key) ? Changes(p.Value, b[p.Key], path + "." + p.Key) : [$"{path}.{p.Key}: mất"]),
        (JsonArray a, JsonArray b) when a.Count == b.Count => a.SelectMany((x, i) => Changes(x, b[i], $"{path}[{i}]")),
        _ => Text(old) == Text(now) ? [] : [$"{path}: {Text(old)?[..Math.Min(80, Text(old)!.Length)]} thành {Text(now)?[..Math.Min(80, Text(now)!.Length)]}"],
    };

    /// <summary>Phần 2.1.0 thêm vào hồ sơ: tệp TT05 quý và năm, chỉ tiêu, số ước tính có năm.</summary>
    internal static void AddTt05(UpgradeProfile profile)
    {
        var work = profile.Work;
        string Fake(string name) => Path.Combine(Root, "oracle", "out", "tt05", name);
        profile.SetTier("TW");
        work.EnsureCanImport(DatasetKinds.Tt05);
        var quarters = work.CommitHmedImport(work.PrepareTt05Import([Fake("tinh-01.xlsx"), Fake("indicators/nam-tinh-cu-1.xlsx")], true, work.KnownFiles(DatasetKinds.Tt05), national: true));
        var years = work.CommitHmedImport(work.PrepareTt05AnnualImport([Fake("indicators/nam-tinh-cu-nam.xlsx")], true, work.KnownFiles(DatasetKinds.Tt05Annual)));
        Assert.Equal((2, 1), (quarters["accepted"]!.AsArray().Count, years["accepted"]!.AsArray().Count));
        profile.SetTier("TINH");
        SaveGoals(profile, ("target", 2026, "1", "4321", ""), ("target", 2025, "11", "300", ""), ("plhiv", 2026, "", "65000", "Quyết định giả"), ("plhiv", 2025, "", "64000", ""), ("group", 2026, "TG", "50", "Khảo sát giả"));
    }

    private static JsonNode Goals(UpgradeProfile profile, string method, JsonObject? p = null) =>
        new Tt05Bridge(profile.Session).BeginScoped(method, p, profile.Work.CurrentTier()).Compute()!;

    private static void SaveGoals(UpgradeProfile profile, params (string Kind, int Year, string Key, string Value, string Source)[] items) =>
        Goals(profile, "tt05.saveGoals", new JsonObject
        {
            ["items"] = new JsonArray(items.Select(i => (JsonNode?)new JsonObject { ["kind"] = i.Kind, ["year"] = i.Year, ["key"] = i.Key, ["value"] = i.Value, ["source"] = i.Source }).ToArray()),
        });

    [Fact]
    public void Data_from_203_opens_with_every_file_number_decision_and_setting_unchanged()
    {
        var expected = Expected();

        // Bản chụp phải có đủ thứ cần giữ, để phép so không đạt chỉ vì hồ sơ mẫu rỗng.
        Assert.Equal(["a6", "hmed", "hmed", "hivinfo"], expected["data"]!["datasets"]!.AsArray().Select(d => (string)d!["kind"]!));
        Assert.Equal(2, expected["dedup"]!.AsArray().Count);
        Assert.Superset(new HashSet<string> { "plhiv.estimates", "population.overrides", "phcr.params", "session.idleMinutes", "tier" }, expected["settings"]!.AsObject().Select(p => p.Key).ToHashSet());
        Assert.Contains(expected["settings"]!.AsObject(), p => p.Key.StartsWith("tt07", StringComparison.Ordinal));

        var actual = Use(p => p.Snapshot());
        Assert.Empty(Changes(expected, actual).Take(20));

        // Mở lần hai vẫn vậy, và không cần nâng lược đồ nên không tạo bản sao lưu.
        Assert.Empty(Changes(expected, Use(p => p.Snapshot())).Take(20));
        Assert.False(Directory.Exists(Path.Combine(dir.FullName, HeadDatabase.BackupFolder)));
    }

    [Fact]
    public void Tt05_files_and_dated_numbers_are_added_next_to_the_old_data_and_survive_reopening()
    {
        var expected = Expected();
        var saved = Use(p => { AddTt05(p); return p.Snapshot(); });
        var reopened = Use(p => p.Snapshot());
        Assert.Equal(Text(saved), Text(reopened));

        // Tệp, quyết định, cài đặt cũ còn nguyên; số ước tính chưa có năm vẫn nằm cạnh số có năm.
        foreach (var part in new[] { "user", "recovery", "idleMinutes", "dedup", "settings", "tier" }) Assert.Empty(Changes(expected[part], reopened[part], part));
        foreach (var old in expected["data"]!["datasets"]!.AsArray())
            Assert.Empty(Changes(old, reopened["data"]!["datasets"]!.AsArray().Single(d => (long)d!["id"]! == (long)old!["id"]!)));
        Assert.Equal(["tt05", "tt05", "tt05year"], reopened["data"]!["datasets"]!.AsArray().Select(d => (string)d!["kind"]!).Where(k => k.StartsWith("tt05", StringComparison.Ordinal)).Order(StringComparer.Ordinal));
        var goals = Use(p => Goals(p, "tt05.goals"));
        Assert.Equal((2, 1), (goals["targets"]!.AsArray().Count, goals["groups"]!.AsArray().Count));
        Assert.Equal(["65.000", "64.000", "60.500"], goals["plhiv"]!.AsArray().Select(n => (string)n!["value"]!));

        // Màn cũ chỉ đổi đúng chỗ dùng số ước tính của năm đang xem (chuỗi 95-95-95).
        Assert.All(Changes(expected["TINH"], reopened["TINH"]), c => Assert.Contains(".cascade.", c, StringComparison.Ordinal));
        Assert.Empty(Changes(expected["TW"], reopened["TW"]).Take(20));
    }
}
