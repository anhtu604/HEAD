// Đóng gói tệp chạy macOS (một tệp, do dotnet publish dựng) thành HEAD.app nén zip, trên Windows, Linux hay macOS.
//
// Cấu trúc gói:
//   HEAD.app/Contents/Info.plist
//   HEAD.app/Contents/MacOS/HEAD                  tệp chạy, ký tạm (ad-hoc)
//   HEAD.app/Contents/Resources/head.icns
//   HEAD.app/Contents/_CodeSignature/CodeResources
//
// Tệp chạy đã được .NET SDK ký tạm, nhưng chữ ký đó chưa gắn với Info.plist và thư mục Resources. Gatekeeper coi gói có
// tệp chạy đã ký mà Info.plist, tài nguyên không được niêm phong là gói hỏng ("HEAD bị hỏng"), không cho mở. Công cụ ký
// lại tệp chạy như `codesign --sign -` làm với một gói .app: CodeDirectory mang định danh của gói, băm Info.plist (khe -1),
// bộ yêu cầu rỗng (khe -2) và _CodeSignature/CodeResources (khe -3). Chữ ký tạm không thay được chữ ký Developer ID: tệp
// tải về vẫn bị Gatekeeper hỏi lần đầu (Cài đặt hệ thống › Quyền riêng tư và bảo mật › Vẫn mở).
//
// Zip ghi quyền Unix (tệp chạy 755) và đánh dấu tạo trên Unix để Archive Utility, ditto, unzip giữ quyền chạy; tạo trên
// Windows thì mất quyền chạy và gói không mở được.
//
// Dùng:
//   dotnet run --project tools/Head.MacApp -c Release -- --exe <tệp HEAD> --icns <head.icns> --version <x.y.z[-…]>
//       --bundle-id <định danh> --copyright <dòng bản quyền> --out <tệp .zip>
//   dotnet run --project tools/Head.MacApp -c Release -- --verify <tệp .zip>

using System.Buffers.Binary;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;

namespace Head.MacApp;

internal static class Program
{
    private static int Main(string[] args)
    {
        try
        {
            var options = Options.Parse(args);
            if (options.TryGetValue("verify", out var verify))
            {
                Console.WriteLine(Bundle.Verify(File.ReadAllBytes(verify)));
                return 0;
            }

            var exe = File.ReadAllBytes(Options.Required(options, "exe"));
            var icns = File.ReadAllBytes(Options.Required(options, "icns"));
            var spec = new BundleSpec(
                Options.Required(options, "bundle-id"),
                Options.Required(options, "version"),
                options.GetValueOrDefault("copyright") ?? "");
            var zip = Bundle.Build(exe, icns, spec);
            var output = Options.Required(options, "out");
            File.WriteAllBytes(output, zip);
            Console.WriteLine(Bundle.Verify(zip));
            return 0;
        }
        catch (Exception ex) when (ex is MacAppException or IOException or UnauthorizedAccessException or InvalidDataException)
        {
            Console.Error.WriteLine("Lỗi: " + ex.Message);
            return 1;
        }
    }
}

internal sealed class MacAppException(string message) : Exception(message);

internal static class Options
{
    public static Dictionary<string, string> Parse(string[] args)
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i < args.Length; i++)
        {
            if (!args[i].StartsWith("--", StringComparison.Ordinal) || i + 1 >= args.Length)
            {
                throw new MacAppException($"Tham số không hợp lệ: {args[i]}");
            }

            map[args[i][2..]] = args[++i];
        }

        return map;
    }

    public static string Required(Dictionary<string, string> options, string name) =>
        options.TryGetValue(name, out var value) && value.Length > 0
            ? value
            : throw new MacAppException($"Thiếu --{name}.");
}

internal sealed record BundleSpec(string BundleId, string Version, string Copyright)
{
    /// <summary>CFBundleVersion, CFBundleShortVersionString chỉ nhận số và dấu chấm: bỏ phần sau dấu gạch (2.0.0-alpha.0 → 2.0.0).</summary>
    public string NumericVersion
    {
        get
        {
            var core = Version.Split('-', '+')[0];
            return core.Length > 0 && core.All(c => char.IsAsciiDigit(c) || c == '.')
                ? core
                : throw new MacAppException($"Phiên bản không hợp lệ: {Version}");
        }
    }
}

