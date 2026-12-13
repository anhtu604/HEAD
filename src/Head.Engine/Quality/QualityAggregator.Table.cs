using System.Text.RegularExpressions;
using Head.Engine.Classification;
using Head.Engine.Dates;
using Head.Engine.Records;
using Head.Engine.Text;

namespace Head.Engine.Quality;

/// <summary>Loại ô của bảng danh sách chất lượng.</summary>
public enum QualityCellKind
{
    Text,
    Number,
    Date,
}

/// <summary>Một ô của bảng danh sách chất lượng: chữ, số hoặc ngày (ô ngày của Excel, <c>excelDateCell</c>).</summary>
public readonly record struct QualityCell(QualityCellKind Kind, string Text, double Number, DateOnly Date)
{
    public static QualityCell Str(string s) => new(QualityCellKind.Text, s, 0, default);

    public static QualityCell Num(double n) => new(QualityCellKind.Number, "", n, default);

    public static QualityCell Day(DateOnly d) => new(QualityCellKind.Date, "", 0, d);
}

/// <summary>
/// Bảng một mục của danh sách chất lượng khi xuất Excel (<c>zzBuildQualityTable(item, rows, true)</c>).
/// </summary>
/// <param name="Headers">Tiêu đề cột.</param>
/// <param name="Rows">Các dòng, theo thứ tự xuất.</param>
/// <param name="Highlights">Chỉ số cột của ô gây lỗi trên từng dòng (tô đỏ khi xuất).</param>
/// <param name="HasLogic">Mục có các cột lỗi logic (nhóm "C. Lỗi logic", "Gộp trùng và cờ").</param>
/// <param name="PatientCode">Có cột Mã BN.</param>
public sealed record QualityTable(
    IReadOnlyList<string> Headers,
    IReadOnlyList<IReadOnlyList<QualityCell>> Rows,
    IReadOnlyList<IReadOnlySet<int>> Highlights,
    bool HasLogic,
    bool PatientCode);

public sealed partial class QualityAggregator
{
    /// <summary><c>zzCols</c>: các cột dữ liệu của danh sách, theo thứ tự.</summary>
    private static readonly string[] ListColumns =
    [
        "name", "sex", "birth", "cccd", "cmnd", "bhyt", "province", "commune", "resCurrent", "resPermanent", "dx", "risk", "route",
        "ethnicity", "status", "death", "deathCause", "arv", "artStatus", "aidsStatus", "aidsDate", "consentRecent", "rapidRecent",
        "recent", "bloodSite", "transferSurveillanceDate", "suspectedDuplicate",
    ];

    /// <summary><c>zzDateCols</c>: cột ngày, ghi thành ô ngày.</summary>
    private static readonly HashSet<string> ListDateColumns = ["dx", "death", "arv", "aidsDate", "transferSurveillanceDate"];

    /// <summary><c>zzLogicFields</c>: các cột liên quan của từng cờ lỗi logic.</summary>
    private static readonly string[][] LogicFields =
    [
        ["resCurrent", "resPermanent", "cccd", "cmnd", "bhyt"],
        ["risk", "route"],
        ["arv", "dx"],
        ["aidsStatus", "aidsDate"],
        ["death", "dx"],
        ["death", "status"],
        ["risk", "sex"],
        ["risk", "sex"],
        ["dx"],
        ["birth"],
        ["resCurrent", "resPermanent", "artStatus"],
        ["artStatus", "status"],
        ["resCurrent", "resPermanent", "status"],
        ["resCurrent", "resPermanent", "status", "death"],
        ["death", "status", "dx"],
    ];

    /// <summary><c>zzLogicSheetNames</c>: tên trang của 15 mục cờ lỗi logic.</summary>
    private static readonly string[] LogicSheetNames =
    [
        "C01 Không TT có giấy tờ", "C02 Đối tượng-Đường lây", "C03 ARV trước XNKĐ", "C04 AIDS thiếu ngày CĐ", "C05 TV trước XNKĐ",
        "C06 Có ngày TV còn sống", "C07 PNMT không phải nữ", "C08 MSM không phải nam", "C09 Thiếu-sai ngày XNKĐ",
        "C10 Năm sinh không hợp lệ", "C11 HTCT ĐT sai TT ĐT", "C12 TT ĐT TV còn sống", "C13 HTCT ĐT đã tử vong",
        "C14 Không TT đã tử vong", "C15 TV không rõ ngày",
    ];

