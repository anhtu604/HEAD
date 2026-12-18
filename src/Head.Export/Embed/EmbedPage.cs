using System.IO.Compression;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Domain.Js;

namespace Head.Export.Embed;

/// <summary>
/// Trang HTML nhúng web của HEAD 1.0 (hàm <c>Un</c>, <c>ba</c>, <c>Ca</c>): số liệu tổng hợp (<c>EmbedData</c>) nén gzip rồi
/// base64 trong một thẻ script, kèm mã chạy và kiểu chép nguyên văn từ HEAD 1.0 (runtime.js, style.css giữ nguyên văn để so
/// khớp), rồi vá phần vẽ bản đồ theo cách vẽ của giao diện (duyệt 15/12/2026, concept docs/concept/BanDoToanQuoc.html): ranh
/// tỉnh và đường bờ, lưới xã mảnh khi nhiều xã, đảo có nét cùng màu, khung riêng của đảo xa, tên quần đảo và Biển Đông. Người
/// xem lọc, vẽ biểu đồ ngay trên trang mà không cần máy chủ.
/// </summary>
public static class EmbedPage
{
    private static readonly Lazy<string> Head10Runtime = new(() => Resource("runtime.js"));
    private static readonly Lazy<string> Head10Style = new(() => Resource("style.css"));

    // Vẽ bản đồ: thay chuỗi đường xã và ô Côn Đảo của HEAD 1.0. Mỗi tỉnh vẽ nét ranh (hx-border) rồi xã (hx-unit, nét cùng màu tô
    // để lấp khe); nửa ngoài của nét ranh thành ranh tỉnh, đường bờ. Lưới xã (hx-gridl) ở trên, mảnh và nhạt khi trên 600 xã.
    // Đảo: xã trong khung riêng (không có khung bao b) hoặc đặc khu. Tên trong khung, nhãn là chữ cố định của HEAD.
    private const string MapDrawHead10 =
        """n.map.units.map((T,F)=>`<path data-i="${F}" d="${T.d}" fill-rule="evenodd" class="hx-unit"><title></title></path>`).join("")+(n.map.island?'<rect x="590" y="535" width="160" height="140" fill="none" stroke="#c9d2dd" rx="4"/><text x="600" y="552" font-size="11" fill="#6b7889">Côn Đảo*</text>':"")""";

    private const string MapDraw =
        """(m=>{const u=m.units,z=u.length>600,o=T=>!T.b||/^Đặc khu/.test(T.n);let s="";(m.insets||[]).forEach(b=>{s+=`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="8" fill="#f4f8fc" stroke="#c9d2dd"/><text x="${b.x+10}" y="${b.y+18}" class="hx-mlab" font-size="12">${b.title}*</text>`});let a=0;for(;a<u.length;){let e=a;for(;e<u.length&&u[e].p===u[a].p;)e++;for(let i=a;i<e;i++)s+=`<path d="${u[i].d}" class="hx-border"/>`;for(let i=a;i<e;i++)s+=`<path data-i="${i}" d="${u[i].d}" fill-rule="evenodd" class="hx-unit${o(u[i])?" hx-isle":""}"><title></title></path>`;a=e}s+=`<g class="hx-gridl${z?" hx-dense":""}">`;u.forEach(T=>{z&&o(T)||(s+=`<path d="${T.d}"/>`)});s+="</g>";(m.labels||[]).forEach(l=>{s+=l.kind==="sea"?`<text x="${l.x}" y="${l.y}" class="hx-mlab hx-sea" text-anchor="middle" font-size="14">${l.text}</text>`:`<text x="${l.x}" y="${l.y}" class="hx-mlab" text-anchor="middle" font-size="13">${l.text}${l.sub?`<tspan x="${l.x}" dy="13" font-size="10.5" opacity=".8">${l.sub}</tspan>`:""}</text>`});return s})(n.map)""";

    // Tô màu xã: nét cùng màu tô (lấp khe giữa các xã, đảo nhỏ không biến mất).
    private const string FillHead10 = """T.setAttribute("fill",D.inF?D.v===0?"#f1f3f5":yt.color(D.v):"url(#hxh)")""";

    private const string Fill = """(c=>{T.setAttribute("fill",c),T.setAttribute("stroke",c)})(D.inF?D.v===0?"#f1f3f5":yt.color(D.v):"url(#hxh)")""";

    private static readonly (string From, string To)[] RuntimePatches = [(MapDrawHead10, MapDraw), (FillHead10, Fill)];

