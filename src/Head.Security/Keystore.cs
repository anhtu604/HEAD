using System.Text.Json.Serialization;

namespace Head.Security;

/// <summary>Nội dung tệp keystore.json (thiết kế mục 10.3).</summary>
public sealed record KeystoreDocument(
    int Version,
    KeystoreUser User,
    IReadOnlyList<KeyEnvelope> Envelopes,
    LockoutState Lockout)
{
    public const int CurrentVersion = 1;

    public KeyEnvelope? FindEnvelope(string kind) =>
        Envelopes.FirstOrDefault(e => string.Equals(e.Kind, kind, StringComparison.Ordinal));
}

public sealed record KeystoreUser(string Name, DateTimeOffset CreatedAt);

/// <summary>Một phong bì: DEK đã được mã hóa bằng KEK sinh từ một bí mật (mật khẩu hoặc mã khôi phục).</summary>
public sealed record KeyEnvelope(string Kind, KdfInfo Kdf, AeadInfo Aead, string WrappedKey);

public sealed record KdfInfo(string Alg, int MemoryKiB, int Iterations, int Parallelism, string Salt);

public sealed record AeadInfo(string Alg, string Nonce);

public sealed record LockoutState(int FailedCount, DateTimeOffset? LockedUntil)
{
    public static LockoutState None { get; } = new(0, null);
}

public static class EnvelopeKinds
{
    public const string Password = "password";
    public const string Recovery = "recovery";
}

[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    WriteIndented = true,
    DefaultIgnoreCondition = JsonIgnoreCondition.Never)]
[JsonSerializable(typeof(KeystoreDocument))]
internal sealed partial class KeystoreJsonContext : JsonSerializerContext;
