using Head.Engine.Text;

namespace Head.Engine.Columns;

/// <summary>
/// Cột nhận diện được trong tệp HIV INFO: hàm <c>Ti</c> của HEAD 1.0 (legacy/src/app.js). Mỗi trường là tên cột đầu tiên
/// (theo thứ tự tên chấp nhận) có khóa tiêu đề trùng (<see cref="TextNormalizer.FindColumn"/>), "" khi không có.
/// </summary>
public sealed class ColumnMap
{
    /// <summary>Tên chấp nhận của từng trường, theo thứ tự khai báo của <c>Ti</c> (trừ <c>arvEnd</c>).</summary>
    // KB-06: tên cột mẫu query HIV INFO 71 cột được thêm vào cuối mỗi danh sách chấp nhận (KB-07, KB-08 đánh dấu riêng).
    internal static readonly (string Key, string[] Names)[] Fields =
    [
        ("province", ["Tỉnh HT", "Tỉnh/TP hiện tại", "Tỉnh hiện tại"]),
        ("provinceCode", ["Mã Tỉnh/TP hiện tại", "Mã tỉnh hiện tại", "Mã Tỉnh HT", "ID Tinh HT"]),
        ("commune", ["Xã HT", "Xã/Phường hiện tại", "Phường/Xã hiện tại", "Xã hiện tại", "Phường xã hiện tại"]),
        ("communeCode", ["Mã Phường/Xã hiện tại", "Mã Xã/Phường hiện tại", "Mã xã hiện tại", "Mã Xã HT", "ID Xa HT"]),
        ("dx", ["Ngày XNKĐ", "Ngày XN khẳng định đầu tiên"]),
        ("sex", ["Giới", "Giới tính"]),
        ("birth", ["Năm sinh"]),
        ("risk", ["Đối tượng 2", "Đối tượng"]),
        ("route", ["Đường lây", "Đường lây 2"]),
        ("ethnicity", ["Dân tộc"]),
        ("diagnosisFacility", ["Cơ sở khẳng định đầu tiên", "Cơ sở xét nghiệm khẳng định", "Cơ sở xét nghiệm khẳng định đầu tiên", "Cơ sở khẳng định", "Nơi XNKĐ", "Nơi xét nghiệm khẳng định", "Nơi khẳng định HIV"]),
        ("detectionSite", ["Nơi phát hiện", "Cơ sở phát hiện", "Cơ sở phát hiện HIV", "Tỉnh/TP phát hiện", "Tỉnh phát hiện"]),
        ("treatmentFacility", ["Cơ sở điều trị hiện tại", "Cơ sở điều trị", "Nơi điều trị hiện tại"]),
        ("resCurrent", ["Hiện trạng cư trú theo Tỉnh hiện tại", "Hiện trạng cư trú - Tỉnh Hiện tại", "Hiện trạng cư trú", "Hiện trạng cư trú hiện tại"]),
        ("death", ["Ngày tử vong"]),
        ("name", ["Họ và tên", "Họ tên"]),
        ("patientCode", ["Mã bệnh nhân", "Mã BN", "Mã HIV Info 3.1", "Mã người nhiễm", "IDQL"]),
        ("updatedAt", ["Ngày cập nhật", "Ngày cập nhật gần nhất", "Ngày sửa đổi", "Ngày cập nhật hồ sơ"]),
        ("cccd", ["Số CCCD", "CCCD", "Số giấy tờ"]), // KB-08
        ("cmnd", ["Số CMND", "CMND"]),
        ("bhyt", ["Số thẻ BHYT"]),
        ("status", ["Trạng thái người nhiễm", "Trạng thái 2", "Trang Thai NN"]),
        ("arv", ["Ngày ARV", "Ngày điều trị ARV lần đầu", "Ngày ARV đầu tiên"]),
        ("vlDate", ["Ngày XN TLVR", "Ngày TLVR gần nhất", "Ngày xét nghiệm tải lượng virus", "Ngày xét nghiệm tải lượng virut", "Ngày xét nghiệm tải lượng virus gần nhất", "Ngay lam XN TLVR"]),
        ("artStatus", ["Trạng thái điều trị hiện tại", "Trạng thái điều trị"]),
        ("deathCause", ["Nguyên nhân tử vong", "Nguyên nhân TV", "Lý do tử vong"]),
        ("screen", ["Kết quả sàng lọc nhiễm mới", "Kết quả sàng lọc nhiễm mới (RTRI)"]),
        ("vl", ["TLVR gần nhất", "Tải lượng virus", "Kết quả tải lượng virut", "Kết quả tải lượng virus", "KQXN TLVR"]),
        ("recentConclusion", ["Kết luận nhiễm mới", "Nhiễm mới", "Kết luận", "RITA"]),
        ("aidsStatus", ["Tình trạng AIDS", "Trạng thái AIDS", "AIDS"]),
        ("aidsDate", ["Ngày chẩn đoán AIDS", "Ngày CĐ AIDS"]),
        ("recent", ["Kết luận chẩn đoán nhiễm mới", "Kết luận nhiễm mới", "Nhiễm mới", "Kết luận", "RITA"]),
        ("resPermanent", ["Hiện trạng cư trú theo Tỉnh thường trú", "Hiện trạng cư trú - Tỉnh thường trú", "Hiện trạng cư trú Tỉnh thường trú", "Hiện trạng cư trú thường trú"]),
        ("provincePermanent", ["Tỉnh/TP thường trú", "Tỉnh thường trú", "Tinh TT"]),
        ("communePermanent", ["Xã/Phường thường trú", "Xã thường trú", "Phường/Xã thường trú", "Xa TT"]),
        ("bloodSite", ["Nơi lấy máu", "Cơ sở lấy máu"]),
        ("consentRecent", ["Đồng ý làm XNNM", "Đồng ý làm xét nghiệm nhiễm mới", "Tư vấn và đồng ý XNNM"]),
        ("rapidRecent", ["Kết quả XN bằng sinh phẩm nhanh", "Kết quả xét nghiệm bằng sinh phẩm nhanh", "Kết quả XN sinh phẩm nhanh", "Ket qua nhiem moi bang sinh pham nhanh"]),
        ("recentDone", ["Kết quả XN bằng sinh phẩm nhanh", "Kết quả xét nghiệm bằng sinh phẩm nhanh", "Được làm xét nghiệm nhiễm mới", "Đã làm xét nghiệm nhiễm mới", "Ket qua nhiem moi bang sinh pham nhanh"]),
        ("transferSurveillanceDate", ["Ngày chuyển giám sát ca bệnh", "Ngày chuyển GSCB", "Ngay chuyen quan ly"]),
        ("suspectedDuplicate", ["Nghi trùng", "Nghi trùng HIV INFO", "Cờ nghi trùng"]),
        ("caseType", ["Phân loại ca (Ca chính/phụ)", "Phân loại ca (Ca chính / phụ)", "Phân loại ca", "Loại ca (Ca chính/phụ)", "Loại ca", "Ca phụ"]), // KB-07
    ];

