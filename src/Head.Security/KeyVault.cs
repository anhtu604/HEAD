using System.Security.Cryptography;
using System.Text;
using NSec.Cryptography;

namespace Head.Security;

/// <summary>
/// Mã hóa theo kiểu phong bì (thiết kế mục 10.3):
/// bí mật → Argon2id → KEK; KEK mở phong bì XChaCha20-Poly1305 chứa DEK; DEK mở CSDL.
/// </summary>
public static class KeyVault
{
    private const string AeadName = "xchacha20poly1305";
    private static readonly AeadAlgorithm Aead = AeadAlgorithm.XChaCha20Poly1305;

    /// <summary>Tạo DEK mới và keystore có một phong bì mật khẩu (khởi tạo lần đầu).</summary>
    public static (KeystoreDocument Document, SecretKey DataKey) Create(
        string userName,
        string password,
        KdfParameters kdf,
        DateTimeOffset now)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(userName);
        var dataKey = SecretKey.Generate();
        try
        {
            var envelope = Seal(EnvelopeKinds.Password, password, dataKey, kdf);
            var document = new KeystoreDocument(
                KeystoreDocument.CurrentVersion,
                new KeystoreUser(userName.Trim(), now),
                [envelope],
                LockoutState.None);
            return (document, dataKey);
        }
        catch
        {
            dataKey.Dispose();
            throw;
        }
    }

    /// <summary>Mở phong bì bằng bí mật. Trả về null khi sai bí mật hoặc phong bì bị sửa.</summary>
    public static SecretKey? TryUnlock(KeystoreDocument document, string secret, string kind = EnvelopeKinds.Password)
    {
        var envelope = document.FindEnvelope(kind);
        if (envelope is null)
        {
            return null;
        }

        if (!string.Equals(envelope.Aead.Alg, AeadName, StringComparison.Ordinal))
        {
            throw new KeystoreFormatException($"Thuật toán phong bì không được hỗ trợ: {envelope.Aead.Alg}.");
        }

        var kdf = KdfParameters.From(envelope.Kdf);
        var salt = Convert.FromBase64String(envelope.Kdf.Salt);
        var nonce = Convert.FromBase64String(envelope.Aead.Nonce);
        var wrapped = Convert.FromBase64String(envelope.WrappedKey);
        if (wrapped.Length != SecretKey.Size + Aead.TagSize || nonce.Length != Aead.NonceSize)
        {
            throw new KeystoreFormatException("Phong bì khóa có kích thước không hợp lệ.");
        }

        using var kek = DeriveKek(NormalizeSecret(kind, secret), salt, kdf);
        var dataKey = SecretKey.Allocate();
        if (Aead.Decrypt(kek, nonce, AssociatedData(kind), wrapped, dataKey.WritableSpan))
        {
            return dataKey;
        }

        dataKey.Dispose();
        return null;
    }

    /// <summary>Thay phong bì mật khẩu. CSDL không đổi. Cần DEK của phiên đang mở.</summary>
    public static KeystoreDocument ChangePassword(KeystoreDocument document, SecretKey dataKey, string newPassword, KdfParameters kdf) =>
        Replace(document, Seal(EnvelopeKinds.Password, newPassword, dataKey, kdf));

    /// <summary>Tạo hoặc thay phong bì mã khôi phục. Mã cũ hết hiệu lực.</summary>
    public static KeystoreDocument SetRecovery(KeystoreDocument document, SecretKey dataKey, string recoveryCode, KdfParameters kdf) =>
        Replace(document, Seal(EnvelopeKinds.Recovery, recoveryCode, dataKey, kdf));

    public static KeystoreDocument RemoveRecovery(KeystoreDocument document) =>
        document with { Envelopes = document.Envelopes.Where(e => e.Kind != EnvelopeKinds.Recovery).ToArray() };

    private static KeystoreDocument Replace(KeystoreDocument document, KeyEnvelope envelope) =>
        document with
        {
            Envelopes = document.Envelopes.Where(e => e.Kind != envelope.Kind).Append(envelope).ToArray(),
        };

    private static KeyEnvelope Seal(string kind, string secret, SecretKey dataKey, KdfParameters kdf)
    {
        var argon = Argon2id(kdf);
        var salt = RandomNumberGenerator.GetBytes(argon.MaxSaltSize);
        var nonce = RandomNumberGenerator.GetBytes(Aead.NonceSize);
        using var kek = DeriveKek(NormalizeSecret(kind, secret), salt, kdf);
        var wrapped = Aead.Encrypt(kek, nonce, AssociatedData(kind), dataKey.Span);
        return new KeyEnvelope(
            kind,
            new KdfInfo(KdfParameters.Algorithm, kdf.MemoryKiB, kdf.Iterations, KdfParameters.Parallelism, Convert.ToBase64String(salt)),
            new AeadInfo(AeadName, Convert.ToBase64String(nonce)),
            Convert.ToBase64String(wrapped));
    }

    private static Key DeriveKek(string secret, byte[] salt, KdfParameters kdf)
    {
        var argon = Argon2id(kdf);
        var kekBytes = GC.AllocateArray<byte>(Aead.KeySize, pinned: true);
        try
        {
            argon.DeriveBytes(secret, salt, kekBytes);
            return Key.Import(Aead, kekBytes, KeyBlobFormat.RawSymmetricKey);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(kekBytes);
        }
    }

    private static PasswordBasedKeyDerivationAlgorithm Argon2id(KdfParameters kdf) =>
        PasswordBasedKeyDerivationAlgorithm.Argon2id(new Argon2Parameters
        {
            DegreeOfParallelism = KdfParameters.Parallelism,
            MemorySize = kdf.MemoryKiB,
            NumberOfPasses = kdf.Iterations,
        });

    /// <summary>
    /// Gắn loại phong bì vào phần dữ liệu xác thực, để không thể tráo phong bì giữa các loại.
    /// </summary>
    private static byte[] AssociatedData(string kind) => Encoding.UTF8.GetBytes($"HEAD/keystore/v{KeystoreDocument.CurrentVersion}/{kind}");

    /// <summary>
    /// Mật khẩu tiếng Việt có thể được gõ ở dạng dựng sẵn (NFC) hoặc tổ hợp (NFD) tùy hệ điều hành,
    /// nên chuẩn hóa về NFC trước khi sinh khóa. Mã khôi phục được chuẩn hóa theo bảng chữ riêng.
    /// </summary>
    private static string NormalizeSecret(string kind, string secret)
    {
        ArgumentNullException.ThrowIfNull(secret);
        return kind == EnvelopeKinds.Recovery
            ? RecoveryCode.Normalize(secret)
            : secret.Normalize(NormalizationForm.FormC);
    }
}
