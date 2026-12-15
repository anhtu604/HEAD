using System.Globalization;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace Head.Update;

/// <summary>Lỗi của bộ cập nhật: mã ổn định cho giao diện và câu tiếng Việt cho người dùng.</summary>
public sealed class UpdateException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}

/// <summary>Một gói của bản phát hành (tệp của <c>build/publish.ps1</c>).</summary>
public sealed record ReleasePackage(string File, long Size, string Sha256);

/// <summary>
/// Tệp mô tả bản phát hành <c>release.json</c> (thiết kế 15.1). Chữ ký phủ nguyên văn từng byte của tệp, nên tệp được đọc
/// từ đúng các byte đã kiểm tra chữ ký, không chuẩn hóa lại.
/// </summary>
public sealed record ReleaseManifest(
    int Format,
    string Product,
    string Channel,
    string Version,
    string Published,
    string[] Notes,
    string? MinimumVersion,
    Dictionary<string, ReleasePackage> Packages)
{
    public const int CurrentFormat = 1;
    public const string ProductName = "HEAD";
    public const int MaxBytes = 64 * 1024;
    public const long MaxPackageBytes = 400L * 1024 * 1024;

    /// <summary>Các RID có gói phát hành (mục 15.2).</summary>
    public static readonly string[] KnownRids = ["win-x64", "osx-arm64", "osx-x64", "linux-x64"];

    [JsonIgnore]
    public SemVersion SemVersion => SemVersion.Parse(Version);

    [JsonIgnore]
    public SemVersion? Minimum => MinimumVersion is null ? null : SemVersion.Parse(MinimumVersion);

    [JsonIgnore]
    public DateTimeOffset PublishedAt => DateTimeOffset.Parse(Published, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal);

    /// <summary>Đọc và kiểm tra dạng. Gọi sau khi đã kiểm tra chữ ký của chính các byte này.</summary>
    public static ReleaseManifest Parse(ReadOnlySpan<byte> json, string channel)
    {
        if (json.Length > MaxBytes)
        {
            throw Bad("Tệp mô tả bản phát hành quá lớn.");
        }

        ReleaseManifest? manifest;
        try
        {
            manifest = JsonSerializer.Deserialize(json, UpdateJsonContext.Default.ReleaseManifest);
        }
        catch (JsonException)
        {
            throw Bad("Tệp mô tả bản phát hành không đúng dạng JSON.");
        }

        if (manifest is null || manifest.Format != CurrentFormat)
        {
            throw Bad("Tệp mô tả bản phát hành có định dạng không được hỗ trợ.");
        }

        if (manifest.Product != ProductName)
        {
            throw Bad("Tệp mô tả không dành cho HEAD.");
        }

        if (manifest.Channel != channel)
        {
            throw Bad($"Tệp mô tả thuộc kênh {manifest.Channel}, không phải kênh {channel} của bản đang dùng.");
        }

        if (!SemVersion.TryParse(manifest.Version, out _)
            || (manifest.MinimumVersion is not null && !SemVersion.TryParse(manifest.MinimumVersion, out _))
            || !DateTimeOffset.TryParse(manifest.Published, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out _))
        {
            throw Bad("Phiên bản hoặc ngày phát hành không hợp lệ.");
        }

        if (manifest.Notes is null || manifest.Notes.Length > 50 || manifest.Notes.Any(n => n is null || n.Length > 500))
        {
            throw Bad("Ghi chú phát hành không hợp lệ.");
        }

        if (manifest.Packages is null || manifest.Packages.Count == 0)
        {
            throw Bad("Tệp mô tả không có gói nào.");
        }

        foreach (var (rid, package) in manifest.Packages)
        {
            if (!KnownRids.Contains(rid) || package is null || !IsSafeFileName(package.File)
                || package.Size <= 0 || package.Size > MaxPackageBytes
                || package.Sha256 is not { Length: 64 } || !package.Sha256.All(char.IsAsciiHexDigitLower))
            {
                throw Bad($"Gói {rid} trong tệp mô tả không hợp lệ.");
            }
        }

        return manifest;
    }

    public byte[] ToJson() => JsonSerializer.SerializeToUtf8Bytes(this, UpdateJsonContext.Default.ReleaseManifest);

    /// <summary>Tên tệp gói: chỉ chữ, số, dấu chấm, gạch dưới, gạch ngang; không có đường dẫn.</summary>
    public static bool IsSafeFileName(string? name) =>
        name is { Length: > 0 and <= 120 } && name[0] != '.' && name.All(c => char.IsAsciiLetterOrDigit(c) || c is '.' or '_' or '-');

    private static UpdateException Bad(string message) => new("update.manifest", message);
}

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, WriteIndented = true)]
[JsonSerializable(typeof(ReleaseManifest))]
[JsonSerializable(typeof(SignatureDocument))]
[JsonSerializable(typeof(TrustedKeyList))]
[JsonSerializable(typeof(SourceList))]
[JsonSerializable(typeof(ReleaseKeyDocument))]
[JsonSerializable(typeof(UpdateStateDocument))]
[JsonSerializable(typeof(CheckRecord))]
internal sealed partial class UpdateJsonContext : JsonSerializerContext;