    private static readonly (string From, string To)[] StylePatches =
    [
        (
            ".hivx .hx-unit{stroke:#fff;stroke-width:.9;vector-effect:non-scaling-stroke}",
            ".hivx .hx-unit{stroke-width:.5;stroke-linejoin:round;vector-effect:non-scaling-stroke}.hivx .hx-isle{stroke-width:1.4}"
            + ".hivx .hx-border{fill:none;stroke:#8da3b8;stroke-width:2.2;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}"
            + ".hivx .hx-gridl path{fill:none;stroke:#fff;stroke-width:.8;stroke-linejoin:round;vector-effect:non-scaling-stroke;pointer-events:none}"
            + ".hivx .hx-gridl.hx-dense path{stroke-width:.3;stroke-opacity:.5}"
            + ".hivx .hx-mlab{font-style:italic;font-weight:700;fill:#2f6694;pointer-events:none}.hivx .hx-sea{letter-spacing:3px;opacity:.5}"
        ),
    ];

    private static readonly Lazy<string> Runtime = new(() => Patch(Head10Runtime.Value, RuntimePatches));
    private static readonly Lazy<string> Style = new(() => Patch(Head10Style.Value, StylePatches));

    // LECH-27: các trang xuất từ HEAD 2.0 áp dụng mẫu số theo địa bàn đã xuất.
    private const string PopulationHead10 = "zzPop=(n,o)=>{if(!n.pop)return 0;";
    private const string PopulationByScope = PopulationHead10
        + "if(o.rg.active()||o.k.active())return 0;"
        + "if(n.pop.scopeValue!=null)return o.p.active()?0:n.pop.scopeValue;";
    private static readonly Lazy<string> ScopedPopulationRuntime = new(() =>
        Patch(Runtime.Value, [
            (PopulationHead10, PopulationByScope),
            // LECH-35. Giữ các ô tháng trước khi P cộng theo năm.
            ("function P(h,annual){", Resource("monthly.js") + "\nfunction P(h,annual){"),
            ("$.periodRisk=", "if(s.y1===s.y2)$.buckets=h;$.periodRisk="),
            ("t.hxSpecs=L,", "if($.buckets)monthlyCharts(L,$.buckets,months,s.y1,$.periodRisk);t.hxSpecs=L,"),
            ("${xt(L[nt])}", "${L[nt].type==='area'?monthlySvg(L[nt]):xt(L[nt])}"),
            ("Mẫu số: dân số các Tỉnh/TP đang chọn — dân số trung bình 2025 (Cục Thống kê) hoặc số đã nhập tay trong phần mềm khi xuất.",
             "Mẫu số: dân số của địa bàn đang chọn. Dưới cấp tỉnh chỉ dùng dân số nhập tay đúng địa bàn. Thiếu dân số thì hiển thị —."),
        ]));

    /// <summary>Mã chạy nguyên văn của HEAD 1.0 (so khớp).</summary>
    public static string Head10RuntimeScript => Head10Runtime.Value;

    /// <summary>Kiểu nguyên văn của HEAD 1.0 (so khớp).</summary>
    public static string Head10StyleSheet => Head10Style.Value;

    // Mỗi chỗ vá phải có đúng một lần trong văn bản gốc; không thì báo lỗi thay vì lặng lẽ bỏ qua.
    private static string Patch(string text, (string From, string To)[] patches)
    {
        foreach (var (from, to) in patches)
        {
            var at = text.IndexOf(from, StringComparison.Ordinal);
            if (at < 0 || text.IndexOf(from, at + 1, StringComparison.Ordinal) >= 0)
            {
                throw new InvalidOperationException("Không vá được mã của trang nhúng: chỗ vá không có đúng một lần.");
            }

            text = string.Concat(text.AsSpan(0, at), to, text.AsSpan(at + from.Length));
        }

        return text;
    }

    private static readonly JsonSerializerOptions Compact = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>Mã chạy của trang (<c>pa</c> đã vá phần vẽ bản đồ).</summary>
    public static string RuntimeScript => Runtime.Value;

    /// <summary>Kiểu của trang (<c>ma</c> đã vá phần vẽ bản đồ).</summary>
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
    public static string Snippet(JsonObject data, bool enforcePopulationScope = false) =>
        "<div class=\"hivx\" data-hivx><style>" + StyleSheet + "</style><div class=\"hx-body\"></div>"
        + "<script type=\"application/octet-stream\" class=\"hivx-gz\">" + Pack(data) + "</script><script>"
        + (enforcePopulationScope ? ScopedPopulationRuntime.Value : RuntimeScript) + "</script></div>";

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
