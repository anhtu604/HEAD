using System.Globalization;
using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Dates;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Records;
using Head.Engine.Text;
using Head.Engine.Tiers;

namespace Head.Engine.Reports;

/// <summary>Loại kỳ báo cáo Phụ lục 4 (TT07/2023/TT-BYT): theo quý hoặc theo năm (năm bỏ Mục I).</summary>
public enum Tt07PeriodKind
{
    Quarter,
    Year,
}

/// <summary>Kỳ báo cáo Phụ lục 4: quý 1–4 của một năm, hoặc cả năm.</summary>
public sealed record Tt07Period(Tt07PeriodKind Kind, int Year, int? Quarter = null)
{
    public static Tt07Period ForQuarter(int year, int quarter)
    {
        if (year is < 1900 or > 2100)
        {
            throw new ArgumentOutOfRangeException(nameof(year), "Năm báo cáo không hợp lệ.");
        }

        if (quarter is < 1 or > 4)
        {
            throw new ArgumentOutOfRangeException(nameof(quarter), "Quý báo cáo phải từ 1 đến 4.");
        }

        return new Tt07Period(Tt07PeriodKind.Quarter, year, quarter);
    }

    public static Tt07Period ForYear(int year)
    {
        if (year is < 1900 or > 2100)
        {
            throw new ArgumentOutOfRangeException(nameof(year), "Năm báo cáo không hợp lệ.");
        }

        return new Tt07Period(Tt07PeriodKind.Year, year, null);
    }

    /// <summary>Ngày đầu kỳ báo cáo (đầu quý nếu báo cáo quý; 01/01 nếu báo cáo năm).</summary>
    public DateOnly PeriodStart => Kind == Tt07PeriodKind.Quarter
        ? new DateOnly(Year, (Quarter!.Value - 1) * 3 + 1, 1)
        : new DateOnly(Year, 1, 1);

    /// <summary>Ngày cuối kỳ báo cáo (cuối quý nếu báo cáo quý; 31/12 nếu báo cáo năm).</summary>
    public DateOnly PeriodEnd
    {
        get
        {
            if (Kind == Tt07PeriodKind.Quarter)
            {
                var endMonth = Quarter!.Value * 3;
                return new DateOnly(Year, endMonth, DateTime.DaysInMonth(Year, endMonth));
            }

            return new DateOnly(Year, 12, 31);
        }
    }

    /// <summary>Ngày 01/01 của năm báo cáo (mốc đầu cho Mục II).</summary>
    public DateOnly YearStart => new(Year, 1, 1);

    /// <summary>Ngày chốt hiệu lực: <c>min(PeriodEnd, cutoff)</c> khi có ngày chốt; không có thì <see cref="PeriodEnd"/>.</summary>
    public DateOnly EffectiveCutoff(DateOnly? cutoff) => cutoff is { } c && c < PeriodEnd ? c : PeriodEnd;

    /// <summary>Nhãn hiển thị tiếng Việt, ví dụ "Quý 3/2026" hoặc "Năm 2026".</summary>
    public string Label => Kind == Tt07PeriodKind.Quarter
        ? string.Create(CultureInfo.InvariantCulture, $"Quý {Quarter}/{Year}")
        : string.Create(CultureInfo.InvariantCulture, $"Năm {Year}");

    /// <summary>Khóa gọn cho tên tệp xuất, ví dụ "Q3_2026" hoặc "2026".</summary>
    public string FileToken => Kind == Tt07PeriodKind.Quarter
        ? string.Create(CultureInfo.InvariantCulture, $"Q{Quarter}_{Year}")
        : string.Create(CultureInfo.InvariantCulture, $"{Year}");
}

/// <summary>Đ1 — Mốc ngày xác định ca "Phát hiện mới" trong kỳ.</summary>
public enum Tt07DetectionDate
{
    /// <summary>Mặc định: Ngày XNKĐ.</summary>
    DxDate,

    /// <summary>Ngày nhập liệu (bắt buộc tệp có cột Ngày nhập liệu riêng, không dùng bí danh Ngày chuyển GSCB).</summary>
    DataEntryDate,

    /// <summary>Ngày chuyển giám sát ca bệnh (GSCB).</summary>
    TransferSurveillanceDate,
}

/// <summary>Đ2 — Quy tắc xác định ca "trong đó ngoại tỉnh".</summary>
public enum Tt07OutOfProvince
{
    /// <summary>Mặc định: Tỉnh XNKĐ khác tỉnh thường trú.</summary>
    DxVsPermanent,

    /// <summary>Tỉnh hiện tại khác tỉnh thường trú.</summary>
    CurrentVsPermanent,

    /// <summary>Theo hiện trạng cư trú hiện tại (HTCT).</summary>
    ResidenceStatus,
}

/// <summary>Đ3 — Mốc ngày đếm ca "Nhiễm mới theo phương cách" (RITA = "Nhiễm mới").</summary>
public enum Tt07RecentDate
{
    /// <summary>Mặc định: Theo ngày XNKĐ.</summary>
    DxDate,

    /// <summary>Theo ngày xét nghiệm nhiễm mới (Ngày XNNM).</summary>
    RecentTestDate,
}

/// <summary>Đ4 — Xử lý ca tử vong không rõ ngày (Phương án A đã chốt).</summary>
public enum Tt07UnknownDeath
{
    /// <summary>Mặc định (Phương án A): không tính ở Mục I–II, CÓ tính vào Tử vong ở Mục III (III.3 = Dead + UnknownDeath).</summary>
    IncludeInSection3,

    /// <summary>Không tính vào Mục I–II lẫn Tử vong Mục III (III.3 = Dead).</summary>
    Exclude,
}

/// <summary>Đ5 — Phạm vi địa bàn lọc theo tuyến.</summary>
public enum Tt07Scope
{
    /// <summary>Mặc định: Địa bàn hiện tại (Tỉnh/Xã HT).</summary>
    Current,

