using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Text;

namespace Head.Engine.Records;

/// <summary>
/// 15 cờ lỗi logic của HEAD 1.0 (legacy/src/app.js: <c>Ri</c>, tên cờ ở <c>Tn</c>), tính trên bản ghi của dữ liệu thô.
/// Các cờ đọc cả bản ghi đã chuẩn hóa lẫn ô gốc (<c>N(t, field)</c>).
/// </summary>
/// <param name="columns">Cột của bảng, theo chỉ số của <see cref="ImportedRow.Values"/>.</param>
/// <param name="map">Cột nhận diện được.</param>
/// <param name="exportDate">Ngày xuất dữ liệu (ngày sửa tệp theo giờ Việt Nam; <c>Dn</c> của HEAD 1.0).</param>
/// <param name="currentYear">Năm hiện tại, mốc trên của năm sinh hợp lệ (HEAD 1.0 đọc đồng hồ máy).</param>
public sealed partial class LogicFlags(IReadOnlyList<string> columns, ColumnMap map, DateOnly exportDate, int currentYear)
{
    /// <summary>Ngày xuất dữ liệu (<c>Dn</c>).</summary>
    public DateOnly ExportDate => exportDate;

    /// <summary>Tên cờ theo thứ tự (<c>Tn</c>).</summary>
    public static readonly IReadOnlyList<string> Names =
    [
        "Không có thực tế nhưng có số CCCD/CMND/BHYT",
        "Đối tượng nguy cơ không phù hợp với đường lây truyền",
        "Ngày bắt đầu điều trị ARV trước ngày XN khẳng định",
        "Tình trạng AIDS nhưng thiếu ngày chẩn đoán AIDS",
        "Ngày tử vong trước ngày XN khẳng định",
        "Có ngày tử vong nhưng trạng thái vẫn còn sống",
        "Phụ nữ mang thai nhưng giới tính không phải nữ",
        "MSM nhưng giới tính không phải nam",
        "Thiếu ngày XN khẳng định hoặc có ngày sau ngày xuất dữ liệu",
        "Năm sinh không hợp lệ",
        "HTCT “Đang điều trị không yêu cầu rà soát” nhưng trạng thái điều trị hiện tại không phải Đang điều trị/Chuyển đi",
        "Trạng thái điều trị hiện tại là Tử vong nhưng người nhiễm còn sống",
        "HTCT “Đang điều trị” (tỉnh hiện tại/thường trú) nhưng người nhiễm đã tử vong",
        "HTCT “Không có thực tế” nhưng người nhiễm đã tử vong (có ngày tử vong)",
        "Tử vong không rõ ngày (thiếu hoặc sai ngày tử vong)",
    ];

    private static readonly Regex NoResidence = JsRegex.Create("không (có )?thực tế", ignoreCase: true);
    private static readonly Regex Pregnant = JsRegex.Create("pnmt|phụ nữ mang thai|giai đoạn chuyển dạ|thời kỳ mang thai", ignoreCase: true);
    private static readonly Regex Female = JsRegex.Create("nữ|female", ignoreCase: true);
    private static readonly Regex Aids = JsRegex.Create("aids", ignoreCase: true);

    [GeneratedRegex("^(tuvong|dachet|dead)", RegexOptions.CultureInvariant)]
    private static partial Regex ArtDeadKey();

    private readonly Dictionary<string, int> index = columns
        .Select((c, i) => (c, i))
        .GroupBy(x => x.c, StringComparer.Ordinal)
        .ToDictionary(g => g.Key, g => g.First().i, StringComparer.Ordinal);

    // AlnumKey (bỏ dấu qua chuẩn hóa Unicode) gọi khoảng mười lần cho mỗi hồ sơ trên vài cột giá trị lặp lại (giới tính,
    // đối tượng, tình trạng); giữ kết quả theo chuỗi trong đối tượng này.
    private readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> alnum = new(StringComparer.Ordinal);

    private string Alnum(string? s) => s is null ? TextNormalizer.AlnumKey(null) : alnum.GetOrAdd(s, TextNormalizer.AlnumKey);

    /// <summary><c>E(field)</c>: trường có cột trong tệp.</summary>
    private bool Has(string field) => map[field].Length > 0;

    /// <summary><c>N(t, field)</c>: ô gốc của trường; null khi trường không có cột, khóa không có hoặc ô null.</summary>
    private string? N(CaseRecord t, string field) =>
        map[field] is { Length: > 0 } col && index.TryGetValue(col, out var i) ? t.Raw.Get(i) : null;

    /// <summary><c>Number(N(t, "birth"))</c>: undefined là NaN, null là 0.</summary>
    private double BirthNumber(CaseRecord t)
    {
        if (map.Birth.Length == 0 || !index.TryGetValue(map.Birth, out var i) || !t.Raw.Has(i))
        {
            return double.NaN;
        }

        return t.Raw.Values[i] is { } s ? JsString.ToNumber(s) : 0;
    }

