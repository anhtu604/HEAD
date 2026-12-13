using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;

namespace Head.Export.Nd30;

/// <summary>
/// Phép tính kiểu JS trên số liệu báo cáo dạng JSON, như các mô-đun báo cáo NĐ30 của HEAD 1.0 đọc đối tượng số liệu: giá trị
/// đúng/sai, <c>Number(x)</c>, <c>String(x)</c>, <c>cleanSpaces</c>. JSON không phân biệt <c>undefined</c> với <c>null</c>:
/// cả hai là null ở đây và được hiểu là <c>undefined</c> (số liệu của HEAD 1.0 chỉ có <c>null</c> ở những chỗ được kiểm tra
/// <c>!= null</c>, <c>??</c> hoặc <c>||</c>, nên hai cách hiểu cho cùng kết quả).
/// </summary>
public static partial class JsNode
{
    /// <summary>Thuộc tính của đối tượng (<c>o?.name</c>); null khi không phải đối tượng.</summary>
    public static JsonNode? Get(JsonNode? o, string name) => o is JsonObject obj ? obj[name] : null;

    /// <summary>Phần tử của mảng (<c>a?.[i]</c>); null khi không phải mảng hoặc ngoài mảng.</summary>
    public static JsonNode? At(JsonNode? a, int i) => a is JsonArray arr && i >= 0 && i < arr.Count ? arr[i] : null;

    /// <summary><c>Array.isArray(x)</c>.</summary>
    public static bool IsArray(JsonNode? n) => n is JsonArray;

    /// <summary>Mảng (rỗng khi không phải mảng).</summary>
    public static IReadOnlyList<JsonNode?> Items(JsonNode? n) => n is JsonArray a ? [.. a] : [];

    public static bool IsString(JsonNode? n) => n is JsonValue v && v.GetValueKind() == JsonValueKind.String;

    /// <summary><c>typeof x === "number"</c>.</summary>
    public static bool IsNumber(JsonNode? n) => n is JsonValue v && v.GetValueKind() == JsonValueKind.Number;

    /// <summary>Giá trị đúng/sai của JS: null, false, 0, NaN, chuỗi rỗng là sai; đối tượng, mảng luôn đúng.</summary>
    public static bool Truthy(JsonNode? n) => n switch
    {
        null => false,
        JsonValue v => v.GetValueKind() switch
        {
            JsonValueKind.String => v.GetValue<string>().Length > 0,
            JsonValueKind.Number => Raw(v) is var d && d != 0 && !double.IsNaN(d),
            JsonValueKind.True => true,
            _ => false,
        },
        _ => true,
    };

    /// <summary><c>Number(x)</c>; null (undefined) là NaN.</summary>
    public static double Number(JsonNode? n) => n switch
    {
        null => double.NaN,
        JsonValue v => v.GetValueKind() switch
        {
            JsonValueKind.Number => Raw(v),
            JsonValueKind.String => JsString.ToNumber(v.GetValue<string>()),
            JsonValueKind.True => 1,
            JsonValueKind.False => 0,
            _ => double.NaN,
        },
        JsonArray => JsString.ToNumber(Str(n)),
        _ => double.NaN,
    };

    /// <summary><c>Number(x || 0)</c>.</summary>
    public static double NumberOr0(JsonNode? n) => Truthy(n) ? Number(n) : 0;

    /// <summary><c>String(x)</c>; null (undefined) là "undefined".</summary>
    public static string Str(JsonNode? n) => n switch
    {
        null => "undefined",
        JsonValue v => v.GetValueKind() switch
        {
            JsonValueKind.String => v.GetValue<string>(),
            JsonValueKind.Number => JsNumber.ToString(Raw(v)),
            JsonValueKind.True => "true",
            JsonValueKind.False => "false",
            _ => "null",
        },
        JsonArray a => string.Join(",", a.Select(x => x is null ? "" : Str(x))),
        _ => "[object Object]",
    };

    /// <summary><c>String(x ?? "")</c>.</summary>
    public static string StrOrEmpty(JsonNode? n) => n is null ? "" : Str(n);

    /// <summary><c>x || fallback</c> khi kết quả dùng làm chuỗi: <c>String(x || fallback)</c>.</summary>
    public static string StrOr(JsonNode? n, string fallback) => Truthy(n) ? Str(n) : fallback;

    /// <summary><c>cleanSpaces</c> của các mô-đun báo cáo: <c>String(x ?? "").replace(/\s+/g, " ").trim()</c>.</summary>
    public static string CleanSpaces(JsonNode? n) => CleanSpaces(StrOrEmpty(n));

    public static string CleanSpaces(string s) => JsString.Trim(Spaces().Replace(s, " "));

    /// <summary>Số của ô JSON (số nguyên hoặc thực).</summary>
    private static double Raw(JsonValue v)
    {
        if (v.TryGetValue<double>(out var d))
        {
            return d;
        }

        if (v.TryGetValue<long>(out var l))
        {
            return l;
        }

        if (v.TryGetValue<int>(out var i))
        {
            return i;
        }

        return double.Parse(v.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture);
    }

    [GeneratedRegex(JsString.Ws + "+")]
    private static partial Regex Spaces();
}
