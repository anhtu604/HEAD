using Head.Domain.Tables;
using Head.Engine.Classification;

namespace Head.Engine.Records;

/// <summary>
/// Bản ghi đã chuẩn hóa của một ca (đối tượng do hàm <c>Ne</c> của HEAD 1.0 tạo). Tên thuộc tính theo tên trường của
/// HEAD 1.0; ngày là ngày lịch theo giờ Việt Nam.
/// </summary>
public sealed class CaseRecord
{
    /// <summary><c>_raw</c>: dòng gốc.</summary>
    public required ImportedRow Raw { get; init; }

    /// <summary><c>_src</c>: số dòng trong tệp (dòng tiêu đề là 1).</summary>
    public required int Src { get; init; }

    public required string Province { get; init; }

    public required string ProvinceCode { get; init; }

    /// <summary>Khu vực (tỉnh cũ) tra từ tên xã hoặc mã; "Chưa mapping" khi không tìm thấy.</summary>
    public required string Region { get; init; }

    public required string Commune { get; init; }

    public required string CommuneCode { get; init; }

    /// <summary>"Tỉnh|Xã" dùng để gom theo xã.</summary>
    public required string CommuneKey { get; init; }

    public required DateOnly? DxDate { get; init; }

    public required DateOnly? ArvDate { get; init; }

    public required DateOnly? DeathDate { get; init; }

    /// <summary>Ô Ngày tử vong có nội dung nhưng không đọc được ngày.</summary>
    public required bool DeathDateInvalid { get; init; }

    /// <summary>Ngày sớm nhất trong các cột kết thúc điều trị ARV.</summary>
    public required DateOnly? ArvEndDate { get; init; }

    public required DateOnly? VlDate { get; init; }

    /// <summary>Năm của Ngày XNKĐ dạng chuỗi, "" khi không có.</summary>
    public required string Year { get; init; }

    public required int? Month { get; init; }

    public required string DeathYear { get; init; }

    public required int? DeathMonth { get; init; }

    /// <summary>Năm sinh khi lớn hơn 1900 (số theo kiểu JS, có thể có phần thập phân).</summary>
    public required double? BirthYear { get; init; }

    /// <summary>Nhóm tuổi tại ngày tử vong (6 nhóm).</summary>
    public required string DeathAge { get; init; }

    public required string Sex { get; init; }

    /// <summary>Nhóm tuổi tại Ngày XNKĐ (5 nhóm).</summary>
    public required string Age { get; init; }

    public required string Risk { get; init; }

    public required string Route { get; init; }

    public required string Ethnicity { get; init; }

    public required string FilterEthnicity { get; init; }

    public required string DiagnosisFacility { get; init; }

    public required string TreatmentFacility { get; init; }

    public required string Residence { get; init; }

    public required string Status { get; init; }

    /// <summary>Đang điều trị hoặc Chuyển đi.</summary>
    public required bool Art { get; init; }

    public required string ArtStatus { get; init; }

    /// <summary>Thời gian từ XNKĐ tới ARV: "≤7 ngày", "&gt;7 ngày", "Lỗi: ARV trước XNKĐ", "Thiếu/không hợp lệ XNKĐ", "Chưa điều trị".</summary>
    public required string ArtTime { get; init; }

    public required string DeathCause { get; init; }

    public required string RecentStage { get; init; }

    public required string Vl { get; init; }

    public required DateOnly? AidsDate { get; init; }

    public required string AidsStatus { get; init; }

    /// <summary>"Có AIDS" hoặc "Không ghi nhận AIDS".</summary>
    public required string Aids { get; init; }

    // LECH-39 (D07): nơi sàng lọc và tỉnh sàng lọc / tỉnh XN khẳng định (có giá trị mặc định an toàn cho bộ kiểm thử khác).
    public string ScreeningFacility { get; init; } = HivClassifier.Unknown;

    public string ScreeningDistrict { get; init; } = "";

    public string ScreeningProvince { get; init; } = RecordNormalizer.UnknownPlace;

    public string DiagnosisProvince { get; init; } = RecordNormalizer.UnknownPlace;

    /// <summary>15 cờ lỗi logic (<see cref="LogicFlags"/>); chỉ bản ghi của dữ liệu thô có, null với dữ liệu đã gộp trùng.</summary>
    public IReadOnlyList<bool>? Flags { get; set; }

    /// <summary><c>anyLogic</c>: có ít nhất một cờ lỗi logic.</summary>
    public bool AnyLogic => Flags?.Any(f => f) ?? false;
}
