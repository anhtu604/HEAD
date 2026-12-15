using System.Text;

namespace Head.Update.Tests;

public sealed class ReleaseTests
{
    [Fact]
    public void Versions_sort_by_semver()
    {
        string[] ordered =
        [
            "1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1",
            "1.0.0", "2.0.0-alpha.0", "2.0.0-alpha.1", "2.0.0", "2.0.1", "2.1.0", "10.0.0",
        ];
        for (var i = 0; i < ordered.Length; i++)
        {
            for (var j = 0; j < ordered.Length; j++)
            {
                Assert.Equal(Math.Sign(i.CompareTo(j)), SemVersion.Parse(ordered[i]).CompareTo(SemVersion.Parse(ordered[j])));
            }
        }

        Assert.Equal(0, SemVersion.Parse("2.0.0+abc123").CompareTo(SemVersion.Parse("2.0.0")));
        Assert.Equal("2.0.0-alpha.0", SemVersion.Parse("2.0.0-alpha.0+sha.1").ToString());
        foreach (var bad in new[] { "", "2", "2.0", "2.0.0.0", "02.0.0", "2.0.0-", "2.0.0-01", "2.0.0-a..b", "v2.0.0", "2.0.0-ü" })
        {
            Assert.False(SemVersion.TryParse(bad, out _), bad);
        }
    }

    [Fact]
    public void Signature_accepts_trusted_keys_only()
    {
        using var primary = new TestKey();
        using var backup = new TestKey("backup");
        using var stranger = new TestKey();
        var keys = new TrustedKeyList(1, [primary.Trusted, backup.Trusted]);
        var manifest = "{\"x\":1}"u8.ToArray();

        Assert.Equal("primary", ReleaseSignature.Verify(manifest, ReleaseSignature.Sign(primary.Key, manifest), keys).Role);
        Assert.Equal("backup", ReleaseSignature.Verify(manifest, ReleaseSignature.Sign(backup.Key, manifest), keys).Role);
        Assert.Equal("update.signature", Code(() => ReleaseSignature.Verify(manifest, ReleaseSignature.Sign(stranger.Key, manifest), keys)));

        // Sửa một byte của tệp mô tả, hoặc của chữ ký.
        var signature = ReleaseSignature.Sign(primary.Key, manifest);
        var tampered = (byte[])manifest.Clone();
        tampered[^2] ^= 1;
        Assert.Equal("update.signature", Code(() => ReleaseSignature.Verify(tampered, signature, keys)));
        var text = Encoding.UTF8.GetString(signature);
        var forged = Encoding.UTF8.GetBytes(text.Replace("\"signature\": \"A", "\"signature\": \"B", StringComparison.Ordinal)
            .Replace("\"signature\": \"Q", "\"signature\": \"R", StringComparison.Ordinal));
        if (!forged.AsSpan().SequenceEqual(signature))
        {
            Assert.Equal("update.signature", Code(() => ReleaseSignature.Verify(manifest, forged, keys)));
        }

        Assert.Equal("update.signature", Code(() => ReleaseSignature.Verify(manifest, "không phải JSON"u8.ToArray(), keys)));
        Assert.Equal("update.noKeys", Code(() => ReleaseSignature.Verify(manifest, signature, new TrustedKeyList(1, []))));

        // keys.json chỉ ghi vai trò và khóa công khai; đọc lại được.
        var json = Encoding.UTF8.GetString(keys.ToJson());
        Assert.DoesNotContain("keyId", json, StringComparison.Ordinal);
        Assert.DoesNotContain("label", json, StringComparison.Ordinal);
        Assert.Equal(keys.Keys.Select(k => k.KeyId), TrustedKeyList.Load(keys.ToJson()).Keys.Select(k => k.KeyId));
    }

