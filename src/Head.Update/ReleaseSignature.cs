using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using NSec.Cryptography;

namespace Head.Update;

/// <summary>Tệp chữ ký <c>release.json.sig</c>: mã khóa và chữ ký Ed25519 (base64).</summary>
public sealed record SignatureDocument(int Format, string KeyId, string Signature);

/// <summary>Một khóa công khai được tin: <c>primary</c> (khóa phát hành chính) hoặc <c>backup</c> (khóa dự phòng).</summary>
public sealed record TrustedKey(string Role, string PublicKey)
{
    [JsonIgnore]
    public byte[] Bytes => Convert.FromBase64String(PublicKey);

    [JsonIgnore]
    public string KeyId => ReleaseSignature.KeyId(Bytes);

    [JsonIgnore]
    public string Label => Role == "backup" ? "khóa phát hành dự phòng" : "khóa phát hành chính";
}

public sealed record TrustedKeyList(int Format, TrustedKey[] Keys)
{
    /// <summary>Khóa nhúng trong tệp chạy (<c>src/Head.Update/keys.json</c>).</summary>
    public static TrustedKeyList Embedded { get; } = Load(Resource("update/keys.json"));

    public static TrustedKeyList Load(byte[] json)
    {
        var list = JsonSerializer.Deserialize(json, UpdateJsonContext.Default.TrustedKeyList)
            ?? throw new UpdateException("update.noKeys", "Danh sách khóa phát hành rỗng.");
        foreach (var key in list.Keys)
        {
            if (key.Role is not ("primary" or "backup") || key.Bytes.Length != 32)
            {
                throw new UpdateException("update.noKeys", "Danh sách khóa phát hành không hợp lệ.");
            }
        }

        return list;
    }

    public byte[] ToJson() => JsonSerializer.SerializeToUtf8Bytes(this, UpdateJsonContext.Default.TrustedKeyList);

    internal static byte[] Resource(string name)
    {
        using var stream = typeof(TrustedKeyList).Assembly.GetManifestResourceStream(name)
            ?? throw new UpdateException("update.noKeys", $"Thiếu tài nguyên {name}.");
        using var copy = new MemoryStream();
        stream.CopyTo(copy);
        return copy.ToArray();
    }
}

/// <summary>Ký và kiểm tra tệp mô tả bản phát hành bằng Ed25519.</summary>
public static class ReleaseSignature
{
    public const int MaxBytes = 4096;
    public static readonly SignatureAlgorithm Algorithm = SignatureAlgorithm.Ed25519;

    // Tiền tố gắn vào thông điệp được ký: chữ ký này không dùng lại được cho mục đích khác của cùng khóa.
    private static readonly byte[] Domain = "HEAD/release/v1\n"u8.ToArray();

    /// <summary>Mã khóa: 8 byte đầu của SHA-256 khóa công khai, dạng hex.</summary>
    public static string KeyId(ReadOnlySpan<byte> publicKey) => Convert.ToHexStringLower(SHA256.HashData(publicKey)[..8]);

    public static byte[] Sign(Key key, ReadOnlySpan<byte> manifest)
    {
        var signature = Algorithm.Sign(key, Message(manifest));
        var document = new SignatureDocument(1, KeyId(key.PublicKey.Export(KeyBlobFormat.RawPublicKey)), Convert.ToBase64String(signature));
        return JsonSerializer.SerializeToUtf8Bytes(document, UpdateJsonContext.Default.SignatureDocument);
    }

    /// <summary>Kiểm tra chữ ký; trả về khóa đã dùng. Sai thì ném <c>update.signature</c>.</summary>
    public static TrustedKey Verify(ReadOnlySpan<byte> manifest, ReadOnlySpan<byte> signatureFile, TrustedKeyList keys)
    {
        if (keys.Keys.Length == 0)
        {
            throw new UpdateException("update.noKeys", "Bản HEAD này chưa có khóa phát hành nên không cập nhật được. Tải bản mới để cài bằng tay.");
        }

        SignatureDocument? document = null;
        if (signatureFile.Length <= MaxBytes)
        {
            try
            {
                document = JsonSerializer.Deserialize(signatureFile, UpdateJsonContext.Default.SignatureDocument);
            }
            catch (JsonException)
            {
            }
        }

        byte[]? signature = null;
        if (document is { Format: 1, Signature: { } text })
        {
            try
            {
                signature = Convert.FromBase64String(text);
            }
            catch (FormatException)
            {
            }
        }

        var key = keys.Keys.FirstOrDefault(k => k.KeyId == document?.KeyId);
        if (signature is null || key is null)
        {
            throw Invalid();
        }

        var publicKey = PublicKey.Import(Algorithm, key.Bytes, KeyBlobFormat.RawPublicKey);
        return Algorithm.Verify(publicKey, Message(manifest), signature) ? key : throw Invalid();
    }

    private static byte[] Message(ReadOnlySpan<byte> manifest)
    {
        var message = new byte[Domain.Length + manifest.Length];
        Domain.CopyTo(message, 0);
        manifest.CopyTo(message.AsSpan(Domain.Length));
        return message;
    }

    private static UpdateException Invalid() =>
        new("update.signature", "Chữ ký không hợp lệ. Tệp không do HEAD phát hành hoặc đã bị sửa.");
}
