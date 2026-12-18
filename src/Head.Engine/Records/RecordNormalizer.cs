using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Dates;
using Head.Engine.Geo;
using Head.Engine.Text;

namespace Head.Engine.Records;

/// <summary>Chuẩn hóa bản ghi: hàm <c>Ne</c> của HEAD 1.0 (legacy/src/app.js).</summary>
/// <param name="columns">Cột của bảng, theo chỉ số của <see cref="ImportedRow.Values"/>.</param>
/// <param name="map">Cột nhận diện được.</param>
/// <param name="communes">Danh mục xã để tra khu vực.</param>
public sealed class RecordNormalizer(IReadOnlyList<string> columns, ColumnMap map, CommuneLookup communes)
{
    /// <summary><c>X</c>: tên tỉnh, xã khi ô trống.</summary>
    public const string UnknownPlace = "Không xác định";

    /// <summary>Khu vực khi không tra được xã.</summary>
    public const string Unmapped = "Chưa mapping";

    // Khu vực theo (tỉnh, xã, mã tỉnh, mã xã) đã làm sạch: tra danh mục qua nhiều bước chuẩn hóa chữ, mà các cặp tỉnh, xã
    // lặp lại rất nhiều. Bảng thuộc lần chuẩn hóa này (không giữ sau khi nạp xong).
    private readonly System.Collections.Concurrent.ConcurrentDictionary<(string Province, string Commune, string ProvinceCode, string CommuneCode), string> regions = new();

    private static readonly Regex RecentText = JsRegex.Create("nhiễm mới|rtri", ignoreCase: true);

    private readonly Dictionary<string, int> index = columns
        .Select((c, i) => (c, i))
        .GroupBy(x => x.c, StringComparer.Ordinal)
        .ToDictionary(g => g.Key, g => g.First().i, StringComparer.Ordinal);

    /// <summary><c>t[n.field]</c>: null khi không nhận diện được cột, cột không có trong bảng, khóa không có hoặc ô null.</summary>
    private string? Cell(ImportedRow row, string colName) =>
        colName.Length > 0 && index.TryGetValue(colName, out var i) ? row.Get(i) : null;

    /// <summary><c>Number(t[n.birth])</c>: undefined là NaN, null là 0.</summary>
    private double BirthNumber(ImportedRow row)
    {
        if (map.Birth.Length == 0 || !index.TryGetValue(map.Birth, out var i) || !row.Has(i))
        {
            return double.NaN;
        }

        return row.Values[i] is { } s ? JsString.ToNumber(s) : 0;
    }

    private DateOnly? Date(ImportedRow row, string colName) => colName.Length > 0 ? ViDateParser.Parse(Cell(row, colName)) : null;

    private static double LocalMs(DateOnly d) => JsLocalTime.FromLocal(d.Year, d.Month - 1, d.Day);

    private static readonly Dictionary<string, string> ProvinceByKey = BuildProvinceByKey();
    private static readonly Dictionary<string, string> ProvinceByCode = BuildProvinceByCode();

    private static Dictionary<string, string> BuildProvinceByKey()
    {
        var mapByKey = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var p in AreaCatalog.Default.Provinces)
        {
            mapByKey.TryAdd(TextNormalizer.ProvinceKey(p.Name), p.Name);
        }