    /// <summary><c>arvEndColumns</c>: mỗi tên được tìm riêng, giữ các cột tìm thấy.</summary>
    internal static readonly string[] ArvEndNames = ["Ngày kết thúc điều trị", "Ngày kết thúc điều trị ARV", "Ngày bỏ trị", "Ngày chuyển đi", "Ngày ngừng điều trị"];

    // KB-06: các cột mới của mẫu query (chỉ phát vào Entries() khi tệp có cột để giữ oracle mẫu chuẩn không đổi).
    internal static readonly string[] ProvinceDxNames = ["Tỉnh XN khẳng định", "Tinh XNKĐ"];
    internal static readonly string[] DataEntryDateNames = ["Ngày nhập liệu", "Ngay nhap lieu"];
    internal static readonly string[] RecentTestDateNames =
        ["Ngày XNNM", "Ngay XNNM", "Ngày làm XNNM", "Ngay lam XNNM", "Ngày xét nghiệm nhiễm mới", "Ngay xet nghiem nhiem moi"];

    private readonly Dictionary<string, string> values;
    private readonly string rawDataEntryDate;

    private ColumnMap(Dictionary<string, string> values, IReadOnlyList<string> arvEnd, string rawDataEntryDate)
    {
        this.values = values;
        ArvEnd = arvEnd;
        this.rawDataEntryDate = rawDataEntryDate;
    }