internal static class Bundle
{
    public const string AppName = "HEAD";
    private const string Root = AppName + ".app/";
    private const string Contents = Root + "Contents/";
    private const string ExecutablePath = Contents + "MacOS/" + AppName;
    private const string InfoPath = Contents + "Info.plist";
    private const string IconName = "head.icns";
    private const string IconPath = Contents + "Resources/" + IconName;
    private const string ResourcesPath = Contents + "_CodeSignature/CodeResources";

    public static byte[] Build(byte[] exe, byte[] icns, BundleSpec spec)
    {
        var layout = MachO.Read(exe);
        var info = Encoding.UTF8.GetBytes(InfoPlist(spec, layout.MinimumSystem));
        var resources = Encoding.UTF8.GetBytes(CodeResources(new SortedDictionary<string, byte[]>(StringComparer.Ordinal)
        {
            ["Resources/" + IconName] = icns,
        }));
        var signed = MachO.SignAdHoc(exe, layout, spec.BundleId, info, resources);

        var directories = new[] { Root, Contents, Contents + "MacOS/", Contents + "Resources/", Contents + "_CodeSignature/" };
        var files = new (string Path, byte[] Data, bool Executable)[]
        {
            (InfoPath, info, false),
            (ExecutablePath, signed, true),
            (IconPath, icns, false),
            (ResourcesPath, resources, false),
        };
        return UnixZip.Write(directories, files);
    }

    /// <summary>Đọc lại tệp zip, kiểm tra quyền Unix, chữ ký tệp chạy (băm từng trang, Info.plist, CodeResources) và băm
    /// tài nguyên trong CodeResources. Trả về một dòng tóm tắt; sai thì ném lỗi.</summary>
    public static string Verify(byte[] zip)
    {
        var entries = UnixZip.Read(zip);
        byte[] Get(string path) => entries.TryGetValue(path, out var e)
            ? e.Data
            : throw new MacAppException($"Thiếu {path} trong gói.");

        foreach (var (path, entry) in entries)
        {
            var want = path.EndsWith('/') ? 0x41ED : path == ExecutablePath ? 0x81ED : 0x81A4;
            if (entry.Mode != want)
            {
                throw new MacAppException($"Quyền Unix của {path} là {Convert.ToString(entry.Mode, 8)}, cần {Convert.ToString(want, 8)}.");
            }
        }

        var exe = Get(ExecutablePath);
        var info = Get(InfoPath);
        var resources = Get(ResourcesPath);
        var icns = Get(IconPath);
        var signature = MachO.CheckSignature(exe, info, resources);

        var text = Encoding.UTF8.GetString(resources);
        foreach (var hash in new[] { Convert.ToBase64String(SHA1.HashData(icns)), Convert.ToBase64String(SHA256.HashData(icns)) })
        {
            if (!text.Contains(hash, StringComparison.Ordinal))
            {
                throw new MacAppException("CodeResources không khớp băm của icon.");
            }
        }

        return $"Gói hợp lệ: {entries.Count} mục, {signature}";
    }

    private static string InfoPlist(BundleSpec spec, string minimumSystem)
    {
        var dict = new List<(string, Plist.Node)>
        {
            ("CFBundleDevelopmentRegion", new Plist.Str("vi")),
            ("CFBundleDisplayName", new Plist.Str(AppName)),
            ("CFBundleExecutable", new Plist.Str(AppName)),
            ("CFBundleIconFile", new Plist.Str(IconName)),
            ("CFBundleIdentifier", new Plist.Str(spec.BundleId)),
            ("CFBundleInfoDictionaryVersion", new Plist.Str("6.0")),
            ("CFBundleName", new Plist.Str(AppName)),
            ("CFBundlePackageType", new Plist.Str("APPL")),
            ("CFBundleShortVersionString", new Plist.Str(spec.NumericVersion)),
            ("CFBundleVersion", new Plist.Str(spec.NumericVersion)),
            ("LSApplicationCategoryType", new Plist.Str("public.app-category.medical")),
            ("LSMinimumSystemVersion", new Plist.Str(minimumSystem)),
            ("NSHighResolutionCapable", new Plist.Bool(true)),
            ("NSSupportsAutomaticGraphicsSwitching", new Plist.Bool(true)),
        };
        if (spec.Copyright.Length > 0)
        {
            dict.Add(("NSHumanReadableCopyright", new Plist.Str(spec.Copyright)));
        }

        return Plist.Document(new Plist.Dict(dict));
    }

