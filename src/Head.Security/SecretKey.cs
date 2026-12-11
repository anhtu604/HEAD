using System.Security.Cryptography;

namespace Head.Security;

/// <summary>
/// Khóa đối xứng 256 bit nằm trong bộ nhớ được ghim (không bị bộ thu gom rác di chuyển),
/// được ghi đè bằng số 0 khi Dispose. Dùng cho DEK (khóa dữ liệu) và KEK (khóa mở phong bì).
/// </summary>
public sealed class SecretKey : IDisposable
{
    public const int Size = 32;

    private readonly byte[] _bytes;
    private bool _disposed;

    private SecretKey(byte[] pinnedBytes) => _bytes = pinnedBytes;

    public static SecretKey Generate()
    {
        var bytes = GC.AllocateArray<byte>(Size, pinned: true);
        RandomNumberGenerator.Fill(bytes);
        return new SecretKey(bytes);
    }

    public static SecretKey CopyFrom(ReadOnlySpan<byte> source)
    {
        if (source.Length != Size)
        {
            throw new ArgumentException($"Khóa phải dài đúng {Size} byte.", nameof(source));
        }

        var bytes = GC.AllocateArray<byte>(Size, pinned: true);
        source.CopyTo(bytes);
        return new SecretKey(bytes);
    }

    internal static SecretKey Allocate() => new(GC.AllocateArray<byte>(Size, pinned: true));

    internal Span<byte> WritableSpan
    {
        get
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            return _bytes;
        }
    }

    public ReadOnlySpan<byte> Span
    {
        get
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            return _bytes;
        }
    }

    public bool IsDisposed => _disposed;

    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }

        CryptographicOperations.ZeroMemory(_bytes);
        _disposed = true;
    }
}
