using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Intake;

namespace Head.App;

/// <summary>
/// Quyết định gỡ trùng đã lưu và thiết lập "Giữ ca phụ" (concept docs/concept/ChatLuongDot2.html, duyệt 15/12/2026), đọc
/// trên luồng giao diện rồi đưa vào bước nạp ở luồng nền.
/// </summary>
/// <remarks>
/// Mỗi quyết định là một dòng của <c>dedup_decisions</c>, khóa là HMAC (khóa con sinh từ DEK) của chuỗi mô tả cặp, nên tệp
/// cấu hình xuất ra sau này không chứa mã bệnh nhân: <c>code|bước|mã A|mã B</c> (Mã bệnh nhân đã chuẩn hóa, mã nhỏ trước;
/// áp lại cho mọi tệp HIV INFO có hai mã đó) hoặc, khi một dòng thiếu mã hay hai dòng cùng mã,
/// <c>row|bộ dữ liệu|bước|dòng A|dòng B</c> (chỉ áp cho bộ dữ liệu đó). Phần lựa chọn ghi loại và bước, với cặp theo dòng
/// thêm số bộ dữ liệu và hai số dòng.
/// </remarks>
/// <param name="KeepSecondary">Giữ ca phụ khi phân tích.</param>
/// <param name="CodeKeys">Khóa của các quyết định theo cặp Mã bệnh nhân.</param>
/// <param name="RowPairs">Quyết định theo cặp dòng, kèm bộ dữ liệu.</param>
/// <param name="Stamp">Dấu của thiết lập: rỗng khi không giữ ca phụ và chưa có quyết định nào (như lúc nạp tệp).</param>
internal sealed record DedupSettings(
    bool KeepSecondary, IReadOnlySet<string> CodeKeys, IReadOnlyList<(long Dataset, DedupPair Pair)> RowPairs, string Stamp)
{
    public const string KeepSecondaryKey = "analysis.keepSecondary";

    /// <summary>Đọc từ CSDL (luồng giao diện).</summary>
    public static DedupSettings Read(HeadDatabase db)
    {
        ArgumentNullException.ThrowIfNull(db);
        var keep = db.Settings.Get(KeepSecondaryKey) is { } stored && JsonNode.Parse(stored) is JsonValue v
            && v.TryGetValue<string>(out var s) && s == "on";
        var all = db.DedupDecisions.All();
        var codeKeys = new HashSet<string>(StringComparer.Ordinal);
        var rowPairs = new List<(long, DedupPair)>();
        foreach (var (key, choice) in all)
        {
            if (JsonNode.Parse(choice) is not JsonObject o || o["step"]?.GetValue<string>() is not { } step)
            {
                continue;
            }

            switch (o["kind"]?.GetValue<string>())
            {
                case "code":
                    codeKeys.Add(key);
                    break;
                case "row" when o["dataset"]?.GetValue<long>() is { } dataset && o["a"]?.GetValue<int>() is { } a
                    && o["b"]?.GetValue<int>() is { } b:
                    rowPairs.Add((dataset, DedupDecisions.Pair(step, a, b)));
                    break;
            }
        }

        var stamp = !keep && all.Count == 0
            ? ""
            : (keep ? "1:" : "0:") + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join("\n", all.Keys.Order(StringComparer.Ordinal)))));
        return new DedupSettings(keep, codeKeys, rowPairs, stamp);
    }

    /// <summary>Số quyết định đã lưu.</summary>
    public int Count => CodeKeys.Count + RowPairs.Count;

    /// <summary>Quyết định của bộ dữ liệu <paramref name="datasetId"/> cho bước nạp; null khi không có quyết định nào.</summary>
    /// <param name="datasetId">Bộ HIV INFO đang dùng.</param>
    /// <param name="hmac">Khóa HMAC của một chuỗi mô tả cặp (<c>SessionManager.DedupGroupKey</c>).</param>
    public DedupDecisions? Decisions(long datasetId, Func<string, string> hmac)
    {
        var rows = RowPairs.Where(r => r.Dataset == datasetId).Select(r => r.Pair).ToList();
        if (CodeKeys.Count == 0 && rows.Count == 0)
        {
            return null;
        }

        var keys = CodeKeys;
        return new DedupDecisions((step, a, b) => keys.Contains(hmac(CodeText(step, a, b))), rows);
    }

    /// <summary>Các dòng cần ghi cho những cặp loại trừ mới, theo mã bệnh nhân (đã chuẩn hóa) của từng dòng.</summary>
    /// <param name="datasetId">Bộ dữ liệu của các số dòng.</param>
    /// <param name="pairs">Cặp loại trừ theo số dòng.</param>
    /// <param name="normCodeOf">Mã bệnh nhân đã chuẩn hóa (<see cref="DedupDecisions.NormCode"/>) của một dòng.</param>
    /// <param name="hmac">Khóa HMAC.</param>
    public static IReadOnlyList<KeyValuePair<string, string>> Entries(
        long datasetId, IEnumerable<DedupPair> pairs, Func<int, string> normCodeOf, Func<string, string> hmac)
    {
        ArgumentNullException.ThrowIfNull(pairs);
        ArgumentNullException.ThrowIfNull(normCodeOf);
        ArgumentNullException.ThrowIfNull(hmac);
        var output = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var p in pairs)
        {
            var ca = normCodeOf(p.SrcA);
            var cb = normCodeOf(p.SrcB);
            if (ca.Length > 0 && cb.Length > 0 && ca != cb)
            {
                var (lo, hi) = string.CompareOrdinal(ca, cb) < 0 ? (ca, cb) : (cb, ca);
                output[hmac(CodeText(p.Step, lo, hi))] = new JsonObject { ["kind"] = "code", ["step"] = p.Step }.ToJsonString();
            }
            else
            {
                var pair = DedupDecisions.Pair(p.Step, p.SrcA, p.SrcB);
                output[hmac($"row|{datasetId}|{pair.Step}|{pair.SrcA}|{pair.SrcB}")] = new JsonObject
                {
                    ["kind"] = "row",
                    ["dataset"] = datasetId,
                    ["step"] = pair.Step,
                    ["a"] = pair.SrcA,
                    ["b"] = pair.SrcB,
                }.ToJsonString();
            }
        }

        return [.. output];
    }

    private static string CodeText(string step, string lo, string hi) => $"code|{step}|{lo}|{hi}";
}