        return mapByKey;
    }

    private static Dictionary<string, string> BuildProvinceByCode()
    {
        var mapByCode = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var p in AreaCatalog.Default.Provinces)
        {
            mapByCode.TryAdd(NormalizeProvinceCode(p.Code), p.Name);
        }

        return mapByCode;
    }

    private static string NormalizeProvinceCode(string code)
    {
        var trimmed = code.TrimStart('0');
        return trimmed.Length == 0 ? "00" : trimmed.PadLeft(2, '0');
    }

    /// <summary>LECH-39 (D07): chuẩn hóa tên tỉnh theo <see cref="AreaCatalog"/>, lùi về mã tỉnh 2 chữ số nếu thiếu tên.</summary>
    internal static string ResolveProvince(string? rawName, string? rawCode)
    {
        var name = TextNormalizer.Clean(rawName);
        if (name.Length > 0 && name != UnknownPlace && !HivClassifier.IsUnknownValue(name))
        {
            return ProvinceByKey.GetValueOrDefault(TextNormalizer.ProvinceKey(name)) ?? name;
        }

        var code = TextNormalizer.Clean(rawCode);
        if (code.Length > 0 && !HivClassifier.IsUnknownValue(code))
        {
            return ProvinceByCode.GetValueOrDefault(NormalizeProvinceCode(code)) ?? ("Mã " + code);
        }

        return UnknownPlace;
    }

    public CaseRecord Normalize(ImportedRow t, int src)
    {
        var i = TextNormalizer.Clean(Cell(t, map.Province));
        var s = map.ProvinceCode.Length > 0 ? TextNormalizer.Clean(Cell(t, map.ProvinceCode)) : "";
        var a = map.Commune.Length > 0 ? TextNormalizer.Clean(Cell(t, map.Commune)) : "";
        var r = map.CommuneCode.Length > 0 ? TextNormalizer.Clean(Cell(t, map.CommuneCode)) : "";
        var region = regions.GetOrAdd((i, a, s, r), static (k, c) =>
            (k.Commune.Length > 0 ? c.Find(TextNormalizer.ProvinceKey(k.Province), k.Commune) : null)
            ?? (k.ProvinceCode.Length > 0 && k.CommuneCode.Length > 0 ? c.FindByCode(k.ProvinceCode + "|" + k.CommuneCode) : null)
            ?? Unmapped, communes);
        var commune = a.Length > 0 ? a : r.Length > 0 ? "Mã " + r : UnknownPlace;
        var province = i.Length > 0 ? i : UnknownPlace;
        var h = Date(t, map.Dx);
        var d = Date(t, map.Arv);
        var u = Date(t, map.Death);
        var g = BirthNumber(t);
        double? p = g > 1900 ? g : null;
        var v = map.ArtStatus.Length > 0 ? TextNormalizer.Clean(Cell(t, map.ArtStatus)) : "";

        var artTime = "Chưa điều trị";
        if (d is { } arv && h is { } dx)
        {
            var m = JsNumber.Round((LocalMs(arv) - LocalMs(dx)) / JsLocalTime.MsPerDay);
            artTime = m < 0 ? "Lỗi: ARV trước XNKĐ" : m <= 7 ? "≤7 ngày" : ">7 ngày";
        }
        else if (d is not null)
        {
            artTime = "Thiếu/không hợp lệ XNKĐ";
        }

        var b = map.Screen.Length > 0 ? TextNormalizer.Clean(Cell(t, map.Screen)) : "";
        var vl = map.Vl.Length > 0 ? TextNormalizer.Clean(Cell(t, map.Vl)) : "";
        var f = map.RecentConclusion.Length > 0 ? TextNormalizer.Clean(Cell(t, map.RecentConclusion)) : "";
        var ethnicity = NonEmptyOr(map.Ethnicity.Length > 0 ? TextNormalizer.Clean(Cell(t, map.Ethnicity)) : "", HivClassifier.Unknown);

        DateOnly? arvEnd = null;
        foreach (var column in map.ArvEnd)
        {
            if (ViDateParser.Parse(Cell(t, column)) is { } end && (arvEnd is null || end < arvEnd))
            {
                arvEnd = end;
            }
        }

        var diagnosis = new[]
        {
            map.DiagnosisFacility.Length > 0 ? TextNormalizer.Clean(Cell(t, map.DiagnosisFacility)) : "",
            map.DetectionSite.Length > 0 ? TextNormalizer.Clean(Cell(t, map.DetectionSite)) : "",
        }.FirstOrDefault(x => !HivClassifier.IsUnknownValue(x)) ?? HivClassifier.Unknown;

        var aidsDate = Date(t, map.AidsDate);
        var aidsStatus = map.AidsStatus.Length > 0 ? TextNormalizer.Clean(Cell(t, map.AidsStatus)) : "";

        // LECH-39 (D07): nơi sàng lọc và đối chiếu tỉnh sàng lọc (Tỉnh NLM → Tỉnh XNSL → Mã Tỉnh XNSL) với tỉnh XNKĐ.
        var rawScreeningFacility = map.ScreeningFacility.Length > 0 ? Cell(t, map.ScreeningFacility) : null;
        var screeningFacility = !HivClassifier.IsUnknownValue(rawScreeningFacility)
            ? TextNormalizer.Clean(rawScreeningFacility)
            : HivClassifier.Unknown;
        var rawScreeningDistrict = map.DistrictScreening.Length > 0 ? Cell(t, map.DistrictScreening) : null;
        var screeningDistrict = !HivClassifier.IsUnknownValue(rawScreeningDistrict)
            ? TextNormalizer.Clean(rawScreeningDistrict)
            : "";
        var screeningProvince = ResolveProvince(map.ProvinceNlm.Length > 0 ? Cell(t, map.ProvinceNlm) : null, null);
        if (screeningProvince == UnknownPlace)
        {
            screeningProvince = ResolveProvince(
                map.ProvinceXnsl.Length > 0 ? Cell(t, map.ProvinceXnsl) : null,
                map.ProvinceXnslCode.Length > 0 ? Cell(t, map.ProvinceXnslCode) : null);
        }

        var diagnosisProvince = ResolveProvince(
            map.ProvinceDx.Length > 0 ? Cell(t, map.ProvinceDx) : null,
            map.ProvinceDxCode.Length > 0 ? Cell(t, map.ProvinceDxCode) : null);

        return new CaseRecord
        {
            Raw = t,
            Src = src,
            Province = province,
            ProvinceCode = s,
            Region = region,
            Commune = commune,
            CommuneCode = r,
            CommuneKey = province + "|" + commune,
            DxDate = h,
            ArvDate = d,
            DeathDate = u,
            DeathDateInvalid = map.Death.Length > 0 && TextNormalizer.Clean(Cell(t, map.Death)).Length > 0 && u is null,
            ArvEndDate = arvEnd,
            VlDate = Date(t, map.VlDate),
            Year = h is { } hy ? hy.Year.ToString(System.Globalization.CultureInfo.InvariantCulture) : "",
            Month = h?.Month,
            DeathYear = u is { } uy ? uy.Year.ToString(System.Globalization.CultureInfo.InvariantCulture) : "",
            DeathMonth = u?.Month,
            BirthYear = p,
            DeathAge = HivClassifier.AgeGroupAlive(g, u),
            Sex = NonEmptyOr(map.Sex.Length > 0 ? TextNormalizer.Clean(Cell(t, map.Sex)) : "", HivClassifier.Unknown),
            Age = HivClassifier.AgeGroupNew(g, h),
            Risk = map.Risk.Length > 0 ? HivClassifier.RiskGroup(Cell(t, map.Risk)) : HivClassifier.Unknown,
            Route = map.Route.Length > 0 ? HivClassifier.RouteGroup(Cell(t, map.Route)) : HivClassifier.Unknown,
            Ethnicity = ethnicity,
            FilterEthnicity = HivClassifier.IsUnknownValue(ethnicity)
                ? HivClassifier.Unknown
                : TextNormalizer.AlnumKey(ethnicity) == "kinh" ? "Kinh" : ethnicity,
            DiagnosisFacility = diagnosis,
            TreatmentFacility = map.TreatmentFacility.Length > 0 && !HivClassifier.IsUnknownValue(Cell(t, map.TreatmentFacility))
                ? TextNormalizer.Clean(Cell(t, map.TreatmentFacility))
                : HivClassifier.Unknown,
            Residence = NonEmptyOr(map.ResCurrent.Length > 0 ? TextNormalizer.Clean(Cell(t, map.ResCurrent)) : "", HivClassifier.Unknown),
            Status = NonEmptyOr(map.Status.Length > 0 ? TextNormalizer.Clean(Cell(t, map.Status)) : "", HivClassifier.Unknown),
            Art = HivClassifier.IsOnArt(v),
            ArtStatus = v,
            ArtTime = artTime,
            DeathCause = map.DeathCause.Length > 0 ? HivClassifier.DeathCause(Cell(t, map.DeathCause)) : HivClassifier.Unknown,
            RecentStage = RecentText.IsMatch(f) ? "Kết luận nhiễm mới"
                : b.Length > 0 && vl.Length > 0 ? "Có sàng lọc + TLVR"
                : RecentText.IsMatch(b) ? "RTRI nhiễm mới"
                : b.Length > 0 ? "Đã sàng lọc nhiễm mới"
                : "Chưa/không có sàng lọc",
            Vl = vl,
            AidsDate = aidsDate,
            AidsStatus = aidsStatus,
            Aids = HivClassifier.AidsFilterValue(aidsStatus, aidsDate),
            ScreeningFacility = screeningFacility,
            ScreeningDistrict = screeningDistrict,
            ScreeningProvince = screeningProvince,
            DiagnosisProvince = diagnosisProvince,
        };
    }

    /// <summary>
    /// Chuẩn hóa nhiều dòng với số dòng nguồn tương ứng. Mỗi dòng độc lập và <see cref="Normalize"/> chỉ đọc bảng tra,
    /// nên chạy song song; thứ tự kết quả theo thứ tự dòng.
    /// </summary>
    public IReadOnlyList<CaseRecord> NormalizeAll(IReadOnlyList<ImportedRow> rows, IReadOnlyList<int> srcs) =>
        Intake.Concurrent.Map(rows, (row, k) => Normalize(row, srcs[k]));

    private static string NonEmptyOr(string s, string fallback) => s.Length > 0 ? s : fallback;
}
