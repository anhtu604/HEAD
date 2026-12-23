using System.Globalization;
using System.Text.Json;

namespace Head.Engine.Tt05;

/// <summary>Nhóm trình bày độc lập với mức và trạng thái chạy của phép kiểm.</summary>
public sealed record Tt05Explanation(string Group, string Name, string Checks, string Example, string MayBeValid, string Action)
{
    public int Order => Group switch { "fix" => 0, "review" => 1, "info" => 2, _ => throw new InvalidDataException() };
    public string Label => Order switch { 0 => "Cần sửa", 1 => "Nên xem lại", _ => "Chỉ để biết" };

    internal static Tt05Explanation Read(JsonElement rule)
    {
        // Các bộ quy tắc tùy biến cũ chỉ có tiêu đề.
        if (!rule.TryGetProperty("explain", out var e))
            return new("review", rule.GetProperty("title").GetString()!, "", "", "", "");
        string Get(string key) => e.GetProperty(key).GetString()!;
        return new(Get("group"), Get("name"), Get("checks"), Get("example"), Get("mayBeValid"), Get("action"));
    }

    internal Tt05Explanation Format(double? threshold, double minimum)
    {
        if (threshold is not double t) return this;
        string Fill(string text) => text.Replace("{threshold}", (100 * t).ToString("0.####", CultureInfo.InvariantCulture) + "%", StringComparison.Ordinal)
            .Replace("{minimum}", minimum.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);
        return this with { Checks = Fill(Checks), MayBeValid = Fill(MayBeValid) };
    }
}
