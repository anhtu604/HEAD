using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Domain.Tables;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Hmed;

/// <summary>Lỗi đọc tệp HMED mà HEAD 1.0 báo cho người dùng (tệp bị từ chối, thông điệp giữ nguyên).</summary>
public sealed class HmedParseException(string message) : Exception(message);

/// <summary>
/// Đọc một tệp HMED như <c>parseHmed</c> của HEAD 1.0: tìm 5 sheet theo tên (bỏ dấu, ký tự đặc biệt), dòng tiêu đề trong 30
/// dòng đầu (tiêu đề hai tầng cho địa chỉ ở sheet bệnh nhân), dựng bệnh nhân kèm đợt điều trị, lần khám, tải lượng virus,
/// lao, lao tiềm ẩn.
/// </summary>
public static partial class HmedParser
{
    public static readonly string[] Sheets = ["THONG_TIN_BENH_NHAN_", "DOT_DIEU_TRI", "LICH_SU_KHAM_", "XET_NGHIEM_", "DIEU_TRI_LAO_"];

    private static readonly string[] Uuid = ["Mã UUID của bệnh nhân", "Mã UUID", "UUID"];
    private static readonly string[] CaseCode = ["Mã bệnh án", "Mã OPC"];
    private static readonly string[] VisitDate = ["Ngày khám", "Ngày khám cuối cùng", "Ngày khám gần nhất"];
    private static readonly string[] Appointment = ["Ngày hẹn khám", "Ngày hẹn khám cuối cùng", "Ngày hẹn khám gần nhất"];
    private static readonly string[] EpisodeStart = ["Ngày bắt đầu điều trị", "Ngày bắt đầu điều trị ARV"];
    private static readonly string[] ArvStart = ["Ngày bắt đầu ĐT thuốc kháng HIV", "Ngày điều trị ARV lần đầu", "Ngày ARV"];

    private static readonly string[] VlDateColumns =
    [
        "vlDate", "Ngày XN TLVR", "Ngày TLVR gần nhất", "Ngày xét nghiệm tải lượng virus", "Ngày xét nghiệm tải lượng virut",
        "Ngày xét nghiệm tải lượng virus gần nhất",
    ];

    private static readonly string[][][] Requirements =
    [
        [["Họ tên", "Họ và tên"], CaseCode],
        [Uuid, EpisodeStart],
        [Uuid, VisitDate],
        [Uuid, ["Loại xét nghiệm"]],
        [Uuid, ["Ngày sàng lọc", "Có điều trị bệnh"]],
    ];

    private static readonly string[][] RequirementLabels =
    [
        ["Họ tên / Họ và tên", "Mã bệnh án / Mã OPC"],
        ["Mã UUID", "Ngày bắt đầu điều trị"],
        ["Mã UUID", "Ngày khám"],
        ["Mã UUID", "Loại xét nghiệm"],
        ["Mã UUID", "Ngày sàng lọc / Có điều trị bệnh"],
    ];

    /// <summary>Một sheet đã nhận cột: các dòng dữ liệu và chỉ số cột theo khóa tên cột.</summary>
    internal sealed class Table(List<object?[]> rows, Dictionary<string, int> columns, string sheet)
    {
        public List<object?[]> Rows { get; } = rows;

        public string Sheet { get; } = sheet;

        // get(row, ...aliases): first(...aliases.map(alias => row[columns.get(key(alias))])).
        public object Get(object?[] row, params string[] aliases)
        {
            foreach (var alias in aliases)
            {
                if (columns.TryGetValue(AliasKey(alias), out var index) && index < row.Length)
                {
                    var v = row[index];
                    if (v is not null and not JsNull && !(v is string s && s.Length == 0))
                    {
                        return v;
                    }
                }
            }

            return "";
        }
    }

    // Khóa của tên cột cố định trong mã: tính một lần.
    private static readonly Dictionary<string, string> AliasKeys = new(StringComparer.Ordinal);

    private static string AliasKey(string alias)
    {
        lock (AliasKeys)
        {
            if (!AliasKeys.TryGetValue(alias, out var k))
            {
                AliasKeys[alias] = k = Key(alias);
            }

            return k;
        }
    }

