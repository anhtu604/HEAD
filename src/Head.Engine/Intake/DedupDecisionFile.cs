using System.Globalization;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Text;

namespace Head.Engine.Intake;

/// <summary>Tệp không đọc được như tệp quyết định gỡ trùng; thông báo giống HEAD 1.0.</summary>
public sealed class DedupDecisionFileException(string message) : Exception(message);

/// <summary>Kết quả nạp tệp quyết định gỡ trùng.</summary>
/// <param name="Exclusions">Cặp loại trừ theo số dòng của dữ liệu đang có.</param>
/// <param name="Matched">Số quyết định khớp được (cả hai mã có trong dữ liệu).</param>
/// <param name="Unmatched">Số quyết định không khớp.</param>
/// <param name="Total">Số quyết định trong tệp.</param>
public sealed record DedupImportResult(IReadOnlyList<DedupPair> Exclusions, int Matched, int Unmatched, int Total);

/// <summary>
/// Tệp quyết định gỡ trùng (<c>HEAD_quyet_dinh_go_trung_yyyymmdd.json</c>), chép <c>serializeDecisions</c> và
/// <c>resolveImportedDecisions</c> của <c>HEADDedup</c> (legacy/src/app.js): mỗi quyết định là bước gộp và cặp Mã bệnh nhân.
/// </summary>
public static class DedupDecisionFile
{
    public const string Schema = "head-dedup-exclusions";

    private static readonly JsonSerializerOptions Indented = new()
    {
        WriteIndented = true,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>Tên tệp theo ngày (giờ Việt Nam) như HEAD 1.0.</summary>
    public static string FileName(DateOnly day) => $"HEAD_quyet_dinh_go_trung_{day:yyyyMMdd}.json";

    /// <summary>
    /// <c>serializeDecisions</c>: các cặp loại trừ thành quyết định theo Mã bệnh nhân. Bỏ cặp thiếu mã (đếm vào
    /// <c>Skipped</c>), cặp cùng mã và cặp lặp; mã nhỏ hơn (sau khi chuẩn hóa) đứng trước.
    /// </summary>
    /// <param name="exclusions">Cặp loại trừ (đã sắp như <see cref="DedupDecisions.Merge"/>).</param>
    /// <param name="codeOf">Mã bệnh nhân gốc của một dòng; rỗng khi không có.</param>
    /// <param name="exportedAt">Thời điểm xuất.</param>
    public static (JsonObject Payload, int Skipped) Serialize(
        IEnumerable<DedupPair> exclusions, Func<int, string> codeOf, DateTimeOffset exportedAt)
    {
        ArgumentNullException.ThrowIfNull(exclusions);
        ArgumentNullException.ThrowIfNull(codeOf);
        var decisions = new JsonArray();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var skipped = 0;
        foreach (var item in exclusions)
        {
            if (!DedupDecisions.Steps.Contains(item.Step))
            {
                continue;
            }

            var codeA = TextNormalizer.Clean(codeOf(item.SrcA));
            var codeB = TextNormalizer.Clean(codeOf(item.SrcB));
            if (codeA.Length == 0 || codeB.Length == 0)
            {
                skipped++;
                continue;
            }

            var na = DedupDecisions.NormCode(codeA);
            var nb = DedupDecisions.NormCode(codeB);
            if (na == nb)
            {
                continue;
            }

            var (first, second) = string.CompareOrdinal(na, nb) < 0 ? (codeA, codeB) : (codeB, codeA);
            if (!seen.Add($"{item.Step}|{DedupDecisions.NormCode(first)}|{DedupDecisions.NormCode(second)}"))
            {
                continue;
            }

            decisions.Add(new JsonObject { ["step"] = item.Step, ["patientCodeA"] = first, ["patientCodeB"] = second });
        }

        var payload = new JsonObject
        {
            ["schema"] = Schema,
            ["version"] = 1,
            ["exportedAt"] = exportedAt.UtcDateTime.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture),
            ["decisions"] = decisions,
        };
        return (payload, skipped);
    }

