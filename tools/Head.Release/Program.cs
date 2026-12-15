// Công cụ phát hành HEAD (thiết kế 15.1, quy trình ở docs/PHAT_HANH.md).
//
//   keygen  --role primary|backup --out <tệp .key>            Sinh cặp khóa Ed25519; khóa riêng mã hóa bằng mật khẩu.
//   trust   --primary <tệp .key> [--backup <tệp .key>]         Ghi khóa công khai vào src/Head.Update/keys.json.
//   pack    --dist <thư mục> --key <tệp .key> [--notes <tệp>]  Ký bản phát hành: release.json, release.json.sig, các gói
//           [--minimum <phiên bản>] [--out <thư mục>]          và tệp .headupdate cho từng hệ điều hành.
//   verify  --release <thư mục>                                Kiểm tra thư mục phát hành bằng khóa nhúng trong ứng dụng.
//
// Mật khẩu khóa được hỏi trên màn hình (không hiện chữ). --password-env <TÊN BIẾN> đọc mật khẩu từ biến môi trường, chỉ dùng
// cho kiểm thử tự động. Khóa riêng không bao giờ được đưa lên repo hay CI.

using System.Text;
using System.Text.Json;
using System.Xml;
using Head.Update;

namespace Head.Release;

internal static class Program
{
    private static int Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;
        if (args.Length == 0)
        {
            Console.Error.WriteLine("Dùng: keygen | trust | pack | verify (xem đầu tệp tools/Head.Release/Program.cs).");
            return 2;
        }

        try
        {
            var options = Options.Parse(args.Skip(1).ToArray());
            switch (args[0])
            {
                case "keygen":
                    Keygen(options);
                    break;
                case "trust":
                    Trust(options);
                    break;
                case "pack":
                    Pack(options);
                    break;
                case "verify":
                    Verify(options.Required("release"));
                    break;
                default:
                    throw new UpdateException("release.command", $"Lệnh không có: {args[0]}");
            }

            return 0;
        }
        catch (UpdateException ex)
        {
            Console.Error.WriteLine("Lỗi: " + ex.Message);
            return 1;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
        {
            Console.Error.WriteLine("Lỗi: " + ex.Message);
            return 1;
        }
    }

    private static void Keygen(Options options)
    {
        var role = options.Required("role");
        var output = Path.GetFullPath(options.Required("out"));
        if (File.Exists(output))
        {
            throw new UpdateException("release.exists", $"Đã có tệp {output}; không ghi đè khóa cũ.");
        }

        var password = options.Password(confirm: true);
        Console.WriteLine("Đang sinh khóa (Argon2id 256 MiB)…");
        var (document, trusted) = ReleaseKeyFile.Create(role, password);
        Directory.CreateDirectory(Path.GetDirectoryName(output)!);
        File.WriteAllBytes(output, ReleaseKeyFile.ToJson(document));
        Console.WriteLine($"Đã ghi khóa riêng {role} vào {output}");
        Console.WriteLine($"Mã khóa: {trusted.KeyId}");
        Console.WriteLine($"Khóa công khai: {trusted.PublicKey}");
        Console.WriteLine("Cất tệp này ngoại tuyến (USB, có bản sao ở nơi khác) cùng mật khẩu. Không đưa lên repo, CI hay thư điện tử.");
    }

    private static void Trust(Options options)
    {
        var keys = new List<TrustedKey>();
        foreach (var role in new[] { "primary", "backup" })
        {
            if (options.Get(role) is { } path)
            {
                var document = ReleaseKeyFile.Read(path);
                if (document.Role != role)
                {
                    throw new UpdateException("release.role", $"Tệp {path} là khóa {document.Role}, không phải {role}.");
                }

                keys.Add(new TrustedKey(role, document.PublicKey));
            }
        }

        if (keys.Count == 0 || keys[0].Role != "primary")
        {
            throw new UpdateException("release.role", "Cần ít nhất khóa primary.");
        }

        var target = options.Get("keys") ?? Path.Combine(RepoRoot(), "src", "Head.Update", "keys.json");
        File.WriteAllBytes(target, new TrustedKeyList(1, keys.ToArray()).ToJson());
        Console.WriteLine($"Đã ghi {keys.Count} khóa công khai vào {target}:");
        keys.ForEach(k => Console.WriteLine($"  {k.Role}: {k.KeyId}"));
        Console.WriteLine("Dựng lại HEAD để bản phát hành mang các khóa này.");
    }

