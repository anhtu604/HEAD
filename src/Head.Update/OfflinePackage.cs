using System.IO.Compression;
using System.Security.Cryptography;

namespace Head.Update;

/// <summary>
/// Tệp cập nhật ngoại tuyến <c>HEAD_&lt;version&gt;_&lt;os&gt;_&lt;arch&gt;.headupdate</c>: zip gồm <c>release.json</c>,
/// <c>release.json.sig</c> và gói của một hệ điều hành, để chép qua USB, thư điện tử cho máy không có mạng.
/// </summary>
public static class OfflinePackage
{
    public const string Extension = ".headupdate";
    public const string ManifestName = "release.json";
    public const string SignatureName = "release.json.sig";
    public const long MaxBytes = ReleaseManifest.MaxPackageBytes + 1024 * 1024;

    /// <summary>Tên tệp ngoại tuyến của một gói: tên gói bỏ phần mở rộng, thêm <c>.headupdate</c>.</summary>
    public static string FileName(ReleasePackage package)
    {
        var name = package.File;
        foreach (var ext in new[] { ".exe", ".zip" })
        {
            if (name.EndsWith(ext, StringComparison.OrdinalIgnoreCase))
            {
                name = name[..^ext.Length];
            }
        }

        return name + Extension;
    }

    public static void Write(string path, byte[] manifest, byte[] signature, string packagePath, string packageFile)
    {
        using var zip = ZipFile.Open(path, ZipArchiveMode.Create);
        Add(zip, ManifestName, manifest);
        Add(zip, SignatureName, signature);
        // Gói đã nén (zip macOS) hoặc khó nén (tệp chạy một tệp đã nén assembly): lưu thẳng cho nhanh.
        zip.CreateEntryFromFile(packagePath, packageFile, CompressionLevel.NoCompression);
    }

    /// <summary>Nội dung của tệp ngoại tuyến (chưa kiểm tra chữ ký).</summary>
    public sealed record Content(byte[] Manifest, byte[] Signature, IReadOnlyList<string> Packages);

    public static Content Read(string path)
    {
        if (new FileInfo(path).Length > MaxBytes)
        {
            throw Bad();
        }

        try
        {
            using var zip = ZipFile.OpenRead(path);
            var manifest = Entry(zip, ManifestName, ReleaseManifest.MaxBytes);
            var signature = Entry(zip, SignatureName, ReleaseSignature.MaxBytes);
            var packages = zip.Entries
                .Select(e => e.FullName)
                .Where(n => n is not (ManifestName or SignatureName) && ReleaseManifest.IsSafeFileName(n))
                .ToList();
            return new Content(manifest, signature, packages);
        }
        catch (InvalidDataException)
        {
            throw Bad();
        }
    }

    /// <summary>Chép gói trong tệp ngoại tuyến ra <paramref name="target"/>, kiểm tra cỡ và SHA-256 theo tệp mô tả đã ký.</summary>
    public static void ExtractPackage(string path, ReleasePackage package, string target)
    {
        try
        {
            using var zip = ZipFile.OpenRead(path);
            var entry = zip.GetEntry(package.File) ?? throw Bad();
            if (entry.Length != package.Size)
            {
                throw PackageFile.Corrupt();
            }

            using (var source = entry.Open())
            using (var output = File.Create(target))
            {
                source.CopyTo(output);
            }

            PackageFile.Verify(target, package);
        }
        catch (InvalidDataException)
        {
            throw Bad();
        }
    }

    private static void Add(ZipArchive zip, string name, byte[] data)
    {
        using var stream = zip.CreateEntry(name, CompressionLevel.Optimal).Open();
        stream.Write(data);
    }

    private static byte[] Entry(ZipArchive zip, string name, int max)
    {
        var entry = zip.GetEntry(name);
        if (entry is null || entry.Length > max)
        {
            throw Bad();
        }

        using var stream = entry.Open();
        using var copy = new MemoryStream();
        stream.CopyTo(copy);
        return copy.ToArray();
    }

    private static UpdateException Bad() =>
        new("update.file", "Tệp không phải tệp cập nhật HEAD (.headupdate) hoặc đã bị hỏng.");
}

/// <summary>Kiểm tra gói theo tệp mô tả: cỡ và SHA-256.</summary>
public static class PackageFile
{
    public static void Verify(string path, ReleasePackage package)
    {
        var info = new FileInfo(path);
        if (!info.Exists || info.Length != package.Size)
        {
            throw Corrupt();
        }

        using var stream = File.OpenRead(path);
        if (Convert.ToHexStringLower(SHA256.HashData(stream)) != package.Sha256)
        {
            throw Corrupt();
        }
    }

    public static string Sha256(string path)
    {
        using var stream = File.OpenRead(path);
        return Convert.ToHexStringLower(SHA256.HashData(stream));
    }

    internal static UpdateException Corrupt() =>
        new("update.package", "Gói cập nhật bị hỏng (sai cỡ hoặc mã băm). Tải lại hoặc xin tệp khác.");
}
