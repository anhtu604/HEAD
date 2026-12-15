using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Columns;
using Head.Engine.Text;

namespace Head.Engine.Intake;

/// <summary>
/// Quyết định gỡ trùng đã lưu của người dùng, đưa vào bước nạp. HEAD 1.0 chỉ giữ các cặp loại trừ (<c>dedupExclusions</c>)
/// trong lần mở và nạp lại qua tệp JSON theo cặp Mã bệnh nhân (<c>resolveImportedDecisions</c>); HEAD 2.0 lưu cặp Mã bệnh
/// nhân (dạng băm, xem <c>dedup_decisions</c>) nên áp lại được cho mỗi lần mở và mỗi tệp mới.
/// </summary>
/// <param name="HasCodePair">
/// Cặp Mã bệnh nhân đã chuẩn hóa (<see cref="NormCode"/>, mã nhỏ hơn theo thứ tự UTF-16 đứng trước) có quyết định gỡ ở bước
/// này không. Ứng dụng tra theo khóa băm; lõi không giữ mã nào.
/// </param>
/// <param name="RowPairs">Cặp loại trừ theo số dòng của bộ dữ liệu đang dùng: hai dòng thiếu Mã bệnh nhân hoặc cùng mã.</param>
public sealed record DedupDecisions(Func<string, string, string, bool> HasCodePair, IReadOnlyList<DedupPair> RowPairs)
{
    /// <summary>Các bước gộp, theo thứ tự (<c>HEADDedup.STEPS</c>).</summary>
    public static IReadOnlyList<string> Steps { get; } = [Deduplicator.StepCccd, Deduplicator.StepCmnd, Deduplicator.StepDx];

    /// <summary><c>normPatientCode</c>: Mã bệnh nhân đã làm sạch, chữ thường; rỗng khi không có mã.</summary>
    public static string NormCode(string? code) => JsString.ToLower(TextNormalizer.Clean(code));

    /// <summary>
    /// <c>buildPairsForRemoval</c>: gỡ <paramref name="removed"/> khỏi nhóm của bước <paramref name="step"/> là loại trừ cặp
    /// giữa mỗi dòng gỡ với mọi thành viên khác của nhóm.
    /// </summary>
    public static IReadOnlyList<DedupPair> PairsForRemoval(string step, IReadOnlyList<int> members, IEnumerable<int> removed)
    {
        ArgumentNullException.ThrowIfNull(members);
        ArgumentNullException.ThrowIfNull(removed);
        if (!Steps.Contains(step))
        {
            return [];
        }

        var seen = new HashSet<DedupPair>();
        var output = new List<DedupPair>();
        foreach (var x in removed)
        {
            foreach (var other in members)
            {
                if (other != x && seen.Add(Pair(step, x, other)))
                {
                    output.Add(Pair(step, x, other));
                }
            }
        }

        return output;
    }

    /// <summary><c>mergeExclusions</c>: bỏ cặp sai bước, cặp một dòng, cặp lặp; sắp theo bước, dòng nhỏ, dòng lớn.</summary>
    public static IReadOnlyList<DedupPair> Merge(IEnumerable<DedupPair> pairs)
    {
        ArgumentNullException.ThrowIfNull(pairs);
        return [.. pairs
            .Where(p => Steps.Contains(p.Step) && p.SrcA != p.SrcB)
            .Select(p => Pair(p.Step, p.SrcA, p.SrcB))
            .Distinct()
            .OrderBy(p => IndexOf(p.Step))
            .ThenBy(p => p.SrcA)
            .ThenBy(p => p.SrcB)];
    }

    /// <summary>Cặp loại trừ với dòng nhỏ đứng trước.</summary>
    public static DedupPair Pair(string step, int a, int b) => a < b ? new DedupPair(step, a, b) : new DedupPair(step, b, a);

    private static int IndexOf(string step)
    {
        for (var i = 0; i < Steps.Count; i++)
        {
            if (Steps[i] == step)
            {
                return i;
            }
        }

        return Steps.Count;
    }
}

/// <summary>Gộp trùng sau khi áp quyết định gỡ.</summary>
/// <param name="Final">Kết quả gộp trùng có các cặp loại trừ.</param>
/// <param name="Baseline">Kết quả gộp trùng không có cặp loại trừ nào (<c>baselineAudit</c> của HEAD 1.0).</param>
/// <param name="Exclusions">Các cặp loại trừ đã áp, theo số dòng (<c>dedupExclusions</c>).</param>
/// <param name="Unmerged">
/// Dòng bị gộp ở bản không loại trừ nhưng không còn bị gộp (<c>dedupUnmergedSrcs</c>): số "Đã gỡ … bản ghi khỏi gộp trùng".
/// </param>
public sealed record DedupResolution(DedupResult Final, DedupResult Baseline, IReadOnlyList<DedupPair> Exclusions, IReadOnlyList<int> Unmerged)
{
    /// <summary>Không có quyết định nào áp được: một lần gộp trùng.</summary>
    public static DedupResolution Plain(DedupResult dedup) => new(dedup, dedup, [], []);