    [Fact]
    public void Release_key_file_opens_only_with_its_password()
    {
        var (document, trusted) = ReleaseKeyFile.Create("backup", "mật khẩu đủ dài 123", memoryKiB: 8 * 1024, iterations: 1);
        var reread = System.Text.Json.JsonSerializer.Deserialize(ReleaseKeyFile.ToJson(document), UpdateJsonContext.Default.ReleaseKeyDocument)!;
        Assert.Equal("backup", reread.Role);
        Assert.Equal(trusted.KeyId, reread.KeyId);
        Assert.DoesNotContain(trusted.PublicKey, reread.Ciphertext, StringComparison.Ordinal);

        using (var key = ReleaseKeyFile.Open(reread, "mật khẩu đủ dài 123"))
        {
            var manifest = "{}"u8.ToArray();
            ReleaseSignature.Verify(manifest, ReleaseSignature.Sign(key, manifest), new TrustedKeyList(1, [trusted]));
        }

        Assert.Equal("release.password", Code(() => ReleaseKeyFile.Open(reread, "mật khẩu sai 1234567")));
        Assert.Equal("release.password", Code(() => ReleaseKeyFile.Open(reread with { KeyId = "0000000000000000" }, "mật khẩu đủ dài 123")));
        Assert.Equal("release.password", Code(() => ReleaseKeyFile.Create("primary", "ngắn")));
    }

    [Fact]
    public void Manifest_rejects_wrong_product_channel_and_unsafe_packages()
    {
        using var key = new TestKey();
        using var temp = new TempDir();
        var (_, good, _) = TestRelease.Build(temp.Sub("a"), "2.0.1", key, ["win-x64"]);
        Assert.Equal("2.0.1", ReleaseManifest.Parse(good, "stable").Version);
        Assert.Equal("update.manifest", Code(() => ReleaseManifest.Parse(good, "beta")));

        var (_, other, _) = TestRelease.Build(temp.Sub("b"), "2.0.1", key, ["win-x64"], product: "PulseCheck");
        Assert.Equal("update.manifest", Code(() => ReleaseManifest.Parse(other, "stable")));

        var text = Encoding.UTF8.GetString(good);
        foreach (var bad in new[]
        {
            text.Replace("HEAD_2.0.1_windows_x64.exe", "../HEAD.exe", StringComparison.Ordinal),
            text.Replace("\"win-x64\"", "\"win-arm64\"", StringComparison.Ordinal),
            text.Replace("\"version\": \"2.0.1\"", "\"version\": \"2.0\"", StringComparison.Ordinal),
            System.Text.RegularExpressions.Regex.Replace(text, "\"sha256\": \"[0-9a-f]{64}\"", "\"sha256\": \"abc\""),
            "{}",
        })
        {
            Assert.Equal("update.manifest", Code(() => ReleaseManifest.Parse(Encoding.UTF8.GetBytes(bad), "stable")));
        }
    }

    [Fact]
    public void Embedded_sources_use_https()
    {
        Assert.All(SourceList.Embedded.Sources, s => Assert.StartsWith("https://", s.Manifest, StringComparison.Ordinal));
        Assert.Equal("stable", SourceList.Embedded.Channel);
        Assert.Equal("update.sources", Code(() => SourceList.Load(
            "{\"format\":1,\"channel\":\"stable\",\"sources\":[{\"name\":\"x\",\"manifest\":\"http://a/r.json\",\"signature\":\"https://a/s\",\"packages\":\"https://a/{version}/\"}]}"u8.ToArray())));
        var source = new UpdateSource("x", "https://a/r", "https://a/s", "https://h/releases/download/v{version}/");
        Assert.Equal("https://h/releases/download/v2.0.1/HEAD_2.0.1_windows_x64.exe", source.PackageUri("2.0.1", "HEAD_2.0.1_windows_x64.exe").ToString());
    }

    internal static string Code(Action action)
    {
        var ex = Assert.Throws<UpdateException>(action);
        return ex.Code;
    }

    internal static string Code(Func<object?> action) => Code(() => { action(); });
}