    /// <summary>_CodeSignature/CodeResources như codesign ghi cho gói .app (bộ quy tắc mặc định của Apple, bản 2).</summary>
    private static string CodeResources(SortedDictionary<string, byte[]> files)
    {
        static Plist.Dict Rule(bool? optional = null, bool? omit = null, bool? nested = null, int? weight = null)
        {
            var items = new List<(string, Plist.Node)>();
            if (nested is bool n) items.Add(("nested", new Plist.Bool(n)));
            if (omit is bool o) items.Add(("omit", new Plist.Bool(o)));
            if (optional is bool p) items.Add(("optional", new Plist.Bool(p)));
            if (weight is int w) items.Add(("weight", new Plist.Real(w)));
            return new Plist.Dict(items);
        }

        var files1 = files.Select(f => (f.Key, (Plist.Node)new Plist.Data(SHA1.HashData(f.Value)))).ToList();
        var files2 = files.Select(f => (f.Key, (Plist.Node)new Plist.Dict(
        [
            ("hash", new Plist.Data(SHA1.HashData(f.Value))),
            ("hash2", new Plist.Data(SHA256.HashData(f.Value))),
        ]))).ToList();

        var rules = new Plist.Dict(
        [
            ("^Resources/", new Plist.Bool(true)),
            ("^Resources/.*\\.lproj/", Rule(optional: true, weight: 1000)),
            ("^Resources/.*\\.lproj/locversion.plist$", Rule(omit: true, weight: 1100)),
            ("^Resources/Base\\.lproj/", Rule(weight: 1010)),
            ("^version.plist$", new Plist.Bool(true)),
        ]);
        var rules2 = new Plist.Dict(
        [
            (".*\\.dSYM($|/)", Rule(weight: 11)),
            ("^(.*/)?\\.DS_Store$", Rule(omit: true, weight: 2000)),
            ("^(Frameworks|SharedFrameworks|PlugIns|Plug-ins|XPCServices|Helpers|MacOS|Library/(Automator|Spotlight|LoginItems))/", Rule(nested: true, weight: 10)),
            ("^.*", new Plist.Bool(true)),
            ("^Info\\.plist$", Rule(omit: true, weight: 20)),
            ("^PkgInfo$", Rule(omit: true, weight: 20)),
            ("^Resources/", Rule(weight: 20)),
            ("^Resources/.*\\.lproj/", Rule(optional: true, weight: 1000)),
            ("^Resources/.*\\.lproj/locversion.plist$", Rule(omit: true, weight: 1100)),
            ("^Resources/Base\\.lproj/", Rule(weight: 1010)),
            ("^[^/]+$", Rule(nested: true, weight: 10)),
            ("^embedded\\.provisionprofile$", Rule(weight: 20)),
            ("^version\\.plist$", Rule(weight: 20)),
        ]);

        return Plist.Document(new Plist.Dict(
        [
            ("files", new Plist.Dict(files1)),
            ("files2", new Plist.Dict(files2)),
            ("rules", rules),
            ("rules2", rules2),
        ]));
    }
}

/// <summary>Ghi plist XML (đủ cho Info.plist và CodeResources).</summary>
internal static class Plist
{
    public abstract record Node;

    public sealed record Str(string Value) : Node;

    public sealed record Bool(bool Value) : Node;

    public sealed record Real(int Value) : Node;

    public sealed record Data(byte[] Value) : Node;

    public sealed record Dict(IReadOnlyList<(string Key, Node Value)> Items) : Node;

    public static string Document(Node root)
    {
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.Append("<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n");
        sb.Append("<plist version=\"1.0\">\n");
        Write(sb, root, 0);
        sb.Append("</plist>\n");
        return sb.ToString();
    }

