using Head.Engine.Dates;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Intake;

/// <summary>
/// Một dòng của danh sách gộp trùng: nhóm (đánh số từ 1), bước, khóa đầy đủ, vai trò (ca chính hoặc đã gộp), số dòng nguồn,
/// các trường định danh và Ngày XNKĐ (ngày đọc được, hoặc chữ gốc khi không đọc được), trạng thái gỡ.
/// </summary>
public sealed record DedupListRow(
    int Group,
    string Step,
    string Key,
    string Role,
    int Src,
    string PatientCode,
    string Name,
    string Sex,
    string Birth,
    string Cccd,
    string Cmnd,
    DateOnly? DxDate,
    string DxText,
    string Status);

/// <summary>
/// Danh sách gộp trùng của HEAD 1.0 (hàm <c>exportDedupExcel</c> trong legacy/src/app.js): mỗi nhóm đã gộp có ít nhất một
/// dòng trong phạm vi đang xem (<c>dedupInScopeGroups</c>), mỗi thành viên một dòng, trạng thái "Đang gộp" hoặc "Chọn gỡ
/// (chưa áp dụng)"; sau đó các nhóm của bản không loại trừ có dòng đã gỡ theo quyết định người dùng. Có thông tin định
/// danh: chỉ dùng ở tuyến được phép.
/// </summary>
public static class DedupList
{
    /// <summary><c>HEADDedup.STEP_LABELS</c>.</summary>
    public static string StepLabel(string step) => step switch
    {
        "XNKĐ" => "Ngày XNKĐ",
        _ => step,
    };

    /// <summary><c>HEADDedup.formatGroupKey(g, { reveal: true })</c>: họ tên | giới | năm sinh | giá trị bước.</summary>
    public static string FullKey(DedupGroup g)
    {
        ArgumentNullException.ThrowIfNull(g);
        static string Or(string s) => s.Length > 0 ? s : "—";
        var kp = g.KeyParts;
        return $"{Or(kp.Name)} | {Or(kp.Sex)} | {Or(kp.Birth)} | {Or(kp.StepValue)}";
    }

    /// <summary>Các dòng của danh sách cho phạm vi <paramref name="scope"/> (số dòng nguồn của hồ sơ đang xem).</summary>
    /// <param name="intake">Kết quả nạp.</param>
    /// <param name="scope">Số dòng nguồn của hồ sơ đang xem.</param>
    /// <param name="pending">Dòng đang chọn gỡ trong khung rà soát, chưa áp dụng (<c>dedupPending</c>).</param>
    public static IReadOnlyList<DedupListRow> Rows(IntakeResult intake, IReadOnlySet<int> scope, IReadOnlySet<int>? pending = null)
    {
        ArgumentNullException.ThrowIfNull(intake);
        ArgumentNullException.ThrowIfNull(scope);
        var map = intake.Map;
        var index = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < intake.Columns.Count; i++)
        {
            index.TryAdd(intake.Columns[i], i);
        }

        var bySrc = new Dictionary<int, CaseRecord>();
        foreach (var r in intake.RawRecords)
        {
            bySrc[r.Src] = r;
        }

        string Cell(CaseRecord? rec, string col) =>
            rec is not null && col.Length > 0 && index.TryGetValue(col, out var i) ? TextNormalizer.Clean(rec.Raw.Get(i)) : "";

        var rows = new List<DedupListRow>();
        var group = 0;
        void Add(DedupGroup g, Func<int, string> status)
        {
            group++;
            var key = FullKey(g);
            foreach (var src in g.Members)
            {
                var rec = bySrc.GetValueOrDefault(src);
                DateOnly? dx = rec?.DxDate;
                var dxText = "";
                if (dx is null && map.Dx.Length > 0)
                {
                    var raw = rec is not null && index.TryGetValue(map.Dx, out var di) ? rec.Raw.Get(di) : null;
                    dx = ViDateParser.Parse(raw);
                    if (dx is null)
                    {
                        dxText = TextNormalizer.Clean(raw) is { Length: > 0 } t ? t : "—";
                    }
                }

                rows.Add(new DedupListRow(
                    group,
                    StepLabel(g.Step),
                    key,
                    src == g.Master ? "Ca chính" : "Đã gộp",
                    src,
                    Cell(rec, map.PatientCode),
                    Cell(rec, map.Name),
                    Cell(rec, map.Sex),
                    Cell(rec, map.Birth),
                    Cell(rec, map.Cccd),
                    Cell(rec, map.Cmnd),
                    dx,
                    dxText,
                    status(src)));
            }
        }

        foreach (var g in intake.Dedup.Audit)
        {
            if (g.Members.Any(scope.Contains))
            {
                Add(g, src => src != g.Master && pending is not null && pending.Contains(src) ? "Chọn gỡ (chưa áp dụng)" : "Đang gộp");
            }
        }

        if (intake.Unmerged.Count > 0)
        {
            var unmerged = intake.Unmerged.ToHashSet();
            var merged = intake.Dedup.Audit.SelectMany(g => g.Removed).ToHashSet();
            foreach (var bg in intake.DedupBaseline.Audit)
            {
                if (!bg.Members.Any(scope.Contains) || !bg.Removed.Any(unmerged.Contains))
                {
                    continue;
                }

                Add(bg, src => unmerged.Contains(src) ? "Đã gỡ"
                    : src == bg.Master ? "Ca chính (nhóm đã gỡ)"
                    : merged.Contains(src) ? "Đang gộp"
                    : "Đã gỡ");
            }
        }

        return rows;
    }
}