    /// <summary>
    /// <c>sheet_to_json(ws, {range, header: 1, raw: true, defval: ""})</c>: mỗi dòng của vùng là mảng giá trị theo cột (ô
    /// không có là ""), kể cả dòng trống.
    /// </summary>
    internal static List<object?[]> SheetRows(RawSheet ws, SheetRange range)
    {
        if (range.StartCol < 0)
        {
            throw new HmedParseException("invalid column " + JsNumber.ToString(range.StartCol));
        }

        var rows = new List<object?[]>();
        var width = Math.Max(0, range.EndCol - range.StartCol + 1);
        for (var r = range.StartRow; r <= range.EndRow; r++)
        {
            var row = new object?[width];
            for (var c = 0; c < width; c++)
            {
                var v = ws.Cell(r, range.StartCol + c);
                if (v is BadCell bad)
                {
                    throw new HmedParseException("unrecognized type " + bad.Type);
                }

                row[c] = v ?? "";
            }

            rows.Add(row);
        }

        return rows;
    }

    [GeneratedRegex("dia chi (thuong tru|tam tru|hien tai)")]
    private static partial Regex AddressGroup();

    private static readonly string[] SubheaderKeys = ["tinh", "tinhtp"];
    private static readonly string[] ChildKeys = ["tinh", "tinhtp", "huyen", "xa", "phuongxa", "diachi"];

    private static bool HasAll(object?[] row, string[][] required)
    {
        var names = new HashSet<string>(row.Select(Key), StringComparer.Ordinal);
        return required.All(aliases => aliases.Any(alias => names.Contains(AliasKey(alias))));
    }

    // table(workbook, sheet, required, xlsx, twoLevels)
    internal static Table? ReadTable(RawWorkbook workbook, string sheet, string[][] required, bool twoLevels)
    {
        var ws = workbook.Sheet(sheet);
        if (ws?.Range is not { } original)
        {
            return null;
        }

        if (original.StartRow >= 30)
        {
            return null;
        }

        var range = new SheetRange(0, original.StartCol, original.EndRow, original.EndCol);
        var rows = SheetRows(ws, range);
        var headerIndex = -1;
        for (var i = 0; i < Math.Min(30, rows.Count); i++)
        {
            if (HasAll(rows[i], required))
            {
                headerIndex = i;
                break;
            }
        }

        if (headerIndex < 0)
        {
            return null;
        }

        var head = rows[headerIndex];
        var next = headerIndex + 1 < rows.Count ? rows[headerIndex + 1] : [];
        object? At(object?[] row, int i) => i < row.Length ? row[i] : null;
        var hasSubheader = twoLevels && head.Select((cell, i) => (cell, i)).Any(p =>
            AddressGroup().IsMatch(Fold(p.cell)) && SubheaderKeys.Contains(Key(At(next, p.i))));
        var columns = new Dictionary<string, int>(StringComparer.Ordinal);
        var group = "";
        var merges = ws.Merges.Where(m => m.StartRow == headerIndex && m.EndCol > m.StartCol).ToList();
        for (var index = 0; index < head.Length; index++)
        {
            var cell = head[index];
            if (Truthy(cell))
            {
                group = AddressGroup().IsMatch(Fold(cell)) ? Key(cell) : "";
            }

            var child = Key(At(next, index));
            var absCol = index + range.StartCol;
            if (merges.Any(m => absCol == m.EndCol + 1) && !Truthy(cell))
            {
                group = "";
            }

            var name = hasSubheader && group.Length > 0 && ChildKeys.Contains(child) ? group + child : Key(cell);
            if (name.Length > 0)
            {
                columns.TryAdd(name, index);
            }
        }

        var data = rows.Skip(headerIndex + (hasSubheader ? 2 : 1)).Where(row => row.Any(v => !(v is string s && s.Length == 0))).ToList();
        return new Table(data, columns, sheet);
    }