    private static void Write(StringBuilder sb, Node node, int depth)
    {
        var pad = new string('\t', depth);
        switch (node)
        {
            case Str s:
                sb.Append(pad).Append("<string>").Append(Escape(s.Value)).Append("</string>\n");
                break;
            case Bool b:
                sb.Append(pad).Append(b.Value ? "<true/>" : "<false/>").Append('\n');
                break;
            case Real r:
                sb.Append(pad).Append("<real>").Append(r.Value.ToString(System.Globalization.CultureInfo.InvariantCulture)).Append("</real>\n");
                break;
            case Data d:
                sb.Append(pad).Append("<data>\n").Append(pad).Append(Convert.ToBase64String(d.Value)).Append('\n').Append(pad).Append("</data>\n");
                break;
            case Dict dict:
                sb.Append(pad).Append("<dict>\n");
                foreach (var (key, value) in dict.Items)
                {
                    sb.Append(pad).Append('\t').Append("<key>").Append(Escape(key)).Append("</key>\n");
                    Write(sb, value, depth + 1);
                }

                sb.Append(pad).Append("</dict>\n");
                break;
            default:
                throw new MacAppException("Nút plist không hỗ trợ.");
        }
    }

    private static string Escape(string text) =>
        text.Replace("&", "&amp;", StringComparison.Ordinal)
            .Replace("<", "&lt;", StringComparison.Ordinal)
            .Replace(">", "&gt;", StringComparison.Ordinal);
}

/// <summary>Đọc, ký tạm tệp Mach-O 64 bit một kiến trúc (arm64 hoặc x86_64), như codesign với chữ ký ad-hoc.</summary>
internal static class MachO
{
    private const uint MhMagic64 = 0xFEEDFACF;
    private const uint LcSegment64 = 0x19;
    private const uint LcCodeSignature = 0x1D;
    private const uint LcBuildVersion = 0x32;
    private const uint SuperBlobMagic = 0xFADE0CC0;
    private const uint CodeDirectoryMagic = 0xFADE0C02;
    private const uint RequirementsMagic = 0xFADE0C01;
    private const uint BlobWrapperMagic = 0xFADE0B01;
    private const uint CodeDirectoryVersion = 0x20400;
    private const int CodeDirectoryHeader = 88;
    private const int PageShift = 12;
    private const int PageSize = 1 << PageShift;
    private const int HashSize = 32;
    private const byte HashSha256 = 2;
    private const int SpecialSlots = 3;

    // Bộ yêu cầu rỗng (codesign ghi khi ký tạm) và khung chữ ký CMS rỗng.
    private static readonly byte[] EmptyRequirements = [0xFA, 0xDE, 0x0C, 0x01, 0, 0, 0, 12, 0, 0, 0, 0];
    private static readonly byte[] EmptyCms = [0xFA, 0xDE, 0x0B, 0x01, 0, 0, 0, 8];

    public sealed record Layout(
        int SignatureCommand,
        int LinkeditCommand,
        int SignatureOffset,
        ulong LinkeditFileOffset,
        uint Flags,
        ulong ExecSegBase,
        ulong ExecSegLimit,
        ulong ExecSegFlags,
        string MinimumSystem,
        string Architecture);

    public static Layout Read(byte[] data)
    {
        if (data.Length < 32 || U32(data, 0) != MhMagic64)
        {
            throw new MacAppException("Tệp chạy không phải Mach-O 64 bit một kiến trúc.");
        }

        var cpu = U32(data, 4);
        var architecture = cpu switch
        {
            0x0100000C => "arm64",
            0x01000007 => "x86_64",
            _ => throw new MacAppException($"Kiến trúc không hỗ trợ: 0x{cpu:x}"),
        };
        var count = U32(data, 16);
        var offset = 32;
        int? signatureCommand = null;
        int? linkeditCommand = null;
        string? minimum = null;
        for (var i = 0; i < count; i++)
        {
            var command = U32(data, offset);
            var size = (int)U32(data, offset + 4);
            if (command == LcCodeSignature)
            {
                signatureCommand = offset;
            }
            else if (command == LcSegment64 && Encoding.ASCII.GetString(data, offset + 8, 16).TrimEnd('\0') == "__LINKEDIT")
            {
                linkeditCommand = offset;
            }
            else if (command == LcBuildVersion)
            {
                var minos = U32(data, offset + 12);
                minimum = $"{minos >> 16}.{(minos >> 8) & 0xFF}.{minos & 0xFF}";
            }

            offset += size;
        }

        if (signatureCommand is not int sig || linkeditCommand is not int linkedit || minimum is null)
        {
            throw new MacAppException("Tệp chạy thiếu chữ ký của .NET SDK, đoạn __LINKEDIT hoặc phiên bản macOS tối thiểu.");
        }

        // Lấy cờ và đoạn mã thực thi (execSeg) từ chữ ký tạm của .NET SDK.
        var signatureOffset = (int)U32(data, sig + 8);
        var codeDirectory = FindBlob(data, signatureOffset, 0);
        if (BE32(data, codeDirectory) != CodeDirectoryMagic || BE32(data, codeDirectory + 8) < CodeDirectoryVersion)
        {
            throw new MacAppException("Chữ ký sẵn có của tệp chạy không có CodeDirectory bản 0x20400 trở lên.");
        }

        return new Layout(
            sig,
            linkedit,
            signatureOffset,
            U64(data, linkedit + 40),
            BE32(data, codeDirectory + 12),
            BE64(data, codeDirectory + 64),
            BE64(data, codeDirectory + 72),
            BE64(data, codeDirectory + 80),
            minimum,
            architecture);
    }

