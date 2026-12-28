using System.IO.Compression;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Session;

namespace Head.App.Tests;

public sealed partial class UpgradeManual
{
    static partial void AddTt05(UpgradeProfile profile) => UpgradeTests.AddTt05(profile);

    static partial void KeepOne(UpgradeProfile profile) => UpgradeTests.KeepOne(profile);

    static partial void Archive(string directory, string version, string password) => UpgradeTests.Archive(directory, version, password);
}

/// <summary>
/// Nâng cấp từ 2.0.3: thư mục dữ liệu mẫu <c>Fixtures/head-2.0.3</c> do chính mã 2.0.3 (commit <c>2bd15d6</c>) tạo từ tệp giả bằng
/// <c>tools/upgrade/thu-nang-cap.sh</c>, kèm bản chụp mọi số của 2.0.3. Bản hiện tại mở bản sao, phải ra đúng các số đó.
/// </summary>
public sealed class UpgradeTests : IDisposable
{
    private const string Version = "2.1.0-test";
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-nang-cap-");

    /// <summary>Chép hồ sơ mẫu ra thư mục thử, trả bản chụp của 2.0.3.</summary>
    private JsonObject Load(string fixture)
    {
        var from = Path.Combine(Root, "tests", "Head.App.Tests", "Fixtures", fixture);
        foreach (var name in new[] { "head.db", "keystore.json" }) File.Copy(Path.Combine(from, name), Path.Combine(dir.FullName, name));
        using var gzip = new GZipStream(File.OpenRead(Path.Combine(from, "snapshot.json.gz")), CompressionMode.Decompress);
        return JsonNode.Parse(gzip)!.AsObject();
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

    private T Use<T>(Func<UpgradeProfile, T> action)
    {
        using var profile = UpgradeProfile.Open(dir.FullName, Version);
        return action(profile);
    }

    private static readonly JsonSerializerOptions Readable = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    private static string Text(JsonNode? n) => n?.ToJsonString(Readable) ?? "null";

    /// <summary>Mọi chỗ khác nhau giữa hai bản chụp, kể cả trường thêm vào: đường dẫn, giá trị cũ, giá trị mới.</summary>
    private static IEnumerable<string> Changes(JsonNode? old, JsonNode? now, string path) => (old, now) switch
    {
        (JsonObject a, JsonObject b) => a.SelectMany(p => b.ContainsKey(p.Key) ? Changes(p.Value, b[p.Key], path + "." + p.Key) : [$"{path}.{p.Key}: {Text(p.Value)} -> mất"])
            .Concat(b.Where(p => !a.ContainsKey(p.Key)).Select(p => $"{path}.{p.Key}: chưa có -> {Text(p.Value)}")),
        (JsonArray a, JsonArray b) when a.Count == b.Count => a.SelectMany((x, i) => Changes(x, b[i], $"{path}[{i}]")),
        _ => Text(old) == Text(now) ? [] : [$"{path}: {Text(old)} -> {Text(now)}"],
    };

    /// <summary>Bốn trường tính thêm từ số sẵn có (UX06): ca mới theo nhóm, số cần thêm để đạt 95%, số đã xét nghiệm, số đọc được.</summary>
    private static readonly System.Text.RegularExpressions.Regex Computed =
        new(@"^(\$\.)?(TINH|TW)\.analysis\.run\.epi\.(movement|cascade\.(lacking|tested|interpretable)): chưa có -> ");

    private static void AssertOnly(IEnumerable<string> allowed, IEnumerable<string> changes)
    {
        // Chỉ được là trường thêm vào, đủ bốn trường ở mỗi tuyến có trong phép so; đổi giá trị của bất kỳ trường cũ nào vẫn đỏ.
        var all = changes.ToList();
        var computed = all.Where(c => Computed.IsMatch(c)).ToList();
        Assert.All(computed.GroupBy(c => Computed.Match(c).Groups[2].Value), tier => Assert.Equal(4, tier.Count()));
        Assert.NotEmpty(computed);
        Assert.Equal(allowed.Order(StringComparer.Ordinal), all.Except(computed).Order(StringComparer.Ordinal));
    }

    private const string Cascade = ".analysis.run.epi.cascade";

    /// <summary>Ba trường bản mới thêm vào thẻ chuỗi 95-95-95, không đổi trường nào của 2.0.3.</summary>
    private static string[] Added(string tier, string year, string source, string conflict = "null") =>
        [$"{tier}{Cascade}.estimateYear: chưa có -> {year}", $"{tier}{Cascade}.estimateSource: chưa có -> {source}", $"{tier}{Cascade}.estimateConflict: chưa có -> {conflict}"];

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

    /// <summary>Bản mới mở hồ sơ cũ lần đầu: giữ lại bản cũ, nhập thêm TT05, đổi mật khẩu.</summary>
    internal static void Archive(string directory, string version, string password)
    {
        var archive = new VersionArchive(directory, version);
        archive.Run(null);
        using var profile = UpgradeProfile.Open(directory, version, UpgradeProfile.Password, new SessionManager(directory, version) { Archive = archive });
        AddTt05(profile);
        profile.Session.ChangePassword(UpgradeProfile.Password, password);
        Assert.Equal(0, archive.KeysFailed);
    }

    private static string Sha(string path) => Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(File.ReadAllBytes(path)));

