using System.Globalization;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Xlsx;

namespace Head.Export.Reports;

/// <summary>Một lựa chọn của bộ lọc: giá trị và chữ hiển thị (<c>opts</c> của ô chọn: <c>v</c>, <c>t</c>).</summary>
public sealed record FilterChoice(string Value, string Label);

/// <summary>Dòng "Bộ lọc đang áp dụng" (hàm <c>mi</c> và nhãn của mảng <c>ln</c> trong legacy/src/app.js).</summary>
public static class FilterSummary
{
    /// <summary>Nhãn của các bộ lọc chung và 7 bộ lọc nâng cao (HIV INFO), theo thứ tự <c>ln</c> (giữ nhãn "Cư trú" của HEAD 1.0).</summary>
    public static readonly IReadOnlyList<(string Key, string Label)> Labels =
    [
        (FilterKeys.Province, "Tỉnh/TP"),
        (FilterKeys.Region, "Khu vực"),
        (FilterKeys.CommuneKey, "Xã/Phường"),
        (FilterKeys.Residence, "Cư trú"),
        (FilterKeys.Sex, "Giới tính"),
        (FilterKeys.Age, "Nhóm tuổi"),
        (FilterKeys.Risk, "Đối tượng"),
        (FilterKeys.Route, "Đường lây"),
        (FilterKeys.Ethnicity, "Dân tộc"),
        (FilterKeys.LifeStatus, "Tình trạng sống"),
        (FilterKeys.ArtStatus, "Tình trạng ARV"),
        (FilterKeys.Aids, "AIDS"),
        (FilterKeys.DiagnosisFacility, "Cơ sở xét nghiệm khẳng định / nơi phát hiện"),
        (FilterKeys.TreatmentFacility, "Cơ sở điều trị hiện tại"),
        (FilterKeys.ScreeningFacility, "Nơi sàng lọc"),
        (FilterKeys.ScreeningProvince, "Tỉnh sàng lọc"),
    ];

    /// <summary>
    /// <c>mi</c>: bỏ ra một, hai mục (ít hơn số mục chọn) thì ghi "Loại ca …"; không thì liệt kê, quá ba mục thì ghi
    /// "a, b, c và n mục khác". Bộ lọc dân tộc có nhóm "Dân tộc thiểu số" gộp các dân tộc khác Kinh và Không rõ.
    /// </summary>
    public static (string Label, string Value) Row(string label, IReadOnlyList<FilterChoice> options, IReadOnlySet<string> selected) =>
        Row(label, options, selected, isEthnicity: false);

    internal static (string Label, string Value) Row(
        string label, IReadOnlyList<FilterChoice> options, IReadOnlySet<string> selected, bool isEthnicity)
    {
        if (selected.Count == 0)
        {
            return (label, "0 mục");
        }

        var hasMinority = isEthnicity && selected.Contains(FilterKeys.MinorityOption);
        static bool IsMinorityMember(string v) => v != "Kinh" && v != FilterKeys.MinorityOption && v != HivClassifier.Unknown;
        var chosen = options
            .Where(o => selected.Contains(o.Value) && !(hasMinority && IsMinorityMember(o.Value)))
            .Select(o => o.Label)
            .ToList();
        var left = options
            .Where(o => !(selected.Contains(o.Value) || (hasMinority && IsMinorityMember(o.Value)))
                && !(isEthnicity && o.Value == FilterKeys.MinorityOption))
            .Select(o => o.Label)
            .ToList();
        if (left.Count > 0 && left.Count <= 2 && left.Count < chosen.Count)
        {
            return (label, "Loại ca " + string.Join(", ", left));
        }

        return (label, chosen.Count <= 3
            ? string.Join(", ", chosen)
            : $"{string.Join(", ", chosen.Take(3))} và {chosen.Count - 3} mục khác");
    }

    /// <summary>
    /// <c>un(false)</c>: một dòng cho mỗi bộ lọc đang chọn, theo thứ tự <c>ln</c>; bỏ bộ lọc không có lựa chọn nào (ô chọn trống
    /// hoặc bị ẩn theo tuyến).
    /// </summary>
    public static IReadOnlyList<(string Label, string Value)> Rows(
        IReadOnlyDictionary<string, IReadOnlyList<FilterChoice>> options, IReadOnlyDictionary<string, IReadOnlySet<string>> selection)
    {
        var rows = new List<(string, string)>();
        foreach (var (key, label) in Labels)
        {
            if (options.TryGetValue(key, out var opts) && opts.Count > 0 && selection.TryGetValue(key, out var selected))
            {
                rows.Add(Row(label, opts, selected, isEthnicity: key == FilterKeys.Ethnicity));
            }
        }

        return rows;
    }
}

