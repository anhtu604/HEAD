using System.Text.Json.Serialization;

namespace Head.Engine.Hmed;

/// <summary>
/// Một đợt điều trị của HMED (sheet DOT_DIEU_TRI, hoặc các cột đợt điều trị của sheet bệnh nhân). Ba trường null là
/// trường không có trong đối tượng JS (đợt mà <c>mergeHmed</c> dựng lại từ dòng bệnh nhân không có chúng).
/// </summary>
public sealed class HmedEpisode
{
    public string PatientType { get; set; } = "";
    public string StartDate { get; set; } = "";
    public string FirstArvDate { get; set; } = "";
    public string EndDate { get; set; } = "";
    public string EndReason { get; set; } = "";
    public string LastVisitDate { get; set; } = "";
    public string NextVisitDate { get; set; } = "";
    public string TransferFromDate { get; set; } = "";
    public string TransferToFacility { get; set; } = "";
    public string Facility { get; set; } = "";
    public string Province { get; set; } = "";
    public string Regimen { get; set; } = "";

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? InitialRegimen { get; set; }

    public string Vl { get; set; } = "";

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Cd4 { get; set; }

    public string DxDate { get; set; } = "";
    public string VlDate { get; set; } = "";

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? BhytExpiry { get; set; }
}

/// <summary>Một lần khám (sheet LICH_SU_KHAM_).</summary>
public sealed class HmedVisit
{
    public string Date { get; set; } = "";
    public string StartDate { get; set; } = "";
    public string NextDate { get; set; } = "";
    public string Regimen { get; set; } = "";
    public bool Screened { get; set; }

    public HmedVisit Copy() => (HmedVisit)MemberwiseClone();
}

/// <summary>Một kết quả tải lượng virus; <see cref="Detail"/> null khi lấy từ cột tóm tắt (không có trường detail).</summary>
public sealed class HmedLab
{
    public string Date { get; set; } = "";
    public string Result { get; set; } = "";

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Detail { get; set; }
}

/// <summary>
/// Một ngày bắt đầu điều trị lao. <see cref="First"/> đúng khi lấy từ cột "Ngày bắt đầu ĐT lao lần đầu" của sheet bệnh nhân,
/// sai khi lấy từ cột "Ngày bắt đầu điều trị lao" của sheet DIEU_TRI_LAO_. Giữ riêng vì hai cột có thể ghi khác nhau.
/// </summary>
public sealed record HmedTbStart(string Date, bool First)
{
    /// <summary>Bỏ dòng trùng cả ngày và nguồn, xếp theo ngày rồi tới nguồn.</summary>
    internal static List<HmedTbStart> Sorted(IEnumerable<HmedTbStart> starts) =>
        [.. starts.Where(s => s.Date.Length > 0).Distinct().OrderBy(s => s.Date, StringComparer.Ordinal).ThenBy(s => s.First)];
}

/// <summary>
/// Một bệnh nhân HMED như <c>parseHmed</c>, <c>mergeHmed</c> của HEAD 1.0 trả về. Trường null có chú thích
/// <c>WhenWritingNull</c> là trường không có trong đối tượng JS; <see cref="BirthYear"/> null là null của JS.
/// </summary>
public sealed class HmedPatient
{
    public int Idx { get; set; }
    public string CaseCode { get; set; } = "";
    public string Uuid { get; set; } = "";
    public bool DuplicateUuid { get; set; }
    public string Name { get; set; } = "";
    public string Sex { get; set; } = "";
    public int? BirthYear { get; set; }
    public string Id { get; set; } = "";
    public HmedIdCheck IdCheck { get; set; } = new("EMPTY", []);
    public string Cccd { get; set; } = "";
    public string Cmnd { get; set; } = "";
    public string Bhyt { get; set; } = "";
    public string BhytExpiry { get; set; } = "";
    public string PermProvince { get; set; } = "";
    public string PermCommune { get; set; } = "";
    public string PermAddress { get; set; } = "";
    public string CurProvince { get; set; } = "";
    public string CurCommune { get; set; } = "";
    public string CurAddress { get; set; } = "";
    public string Facility { get; set; } = "";
    public string Province { get; set; } = "";
    public string DxDate { get; set; } = "";
    public string DxFacility { get; set; } = "";
    public string Risk { get; set; } = "";
    public string PatientType { get; set; } = "";
    public string FirstPatientType { get; set; } = "";
    public bool HasEpisode { get; set; }
    public string FirstArvDate { get; set; } = "";
    public string ArvDate { get; set; } = "";
    public string EndDate { get; set; } = "";
    public string EndReason { get; set; } = "";
    public string TransferFromDate { get; set; } = "";
    public string TransferToFacility { get; set; } = "";
    public string LastVisitDate { get; set; } = "";
    public string NextVisitDate { get; set; } = "";
    public string Regimen { get; set; } = "";
    public string Cd4 { get; set; } = "";
    public string Vl { get; set; } = "";
    public string VlDate { get; set; } = "";

    [JsonPropertyName("lastVL")]
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public HmedLab? LastVL { get; set; }

    public List<HmedLab> ViralLoads { get; set; } = [];
    public bool TbScreened { get; set; }
    public bool TbTreated { get; set; }