    /// <summary>
    /// Tìm các cặp loại trừ của <paramref name="decisions"/> trên các dòng đang có rồi gộp trùng lại. Cặp theo Mã bệnh nhân áp
    /// cho mọi dòng mang hai mã đó (như <c>resolveImportedDecisions</c>). Một cặp chỉ có tác dụng khi hai dòng cùng dồn vào
    /// một nhóm ở bước đó, nên chỉ cần xét cặp dòng của các nhóm: gỡ một cặp có thể làm dòng rơi vào nhóm khác ở bước sau,
    /// vì vậy lặp đến khi không còn cặp mới.
    /// </summary>
    /// <param name="run">Gộp trùng với các cặp loại trừ cho trước.</param>
    /// <param name="columns">Cột của bảng.</param>
    /// <param name="rows">Các dòng (đã loại ca phụ).</param>
    /// <param name="srcs">Số dòng nguồn của từng dòng.</param>
    /// <param name="map">Cột nhận diện được (cột Mã bệnh nhân).</param>
    /// <param name="decisions">Quyết định đã lưu.</param>
    public static DedupResolution Resolve(
        Func<IReadOnlyCollection<DedupPair>?, DedupResult> run,
        IReadOnlyList<string> columns,
        IReadOnlyList<ImportedRow> rows,
        IReadOnlyList<int> srcs,
        ColumnMap map,
        DedupDecisions decisions)
    {
        ArgumentNullException.ThrowIfNull(run);
        ArgumentNullException.ThrowIfNull(decisions);
        var kept = srcs.ToHashSet();
        var pairs = new HashSet<DedupPair>();
        foreach (var p in decisions.RowPairs)
        {
            if (DedupDecisions.Steps.Contains(p.Step) && p.SrcA != p.SrcB && kept.Contains(p.SrcA) && kept.Contains(p.SrcB))
            {
                pairs.Add(DedupDecisions.Pair(p.Step, p.SrcA, p.SrcB));
            }
        }

        var codeBySrc = new Dictionary<int, string>();
        var srcsByCode = new Dictionary<string, List<int>>(StringComparer.Ordinal);
        if (map.PatientCode.Length > 0)
        {
            var lookup = new TableColumns(columns);
            for (var i = 0; i < rows.Count; i++)
            {
                var code = DedupDecisions.NormCode(lookup.Get(rows[i], map.PatientCode));
                if (code.Length == 0)
                {
                    continue;
                }

                codeBySrc[srcs[i]] = code;
                if (!srcsByCode.TryGetValue(code, out var list))
                {
                    srcsByCode[code] = list = [];
                }

                list.Add(srcs[i]);
            }
        }

        var baseline = run(null);
        var final = pairs.Count == 0 ? baseline : run([.. pairs]);
        for (var round = 0; round < 16 && codeBySrc.Count > 0; round++)
        {
            var added = false;
            foreach (var g in final.Audit)
            {
                // Gộp hai mục bị chặn khi bất kỳ cặp dòng nào đã dồn vào hai mục có quyết định gỡ (hasPairConflict xét cả
                // các dòng gộp từ bước trước), nên xét mọi dòng của nhóm.
                var members = g.Rows;
                for (var i = 0; i < members.Count; i++)
                {
                    if (!codeBySrc.TryGetValue(members[i], out var ca))
                    {
                        continue;
                    }

                    for (var j = i + 1; j < members.Count; j++)
                    {
                        if (!codeBySrc.TryGetValue(members[j], out var cb) || ca == cb)
                        {
                            continue;
                        }

                        var (lo, hi) = string.CompareOrdinal(ca, cb) < 0 ? (ca, cb) : (cb, ca);
                        if (!decisions.HasCodePair(g.Step, lo, hi))
                        {
                            continue;
                        }

                        foreach (var a in srcsByCode[ca])
                        {
                            foreach (var b in srcsByCode[cb])
                            {
                                if (a != b && pairs.Add(DedupDecisions.Pair(g.Step, a, b)))
                                {
                                    added = true;
                                }
                            }
                        }
                    }
                }
            }

            if (!added)
            {
                break;
            }

            final = run([.. pairs]);
        }

        if (pairs.Count == 0)
        {
            return Plain(baseline);
        }

        var finalRemoved = final.Audit.SelectMany(g => g.Removed).ToHashSet();
        var unmerged = baseline.Audit.SelectMany(g => g.Removed).Where(s => !finalRemoved.Contains(s)).Distinct().Order().ToList();
        return new DedupResolution(final, baseline, DedupDecisions.Merge(pairs), unmerged);
    }
}
