using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Engine.Linkage;

namespace Head.App;

/// <summary>Tham số của <c>link.rows</c>: danh sách, bộ lọc, vị trí và số dòng của trang.</summary>
internal sealed record LinkRowsRequest(string List, string Filter, int Offset, int Limit)
{
    /// <summary>Số dòng tối đa của một trang.</summary>
    public const int MaxLimit = 200;

    public static readonly IReadOnlySet<string> Lists =
        new HashSet<string>(StringComparer.Ordinal) { "compare", "cmnd9", "mismatch", "unmatched", "identities", "opcDeaths", "deaths" };

    public static LinkRowsRequest Parse(JsonNode? p)
    {
        var list = LinkRequest.Text(p?["list"], "Danh sách");
        if (!Lists.Contains(list))
        {
            throw LinkRequest.Invalid("Danh sách không hợp lệ.");
        }

        var filter = LinkRequest.Text(p?["filter"], "Bộ lọc");
        var valid = list switch
        {
            "compare" => filter is "" or "permanent" or "current" or "risk" or "dxDate" or "tier1" or "tier2" or "tier3" or "tier4" or "tier5",
            "unmatched" => filter is "" or "hiv" or "hmed" or "ambiguous",
            "deaths" => LinkBridge.DeathScopes.Contains(filter),
            _ => filter.Length == 0,
        };
        if (!valid)
        {
            throw LinkRequest.Invalid("Bộ lọc không hợp lệ.");
        }

        return new LinkRowsRequest(list, filter, Int(p?["offset"], 0, int.MaxValue, 0), Int(p?["limit"], 1, MaxLimit, 50));
    }

    private static int Int(JsonNode? node, int min, int max, int fallback) => node switch
    {
        null => fallback,
        JsonValue v when v.TryGetValue<int>(out var n) && n >= min && n <= max => n,
        _ => throw LinkRequest.Invalid("Vị trí trang không hợp lệ."),
    };
}

/// <summary>
/// Danh sách từng dòng của màn Ghép nối và Tử vong A6, theo trang (<c>link.rows</c>). <c>link.run</c> chỉ trả số đếm: ở cỡ
/// 200.000 hồ sơ HIV INFO, gửi đủ các danh sách một lần là gần 200 MB JSON qua cầu nối (đo ở bước G6). Bộ lọc như HEAD 1.0:
/// cảnh báo và tầng của bảng so sánh (<c>renderComparison</c>), lệch tử vong hai nguồn (<c>isTwoSourceDeathDiscrepancy</c>),
/// phạm vi của danh sách rà soát tử vong (<c>deathMatches</c>, thêm "nguyên nhân cần xem lại" của concept).
/// </summary>
internal sealed partial class LinkBridge
{
    private const string Ambiguous = "Khớp nhiều – cần xác minh";

    /// <summary>Các phạm vi của danh sách rà soát tử vong ("" là tất cả).</summary>
    public static readonly IReadOnlyList<string> DeathScopes =
        ["", "death", "a6", "alerts", "verify", "lost", "cause", "TH1", "TH2", "TH3", "TH4", "TH5", "TH6"];

    private static readonly (string Key, string Flag)[] Warnings =
    [
        ("permanent", LinkCheck.Flags.Permanent),
        ("current", LinkCheck.Flags.Current),
        ("risk", LinkCheck.Flags.Risk),
        ("dxDate", LinkCheck.Flags.DxDate),
    ];

