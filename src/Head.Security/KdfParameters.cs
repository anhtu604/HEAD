namespace Head.Security;

/// <summary>
/// Tham số Argon2id. Mức mặc định 64 MiB, 3 vòng; libsodium chỉ hỗ trợ 1 luồng.
/// Tham số được lưu theo từng phong bì nên có thể nâng về sau mà không phá tương thích.
/// </summary>
public sealed record KdfParameters(int MemoryKiB, int Iterations)
{
    public const string Algorithm = "argon2id";
    public const int Parallelism = 1;

    public static KdfParameters Default { get; } = new(64 * 1024, 3);

    internal static KdfParameters From(KdfInfo info)
    {
        if (!string.Equals(info.Alg, Algorithm, StringComparison.Ordinal) || info.Parallelism != Parallelism)
        {
            throw new KeystoreFormatException($"Thuật toán sinh khóa không được hỗ trợ: {info.Alg}/{info.Parallelism}.");
        }

        return new KdfParameters(info.MemoryKiB, info.Iterations);
    }
}

public sealed class KeystoreFormatException(string message) : Exception(message);
