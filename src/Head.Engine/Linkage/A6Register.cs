using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Domain.Tables;
using Head.Engine.Hmed;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Linkage;

/// <summary>Lỗi đọc Sổ A6 (không có tiêu đề, hoặc lỗi của lớp đọc tệp); thông báo như HEAD 1.0.</summary>
public sealed class A6ParseException(string message) : Exception(message);

/// <summary>Một dòng Sổ A6 (sổ tử vong của trạm y tế) như <c>parseA6</c>, <c>mergeA6</c> của HEAD 1.0 trả về.</summary>
public sealed class A6Row
{
    public int Idx { get; set; }
    public string Sheet { get; set; } = "";
    public string Name { get; set; } = "";
    public string Sex { get; set; } = "";

    /// <summary>Số nhóm của "Mã VN" khi ô ghi "40. ..." (không có thì "").</summary>
    public string VnGroup { get; set; } = "";

    public bool Paper { get; set; }
    public string BirthDate { get; set; } = "";
    public int? BirthYear { get; set; }
    public string Cccd { get; set; } = "";
    public string Cmnd { get; set; } = "";
    public string Bhyt { get; set; } = "";
    public string DxDate { get; set; } = "";
    public string PermProvince { get; set; } = "";
    public string PermCommune { get; set; } = "";
    public string CurProvince { get; set; } = "";
    public string CurCommune { get; set; } = "";
    public string PermAddress { get; set; } = "";
    public string CurAddress { get; set; } = "";
    public string DeathDate { get; set; } = "";
    public string DeathPlace { get; set; } = "";
    public string DeathCause { get; set; } = "";
    public string Icd { get; set; } = "";

    /// <summary>Các trường định danh để ghép (dòng A6 đi qua <c>mapHivRecord</c> như một hồ sơ HIV INFO; mọi trường đã chuẩn hóa).</summary>
    [JsonIgnore]
    public LinkIdentity Identity => new(Name, BirthYear, BirthDate, Sex, Cccd, Cmnd, null, Bhyt, DxDate, PermProvince, PermCommune, CurProvince, CurCommune);

    public A6Row Copy() => (A6Row)MemberwiseClone();
}

/// <summary>
/// Đọc Sổ A6 như <c>parseA6</c>, <c>mergeA6</c> của HEAD 1.0 (<c>legacy/src/modules/linkage/engine.js</c>): mỗi sheet có
/// tiêu đề Họ tên và Ngày tử vong trong 30 dòng đầu; bỏ dòng đánh số cột 1..21 và dòng cộng, ký tên; địa chỉ tách tỉnh, xã
/// từ chuỗi; giới từ cột Giới hoặc hai cột Nam, Nữ; đơn vị nhập "Việt Nam/Tỉnh/Xã"; giấy tờ ghi dạng số được thêm số 0 đầu.
/// </summary>
public static class A6Register
{
    private static readonly (string Field, string[] Aliases)[] Columns =
    [
        ("name", ["Họ và tên", "Họ tên", "Họ và tên người tử vong", "Họ tên người tử vong", "Họ tên người chết"]),
        ("birthYear", ["Năm sinh", "Năm sinh người tử vong"]),
        ("birthDate", ["Ngày sinh", "Ngày tháng năm sinh", "Ngày tháng năm sinh người tử vong", "Ngày sinh/Năm sinh", "Ngày tháng năm sinh/Năm sinh"]),
        ("sex", ["Giới", "Giới tính", "Nam/Nữ"]),
        ("cccd", ["Số CCCD", "CCCD", "Số căn cước", "Số căn cước công dân", "Số định danh cá nhân"]),
        ("cmnd", ["CMND", "Số CMND", "CMND/CCCD", "CCCD/CMND", "Số CMND/CCCD"]),
        ("bhyt", ["Số thẻ BHYT", "Thẻ BHYT", "BHYT"]),
        ("dxDate", ["Ngày XNKĐ", "Ngày XN khẳng định đầu tiên", "Ngày khẳng định HIV"]),
        ("permProvince", ["Tỉnh/TP thường trú", "Tỉnh thường trú"]),
        ("permCommune", ["Xã thường trú", "Phường/Xã thường trú", "Xã/Phường thường trú"]),
        ("curProvince", ["Tỉnh", "Tỉnh/TP", "Tỉnh/thành phố", "Tỉnh hiện tại", "Tỉnh tạm trú"]),
        ("curCommune", ["Xã", "Xã/Phường", "Phường/Xã", "Xã/phường/đặc khu", "Xã hiện tại", "Xã tạm trú"]),
        ("permAddress", ["Địa chỉ thường trú", "Địa chỉ thường trú chi tiết"]),
        ("curAddress", ["Địa chỉ (xã/tỉnh)", "Địa chỉ", "Địa chỉ cư trú", "Nơi cư trú", "Địa chỉ người tử vong", "Địa chỉ tạm trú", "Địa chỉ hiện tại"]),
        ("deathDate", ["Ngày tháng tử vong", "Ngày tháng năm tử vong", "Ngày tử vong", "Ngày chết", "Ngày tháng năm chết", "Ngày mất"]),
        ("deathPlace", ["Nơi tử vong", "Nơi chết", "Địa điểm tử vong"]),
        ("deathCause", ["Nguyên nhân chính gây tử vong", "Nguyên nhân tử vong", "Nguyên nhân chính", "Nguyên nhân chết"]),
        ("icd", ["Mã VN (ICD)", "Mã VN", "Mã ICD", "ICD", "Mã ICD-10", "ICD-10"]),
        ("paper", ["Được cấp giấy báo tử", "Có giấy báo tử"]),
        ("enteredByUnit", ["Đơn vị nhập", "Đơn vị nhập liệu"]),
        ("document", ["ĐDCN/ Giấy tờ tùy thân", "ĐDCN/Giấy tờ tùy thân", "Định danh cá nhân/Giấy tờ tùy thân"]),
    ];

