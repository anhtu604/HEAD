using System.IO.Compression;
using System.Text;
using NSec.Cryptography;

namespace Head.Update.Tests;

/// <summary>Khóa và bản phát hành giả cho kiểm thử: gói là vài KB byte ngẫu nhiên (hoặc zip có HEAD.app cho macOS).</summary>
internal sealed class TestKey : IDisposable
{
    public TestKey(string role = "primary")
    {
        Key = Key.Create(ReleaseSignature.Algorithm, new KeyCreationParameters { ExportPolicy = KeyExportPolicies.AllowPlaintextExport });
        Trusted = new TrustedKey(role, Convert.ToBase64String(Key.PublicKey.Export(KeyBlobFormat.RawPublicKey)));
    }

    public Key Key { get; }

    public TrustedKey Trusted { get; }

    public void Dispose() => Key.Dispose();
}

internal sealed class TempDir : IDisposable
{
    public TempDir()
    {
        Path = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "head-update-tests", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path);
    }

    public string Path { get; }

    public string Sub(string name)
    {
        var dir = System.IO.Path.Combine(Path, name);
        Directory.CreateDirectory(dir);
        return dir;
    }

    public void Dispose()
    {
        try
        {
            Directory.Delete(Path, recursive: true);
        }
        catch (IOException)
        {
        }
    }
}

internal static class TestRelease
{
    public static readonly SourceList NoSources = new(1, "stable", []);

    public static string PackageName(string version, string rid) => rid switch
    {
        "win-x64" => $"HEAD_{version}_windows_x64.exe",
        "osx-arm64" => $"HEAD_{version}_macos_arm64.zip",
        "osx-x64" => $"HEAD_{version}_macos_x64.zip",
        _ => $"HEAD_{version}_linux_x64",
    };

    /// <summary>Nội dung gói giả: tệp chạy giả ("HEAD <phiên bản>") hoặc zip có HEAD.app/Contents/MacOS/HEAD.</summary>
    public static byte[] PackageBytes(string version, string rid)
    {
        var body = Encoding.UTF8.GetBytes($"HEAD {version} {rid}\n" + new string('x', 5000));
        if (!rid.StartsWith("osx", StringComparison.Ordinal))
        {
            return body;
        }

        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            using (var e = zip.CreateEntry("HEAD.app/Contents/MacOS/HEAD").Open())
            {
                e.Write(body);
            }

            using (var e = zip.CreateEntry("HEAD.app/Contents/Info.plist").Open())
            {
                e.Write(Encoding.UTF8.GetBytes(version));
            }
        }

        return stream.ToArray();
    }

    /// <summary>Thư mục phát hành: gói, release.json, release.json.sig, tệp .headupdate. Trả về (thư mục, tệp mô tả, chữ ký).</summary>
    public static (string Directory, byte[] Manifest, byte[] Signature) Build(
        string directory, string version, TestKey key, string[]? rids = null, string? minimum = null, string channel = "stable", string product = "HEAD")
    {
        Directory.CreateDirectory(directory);
        var packages = new Dictionary<string, ReleasePackage>();
        foreach (var rid in rids ?? ReleaseManifest.KnownRids)
        {
            var name = PackageName(version, rid);
            var path = Path.Combine(directory, name);
            File.WriteAllBytes(path, PackageBytes(version, rid));
            packages[rid] = new ReleasePackage(name, new FileInfo(path).Length, PackageFile.Sha256(path));
        }

        var manifest = new ReleaseManifest(1, product, channel, version, "2026-12-20T03:00:00Z", ["Thêm màn Thông tư 05"], minimum, packages);
        var bytes = manifest.ToJson();
        var signature = ReleaseSignature.Sign(key.Key, bytes);
        File.WriteAllBytes(Path.Combine(directory, "release.json"), bytes);
        File.WriteAllBytes(Path.Combine(directory, "release.json.sig"), signature);
        foreach (var package in packages.Values)
        {
            OfflinePackage.Write(
                Path.Combine(directory, OfflinePackage.FileName(package)), bytes, signature, Path.Combine(directory, package.File), package.File);
        }

        return (directory, bytes, signature);
    }

    public static string Offline(string directory, string version, string rid) =>
        Path.Combine(directory, OfflinePackage.FileName(new ReleasePackage(PackageName(version, rid), 1, "")));

    /// <summary>Bản đang chạy giả: một tệp chạy (hoặc gói .app) trong thư mục riêng.</summary>
    public static AppLocation InstalledApp(string directory, string version, string rid)
    {
        if (rid.StartsWith("osx", StringComparison.Ordinal))
        {
            var bundle = Path.Combine(directory, "HEAD.app");
            Directory.CreateDirectory(Path.Combine(bundle, "Contents", "MacOS"));
            File.WriteAllText(Path.Combine(bundle, "Contents", "MacOS", "HEAD"), $"HEAD {version} {rid}\n");
            return new AppLocation(true, bundle, null);
        }

        var exe = Path.Combine(directory, rid == "win-x64" ? "HEAD.exe" : "HEAD");
        File.WriteAllText(exe, $"HEAD {version} {rid}\n");
        return new AppLocation(false, exe, null);
    }
}