    /// <summary>
    /// QĐ-T93: mở hồ sơ 2.0.3 bằng bản mới, nhập thêm, đổi mật khẩu, rồi chép bản lưu về. Tệp dữ liệu giống từng byte tệp 2.0.3 để lại và
    /// mọi số như lúc 2.0.3 tạo. Mở bằng chính mã 2.0.3: tools/upgrade/thu-nang-cap.sh, bước 14 đến 17.
    /// </summary>
    [Fact]
    public void Restoring_the_kept_copy_gives_back_the_203_data()
    {
        const string changed = "mat-khau-da-doi-2";
        var expected = Load("head-2.0.3-mot-so");
        var original = Sha(Path.Combine(dir.FullName, "head.db"));
        Archive(dir.FullName, Version, changed);
        Assert.NotEqual(original, Sha(Path.Combine(dir.FullName, "head.db")));

        var kept = Path.Combine(Assert.Single(Directory.GetDirectories(Path.Combine(dir.FullName, "backup", "ban-cu"))), "du-lieu");
        Assert.Equal(original, Sha(Path.Combine(kept, "head.db")));
        var restored = dir.CreateSubdirectory("chep-ve").FullName;
        foreach (var file in Directory.GetFiles(kept)) File.Copy(file, Path.Combine(restored, Path.GetFileName(file)));
        using (var refused = new SessionManager(restored, Version))
        {
            Assert.Equal(UnlockOutcome.WrongSecret, refused.Unlock(UpgradeProfile.Password).Outcome);
        }

        using var profile = UpgradeProfile.Open(restored, Version, changed);
        AssertOnly([.. Added("$.TINH", "null", "\"\""), .. Added("$.TW", "null", "\"\"")], Changes(expected, profile.Snapshot(), "$"));
    }

    private static JsonNode Goals(UpgradeProfile profile, string method, JsonObject? p = null) =>
        new Tt05Bridge(profile.Session).BeginScoped(method, p, profile.Work.CurrentTier()).Compute()!;

    private static void SaveGoals(UpgradeProfile profile, params (string Kind, int? Year, string Key, string Value, string Source)[] items) =>
        Goals(profile, "tt05.saveGoals", new JsonObject
        {
            ["items"] = new JsonArray(items.Select(i => (JsonNode?)new JsonObject { ["kind"] = i.Kind, ["year"] = i.Year, ["key"] = i.Key, ["value"] = i.Value, ["source"] = i.Source }).ToArray()),
        });

    /// <summary>Bấm "Giữ số này" ở số 61.000 trong phần Chỉ tiêu.</summary>
    internal static void KeepOne(UpgradeProfile profile)
    {
        profile.SetTier("TINH");
        SaveGoals(profile, ("plhiv", null, "", "61.000", ""));
    }

    private static void AssertHasEverything(JsonObject snapshot)
    {
        // Bản chụp phải có đủ thứ cần giữ, để phép so không đạt chỉ vì hồ sơ mẫu rỗng.
        Assert.Equal(["a6", "hmed", "hmed", "hivinfo"], snapshot["data"]!["datasets"]!.AsArray().Select(d => (string)d!["kind"]!));
        Assert.Equal(2, snapshot["dedup"]!.AsArray().Count);
        Assert.Superset(new HashSet<string> { "plhiv.estimates", "population.overrides", "phcr.params", "session.idleMinutes", "tier" }, snapshot["settings"]!.AsObject().Select(p => p.Key).ToHashSet());
        Assert.Contains(snapshot["settings"]!.AsObject(), p => p.Key.StartsWith("tt07", StringComparison.Ordinal));
        Assert.Equal(61_000, (double)snapshot["TINH"]!["analysis.run"]!["epi"]!["cascade"]!["estimate"]!);
    }

    /// <summary>Hồ sơ thông thường, mỗi tỉnh một số ước tính: mọi số giữ nguyên, không ngoại lệ. Bản mới chỉ thêm trường.</summary>
    [Fact]
    public void Ordinary_data_from_203_opens_with_every_number_unchanged()
    {
        var expected = Load("head-2.0.3-mot-so");
        AssertHasEverything(expected);
        Assert.Equal(["Đồng Nai", "Hồ Chí Minh|Thành phố Hồ Chí Minh"], expected["settings"]!["plhiv.estimates"]!.AsObject().Select(p => p.Key).Where(k => k.Split('|').Length < 3).Order(StringComparer.Ordinal).Reverse());
        for (var i = 0; i < 2; i++) AssertOnly([.. Added("$.TINH", "null", "\"\""), .. Added("$.TW", "null", "\"\"")], Changes(expected, Use(p => p.Snapshot()), "$"));
    }