    private static readonly Dictionary<string, string[]> Aliases = Columns.ToDictionary(c => c.Field, c => c.Aliases, StringComparer.Ordinal);

    private static readonly string[][] Required = [Aliases["name"], Aliases["deathDate"]];

    public const string NoHeader = "Không tìm thấy tiêu đề Họ tên và Ngày tử vong của Sổ A6 trong 30 dòng đầu.";

    private static readonly Regex AddressSplit = JsRegex.Create("[,;\n]");
    private static readonly Regex ProvinceStart = JsRegex.Create(@"^(tinh|thanh pho|tp)(?:[\s.]+|$)");
    private static readonly Regex CommuneStart = JsRegex.Create(@"^(xa|phuong|thi tran|tt|p)(?:[\s.]+|$)");
    private static readonly Regex Footer = JsRegex.Create("^(tong cong|cong|ky ten|nguoi lap bieu)$");
    private static readonly Regex CompactSplit = JsRegex.Create("[,/]");
    private static readonly Regex Group = JsRegex.Create(@"^(\d+)\s*\.");
    private static readonly Regex ShortDocument = JsRegex.Create(@"^(\d{8}|\d{11})$");
    private static readonly Regex Twelve = JsRegex.Create(@"^\d{12}$");
    private static readonly Regex Nine = JsRegex.Create(@"^\d{9}$");

    // addressParts: tỉnh là đoạn bắt đầu bằng "Tỉnh/Thành phố/TP", xã là đoạn bắt đầu bằng "Xã/Phường/Thị trấn/TT/P".
    private static (string Province, string Commune) AddressParts(object? value)
    {
        var segments = AddressSplit.Split(Str(value)).Select(s => Clean(s)).ToList();
        return (segments.FirstOrDefault(s => ProvinceStart.IsMatch(Fold(s))) ?? "", segments.FirstOrDefault(s => CommuneStart.IsMatch(Fold(s))) ?? "");
    }