    /// <summary>Nội dung tệp: <c>JSON.stringify(payload, null, 2) + "\n"</c>.</summary>
    public static string Text(JsonObject payload) => payload.ToJsonString(Indented).ReplaceLineEndings("\n") + "\n";

    /// <summary>
    /// <c>resolveImportedDecisions</c>: khớp quyết định của tệp với các dòng đang có theo Mã bệnh nhân đã chuẩn hóa; một mã
    /// khớp nhiều dòng thì loại trừ mọi cặp.
    /// </summary>
    /// <param name="text">Nội dung tệp.</param>
    /// <param name="codes">Mã bệnh nhân gốc của từng dòng (đã loại ca phụ), theo thứ tự của <paramref name="srcs"/>.</param>
    /// <param name="srcs">Số dòng nguồn.</param>
    /// <param name="hasCodeColumn">Tệp HIV INFO có cột Mã bệnh nhân.</param>
    public static DedupImportResult Resolve(string text, IReadOnlyList<string?> codes, IReadOnlyList<int> srcs, bool hasCodeColumn)
    {
        ArgumentNullException.ThrowIfNull(codes);
        ArgumentNullException.ThrowIfNull(srcs);
        JsonNode? root;
        try
        {
            root = JsonNode.Parse(text);
        }
        catch (JsonException)
        {
            // JSON.parse ném SyntaxError; HEAD 1.0 hiện thông báo của lỗi đó, HEAD 2.0 dùng câu chung.
            throw new DedupDecisionFileException("Tệp không phải JSON hợp lệ.");
        }

        if (root is not JsonObject payload || payload["schema"] is not JsonValue schema
            || !schema.TryGetValue<string>(out var s) || s != Schema || payload["decisions"] is not JsonArray list)
        {
            throw new DedupDecisionFileException("Tệp JSON không đúng định dạng quyết định gỡ trùng của HEAD.");
        }

        if (!hasCodeColumn)
        {
            throw new DedupDecisionFileException("File HIV INFO hiện tại không có cột Mã bệnh nhân để khớp quyết định gỡ trùng.");
        }

        var codeToSrcs = new Dictionary<string, List<int>>(StringComparer.Ordinal);
        for (var i = 0; i < codes.Count; i++)
        {
            var code = DedupDecisions.NormCode(codes[i]);
            if (code.Length == 0)
            {
                continue;
            }

            if (!codeToSrcs.TryGetValue(code, out var l))
            {
                codeToSrcs[code] = l = [];
            }

            l.Add(srcs[i]);
        }

        var found = new List<DedupPair>();
        int matched = 0, unmatched = 0;
        foreach (var dec in list)
        {
            if (dec is not JsonObject d || d["step"] is not JsonValue sv || !sv.TryGetValue<string>(out var step)
                || !DedupDecisions.Steps.Contains(step))
            {
                unmatched++;
                continue;
            }

            if (!codeToSrcs.TryGetValue(DedupDecisions.NormCode(JsText(d["patientCodeA"])), out var srcsA)
                || !codeToSrcs.TryGetValue(DedupDecisions.NormCode(JsText(d["patientCodeB"])), out var srcsB))
            {
                unmatched++;
                continue;
            }

            var any = false;
            foreach (var a in srcsA)
            {
                foreach (var b in srcsB)
                {
                    if (a != b)
                    {
                        found.Add(DedupDecisions.Pair(step, a, b));
                        any = true;
                    }
                }
            }

            if (any)
            {
                matched++;
            }
            else
            {
                unmatched++;
            }
        }

        return new DedupImportResult(DedupDecisions.Merge(found), matched, unmatched, list.Count);
    }

    /// <summary><c>String(val ?? "")</c> cho giá trị JSON: chuỗi, số, true/false; null và thiếu là rỗng.</summary>
    private static string JsText(JsonNode? node) => node switch
    {
        null => "",
        JsonValue v when v.TryGetValue<string>(out var str) => str,
        JsonValue v when v.TryGetValue<bool>(out var b) => b ? "true" : "false",
        JsonValue v => v.ToJsonString(),
        JsonArray a => string.Join(",", a.Select(JsText)),
        _ => "[object Object]",
    };
}