/// <summary>Phần đầu của sổ báo cáo 19 bảng (trang "Bo loc").</summary>
/// <param name="Meta">Nhãn tuyến (<c>getTierMeta</c>).</param>
/// <param name="Kvpn">Khối số tham chiếu (<c>En().kvpn</c>).</param>
/// <param name="Source">Tên tệp HIV INFO đang phân tích (<c>ve</c>).</param>
/// <param name="LifeCutoff">Mốc tính còn sống, tử vong của kỳ (<c>reportLifeCutoff</c>).</param>
/// <param name="Cutoff">Ngày chốt dữ liệu (<c>z</c>).</param>
/// <param name="CreatedUtcMs">Lúc tạo tệp (mili giây UTC, như <c>new Date()</c>).</param>
/// <param name="Filters">Dòng bộ lọc đang áp dụng (<see cref="FilterSummary.Rows"/>).</param>
/// <param name="PeriodLabel">Nhãn kỳ báo cáo (<c>gn</c>).</param>
/// <param name="ComparisonLabel">Nhãn "So sánh theo năm".</param>
/// <param name="UnmergedCount">Số bản ghi đã gỡ khỏi gộp trùng theo quyết định người dùng.</param>
public sealed record ReportExportInfo(
    TierMeta Meta,
    KvpnComparison? Kvpn,
    string Source,
    DateOnly? LifeCutoff,
    DateOnly? Cutoff,
    double CreatedUtcMs,
    IReadOnlyList<(string Label, string Value)> Filters,
    string PeriodLabel,
    string ComparisonLabel,
    int UnmergedCount);

/// <summary>
/// Sổ Excel "Báo cáo 19 bảng" của HEAD 1.0 (hàm <c>la</c> trong legacy/src/app.js): trang "Bo loc" rồi mỗi bảng một trang,
/// tên trang theo tiêu đề bảng, độ rộng cột theo độ dài chữ (10 đến 45 ký tự).
/// </summary>
public static class ReportWorkbook
{
    public const string DateFormat = "dd/mm/yyyy";
    public const string DateTimeFormat = "dd/mm/yyyy hh:mm";

    private static readonly Regex BadSheetChars = new(@"[\\/\?\*\[\]:]", RegexOptions.CultureInvariant);
    private static readonly Regex Spaces = new(JsString.Ws + "+", RegexOptions.CultureInvariant);
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");

