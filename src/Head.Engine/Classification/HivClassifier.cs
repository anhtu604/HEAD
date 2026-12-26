using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Text;

namespace Head.Engine.Classification;

/// <summary>
/// Phân loại đối tượng, đường lây, trạng thái và nhóm tuổi của HEAD 1.0
/// (legacy/src/app.js: <c>Jn</c>, <c>Ce</c>, <c>$i</c>, <c>$e</c>, <c>wt</c>, <c>ke</c>, <c>ie</c>, <c>Ci</c>, <c>be</c>).
/// </summary>
public static partial class HivClassifier
{
    public const string Unknown = "Không rõ";

    /// <summary>16 nhóm đối tượng chuẩn (<c>vn</c>), theo thứ tự hiển thị.</summary>
    public static readonly IReadOnlyList<string> RiskGroups =
    [
        "MSM", "NCMT", "Tình dục khác giới", "Bạn tình/vợ chồng NN HIV", "Người bán dâm", "Người mua dâm", "PNMT",
        "Con của NN HIV", "Bệnh nhân lao", "Nghi ngờ AIDS", "Người mắc STI", "Phạm nhân/trại viên", "Người cho máu",
        "Khám tuyển NVQS", "Khác", "Không rõ",
    ];

    /// <summary>Từ khóa nhận diện nhóm đối tượng (<c>Ye</c>), xét theo thứ tự; khớp chuỗi con trên chữ thường.</summary>
    private static readonly (string Keyword, string Group)[] RiskKeywords =
    [
        ("không rõ", "Không rõ"), ("chưa rõ", "Không rõ"), ("mang thai", "PNMT"), ("pnmt", "PNMT"), ("chích", "NCMT"),
        ("ncmt", "NCMT"), ("đồng giới", "MSM"), ("msm", "MSM"), ("bán dâm", "Người bán dâm"), ("mại dâm", "Người bán dâm"),
        ("mua dâm", "Người mua dâm"), ("con của người nhiễm", "Con của NN HIV"), ("với người nhiễm", "Bạn tình/vợ chồng NN HIV"),
        ("vợ, chồng", "Bạn tình/vợ chồng NN HIV"), ("vợ/chồng", "Bạn tình/vợ chồng NN HIV"), ("bạn tình", "Bạn tình/vợ chồng NN HIV"),
        ("bệnh nhân lao", "Bệnh nhân lao"), ("nghi ngờ", "Nghi ngờ AIDS"), ("nghi aids", "Nghi ngờ AIDS"),
        ("nhiễm trùng", "Người mắc STI"), ("phạm nhân", "Phạm nhân/trại viên"), ("trại viên", "Phạm nhân/trại viên"),
        ("trại giam", "Phạm nhân/trại viên"), ("tạm giam", "Phạm nhân/trại viên"), ("giáo dưỡng", "Phạm nhân/trại viên"),
        ("cai nghiện", "Phạm nhân/trại viên"), ("máu", "Người cho máu"), ("quân sự", "Khám tuyển NVQS"),
        ("nvqs", "Khám tuyển NVQS"), ("tình dục khác giới", "Tình dục khác giới"), ("khác", "Khác"),
    ];

    /// <summary><c>Jn</c>: nhóm đối tượng chuẩn từ giá trị cột Đối tượng.</summary>
    public static string RiskGroup(string? value)
    {
        var e = JsString.ToLower(TextNormalizer.Clean(value));
        if (e.Length == 0)
        {
            return Unknown;
        }

        foreach (var g in RiskGroups)
        {
            if (JsString.ToLower(g) == e)
            {
                return g;
            }
        }

        foreach (var (keyword, group) in RiskKeywords)
        {
            if (e.Contains(keyword, StringComparison.Ordinal))
            {
                return group;
            }
        }

        return "Khác";
    }

    /// <summary><c>Ce</c>: rút gọn vài giá trị Đối tượng gốc (PNMT, MSM), còn lại giữ nguyên.</summary>
    public static string RiskRaw(string? value)
    {
        var e = TextNormalizer.Clean(value);
        return e switch
        {
            "PNMT. Giai đoạn chuyển dạ, đẻ" or "PNMT. Thời kỳ mang thai" or "Phụ nữ mang thai" => "PNMT",
            "Người có quan hệ tình dục đồng giới" => "MSM",
            "" or Unknown => Unknown,
            _ => e,
        };
    }

    [GeneratedRegex(@"\bmsm\b", RegexOptions.IgnoreCase | RegexOptions.ECMAScript)]
    private static partial Regex MsmWord();