    /// <summary>Địa bàn thường trú (Tỉnh/Xã TT).</summary>
    Permanent,

    /// <summary>Nơi XNKĐ (Tỉnh XNKĐ; tuyến xã không có cột xã XNKĐ nên trả "Không đủ dữ liệu").</summary>
    DiagnosisPlace,
}

/// <summary>Đ6 — Xử lý ca giới tính không rõ.</summary>
public enum Tt07UnknownSex
{
    /// <summary>Mặc định: tính vào cột Tổng và ghi chú số ca.</summary>
    IncludeInTotal,

    /// <summary>Bỏ khỏi cột Tổng (Tổng = Nam + Nữ).</summary>
    ExcludeFromTotal,
}

/// <summary>Sáu tùy chọn công thức Đ1–Đ6 của Phụ lục 4 (TT07/2023/TT-BYT), lưu theo tuyến trong cài đặt.</summary>
public sealed record Tt07Options(
    Tt07DetectionDate DetectionDate = Tt07DetectionDate.DxDate,
    Tt07OutOfProvince OutOfProvince = Tt07OutOfProvince.DxVsPermanent,
    Tt07RecentDate RecentDate = Tt07RecentDate.DxDate,
    Tt07UnknownDeath UnknownDeath = Tt07UnknownDeath.IncludeInSection3,
    Tt07Scope Scope = Tt07Scope.Current,
    Tt07UnknownSex UnknownSex = Tt07UnknownSex.IncludeInTotal)
{
    /// <summary>Bộ công thức mặc định theo đặc tả Phụ lục 4 (đã chốt Phương án A cho Đ4).</summary>
    public static readonly Tt07Options Default = new();

    public string DetectionDateCode => DetectionDate switch
    {
        Tt07DetectionDate.DataEntryDate => "entry",
        Tt07DetectionDate.TransferSurveillanceDate => "transfer",
        _ => "dx",
    };

    public string OutOfProvinceCode => OutOfProvince switch
    {
        Tt07OutOfProvince.CurrentVsPermanent => "currentVsPerm",
        Tt07OutOfProvince.ResidenceStatus => "htct",
        _ => "dxVsPerm",
    };

    public string RecentDateCode => RecentDate switch
    {
        Tt07RecentDate.RecentTestDate => "recentTestDate",
        _ => "dxDate",
    };

    public string UnknownDeathCode => UnknownDeath switch
    {
        Tt07UnknownDeath.Exclude => "exclude",
        _ => "includeSection3",
    };

    public string ScopeCode => Scope switch
    {
        Tt07Scope.Permanent => "permanent",
        Tt07Scope.DiagnosisPlace => "dxPlace",
        _ => "current",
    };

    public string UnknownSexCode => UnknownSex switch
    {
        Tt07UnknownSex.ExcludeFromTotal => "exclude",
        _ => "includeInTotal",
    };

    public static bool TryParseDetectionDate(string? code, out Tt07DetectionDate value)
    {
        switch (code)
        {
            case "dx":
                value = Tt07DetectionDate.DxDate;
                return true;
            case "entry":
                value = Tt07DetectionDate.DataEntryDate;
                return true;
            case "transfer":
                value = Tt07DetectionDate.TransferSurveillanceDate;
                return true;
            default:
                value = Default.DetectionDate;
                return false;
        }
    }

    public static bool TryParseOutOfProvince(string? code, out Tt07OutOfProvince value)
    {
        switch (code)
        {
            case "dxVsPerm":
                value = Tt07OutOfProvince.DxVsPermanent;
                return true;
            case "currentVsPerm":
                value = Tt07OutOfProvince.CurrentVsPermanent;
                return true;
            case "htct":
                value = Tt07OutOfProvince.ResidenceStatus;
                return true;
            default:
                value = Default.OutOfProvince;
                return false;
        }
    }

    public static bool TryParseRecentDate(string? code, out Tt07RecentDate value)
    {
        switch (code)
        {
            case "dxDate":
                value = Tt07RecentDate.DxDate;
                return true;
            case "recentTestDate":
                value = Tt07RecentDate.RecentTestDate;
                return true;
            default:
                value = Default.RecentDate;
                return false;
        }
    }

    public static bool TryParseUnknownDeath(string? code, out Tt07UnknownDeath value)
    {
        switch (code)
        {
            case "includeSection3":
                value = Tt07UnknownDeath.IncludeInSection3;
                return true;
            case "exclude":
                value = Tt07UnknownDeath.Exclude;
                return true;
            default:
                value = Default.UnknownDeath;
                return false;
        }
    }

    public static bool TryParseScope(string? code, out Tt07Scope value)
    {
        switch (code)
        {
            case "current":
                value = Tt07Scope.Current;
                return true;
            case "permanent":
                value = Tt07Scope.Permanent;
                return true;
            case "dxPlace":
                value = Tt07Scope.DiagnosisPlace;
                return true;
            default:
                value = Default.Scope;
                return false;
        }
    }

    public static bool TryParseUnknownSex(string? code, out Tt07UnknownSex value)
    {
        switch (code)
        {
            case "includeInTotal":
                value = Tt07UnknownSex.IncludeInTotal;
                return true;
            case "exclude":
                value = Tt07UnknownSex.ExcludeFromTotal;
                return true;
            default:
                value = Default.UnknownSex;
                return false;
        }
    }

    /// <summary>Sáu dòng mô tả công thức đang chọn để in chú thích cuối bảng Phụ lục 4.</summary>
    public IReadOnlyList<string> Descriptions() =>
    [
        "Đ1. Ngày phát hiện mới: " + DetectionDate switch
        {
            Tt07DetectionDate.DataEntryDate => "Ngày nhập liệu",
            Tt07DetectionDate.TransferSurveillanceDate => "Ngày chuyển GSCB",
            _ => "Ngày XNKĐ",
        },
        "Đ2. Ngoại tỉnh: " + OutOfProvince switch
        {
            Tt07OutOfProvince.CurrentVsPermanent => "Tỉnh hiện tại khác tỉnh thường trú",
            Tt07OutOfProvince.ResidenceStatus => "Theo hiện trạng cư trú hiện tại (HTCT)",
            _ => "Tỉnh XNKĐ khác tỉnh thường trú",
        },
        "Đ3. Nhiễm mới theo phương cách (RITA = \"Nhiễm mới\"): " + RecentDate switch
        {
            Tt07RecentDate.RecentTestDate => "Theo ngày XNNM",
            _ => "Theo ngày XNKĐ",
        },
        "Đ4. Tử vong không rõ ngày: " + UnknownDeath switch
        {
            Tt07UnknownDeath.Exclude => "Không tính",
            _ => "Không tính mục I–II, tính mục III",
        },
        "Đ5. Phạm vi địa bàn: " + Scope switch
        {
            Tt07Scope.Permanent => "Thường trú",
            Tt07Scope.DiagnosisPlace => "Nơi XNKĐ",
            _ => "Địa bàn hiện tại",
        },
        "Đ6. Giới tính không rõ: " + UnknownSex switch
        {
            Tt07UnknownSex.ExcludeFromTotal => "Bỏ khỏi Tổng",
            _ => "Tính vào Tổng, ghi chú số ca",
        },
    ];
}

