using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Domain.Js;
using Head.Engine.Dates;
using Head.Engine.Intake;
using Head.Engine.Records;
using Head.Engine.Text;
using Head.Engine.Tiers;

namespace Head.App;

/// <summary>
/// Rà soát và gỡ gộp trùng (khung "Danh sách gộp trùng" của HEAD 1.0, <c>renderDedupReview</c> trong legacy/src/app.js;
/// concept docs/concept/ChatLuongDot2.html, duyệt 15/12/2026).
/// </summary>
/// <remarks>
/// <list type="bullet">
/// <item><c>analysis.dedupGroups</c>: các nhóm đã gộp có hồ sơ trong phạm vi lọc, theo bước, tìm kiếm và trang 20 nhóm. Mã
/// nhóm là <c>bước|dòng ca chính</c> (không có họ tên). Tuyến không được xem định danh (VIEN) luôn che: mã bệnh nhân che,
/// họ tên viết tắt, CCCD/CMND chỉ còn 4 số cuối, chỉ tìm theo số dòng. Tuyến được phép xem mã bệnh nhân đầy đủ; khóa gộp
/// che cho đến khi người dùng bật "Hiện định danh".</item>
/// <item><c>analysis.dedupApply</c>: lưu quyết định gỡ (mọi tuyến, như HEAD 1.0) rồi bỏ bộ đang giữ để lần chạy sau nạp lại.</item>
/// <item><c>analysis.dedupUndo</c>: xóa mọi quyết định ("Hoàn tác tất cả").</item>
/// <item><c>analysis.dedupImport</c>, <c>analysis.exportDedupDecisions</c>: tệp quyết định gỡ trùng (JSON có Mã bệnh nhân),
/// chỉ tuyến được xuất định danh.</item>
/// </list>
/// </remarks>
internal sealed partial class AnalysisBridge
{
    private const int DedupPageSize = 20;

    /// <summary>Tệp quyết định gỡ trùng lớn nhất được nạp.</summary>
    internal const int DedupImportMaxBytes = 20 * 1024 * 1024;

    /// <summary>Lệnh đổi quyết định gỡ trùng cần dữ liệu đã nạp (luồng nền) rồi ghi CSDL trên luồng giao diện.</summary>
    internal static readonly IReadOnlySet<string> DedupChangeMethods =
        new HashSet<string>(StringComparer.Ordinal) { "analysis.dedupApply", "analysis.dedupImport" };

    private static bool Identified(Tier? tier) => tier?.Config?.AllowIdentified == true;

    /// <summary>
    /// Bước 1 của <see cref="DedupChangeMethods"/> trên luồng giao diện. Hàm trả về chạy ở luồng nền (nạp dữ liệu, đọc tệp, tính
    /// cặp loại trừ) và trả hàm ghi chạy lại trên luồng giao diện.
    /// </summary>
    /// <param name="readFile">Với <c>analysis.dedupImport</c>: mở hộp thoại chọn tệp và đọc nội dung (luồng nền); null khi người
    /// dùng hủy.</param>
    public Func<Func<JsonNode?>> BeginDedupChange(string method, JsonNode? p, Tier? tier, Func<string?>? readFile = null) =>
        BeginDedupChangeScoped(method, p, tier, readFile).Work;

    /// <summary>Như <see cref="BeginDedupChange"/>, trả thêm <see cref="SessionToken"/> để cầu nối kiểm tra lại khi chốt.</summary>
    internal (SessionToken Token, Func<Func<JsonNode?>> Work) BeginDedupChangeScoped(
        string method, JsonNode? p, Tier? tier, Func<string?>? readFile = null)
    {
        if (!DedupChangeMethods.Contains(method))
        {
            throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}");
        }

        if (method == "analysis.dedupImport" && !Identified(tier))
        {
            throw new BridgeException("analysis.forbidden", "Tuyến hiện tại không cho phép nạp tệp có định danh.");
        }