    // diagnoseMissingColumns(workbook, sheet, required, labels, xlsx)
    private static string DiagnoseMissingColumns(RawWorkbook workbook, string sheet, string[][] required, string[] labels)
    {
        var ws = workbook.Sheet(sheet);
        if (ws?.Range is not { } original)
        {
            return "Sheet " + sheet + " trống hoặc không có dữ liệu.";
        }

        if (original.StartRow >= 30)
        {
            return "Sheet " + sheet + " không có dòng tiêu đề trong 30 dòng đầu.";
        }

        var range = new SheetRange(0, original.StartCol, Math.Min(original.EndRow, 29), original.EndCol);
        var rows = SheetRows(ws, range);
        var bestMatched = -1;
        var bestMissing = labels.ToList();
        foreach (var row in rows)
        {
            if (!row.Any(v => Clean(v).Length > 0))
            {
                continue;
            }

            var names = new HashSet<string>(row.Select(Key), StringComparer.Ordinal);
            var missing = new List<string>();
            var matched = 0;
            for (var idx = 0; idx < required.Length; idx++)
            {
                if (required[idx].Any(alias => names.Contains(AliasKey(alias))))
                {
                    matched++;
                }
                else
                {
                    missing.Add(idx < labels.Length && labels[idx].Length > 0 ? labels[idx] : required[idx][0]);
                }
            }

            if (matched > bestMatched)
            {
                bestMatched = matched;
                bestMissing = missing;
            }
        }

        if (bestMatched < 0)
        {
            return "Sheet " + sheet + " trống hoặc không có tiêu đề hợp lệ.";
        }

        return "Sheet " + sheet + " thiếu cột bắt buộc: " + string.Join(", ", bestMissing) + ".";
    }

    [GeneratedRegex("^(?:co|yes|true|1|x|hoan thanh|dang dieu tri|da dieu tri)$")]
    private static partial Regex LtbiYes();

    [GeneratedRegex("^(?:hoan thanh|completed|da hoan thanh)$")]
    private static partial Regex LtbiDone();

    [GeneratedRegex("lao tiem an|du phong lao|tpt|ltbi")]
    private static partial Regex LtbiSheet();

    [GeneratedRegex("uuid")]
    private static partial Regex UuidText();

    [GeneratedRegex("lao tiem an|du phong lao|dieu tri du phong|inh|3hp|tpt")]
    private static partial Regex LtbiHeaderRow();

    [GeneratedRegex("lao tiem an|du phong lao|inh|3hp|tpt")]
    private static partial Regex LtbiTreatedColumn();

    [GeneratedRegex("dieu tri|ngay bat dau|phac do")]
    private static partial Regex LtbiSheetTreatedColumn();

    [GeneratedRegex("hoan thanh|ket qua du phong|ngay ket thuc")]
    private static partial Regex LtbiDoneColumn();

    [GeneratedRegex("lao tiem an|du phong|inh|3hp|tpt")]
    private static partial Regex LtbiDoneQualifier();

    [GeneratedRegex("^[0-9]{4}-[0-9]{2}-[0-9]{2}$")]
    private static partial Regex IsoDateText();

    [GeneratedRegex("^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$")]
    private static partial Regex DmyText();

    [GeneratedRegex("inh|3hp|3rh")]
    private static partial Regex LtbiRegimen();