    /// <summary><c>zzExactSheetNames</c>: tên trang đặt sẵn theo nhãn mục.</summary>
    private static readonly Dictionary<string, string> ExactSheetNames = new(StringComparer.Ordinal)
    {
        ["Tổng số bản ghi trùng đã loại"] = "G-Đã gộp trùng",
        ["1. Loại trùng bước CCCD"] = "G01 Trùng CCCD",
        ["2. Loại trùng bước CMND"] = "G02 Trùng CMND",
        ["3. Loại trùng bước XNKĐ"] = "G03 Trùng XNKĐ",
        ["Trùng CCCD nhưng khác Họ tên/Giới tính/Năm sinh"] = "G04 Trùng CCCD khác TT",
        [SuspectLabel] = "G06 Nghi trùng HT-NS-Giới",
        ["Nghi trùng (cờ HIV INFO)"] = "G05 Nghi trùng HIV INFO",
        ["Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)"] = "G-Có ít nhất 1 cờ",
        ["Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)"] = "G-Sống có ít nhất 1 cờ",
        ["1. Thiếu cả CMND/CCCD"] = "A01 Thiếu CMND-CCCD",
        ["2. Sai định dạng CCCD"] = "A02 Sai định dạng CCCD",
        ["3. Thiếu Xã/Phường hiện tại"] = "A03 Thiếu Xã-Phường HT",
        ["4. Thiếu Hiện trạng cư trú – Tỉnh hiện tại"] = "A04 Thiếu HTCT hiện tại",
        ["5. Thiếu Hiện trạng cư trú – Tỉnh thường trú"] = "A05 Thiếu HTCT thường trú",
        ["6. Thiếu thông tin dân tộc"] = "A06 Thiếu dân tộc",
        ["7. Thiếu/Không rõ đối tượng"] = "A07 Thiếu đối tượng",
        ["8. Thiếu/không có/không rõ đường lây hoặc đường lây không hợp lý"] = "A08 Thiếu đường lây",
        ["1. Tỷ lệ BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM"] = "B01 Lao-AIDS làm XNNM",
        ["4. Số RTRI (+) thiếu kết luận nhiễm mới"] = "B04 RTRI+ thiếu kết luận",
        ["Hồ sơ có ít nhất 1 lỗi logic"] = "C-Tổng lỗi logic",
        ["≤7 ngày"] = "D01 Chuyển GSCB ≤7 ngày",
        ["8–30 ngày"] = "D02 Chuyển GSCB 8-30 ngày",
        ["31–90 ngày"] = "D03 Chuyển GSCB 31-90 ngày",
        [">90 ngày"] = "D04 Chuyển GSCB >90 ngày",
    };

    private const string DuplicateSection = "Gộp trùng và cờ";
    private const string LogicSection = "C. Lỗi logic";

    /// <summary><c>zzHasLogicCols</c>.</summary>
    public static bool HasLogicColumns(QualityListItem item) => item.Section is LogicSection or DuplicateSection;

    /// <summary><c>zzIsAnyFlagItem</c>.</summary>
    private static bool IsAnyFlagItem(QualityListItem item) =>
        item.Label is "Hồ sơ có ít nhất 1 lỗi logic" or "Hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)"
            or "Hồ sơ còn sống có ít nhất 1 cờ (lỗi logic hoặc trùng)";

    /// <summary><c>zzSingleLogicIndex</c>: cờ của mục lỗi logic riêng; -1 với mục khác.</summary>
    private static int SingleLogicIndex(QualityListItem item) => SingleLogicIndex(item.Section, item.Label);

    private static int SingleLogicIndex(string section, string label)
    {
        if (section != LogicSection)
        {
            return -1;
        }

        var m = LeadingNumber().Match(label);
        if (!m.Success || !int.TryParse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture, out var n))
        {
            return -1;
        }