    /// <summary>Tên tệp mặc định: Bao_cao_HIV_yyyymmdd.xlsx theo ngày (giờ Việt Nam) lúc tạo.</summary>
    public static string FileName(double createdUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(createdUtcMs));
        return $"Bao_cao_HIV_{f.Year:0000}{f.Month + 1:00}{f.Day:00}.xlsx";
    }

    /// <summary>Các trang của sổ: "Bo loc" rồi 19 bảng (bảng 1–12 rồi 13–19).</summary>
    public static IReadOnlyList<XlsxSheet> Sheets(ReportExportInfo info, IReadOnlyList<ReportTable> tables)
    {
        var used = new HashSet<string>(StringComparer.Ordinal);
        var sheets = new List<XlsxSheet> { new(SheetName("Bo loc", 0, used), FilterSheet(info)) };
        for (var i = 0; i < tables.Count; i++)
        {
            var t = tables[i];
            var rows = new List<IReadOnlyList<XlsxCell?>> { new XlsxCell?[] { XlsxCell.Str(t.Title) }, Empty };
            rows.Add([.. t.Headers.Select(h => (XlsxCell?)XlsxCell.Str(h))]);
            rows.AddRange(t.Rows.Select(r => (IReadOnlyList<XlsxCell?>)[.. r.Select(Cell)]));
            sheets.Add(new XlsxSheet(SheetName(t.Title, i + 1, used), rows, ColumnWidths(rows.Skip(2))));
        }

        return sheets;
    }

    /// <summary>Nội dung tệp .xlsx.</summary>
    public static byte[] Write(ReportExportInfo info, IReadOnlyList<ReportTable> tables) => XlsxWriter.Write(Sheets(info, tables));

    /// <summary>Trang "Bo loc": tuyến, đơn vị, số tham chiếu, nguồn, các mốc ngày và bộ lọc đang áp dụng.</summary>
    public static IReadOnlyList<IReadOnlyList<XlsxCell?>> FilterSheet(ReportExportInfo info)
    {
        var meta = info.Meta;
        var rows = new List<IReadOnlyList<XlsxCell?>>
        {
            Row("BÁO CÁO SỐ LIỆU HIV — " + meta.FullLabel),
            Empty,
            Row("Tuyến công tác", meta.Label),
        };
        if (meta.AreaLabel.Length > 0)
        {
            rows.Add(Row("Đơn vị / Địa bàn", meta.AreaLabel));
        }

        if (meta.CompareLabel.Length > 0)
        {
            rows.Add(Row("Phạm vi so sánh", meta.CompareLabel));
        }

        if (info.Kvpn is { } k)
        {
            var note = k.Missing ? k.MissingNote : string.Join(" · ", new[] { k.PeriodNote, k.WarnNote }.Where(s => s.Length > 0));
            if (k.Missing)
            {
                rows.Add(Row("Ghi chú đối chiếu (" + k.Name + ")", k.MissingNote));
            }
            else
            {
                foreach (var lv in k.ActiveLevels)
                {
                    rows.Add(Row(
                        "Số đối chiếu — " + lv.Label,
                        $"Còn sống: {Number(lv.Alive)} · Tử vong: {Number(lv.Dead)} · Ngày tham chiếu: {lv.Date.RefDateLabel}"
                            + (lv.Date.DiffDays > 0 ? $" (lệch {lv.Date.DiffDays} ngày)" : "")));
                }

                if (note.Length > 0)
                {
                    rows.Add(Row("Ghi chú đối chiếu (" + k.Name + ")", note));
                }
            }
        }

        rows.Add(Row("Nguồn", info.Source));
        rows.Add([XlsxCell.Str("Mốc kỳ báo cáo (tính tại)"), DateCell(info.LifeCutoff, "—")]);
        rows.Add([XlsxCell.Str("Ngày chốt dữ liệu"), DateCell(info.Cutoff, "–")]);
        rows.Add([XlsxCell.Str("Ngày tạo"), XlsxCell.Date(WholeSeconds(info.CreatedUtcMs), DateTimeFormat)]);
        rows.Add(Empty);
        rows.Add(Row("BỘ LỌC ĐANG ÁP DỤNG"));
        foreach (var (label, value) in info.Filters)
        {
            rows.Add(Row(label, value));
        }

        rows.Add(Row("Kỳ báo cáo", info.PeriodLabel));
        rows.Add(Row("So sánh theo năm", info.ComparisonLabel));
        if (info.UnmergedCount > 0)
        {
            rows.Add(Row("Ghi chú gộp trùng", $"Đã gỡ {Kpi.Number(info.UnmergedCount)} bản ghi khỏi gộp trùng theo quyết định người dùng"));
        }

        return rows;
    }

    /// <summary>
    /// Tên trang (hàm <c>n</c> trong <c>la</c>): bỏ ký tự Excel không cho phép, gộp khoảng trắng, cắt 31 ký tự; trùng tên thì thêm
    /// "_2", "_3"… (cắt bớt để vẫn đủ 31 ký tự).
    /// </summary>
    public static string SheetName(string? title, int index, ISet<string> used)
    {
        var fallback = "Bang_" + (index + 1);
        var name = JsString.Slice(JsString.Trim(Spaces.Replace(BadSheetChars.Replace(string.IsNullOrEmpty(title) ? fallback : title, " "), " ")), 0, 31);
        if (name.Length == 0)
        {
            name = fallback;
        }

        var stem = name;
        for (var h = 2; used.Contains(name); h++)
        {
            var suffix = "_" + h;
            name = JsString.Slice(stem, 0, 31 - suffix.Length) + suffix;
        }

        used.Add(name);
        return name;
    }

    /// <summary>Độ rộng cột: độ dài chữ của tiêu đề cột và các dòng cộng 2, ít nhất 10, nhiều nhất 45.</summary>
    public static IReadOnlyList<double> ColumnWidths(IEnumerable<IReadOnlyList<XlsxCell?>> rows)
    {
        var widths = new List<double>();
        foreach (var row in rows)
        {
            for (var g = 0; g < row.Count; g++)
            {
                var len = row[g] is { } c
                    ? c.Kind switch
                    {
                        XlsxCellKind.Date => c.Format is { } z && z.Contains("hh", StringComparison.Ordinal) ? 18 : 12,
                        XlsxCellKind.Number => JsNumber.ToString(c.Number).Length,
                        _ => (c.Text ?? "").Length,
                    }
                    : 0;
                if (g == widths.Count)
                {
                    widths.Add(0);
                }

                widths[g] = Math.Min(45, Math.Max(widths[g] == 0 ? 10 : widths[g], len + 2));
            }
        }

        return widths;
    }

    internal static readonly XlsxCell?[] Empty = [];

    private static XlsxCell? Cell(ReportCell c) =>
        c.Number is { } n ? XlsxCell.Num(n) : c.Text is { } s ? XlsxCell.Str(s) : (XlsxCell?)null;

    internal static XlsxCell?[] Row(params string[] cells) => [.. cells.Select(s => (XlsxCell?)XlsxCell.Str(s))];

    /// <summary><c>excelDateCell(d, true)</c> dựng lại ngày từ năm, tháng, ngày, giờ, phút, giây địa phương: bỏ phần mili giây.</summary>
    internal static double WholeSeconds(double utcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(utcMs));
        return JsLocalTime.FromLocal(f.Year, f.Month, f.Day, f.Hour, f.Minute, f.Second);
    }

    internal static XlsxCell DateCell(DateOnly? d, string missing) =>
        d is { } x ? XlsxCell.Date(JsLocalTime.FromLocal(x.Year, x.Month - 1, x.Day), DateFormat) : XlsxCell.Str(missing);

    /// <summary><c>w</c>: <c>Number(t || 0).toLocaleString("vi-VN")</c> (tối đa 3 chữ số thập phân).</summary>
    private static string Number(double? v)
    {
        var x = v is { } d && double.IsFinite(d) ? d : 0;
        return x == Math.Floor(x) && Math.Abs(x) < 1e15 ? Kpi.Number((long)x) : x.ToString("#,0.###", Vi);
    }
}
