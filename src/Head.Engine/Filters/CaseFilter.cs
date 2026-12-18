using Head.Engine.Classification;
using Head.Engine.Quality;
using Head.Engine.Records;

namespace Head.Engine.Filters;

/// <summary>Khóa bộ lọc của HEAD 1.0 (mảng <c>ln</c>, trừ hai bộ lọc HMED).</summary>
public static class FilterKeys
{
    public const string Province = "province";
    public const string Region = "region";
    public const string CommuneKey = "communeKey";
    public const string Residence = "residence";
    public const string Sex = "sex";
    public const string Age = "age";
    public const string Risk = "risk";
    public const string Route = "route";
    public const string Ethnicity = "ethnicity";
    public const string LifeStatus = "lifeStatus";
    public const string ArtStatus = "artStatus";
    public const string Aids = "aids";
    public const string DiagnosisFacility = "diagnosisFacility";
    public const string TreatmentFacility = "treatmentFacility";
    public const string ScreeningFacility = "screeningFacility";
    public const string ScreeningProvince = "screeningProvince";

    /// <summary>Bộ lọc chung, theo thứ tự hiển thị.</summary>
    public static readonly IReadOnlyList<string> General = [Province, Region, CommuneKey, Residence, Sex, Age, Risk];

    /// <summary>7 bộ lọc nâng cao gốc của HEAD 1.0 (dùng cho đối chiếu oracle).</summary>
    public static readonly IReadOnlyList<string> LegacyAdvanced =
        [Route, Ethnicity, LifeStatus, ArtStatus, Aids, DiagnosisFacility, TreatmentFacility];

    /// <summary>Bộ lọc nâng cao dựa trên cột của HIV INFO, theo thứ tự hiển thị.</summary>
    public static readonly IReadOnlyList<string> Advanced =
        [.. LegacyAdvanced, ScreeningFacility, ScreeningProvince];

    /// <summary>Bộ lọc địa bàn, bỏ qua khi lấy dữ liệu so sánh (<c>Xi</c>).</summary>
    public static readonly IReadOnlySet<string> Area = new HashSet<string>([Province, Region, CommuneKey], StringComparer.Ordinal);

    /// <summary>Nhóm "Dân tộc thiểu số" của bộ lọc dân tộc (<c>minorityOption</c>).</summary>
    public const string MinorityOption = "Dân tộc thiểu số";

    /// <summary>Ba giá trị của bộ lọc tình trạng sống.</summary>
    public static readonly IReadOnlyList<string> LifeStatusValues = ["Còn sống", "Tử vong", "Tử vong không rõ ngày"];
}

/// <summary>
/// Bộ lọc đã áp dụng (<c>appliedFilters</c>): mỗi khóa có tập giá trị được chọn; khóa không có là "Tất cả". Người gọi
/// chỉ đưa vào bộ lọc đang hiện (bộ lọc nâng cao có cột trong tệp).
/// </summary>
public sealed class CaseFilter
{
    private readonly Dictionary<string, IReadOnlySet<string>> selection;

    /// <summary>Không lọc.</summary>
    public static readonly CaseFilter All = new(new Dictionary<string, IReadOnlySet<string>>());

    public CaseFilter(IReadOnlyDictionary<string, IReadOnlySet<string>> selection)
    {
        foreach (var key in selection.Keys)
        {
            if (!FilterKeys.General.Contains(key) && !FilterKeys.Advanced.Contains(key))
            {
                throw new ArgumentException("Bộ lọc không hỗ trợ: " + key, nameof(selection));
            }
        }

        this.selection = new Dictionary<string, IReadOnlySet<string>>(selection, StringComparer.Ordinal);
    }

    /// <summary>Tập giá trị được chọn của một bộ lọc; null là "Tất cả".</summary>
    public IReadOnlySet<string>? Selected(string key) => selection.GetValueOrDefault(key);