/// <summary>Một dòng chỉ tiêu của bảng Phụ lục 4 (Nam, Nữ, Tổng); ô null tương ứng "Không đủ dữ liệu" (không trả 0).</summary>
public sealed record Tt07Row(
    string Id,
    string Order,
    string Label,
    bool IsSubRow,
    int? Male,
    int? Female,
    int? Total,
    int UnknownSex,
    IReadOnlyList<string> MissingColumns)
{
    /// <summary>Cả ba ô Nam, Nữ, Tổng đều có số.</summary>
    public bool Available => Male.HasValue && Female.HasValue && Total.HasValue;

    /// <summary>Thiếu hoàn toàn: cả ba ô Nam, Nữ, Tổng đều "Không đủ dữ liệu".</summary>
    public bool AllMissing => !Male.HasValue && !Female.HasValue && !Total.HasValue;
}

/// <summary>Một mục (I, II hoặc III) của bảng Phụ lục 4.</summary>
public sealed record Tt07Section(
    string Id,
    string Roman,
    string Title,
    IReadOnlyList<Tt07Row> Rows)
{
    public Tt07Row Row(string id) => Rows.First(r => r.Id == id);
}

/// <summary>Kết quả tính toán bảng Phụ lục 4 (Thông tư 07/2023/TT-BYT).</summary>
public sealed record Tt07Result(
    Tt07Period Period,
    DateOnly? DataCutoff,
    DateOnly EffectiveCutoff,
    Tt07Options Options,
    bool ScopeAvailable,
    IReadOnlyList<string> ScopeMissingColumns,
    Tt07Section? SectionI,
    Tt07Section SectionII,
    Tt07Section SectionIII,
    int UnknownDeathCount,
    IReadOnlyList<string> FormulaDescriptions,
    IReadOnlyList<string> Notes)
{
    /// <summary>Các mục của bảng theo thứ tự hiển thị (báo cáo năm bỏ Mục I).</summary>
    public IReadOnlyList<Tt07Section> Sections => SectionI is not null
        ? [SectionI, SectionII, SectionIII]
        : [SectionII, SectionIII];
}

/// <summary>
/// Phần tính Phụ lục 4 Thông tư 07/2023/TT-BYT (văn bản hợp nhất): báo cáo tổng hợp giám sát ca bệnh HIV theo quý
/// (Mục I, II, III) hoặc năm (bỏ Mục I), với 6 tùy chọn công thức Đ1–Đ6 và quy tắc trả "Không đủ dữ liệu" khi thiếu cột
/// cần thiết (tuyệt đối không trả 0).
/// </summary>
public static class Tt07Appendix4
{
    /// <summary>Chuỗi hiển thị khi thiếu cột dữ liệu của tùy chọn đang chọn.</summary>
    public const string InsufficientData = "Không đủ dữ liệu";

    private static readonly string[] PermProvCodeNames =
        ["ID Tinh TT", "Mã Tỉnh/TP thường trú", "Mã tỉnh thường trú", "Mã Tỉnh TT"];

    private static readonly string[] PermCommCodeNames =
        ["ID Xa TT", "Mã Xã/Phường thường trú", "Mã Phường/Xã thường trú", "Mã xã thường trú", "Mã Xã TT"];

    private static readonly string[] DxCommuneNames =
        ["Xa XNKĐ", "Xa XNKD", "Xã/Phường nơi XNKĐ", "Xã/Phường XN khẳng định"];

    private static readonly string[] DxCommuneCodeNames =
        ["ID Xa XNKĐ", "ID Xa XNKD", "Mã Xã XNKĐ", "Mã xã XN khẳng định"];

    private static readonly string[] DxProvCodeNames =
        ["ID Tinh XNKĐ", "ID Tinh XNKD", "Mã Tỉnh XNKĐ", "Mã tỉnh XN khẳng định"];

    /// <summary>
    /// Tính toàn bộ bảng Phụ lục 4 trên tập bản ghi đã gộp trùng (<c>IntakeResult.DedupedRecords</c>), áp dụng bộ lọc
    /// phi địa bàn và phạm vi theo tuyến ứng với tùy chọn Đ5.
    /// </summary>
    public static Tt07Result Compute(
        IReadOnlyList<CaseRecord> dedupedRecords,
        IReadOnlyList<string> columns,
        ColumnMap map,
        Tier? tier,
        CaseFilter filter,
        Tt07Period period,
        DateOnly? cutoff,
        Tt07Options? options = null)
    {
        var opt = options ?? Tt07Options.Default;
        var effectiveCutoff = period.EffectiveCutoff(cutoff);
        var raw = new RawFields(columns, map);

        var colIndex = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < columns.Count; i++)
        {
            colIndex.TryAdd(columns[i], i);
        }