    /// <summary><c>Ti</c>: nhận diện cột từ tiêu đề.</summary>
    public static ColumnMap Detect(IReadOnlyList<string> headers)
    {
        var values = new Dictionary<string, string>(Fields.Length + 3);
        foreach (var (key, names) in Fields)
        {
            values[key] = TextNormalizer.FindColumn(headers, names);
        }

        // KB-06: nhận diện thêm Tỉnh XNKĐ, Ngày nhập liệu riêng và Ngày XNNM.
        values["provinceDx"] = TextNormalizer.FindColumn(headers, ProvinceDxNames);
        var rawDataEntryDate = TextNormalizer.FindColumn(headers, DataEntryDateNames);
        values["dataEntryDate"] = rawDataEntryDate.Length > 0 ? rawDataEntryDate : values["transferSurveillanceDate"];
        values["recentTestDate"] = TextNormalizer.FindColumn(headers, RecentTestDateNames);

        var arvEnd = ArvEndNames.Select(n => TextNormalizer.FindColumn(headers, [n])).Where(c => c.Length > 0).ToArray();
        return new ColumnMap(values, arvEnd, rawDataEntryDate);
    }

    /// <summary>Tên cột của trường <paramref name="key"/> (tên trường như HEAD 1.0), "" khi không có.</summary>
    public string this[string key] => values[key];

    /// <summary>Các trường theo thứ tự khóa của đối tượng <c>Ti</c> trả về, kể cả ba bí danh cuối.</summary>
    public IEnumerable<(string Key, object Value)> Entries()
    {
        var arvAt = Array.FindIndex(Fields, f => f.Key == "arv") + 1;
        for (var i = 0; i < Fields.Length; i++)
        {
            if (i == arvAt)
            {
                yield return ("arvEnd", ArvEnd);
            }

            yield return (Fields[i].Key, values[Fields[i].Key]);
        }

        yield return ("provinceCurrent", Province);
        yield return ("communeCurrent", Commune);
        // KB-06: giữ nguyên bí danh dataEntryDate khi tệp không có cột "Ngày nhập liệu", dùng cột riêng khi có.
        yield return ("dataEntryDate", DataEntryDate);
        if (ProvinceDx.Length > 0)
        {
            yield return ("provinceDx", ProvinceDx);
        }
    }

    /// <summary>Các cột kết thúc điều trị ARV tìm thấy.</summary>
    public IReadOnlyList<string> ArvEnd { get; }

    /// <summary><c>province</c>: Tỉnh HT, Tỉnh/TP hiện tại, Tỉnh hiện tại.</summary>
    public string Province => values["province"];

    /// <summary><c>provinceCode</c>: Mã Tỉnh/TP hiện tại, Mã tỉnh hiện tại, Mã Tỉnh HT.</summary>
    public string ProvinceCode => values["provinceCode"];

    /// <summary><c>commune</c>: Xã HT, Xã/Phường hiện tại, Phường/Xã hiện tại….</summary>
    public string Commune => values["commune"];

    /// <summary><c>communeCode</c>: Mã Phường/Xã hiện tại, Mã Xã/Phường hiện tại, Mã xã hiện tại….</summary>
    public string CommuneCode => values["communeCode"];

    /// <summary><c>dx</c>: Ngày XNKĐ, Ngày XN khẳng định đầu tiên.</summary>
    public string Dx => values["dx"];

    /// <summary><c>sex</c>: Giới, Giới tính.</summary>
    public string Sex => values["sex"];

    /// <summary><c>birth</c>: Năm sinh.</summary>
    public string Birth => values["birth"];

    /// <summary><c>risk</c>: Đối tượng 2, Đối tượng.</summary>
    public string Risk => values["risk"];

    /// <summary><c>route</c>: Đường lây, Đường lây 2.</summary>
    public string Route => values["route"];