    public static byte[] SignAdHoc(byte[] data, Layout layout, string identifier, byte[] infoPlist, byte[] codeResources)
    {
        var codeLimit = layout.SignatureOffset;
        var nCode = (codeLimit + PageSize - 1) / PageSize;
        var ident = Encoding.UTF8.GetBytes(identifier + "\0");
        var hashOffset = CodeDirectoryHeader + ident.Length + SpecialSlots * HashSize;
        var cdLength = hashOffset + nCode * HashSize;
        const int indexLength = 12 + 3 * 8;
        var superLength = indexLength + cdLength + EmptyRequirements.Length + EmptyCms.Length;

        var output = new byte[codeLimit + superLength];
        Array.Copy(data, output, codeLimit);

        // Cỡ chữ ký mới trong LC_CODE_SIGNATURE và cỡ đoạn __LINKEDIT (chữ ký nằm cuối đoạn này).
        PutU32(output, layout.SignatureCommand + 12, (uint)superLength);
        var fileSize = (ulong)output.Length - layout.LinkeditFileOffset;
        PutU64(output, layout.LinkeditCommand + 48, fileSize);
        var vmSize = (fileSize + 0x3FFF) & ~0x3FFFUL;
        if (vmSize > U64(output, layout.LinkeditCommand + 32))
        {
            PutU64(output, layout.LinkeditCommand + 32, vmSize);
        }

        var cd = new byte[cdLength];
        PutBE32(cd, 0, CodeDirectoryMagic);
        PutBE32(cd, 4, (uint)cdLength);
        PutBE32(cd, 8, CodeDirectoryVersion);
        PutBE32(cd, 12, layout.Flags);
        PutBE32(cd, 16, (uint)hashOffset);
        PutBE32(cd, 20, CodeDirectoryHeader);
        PutBE32(cd, 24, SpecialSlots);
        PutBE32(cd, 28, (uint)nCode);
        PutBE32(cd, 32, (uint)codeLimit);
        cd[36] = HashSize;
        cd[37] = HashSha256;
        cd[38] = 0;
        cd[39] = PageShift;
        PutBE64(cd, 64, layout.ExecSegBase);
        PutBE64(cd, 72, layout.ExecSegLimit);
        PutBE64(cd, 80, layout.ExecSegFlags);
        ident.CopyTo(cd, CodeDirectoryHeader);
        SHA256.HashData(infoPlist).CopyTo(cd, hashOffset - 1 * HashSize);
        SHA256.HashData(EmptyRequirements).CopyTo(cd, hashOffset - 2 * HashSize);
        SHA256.HashData(codeResources).CopyTo(cd, hashOffset - 3 * HashSize);
        for (var page = 0; page < nCode; page++)
        {
            var start = page * PageSize;
            var length = Math.Min(PageSize, codeLimit - start);
            SHA256.HashData(output.AsSpan(start, length), cd.AsSpan(hashOffset + page * HashSize, HashSize));
        }

        var at = codeLimit;
        PutBE32(output, at, SuperBlobMagic);
        PutBE32(output, at + 4, (uint)superLength);
        PutBE32(output, at + 8, 3);
        PutBE32(output, at + 12, 0);
        PutBE32(output, at + 16, indexLength);
        PutBE32(output, at + 20, 2);
        PutBE32(output, at + 24, (uint)(indexLength + cdLength));
        PutBE32(output, at + 28, 0x10000);
        PutBE32(output, at + 32, (uint)(indexLength + cdLength + EmptyRequirements.Length));
        cd.CopyTo(output, at + indexLength);
        EmptyRequirements.CopyTo(output, at + indexLength + cdLength);
        EmptyCms.CopyTo(output, at + indexLength + cdLength + EmptyRequirements.Length);
        return output;
    }