    /// <summary><c>parseA6(workbook)</c>: các dòng của mọi sheet có tiêu đề; không sheet nào có tiêu đề thì báo lỗi.</summary>
    public static List<A6Row> Parse(RawWorkbook workbook, int currentYear)
    {
        var date1904 = workbook.Date1904;
        var rows = new List<A6Row>();
        var found = false;
        foreach (var sheet in workbook.SheetNames)
        {
            HmedParser.Table? data;
            try
            {
                data = HmedParser.ReadTable(workbook, sheet, Required, false);
            }
            catch (HmedParseException ex)
            {
                throw new A6ParseException(ex.Message);
            }

            if (data is null)
            {
                continue;
            }

            found = true;
            foreach (var source in data.Rows)
            {
                if (source.Length >= 21 && Enumerable.Range(0, 21).All(i => JsString.Trim(Str(source[i])) == (i + 1).ToString(System.Globalization.CultureInfo.InvariantCulture)))
                {
                    continue;
                }

                object Get(string field) => data.Get(source, Aliases[field]);
                var name = Get("name");
                if (ValueOrBlank(name).Length == 0 || Footer.IsMatch(Fold(name)))
                {
                    continue;
                }

                var permanent = AddressParts(Get("permAddress"));
                var current = AddressParts(Get("curAddress"));
                var compact = CompactSplit.Split(Clean(data.Get(source, "Địa chỉ (xã/tỉnh)"))).Select(s => Clean(s)).ToList();
                if (current.Province.Length == 0 && current.Commune.Length == 0 && compact.Count == 2 && compact.All(s => s.Length > 0))
                {
                    current = (compact[1], compact[0]);
                }

                var male = Yes(data.Get(source, "Nam"));
                var female = Yes(data.Get(source, "Nữ"));
                var gender = CountrySex(Get("sex"));
                if (gender.Length == 0 && male != female)
                {
                    gender = male ? "Nam" : "Nữ";
                }

                var unit = Clean(Get("enteredByUnit")).Split('/').Select(s => Clean(s)).Where(s => s.Length > 0).ToList();
                if (unit.Count > 0 && Key(unit[0]) == "vietnam")
                {
                    unit.RemoveAt(0);
                }

                var document = Get("document");
                var documentId = NormalizeId(document);
                if (document is double && ShortDocument.IsMatch(documentId))
                {
                    documentId = "0" + documentId;
                }

                var group = Group.Match(Clean(Get("icd")));
                var birthDate = Get("birthDate");
                string Or(params string[] values) => values.FirstOrDefault(v => v.Length > 0) ?? "";
                rows.Add(new A6Row
                {
                    Idx = rows.Count,
                    Sheet = sheet,
                    Name = Clean(name),
                    Sex = gender,
                    VnGroup = group.Success ? group.Groups[1].Value : "",
                    Paper = Yes(Get("paper")),
                    BirthDate = NormalizeDate(birthDate, date1904),
                    BirthYear = NormalizeBirthYear(Get("birthYear"), birthDate, currentYear, date1904),
                    Cccd = Or(NormalizeId(Get("cccd")), Twelve.IsMatch(documentId) ? documentId : ""),
                    Cmnd = Or(NormalizeId(Get("cmnd")), Nine.IsMatch(documentId) ? documentId : ""),
                    Bhyt = NormalizeId(Get("bhyt")),
                    DxDate = NormalizeDate(Get("dxDate"), date1904),
                    PermProvince = Or(Clean(Get("permProvince")), permanent.Province),
                    PermCommune = Or(Clean(Get("permCommune")), permanent.Commune),
                    CurProvince = Or(Clean(Get("curProvince")), current.Province, unit.Count > 0 ? unit[0] : ""),
                    CurCommune = Or(Clean(Get("curCommune")), current.Commune, unit.Count > 1 ? unit[1] : ""),
                    PermAddress = Clean(Get("permAddress")),
                    CurAddress = Clean(Get("curAddress")),
                    DeathDate = NormalizeDate(Get("deathDate"), date1904),
                    DeathPlace = Clean(Get("deathPlace")),
                    DeathCause = Clean(Get("deathCause")),
                    Icd = Clean(Get("icd")),
                });
            }
        }

        return found ? rows : throw new A6ParseException(NoHeader);
    }

    /// <summary>
    /// <c>mergeA6(sources)</c>: gộp các tệp; dòng cùng họ tên (khóa), ngày sinh, ngày tử vong chỉ giữ một, trường trống của
    /// dòng giữ lại được điền từ dòng sau. Chỉ số đánh lại theo thứ tự.
    /// </summary>
    public static List<A6Row> Merge(IEnumerable<IReadOnlyList<A6Row>> sources)
    {
        var rows = new List<A6Row>();
        var byKey = new Dictionary<string, A6Row>(StringComparer.Ordinal);
        foreach (var row in sources.SelectMany(s => s))
        {
            var name = Key(row.Name);
            var id = name.Length > 0 && row.BirthDate.Length > 0 && row.DeathDate.Length > 0
                ? name + "\u001f" + row.BirthDate + "\u001f" + row.DeathDate
                : "";
            if (id.Length > 0 && byKey.TryGetValue(id, out var existing))
            {
                Fill(existing, row);
                continue;
            }

            var record = row.Copy();
            record.Idx = rows.Count;
            rows.Add(record);
            if (id.Length > 0)
            {
                byKey[id] = record;
            }
        }

        return rows;
    }

    // for (const [field, value] of Object.entries(row)) if (!existing[field] && field !== "idx") existing[field] = value;
    private static void Fill(A6Row e, A6Row r)
    {
        static string S(string a, string b) => a.Length > 0 ? a : b;
        e.Sheet = S(e.Sheet, r.Sheet);
        e.Name = S(e.Name, r.Name);
        e.Sex = S(e.Sex, r.Sex);
        e.VnGroup = S(e.VnGroup, r.VnGroup);
        e.Paper = e.Paper || r.Paper;
        e.BirthDate = S(e.BirthDate, r.BirthDate);
        e.BirthYear = e.BirthYear is > 0 ? e.BirthYear : r.BirthYear;
        e.Cccd = S(e.Cccd, r.Cccd);
        e.Cmnd = S(e.Cmnd, r.Cmnd);
        e.Bhyt = S(e.Bhyt, r.Bhyt);
        e.DxDate = S(e.DxDate, r.DxDate);
        e.PermProvince = S(e.PermProvince, r.PermProvince);
        e.PermCommune = S(e.PermCommune, r.PermCommune);
        e.CurProvince = S(e.CurProvince, r.CurProvince);
        e.CurCommune = S(e.CurCommune, r.CurCommune);
        e.PermAddress = S(e.PermAddress, r.PermAddress);
        e.CurAddress = S(e.CurAddress, r.CurAddress);
        e.DeathDate = S(e.DeathDate, r.DeathDate);
        e.DeathPlace = S(e.DeathPlace, r.DeathPlace);
        e.DeathCause = S(e.DeathCause, r.DeathCause);
        e.Icd = S(e.Icd, r.Icd);
    }
}