    // extractLatentTbByUuid(workbook, xlsx): dò mọi sheet có cột UUID và cột điều trị lao tiềm ẩn. Giữ đúng HEAD 1.0, kể cả
    // việc "inh" khớp cả chữ "tinh" trong tiêu đề.
    private static Dictionary<string, (bool Treated, bool Completed)> ExtractLatentTbByUuid(RawWorkbook workbook)
    {
        var map = new Dictionary<string, (bool Treated, bool Completed)>(StringComparer.Ordinal);
        foreach (var sheetName in workbook.SheetNames)
        {
            var ws = workbook.Sheet(sheetName);
            if (ws?.Range is not { } range)
            {
                continue;
            }

            var rows = SheetRows(ws, range);
            var isLtbiSheet = LtbiSheet().IsMatch(Fold(sheetName));
            var headIdx = -1;
            for (var i = 0; i < Math.Min(20, rows.Count); i++)
            {
                var joined = string.Join("|", rows[i].Select(Fold));
                if (UuidText().IsMatch(joined) && (isLtbiSheet || LtbiHeaderRow().IsMatch(joined)))
                {
                    headIdx = i;
                    break;
                }
            }

            if (headIdx < 0)
            {
                continue;
            }

            var headers = rows[headIdx].Select(Fold).ToArray();
            var uuidCol = Array.FindIndex(headers, h => UuidText().IsMatch(h));
            if (uuidCol < 0)
            {
                continue;
            }

            var treatedCols = new List<int>();
            var doneCols = new List<int>();
            for (var idx = 0; idx < headers.Length; idx++)
            {
                if (idx == uuidCol)
                {
                    continue;
                }

                var h = headers[idx];
                if (LtbiTreatedColumn().IsMatch(h) || (isLtbiSheet && LtbiSheetTreatedColumn().IsMatch(h)))
                {
                    treatedCols.Add(idx);
                }

                if (LtbiDoneColumn().IsMatch(h) && (isLtbiSheet || LtbiDoneQualifier().IsMatch(h)))
                {
                    doneCols.Add(idx);
                }
            }

            if (treatedCols.Count == 0)
            {
                continue;
            }

            for (var r = headIdx + 1; r < rows.Count; r++)
            {
                var row = rows[r];
                var uuid = JsString.ToLower(Clean(row[uuidCol]));
                if (uuid.Length == 0)
                {
                    continue;
                }

                var treated = treatedCols.Any(c =>
                {
                    var v = Fold(row[c]);
                    return v.Length > 0 && !IsUnknown(v) && (LtbiYes().IsMatch(v) || IsoDateText().IsMatch(v) || DmyText().IsMatch(v) ||
                        row[c] is double || LtbiRegimen().IsMatch(v));
                });
                var completed = doneCols.Any(c =>
                {
                    var v = Fold(row[c]);
                    return v.Length > 0 && (LtbiDone().IsMatch(v) || row[c] is double || DmyText().IsMatch(v));
                });
                if (treated || completed)
                {
                    var prev = map.GetValueOrDefault(uuid);
                    map[uuid] = (prev.Treated || treated, prev.Completed || completed);
                }
            }
        }

        return map;
    }

    /// <summary>
    /// <c>parseHmed(workbook, {fileName})</c>. <paramref name="currentYear"/> là năm hiện tại (HEAD 1.0 lấy từ đồng hồ để
    /// kiểm tra năm sinh). Tệp sai cấu trúc ném <see cref="HmedParseException"/> với thông điệp của HEAD 1.0.
    /// </summary>
    public static HmedParsedFile Parse(RawWorkbook workbook, string fileName, int currentYear)
    {
        if (workbook.SheetNames.Count == 0)
        {
            throw new HmedParseException("Tệp không phải bảng tính Excel hợp lệ hoặc không có sheet dữ liệu.");
        }

        var sheetNames = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var sheet in workbook.SheetNames)
        {
            sheetNames[Key(sheet)] = sheet; // new Map(...): tên sau đè tên trước cùng khóa
        }

        if (!sheetNames.ContainsKey(Key(Sheets[0])))
        {
            throw new HmedParseException("HMED thiếu sheet bắt buộc THONG_TIN_BENH_NHAN_.");
        }

        var from = new Table?[Sheets.Length];
        for (var index = 0; index < Sheets.Length; index++)
        {
            if (!sheetNames.TryGetValue(Key(Sheets[index]), out var actual))
            {
                continue;
            }

            from[index] = ReadTable(workbook, actual, Requirements[index], index == 0)
                ?? throw new HmedParseException(DiagnoseMissingColumns(workbook, actual, Requirements[index], RequirementLabels[index]));
        }