        var picks = method == "analysis.dedupApply" ? ParsePicks(p) : [];
        var token = scope.Capture();
        var db = scope.Database(token);
        var today = Today();
        var load = Loader(db, token, tier, today, stage => Progress?.Invoke("hivinfo", stage));
        return (token, () =>
        {
            scope.EnsureValid(token);
            IReadOnlyList<KeyValuePair<string, string>> entries;
            JsonObject result;
            if (method == "analysis.dedupApply")
            {
                var data = load();
                var pairs = PickedPairs(data, picks);
                entries = DedupSettings.Entries(data.DatasetId, pairs, NormCodes(data.Intake), key => scope.DedupGroupKey(token, key));
                scope.EnsureValid(token);
                result = new JsonObject { ["saved"] = entries.Count };
            }
            else
            {
                var text = readFile?.Invoke();
                scope.EnsureValid(token);
                if (text is null)
                {
                    return () =>
                    {
                        scope.EnsureValid(token);
                        return new JsonObject { ["cancelled"] = true };
                    };
                }

                var data = load();
                var intake = data.Intake;
                var codeCol = CodeColumn(intake);
                var rows = intake.RawRecords;
                DedupImportResult imported;
                try
                {
                    imported = DedupDecisionFile.Resolve(
                        text, [.. rows.Select(r => codeCol < 0 ? null : r.Raw.Get(codeCol))], [.. rows.Select(r => r.Src)], codeCol >= 0);
                }
                catch (DedupDecisionFileException ex)
                {
                    throw new BridgeException("analysis.invalid", ex.Message);
                }

                entries = DedupSettings.Entries(data.DatasetId, imported.Exclusions, NormCodes(intake), key => scope.DedupGroupKey(token, key));
                scope.EnsureValid(token);
                result = new JsonObject
                {
                    ["matched"] = imported.Matched,
                    ["unmatched"] = imported.Unmatched,
                    ["total"] = imported.Total,
                    ["saved"] = entries.Count,
                };
            }

            return () =>
            {
                scope.EnsureValid(token);
                if (entries.Count > 0)
                {
                    scope.Database(token).DedupDecisions.SetMany(entries, time.GetUtcNow());
                    Forget();
                }

                return result;
            };
        });
    }

    /// <summary><c>analysis.dedupUndo</c>, trên luồng giao diện: xóa mọi quyết định gỡ trùng.</summary>
    private JsonNode DedupUndo(HeadDatabase db)
    {
        var removed = db.DedupDecisions.Clear();
        Forget();
        return new JsonObject { ["removed"] = removed };
    }

    /// <summary>Lựa chọn gỡ của một nhóm: mã nhóm <c>bước|dòng ca chính</c> và các dòng chọn gỡ.</summary>
    private sealed record DedupPick(string Step, int Master, IReadOnlyList<int> Srcs);

    private static List<DedupPick> ParsePicks(JsonNode? p)
    {
        if (p?["groups"] is not JsonArray groups || groups.Count is 0 or > 100_000)
        {
            throw new BridgeException("invalid_params", "Chưa chọn bản ghi để gỡ.");
        }

        var picks = new List<DedupPick>();
        foreach (var g in groups)
        {
            if (g is not JsonObject o || o["id"] is not JsonValue idv || !idv.TryGetValue<string>(out var id) || id.Length > 64
                || id.Split('|') is not [var step, var masterText] || !DedupDecisions.Steps.Contains(step)
                || !int.TryParse(masterText, NumberStyles.None, CultureInfo.InvariantCulture, out var master)
                || o["srcs"] is not JsonArray srcs || srcs.Count is 0 or > 100_000)
            {
                throw new BridgeException("invalid_params", "Lựa chọn gỡ trùng không hợp lệ.");
            }

            var list = new List<int>();
            foreach (var s in srcs)
            {
                list.Add(s is JsonValue sv && sv.TryGetValue<int>(out var src)
                    ? src
                    : throw new BridgeException("invalid_params", "Lựa chọn gỡ trùng không hợp lệ."));
            }

            picks.Add(new DedupPick(step, master, list));
        }

        return picks;
    }

    /// <summary>Cặp loại trừ của các lựa chọn (<c>buildPairsForRemoval</c>), kiểm tra nhóm còn trong kết quả gộp hiện tại.</summary>
    private static IReadOnlyList<DedupPair> PickedPairs(LoadedAnalysis data, IReadOnlyList<DedupPick> picks)
    {
        var groups = data.Intake.Dedup.Audit.ToDictionary(g => GroupId(g), StringComparer.Ordinal);
        var pairs = new List<DedupPair>();
        foreach (var pick in picks)
        {
            if (!groups.TryGetValue($"{pick.Step}|{pick.Master.ToString(CultureInfo.InvariantCulture)}", out var g)
                || pick.Srcs.Any(s => s == g.Master || !g.Members.Contains(s)))
            {
                throw new BridgeException("analysis.stale", "Danh sách gộp trùng đã thay đổi. Mở lại danh sách rồi chọn lại.");
            }

            // Như nút "Áp dụng gỡ trùng" của HEAD 1.0: chỉ các dòng đã gộp ở bước này (removed) mới tạo cặp loại trừ.
            var chosen = pick.Srcs.Where(g.Removed.Contains).ToList();
            if (chosen.Count > 0)
            {
                pairs.AddRange(DedupDecisions.PairsForRemoval(g.Step, g.Members, chosen));
            }
        }

        return DedupDecisions.Merge(pairs);
    }

    private static string GroupId(DedupGroup g) => $"{g.Step}|{g.Master.ToString(CultureInfo.InvariantCulture)}";

    private static int CodeColumn(IntakeResult intake) =>
        intake.Map.PatientCode.Length > 0 ? IndexOfColumn(intake.Columns, intake.Map.PatientCode) : -1;

    private static int IndexOfColumn(IReadOnlyList<string> columns, string name)
    {
        for (var i = 0; i < columns.Count; i++)
        {
            if (columns[i] == name)
            {
                return i;
            }
        }

        return -1;
    }

    /// <summary>Mã bệnh nhân đã chuẩn hóa theo số dòng (rỗng khi không có cột hoặc ô trống).</summary>
    private static Func<int, string> NormCodes(IntakeResult intake)
    {
        var col = CodeColumn(intake);
        if (col < 0)
        {
            return _ => "";
        }

        var codes = new Dictionary<int, string>();
        foreach (var r in intake.RawRecords)
        {
            codes[r.Src] = DedupDecisions.NormCode(r.Raw.Get(col));
        }

        return src => codes.GetValueOrDefault(src) ?? "";
    }

    /// <summary>Yêu cầu của <c>analysis.dedupGroups</c>.</summary>
    private sealed record DedupGroupsRequest(string Step, string Search, int Page, bool Reveal)
    {
        public static DedupGroupsRequest Parse(JsonNode? p)
        {
            static string Text(JsonNode? n, int max) =>
                n is null ? ""
                : n is JsonValue v && v.TryGetValue<string>(out var s) && s.Length <= max ? s
                : throw new BridgeException("invalid_params", "Tham số không hợp lệ.");
            var step = Text(p?["step"], 8);
            if (step.Length > 0 && step != "ALL" && !DedupDecisions.Steps.Contains(step))
            {
                throw new BridgeException("invalid_params", "Bước gộp không hợp lệ.");
            }

            var page = p?["page"] is JsonValue pv && pv.TryGetValue<int>(out var n) ? n : 1;
            var reveal = p?["reveal"] is JsonValue rv && rv.TryGetValue<bool>(out var r) && r;
            return new DedupGroupsRequest(step is "" ? "ALL" : step, Text(p?["search"], 200), page, reveal);
        }
    }

    /// <summary>
    /// <c>analysis.dedupGroups</c> (<c>paintDedupListOnly</c>): số nhóm theo bước, một trang nhóm có các thành viên, số quyết
    /// định đang áp dụng và số bản ghi đã gỡ.
    /// </summary>
    private static JsonObject DedupGroups(LoadedAnalysis data, AnalysisRequest request, DedupGroupsRequest ask, DateOnly today)
    {
        var intake = data.Intake;
        var identified = Identified(data.Tier);
        var reveal = identified && ask.Reveal;
        var scope = Filter(data, request, today).Records.Raw.Select(r => r.Src).ToHashSet();
        var inScope = intake.Dedup.Audit.Where(g => g.Members.Any(scope.Contains)).ToList();

        var bySrc = new Dictionary<int, CaseRecord>();
        foreach (var r in intake.RawRecords)
        {
            bySrc[r.Src] = r;
        }

        var codeCol = CodeColumn(intake);
        string Code(int src) => codeCol >= 0 && bySrc.TryGetValue(src, out var rec) ? TextNormalizer.Clean(rec.Raw.Get(codeCol)) : "";

        // filterDedupGroups: theo bước; tìm theo số dòng, và theo Mã bệnh nhân khi tuyến được xem định danh.
        var q = JsString.ToLower(TextNormalizer.Clean(ask.Search));
        var filtered = inScope.Where(g =>
            (ask.Step == "ALL" || g.Step == ask.Step)
            && (q.Length == 0 || g.Members.Any(src =>
                src.ToString(CultureInfo.InvariantCulture).Contains(q, StringComparison.Ordinal)
                || (identified && codeCol >= 0 && Code(src) is { Length: > 0 } c && JsString.ToLower(c).Contains(q, StringComparison.Ordinal)))))
            .ToList();
        var pages = Math.Max(1, (filtered.Count + DedupPageSize - 1) / DedupPageSize);
        var page = Math.Clamp(ask.Page, 1, pages);
        var start = (page - 1) * DedupPageSize;

        var dxCol = intake.Map.Dx.Length > 0 ? IndexOfColumn(intake.Columns, intake.Map.Dx) : -1;
        var updCol = intake.Map.UpdatedAt.Length > 0 ? IndexOfColumn(intake.Columns, intake.Map.UpdatedAt) : -1;
        string RawDate(CaseRecord? rec, int col) =>
            rec is null || col < 0 ? "—"
            : ViDateParser.Parse(rec.Raw.Get(col)) is { } d ? ViDate(d)
            : TextNormalizer.Clean(rec.Raw.Get(col)) is { Length: > 0 } t ? t : "—";

        var groups = new JsonArray();
        for (var i = start; i < Math.Min(filtered.Count, start + DedupPageSize); i++)
        {
            var g = filtered[i];
            var filledBySrc = new Dictionary<int, List<string>>();
            foreach (var (col, src) in g.Filled)
            {
                if (!filledBySrc.TryGetValue(src, out var list))
                {
                    filledBySrc[src] = list = [];
                }

                list.Add(col);
            }

            var members = new JsonArray();
            foreach (var src in g.Members)
            {
                var rec = bySrc.GetValueOrDefault(src);
                var master = src == g.Master;
                members.Add(new JsonObject
                {
                    ["src"] = src,
                    ["code"] = DedupMask.FormatPatientCode(Code(src), identified),
                    ["master"] = master,
                    ["dx"] = rec?.DxDate is { } dx ? ViDate(dx) : dxCol >= 0 ? RawDate(rec, dxCol) : "—",
                    ["updated"] = updCol >= 0 ? RawDate(rec, updCol) : "—",
                    ["commune"] = rec is { Commune.Length: > 0 } ? rec.Commune : "—",
                    ["filled"] = !master && filledBySrc.TryGetValue(src, out var cols) ? string.Join(", ", cols) : "—",
                });
            }

            groups.Add(new JsonObject
            {
                ["id"] = GroupId(g),
                ["index"] = i + 1,
                ["step"] = g.Step,
                ["key"] = DedupMask.GroupKey(g, reveal),
                ["master"] = g.Master,
                ["removed"] = Array(g.Removed.Select(s => (JsonNode?)s)),
                ["members"] = members,
            });
        }

        var steps = new JsonObject { ["ALL"] = inScope.Count };
        foreach (var step in DedupDecisions.Steps)
        {
            steps[step] = inScope.Count(g => g.Step == step);
        }

        return new JsonObject
        {
            ["identified"] = identified,
            ["reveal"] = reveal,
            ["hasCode"] = codeCol >= 0,
            ["steps"] = steps,
            ["records"] = inScope.Sum(g => g.Removed.Count),
            ["filtered"] = filtered.Count,
            ["page"] = page,
            ["pages"] = pages,
            ["groups"] = groups,
            ["exclusions"] = intake.Exclusions.Count,
            ["unmerged"] = intake.Unmerged.Count,
        };
    }

    /// <summary>Số nhóm đã gộp theo bước có hồ sơ trong phạm vi (bảng "Gộp trùng theo bước").</summary>
    private static JsonObject DedupGroupCounts(IntakeResult intake, IEnumerable<CaseRecord> scope)
    {
        var srcs = scope.Select(r => r.Src).ToHashSet();
        var inScope = intake.Dedup.Audit.Where(g => g.Members.Any(srcs.Contains)).ToList();
        return new JsonObject
        {
            ["cccd"] = inScope.Count(g => g.Step == Deduplicator.StepCccd),
            ["cmnd"] = inScope.Count(g => g.Step == Deduplicator.StepCmnd),
            ["xnkd"] = inScope.Count(g => g.Step == Deduplicator.StepDx),
        };
    }

    private static string ViDate(DateOnly d) => d.ToString("dd'/'MM'/'yyyy", CultureInfo.InvariantCulture);

    /// <summary>
    /// Tệp quyết định gỡ trùng (<c>exportDedupDecisions</c>): các cặp loại trừ đang áp dụng cho bộ dữ liệu, theo Mã bệnh nhân.
    /// </summary>
    private ExportFile DedupDecisionsExport(LoadedAnalysis data, DateOnly today, string? folder)
    {
        var intake = data.Intake;
        if (intake.Exclusions.Count == 0)
        {
            throw new BridgeException("analysis.invalid", "Chưa có quyết định gỡ trùng nào được áp dụng để xuất.");
        }

        var col = CodeColumn(intake);
        var codes = new Dictionary<int, string>();
        if (col >= 0)
        {
            foreach (var r in intake.RawRecords)
            {
                codes[r.Src] = r.Raw.Get(col) ?? "";
            }
        }

        var (payload, _) = DedupDecisionFile.Serialize(intake.Exclusions, src => codes.GetValueOrDefault(src) ?? "", time.GetUtcNow());
        var count = payload["decisions"]?.AsArray().Count ?? 0;
        if (count == 0)
        {
            throw new BridgeException("analysis.invalid", "Không thể xuất: các bản ghi đã gỡ đều thiếu cột Mã bệnh nhân.");
        }

        var tier = data.Tier;
        var meta = TierScope.Meta(tier, TierScope.InstituteVariant(tier, instituteBuild: false));
        return new ExportFile(
            "dedupDecisions", DedupDecisionFile.FileName(today), Encoding.UTF8.GetBytes(DedupDecisionFile.Text(payload)), 0, count, folder,
            Identified: true, TierId: tier?.Id, TierLabel: meta.ShortLabel);
    }

    /// <summary>Dòng đang chọn gỡ (chưa áp dụng) gửi kèm lệnh xuất danh sách gộp trùng.</summary>
    private static HashSet<int>? ParsePending(JsonNode? p)
    {
        if (p?["pending"] is not JsonArray a)
        {
            return null;
        }

        if (a.Count > 1_000_000)
        {
            throw new BridgeException("invalid_params", "Tham số không hợp lệ.");
        }

        var set = new HashSet<int>();
        foreach (var n in a)
        {
            set.Add(n is JsonValue v && v.TryGetValue<int>(out var src) ? src : throw new BridgeException("invalid_params", "Tham số không hợp lệ."));
        }

        return set;
    }
}