    private static string? LifeLabel(LifeState state) => state switch
    {
        LifeState.Alive => FilterKeys.LifeStatusValues[0],
        LifeState.Dead => FilterKeys.LifeStatusValues[1],
        LifeState.Unknown => FilterKeys.LifeStatusValues[2],
        _ => null,
    };

    /// <summary>Giá trị của bản ghi mà bộ lọc so với tập được chọn (<c>value(row, cutoff)</c> hoặc <c>row[key]</c>).</summary>
    public static string? Value(string key, CaseRecord r, DateOnly? lifeCutoff) => key switch
    {
        FilterKeys.Province => r.Province,
        FilterKeys.Region => r.Region,
        FilterKeys.CommuneKey => r.CommuneKey,
        FilterKeys.Residence => r.Residence,
        FilterKeys.Sex => r.Sex,
        FilterKeys.Age => r.Age,
        FilterKeys.Risk => r.Risk,
        FilterKeys.Route => r.Route,
        FilterKeys.Ethnicity => r.FilterEthnicity,
        FilterKeys.LifeStatus => LifeLabel(CaseLife.AtCutoff(r, lifeCutoff)),
        FilterKeys.ArtStatus => r.ArtStatus.Length > 0 ? r.ArtStatus : HivClassifier.Unknown,
        FilterKeys.Aids => r.Aids,
        FilterKeys.DiagnosisFacility => r.DiagnosisFacility,
        FilterKeys.TreatmentFacility => r.TreatmentFacility,
        FilterKeys.ScreeningFacility => r.ScreeningFacility,
        FilterKeys.ScreeningProvince => r.ScreeningProvince,
        _ => throw new ArgumentException("Bộ lọc không hỗ trợ: " + key, nameof(key)),
    };

    /// <summary>
    /// <c>Hn</c>: điều kiện lọc. <paramref name="bench"/> bỏ các bộ lọc địa bàn (dữ liệu so sánh, <c>Le</c>);
    /// <paramref name="lifeCutoff"/> là ngày tính tình trạng sống; <paramref name="scope"/> là phạm vi tuyến (null là toàn bộ).
    /// </summary>
    public Func<CaseRecord, bool> Predicate(bool bench, DateOnly? lifeCutoff, Func<CaseRecord, bool>? scope = null)
    {
        var checks = new List<Func<CaseRecord, bool>>();
        if (scope is not null)
        {
            checks.Add(scope);
        }

        foreach (var key in FilterKeys.General.Concat(FilterKeys.Advanced))
        {
            if ((bench && FilterKeys.Area.Contains(key)) || Selected(key) is not { } selected)
            {
                continue;
            }

            if (key == FilterKeys.Ethnicity && selected.Contains(FilterKeys.MinorityOption))
            {
                checks.Add(r => (r.FilterEthnicity != "Kinh" && r.FilterEthnicity != HivClassifier.Unknown) || selected.Contains(r.FilterEthnicity));
            }
            else
            {
                checks.Add(r => Value(key, r, lifeCutoff) is { } v && selected.Contains(v));
            }
        }

        return r => checks.All(c => c(r));
    }
}

/// <summary>
/// Các tập bản ghi sau lọc của HEAD 1.0: dữ liệu phân tích (<c>At</c>), dữ liệu thô (<c>dn</c>), dữ liệu so sánh không lọc
/// địa bàn (<c>Le</c>), ca phụ đã loại (<c>secInScope</c>), ca mới phát hiện trong kỳ (<c>Ae</c>) và tử vong trong kỳ
/// (<c>Sa</c>). Mỗi tập tính một lần khi dùng đến.
/// </summary>
public sealed class FilteredRecords
{
    private readonly Lazy<IReadOnlyList<CaseRecord>> analysis;
    private readonly Lazy<IReadOnlyList<CaseRecord>> raw;
    private readonly Lazy<IReadOnlyList<CaseRecord>> bench;
    private readonly Lazy<IReadOnlyList<CaseRecord>> secondary;
    private readonly Lazy<IReadOnlyList<CaseRecord>> periodNew;
    private readonly Lazy<IReadOnlyList<CaseRecord>> periodDeaths;