        var idx = n - 1;
        return idx >= 0 && idx < LogicFlags.Names.Count ? idx : -1;
    }

    private static bool IsSuspectItem(QualityListItem item) => item.Label == SuspectLabel;

    /// <summary><c>zzLogicIndices</c>: các cờ lỗi logic đang bật của hồ sơ.</summary>
    private static List<int> LogicIndices(CaseRecord row)
    {
        var o = new List<int>();
        if (row.Flags is { } flags)
        {
            for (var i = 0; i < LogicFlags.Names.Count; i++)
            {
                if (flags[i])
                {
                    o.Add(i);
                }
            }
        }

        return o;
    }

    /// <summary>
    /// <c>zzSheetName</c>: tên trang của mục: tên đặt sẵn của cờ lỗi logic hoặc của nhãn, ngược lại "NN nhãn"; cắt ở ranh giới
    /// từ (31 ký tự); trùng tên (không phân biệt hoa thường) thì thêm "_2", "_3"….
    /// </summary>
    public static string SheetName(QualityListItem item, int index, ISet<string> usedLower) =>
        SheetName(item.Section, item.Label, index, usedLower);

    /// <inheritdoc cref="SheetName(QualityListItem, int, ISet{string})"/>
    public static string SheetName(string section, string label, int index, ISet<string> usedLower)
    {
        var single = SingleLogicIndex(section, label);
        var name = single >= 0 && single < LogicSheetNames.Length ? LogicSheetNames[single]
            : ExactSheetNames.TryGetValue(label, out var exact) ? exact
            : TrimSheetName($"{(index + 1).ToString("00", System.Globalization.CultureInfo.InvariantCulture)} {label}", 31);
        name = TrimSheetName(name, 31);
        var candidate = name;
        for (var d = 2; usedLower.Contains(Head.Domain.Js.JsString.ToLower(candidate)); d++)
        {
            var suffix = "_" + d;
            candidate = TrimSheetName(name, 31 - suffix.Length) + suffix;
        }

        usedLower.Add(Head.Domain.Js.JsString.ToLower(candidate));
        return candidate;
    }

    /// <summary><c>zzTrimSheetNameWordSafe</c>.</summary>
    public static string TrimSheetName(string? raw, int maxLen)
    {
        var clean = Head.Domain.Js.JsString.Trim(Spaces().Replace(SheetBadChars().Replace(raw ?? "", " "), " "));
        if (clean.Length <= maxLen)
        {
            return clean.Length > 0 ? clean : "Sheet";
        }

        var cut = clean[..maxLen];
        var sp = cut.LastIndexOf(' ');
        var o = Head.Domain.Js.JsString.Trim(sp >= maxLen / 2 ? cut[..sp] : cut);
        return o.Length > 0 ? o : "Sheet";
    }

    /// <summary>
    /// <c>zzBuildQualityTable(item, rows, true)</c>: bảng xuất Excel của một mục. Mục lỗi logic và gộp trùng có thêm số lỗi,
    /// tên lỗi, nội dung cần rà soát, các cột gây lỗi đứng trước, cột địa bàn, bước gộp trùng (mục gộp trùng) và ô gây lỗi
    /// được đánh dấu. <paramref name="identified"/>: tuyến được xuất định danh (thêm cột Mã BN ở mục có cột lỗi logic, mã bệnh
    /// nhân của dòng nghi trùng trong lý do trùng).
    /// </summary>
    public QualityTable Table(
        QualityListItem item, IReadOnlyList<CaseRecord> rows, DuplicateState state, DuplicateDetails details, bool identified)
    {
        var hasLogic = HasLogicColumns(item);
        var includePatientCode = hasLogic && identified;
        var includeDupStep = item.Section.StartsWith("Gộp", StringComparison.Ordinal);
        var ordered = IsAnyFlagItem(item) ? SortFlagRows(rows) : rows;
        var (errorKeys, geoKeys, restKeys) = OrderedDataColumns(item, ordered);

        var headers = new List<string>();
        var keys = new List<string>();
        void Add(string label, string key)
        {
            headers.Add(label);
            keys.Add(key);
        }

        Add("STT", "_stt");
        if (includePatientCode)
        {
            Add("Mã BN", "_patientCode");
        }

        Add("Dòng trong file HIV INFO", "_src");
        if (hasLogic)
        {
            Add("Số lỗi logic", "_errCount");
            Add("Lỗi logic", "_errNames");
            Add("Nội dung cần rà soát", "_errDetail");
            foreach (var k in errorKeys.Concat(geoKeys))
            {
                Add(map[k], k);
            }

            if (includeDupStep)
            {
                Add("Bước gộp trùng", "_dupStep");
            }
        }

        foreach (var k in restKeys)
        {
            Add(map[k], k);
        }

        var columnOf = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < keys.Count; i++)
        {
            if (!keys[i].StartsWith('_'))
            {
                columnOf[keys[i]] = i;
            }
        }

        var cells = new List<IReadOnlyList<QualityCell>>(ordered.Count);
        var highlights = new List<IReadOnlySet<int>>(ordered.Count);
        for (var r = 0; r < ordered.Count; r++)
        {
            var a = ordered[r];
            var o = new List<QualityCell>(keys.Count) { QualityCell.Num(r + 1) };
            if (includePatientCode)
            {
                o.Add(QualityCell.Str(map.PatientCode.Length > 0 ? TextNormalizer.Clean(N(a, map.PatientCode)) : ""));
            }

            o.Add(QualityCell.Num(a.Src));
            if (hasLogic)
            {
                var (count, names, detail) = LogicSummary(a, includeDupStep, state, details, identified);
                o.Add(QualityCell.Num(count));
                o.Add(QualityCell.Str(names));
                o.Add(QualityCell.Str(detail));
                foreach (var k in errorKeys.Concat(geoKeys))
                {
                    o.Add(FormatCell(a, k));
                }

                if (includeDupStep)
                {
                    o.Add(QualityCell.Str(state.DedupStepBySrc.GetValueOrDefault(a.Src) ?? ""));
                }
            }

            foreach (var k in restKeys)
            {
                o.Add(FormatCell(a, k));
            }

            cells.Add(o);
            var hl = new HashSet<int>();
            if (hasLogic)
            {
                foreach (var k in RowHighlightKeys(item, a, state))
                {
                    if (columnOf.TryGetValue(k, out var ci))
                    {
                        hl.Add(ci);
                    }
                }
            }

            highlights.Add(hl);
        }

        return new QualityTable(headers, cells, highlights, hasLogic, includePatientCode);
    }

    /// <summary>Ô dữ liệu (<c>formatCell</c>): cột ngày đọc được thành ô ngày; còn lại giữ chữ gốc.</summary>
    private QualityCell FormatCell(CaseRecord row, string key)
    {
        var c = N(row, map[key]);
        if (ListDateColumns.Contains(key) && !string.IsNullOrEmpty(c))
        {
            return ViDateParser.Parse(c) is { } d ? QualityCell.Day(d) : QualityCell.Str(c);
        }

        return QualityCell.Str(c ?? "");
    }

    /// <summary><c>zzSortFlagRows</c>: nhiều cờ trước, rồi tỉnh, xã (thứ tự tiếng Việt), số dòng.</summary>
    private IReadOnlyList<CaseRecord> SortFlagRows(IReadOnlyList<CaseRecord> rows)
    {
        var rt = ViCollation.Instance;
        var keyed = rows.Select(r => (Row: r, Count: LogicIndices(r).Count, Province: Text(r, map.Province), Commune: Text(r, map.Commune)))
            .ToList();
        return keyed
            .OrderByDescending(x => x.Count)
            .ThenBy(x => x.Province, rt)
            .ThenBy(x => x.Commune, rt)
            .ThenBy(x => x.Row.Src)
            .Select(x => x.Row)
            .ToList();
    }

    /// <summary><c>zzOrderedDataCols</c>: cột gây lỗi, cột địa bàn, các cột còn lại (chỉ cột tệp có).</summary>
    private (List<string> Error, List<string> Geo, List<string> Others) OrderedDataColumns(
        QualityListItem item, IReadOnlyList<CaseRecord> rows)
    {
        var avail = ListColumns.Where(k => map[k].Length > 0).ToList();
        if (!HasLogicColumns(item))
        {
            return ([], [], avail);
        }

        var availSet = avail.ToHashSet(StringComparer.Ordinal);
        var used = new HashSet<string>(StringComparer.Ordinal);
        void Push(List<string> list, string k)
        {
            if (availSet.Contains(k) && used.Add(k))
            {
                list.Add(k);
            }
        }

        var single = SingleLogicIndex(item);
        var error = new List<string>();
        if (IsSuspectItem(item))
        {
            foreach (var k in (string[])["name", "birth", "sex"])
            {
                Push(error, k);
            }
        }
        else if (single >= 0)
        {
            foreach (var k in LogicFields[single])
            {
                Push(error, k);
            }
        }
        else
        {
            for (var idx = 0; idx < LogicFields.Length; idx++)
            {
                if (rows.Any(r => r.Flags is { } f && f[idx]))
                {
                    foreach (var k in LogicFields[idx])
                    {
                        Push(error, k);
                    }
                }
            }
        }

        var geo = new List<string>();
        Push(geo, "province");
        Push(geo, "commune");
        var rest = new List<string>();
        foreach (var k in avail)
        {
            Push(rest, k);
        }

        return (error, geo, rest);
    }

    /// <summary><c>zzLogicSummary</c>: số lỗi, tên lỗi, nội dung cần rà soát (kèm lý do trùng ở mục gộp trùng).</summary>
    private (int Count, string Names, string Detail) LogicSummary(
        CaseRecord row, bool withDupReasons, DuplicateState state, DuplicateDetails details, bool identified)
    {
        var idxs = LogicIndices(row);
        var dup = withDupReasons ? DuplicateReasons(row, state, details, identified) : [];
        if (idxs.Count == 0 && dup.Count > 0)
        {
            return (0, "(không có lỗi logic – cờ trùng)", string.Join("; ", dup));
        }

        var detail = idxs.Count == 1
            ? LogicDetail(row, idxs[0])
            : string.Join("; ", idxs.Select(i => $"[{i + 1}] {LogicDetail(row, i)}"));
        if (dup.Count > 0 && detail.Length > 0)
        {
            detail = $"{detail}; {string.Join("; ", dup)}";
        }

        return (idxs.Count, string.Join("; ", idxs.Select(i => $"{i + 1}. {LogicFlags.Names[i]}")), detail);
    }

    /// <summary><c>zzRowHighlightKeys</c>: các cột gây lỗi của hồ sơ trong mục.</summary>
    private HashSet<string> RowHighlightKeys(QualityListItem item, CaseRecord row, DuplicateState state)
    {
        var o = new HashSet<string>(StringComparer.Ordinal);
        if (!HasLogicColumns(item))
        {
            return o;
        }

        var suspect = state.SuspectGroupBySrc.ContainsKey(row.Src);
        if (IsSuspectItem(item))
        {
            if (suspect)
            {
                o.UnionWith(["name", "birth", "sex"]);
            }

            return o;
        }

        var single = SingleLogicIndex(item);
        if (single >= 0)
        {
            if (row.Flags is { } f && f[single])
            {
                o.UnionWith(LogicErrorFields(row, single));
            }

            return o;
        }

        foreach (var idx in LogicIndices(row))
        {
            o.UnionWith(LogicErrorFields(row, idx));
        }

        if (item.Section == DuplicateSection && suspect)
        {
            o.UnionWith(["name", "birth", "sex"]);
        }

        return o;
    }

    /// <summary><c>zzLogicErrorFieldsForRow</c>: cột gây lỗi của cờ <paramref name="errIdx"/> trên hồ sơ.</summary>
    private IReadOnlyList<string> LogicErrorFields(CaseRecord row, int errIdx)
    {
        string[] res = ["resCurrent", "resPermanent"];
        List<string> Pick(IEnumerable<string> keys, Func<string, bool> test, IEnumerable<string> fallback)
        {
            var hit = keys.Where(test).ToList();
            return hit.Count > 0 ? hit : [.. fallback];
        }

        bool NotReal(string k) => NoReality().IsMatch(Text(row, map[k]));
        bool Treating(string k) => TextNormalizer.AlnumKey(N(row, map[k])).Contains("dangdieutri", StringComparison.Ordinal);
        switch (errIdx)
        {
            case 0:
                string[] docs = ["cccd", "cmnd", "bhyt"];
                return [.. Pick(res, NotReal, res), .. Pick(docs, k => !HivClassifier.IsUnknownValue(N(row, map[k])), docs)];
            case 10:
                return [.. Pick(res, Treating, res), "artStatus"];
            case 12:
                return [.. Pick(res, Treating, res), "status"];
            case 13:
                return [.. Pick(res, NotReal, res), "status", "death"];
            case 14:
                if (row.DeathDate is { } death && row.DxDate is { } dx && death < dx)
                {
                    return HivClassifier.IsDead(row.Status) ? ["death", "dx", "status"] : ["death", "dx"];
                }

                return ["death", "status"];
            default:
                return LogicFields[errIdx];
        }
    }

    [GeneratedRegex(@"^(\d+)\.\s")]
    private static partial Regex LeadingNumber();

    [GeneratedRegex(@"[\\/?*\[\]:]")]
    private static partial Regex SheetBadChars();

    [GeneratedRegex(Head.Domain.Js.JsString.Ws + "+")]
    private static partial Regex Spaces();

    [GeneratedRegex("không (có )?thực tế", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex NoReality();
}
