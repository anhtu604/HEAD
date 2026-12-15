using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using NSec.Cryptography;

namespace Head.Update;

public sealed record ReleaseKeyKdf(string Alg, int MemoryKiB, int Iterations, string Salt);

/// <summary>Tệp khóa riêng của người phát hành: hạt khóa Ed25519 mã hóa bằng khóa sinh từ mật khẩu.</summary>
public sealed record ReleaseKeyDocument(
    int Format, string Kind, string Role, string KeyId, string PublicKey, ReleaseKeyKdf Kdf, string Nonce, string Ciphertext);

/// <summary>
/// Sinh và mở tệp khóa riêng (<c>tools/Head.Release keygen</c>). Argon2id (256 MiB, 3 vòng) rồi XChaCha20-Poly1305, như
/// phong bì khóa của ứng dụng (mục 11) nhưng nặng hơn vì chỉ mở khi phát hành.
/// </summary>
public static class ReleaseKeyFile
{
    public const string Kind = "head-release-key";
    private static readonly AeadAlgorithm Aead = AeadAlgorithm.XChaCha20Poly1305;

    public static (ReleaseKeyDocument Document, TrustedKey Trusted) Create(string role, string password, int memoryKiB = 256 * 1024, int iterations = 3)
    {
        if (role is not ("primary" or "backup"))
        {
            throw new UpdateException("release.role", "Vai trò khóa phải là primary hoặc backup.");
        }

        if (password.Length < 12)
        {
            throw new UpdateException("release.password", "Mật khẩu khóa phát hành cần ít nhất 12 ký tự.");
        }

        using var key = Key.Create(ReleaseSignature.Algorithm, new KeyCreationParameters { ExportPolicy = KeyExportPolicies.AllowPlaintextExport });
        var publicKey = key.PublicKey.Export(KeyBlobFormat.RawPublicKey);
        var keyId = ReleaseSignature.KeyId(publicKey);
        var seed = key.Export(KeyBlobFormat.RawPrivateKey);
        try
        {
            var salt = RandomNumberGenerator.GetBytes(16);
            var nonce = RandomNumberGenerator.GetBytes(Aead.NonceSize);
            using var kek = Derive(password, salt, memoryKiB, iterations);
            var ciphertext = Aead.Encrypt(kek, nonce, Associated(keyId), seed);
            var document = new ReleaseKeyDocument(
                1, Kind, role, keyId, Convert.ToBase64String(publicKey),
                new ReleaseKeyKdf("argon2id", memoryKiB, iterations, Convert.ToBase64String(salt)),
                Convert.ToBase64String(nonce), Convert.ToBase64String(ciphertext));
            return (document, new TrustedKey(role, Convert.ToBase64String(publicKey)));
        }
        finally
        {
            CryptographicOperations.ZeroMemory(seed);
        }
    }

    /// <summary>Mở khóa riêng để ký. Sai mật khẩu hoặc tệp bị sửa thì ném <c>release.password</c>.</summary>
    public static Key Open(ReleaseKeyDocument document, string password)
    {
        if (document.Format != 1 || document.Kind != Kind || document.Kdf.Alg != "argon2id")
        {
            throw new UpdateException("release.keyFile", "Tệp khóa phát hành không đúng dạng.");
        }

        using var kek = Derive(password, Convert.FromBase64String(document.Kdf.Salt), document.Kdf.MemoryKiB, document.Kdf.Iterations);
        var seed = new byte[32];
        try
        {
            if (!Aead.Decrypt(kek, Convert.FromBase64String(document.Nonce), Associated(document.KeyId), Convert.FromBase64String(document.Ciphertext), seed))
            {
                throw new UpdateException("release.password", "Mật khẩu khóa phát hành không đúng, hoặc tệp khóa đã bị sửa.");
            }

            var key = Key.Import(ReleaseSignature.Algorithm, seed, KeyBlobFormat.RawPrivateKey);
            if (ReleaseSignature.KeyId(key.PublicKey.Export(KeyBlobFormat.RawPublicKey)) != document.KeyId)
            {
                key.Dispose();
                throw new UpdateException("release.keyFile", "Tệp khóa phát hành không khớp mã khóa.");
            }

            return key;
        }
        finally
        {
            CryptographicOperations.ZeroMemory(seed);
        }
    }

    public static ReleaseKeyDocument Read(string path)
    {
        try
        {
            return JsonSerializer.Deserialize(File.ReadAllBytes(path), UpdateJsonContext.Default.ReleaseKeyDocument)
                ?? throw new UpdateException("release.keyFile", "Tệp khóa phát hành rỗng.");
        }
        catch (JsonException)
        {
            throw new UpdateException("release.keyFile", "Tệp khóa phát hành không đúng dạng.");
        }
    }

    public static byte[] ToJson(ReleaseKeyDocument document) =>
        JsonSerializer.SerializeToUtf8Bytes(document, UpdateJsonContext.Default.ReleaseKeyDocument);

    private static Key Derive(string password, byte[] salt, int memoryKiB, int iterations)
    {
        var argon = PasswordBasedKeyDerivationAlgorithm.Argon2id(new Argon2Parameters
        {
            DegreeOfParallelism = 1,
            MemorySize = memoryKiB,
            NumberOfPasses = iterations,
        });
        var bytes = GC.AllocateArray<byte>(Aead.KeySize, pinned: true);
        try
        {
            argon.DeriveBytes(password.Normalize(NormalizationForm.FormC), salt, bytes);
            return Key.Import(Aead, bytes, KeyBlobFormat.RawSymmetricKey);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(bytes);
        }
    }

    private static byte[] Associated(string keyId) => Encoding.UTF8.GetBytes("HEAD/release-key/v1/" + keyId);
}