    [GeneratedRegex("quan hệ tình dục đồng giới", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex MsmPhrase();

    /// <summary><c>$i</c>: giá trị Đối tượng chỉ MSM.</summary>
    public static bool IsMsm(string? value)
    {
        var e = value ?? "";
        return e == "MSM" || MsmWord().IsMatch(e) || MsmPhrase().IsMatch(e);
    }

    /// <summary><c>$e</c>: bốn nhóm đường lây.</summary>
    public static string RouteGroup(string? value)
    {
        var e = TextNormalizer.Clean(value);
        if (e.Length == 0)
        {
            return Unknown;
        }

        var n = TextNormalizer.AlnumKey(e);
        if (n.StartsWith("ma1", StringComparison.Ordinal) || n.Contains("layquaduongmau", StringComparison.Ordinal)
            || n.Contains("tiemchichmatuy", StringComparison.Ordinal) || n.Contains("truyenmau", StringComparison.Ordinal)
            || n.Contains("tainannghenghiep", StringComparison.Ordinal))
        {
            return "Đường máu";
        }

        if (n.StartsWith("ma2", StringComparison.Ordinal) || n.Contains("layquaduongtinhduc", StringComparison.Ordinal)
            || n.Contains("tinhducdonggioi", StringComparison.Ordinal) || n.Contains("tinhduckhacgioi", StringComparison.Ordinal))
        {
            return "Tình dục";
        }

        return n.StartsWith("ma3", StringComparison.Ordinal) || n.Contains("metruyensangcon", StringComparison.Ordinal)
            ? "Mẹ truyền sang con"
            : Unknown;
    }

    [GeneratedRegex(@"^(còn sống|alive)\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex AliveValue();

    /// <summary><c>wt</c>: trạng thái Còn sống.</summary>
    public static bool IsAlive(string? status) => AliveValue().IsMatch(TextNormalizer.Clean(status));

    /// <summary><c>ke</c>: trạng thái Tử vong.</summary>
    public static bool IsDead(string? status) =>
        TextNormalizer.AlnumKey(status) is "tuvong" or "datuvong" or "dachet" or "dead";

    [GeneratedRegex("^(đang điều trị|chuyển đi)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex OnArtValue();

    /// <summary><c>ie</c>: trạng thái điều trị là Đang điều trị hoặc Chuyển đi.</summary>
    public static bool IsOnArt(string? artStatus) =>
        OnArtValue().IsMatch(TextNormalizer.Clean(artStatus).Normalize(NormalizationForm.FormC));

    /// <summary>
    /// <c>Ci</c>: nhóm tuổi ca mới (5 nhóm) theo năm sinh và năm của ngày tham chiếu. Năm sinh theo kiểu số của JS:
    /// null, 0 hoặc NaN là không rõ; NaN khác 0 rơi vào nhóm cuối như HEAD 1.0.
    /// </summary>
    public static string AgeGroupNew(double? birthYear, DateOnly? at)
    {
        if (IsFalsy(birthYear) || at is null)
        {
            return Unknown;
        }

        var n = at.Value.Year - birthYear!.Value;
        return n < 15 ? "<15" : n < 20 ? "15–19" : n < 25 ? "20–24" : n < 50 ? "25–49" : "50+";
    }

    /// <summary><c>Kt</c>: 5 nhóm tuổi phát hiện theo thứ tự hiển thị (giá trị khác, như "Không rõ", đứng trước).</summary>
    public static readonly IReadOnlyList<string> AgeGroups = ["<15", "15–19", "20–24", "25–49", "50+"];

    /// <summary><c>fn</c>: bốn nhóm đường lây theo thứ tự hiển thị.</summary>
    public static readonly IReadOnlyList<string> RouteGroups = ["Tình dục", "Đường máu", "Mẹ truyền sang con", Unknown];

    /// <summary><c>be</c>: nhóm tuổi người còn sống, tử vong (6 nhóm).</summary>
    public static string AgeGroupAlive(double? birthYear, DateOnly? at)
    {
        if (IsFalsy(birthYear) || at is null)
        {
            return Unknown;
        }

        var n = at.Value.Year - birthYear!.Value;
        return n < 18 ? "<18" : n < 30 ? "18–29" : n < 45 ? "30–44" : n < 60 ? "45–59" : n < 75 ? "60–74" : "75+";
    }

    /// <summary>5 nhóm tuổi của mẫu báo cáo Word tuyến Tỉnh (QĐ-T67). Chỉ dùng cho báo cáo này.</summary>
    public static readonly IReadOnlyList<string> ReportAgeGroups = ["0–14", "15–29", "30–39", "40–49", "50+"];

    /// <summary>Nhóm tuổi QĐ-T67. Tuổi tính như <see cref="AgeGroupNew"/> và <see cref="AgeGroupAlive"/>: năm của mốc trừ năm sinh.</summary>
    public static string ReportAgeGroup(double? birthYear, DateOnly? at)
    {
        if (IsFalsy(birthYear) || at is null) return Unknown;
        var n = at.Value.Year - birthYear!.Value;
        return ReportAgeGroups[n < 15 ? 0 : n < 30 ? 1 : n < 40 ? 2 : n < 50 ? 3 : 4];
    }

    private static bool IsFalsy(double? v) => v is null || v.Value == 0 || double.IsNaN(v.Value);
}