    /// <summary><c>ethnicity</c>: Dân tộc.</summary>
    public string Ethnicity => values["ethnicity"];

    /// <summary><c>diagnosisFacility</c>: Cơ sở khẳng định đầu tiên, Cơ sở xét nghiệm khẳng định, Cơ sở xét nghiệm khẳng định đầu tiên….</summary>
    public string DiagnosisFacility => values["diagnosisFacility"];

    /// <summary><c>detectionSite</c>: Nơi phát hiện, Cơ sở phát hiện, Cơ sở phát hiện HIV….</summary>
    public string DetectionSite => values["detectionSite"];

    /// <summary><c>treatmentFacility</c>: Cơ sở điều trị hiện tại, Cơ sở điều trị, Nơi điều trị hiện tại.</summary>
    public string TreatmentFacility => values["treatmentFacility"];

    /// <summary><c>resCurrent</c>: Hiện trạng cư trú theo Tỉnh hiện tại, Hiện trạng cư trú - Tỉnh Hiện tại, Hiện trạng cư trú.</summary>
    public string ResCurrent => values["resCurrent"];

    /// <summary><c>death</c>: Ngày tử vong.</summary>
    public string Death => values["death"];

    /// <summary><c>name</c>: Họ và tên, Họ tên.</summary>
    public string Name => values["name"];

    /// <summary><c>patientCode</c>: Mã bệnh nhân, Mã BN, Mã HIV Info 3.1….</summary>
    public string PatientCode => values["patientCode"];

    /// <summary><c>updatedAt</c>: Ngày cập nhật, Ngày cập nhật gần nhất, Ngày sửa đổi….</summary>
    public string UpdatedAt => values["updatedAt"];

    /// <summary><c>cccd</c>: Số CCCD, CCCD.</summary>
    public string Cccd => values["cccd"];

    /// <summary><c>cmnd</c>: Số CMND, CMND.</summary>
    public string Cmnd => values["cmnd"];

    /// <summary><c>bhyt</c>: Số thẻ BHYT.</summary>
    public string Bhyt => values["bhyt"];

    /// <summary><c>status</c>: Trạng thái người nhiễm, Trạng thái 2.</summary>
    public string Status => values["status"];

    /// <summary><c>arv</c>: Ngày ARV, Ngày điều trị ARV lần đầu.</summary>
    public string Arv => values["arv"];

    /// <summary><c>vlDate</c>: Ngày XN TLVR, Ngày TLVR gần nhất, Ngày xét nghiệm tải lượng virus….</summary>
    public string VlDate => values["vlDate"];

    /// <summary><c>artStatus</c>: Trạng thái điều trị hiện tại, Trạng thái điều trị.</summary>
    public string ArtStatus => values["artStatus"];

    /// <summary><c>deathCause</c>: Nguyên nhân tử vong, Nguyên nhân TV, Lý do tử vong.</summary>
    public string DeathCause => values["deathCause"];

    /// <summary><c>screen</c>: Kết quả sàng lọc nhiễm mới, Kết quả sàng lọc nhiễm mới (RTRI).</summary>
    public string Screen => values["screen"];

    /// <summary><c>vl</c>: TLVR gần nhất, Tải lượng virus, Kết quả tải lượng virut….</summary>
    public string Vl => values["vl"];

    /// <summary><c>recentConclusion</c>: Kết luận nhiễm mới, Nhiễm mới, Kết luận.</summary>
    public string RecentConclusion => values["recentConclusion"];

    /// <summary><c>aidsStatus</c>: Tình trạng AIDS, Trạng thái AIDS, AIDS.</summary>
    public string AidsStatus => values["aidsStatus"];

    /// <summary><c>aidsDate</c>: Ngày chẩn đoán AIDS, Ngày CĐ AIDS.</summary>
    public string AidsDate => values["aidsDate"];

    /// <summary><c>recent</c>: Kết luận chẩn đoán nhiễm mới, Kết luận nhiễm mới, Nhiễm mới….</summary>
    public string Recent => values["recent"];

