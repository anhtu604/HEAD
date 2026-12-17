using Head.Engine.Filters;
using Head.Engine.Quality;
using Head.Engine.Records;

namespace Head.Engine.Epi;

/// <summary>Một bước của phễu dữ liệu từ số dòng đọc tới số hồ sơ tính lũy tích.</summary>
/// <param name="Id">Mã mục danh sách hồ sơ (<c>funnel.*</c>).</param>
/// <param name="Label">Nhãn ngắn trên thanh phễu.</param>
/// <param name="Title">Tiêu đề khi mở danh sách hồ sơ.</param>
/// <param name="Count">Số hồ sơ của bước (theo phạm vi tuyến và bộ lọc hiện tại).</param>
/// <param name="Kind">Vai trò hiển thị: <c>read</c>, <c>drop</c> hoặc <c>result</c>.</param>
public sealed record FunnelStep(string Id, string Label, string Title, int Count, string Kind);

/// <summary>
/// Phễu dữ liệu 6 bước trên màn Tình hình dịch: dòng trong phạm vi → bỏ ca phụ → gộp trùng (số bị gộp) → thiếu/sai ngày XNKĐ →
/// ngoài kỳ, ngày chốt → số tính. Không đưa vào <see cref="QualityAggregator.ListItems"/> để giữ nguyên danh sách đối
/// chiếu HEAD 1.0 (<c>QualityListParityTests</c>).
/// </summary>
public static class DataFunnel
{
    /// <summary>Tiền tố mã mục danh sách của phễu dữ liệu.</summary>
    public const string Prefix = "funnel.";

    /// <summary>Tên nhóm hiển thị trên khung danh sách hồ sơ.</summary>
    public const string Section = "Phễu dữ liệu";

    public const string ReadId = "funnel.read";
    public const string SecondaryId = "funnel.secondary";
    public const string DedupId = "funnel.dedup";
    public const string MissingDxId = "funnel.missingDx";
    public const string OutOfCutoffId = "funnel.outOfCutoff";
    public const string CountedId = "funnel.counted";

    public static bool IsFunnelId(string id) => id.StartsWith(Prefix, StringComparison.Ordinal);

    /// <summary>Tính số lượng cho 6 bước phễu từ tập bản ghi đã lọc, trạng thái gộp trùng, tổng hợp dịch tễ và ngày chốt.</summary>
    public static IReadOnlyList<FunnelStep> Compute(
        FilteredRecords records,
        DuplicateState state,
        EpiAggregate epi,
        DateOnly lifeCutoff)
    {
        var read = records.Raw.Count + records.Secondary.Count;
        var secondary = records.Secondary.Count;
        var dedup = records.Raw.Count(r => state.DedupStepBySrc.ContainsKey(r.Src));
        var missingDx = epi.MissingDx;
        var outOfCutoff = records.Analysis.Count(r => r.DxDate is { } dx && dx > lifeCutoff);
        var counted = epi.Total;
        return
        [
            new(ReadId, "Dòng trong phạm vi", "Số dòng trong phạm vi", read, "read"),
            new(SecondaryId, "Bỏ ca phụ", "Ca phụ đã loại", secondary, "drop"),
            new(DedupId, "Gộp trùng", "Bản ghi trùng đã gộp", dedup, "drop"),
            new(MissingDxId, "Thiếu/sai ngày XNKĐ", "Thiếu/sai ngày XNKĐ", missingDx, "drop"),
            new(OutOfCutoffId, "Ngoài kỳ, ngày chốt", "Ngoài kỳ, sau ngày chốt", outOfCutoff, "drop"),
            new(CountedId, "Số tính", "Số hồ sơ tính (lũy tích)", counted, "result"),
        ];
    }

    /// <summary>Lấy mô tả mục và danh sách hồ sơ đúng cho một bước phễu (<c>funnel.*</c>); null nếu mã không hợp lệ.</summary>
    public static (QualityListItem Item, IReadOnlyList<CaseRecord> Rows)? Select(
        string id,
        FilteredRecords records,
        DuplicateState state,
        DateOnly lifeCutoff) => id switch
    {
        ReadId => (
            new QualityListItem(ReadId, Section, "Số dòng trong phạm vi", QualityListBase.Raw, static _ => true),
            [.. records.Raw.Concat(records.Secondary).OrderBy(r => r.Src)]),
        SecondaryId => (
            new QualityListItem(SecondaryId, Section, "Ca phụ đã loại", QualityListBase.Raw, static _ => true),
            records.Secondary),
        DedupId => (
            new QualityListItem(DedupId, Section, "Bản ghi trùng đã gộp", QualityListBase.Raw, h => state.DedupStepBySrc.ContainsKey(h.Src)),
            [.. records.Raw.Where(r => state.DedupStepBySrc.ContainsKey(r.Src))]),
        MissingDxId => (
            new QualityListItem(MissingDxId, Section, "Thiếu/sai ngày XNKĐ", QualityListBase.Analysis, static h => h.DxDate is null),
            [.. records.Analysis.Where(r => r.DxDate is null)]),
        OutOfCutoffId => (
            new QualityListItem(OutOfCutoffId, Section, "Ngoài kỳ, sau ngày chốt", QualityListBase.Analysis, h => h.DxDate is { } dx && dx > lifeCutoff),
            [.. records.Analysis.Where(r => r.DxDate is { } dx && dx > lifeCutoff)]),
        CountedId => (
            new QualityListItem(CountedId, Section, "Số hồ sơ tính (lũy tích)", QualityListBase.Analysis, h => CaseLife.AtCutoff(h, lifeCutoff) != LifeState.Out),
            [.. records.Analysis.Where(r => CaseLife.AtCutoff(r, lifeCutoff) != LifeState.Out)]),
        _ => null,
    };
}