    /// <summary>Một trang của danh sách: tổng số dòng theo bộ lọc và các dòng từ <c>offset</c>.</summary>
    internal static JsonObject RowsJson(LinkSnapshot s, LinkRowsRequest r)
    {
        IEnumerable<JsonNode> Page<T>(IEnumerable<T> items, Func<T, JsonNode> row, out int total)
        {
            var list = items as IReadOnlyList<T> ?? [.. items];
            total = list.Count;
            return list.Skip(r.Offset).Take(r.Limit).Select(row);
        }

        int total;
        var rows = r.List switch
        {
            "compare" => Page(s.Comparisons.Where(c => CompareMatches(c, r.Filter)), c => ComparisonJson(s, c), out total),
            "mismatch" => Page(s.Comparisons.Where(c => c.Check.StatusFlags.Count > 0), c => ComparisonJson(s, c), out total),
            "cmnd9" => Page(s.Patients.Where(p => p.IdCheck.Kind == "CMND9"), p => Cmnd9Json(s, p), out total),
            "identities" => Page(s.Patients.Where(IdentityNeedsReview), IdentityJson, out total),
            "unmatched" => Page(s.Combined.Where(u => UnmatchedMatches(u, r.Filter)), u => UnmatchedJson(s, u), out total),
            "opcDeaths" => Page(s.Deaths.Cases.Where(IsTwoSourceDiscrepancy), c => DeathCaseJson(s, c), out total),
            _ => Page(s.Deaths.Cases.Where(c => DeathMatches(c, r.Filter)), c => DeathCaseJson(s, c), out total),
        };
        return new JsonObject
        {
            ["list"] = r.List,
            ["filter"] = r.Filter,
            ["total"] = total,
            ["offset"] = r.Offset,
            ["rows"] = new JsonArray([.. rows.Select(x => (JsonNode?)x)]),
        };
    }

    /// <summary>Số dòng của từng danh sách và bộ lọc, cho các nút, ô chọn và việc cần làm của hai màn.</summary>
    private static JsonObject CountsJson(LinkSnapshot s)
    {
        var deaths = s.Deaths.Cases;
        return new JsonObject
        {
            ["pairs"] = s.Comparisons.Count,
            ["warnings"] = new JsonObject([.. Warnings.Select(w => KeyValuePair.Create(w.Key, (JsonNode?)s.Comparisons.Count(c => c.Check.Flags.Contains(w.Flag))))]),
            ["cmnd9"] = s.Patients.Count(p => p.IdCheck.Kind == "CMND9"),
            ["mismatch"] = s.Comparisons.Count(c => c.Check.StatusFlags.Count > 0),
            ["identities"] = s.Patients.Count(IdentityNeedsReview),
            ["unmatched"] = new JsonObject([.. new[] { "", "hiv", "hmed", "ambiguous" }
                .Select(f => KeyValuePair.Create(f, (JsonNode?)s.Combined.Count(u => UnmatchedMatches(u, f))))]),
            ["opcDeaths"] = new JsonObject
            {
                ["matchedTwo"] = deaths.Count(c => c.DeathEvidence && c.HivStatus == "Tử vong" && c.HmedStatus == "Tử vong"),
                ["discrepancies"] = deaths.Count(IsTwoSourceDiscrepancy),
            },
            ["deathScopes"] = new JsonObject([.. DeathScopes.Select(scope => KeyValuePair.Create(scope, (JsonNode?)deaths.Count(c => DeathMatches(c, scope))))]),
        };
    }

    private static bool CompareMatches(LinkComparison c, string filter)
    {
        if (filter.Length == 0)
        {
            return true;
        }

        foreach (var (key, flag) in Warnings)
        {
            if (key == filter)
            {
                return c.Check.Flags.Contains(flag);
            }
        }

        return "tier" + c.Tier == filter;
    }

    private static bool IsAmbiguous(CombinedRow u) => u.Nhom.StartsWith("Khớp nhiều", StringComparison.Ordinal);

    private static bool UnmatchedMatches(CombinedRow u, string filter) =>
        (u.HivIdx is null || u.HmedIdx is null) && filter switch
        {
            "hiv" => u.HivIdx is not null && !IsAmbiguous(u),
            "hmed" => u.HivIdx is null && !IsAmbiguous(u),
            "ambiguous" => IsAmbiguous(u),
            _ => true,
        };

    private static bool IdentityNeedsReview(Head.Engine.Hmed.HmedPatient p) => p.IdCheck.Flags.Count > 0 || p.IdCheck.Kind == "EMPTY";

    /// <summary><c>isTwoSourceDeathDiscrepancy</c> của HEAD 1.0 (tuyến không dùng Sổ A6).</summary>
    internal static bool IsTwoSourceDiscrepancy(DeathCase row)
    {
        if (!row.DeathEvidence)
        {
            return false;
        }

        if (row.CommunityDeath)
        {
            return true;
        }

        if (row.HivStatus == "Tử vong" && row.HmedStatus is "Đang điều trị" or "Chuyển đến")
        {
            return true;
        }

        if (row.HivStatus == "Tử vong" && row.HmedStatus == "Tử vong" && (row.DateMismatch || row.MissingDate))
        {
            return true;
        }

        return row.Flags.Contains(Ambiguous);
    }

