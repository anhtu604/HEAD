namespace Head.Engine.Issues;

/// <summary>Một loại cảnh báo của tab Vấn đề (<c>_n</c>, <c>zzNm</c> của HEAD 1.0).</summary>
/// <param name="Code">Mã loại (như trong <c>tiers.json</c>).</param>
/// <param name="Label">Tên loại cảnh báo.</param>
/// <param name="Group">Nhóm câu hỏi giám sát (Xu hướng, Ở đâu, Điều trị…).</param>
/// <param name="Weight">Trọng số cố định dùng để sắp xếp.</param>
/// <param name="Question">Câu hỏi cần tìm hiểu.</param>
/// <param name="Source">Nguồn đối chiếu.</param>
/// <param name="Implemented">Đã tính được từ dữ liệu HIV INFO (<c>implementedInApp</c>).</param>
/// <param name="Method">Cách tính (cột "Cách tính" của bảng ngưỡng, <c>oa</c>).</param>
/// <param name="DefaultYellow">Ngưỡng Vàng mặc định khi tuyến không có <c>summaryYellow</c>.</param>
/// <param name="DefaultRed">Ngưỡng Đỏ mặc định khi tuyến không có <c>summaryRed</c>.</param>
public sealed record IssueKind(
    string Code, string Label, string Group, int Weight, string Question, string Source, bool Implemented, string Method = "",
    string DefaultYellow = "", string DefaultRed = "");

/// <summary>Các loại cảnh báo của HEAD 1.0, theo thứ tự của <c>_n</c>.</summary>
public static class IssueCatalog
{
    public const string Trend = "XU_HUONG_TONG";
    public const string Phcr = "PHCR_XA";
    public const string Cluster = "XA_CUM_NM";
    public const string Residence = "XA_HTCT";
    public const string Mix = "CO_CAU";
    public const string LateDiagnosis = "CD_MUON";
    public const string EarlyDeath = "TV_SOM";
    public const string NoArv = "CHUA_ARV";
    public const string LostArv = "MAT_DAU_DT";
    public const string ViralLoad = "TLVR_QUA_HAN";
    public const string LateEntry = "TRE_NHAP";
    public const string Missing = "THIEU_TT";
    public const string Logic = "LOI_LOGIC";
    public const string Duplicate = "TRUNG";

