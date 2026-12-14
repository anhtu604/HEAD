using Head.Domain.Tables;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Linkage;

/// <summary>
/// Một hồ sơ HIV INFO như <c>mapHivRecord</c> của HEAD 1.0 (<c>legacy/src/modules/linkage/engine.js</c>) trả về: các trường
/// lấy theo tên cột (so sau khi bỏ dấu, chữ thường, chỉ giữ chữ và số), ngày dạng yyyy-mm-dd, giấy tờ đã chuẩn hóa.
/// <see cref="BirthYear"/> null là null của JS.
/// </summary>
public sealed record HivLinkRecord
{
    public string PatientCode { get; init; } = "";
    public string Name { get; init; } = "";
    public string Sex { get; init; } = "";
    public int? BirthYear { get; init; }
    public string BirthDate { get; init; } = "";
    public string Cccd { get; init; } = "";
    public string Cmnd { get; init; } = "";
    public string Bhyt { get; init; } = "";
    public string DxDate { get; init; } = "";
    public string ArvDate { get; init; } = "";
    public string PermProvince { get; init; } = "";
    public string PermCommune { get; init; } = "";
    public string PermAddress { get; init; } = "";
    public string CurProvince { get; init; } = "";
    public string CurCommune { get; init; } = "";
    public string CurAddress { get; init; } = "";
    public string Status { get; init; } = "";
    public string TreatStatus { get; init; } = "";
    public string Facility { get; init; } = "";
    public string Risk { get; init; } = "";

    /// <summary>Tải lượng virus gần nhất, giữ nguyên chữ trong ô (không chuẩn hóa).</summary>
    public string Vl { get; init; } = "";

    public string VlDate { get; init; } = "";

    /// <summary>Ngày sớm nhất trong các cột kết thúc điều trị, bỏ trị, chuyển đi, ngừng điều trị.</summary>
    public string ArvEndDate { get; init; } = "";

    public string DeathDate { get; init; } = "";
    public string DeathCause { get; init; } = "";

    /// <summary>Ô ngày tử vong có chữ nhưng không đọc được ngày.</summary>
    public bool DeathDateInvalid { get; init; }

    private static readonly (string Field, string[] Aliases)[] Columns =
    [
        ("patientCode", ["Mã bệnh nhân", "Mã BN", "Mã HIV Info 3.1"]),
        ("name", ["Họ và tên", "Họ tên"]),
        ("sex", ["Giới", "Giới tính"]),
        ("birthYear", ["Năm sinh"]),
        ("birthDate", ["Ngày sinh", "Ngày tháng năm sinh"]),
        ("cccd", ["Số CCCD", "CCCD"]),
        ("cmnd", ["Số CMND", "CMND"]),
        ("bhyt", ["Số thẻ BHYT", "Thẻ BHYT"]),
        ("dxDate", ["Ngày XNKĐ", "Ngày XN khẳng định đầu tiên"]),
        ("arvDate", ["Ngày ARV", "Ngày điều trị ARV lần đầu"]),
        ("permProvince", ["Tỉnh/TP thường trú", "Tỉnh thường trú"]),
        ("permCommune", ["Xã/Phường thường trú", "Xã thường trú", "Phường/Xã thường trú"]),
        ("permAddress", ["Địa chỉ thường trú chi tiết"]),
        ("curProvince", ["Tỉnh HT", "Tỉnh/TP hiện tại", "Tỉnh hiện tại"]),
        ("curCommune", ["Xã HT", "Xã/Phường hiện tại", "Phường/Xã hiện tại", "Xã hiện tại", "Phường xã hiện tại"]),
        ("curAddress", ["Địa chỉ hiện tại chi tiết"]),
        ("status", ["Trạng thái người nhiễm", "Trạng thái 2"]),
        ("treatStatus", ["Trạng thái điều trị hiện tại", "Trạng thái điều trị", "artStatus"]),
        ("facility", ["Cơ sở điều trị hiện tại"]),
        ("risk", ["Đối tượng 2", "Đối tượng"]),
        ("vl", ["TLVR gần nhất", "Tải lượng virus", "Tải lượng virut", "Tải lượng virus gần nhất", "Tải lượng virut gần nhất",
            "Kết quả tải lượng virus", "Kết quả tải lượng virut"]),
        ("vlDate", ["Ngày XN TLVR", "Ngày TLVR gần nhất", "Ngày xét nghiệm tải lượng virus", "Ngày xét nghiệm tải lượng virut",
            "Ngày xét nghiệm tải lượng virus gần nhất"]),
        ("arvEndDate", ["Ngày kết thúc điều trị", "Ngày kết thúc điều trị ARV", "Ngày bỏ trị", "Ngày chuyển đi", "Ngày ngừng điều trị"]),
        ("deathDate", ["Ngày tử vong"]),
        ("deathCause", ["Nguyên nhân tử vong", "Nguyên nhân TV", "Lý do tử vong"]),
    ];

