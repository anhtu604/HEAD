using System.Text.Json.Serialization;

namespace Head.Engine.Hmed;

/// <summary>Tải lượng virus của một bản ghi đã chuẩn bị (<c>parseVlInfo</c> của hmed.js).</summary>
public sealed class HmedVlInfo
{
    public bool HasTest { get; set; }
    public bool In12m { get; set; }
    public bool Undetected { get; set; }
    public bool Suppressed { get; set; }
    public bool Measurable { get; set; }
    public string Date { get; set; } = "";
    public string Year { get; set; } = "";
}

/// <summary>
/// Một bệnh nhân đã chuẩn bị cho tab Phân tích HMED (<c>prepareRecords(...).items[i]</c>): trạng thái tại ngày chốt, giới,
/// nhóm tuổi, nhóm đối tượng, cơ sở, địa bàn (tỉnh theo 34 tỉnh mới), ngày bắt đầu ARV, mức quá hẹn, tải lượng virus, lao,
/// giấy tờ, các cờ chất lượng. <see cref="Idx"/> là chỉ số bệnh nhân trong kết quả gộp (<c>raw.idx</c>).
/// </summary>
public sealed class HmedRecord
{
    [JsonIgnore]
    public HmedPatient Raw { get; set; } = new();

    public int Idx { get; set; }
    public string Uuid { get; set; } = "";
    public bool DuplicateUuid { get; set; }
    public bool HasEpisode { get; set; }
    public string BaseStatus { get; set; } = "";
    public string Status6 { get; set; } = "";
    public bool TransIn { get; set; }
    public bool IsManaged { get; set; }
    public bool IsLostReason { get; set; }
    public bool IsLostOverdue { get; set; }
    public string Sex { get; set; } = "";
    public string AgeBand { get; set; } = "";
    public List<string> Risks { get; set; } = [];
    public bool HasRisk { get; set; }
    public string Facility { get; set; } = "";
    public string OpcProvNew { get; set; } = "";
    public string PermProvDisplay { get; set; } = "";
    public string PermProvNorm { get; set; } = "";
    public string PermProvNew { get; set; } = "";
    public string PermCommDisplay { get; set; } = "";
    public string PermCommNorm { get; set; } = "";
    public string CommuneKey { get; set; } = "";
    public string StartDate { get; set; } = "";
    public bool IsNewType { get; set; }

    /// <summary>"onTime", "le30", "d31_90", "gt90", "noAppt"; null khi bệnh nhân đã kết thúc đợt hoặc chưa có đợt.</summary>
    public string? OverdueBucket { get; set; }

    public HmedVlInfo Vl { get; set; } = new();
    public bool TbScreened { get; set; }
    public bool TbTreated { get; set; }
    public bool LtbiScreened { get; set; }
    public bool LtbiTreated { get; set; }
    public bool LtbiCompleted { get; set; }
    public HmedIdCheck IdCheck { get; set; } = new("EMPTY", []);
    public bool MissingBirthYear { get; set; }
    public bool MissingPermanentAddress { get; set; }
    public bool MissingCurrentAddress { get; set; }
    public bool AppointmentBeforeVisit { get; set; }
    public bool EndDateNoReason { get; set; }
    public bool MissingVisitOrAppointment { get; set; }
    public bool ArvBeforeDiagnosis { get; set; }
    public bool EpisodeEndBeforeStart { get; set; }
}

/// <summary>Kết quả <c>prepareRecords</c>: ngày chốt, đầu kỳ 12 tháng, các bản ghi, tỉnh của các OPC (theo số bệnh nhân giảm dần).</summary>
public sealed class HmedPrepared
{
    public string Cutoff { get; set; } = "";
    public string Start12m { get; set; } = "";
    public List<HmedRecord> Items { get; set; } = [];

    /// <summary>Tỉnh (khóa 34 tỉnh mới) khi mọi OPC cùng một tỉnh; nhiều tỉnh thì rỗng.</summary>
    public string LocalProvKey { get; set; } = "";

