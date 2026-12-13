using System.IO.Compression;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Domain.Js;

namespace Head.Export.Embed;

/// <summary>
/// Trang HTML nhúng web của HEAD 1.0 (hàm <c>Un</c>, <c>ba</c>, <c>Ca</c>): số liệu tổng hợp (<c>EmbedData</c>) nén gzip rồi
/// base64 trong một thẻ script, kèm mã chạy và kiểu chép nguyên văn từ HEAD 1.0. Người xem lọc, vẽ biểu đồ ngay trên trang
/// mà không cần máy chủ.
/// </summary>
public static class EmbedPage
{
    private static readonly Lazy<string> Runtime = new(() => Resource("runtime.js"));
    private static readonly Lazy<string> Style = new(() => Resource("style.css"));

    private static readonly JsonSerializerOptions Compact = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>Mã chạy của trang (<c>pa</c>).</summary>
    public static string RuntimeScript => Runtime.Value;

    /// <summary>Kiểu của trang (<c>ma</c>).</summary>
    public static string StyleSheet => Style.Value;

    private static string Resource(string name)
    {
        using var s = typeof(EmbedPage).Assembly.GetManifestResourceStream("Head.Export.Embed." + name)
            ?? throw new InvalidOperationException("Thiếu tài nguyên " + name);
        using var reader = new StreamReader(s, new UTF8Encoding(false));
        return reader.ReadToEnd();
    }

    /// <summary><c>xa</c>: JSON của số liệu nén gzip rồi mã base64.</summary>
    public static string Pack(JsonObject data)
    {
        var json = Encoding.UTF8.GetBytes(data.ToJsonString(Compact));
        using var buffer = new MemoryStream();
        using (var gzip = new GZipStream(buffer, CompressionLevel.SmallestSize, leaveOpen: true))
        {
            gzip.Write(json);
        }

        return Convert.ToBase64String(buffer.GetBuffer(), 0, (int)buffer.Length);
    }

    /// <summary>Đọc lại số liệu từ phần base64 (kiểm tra trang trước khi lưu, phép thử).</summary>
    public static JsonObject Unpack(string base64)
    {
        using var gzip = new GZipStream(new MemoryStream(Convert.FromBase64String(base64)), CompressionMode.Decompress);
        return JsonNode.Parse(gzip)!.AsObject();
    }

    /// <summary>Mã nhúng (<c>ft</c>): dán vào khối HTML của trang web; trang phải cho phép JavaScript.</summary>
    public static string Snippet(JsonObject data) =>
        "<div class=\"hivx\" data-hivx><style>" + StyleSheet + "</style><div class=\"hx-body\"></div>"
        + "<script type=\"application/octet-stream\" class=\"hivx-gz\">" + Pack(data) + "</script><script>" + RuntimeScript + "</script></div>";

    /// <summary>Trang HTML đứng riêng (<c>ba</c>): mở trực tiếp hoặc nhúng bằng iframe.</summary>
    public static string Html(string title, string snippet) =>
        "<!doctype html><html lang=\"vi\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
        + "<title>" + Escape(title) + "</title><style>body{margin:0;padding:20px 16px;background:#f6f8fa}</style></head><body>\n"
        + snippet + "\n</body></html>";

    /// <summary>Tên tệp: HIV_Dashboard_Nhung_Web_yyyymmdd.html theo ngày giờ Việt Nam.</summary>
    public static string FileName(double createdUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(createdUtcMs));
        return $"HIV_Dashboard_Nhung_Web_{f.Year:0000}{f.Month + 1:00}{f.Day:00}.html";
    }

    /// <summary><c>M</c>: thoát &amp; &lt; &gt; " ' của HTML.</summary>
    public static string Escape(string s) =>
        s.Replace("&", "&amp;", StringComparison.Ordinal).Replace("<", "&lt;", StringComparison.Ordinal).Replace(">", "&gt;", StringComparison.Ordinal)
            .Replace("\"", "&quot;", StringComparison.Ordinal).Replace("'", "&#39;", StringComparison.Ordinal);
}