        return new Builder(workbook, from, Clean(fileName), currentYear).Build();
    }

    [GeneratedRegex("tai luong|tlvr")]
    private static partial Regex ViralLoadTest();

    [GeneratedRegex("^(am tinh|duong tinh|co|da sang loc)$")]
    private static partial Regex Screened();

    private sealed class Builder(RawWorkbook workbook, Table?[] from, string srcName, int currentYear)
    {
        private readonly bool date1904 = workbook.Date1904;

        private string Date(object? value) => NormalizeDate(value, date1904);

        // episode(get)
        private HmedEpisode Episode(Func<string[], object> get) => new()
        {
            PatientType = Clean(get(["Loại bệnh nhân", "Loại bệnh nhân ARV"])),
            StartDate = Date(get(EpisodeStart)),
            FirstArvDate = Date(get(ArvStart)),
            EndDate = Date(get(["Ngày kết thúc điều trị", "Ngày kết thúc điều trị ARV"])),
            EndReason = Clean(get(["Lý do kết thúc điều trị"])),
            LastVisitDate = Date(get(VisitDate)),
            NextVisitDate = Date(get(Appointment)),
            TransferFromDate = Date(get(["Ngày chuyển đến cơ sở hiện tại"])),
            TransferToFacility = Clean(get(["Cơ sở chuyển đi"])),
            Facility = Clean(get(["Cơ sở", "Tên cơ sở"])),
            Province = Clean(get(["Tỉnh", "Tên tỉnh"])),
            Regimen = Clean(get(["Phác đồ hiện tại", "Phác đồ điều trị hiện tại"])),
            InitialRegimen = Clean(get(["Phác đồ ban đầu"])),
            Vl = Clean(get(["Tải lượng virut gần nhất", "Tải lượng virus gần nhất"])),
            Cd4 = Clean(get(["CD4 gần nhất"])),
            DxDate = Date(get(["Ngày khẳng định HIV", "Ngày XNKĐ"])),
            VlDate = Date(get(VlDateColumns)),
            BhytExpiry = Date(get(["Ngày hết hạn BHYT"])),
        };

        // indexByUuid(source, mapRow): danh sách theo UUID, đúng thứ tự dòng.
        private static Dictionary<string, List<T>> IndexByUuid<T>(Table? source, Func<Func<string[], object>, T?> mapRow)
            where T : class
        {
            var index = new Dictionary<string, List<T>>(StringComparer.Ordinal);
            if (source is null)
            {
                return index;
            }

            foreach (var row in source.Rows)
            {
                object Get(string[] aliases) => source.Get(row, aliases);
                var uuid = UuidKey(Get(Uuid));
                if (uuid.Length == 0)
                {
                    continue;
                }

                var parsed = mapRow(Get);
                if (parsed is null)
                {
                    continue;
                }

                if (!index.TryGetValue(uuid, out var list))
                {
                    index[uuid] = list = [];
                }

                list.Add(parsed);
            }

            return index;
        }

        // latest(items, order): phần tử cuối sau khi sắp theo order (localeCompare); bằng nhau thì phần tử đứng sau.
        private static T? Latest<T>(IEnumerable<T> items, Func<T, string> order)
            where T : class
        {
            T? best = null;
            string? bestKey = null;
            foreach (var item in items)
            {
                var k = order(item);
                if (best is null || JsCollator.Compare(k, bestKey) >= 0)
                {
                    best = item;
                    bestKey = k;
                }
            }

            return best;
        }

        private static void AppendSummaryVL(List<HmedLab> labs, string vlDate, string vl)
        {
            if (vlDate.Length > 0 && (!IsUnknown(vl) || Clean(vl) == "0"))
            {
                labs.Add(new HmedLab { Date = vlDate, Result = vl });
            }
        }

        public HmedParsedFile Build()
        {
            var person = from[0]!;
            var episodes = from[1];
            var visits = from[2];
            var labs = from[3];
            var tb = from[4];
            var ltbiMap = ExtractLatentTbByUuid(workbook);

            var byEpisode = IndexByUuid(episodes, Episode);
            var byVisit = IndexByUuid(visits, get => new HmedVisit
            {
                Date = Date(get(VisitDate)),
                StartDate = Date(get(EpisodeStart)),
                NextDate = Date(get(Appointment)),
                Regimen = Clean(get(["Phác đồ điều trị mới", "Phác đồ điều trị cũ"])),
                Screened = Screened().IsMatch(Fold(get(["Sàng lọc lao"]))),
            });
            var byLab = IndexByUuid(labs, get =>
            {
                var type = Fold(get(["Loại xét nghiệm"]));
                if (!ViralLoadTest().IsMatch(type))
                {
                    return null;
                }

                var date = Date(get(["Ngày có kết quả xét nghiệm"]));
                if (date.Length == 0)
                {
                    date = Date(get(["Ngày xét nghiệm"]));
                }

                if (date.Length == 0)
                {
                    date = Date(get(["Ngày lấy mẫu"]));
                }

                if (date.Length == 0)
                {
                    date = Date(get(["Ngày khám"]));
                }

                return new HmedLab
                {
                    Date = date,
                    Result = Clean(get(["Kết quả xét nghiệm"])),
                    Detail = Clean(get(["Kết quả xét nghiệm chi tiết"])),
                };
            });
            var byTb = IndexByUuid(tb, get =>
            {
                var start = Date(get(["Ngày bắt đầu điều trị lao"]));
                return new TbRecord(
                    Date(get(["Ngày sàng lọc"])).Length > 0 || !IsUnknown(get(["Kết quả sàng lọc lao"])),
                    Yes(get(["Có điều trị bệnh"])) || start.Length > 0,
                    start);
            });

            var allVisitDates = visits is null ? [] : visits.Rows.Select(row => Date(visits.Get(row, VisitDate))).ToList();
            var uuidCounts = new Dictionary<string, int>(StringComparer.Ordinal);
            var uuidsWithEpisode = new HashSet<string>(StringComparer.Ordinal);
            string[] episodeMarkers = ["Loại bệnh nhân", .. EpisodeStart, "Lý do kết thúc điều trị"];
            foreach (var row in person.Rows)
            {
                var uuid = UuidKey(person.Get(row, Uuid));
                if (uuid.Length == 0)
                {
                    continue;
                }

                uuidCounts[uuid] = uuidCounts.GetValueOrDefault(uuid) + 1;
                if (Truthy(person.Get(row, episodeMarkers)))
                {
                    uuidsWithEpisode.Add(uuid);
                }
            }

            string[] identity = [.. Uuid, .. CaseCode, "Họ và tên", "Họ tên"];
            var patients = new List<HmedPatient>();
            foreach (var row in person.Rows)
            {
                object Get(params string[] aliases) => person.Get(row, aliases);
                if (!Truthy(Get(identity)))
                {
                    continue;
                }

                var uuid = UuidKey(Get(Uuid));
                var b = Episode(a => Get(a));
                var duplicateUuid = uuidCounts.GetValueOrDefault(uuid) > 1;
                var sharedHistory = duplicateUuid && uuidsWithEpisode.Contains(uuid) && b.PatientType.Length == 0 &&
                    b.StartDate.Length == 0 && b.EndReason.Length == 0;
                var history = sharedHistory ? [] : byEpisode.GetValueOrDefault(uuid) ?? [];
                var lastEpisode = Latest(history, e =>
                    Or(e.StartDate, e.TransferFromDate, e.FirstArvDate, e.LastVisitDate, e.EndDate) + "|" + Or(e.EndDate, e.LastVisitDate));
                var visitHistory = sharedHistory ? [] : byVisit.GetValueOrDefault(uuid) ?? [];
                var lastStart = lastEpisode?.StartDate ?? "";
                var episodeVisits = visitHistory.Where(v => v.Date.Length > 0 && (lastStart.Length == 0 ||
                    (string.CompareOrdinal(v.Date, lastStart) >= 0 && (v.StartDate.Length == 0 || v.StartDate == lastStart))));
                var lastVisit = Latest(episodeVisits, v => v.Date);
                var viralLoads = sharedHistory ? [] : (byLab.GetValueOrDefault(uuid) ?? []).ToList();
                AppendSummaryVL(viralLoads, b.VlDate, b.Vl);
                foreach (var item in history)
                {
                    AppendSummaryVL(viralLoads, item.VlDate, item.Vl);
                }

                var lastVL = Latest(viralLoads, lab => lab.Date);
                var tbHistory = sharedHistory ? [] : byTb.GetValueOrDefault(uuid) ?? [];

                // Ngày lao ở sheet DIEU_TRI_LAO_ chỉ gán khi UUID thuộc đúng một dòng bệnh nhân. Chặt hơn sharedHistory: HEAD 1.0
                // vẫn gán lịch sử (và cờ có điều trị) cho mọi người chung UUID khi không ai, hoặc ai cũng có cột đợt điều trị.
                var tbSheetStarts = (byTb.GetValueOrDefault(uuid) ?? []).Where(t => t.StartDate.Length > 0).ToList();
                var firstTbStart = Date(Get("Ngày bắt đầu ĐT lao lần đầu"));
                var current = lastEpisode ?? b;
                var lastVisitDate = IsoMax([current.LastVisitDate, b.LastVisitDate, lastVisit?.Date]);

                // Ghép ngày hẹn với lần khám tương ứng, tránh lấy hẹn của đợt cũ.
                var currentNext = current.LastVisitDate == lastVisitDate ? current.NextVisitDate : "";
                var baseNext = b.LastVisitDate == lastVisitDate ? b.NextVisitDate : "";
                var nextVisitDate = lastVisit is not null && lastVisit.Date == lastVisitDate
                    ? Or(lastVisit.NextDate, currentNext, baseNext)
                    : Or(currentNext, baseNext);

                string Address(string type, string field)
                {
                    string[] names = field switch
                    {
                        "Tỉnh" => ["Địa chỉ " + type + " (2 Cấp) " + field, "Địa chỉ " + type + " (3 Cấp) " + field, field + " " + type, "Tỉnh/TP " + type],
                        "Xã" => ["Địa chỉ " + type + " (2 Cấp) " + field, "Địa chỉ " + type + " (3 Cấp) " + field, field + " " + type, "Phường/Xã " + type],
                        _ => ["Địa chỉ " + type + " (2 Cấp) " + field, "Địa chỉ " + type + " (3 Cấp) " + field, field + " " + type],
                    };
                    return Clean(Get(names));
                }

                string[] Area(string type)
                {
                    string[] fields = ["Tỉnh", "Xã", "Địa chỉ"];
                    var levels = new[] { "2", "3" }
                        .Select(level => fields.Select(field => ValueOrBlank(Get("Địa chỉ " + type + " (" + level + " Cấp) " + field))).ToArray())
                        .ToList();

                    // Chọn cặp tỉnh và xã cùng cấp trước khi xét địa chỉ chưa đầy đủ.
                    var chosen = levels.FirstOrDefault(l => l[0].Length > 0 && l[1].Length > 0) ??
                        levels.FirstOrDefault(l => l[0].Length > 0 || l[1].Length > 0 || l[2].Length > 0);
                    return chosen ?? [.. fields.Select(field => Address(type, field))];
                }

                var perm = Area("thường trú");
                var cur = Area("tạm trú");
                var name = Clean(Get("Họ tên", "Họ và tên"));
                var sex = CountrySex(Get("Giới tính", "Giới"));
                var birthYear = NormalizeBirthYear(Get("Năm sinh"), Get("Ngày sinh", "Ngày tháng năm sinh"), currentYear, date1904);
                var id = NormalizeId(Get("CMND/CCCD", "CCCD/CMND", "Số CCCD", "Số CMND"));
                var idCheck = ValidateIdOpc(id, sex, birthYear, currentYear);
                var hasEpisode = lastEpisode is not null || b.PatientType.Length > 0 || b.StartDate.Length > 0 || b.EndDate.Length > 0 ||
                    b.EndReason.Length > 0 || b.FirstArvDate.Length > 0 || (episodes is null && lastVisit is not null);
                var firstArvDate = IsoMin([b.FirstArvDate, .. history.Select(e => e.FirstArvDate)]);
                if (firstArvDate.Length == 0)
                {
                    firstArvDate = IsoMin([b.StartDate, .. history.Select(e => e.StartDate)]);
                }

                (bool Treated, bool Completed)? ltbi = uuid.Length > 0 && ltbiMap.TryGetValue(uuid, out var found) ? found : null;
                var lastVisitRegimen = lastVisit is not null && lastVisit.Date == lastVisitDate ? lastVisit.Regimen : "";
                patients.Add(new HmedPatient
                {
                    Idx = patients.Count,
                    CaseCode = Clean(Get(CaseCode)),
                    Uuid = uuid,
                    DuplicateUuid = duplicateUuid,
                    Name = name,
                    Sex = sex,
                    BirthYear = birthYear,
                    Id = id,
                    IdCheck = idCheck,
                    Cccd = idCheck.Kind == "CCCD12" ? id : "",
                    Cmnd = idCheck.Kind == "CMND9" ? id : "",
                    Bhyt = NormalizeId(Get("Số thẻ BHYT", "Thẻ BHYT")),
                    BhytExpiry = b.BhytExpiry ?? "",
                    PermProvince = perm[0],
                    PermCommune = perm[1],
                    PermAddress = perm[2],
                    CurProvince = cur[0],
                    CurCommune = cur[1],
                    CurAddress = cur[2],
                    Facility = Or(current.Facility, b.Facility),
                    Province = Or(current.Province, b.Province),
                    DxDate = Or(current.DxDate, b.DxDate),
                    DxFacility = Clean(Get("Nơi khẳng định HIV")),
                    Risk = Clean(Get("Nhóm đối tượng")),
                    PatientType = Or(current.PatientType, b.PatientType),
                    FirstPatientType = Or(history.FirstOrDefault(e => e.StartDate == firstArvDate)?.PatientType, b.PatientType, current.PatientType),
                    HasEpisode = hasEpisode,
                    FirstArvDate = firstArvDate,
                    ArvDate = Or(current.TransferFromDate, current.StartDate, firstArvDate),
                    EndDate = current.EndDate,
                    EndReason = current.EndReason,
                    TransferFromDate = Or(current.TransferFromDate, b.TransferFromDate),
                    TransferToFacility = current.TransferToFacility,
                    LastVisitDate = lastVisitDate,
                    NextVisitDate = nextVisitDate,
                    Regimen = Or(lastVisitRegimen, current.Regimen, b.Regimen, current.InitialRegimen, Clean(Get("Phác đồ đang ĐT tại CS trước"))),
                    Cd4 = Or(current.Cd4, b.Cd4),
                    Vl = Or(current.Vl, b.Vl),
                    VlDate = Or(current.VlDate, b.VlDate),
                    LastVL = lastVL,
                    ViralLoads = viralLoads,
                    TbScreened = tbHistory.Any(t => t.Screened) || visitHistory.Any(v => v.Screened),
                    TbTreated = Yes(Get("Đang điều trị lao")) || firstTbStart.Length > 0 || tbHistory.Any(t => t.Treated),
                    TbStarts = HmedTbStart.Sorted([new(firstTbStart, true), .. duplicateUuid ? [] : tbSheetStarts.Select(t => new HmedTbStart(t.StartDate, false))]),
                    TbStartsPartial = duplicateUuid && tbSheetStarts.Count > 0,
                    LtbiTreated = ltbi?.Treated,
                    LtbiCompleted = ltbi?.Completed,
                    EpisodeHistory = history.Count > 0 ? history : hasEpisode ? [b] : [],
                    Visits = visitHistory,
                    VisitDates = [.. visitHistory.Select(v => v.Date).Where(d => d.Length > 0)],
                    SourceFile = srcName.Length > 0 ? [srcName] : [],
                });
                allVisitDates.Add(b.LastVisitDate);
                allVisitDates.AddRange(history.Select(e => e.LastVisitDate));
            }

            List<string> Unique(Func<HmedPatient, string> field) =>
                JsArray.SortedStrings(patients.Select(field).Where(v => v.Length > 0).Distinct());

            var maxVisitDate = IsoMax(allVisitDates);
            return new HmedParsedFile
            {
                Patients = patients,
                Meta = new HmedFileMeta
                {
                    Facilities = Unique(p => p.Facility),
                    Provinces = Unique(p => p.Province),
                    MaxVisitDate = maxVisitDate,
                    SheetsFound = [.. from.Where(t => t is not null).Select(t => t!.Sheet)],
                    FileName = srcName,
                    Files = srcName.Length > 0 ? [srcName] : [],
                },
            };
        }

        private static string Or(params string?[] values)
        {
            foreach (var v in values)
            {
                if (!string.IsNullOrEmpty(v))
                {
                    return v;
                }
            }

            return values.Length > 0 ? values[^1] ?? "" : "";
        }
    }

    private sealed record TbRecord(bool Screened, bool Treated, string StartDate);
}