    /// <summary>Các tỉnh của OPC và số bệnh nhân, nhiều nhất trước (<c>opcProvs</c>; <c>localProvSet</c> là các khóa).</summary>
    public List<KeyValuePair<string, int>> OpcProvs { get; set; } = [];
}

/// <summary>Bộ lọc của tab Phân tích HMED (<c>filterRecords</c>). Null là không lọc theo mục đó.</summary>
public sealed record HmedFilters(
    IReadOnlySet<string>? Facilities = null, IReadOnlySet<string>? Provinces = null, IReadOnlySet<string>? Communes = null,
    IReadOnlySet<string>? Sexes = null, IReadOnlySet<string>? Ages = null, IReadOnlySet<string>? Risks = null,
    string ArvFrom = "", string ArvTo = "");

public sealed class HmedReportKpi
{
    public int Total { get; set; }
    public int UniqueUuids { get; set; }
    public int Active { get; set; }
    public int TransferredIn { get; set; }
    public int TransferredInAll { get; set; }
    public int Managed { get; set; }
    public int TransferredOut { get; set; }
    public int Lost { get; set; }
    public int LostByReason { get; set; }
    public int LostByOverdue { get; set; }
    public int MissingVisit { get; set; }
    public int Deaths { get; set; }
    public int NoEpisode { get; set; }
    public int ArvUnknown { get; set; }
    public int Stopped { get; set; }
    public int NewInPeriod { get; set; }
    public string NewPeriodLabel { get; set; } = "";
    public int Vl12mCount { get; set; }
    public double? Vl12mPct { get; set; }
    public int VlAnyManagedCount { get; set; }
    public int VlUndatedManagedCount { get; set; }
    public int VlSuppressedCount { get; set; }
    public int VlInterpretableCount { get; set; }
    public double? VlSuppressedPct { get; set; }
    public int VlUndetectedCount { get; set; }
    public int Vl12mSuppressedCount { get; set; }
    public int Vl12mInterpretableCount { get; set; }
}

public sealed class HmedFacilityRow
{
    public string Facility { get; set; } = "";
    public int Total { get; set; }
    public Dictionary<string, int> Statuses { get; set; } = [];
}

public sealed class HmedQuarterPoint
{
    public string Key { get; set; } = "";
    public string Label { get; set; } = "";
    public int NewCount { get; set; }
    public int AllCount { get; set; }
}

public sealed class HmedYearPoint
{
    public string Label { get; set; } = "";
    public int NewCount { get; set; }
    public int AllCount { get; set; }
}

public sealed class HmedTrend
{
    public List<HmedQuarterPoint> ByQuarter { get; set; } = [];
    public List<HmedYearPoint> ByYear { get; set; } = [];
}

public sealed class HmedPyramid
{
    public List<string> Bands { get; set; } = [.. HmedStatus.AgeBands];
    public int[] Male { get; set; } = new int[6];
    public int[] Female { get; set; } = new int[6];
    public int UnknownAge { get; set; }
    public int UnknownSex { get; set; }
    public int TotalManaged { get; set; }
}

public sealed class HmedRiskRow
{
    public string Label { get; set; } = "";
    public int Count { get; set; }
    public double Pct { get; set; }
}

public sealed class HmedRetentionSet
{
    public HmedRetention M6 { get; set; } = new();
    public HmedRetention M12 { get; set; } = new();
    public HmedRetention M24 { get; set; } = new();
}

public sealed class HmedCohortRow
{
    public string Cohort { get; set; } = "";
    public HmedRetention M6 { get; set; } = new();
    public HmedRetention M12 { get; set; } = new();
    public HmedRetention M24 { get; set; } = new();
}

public sealed class HmedRetentionReport
{
    public HmedRetentionSet Overall { get; set; } = new();
    public List<HmedCohortRow> ByCohort { get; set; } = [];
}

public sealed class HmedOverdue
{
    public int Le30 { get; set; }

    [JsonPropertyName("d31_90")]
    public int D31To90 { get; set; }