        var permProvCodeCol = TextNormalizer.FindColumn(columns, PermProvCodeNames);
        var permCommCodeCol = TextNormalizer.FindColumn(columns, PermCommCodeNames);
        var dxProvCodeCol = TextNormalizer.FindColumn(columns, DxProvCodeNames);
        var dxCommNameCol = TextNormalizer.FindColumn(columns, DxCommuneNames);
        var dxCommCodeCol = TextNormalizer.FindColumn(columns, DxCommuneCodeNames);

        string RawColText(CaseRecord r, string colName) =>
            colName.Length > 0 && colIndex.TryGetValue(colName, out var idx) ? TextNormalizer.Clean(r.Raw.Get(idx)) : "";

        // 1. Kiểm tra cột bắt buộc cho phạm vi (Đ5) theo tuyến và bộ lọc địa bàn (nếu đang bật).
        var scopeMissing = CheckScopeColumns(map, tier, filter, opt.Scope,
            permProvCodeCol.Length > 0, permCommCodeCol.Length > 0, dxProvCodeCol.Length > 0,
            dxCommNameCol.Length > 0 || dxCommCodeCol.Length > 0);
        if (scopeMissing.Count > 0)
        {
            var emptyI = period.Kind == Tt07PeriodKind.Quarter ? MissingPeriodSection("I", "Trong quý", scopeMissing) : null;
            var emptyII = MissingPeriodSection("II", "Từ 01/01 đến cuối kỳ", scopeMissing);
            var emptyIII = MissingCumulativeSection(scopeMissing);
            var missingNotes = new List<string>
            {
                $"Không đủ dữ liệu cho phạm vi \"{ScopeLabel(opt.Scope)}\": thiếu cột {string.Join(", ", scopeMissing)}.",
            };
            return new Tt07Result(
                period, cutoff, effectiveCutoff, opt,
                ScopeAvailable: false, scopeMissing, emptyI, emptyII, emptyIII,
                UnknownDeathCount: 0, opt.Descriptions(), missingNotes);
        }

        // 2. Lọc tập bản ghi đầu vào theo Đ5 + bộ lọc đang chọn (đi từ DedupedRecords, không dùng Scoped đã lọc cứng theo HT).
        var predicate = BuildRecordPredicate(tier, filter, opt.Scope, effectiveCutoff, raw,
            r => RawColText(r, permProvCodeCol),
            r => RawColText(r, permCommCodeCol),
            r => RawColText(r, dxProvCodeCol),
            r => RawColText(r, dxCommNameCol),
            r => RawColText(r, dxCommCodeCol));
        var scoped = dedupedRecords.Where(predicate).ToList();

        // 3. Kiểm tra cột bắt buộc từng nhóm chỉ tiêu (cô lập thiếu cột theo từng chỉ tiêu).
        var sexAvailable = map.Sex.Length > 0;
        var d1Missing = CheckD1Columns(map, opt.DetectionDate);
        var d2Missing = CheckD2Columns(map, opt.OutOfProvince);
        var d12Missing = MergeMissing(d1Missing, d2Missing);
        var recentMissing = CheckD3Columns(map, opt.RecentDate);
        var deathPeriodMissing = CheckPeriodDeathColumns(map);
        var s3TotalMissing = map.Dx.Length > 0 ? Array.Empty<string>() : ["Ngày XNKĐ"];
        var s3LifeMissing = CheckPeriodDeathColumns(map);

        DateOnly? DetectionDateOf(CaseRecord r) => opt.DetectionDate switch
        {
            Tt07DetectionDate.DxDate => r.DxDate,
            Tt07DetectionDate.DataEntryDate => ViDateParser.Parse(raw.Get(r, "dataEntryDate")),
            Tt07DetectionDate.TransferSurveillanceDate => ViDateParser.Parse(raw.Get(r, "transferSurveillanceDate")),
            _ => r.DxDate,
        };

        bool IsOutOfProvince(CaseRecord r) => opt.OutOfProvince switch
        {
            Tt07OutOfProvince.DxVsPermanent => CompareProvincesDifferent(
                raw.Text(r, "provinceDx"), RawColText(r, dxProvCodeCol),
                raw.Text(r, "provincePermanent"), RawColText(r, permProvCodeCol)),
            Tt07OutOfProvince.CurrentVsPermanent => CompareProvincesDifferent(
                r.Province, r.ProvinceCode,
                raw.Text(r, "provincePermanent"), RawColText(r, permProvCodeCol)),
            Tt07OutOfProvince.ResidenceStatus => IsOutOfProvinceByHtct(raw.Get(r, "resCurrent")),
            _ => false,
        };

        DateOnly? RecentDateOf(CaseRecord r) => opt.RecentDate switch
        {
            Tt07RecentDate.RecentTestDate => ViDateParser.Parse(raw.Get(r, "recentTestDate")),
            _ => r.DxDate,
        };