    /// <summary><c>Di</c>: hiện trạng cư trú (hiện tại hoặc thường trú) "Không (có) thực tế".</summary>
    private bool NoActualResidence(CaseRecord t) =>
        NoResidence.IsMatch(TextNormalizer.Clean(N(t, "resCurrent"))) || NoResidence.IsMatch(TextNormalizer.Clean(N(t, "resPermanent")));

    /// <summary><c>qi</c>: có ít nhất một số CCCD, CMND, BHYT.</summary>
    private bool HasIdNumber(CaseRecord t) =>
        new[] { N(t, "cccd"), N(t, "cmnd"), N(t, "bhyt") }.Any(v => !HivClassifier.IsUnknownValue(v));

    /// <summary><c>Li</c>: đối tượng MSM, con của người nhiễm, NCMT không khớp nhóm đường lây.</summary>
    public bool RiskRouteMismatch(CaseRecord t)
    {
        var e = HivClassifier.RiskRaw(N(t, "risk"));
        var n = HivClassifier.RouteGroup(N(t, "route"));
        var i = Alnum(e);
        if (e == "MSM")
        {
            return n != "Tình dục";
        }

        if (i.Contains("concuanguoinhiem", StringComparison.Ordinal))
        {
            return n != "Mẹ truyền sang con";
        }

        return (i == "ncmt" || i.Contains("nguoitiemchichmatuy", StringComparison.Ordinal) || i.Contains("tiemchichmatuy", StringComparison.Ordinal))
            && n != "Đường máu";
    }

    /// <summary><c>Fi</c>: đối tượng MSM.</summary>
    private bool IsMsmRisk(CaseRecord t)
    {
        var e = N(t, "risk");
        var n = Alnum(e);
        return HivClassifier.RiskRaw(e) == "MSM" || n == "msm" || n.Contains("namquanhetinhducdonggioi", StringComparison.Ordinal);
    }

    /// <summary><c>Ki</c>: giới tính nam.</summary>
    private bool IsMale(CaseRecord t) => Alnum(N(t, "sex")) is "nam" or "male";

    /// <summary><c>Pi</c>: năm sinh không phải số, nhỏ hơn 1900 hoặc lớn hơn năm hiện tại.</summary>
    private bool InvalidBirth(CaseRecord t)
    {
        var e = BirthNumber(t);
        return !double.IsFinite(e) || e < 1900 || e > currentYear;
    }

    /// <summary><c>zzResDT</c>: hiện trạng cư trú (hiện tại hoặc thường trú) chứa "Đang điều trị".</summary>
    private bool ResidenceOnTreatment(CaseRecord t) =>
        Alnum(N(t, "resCurrent")).Contains("dangdieutri", StringComparison.Ordinal)
        || Alnum(N(t, "resPermanent")).Contains("dangdieutri", StringComparison.Ordinal);

    /// <summary><c>unknownDeathDate</c>: tử vong mà ngày tử vong thiếu, sai hoặc trước Ngày XNKĐ.</summary>
    public static bool UnknownDeathDate(CaseRecord r) =>
        r.DeathDateInvalid
        || (r.DeathDate is { } death ? r.DxDate is { } dx && death < dx : HivClassifier.IsDead(r.Status));

    /// <summary><c>Ri</c>: 15 cờ theo thứ tự của <see cref="Names"/>.</summary>
    public bool[] Evaluate(CaseRecord t)
    {
        var e = t.DxDate;
        var n = t.ArvDate;
        var i = t.DeathDate;
        var hasRes = Has("resCurrent") || Has("resPermanent");
        return
        [
            NoActualResidence(t) && HasIdNumber(t),
            RiskRouteMismatch(t),
            n is { } arv && e is { } dx2 && arv < dx2,
            Aids.IsMatch(TextNormalizer.Clean(N(t, "aidsStatus"))) && HivClassifier.IsUnknownValue(N(t, "aidsDate")),
            i is { } death && e is { } dx4 && death < dx4,
            i is not null && HivClassifier.IsAlive(t.Status),
            Pregnant.IsMatch(TextNormalizer.Clean(N(t, "risk"))) && !Female.IsMatch(TextNormalizer.Clean(N(t, "sex"))),
            IsMsmRisk(t) && !IsMale(t),
            Has("dx") && (e is null || e > exportDate),
            InvalidBirth(t),
            Has("artStatus") && ResidenceOnTreatment(t) && !HivClassifier.IsOnArt(N(t, "artStatus")),
            Has("artStatus") && Has("status") && HivClassifier.IsAlive(t.Status)
                && ArtDeadKey().IsMatch(Alnum(N(t, "artStatus"))),
            Has("status") && hasRes && HivClassifier.IsDead(t.Status) && ResidenceOnTreatment(t),
            Has("status") && Has("death") && hasRes && HivClassifier.IsDead(t.Status) && i is not null && NoActualResidence(t),
            UnknownDeathDate(t),
        ];
    }
}