    private static void Pack(Options options)
    {
        var dist = Path.GetFullPath(options.Required("dist"));
        var version = options.Get("version") ?? ReadVersion();
        if (!SemVersion.TryParse(version, out _))
        {
            throw new UpdateException("release.version", $"Phiên bản không hợp lệ: {version}");
        }

        var document = ReleaseKeyFile.Read(options.Required("key"));
        var trusted = new TrustedKey(document.Role, document.PublicKey);
        var embedded = options.Has("allow-untrusted") ? null : TrustedKeyList.Embedded;
        if (embedded is not null && embedded.Keys.All(k => k.KeyId != trusted.KeyId))
        {
            throw new UpdateException(
                "release.untrusted",
                $"Khóa {trusted.KeyId} không có trong src/Head.Update/keys.json của bản này: ứng dụng sẽ không nhận bản phát hành. Chạy trust rồi dựng lại.");
        }

        var packages = new Dictionary<string, ReleasePackage>(StringComparer.Ordinal);
        var paths = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var rid in ReleaseManifest.KnownRids)
        {
            var file = PackageName(version, rid);
            var path = Path.Combine(dist, file);
            if (!File.Exists(path))
            {
                Console.WriteLine($"Không có gói {UpdatePlatform.Label(rid)} ({file}): bỏ qua.");
                continue;
            }

            packages[rid] = new ReleasePackage(file, new FileInfo(path).Length, PackageFile.Sha256(path));
            paths[rid] = path;
        }

        if (packages.Count == 0)
        {
            throw new UpdateException("release.empty", $"Không có gói phiên bản {version} nào trong {dist}. Chạy build/publish.ps1 trước.");
        }

        var notes = options.Get("notes") is { } notesPath
            ? File.ReadAllLines(notesPath, Encoding.UTF8).Select(l => l.Trim().TrimStart('-', '*', '•').Trim()).Where(l => l.Length > 0).ToArray()
            : [];
        var manifest = new ReleaseManifest(
            ReleaseManifest.CurrentFormat, ReleaseManifest.ProductName, SourceList.Embedded.Channel, version,
            DateTimeOffset.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'", System.Globalization.CultureInfo.InvariantCulture),
            notes, options.Get("minimum"), packages);
        var bytes = manifest.ToJson();
        ReleaseManifest.Parse(bytes, manifest.Channel);

        var password = options.Password(confirm: false);
        byte[] signature;
        using (var key = ReleaseKeyFile.Open(document, password))
        {
            signature = ReleaseSignature.Sign(key, bytes);
        }

        var output = Path.GetFullPath(options.Get("out") ?? Path.Combine(dist, "release", version));
        if (Directory.Exists(output) && Directory.EnumerateFileSystemEntries(output).Any())
        {
            throw new UpdateException("release.exists", $"Thư mục {output} đã có tệp; xóa hoặc chọn thư mục khác.");
        }

        Directory.CreateDirectory(output);
        File.WriteAllBytes(Path.Combine(output, OfflinePackage.ManifestName), bytes);
        File.WriteAllBytes(Path.Combine(output, OfflinePackage.SignatureName), signature);
        foreach (var (rid, package) in packages)
        {
            File.Copy(paths[rid], Path.Combine(output, package.File));
            OfflinePackage.Write(Path.Combine(output, OfflinePackage.FileName(package)), bytes, signature, paths[rid], package.File);
        }