    /// <summary>Kiểm tra chữ ký như codesign --verify: băm từng trang đến codeLimit, các khe đặc biệt, cỡ đoạn __LINKEDIT.</summary>
    public static string CheckSignature(byte[] data, byte[] infoPlist, byte[] codeResources)
    {
        var layout = Read(data);
        var signatureSize = (int)U32(data, layout.SignatureCommand + 12);
        if (layout.SignatureOffset + signatureSize != data.Length
            || layout.LinkeditFileOffset + U64(data, layout.LinkeditCommand + 48) != (ulong)data.Length)
        {
            throw new MacAppException("Cỡ chữ ký hoặc cỡ đoạn __LINKEDIT không khớp cỡ tệp.");
        }

        var cd = FindBlob(data, layout.SignatureOffset, 0);
        var hashOffset = (int)BE32(data, cd + 16);
        var identOffset = (int)BE32(data, cd + 20);
        var nSpecial = (int)BE32(data, cd + 24);
        var nCode = (int)BE32(data, cd + 28);
        var codeLimit = (int)BE32(data, cd + 32);
        if (codeLimit != layout.SignatureOffset || nSpecial < SpecialSlots || data[cd + 37] != HashSha256)
        {
            throw new MacAppException("CodeDirectory không đúng dạng.");
        }

        Span<byte> hash = stackalloc byte[HashSize];
        for (var page = 0; page < nCode; page++)
        {
            var start = page * PageSize;
            SHA256.HashData(data.AsSpan(start, Math.Min(PageSize, codeLimit - start)), hash);
            if (!hash.SequenceEqual(data.AsSpan(cd + hashOffset + page * HashSize, HashSize)))
            {
                throw new MacAppException($"Sai băm trang {page} của tệp chạy.");
            }
        }

        var requirements = FindBlob(data, layout.SignatureOffset, 2);
        var requirementsLength = (int)BE32(data, requirements + 4);
        var special = new (int Slot, byte[] Content, string Name)[]
        {
            (1, infoPlist, "Info.plist"),
            (2, data.AsSpan(requirements, requirementsLength).ToArray(), "bộ yêu cầu"),
            (3, codeResources, "CodeResources"),
        };
        foreach (var (slot, content, name) in special)
        {
            if (!SHA256.HashData(content).AsSpan().SequenceEqual(data.AsSpan(cd + hashOffset - slot * HashSize, HashSize)))
            {
                throw new MacAppException($"Chữ ký không gắn đúng {name}.");
            }
        }

        var end = Array.IndexOf(data, (byte)0, cd + identOffset);
        var identifier = Encoding.UTF8.GetString(data, cd + identOffset, end - cd - identOffset);
        return $"{layout.Architecture}, macOS {layout.MinimumSystem} trở lên, ký tạm \"{identifier}\", {nCode} trang khớp";
    }

    private static int FindBlob(byte[] data, int superBlob, uint type)
    {
        if (BE32(data, superBlob) != SuperBlobMagic)
        {
            throw new MacAppException("Chữ ký không có SuperBlob.");
        }

        var count = BE32(data, superBlob + 8);
        for (var i = 0; i < count; i++)
        {
            if (BE32(data, superBlob + 12 + i * 8) == type)
            {
                return superBlob + (int)BE32(data, superBlob + 16 + i * 8);
            }
        }

        throw new MacAppException($"Chữ ký thiếu khối loại 0x{type:x}.");
    }

    private static uint U32(byte[] d, int o) => BinaryPrimitives.ReadUInt32LittleEndian(d.AsSpan(o));

    private static ulong U64(byte[] d, int o) => BinaryPrimitives.ReadUInt64LittleEndian(d.AsSpan(o));