        // 4. Tính Mục I (chỉ báo cáo quý) và Mục II (từ 01/01 đến cuối kỳ).
        Tt07Section ComputePeriodSection(string roman, string title, DateOnly start, DateOnly end)
        {
            var newCases = new SexCounter();
            var outOfProv = new SexCounter();
            var recentCases = new SexCounter();
            var deaths = new SexCounter();

            var computeNew = d1Missing.Count == 0;
            var computeOut = d12Missing.Count == 0;
            var computeRecent = recentMissing.Count == 0;
            var computeDeaths = deathPeriodMissing.Count == 0;

            foreach (var r in scoped)
            {
                var sex = sexAvailable ? ClassifySex(r.Sex) : 2;

                if (computeNew && DetectionDateOf(r) is { } detDate && detDate >= start && detDate <= end)
                {
                    newCases.Add(sex);
                    if (computeOut && IsOutOfProvince(r))
                    {
                        outOfProv.Add(sex);
                    }
                }

                if (computeRecent && IsRitaRecent(raw.Get(r, "recent"))
                    && RecentDateOf(r) is { } recDate && recDate >= start && recDate <= end)
                {
                    recentCases.Add(sex);
                }

                if (computeDeaths && CaseLife.ValidDeathEvent(r)
                    && r.DeathDate is { } deathDate && deathDate >= start && deathDate <= end)
                {
                    deaths.Add(sex);
                }
            }

            return new Tt07Section(roman, roman, title,
            [
                BuildRow($"{roman}.1", "1", "Phát hiện mới", false, newCases, d1Missing, sexAvailable, opt.UnknownSex),
                BuildRow($"{roman}.1a", "", "Trong đó: ngoại tỉnh", true, outOfProv, d12Missing, sexAvailable, opt.UnknownSex),
                BuildRow($"{roman}.2", "2", "Nhiễm mới theo phương cách", false, recentCases, recentMissing, sexAvailable, opt.UnknownSex),
                BuildRow($"{roman}.3", "3", "Tử vong", false, deaths, deathPeriodMissing, sexAvailable, opt.UnknownSex),
            ]);
        }

        var sectionI = period.Kind == Tt07PeriodKind.Quarter
            ? ComputePeriodSection("I", "Trong quý", period.PeriodStart, effectiveCutoff)
            : null;
        var sectionII = ComputePeriodSection("II", "Từ 01/01 đến cuối kỳ", period.YearStart, effectiveCutoff);

        // 5. Tính Mục III (Đến cuối kỳ: effectiveCutoff).
        var cumTotal = new SexCounter();
        var cumAlive = new SexCounter();
        var cumDead = new SexCounter();
        var unknownDeathCount = 0;

        var computeS3Total = s3TotalMissing.Length == 0;
        var computeS3Life = s3LifeMissing.Count == 0;

        if (computeS3Total)
        {
            foreach (var r in scoped)
            {
                var sex = sexAvailable ? ClassifySex(r.Sex) : 2;
                if (computeS3Life)
                {
                    var life = CaseLife.AtCutoff(r, effectiveCutoff);
                    if (life == LifeState.Out)
                    {
                        continue;
                    }

                    cumTotal.Add(sex);
                    if (life == LifeState.Alive)
                    {
                        cumAlive.Add(sex);
                    }
                    else if (life == LifeState.Dead)
                    {
                        cumDead.Add(sex);
                    }
                    else if (life == LifeState.Unknown)
                    {
                        unknownDeathCount++;
                        if (opt.UnknownDeath == Tt07UnknownDeath.IncludeInSection3)
                        {
                            cumDead.Add(sex);
                        }
                    }
                }
                else if (r.DxDate is { } dx && dx <= effectiveCutoff)
                {
                    // Có cột Ngày XNKĐ nhưng thiếu Ngày tử vong: III.1 Lũy tích vẫn tính được; III.2, III.3 báo thiếu dữ liệu.
                    cumTotal.Add(sex);
                }
            }
        }

        var sectionIII = new Tt07Section("III", "III", "Đến cuối kỳ",
        [
            BuildRow("III.1", "1", "Lũy tích", false, cumTotal, s3TotalMissing, sexAvailable, opt.UnknownSex),
            BuildRow("III.2", "2", "Còn sống", false, cumAlive, s3LifeMissing, sexAvailable, opt.UnknownSex),
            BuildRow("III.3", "3", "Tử vong", false, cumDead, s3LifeMissing, sexAvailable, opt.UnknownSex),
        ]);

        // 6. Tạo ghi chú cuối bảng (giới tính không rõ, tử vong không rõ ngày, cột thiếu).
        var sections = sectionI is not null
            ? new[] { sectionI, sectionII, sectionIII }
            : new[] { sectionII, sectionIII };
        var notes = BuildNotes(sections, sexAvailable, unknownDeathCount, opt);