    public static readonly IReadOnlyList<IssueKind> All =
    [
        new(Trend, "Xu hướng ca mới chung", "Xu hướng", 60,
            "Thay đổi do số người được xét nghiệm thay đổi hay do tỷ lệ dương tính thay đổi? Trong kỳ có đợt/chiến dịch xét nghiệm, thay đổi cơ sở xét nghiệm? Các tháng gần nhất đã nhập đủ chưa?",
            "Báo cáo xét nghiệm HTS (số XN, số dương tính) cùng kỳ; sổ A10; kế hoạch xét nghiệm cộng đồng", true,
            "Ca mới năm cuối kỳ so với năm trước (cùng khoảng tháng)", "Thay đổi ≥10%", "Thay đổi ≥20%"),
        new(Phcr, "Cảnh báo dịch xã/phường (PHCR)", "Ở đâu", 50,
            "Ca tăng tập trung ở nhóm đối tượng, độ tuổi nào? Có đợt xét nghiệm chủ động, nhập dồn hồ sơ cũ, ca chuyển đến/ngoại tỉnh hay dấu hiệu lây truyền mới (nhiễm mới)?",
            "Trạm y tế xã/phường; sổ XNKĐ và ngày nhập liệu; kết quả xét nghiệm nhiễm mới; đánh giá dịch tễ thực địa (theo dự thảo HD PHCR 01/12/2026)", true,
            "Tổng ca mới 12 tháng [T−11…T] (X) so với 3 chu kỳ 12 tháng nền (A, B, C) theo xã/phường (dự thảo HD PHCR 01/12/2026 – chưa ban hành)",
            "Ca tháng T ≥ ngưỡng tháng của tỉnh (minMonthly, nếu nhập)", "X > μ + 2σ và X > μ + k (mặc định k = 2; đủ 48 tháng nền)"),
        new(Cluster, "Cụm nhiễm mới", "Ở đâu", 55,
            "Các ca nhiễm mới có liên quan dịch tễ (cùng mạng lưới bạn tình/bạn chích, cùng địa điểm)? Có cần điều tra, truy vết và xét nghiệm bạn tình/bạn chích?",
            "Phiếu điều tra ca nhiễm mới; trạm y tế xã; cơ sở điều trị", false),
        new(Residence, "Xã/phường nhiều HTCT cần rà soát", "Chất lượng", 20,
            "Người \"Không có thực tế/Mất dấu/Chưa xác định\" ở xã này thực tế ở đâu? Có cần rà soát lại địa chỉ?",
            "Trạm y tế xã; cơ sở điều trị", true,
            "Người còn sống có HTCT không thực tế/mất dấu/chưa xác định (xã ≥20 người còn sống)", "≥30%", "≥60%"),
        new(Mix, "Thay đổi cơ cấu đối tượng", "Ai", 40,
            "Tỷ trọng tăng do số ca nhóm này tăng hay do nhóm khác giảm? Có thay đổi cách ghi nhận đối tượng (giảm \"Không rõ\"/\"Khác\")? Hoạt động tiếp cận, xét nghiệm, PrEP cho nhóm này thay đổi ra sao?",
            "Số liệu tiếp cận, xét nghiệm, PrEP của nhóm; báo cáo dự án/tổ chức cộng đồng", false),
        new(LateDiagnosis, "Chẩn đoán muộn", "Phát hiện muộn", 35,
            "Nhóm nào phát hiện muộn nhiều nhất (tuổi, giới, đối tượng, nơi phát hiện)? Tỷ lệ có CD4 lúc chẩn đoán là bao nhiêu (mẫu số có đại diện không)?",
            "Hồ sơ OPC (CD4 ban đầu, giai đoạn lâm sàng); nguồn phát hiện", false),
        new(EarlyDeath, "Tử vong sớm sau chẩn đoán", "Phát hiện muộn", 35,
            "Người tử vong sớm được phát hiện ở đâu, CD4 ban đầu bao nhiêu? Đã được kết nối ARV kịp thời chưa? Nguyên nhân tử vong?",
            "Sổ A6, giấy báo tử; hồ sơ bệnh viện/OPC", true,
            "Chẩn đoán trong 24 tháng gần nhất và tử vong trong 12 tháng sau chẩn đoán", "≥10 người", "≥50 người"),
        new(NoArv, "Ca mới chưa kết nối ARV", "Điều trị", 40,
            "Ca chưa kết nối đang ở đâu (chưa đến OPC, điều trị nơi khác, mất liên lạc)? Dữ liệu điều trị đã đồng bộ với HIV INFO chưa?",
            "Danh sách chuyển gửi; dữ liệu OPC; trạng thái kết nối DLĐT", true,
            "Ca mới 12 tháng gần nhất chưa có ngày ARV hoặc ARV >30 ngày sau XNKĐ (cần ≥20 ca mới và cột ngày ARV)", "≥20%", "≥50%"),
        new(LostArv, "Mất dấu điều trị", "Điều trị", 30,
            "Người đã từng điều trị nhưng hiện không \"Đang điều trị\": bỏ trị, chuyển đi hay chưa cập nhật?",
            "Dữ liệu OPC; danh sách bỏ trị/chuyển đi", false),
        new(ViralLoad, "Tải lượng virus quá hạn", "Điều trị", 30,
            "Người đang điều trị chưa có tải lượng virus trong 12 tháng: chưa được làm hay chưa cập nhật?",
            "Phòng xét nghiệm TLVR; hồ sơ OPC", false),
        new(LateEntry, "Trễ nhập liệu", "Chất lượng", 25,
            "Độ trễ nhập liệu có làm số các tháng gần nhất thấp giả tạo không? Cơ sở nào nhập trễ?",
            "Ngày nhập liệu theo cơ sở khẳng định", false),
        new(Missing, "Thiếu thông tin", "Chất lượng", 20,
            "Thông tin thiếu tập trung ở xã/cơ sở nào? Có thể bổ sung từ nguồn nào?",
            "Trạm y tế xã; OPC; hồ sơ gốc", false),
        new(Logic, "Lỗi logic dữ liệu", "Chất lượng", 20,
            "Lỗi do nhập liệu hay do dữ liệu nguồn? Ưu tiên xác minh loại lỗi nào trước?",
            "Danh sách hồ sơ có cờ trong HIV INFO; hồ sơ gốc", true,
            "Hồ sơ dữ liệu thô còn sống có ≥1 cờ logic", "Có hồ sơ", "≥10%"),
        new(Duplicate, "Bản ghi trùng", "Chất lượng", 15,
            "Các hồ sơ nghi trùng có phải cùng một người? Hồ sơ nào là ca chính?",
            "CCCD, mã MPI, cơ sở khẳng định", true,
            "Bản ghi đã gộp qua gộp trùng 3 bước", "≥1 bản ghi", "≥100 bản ghi"),
    ];

    private static readonly Dictionary<string, IssueKind> ByCode = All.ToDictionary(k => k.Code, StringComparer.Ordinal);

    /// <summary>Loại cảnh báo theo mã.</summary>
    public static IssueKind Get(string code) => ByCode[code];

    /// <summary>Bảy loại đã tính được, theo thứ tự bảng ngưỡng của HEAD 1.0 (<c>oa</c>).</summary>
    public static readonly IReadOnlyList<string> ImplementedOrder = [Trend, Phcr, NoArv, EarlyDeath, Residence, Logic, Duplicate];
}
