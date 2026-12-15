using System.Runtime.InteropServices;
using System.Text.Json;

namespace Head.Update;

/// <summary>Hệ điều hành và kiến trúc của máy đang chạy, theo tên gói phát hành.</summary>
public static class UpdatePlatform
{
    public static string CurrentRid { get; } = Rid(
        OperatingSystem.IsWindows() ? "win" : OperatingSystem.IsMacOS() ? "osx" : "linux",
        RuntimeInformation.ProcessArchitecture);

    internal static string Rid(string os, Architecture architecture) =>
        os + "-" + (architecture == Architecture.Arm64 ? "arm64" : "x64");

    /// <summary>Tên đọc được của một RID, dùng trong thông báo lỗi.</summary>
    public static string Label(string rid) => rid switch
    {
        "win-x64" => "Windows",
        "osx-arm64" => "macOS (chip Apple)",
        "osx-x64" => "macOS (chip Intel)",
        "linux-x64" => "Ubuntu",
        _ => rid,
    };
}

/// <summary>Một nguồn phát hành: địa chỉ tệp mô tả, chữ ký và thư mục gói (<c>{version}</c> thay bằng phiên bản).</summary>
public sealed record UpdateSource(string Name, string Manifest, string Signature, string Packages)
{
    public Uri PackageUri(string version, string file) =>
        new(Packages.Replace("{version}", Uri.EscapeDataString(version), StringComparison.Ordinal) + Uri.EscapeDataString(file));
}

/// <summary>Danh sách nguồn khai báo lúc build (<c>src/Head.Update/sources.json</c>), thử lần lượt.</summary>
public sealed record SourceList(int Format, string Channel, UpdateSource[] Sources)
{
    public static SourceList Embedded { get; } = Load(TrustedKeyList.Resource("update/sources.json"));

    public static SourceList Load(byte[] json)
    {
        var list = JsonSerializer.Deserialize(json, UpdateJsonContext.Default.SourceList)
            ?? throw new UpdateException("update.sources", "Danh sách nguồn phát hành rỗng.");
        foreach (var source in list.Sources)
        {
            foreach (var url in new[] { source.Manifest, source.Signature, source.Packages.Replace("{version}", "0", StringComparison.Ordinal) })
            {
                if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps)
                {
                    throw new UpdateException("update.sources", $"Nguồn phát hành {source.Name} phải dùng HTTPS.");
                }
            }
        }

        return list;
    }
}