        return new Tt07Result(
            period, cutoff, effectiveCutoff, opt,
            ScopeAvailable: true, [], sectionI, sectionII, sectionIII,
            unknownDeathCount, opt.Descriptions(), notes);
    }

    private static IReadOnlyList<string> BuildNotes(
        IReadOnlyList<Tt07Section> sections,
        bool sexAvailable,
        int unknownDeathCount,
        Tt07Options opt)
    {
        var notes = new List<string>();

        if (!sexAvailable)
        {
            notes.Add(opt.UnknownSex == Tt07UnknownSex.IncludeInTotal
                ? "Tệp thiếu cột Giới tính: cột Nam, Nữ ghi \"Không đủ dữ liệu\", cột Tổng vẫn tính theo Đ6."
                : "Tệp thiếu cột Giới tính: cột Nam, Nữ và Tổng ghi \"Không đủ dữ liệu\" theo Đ6 (bỏ giới tính không rõ khỏi Tổng).");
        }
        else
        {
            var unknownSexItems = new List<string>();
            foreach (var sec in sections)
            {
                foreach (var row in sec.Rows)
                {
                    if (row.Available && row.UnknownSex > 0)
                    {
                        unknownSexItems.Add($"{row.Id} {row.Label}: {Kpi.Number(row.UnknownSex)} ca");
                    }
                }
            }

            if (unknownSexItems.Count > 0)
            {
                var action = opt.UnknownSex == Tt07UnknownSex.IncludeInTotal ? "đã tính vào Tổng" : "đã bỏ khỏi Tổng";
                notes.Add($"Giới tính không rõ ({action}): {string.Join("; ", unknownSexItems)}.");
            }
        }

        if (unknownDeathCount > 0)
        {
            notes.Add(opt.UnknownDeath == Tt07UnknownDeath.IncludeInSection3
                ? $"Có {Kpi.Number(unknownDeathCount)} ca tử vong không rõ ngày: không tính vào Mục I–II, đã tính vào Mục III (Tử vong đến cuối kỳ)."
                : $"Có {Kpi.Number(unknownDeathCount)} ca tử vong không rõ ngày: không tính vào Mục I–II và không tính vào Tử vong Mục III (vẫn nằm trong Lũy tích Mục III).");
        }

        var missingCols = sections
            .SelectMany(s => s.Rows)
            .SelectMany(r => r.MissingColumns)
            .Distinct(StringComparer.Ordinal)
            .ToList();
        if (missingCols.Count > 0)
        {
            notes.Add($"Thiếu cột dữ liệu ({string.Join(", ", missingCols)}): các ô phụ thuộc ghi \"{InsufficientData}\", không ghi 0.");
        }

        return notes;
    }

    private static Tt07Row BuildRow(
        string id,
        string order,
        string label,
        bool isSubRow,
        SexCounter counts,
        IReadOnlyList<string> metricMissing,
        bool sexAvailable,
        Tt07UnknownSex unknownSexMode)
    {
        if (metricMissing.Count > 0)
        {
            return new Tt07Row(id, order, label, isSubRow, null, null, null, 0, metricMissing);
        }

        if (!sexAvailable)
        {
            var total = unknownSexMode == Tt07UnknownSex.IncludeInTotal ? (int?)counts.Unknown : null;
            return new Tt07Row(id, order, label, isSubRow, null, null, total, counts.Unknown, ["Giới tính"]);
        }

        var sum = unknownSexMode == Tt07UnknownSex.IncludeInTotal
            ? counts.Male + counts.Female + counts.Unknown
            : counts.Male + counts.Female;
        return new Tt07Row(id, order, label, isSubRow, counts.Male, counts.Female, sum, counts.Unknown, []);
    }

    private static Tt07Section MissingPeriodSection(string roman, string title, IReadOnlyList<string> missing) =>
        new(roman, roman, title,
        [
            new Tt07Row($"{roman}.1", "1", "Phát hiện mới", false, null, null, null, 0, missing),
            new Tt07Row($"{roman}.1a", "", "Trong đó: ngoại tỉnh", true, null, null, null, 0, missing),
            new Tt07Row($"{roman}.2", "2", "Nhiễm mới theo phương cách", false, null, null, null, 0, missing),
            new Tt07Row($"{roman}.3", "3", "Tử vong", false, null, null, null, 0, missing),
        ]);

    private static Tt07Section MissingCumulativeSection(IReadOnlyList<string> missing) =>
        new("III", "III", "Đến cuối kỳ",
        [
            new Tt07Row("III.1", "1", "Lũy tích", false, null, null, null, 0, missing),
            new Tt07Row("III.2", "2", "Còn sống", false, null, null, null, 0, missing),
            new Tt07Row("III.3", "3", "Tử vong", false, null, null, null, 0, missing),
        ]);

    // LECH-23: bộ lọc địa bàn của Phụ lục 4 theo cùng địa chỉ với Đ5.
    private static IReadOnlyList<string> CheckScopeColumns(
        ColumnMap map, Tier? tier, CaseFilter filter, Tt07Scope scope,
        bool hasPermanentProvinceCode, bool hasPermanentCommuneCode, bool hasDxProvinceCode, bool hasDxCommuneColumn)
    {
        var missing = new List<string>();
        var tierId = tier?.Id;
        var needsCommune = tierId == TierIds.Commune
            || filter.Selected(FilterKeys.CommuneKey) is { Count: > 0 }
            || filter.Selected(FilterKeys.Region) is { Count: > 0 };
        var needsProvince = needsCommune || tierId is TierIds.Province or TierIds.Institute
            || filter.Selected(FilterKeys.Province) is { Count: > 0 };

        switch (scope)
        {
            case Tt07Scope.Current:
                if (tierId is TierIds.Province or TierIds.Institute or TierIds.Commune
                    && map.Province.Length == 0 && map.ProvinceCode.Length == 0)
                {
                    missing.Add("Tỉnh/TP hiện tại");
                }

                if (tierId == TierIds.Commune && map.Commune.Length == 0 && map.CommuneCode.Length == 0)
                {
                    missing.Add("Xã/Phường hiện tại");
                }

                break;

            case Tt07Scope.Permanent:
                if (needsProvince && map.ProvincePermanent.Length == 0 && !hasPermanentProvinceCode)
                {
                    missing.Add("Tỉnh/TP thường trú");
                }

                if (needsCommune && map.CommunePermanent.Length == 0 && !hasPermanentCommuneCode)
                {
                    missing.Add("Xã/Phường thường trú");
                }

                break;

            case Tt07Scope.DiagnosisPlace:
                if (needsProvince && map.ProvinceDx.Length == 0 && !hasDxProvinceCode)
                {
                    missing.Add("Tỉnh XN khẳng định");
                }

                if (needsCommune && !hasDxCommuneColumn)
                {
                    missing.Add("Xã/Phường nơi XNKĐ");
                }

                break;
        }

        return missing;
    }

    private static Func<CaseRecord, bool> BuildRecordPredicate(
        Tier? tier,
        CaseFilter filter,
        Tt07Scope scope,
        DateOnly effectiveCutoff,
        RawFields raw,
        Func<CaseRecord, string> permProvCode,
        Func<CaseRecord, string> permCommCode,
        Func<CaseRecord, string> dxProvCode,
        Func<CaseRecord, string> dxCommName,
        Func<CaseRecord, string> dxCommCode)
    {
        if (scope == Tt07Scope.Current)
        {
            return filter.Predicate(bench: false, lifeCutoff: effectiveCutoff, scope: r => TierScope.InScope(r, tier));
        }

        var selectedProvinces = filter.Selected(FilterKeys.Province);
        var selectedRegions = filter.Selected(FilterKeys.Region);
        var selectedCommunes = filter.Selected(FilterKeys.CommuneKey);
        var area = AreaCatalog.Default;
        var lookup = CommuneLookup.Default;
        var byName = area.Provinces.ToDictionary(p => TextNormalizer.ProvinceKey(p.Name), StringComparer.Ordinal);
        CatalogProvince? Province(string name) => byName.GetValueOrDefault(TextNormalizer.ProvinceKey(name));

        bool MatchesSelectedPlace(string name, string code, string target, string? targetCode) =>
            IsUnknownPlace(target)
                ? name.Length == 0 && code.Length == 0
                : TierScope.MatchProvince(name, code, target, targetCode);

        var selectedProvincePairs = selectedProvinces?.Select(name => (Name: name, Code: Province(name)?.Code)).ToArray();
        var selectedCommunePairs = selectedCommunes?.Select(key =>
        {
            var (province, commune) = SplitCommuneKey(key);
            var targetProvince = Province(province);
            var targetCode = commune.StartsWith("Mã ", StringComparison.Ordinal)
                ? commune[3..]
                : targetProvince?.Communes.FirstOrDefault(c => TierScope.MatchCommune(c.Name, null, commune, null))?.Code;
            return (Province: province, ProvinceCode: targetProvince?.Code, Commune: commune, CommuneCode: targetCode);
        }).ToArray();

        bool ScopeCheck(CaseRecord r)
        {
            var permanent = scope == Tt07Scope.Permanent;
            var pName = CleanKnownPlace(raw.Text(r, permanent ? "provincePermanent" : "provinceDx"));
            var pCode = CleanKnownPlace(permanent ? permProvCode(r) : dxProvCode(r));
            var cName = CleanKnownPlace(permanent ? raw.Text(r, "communePermanent") : dxCommName(r));
            var cCode = CleanKnownPlace(permanent ? permCommCode(r) : dxCommCode(r));

            if (!MatchesTierArea(tier, pName, pCode, cName, cCode, requireCommune: true)
                || (selectedProvincePairs is not null
                    && !selectedProvincePairs.Any(p => MatchesSelectedPlace(pName, pCode, p.Name, p.Code)))
                || (selectedCommunePairs is not null
                    && !selectedCommunePairs.Any(pair =>
                        MatchesSelectedPlace(pName, pCode, pair.Province, pair.ProvinceCode)
                        && (IsUnknownPlace(pair.Commune)
                            ? cName.Length == 0 && cCode.Length == 0
                            : TierScope.MatchCommune(cName, cCode, pair.Commune, pair.CommuneCode)))))
            {
                return false;
            }

            if (selectedRegions is null)
            {
                return true;
            }

            var province = pName.Length > 0 ? Province(pName) : area.FindProvince(Pad2(pCode));
            var region = cName.Length > 0
                ? lookup.Find(TextNormalizer.ProvinceKey(province?.Name ?? pName), cName)
                : null;
            var provinceCode = pCode.Length > 0 ? Pad2(pCode) : province?.Code;
            if (region is null && provinceCode is not null && cCode.Length > 0)
            {
                region = lookup.FindByCode(provinceCode + "|" + cCode.PadLeft(5, '0'));
            }

            return selectedRegions.Contains(region ?? RecordNormalizer.Unmapped);
        }

        return filter.Predicate(bench: true, lifeCutoff: effectiveCutoff, scope: ScopeCheck);
    }

    private static bool MatchesTierArea(Tier? tier, string provName, string provCode, string commName, string commCode, bool requireCommune)
    {
        if (tier is null || tier.Id == TierIds.Central)
        {
            return true;
        }

        var a = tier.Area;
        return tier.Id switch
        {
            TierIds.Province => TierScope.MatchProvince(provName, provCode, a.ProvinceName, a.ProvinceCode),
            TierIds.Commune => requireCommune
                && TierScope.MatchProvince(provName, provCode, a.ProvinceName, a.ProvinceCode)
                && TierScope.MatchCommune(commName, commCode, a.CommuneName, a.CommuneCode),
            TierIds.Institute => TierScope.SelectedInstitute(tier) is not { } inst
                || inst.Provinces.Any(p => TierScope.MatchProvince(provName, provCode, p.Name, p.Code)),
            _ => true,
        };
    }

    private static (string Province, string Commune) SplitCommuneKey(string key)
    {
        var idx = key.IndexOf('|');
        return idx >= 0 ? (key[..idx], key[(idx + 1)..]) : ("", key);
    }

    private static IReadOnlyList<string> CheckD1Columns(ColumnMap map, Tt07DetectionDate mode) => mode switch
    {
        Tt07DetectionDate.DxDate => map.Dx.Length > 0 ? [] : ["Ngày XNKĐ"],
        // Bắt buộc kiểm HasOwnDataEntryDate (KB-06): không dùng bí danh TransferSurveillanceDate khi tệp thiếu cột Ngày nhập liệu.
        Tt07DetectionDate.DataEntryDate => map.HasOwnDataEntryDate ? [] : ["Ngày nhập liệu"],
        Tt07DetectionDate.TransferSurveillanceDate => map.TransferSurveillanceDate.Length > 0 ? [] : ["Ngày chuyển GSCB"],
        _ => [],
    };

    private static IReadOnlyList<string> CheckD2Columns(ColumnMap map, Tt07OutOfProvince mode)
    {
        var missing = new List<string>();
        switch (mode)
        {
            case Tt07OutOfProvince.DxVsPermanent:
                if (map.ProvinceDx.Length == 0)
                {
                    missing.Add("Tỉnh XN khẳng định");
                }

                if (map.ProvincePermanent.Length == 0)
                {
                    missing.Add("Tỉnh/TP thường trú");
                }

                break;

            case Tt07OutOfProvince.CurrentVsPermanent:
                if (map.Province.Length == 0 && map.ProvinceCode.Length == 0)
                {
                    missing.Add("Tỉnh/TP hiện tại");
                }

                if (map.ProvincePermanent.Length == 0)
                {
                    missing.Add("Tỉnh/TP thường trú");
                }

                break;

            case Tt07OutOfProvince.ResidenceStatus:
                if (map.ResCurrent.Length == 0)
                {
                    missing.Add("Hiện trạng cư trú hiện tại");
                }

                break;
        }

        return missing;
    }

    private static IReadOnlyList<string> CheckD3Columns(ColumnMap map, Tt07RecentDate mode)
    {
        var missing = new List<string>();
        if (map.Recent.Length == 0)
        {
            missing.Add("Kết luận nhiễm mới (RITA)");
        }

        if (mode == Tt07RecentDate.DxDate)
        {
            if (map.Dx.Length == 0)
            {
                missing.Add("Ngày XNKĐ");
            }
        }
        else if (map.RecentTestDate.Length == 0)
        {
            missing.Add("Ngày XNNM");
        }

        return missing;
    }

    private static IReadOnlyList<string> CheckPeriodDeathColumns(ColumnMap map)
    {
        var missing = new List<string>();
        if (map.Dx.Length == 0)
        {
            missing.Add("Ngày XNKĐ");
        }

        if (map.Death.Length == 0)
        {
            missing.Add("Ngày tử vong");
        }

        return missing;
    }

    private static IReadOnlyList<string> MergeMissing(IReadOnlyList<string> first, IReadOnlyList<string> second)
    {
        if (first.Count == 0)
        {
            return second;
        }

        if (second.Count == 0)
        {
            return first;
        }

        return first.Concat(second).Distinct(StringComparer.Ordinal).ToArray();
    }

    /// <summary>So sánh hai tỉnh: nếu một trong hai bên trống hoặc "Không rõ"/"Không xác định" thì trả <c>false</c>.</summary>
    public static bool CompareProvincesDifferent(string? nameA, string? codeA, string? nameB, string? codeB)
    {
        var a = CleanKnownPlace(nameA);
        var b = CleanKnownPlace(nameB);
        if (a.Length > 0 && b.Length > 0)
        {
            return TextNormalizer.ProvinceKey(a) != TextNormalizer.ProvinceKey(b);
        }

        var ca = CleanKnownPlace(codeA);
        var cb = CleanKnownPlace(codeB);
        if (ca.Length > 0 && cb.Length > 0)
        {
            return Pad2(ca) != Pad2(cb);
        }

        return false;
    }

    /// <summary>
    /// Ngoại tỉnh theo hiện trạng cư trú hiện tại (HTCT): dương tính tường minh với ngoại tỉnh, chuyển tỉnh khác, tạm trú
    /// (trừ "không tạm trú"); các trạng thái nội tỉnh, đi làm ăn xa, mất dấu, không rõ trả <c>false</c>.
    /// </summary>
    public static bool IsOutOfProvinceByHtct(string? resCurrent)
    {
        var k = TextNormalizer.AlnumKey(resCurrent);
        if (k.Length == 0)
        {
            return false;
        }

        return k.Contains("ngoaitinh", StringComparison.Ordinal)
            || k.Contains("tinhkhac", StringComparison.Ordinal)
            || (k.Contains("tamtru", StringComparison.Ordinal) && !k.Contains("khongtamtru", StringComparison.Ordinal));
    }

    /// <summary>Kết luận nhiễm mới theo phương cách (RITA = "Nhiễm mới" / "Recent", chặn phủ định).</summary>
    public static bool IsRitaRecent(string? recentValue)
    {
        var k = TextNormalizer.AlnumKey(recentValue);
        if (k.Length == 0)
        {
            return false;
        }

        return (k.Contains("nhiemmoi", StringComparison.Ordinal) || k.Contains("recent", StringComparison.Ordinal))
            && !k.Contains("khongnhiemmoi", StringComparison.Ordinal)
            && !k.Contains("chuanhiemmoi", StringComparison.Ordinal);
    }

    private static bool IsUnknownPlace(string? value)
    {
        var cleaned = TextNormalizer.Clean(value);
        return cleaned.Length == 0 || cleaned == RecordNormalizer.UnknownPlace || HivClassifier.IsUnknownValue(cleaned);
    }

    private static string CleanKnownPlace(string? value)
    {
        var cleaned = TextNormalizer.Clean(value);
        return IsUnknownPlace(cleaned) ? "" : cleaned;
    }

    private static string Pad2(string s) => s.Length >= 2 ? s : s.PadLeft(2, '0');

    private static int ClassifySex(string? sex)
    {
        var k = TextNormalizer.AlnumKey(sex);
        if (k is "nam" or "male")
        {
            return 0;
        }

        if (k is "nu" or "female")
        {
            return 1;
        }

        return 2;
    }

    private static string ScopeLabel(Tt07Scope scope) => scope switch
    {
        Tt07Scope.Permanent => "Thường trú",
        Tt07Scope.DiagnosisPlace => "Nơi XNKĐ",
        _ => "Địa bàn hiện tại",
    };

    private struct SexCounter
    {
        public int Male;
        public int Female;
        public int Unknown;

        public void Add(int sex)
        {
            if (sex == 0)
            {
                Male++;
            }
            else if (sex == 1)
            {
                Female++;
            }
            else
            {
                Unknown++;
            }
        }
    }
}
