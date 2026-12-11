using System.Text;

namespace Head.Security;

public enum PasswordProblem
{
    None,
    TooShort,
    TooCommon,
    ContainsUserName,
}

/// <summary>
/// Quy tắc mật khẩu (thiết kế mục 11.1): tối thiểu 10 ký tự, không bắt buộc ký tự đặc biệt,
/// từ chối mật khẩu phổ biến và mật khẩu chứa tên người dùng.
/// </summary>
public static class PasswordPolicy
{
    public const int MinLength = 10;

    // Danh sách rút gọn cho P0. Danh sách đầy đủ nhúng dạng tài nguyên ở giai đoạn dựng màn hình tài khoản.
    private static readonly HashSet<string> Common = new(StringComparer.OrdinalIgnoreCase)
    {
        "1234567890", "0123456789", "12345678910", "1111111111", "0000000000",
        "qwertyuiop", "1q2w3e4r5t", "password12", "password123", "matkhau123",
        "abc1234567", "iloveyou12", "123456789a", "a123456789", "1234567890a",
        "admin12345", "vietnam123", "hanoi12345", "saigon1234", "qwerty1234",
    };

    public static PasswordProblem Check(string password, string? userName = null)
    {
        ArgumentNullException.ThrowIfNull(password);
        var normalized = password.Normalize(NormalizationForm.FormC);
        if (normalized.EnumerateRunes().Count() < MinLength)
        {
            return PasswordProblem.TooShort;
        }

        if (Common.Contains(normalized))
        {
            return PasswordProblem.TooCommon;
        }

        if (!string.IsNullOrWhiteSpace(userName) &&
            userName.Trim().Length >= 3 &&
            normalized.Contains(userName.Trim().Normalize(NormalizationForm.FormC), StringComparison.OrdinalIgnoreCase))
        {
            return PasswordProblem.ContainsUserName;
        }

        return PasswordProblem.None;
    }
}
