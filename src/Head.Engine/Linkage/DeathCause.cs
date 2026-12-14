using System.Text.RegularExpressions;
using Head.Domain.Js;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Linkage;

/// <summary>Nhóm nguyên nhân tử vong đề xuất: mã nhóm, tên nhóm, nguồn suy ra (Nguyên nhân A6, Nhóm Mã VN, ICD), cần xác minh.</summary>
public sealed record DeathCauseResult(int Id, string Label, string Source, bool NeedsReview);

/// <summary>
/// Ánh xạ nguyên nhân tử vong của Sổ A6 sang 15 nhóm của HIV INFO như <c>mapDeathCause</c> của HEAD 1.0: từ mã ICD (kể cả
/// khoảng mã "A15-A19"), từ chữ của nguyên nhân, từ nhóm "Mã VN" (số nhóm và tên nhóm); chữ được ưu tiên khi mã không
/// đủ cụ thể.
/// </summary>
public static class DeathCause
{
    /// <summary>15 nhóm nguyên nhân tử vong của HIV INFO (<c>DEATH_CAUSES</c>).</summary>
    public static readonly string[] Labels =
    [
        "Không rõ", "AIDS", "Hay sốt về buổi chiều tối", "Sốc do sử dụng ma túy quá liều", "Tiêu chảy kéo dài",
        "Ho kéo dài > 1 tháng", "Viêm phổi", "Lao", "Khác (Ghi rõ)", "Zona", "Hạch toàn thân",
        "Sút cân > 10%", "Bệnh khác", "Tự tử", "Tai nạn",
    ];

    private static readonly (Regex Pattern, int Id)[] IcdRules =
    [
        (JsRegex.Create(@"^B2[0-4]$"), 1),
        (JsRegex.Create(@"^A1[5-9]$"), 7),
        (JsRegex.Create(@"^J1[2-8]$"), 6),
        (JsRegex.Create(@"^B02$"), 9),
        (JsRegex.Create(@"^X[67]\d$|^X8[0-4]$|^Y87\.0$"), 13),
        (JsRegex.Create(@"^V\d\d$|^W\d\d$|^X[0-3]\d$|^X4[5-9]$|^X5\d$|^Y85$|^Y86$"), 14),
        (JsRegex.Create(@"^R59\.1$"), 10),
        (JsRegex.Create(@"^R9[5-9]$|^Y1\d$|^Y2\d$|^Y3[0-4]$"), 0),
        (JsRegex.Create(@"^(?:[A-HI-NP-Q]\d{2}|O\d{2})$"), 12),
    ];

    private static readonly (Regex Pattern, int Id)[] CauseText =
    [
        (JsRegex.Create("khong ro|khong xac dinh|chua ro"), 0),
        (JsRegex.Create("tu tu|tu sat|tu gay hai"), 13),
        (JsRegex.Create("(qua lieu|soc).*(ma tuy|heroin|opioid)|(ma tuy|heroin|opioid).*qua lieu"), 3),
        (JsRegex.Create(@"\baids\b|benh (?:do|lien quan) hiv"), 1),
        (JsRegex.Create(@"^(?:benh )?lao\b|mac lao|tu vong do lao"), 7),
        (JsRegex.Create("viem phoi"), 6),
        (JsRegex.Create(@"\bzona\b|herpes zoster"), 9),
        (JsRegex.Create("sot.*chieu toi"), 2),
        (JsRegex.Create("tieu chay keo dai"), 4),
        (JsRegex.Create("ho keo dai.*1 thang"), 5),
        (JsRegex.Create("hach toan than"), 10),
        (JsRegex.Create(@"sut can.*10\s*%"), 11),
        (JsRegex.Create("tai nan"), 14),
        (JsRegex.Create("benh (ly )?khac"), 12),
        (JsRegex.Create(@"^khac\b"), 8),
    ];

    private static readonly Regex VnGroup = JsRegex.Create(@"^(\d+)\s*\.\s*([^()]*)");
    private static readonly Regex Codes = JsRegex.Create(@"\b([A-Z]\d{2}(?:\.[A-Z0-9]{1,4})?)(?:\s*[-–—]\s*([A-Z]\d{2}(?:\.[A-Z0-9]{1,4})?))?\b");
    private static readonly Regex KnownGroupNumber = JsRegex.Create("^(40|51|79)$");
    private static readonly Regex KnownGroupName = JsRegex.Create("mach mau nao|suy than|tuoi gia");

    private static int? Describe(string value)
    {
        var folded = Fold(value);
        foreach (var (pattern, id) in CauseText)
        {
            if (pattern.IsMatch(folded))
            {
                return id;
            }
        }

        return null;
    }

    private static int? ByCategory(string code)
    {
        var head = JsString.Slice(code, 0, 3);
        foreach (var (pattern, id) in IcdRules)
        {
            if (pattern.IsMatch(code) || pattern.IsMatch(head))
            {
                return id;
            }
        }

        return null;
    }

    private static int Rank(string code) => ((code[0] - 65) * 100) + int.Parse(code.AsSpan(1, 2), System.Globalization.CultureInfo.InvariantCulture);

    /// <summary><c>mapDeathCause(icd, cause)</c>.</summary>
    public static DeathCauseResult Map(string? icd, string? cause)
    {
        var raw = Clean(icd);
        var group = VnGroup.Match(raw);
        var codes = new List<string>();
        foreach (Match m in Codes.Matches(JsString.ToUpper(raw)))
        {
            var from = m.Groups[1].Value;
            codes.Add(from);
            if (!m.Groups[2].Success)
            {
                continue;
            }

            var to = m.Groups[2].Value;
            for (var position = Rank(from) + 1; position < Rank(to); position++)
            {
                codes.Add(((char)(65 + (position / 100))).ToString() + (position % 100).ToString("00", System.Globalization.CultureInfo.InvariantCulture));
            }

            codes.Add(to);
        }

        // new Set(codes.map(byCategory)): mã không thuộc nhóm nào cũng là một phần tử (undefined).
        var categories = codes.Select(ByCategory).Distinct().ToList();
        var byCode = categories.Count == 1 ? categories[0] : null;
        var byText = Describe(cause ?? "");
        var knownVnGroup = group.Success && KnownGroupNumber.IsMatch(group.Groups[1].Value) && KnownGroupName.IsMatch(Fold(group.Groups[2].Value));
        var byVn = group.Success ? Describe(group.Groups[2].Value) ?? (knownVnGroup ? 12 : null) : null;
        var specific = byText ?? byVn;
        var useText = specific is not null && (byCode is null || byCode == 12 || (specific == 3 && byCode is 14 or 0));
        var id = (useText ? specific : byCode) ?? 0;
        var source = useText ? byText is not null ? "Nguyên nhân A6" : "Nhóm Mã VN" : byCode is not null ? "ICD" : "";
        return new DeathCauseResult(id, Labels[id], source,
            id == 0 || id == 12 || categories.Count > 1 || (byCode is not null && specific is not null && byCode != specific));
    }
}