    private static uint BE32(byte[] d, int o) => BinaryPrimitives.ReadUInt32BigEndian(d.AsSpan(o));

    private static ulong BE64(byte[] d, int o) => BinaryPrimitives.ReadUInt64BigEndian(d.AsSpan(o));

    private static void PutU32(byte[] d, int o, uint v) => BinaryPrimitives.WriteUInt32LittleEndian(d.AsSpan(o), v);

    private static void PutU64(byte[] d, int o, ulong v) => BinaryPrimitives.WriteUInt64LittleEndian(d.AsSpan(o), v);

    private static void PutBE32(byte[] d, int o, uint v) => BinaryPrimitives.WriteUInt32BigEndian(d.AsSpan(o), v);

    private static void PutBE64(byte[] d, int o, ulong v) => BinaryPrimitives.WriteUInt64BigEndian(d.AsSpan(o), v);
}

/// <summary>Zip có quyền Unix: ZipArchive ghi tệp, rồi sửa byte "tạo trên hệ" của từng mục trong thư mục trung tâm thành 3
/// (Unix), vì .NET trên Windows ghi 0 (MS-DOS) và khi đó công cụ giải nén của macOS bỏ qua quyền.</summary>
internal static class UnixZip
{
    private const uint CentralSignature = 0x02014B50;
    private const uint EndSignature = 0x06054B50;

    public sealed record Entry(byte[] Data, int Mode);

    public static byte[] Write(IEnumerable<string> directories, IEnumerable<(string Path, byte[] Data, bool Executable)> files)
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var directory in directories)
            {
                var entry = zip.CreateEntry(directory, CompressionLevel.NoCompression);
                entry.ExternalAttributes = unchecked((0x41ED << 16) | 0x10);
            }

            foreach (var (path, data, executable) in files)
            {
                var entry = zip.CreateEntry(path, CompressionLevel.Optimal);
                entry.ExternalAttributes = unchecked((executable ? 0x81ED : 0x81A4) << 16);
                using var target = entry.Open();
                target.Write(data);
            }
        }

        var bytes = stream.ToArray();
        foreach (var record in CentralRecords(bytes))
        {
            bytes[record + 5] = 3;
        }

        return bytes;
    }

    public static Dictionary<string, Entry> Read(byte[] zipBytes)
    {
        var made = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var record in CentralRecords(zipBytes))
        {
            var nameLength = BinaryPrimitives.ReadUInt16LittleEndian(zipBytes.AsSpan(record + 28));
            var name = Encoding.UTF8.GetString(zipBytes, record + 46, nameLength);
            made[name] = zipBytes[record + 5];
        }

        var result = new Dictionary<string, Entry>(StringComparer.Ordinal);
        using var zip = new ZipArchive(new MemoryStream(zipBytes), ZipArchiveMode.Read);
        foreach (var entry in zip.Entries)
        {
            if (made[entry.FullName] != 3)
            {
                throw new MacAppException($"Mục {entry.FullName} không được đánh dấu tạo trên Unix.");
            }

            using var source = entry.Open();
            using var copy = new MemoryStream();
            source.CopyTo(copy);
            result[entry.FullName] = new Entry(copy.ToArray(), (entry.ExternalAttributes >>> 16) & 0xFFFF);
        }

        return result;
    }

    private static IEnumerable<int> CentralRecords(byte[] bytes)
    {
        var end = -1;
        for (var i = bytes.Length - 22; i >= Math.Max(0, bytes.Length - 22 - 0xFFFF); i--)
        {
            if (BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(i)) == EndSignature)
            {
                end = i;
                break;
            }
        }

        if (end < 0)
        {
            throw new MacAppException("Tệp zip thiếu bản ghi kết thúc.");
        }

        var count = BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(end + 10));
        var offset = (int)BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(end + 16));
        var records = new List<int>(count);
        for (var i = 0; i < count; i++)
        {
            if (BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(offset)) != CentralSignature)
            {
                throw new MacAppException("Thư mục trung tâm của zip không đúng dạng.");
            }

            records.Add(offset);
            offset += 46
                + BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(offset + 28))
                + BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(offset + 30))
                + BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(offset + 32));
        }

        return records;
    }
}