        Console.WriteLine($"Đã ký bản {version} bằng khóa {document.Role} ({trusted.KeyId}), {packages.Count} gói, vào {output}");
        Verify(output, embedded ?? new TrustedKeyList(1, [trusted]));
    }

    private static void Verify(string release, TrustedKeyList? keys = null)
    {
        keys ??= TrustedKeyList.Embedded;
        var bytes = File.ReadAllBytes(Path.Combine(release, OfflinePackage.ManifestName));
        var signature = File.ReadAllBytes(Path.Combine(release, OfflinePackage.SignatureName));
        var key = ReleaseSignature.Verify(bytes, signature, keys);
        var manifest = ReleaseManifest.Parse(bytes, SourceList.Embedded.Channel);
        foreach (var (rid, package) in manifest.Packages)
        {
            PackageFile.Verify(Path.Combine(release, package.File), package);
            var offline = Path.Combine(release, OfflinePackage.FileName(package));
            var content = OfflinePackage.Read(offline);
            ReleaseSignature.Verify(content.Manifest, content.Signature, keys);
            if (!content.Manifest.AsSpan().SequenceEqual(bytes) || !content.Packages.Contains(package.File))
            {
                throw new UpdateException("release.offline", $"Tệp {offline} không khớp bản phát hành.");
            }

            var temp = Path.GetTempFileName();
            try
            {
                OfflinePackage.ExtractPackage(offline, package, temp);
            }
            finally
            {
                File.Delete(temp);
            }

            Console.WriteLine($"  {UpdatePlatform.Label(rid),-20} {package.File} ({package.Size / 1048576.0:0.0} MB) và {Path.GetFileName(offline)}: đạt");
        }

        Console.WriteLine($"Bản {manifest.Version}: chữ ký hợp lệ ({key.Label} {key.KeyId}), mọi gói khớp mã băm.");
    }

    // Tên gói theo build/publish.ps1: HEAD_<phiên bản>_<windows|macos|linux>_<kiến trúc>[.exe|.zip].
    private static string PackageName(string version, string rid) => rid switch
    {
        "win-x64" => $"HEAD_{version}_windows_x64.exe",
        "osx-arm64" => $"HEAD_{version}_macos_arm64.zip",
        "osx-x64" => $"HEAD_{version}_macos_x64.zip",
        "linux-x64" => $"HEAD_{version}_linux_x64",
        _ => throw new UpdateException("release.rid", rid),
    };

    private static string ReadVersion()
    {
        var document = new XmlDocument();
        document.Load(Path.Combine(RepoRoot(), "Directory.Build.props"));
        return document.SelectSingleNode("/Project/PropertyGroup/Version")?.InnerText.Trim()
            ?? throw new UpdateException("release.version", "Không đọc được <Version> trong Directory.Build.props.");
    }

    private static string RepoRoot()
    {
        for (var dir = new DirectoryInfo(Environment.CurrentDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Head.slnx")))
            {
                return dir.FullName;
            }
        }

        throw new UpdateException("release.repo", "Chạy công cụ trong thư mục repo HEAD.");
    }
}

internal sealed class Options(Dictionary<string, string> values)
{
    public static Options Parse(string[] args)
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i < args.Length; i++)
        {
            if (!args[i].StartsWith("--", StringComparison.Ordinal))
            {
                throw new UpdateException("release.args", $"Tham số không hợp lệ: {args[i]}");
            }

            var name = args[i][2..];
            map[name] = i + 1 < args.Length && !args[i + 1].StartsWith("--", StringComparison.Ordinal) ? args[++i] : "";
        }

        return new Options(map);
    }

    public string? Get(string name) => values.TryGetValue(name, out var v) && v.Length > 0 ? v : null;

    public bool Has(string name) => values.ContainsKey(name);

    public string Required(string name) => Get(name) ?? throw new UpdateException("release.args", $"Thiếu --{name}.");

    public string Password(bool confirm)
    {
        if (Get("password-env") is { } variable)
        {
            return Environment.GetEnvironmentVariable(variable) ?? throw new UpdateException("release.password", $"Biến {variable} chưa đặt.");
        }

        var password = Read("Mật khẩu khóa phát hành: ");
        if (confirm && Read("Nhập lại mật khẩu: ") != password)
        {
            throw new UpdateException("release.password", "Hai lần nhập mật khẩu không khớp.");
        }

        return password;
    }

    private static string Read(string prompt)
    {
        Console.Write(prompt);
        var text = new StringBuilder();
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter)
            {
                Console.WriteLine();
                return text.ToString();
            }

            if (key.Key == ConsoleKey.Backspace)
            {
                if (text.Length > 0) text.Length--;
            }
            else if (!char.IsControl(key.KeyChar))
            {
                text.Append(key.KeyChar);
            }
        }
    }
}