    /// <summary>
    /// Hồ sơ có hai số khác nhau, chưa ghi năm, dưới hai tên của TP. Hồ Chí Minh (60.500 và 61.000). 2.0.3 lấy một số, bản mới để trống 95
    /// thứ nhất đến khi người dùng giữ lại một số. Danh sách ghi đích danh từng chỗ đổi; khác một chữ là đỏ.
    /// </summary>
    [Fact]
    public void Two_different_estimates_from_203_only_blank_the_first_95_until_one_is_kept()
    {
        var expected = Load("head-2.0.3");
        AssertHasEverything(expected);
        const string reason = "\"Số người nhiễm ước tính chưa ghi năm có hai số khác nhau (60.500 và 61.000), cần giữ lại một số.\"";
        string[] blank =
        [
            $"$.TINH{Cascade}.estimate: 61000 -> null",
            $"$.TINH{Cascade}.rates[0]: 0.002377049180327869 -> null",
            .. Added("$.TINH", "null", "null", reason), .. Added("$.TW", "null", "\"\""),
        ];

        // Mở lần hai vẫn vậy, và không cần nâng lược đồ nên không tạo bản sao lưu.
        for (var i = 0; i < 2; i++) AssertOnly(blank, Changes(expected, Use(p => p.Snapshot()), "$"));
        Assert.False(Directory.Exists(Path.Combine(dir.FullName, HeadDatabase.BackupFolder)));

        // Giữ 61.000: mọi màn trở lại đúng bản chụp 2.0.3, chỉ số 60.500 trong kho đổi thành số được giữ.
        Use(p => { KeepOne(p); return 0; });
        AssertOnly(["$.settings.plhiv.estimates.Thành phố Hồ Chí Minh: 60500 -> 61000", .. Added("$.TINH", "null", "\"\""), .. Added("$.TW", "null", "\"\"")],
            Changes(expected, Use(p => p.Snapshot()), "$"));
    }

    [Fact]
    public void Tt05_files_and_dated_numbers_are_added_next_to_the_old_data_and_survive_reopening()
    {
        var expected = Load("head-2.0.3");
        var saved = Use(p => { AddTt05(p); return p.Snapshot(); });
        var reopened = Use(p => p.Snapshot());
        Assert.Equal(Text(saved), Text(reopened));

        // Tệp, quyết định, cài đặt cũ còn nguyên; số ước tính chưa có năm vẫn nằm cạnh số có năm.
        foreach (var part in new[] { "user", "recovery", "idleMinutes", "schema", "dedup", "tier" }) Assert.Empty(Changes(expected[part], reopened[part], part));
        Assert.Equal(["plhiv.estimatesByYear", "tt05.estimates", "tt05.targets"], reopened["settings"]!.AsObject().Select(p => p.Key).Except(expected["settings"]!.AsObject().Select(p => p.Key)));
        foreach (var (key, value) in expected["settings"]!.AsObject()) Assert.Empty(Changes(value, reopened["settings"]![key], key));
        foreach (var old in expected["data"]!["datasets"]!.AsArray())
            Assert.Empty(Changes(old, reopened["data"]!["datasets"]!.AsArray().Single(d => (long)d!["id"]! == (long)old!["id"]!), "tệp"));
        Assert.Equal(["tt05", "tt05", "tt05year"], reopened["data"]!["datasets"]!.AsArray().Select(d => (string)d!["kind"]!).Where(k => k.StartsWith("tt05", StringComparison.Ordinal)).Order(StringComparer.Ordinal));
        var goals = Use(p => Goals(p, "tt05.goals"));
        Assert.Equal((2, 1), (goals["targets"]!.AsArray().Count, goals["groups"]!.AsArray().Count));
        Assert.Equal(["65.000", "64.000", ""], goals["plhiv"]!.AsArray().Select(n => (string)n!["value"]!));
        Assert.Equal(["61.000", "60.500"], goals["plhiv"]![2]!["conflict"]!["numbers"]!.AsArray().Select(n => (string)n!["value"]!));

        // Màn cũ chỉ đổi đúng chỗ dùng số ước tính của năm đang xem (chuỗi 95-95-95).
        AssertOnly([$"TINH{Cascade}.key: \"Hồ Chí Minh|Thành phố Hồ Chí Minh\" -> \"Hồ Chí Minh|2026\"", $"TINH{Cascade}.estimate: 61000 -> 65000", $"TINH{Cascade}.rates[0]: 0.002377049180327869 -> 0.0022307692307692306", .. Added("TINH", "2026", "\"Quyết định giả\"")], Changes(expected["TINH"], reopened["TINH"], "TINH"));
        AssertOnly(Added("TW", "null", "\"\""), Changes(expected["TW"], reopened["TW"], "TW"));
    }
}