    public int Gt90 { get; set; }
    public int OnTime { get; set; }
    public int NoAppt { get; set; }
    public int TotalOverdue { get; set; }
}

public sealed class HmedVlYear
{
    public string Year { get; set; } = "";
    public int Tested { get; set; }
    public int Suppressed { get; set; }
    public int Undetected { get; set; }
    public int Interpretable { get; set; }
    public double? SupPct { get; set; }
}

public sealed class HmedTbReport
{
    public int WithEpisode { get; set; }
    public int Managed { get; set; }
    public int Screened { get; set; }
    public int Treated { get; set; }
    public double? ScreenedPct { get; set; }
    public double? TreatedPct { get; set; }
}

public sealed class HmedLtbiReport
{
    public bool HasData { get; set; }
    public int Eligible { get; set; }
    public int Screened { get; set; }
    public int Treated { get; set; }
    public int Completed { get; set; }
}

public sealed class HmedProvinceRow
{
    public string NormKey { get; set; } = "";
    public string Province { get; set; } = "";
    public int Count { get; set; }
    public bool IsLocal { get; set; }
}

public sealed class HmedCommuneRow
{
    public string ProvinceNew { get; set; } = "";
    public string ProvinceLabel { get; set; } = "";
    public string CommuneNorm { get; set; } = "";
    public string CommuneLabel { get; set; } = "";
    public int Count { get; set; }
}

public sealed class HmedJurisdiction
{
    public string LocalProvinceLabel { get; set; } = "";
    public int InProvince { get; set; }
    public int OutProvince { get; set; }
    public int UnknownProvince { get; set; }
    public List<HmedProvinceRow> ByProvince { get; set; } = [];
    public List<HmedCommuneRow> ByCommune { get; set; } = [];
}

public sealed class HmedReportQuality
{
    public int Total { get; set; }
    public int MissingBirthYear { get; set; }
    public int MissingPermanentAddress { get; set; }
    public int MissingCurrentAddress { get; set; }
    public int MissingRisk { get; set; }
    public int AppointmentBeforeVisit { get; set; }
    public int EndDateNoReason { get; set; }
    public int Cmnd9 { get; set; }
    public int Cccd12 { get; set; }
    public int CccdErrors { get; set; }
    public int InvalidFormat { get; set; }
    public int CccdInvalidTotal { get; set; }
    public int MissingId { get; set; }
    public int DuplicateUuidRows { get; set; }
    public int MissingVisitOrAppointment { get; set; }
    public int ArvBeforeDiagnosis { get; set; }
    public int EpisodeEndBeforeStart { get; set; }
    public Dictionary<string, int> IdFlags { get; set; } = [];
}

/// <summary>Một nhận định (mức "info", "warn", "high"): tiêu đề, dữ kiện, câu hỏi gợi ý rà soát.</summary>
public sealed class HmedInsight
{
    public string Level { get; set; } = "";
    public string Title { get; set; } = "";
    public string Fact { get; set; } = "";
    public string Question { get; set; } = "";
}

/// <summary>Báo cáo của tab Phân tích HMED (<c>computeReport(prepared, filters)</c> của HEAD 1.0).</summary>
public sealed class HmedReport
{
    public string CutoffDate { get; set; } = "";
    public HmedReportKpi Kpi { get; set; } = new();
    public Dictionary<string, int> Status6 { get; set; } = [];
    public List<HmedFacilityRow> ByFacility { get; set; } = [];
    public HmedTrend Trend { get; set; } = new();
    public HmedPyramid Pyramid { get; set; } = new();
    public List<HmedRiskRow> Risk { get; set; } = [];
    public HmedRetentionReport Retention { get; set; } = new();
    public HmedOverdue Overdue { get; set; } = new();
    public List<HmedVlYear> VlByYear { get; set; } = [];
    public HmedTbReport Tb { get; set; } = new();
    public HmedLtbiReport Ltbi { get; set; } = new();
    public HmedJurisdiction Jurisdiction { get; set; } = new();
    public HmedReportQuality Quality { get; set; } = new();
    public List<HmedInsight> Insights { get; set; } = [];
}
