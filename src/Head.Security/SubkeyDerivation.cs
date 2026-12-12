using System.Security.Cryptography;
using System.Text;

namespace Head.Security;

/// <summary>
/// Khóa con sinh từ DEK bằng HKDF-SHA256 (thiết kế mục 10.4), mỗi mục đích một khóa: khóa HMAC cho khóa nhóm gỡ trùng
/// không trùng với khóa mở CSDL.
/// </summary>
public static class SubkeyDerivation
{
    /// <summary>Khóa HMAC của khóa nhóm trong <c>dedup_decisions</c>.</summary>
    public const string DedupGroupKey = "dedup-group-key";

    public static SecretKey Derive(SecretKey dataKey, string purpose)
    {
        ArgumentException.ThrowIfNullOrEmpty(purpose);
        var output = GC.AllocateArray<byte>(SecretKey.Size, pinned: true);
        try
        {
            HKDF.DeriveKey(HashAlgorithmName.SHA256, dataKey.Span, output, salt: [], Encoding.UTF8.GetBytes("HEAD/subkey/v1/" + purpose));
            return SecretKey.CopyFrom(output);
        }
        finally
        {
            CryptographicOperations.ZeroMemory(output);
        }
    }
}
