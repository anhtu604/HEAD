using System.Globalization;
using System.Text.Json;

namespace Head.Engine.Tt05;

/// <summary>Nhóm trình bày độc lập với mức và trạng thái chạy của phép kiểm.</summary>
public sealed record Tt05Explanation(string Group, string Name, string Checks, string Example, string MayBeValid, string Action)
{
    /// <summary>Tên ngắn trên màn hình. Bộ quy tắc tùy biến cũ không có thì dùng <see cref="Name"/>.</summary>
    public string Short { get; init; } = Name;

    /// <summary>Câu điều kiện đúng.</summary>
    public string Must { get; init; } = "";

    /// <summary>Bước cần làm riêng của quy tắc, bằng một câu ngắn.</summary>
    public string Step { get; init; } = "";

    /// <summary>Phần nối sau "Không cần sửa nếu"; trống ở nhóm Cần sửa.</summary>
    public string Unless { get; init; } = "";

    public int Order => Group switch { "fix" => 0, "review" => 1, "info" => 2, _ => throw new InvalidDataException() };
    public string Label => Order switch { 0 => "Cần sửa", 1 => "Nên xem lại", _ => "Chỉ để biết" };

    internal static Tt05Explanation Read(JsonElement rule)
    {
        // Các bộ quy tắc tùy biến cũ chỉ có tiêu đề.
        if (!rule.TryGetProperty("explain", out var e))
            return new("review", rule.GetProperty("title").GetString()!, "", "", "", "");
        string Get(string key) => e.GetProperty(key).GetString()!;
        return new(Get("group"), Get("name"), Get("checks"), Get("example"), Get("mayBeValid"), Get("action"))
        {
            Short = Optional("short") ?? Get("name"), Must = Optional("must") ?? "", Step = Optional("step") ?? "", Unless = Optional("unless") ?? "",
        };
        string? Optional(string key) => e.TryGetProperty(key, out var value) ? value.GetString() : null;
    }

    internal Tt05Explanation Format(double? threshold, double minimum)
    {
        if (threshold is not double t) return this;
        string Fill(string text) => text.Replace("{threshold}", Tt05Rule.Percent(t), StringComparison.Ordinal)
            .Replace("{minimum}", minimum.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);
        return this with { Checks = Fill(Checks), MayBeValid = Fill(MayBeValid), Short = Fill(Short).Replace("{change}", "thay đổi", StringComparison.Ordinal), Must = Fill(Must), Unless = Fill(Unless) };
    }
}