    /// <summary><c>deathMatches</c> của HEAD 1.0; "cause": nguyên nhân đề xuất cần rà soát hoặc chỉ là gợi ý bổ sung.</summary>
    internal static bool DeathMatches(DeathCase row, string scope) => scope switch
    {
        "" => true,
        "death" => row.DeathEvidence,
        "a6" => row.A6Idx is not null,
        "alerts" => row.CommunityDeath,
        "verify" => row.DeathEvidence && row.NeedsReview,
        "lost" => !row.DeathEvidence,
        "cause" => row.ProposedCause is { } c && (c.NeedsReview || row.MissingCause),
        _ => row.Scenario == scope,
    };

    private static JsonObject Cmnd9Json(LinkSnapshot s, Head.Engine.Hmed.HmedPatient p)
    {
        var pair = s.Comparisons.FirstOrDefault(c => c.HmedIdx == p.Idx);
        return new JsonObject
        {
            ["hiv"] = pair?.HivIdx,
            ["hmed"] = p.Idx,
            ["hivCode"] = pair is null ? "" : s.Hiv[pair.HivIdx].PatientCode,
            ["hmedCode"] = p.CaseCode,
            ["name"] = p.Name,
            ["birthYear"] = p.BirthYear,
            ["sex"] = p.Sex,
            ["area"] = Join(p.CurCommune, p.CurProvince),
        };
    }

    private static JsonObject IdentityJson(Head.Engine.Hmed.HmedPatient p) => new()
    {
        ["hmed"] = p.Idx,
        ["hmedCode"] = p.CaseCode,
        ["name"] = p.Name,
        ["birthYear"] = p.BirthYear,
        ["sex"] = p.Sex,
        ["kind"] = p.IdCheck.Kind,
        ["flags"] = Strings(p.IdCheck.Flags),
    };

    private static JsonObject UnmatchedJson(LinkSnapshot s, CombinedRow r) => new()
    {
        ["hiv"] = r.HivIdx,
        ["hmed"] = r.HmedIdx,
        ["hivCode"] = r.HivIdx is { } h ? s.Hiv[h].PatientCode : "",
        ["hmedCode"] = r.HmedIdx is { } o ? s.Patients[o].CaseCode : "",
        ["name"] = r.HivIdx is { } h2 ? s.Hiv[h2].Name : r.HmedIdx is { } o2 ? s.Patients[o2].Name : "",
        ["nhom"] = r.Nhom,
        ["status"] = r.HivStatus.Length > 0 ? r.HivStatus : r.HmedStatus,
        ["area"] = Join(r.CurCommune.Length > 0 ? r.CurCommune : r.PermCommune, r.CurProvince.Length > 0 ? r.CurProvince : r.PermProvince),
        ["sex"] = r.Sex,
        ["ageGroup"] = r.AgeGroup,
    };

    /// <summary>Một ca của đối soát tử vong như HEAD 1.0 (kèm nhóm Mã VN, nhân khẩu), thêm họ tên và mã hồ sơ.</summary>
    private static JsonObject DeathCaseJson(LinkSnapshot s, DeathCase c)
    {
        var row = (JsonObject)JsonSerializer.SerializeToNode(c, LinkJson.Default.DeathCase)!;
        row["hivCode"] = c.HivIdx is { } h ? s.Hiv[h].PatientCode : "";
        row["hmedCode"] = c.HmedIdx is { } o ? s.Patients[o].CaseCode : "";
        row["name"] = c.HivIdx is { } h2 && s.Hiv[h2].Name.Length > 0 ? s.Hiv[h2].Name
            : c.HmedIdx is { } o2 ? s.Patients[o2].Name
            : c.A6Idx is { } a && a < s.A6.Count ? s.A6[a].Name : "";
        row.Remove("compareDays");
        return row;
    }
}