    /// <summary><c>resPermanent</c>: Hiện trạng cư trú theo Tỉnh thường trú, Hiện trạng cư trú - Tỉnh thường trú, Hiện trạng cư trú Tỉnh thường trú.</summary>
    public string ResPermanent => values["resPermanent"];

    /// <summary><c>provincePermanent</c>: Tỉnh/TP thường trú, Tỉnh thường trú.</summary>
    public string ProvincePermanent => values["provincePermanent"];

    /// <summary><c>communePermanent</c>: Xã/Phường thường trú, Xã thường trú, Phường/Xã thường trú.</summary>
    public string CommunePermanent => values["communePermanent"];

    /// <summary><c>bloodSite</c>: Nơi lấy máu, Cơ sở lấy máu.</summary>
    public string BloodSite => values["bloodSite"];

    /// <summary><c>consentRecent</c>: Đồng ý làm XNNM, Đồng ý làm xét nghiệm nhiễm mới, Tư vấn và đồng ý XNNM.</summary>
    public string ConsentRecent => values["consentRecent"];

    /// <summary><c>rapidRecent</c>: Kết quả XN bằng sinh phẩm nhanh, Kết quả xét nghiệm bằng sinh phẩm nhanh, Kết quả XN sinh phẩm nhanh.</summary>
    public string RapidRecent => values["rapidRecent"];

    /// <summary><c>recentDone</c>: Kết quả XN bằng sinh phẩm nhanh, Kết quả xét nghiệm bằng sinh phẩm nhanh, Được làm xét nghiệm nhiễm mới….</summary>
    public string RecentDone => values["recentDone"];

    /// <summary><c>transferSurveillanceDate</c>: Ngày chuyển giám sát ca bệnh, Ngày chuyển GSCB.</summary>
    public string TransferSurveillanceDate => values["transferSurveillanceDate"];

    /// <summary><c>suspectedDuplicate</c>: Nghi trùng, Nghi trùng HIV INFO, Cờ nghi trùng.</summary>
    public string SuspectedDuplicate => values["suspectedDuplicate"];

    /// <summary><c>caseType</c>: Phân loại ca (Ca chính/phụ), Phân loại ca (Ca chính / phụ), Phân loại ca….</summary>
    public string CaseType => values["caseType"];

    /// <summary><c>provinceCurrent</c>: bí danh của <see cref="Province"/>.</summary>
    public string ProvinceCurrent => Province;

    /// <summary><c>communeCurrent</c>: bí danh của <see cref="Commune"/>.</summary>
    public string CommuneCurrent => Commune;

    /// <summary><c>dataEntryDate</c>: cột Ngày nhập liệu riêng (KB-06) nếu có, không thì bí danh của <see cref="TransferSurveillanceDate"/>.</summary>
    public string DataEntryDate => rawDataEntryDate.Length > 0 ? rawDataEntryDate : TransferSurveillanceDate;

    /// <summary>KB-06: tệp có cột Ngày nhập liệu riêng (không dùng bí danh ngày chuyển GSCB).</summary>
    public bool HasOwnDataEntryDate => rawDataEntryDate.Length > 0;

    /// <summary>KB-06: <c>provinceDx</c>: Tỉnh XN khẳng định, Tinh XNKĐ.</summary>
    public string ProvinceDx => values["provinceDx"];

    /// <summary>KB-06: <c>recentTestDate</c>: Ngày XNNM, Ngay XNNM.</summary>
    public string RecentTestDate => values["recentTestDate"];

    /// <summary>KB-07: cột <see cref="CaseType"/> là cột "Ca phụ" ghi mã HIV INFO của ca chính (ô khác rỗng là ca phụ).</summary>
    public bool IsPrimaryIdCaseType => CaseType.Length > 0 && TextNormalizer.HeaderKey(CaseType) == "caphu";

    /// <summary>KB-08: có cột CCCD riêng (khác cột giấy tờ dùng chung "Số giấy tờ" chứa lẫn CCCD và CMND 9/12 số).</summary>
    public bool HasDedicatedCccd => Cccd.Length > 0 && TextNormalizer.HeaderKey(Cccd) != "sogiayto";
}