    /// <summary>
    /// Các ngày bắt đầu điều trị lao đọc được, xếp theo ngày (G07e; HEAD 1.0 không có trường này). Rỗng: tệp không ghi ngày nào,
    /// kể cả khi <see cref="TbTreated"/> đúng nhờ cột có/không. Null: tệp nạp trước khi HEAD giữ ngày, cần nạp lại mới có.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public List<HmedTbStart>? TbStarts { get; set; }

    /// <summary>
    /// <see cref="TbStarts"/> có thể thiếu ngày, vì một trong hai lý do: bệnh nhân gộp từ nhiều tệp mà có tệp nạp trước khi HEAD
    /// giữ ngày, hoặc sheet DIEU_TRI_LAO_ có ngày nhưng nhiều người chung UUID nên không biết ngày đó của ai.
    /// Dấu này được lưu và giữ qua các lần gộp. Nơi dùng ngày nên hỏi <see cref="TbStartsComplete"/>.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool TbStartsPartial { get; set; }

    /// <summary>Không còn ngày nào bị bỏ sót. Chỉ khi đúng thì danh sách rỗng mới có nghĩa là nguồn không ghi ngày.</summary>
    [JsonIgnore]
    public bool TbStartsComplete => TbStarts is not null && !TbStartsPartial;

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? LtbiTreated { get; set; }

    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public bool? LtbiCompleted { get; set; }

    public List<HmedEpisode> EpisodeHistory { get; set; } = [];
    public List<HmedVisit> Visits { get; set; } = [];
    public List<string> VisitDates { get; set; } = [];
    public List<string> SourceFile { get; set; } = [];

    /// <summary>Bản sao nông (<c>{...patient}</c>).</summary>
    public HmedPatient Copy() => (HmedPatient)MemberwiseClone();
}

/// <summary>Thông tin một tệp HMED đã đọc (<c>parseHmed(...).meta</c>).</summary>
public sealed class HmedFileMeta
{
    public List<string> Facilities { get; set; } = [];
    public List<string> Provinces { get; set; } = [];
    public string MaxVisitDate { get; set; } = "";
    public List<string> SheetsFound { get; set; } = [];
    public string FileName { get; set; } = "";
    public List<string> Files { get; set; } = [];
}

/// <summary>Kết quả đọc một tệp HMED: các bệnh nhân và thông tin tệp. Ngày khám mới nhất của tệp ở <see cref="HmedFileMeta.MaxVisitDate"/>.</summary>
public sealed class HmedParsedFile
{
    public List<HmedPatient> Patients { get; set; } = [];
    public HmedFileMeta Meta { get; set; } = new();
}

/// <summary>Một nhóm nghi trùng sau khi gộp (chỉ số bệnh nhân, lý do chính, các lý do).</summary>
public sealed class HmedSuspectedGroup
{
    public List<int> PatientIdxs { get; set; } = [];
    public string Reason { get; set; } = "";
    public List<string> Reasons { get; set; } = [];
}

/// <summary>Thông tin sau khi gộp nhiều tệp HMED (<c>mergeHmed(...).meta</c>).</summary>
public sealed class HmedMergedMeta
{
    public List<string> Facilities { get; set; } = [];
    public List<string> Provinces { get; set; } = [];
    public List<string> SheetsFound { get; set; } = [];
    public string MaxVisitDate { get; set; } = "";
    public string MinMaxVisitDate { get; set; } = "";
    public double MaxDateSpreadDays { get; set; }
    public bool DateSpreadWarning { get; set; }
    public int FileCount { get; set; }
    public List<string> Files { get; set; } = [];
    public int DuplicateRows { get; set; }
    public int WithinFileDuplicateRows { get; set; }
    public int MergedPatientsCount { get; set; }
    public int CrossFileDuplicateRows { get; set; }
    public int TransferMergedCount { get; set; }
    public Dictionary<string, int> TransferMergedByKey { get; set; } = [];
    public int SuspectedDuplicates { get; set; }
    public Dictionary<string, int> SuspectedByReason { get; set; } = [];
    public List<HmedSuspectedGroup> SuspectedGroups { get; set; } = [];
}

/// <summary>Kết quả gộp: bệnh nhân sau gộp, ngày khám mới nhất của các tệp, thông tin gộp.</summary>
public sealed class HmedMerged
{
    public List<HmedPatient> Patients { get; set; } = [];
    public HmedMergedMeta Meta { get; set; } = new();

    /// <summary>Thuộc tính không liệt kê <c>patients.maxVisitDate</c> (bằng <see cref="HmedMergedMeta.MaxVisitDate"/>).</summary>
    [JsonIgnore]
    public string MaxVisitDate => Meta.MaxVisitDate;
}

/// <summary>Đọc, ghi JSON của dữ liệu HMED (tên trường như HEAD 1.0).</summary>
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(HmedParsedFile))]
[JsonSerializable(typeof(HmedMerged))]
[JsonSerializable(typeof(HmedPatient))]
[JsonSerializable(typeof(List<HmedPatient>))]
[JsonSerializable(typeof(HmedAnalysis))]
[JsonSerializable(typeof(HmedPrepared))]
[JsonSerializable(typeof(HmedRecord))]
[JsonSerializable(typeof(HmedReport))]
[JsonSerializable(typeof(HmedFilterOptions))]
[JsonSerializable(typeof(HmedMapView))]
[JsonSerializable(typeof(List<string>))]
public sealed partial class HmedJson : JsonSerializerContext;