    /// <param name="deduped">Bản ghi đã gộp trùng (<c>j</c>).</param>
    /// <param name="rawRecords">Bản ghi thô (<c>dt</c>).</param>
    /// <param name="secondaryRecords">Bản ghi ca phụ đã loại (<c>secRemovedRecs</c>).</param>
    /// <param name="filter">Bộ lọc đã áp dụng.</param>
    /// <param name="period">Kỳ báo cáo đã áp dụng.</param>
    /// <param name="cutoff">Ngày chốt.</param>
    /// <param name="scope">Phạm vi tuyến; <paramref name="benchScope"/> là phạm vi so sánh của tuyến.</param>
    /// <param name="benchScope">Phạm vi so sánh của tuyến (tuyến xã so với cả tỉnh).</param>
    public FilteredRecords(
        IReadOnlyList<CaseRecord> deduped,
        IReadOnlyList<CaseRecord> rawRecords,
        IReadOnlyList<CaseRecord> secondaryRecords,
        CaseFilter filter,
        ReportPeriod period,
        DateOnly? cutoff,
        Func<CaseRecord, bool>? scope = null,
        Func<CaseRecord, bool>? benchScope = null)
    {
        Period = period;
        Cutoff = cutoff;
        Deduped = deduped;
        LifeCutoff = QualityContext.ReportLifeCutoff(cutoff, period);
        var main = filter.Predicate(false, LifeCutoff, scope);
        var compare = filter.Predicate(true, LifeCutoff, benchScope ?? scope);
        var matches = ReportPeriods.Matcher(period, cutoff);
        analysis = new(() => [.. deduped.Where(main)]);
        raw = new(() => [.. rawRecords.Where(main)]);
        bench = new(() => [.. deduped.Where(compare)]);
        secondary = new(() => [.. secondaryRecords.Where(main)]);
        periodNew = new(() => [.. Analysis.Where(r => matches(r.Year, r.Month, r.DxDate))]);
        periodDeaths = new(() => [.. Analysis.Where(r => CaseLife.ValidDeathEvent(r) && matches(r.DeathYear, r.DeathMonth, r.DeathDate))]);
    }

    /// <summary>Kỳ báo cáo.</summary>
    public ReportPeriod Period { get; }

    /// <summary>Toàn bộ hồ sơ đã gộp, trước bộ lọc (<c>j</c>).</summary>
    public IReadOnlyList<CaseRecord> Deduped { get; }

    /// <summary>Ngày chốt.</summary>
    public DateOnly? Cutoff { get; }

    /// <summary>Ngày tính còn sống/tử vong (<c>reportLifeCutoff</c>).</summary>
    public DateOnly? LifeCutoff { get; }

    /// <summary><c>At</c>: dữ liệu đã gộp trùng sau lọc.</summary>
    public IReadOnlyList<CaseRecord> Analysis => analysis.Value;

    /// <summary><c>dn</c>: dữ liệu thô sau lọc (tab Chất lượng).</summary>
    public IReadOnlyList<CaseRecord> Raw => raw.Value;

    /// <summary><c>Le</c>: dữ liệu so sánh, không áp bộ lọc địa bàn.</summary>
    public IReadOnlyList<CaseRecord> Bench => bench.Value;

    /// <summary><c>secInScope</c>: ca phụ đã loại, sau lọc.</summary>
    public IReadOnlyList<CaseRecord> Secondary => secondary.Value;

    /// <summary><c>Ae</c>: ca mới phát hiện trong kỳ.</summary>
    public IReadOnlyList<CaseRecord> PeriodNew => periodNew.Value;

    /// <summary><c>Sa</c>: tử vong trong kỳ (sự kiện tử vong hợp lệ).</summary>
    public IReadOnlyList<CaseRecord> PeriodDeaths => periodDeaths.Value;
}
