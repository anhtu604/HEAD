using System.Globalization;

namespace Head.Update;

/// <summary>
/// Phiên bản theo SemVer 2.0: <c>MAJOR.MINOR.PATCH[-pre][+build]</c>. So sánh bỏ qua phần build; bản có phần pre nhỏ hơn
/// bản chính thức cùng số (2.0.0-alpha.0 &lt; 2.0.0); các mục pre so lần lượt, mục số nhỏ hơn mục chữ.
/// </summary>
public sealed class SemVersion : IComparable<SemVersion>
{
    private SemVersion(int major, int minor, int patch, string[] pre)
    {
        Major = major;
        Minor = minor;
        Patch = patch;
        Pre = pre;
    }

    public int Major { get; }

    public int Minor { get; }

    public int Patch { get; }

    public IReadOnlyList<string> Pre { get; }

    public bool IsPrerelease => Pre.Count > 0;

    public static SemVersion Parse(string text) =>
        TryParse(text, out var version) ? version : throw new UpdateException("update.manifest", $"Phiên bản không hợp lệ: {text}");

    public static bool TryParse(string? text, out SemVersion version)
    {
        version = null!;
        if (string.IsNullOrEmpty(text) || text.Length > 64)
        {
            return false;
        }

        var plus = text.IndexOf('+', StringComparison.Ordinal);
        var core = plus >= 0 ? text[..plus] : text;
        var dash = core.IndexOf('-', StringComparison.Ordinal);
        var numbers = (dash >= 0 ? core[..dash] : core).Split('.');
        if (numbers.Length != 3 || !numbers.All(IsNumber))
        {
            return false;
        }

        var pre = dash >= 0 ? core[(dash + 1)..].Split('.') : [];
        if (pre.Any(p => p.Length == 0 || !p.All(c => char.IsAsciiLetterOrDigit(c) || c == '-') || (IsNumber(p) is false && p.All(char.IsAsciiDigit))))
        {
            return false;
        }

        version = new SemVersion(Number(numbers[0]), Number(numbers[1]), Number(numbers[2]), pre);
        return true;
    }

    public int CompareTo(SemVersion? other)
    {
        if (other is null)
        {
            return 1;
        }

        var c = Major.CompareTo(other.Major);
        if (c == 0) c = Minor.CompareTo(other.Minor);
        if (c == 0) c = Patch.CompareTo(other.Patch);
        if (c != 0)
        {
            return c;
        }

        if (Pre.Count == 0 || other.Pre.Count == 0)
        {
            return Pre.Count == other.Pre.Count ? 0 : Pre.Count == 0 ? 1 : -1;
        }

        for (var i = 0; i < Math.Min(Pre.Count, other.Pre.Count); i++)
        {
            var a = Pre[i];
            var b = other.Pre[i];
            var aNum = a.All(char.IsAsciiDigit);
            var bNum = b.All(char.IsAsciiDigit);
            c = (aNum, bNum) switch
            {
                (true, true) => a.Length != b.Length ? a.Length.CompareTo(b.Length) : string.CompareOrdinal(a, b),
                (true, false) => -1,
                (false, true) => 1,
                _ => string.CompareOrdinal(a, b),
            };
            if (c != 0)
            {
                return Math.Sign(c);
            }
        }

        return Pre.Count.CompareTo(other.Pre.Count);
    }

    public override string ToString() =>
        $"{Major}.{Minor}.{Patch}" + (Pre.Count > 0 ? "-" + string.Join('.', Pre) : "");

    // Số không có số 0 đứng đầu (SemVer), tối đa 9 chữ số.
    private static bool IsNumber(string s) =>
        s.Length is > 0 and <= 9 && s.All(char.IsAsciiDigit) && (s.Length == 1 || s[0] != '0');

    private static int Number(string s) => int.Parse(s, NumberStyles.None, CultureInfo.InvariantCulture);
}
