using System.Security.Cryptography;
using System.Text;

namespace Head.Security;

/// <summary>
/// Mã khôi phục: 24 ký tự Base32 Crockford (120 bit), hiển thị theo nhóm 4 ký tự.
/// Bảng chữ bỏ I, L, O, U để tránh đọc nhầm; khi nhập, O được hiểu là 0, I và L là 1.
/// </summary>
public static class RecoveryCode
{
    public const int Length = 24;
    private const string Alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

    public static string Generate()
    {
        var raw = RandomNumberGenerator.GetString(Alphabet, Length);
        return Format(raw);
    }

    public static string Format(string normalized) =>
        string.Join('-', Enumerable.Range(0, normalized.Length / 4).Select(i => normalized.Substring(i * 4, 4)));

    public static string Normalize(string input)
    {
        var sb = new StringBuilder(Length);
        foreach (var ch in input.ToUpperInvariant())
        {
            var mapped = ch switch
            {
                'O' => '0',
                'I' or 'L' => '1',
                _ => ch,
            };

            if (Alphabet.Contains(mapped))
            {
                sb.Append(mapped);
            }
        }

        return sb.ToString();
    }

    public static bool IsWellFormed(string input) => Normalize(input).Length == Length;
}