    // Tên trường và các tên cột của nó, đã qua key() (tên trường đứng đầu, như hivAliases).
    private static readonly Dictionary<string, string[]> Keys = Columns.ToDictionary(
        c => c.Field, c => c.Aliases.Prepend(c.Field).Select(Key).ToArray(), StringComparer.Ordinal);

    /// <summary>
    /// <c>mapHivRecord(row)</c> trên một dòng gốc đã gộp trùng (<c>_raw</c> của bản ghi app): ô của cột trùng khóa thì
    /// cột sau thắng, như <c>new Map(Object.entries(row))</c>.
    /// </summary>
    /// <param name="columns">Tên cột của bảng, theo thứ tự của dòng.</param>
    /// <param name="row">Dòng gốc.</param>
    /// <param name="currentYear">Năm hiện tại, mốc trên của năm sinh hợp lệ.</param>
    public static HivLinkRecord Map(IReadOnlyList<string> columns, ImportedRow row, int currentYear)
    {
        var cells = new Dictionary<string, string?>(StringComparer.Ordinal);
        for (var i = 0; i < columns.Count; i++)
        {
            if (row.Has(i))
            {
                cells[Key(columns[i])] = row.Get(i);
            }
        }

        string Pick(string field)
        {
            foreach (var name in Keys[field])
            {
                if (cells.TryGetValue(name, out var v) && !string.IsNullOrEmpty(v))
                {
                    return v;
                }
            }

            return "";
        }

        var birthDate = Pick("birthDate");
        var deathValue = Pick("deathDate");
        var deathDate = NormalizeDate(deathValue);
        return new HivLinkRecord
        {
            PatientCode = Clean(Pick("patientCode")),
            Name = Clean(Pick("name")),
            Sex = CountrySex(Pick("sex")),
            BirthYear = NormalizeBirthYear(Pick("birthYear"), birthDate, currentYear),
            BirthDate = NormalizeDate(birthDate),
            Cccd = NormalizeId(Pick("cccd")),
            Cmnd = NormalizeId(Pick("cmnd")),
            Bhyt = NormalizeId(Pick("bhyt")),
            DxDate = NormalizeDate(Pick("dxDate")),
            ArvDate = NormalizeDate(Pick("arvDate")),
            PermProvince = Clean(Pick("permProvince")),
            PermCommune = Clean(Pick("permCommune")),
            PermAddress = Clean(Pick("permAddress")),
            CurProvince = Clean(Pick("curProvince")),
            CurCommune = Clean(Pick("curCommune")),
            CurAddress = Clean(Pick("curAddress")),
            Status = Clean(Pick("status")),
            TreatStatus = Clean(Pick("treatStatus")),
            Facility = Clean(Pick("facility")),
            Risk = Clean(Pick("risk")),
            Vl = Pick("vl"),
            VlDate = NormalizeDate(Pick("vlDate")),
            ArvEndDate = IsoMin(Keys["arvEndDate"].Select(name => NormalizeDate(cells.GetValueOrDefault(name)))),
            DeathDate = deathDate,
            DeathCause = Clean(Pick("deathCause")),
            DeathDateInvalid = Clean(deathValue).Length > 0 && deathDate.Length == 0,
        };
    }
}
