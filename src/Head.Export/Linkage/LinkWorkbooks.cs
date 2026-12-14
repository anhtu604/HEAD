using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Hmed;
using Head.Engine.Linkage;
using Head.Engine.Text;
using Head.Export.Xlsx;

namespace Head.Export.Linkage;

/// <summary>Bốn tệp xuất của tab Ghép nối (<c>exportKind</c>).</summary>
public static class LinkExportKinds
{
    public const string Reconciliation = "reconciliation";
    public const string Warnings = "warnings";
    public const string Combined = "combined";
    public const string Deaths = "deaths";

    public static readonly IReadOnlyList<string> All = [Reconciliation, Warnings, Combined, Deaths];
}

/// <summary>
/// Dữ liệu của một lần xuất: kết quả ghép đang giữ (như <c>snapshot</c> của bộ xử lý nền HEAD 1.0), tên các tệp nguồn, ghi chú
/// nguồn số đang điều trị, tuyến có dùng Sổ A6 không.
/// </summary>
public sealed record LinkExportData(
    IReadOnlyList<HivLinkRecord> Hiv,
    IReadOnlyList<HmedPatient> Patients,
    IReadOnlyList<A6Row> A6,
    LinkResult Link,
    IReadOnlyList<LinkComparison> Comparisons,
    IReadOnlyList<CombinedRow> Combined,
    DeathSummary Deaths,
    string Cutoff,
    string HivSource,
    IReadOnlyList<string> HmedSources,
    IReadOnlyList<string> A6Sources,
    bool IncludeA6,
    string? TreatmentNote = null);

/// <summary>Lỗi của lệnh xuất (thông báo như HEAD 1.0).</summary>
public sealed class LinkExportException(string message) : Exception(message);

/// <summary>
/// Bốn sổ đối soát của tab Ghép nối HEAD 1.0 (<c>buildExportWorkbooks</c> trong <c>linkage/engine.js</c> và lệnh <c>export</c>
/// của bộ xử lý nền trong <c>linkage/ui.js</c>): Danh sách đối soát, Ca chưa khớp – cảnh báo, Bộ dữ liệu chung, Đối soát tử
/// vong A6. Tuyến không dùng Sổ A6 thì bỏ trang cảnh báo A6, bỏ cột A6 của trang đối soát tử vong (đổi tên trang), bỏ dòng
/// nguồn Sổ A6 trong ghi chú của Bộ dữ liệu chung, và không xuất được sổ tử vong A6. Có họ tên, mã hồ sơ: chỉ xuất ở tuyến
/// được xem danh sách có định danh.
/// </summary>
public static class LinkWorkbooks
{
    private const string DateFormat = "dd/mm/yyyy";
    private const string DefaultTreatment = "Bản ghi sau ghép HIV INFO – HMED";
    private const string Both = "Có ở cả hai – đã bổ sung thông tin điều trị";

    /// <summary>Cảnh báo CMND 9 số (<c>CMND_FLAG</c>).</summary>
    public const string CmndFlag = "Ca bệnh đang dùng CMND 9 số - Cần thu thập và cập nhật đổi sang số CCCD 12 số mới";

    private static readonly string[] Identity = ["Mã BN HIV INFO", "Mã bệnh án OPC", "Họ tên", "Năm sinh", "Giới tính"];

    private static readonly Dictionary<string, string> Names = new(StringComparer.Ordinal)
    {
        [LinkExportKinds.Reconciliation] = "HEAD_Danh_sach_doi_soat",
        [LinkExportKinds.Warnings] = "HEAD_Ca_chua_khop_Canh_bao",
        [LinkExportKinds.Combined] = "HEAD_Bo_du_lieu_chung",
        [LinkExportKinds.Deaths] = "HEAD_Doi_soat_tu_vong_A6",
    };

    private static readonly Regex IsoDate = JsRegex.Create(@"^(\d{4})-(\d{2})-(\d{2})$");
    private static readonly Regex MentionsA6 = JsRegex.Create(@"sổ\s*a6", ignoreCase: true);
    private static readonly Regex A6First = JsRegex.Create(@"A6,\s*sau đó\s*", ignoreCase: true);
    private static readonly Regex NineDigits = JsRegex.Create(@"^\d{9}$");

    /// <summary>Tên tệp: <c>exportNames[kind] + "_" + normalize.date(new Date()) + ".xlsx"</c> (ngày theo giờ Việt Nam).</summary>
    public static string FileName(string kind, double createdUtcMs)
    {
        var f = JsLocalTime.Fields(JsLocalTime.UtcToLocal(createdUtcMs));
        return $"{Names[kind]}_{f.Year:0000}-{f.Month + 1:00}-{f.Day:00}.xlsx";
    }

    public static byte[] Write(string kind, LinkExportData data) => XlsxWriter.Write(Sheets(kind, data));

    /// <summary>Các trang của một sổ, theo thứ tự trong tệp.</summary>
    public static IReadOnlyList<XlsxSheet> Sheets(string kind, LinkExportData data)
    {
        ArgumentNullException.ThrowIfNull(data);
        if (!Names.ContainsKey(kind))
        {
            throw new ArgumentException("Loại tệp xuất không hợp lệ.", nameof(kind));
        }

        if (!data.IncludeA6 && kind == LinkExportKinds.Deaths)
        {
            throw new LinkExportException("Tuyến hiện tại không sử dụng Sổ A6.");
        }

        return new Book(data).Build(kind);
    }

    private sealed class Book(LinkExportData d)
    {
        private readonly IReadOnlyList<A6Row> a6 = d.IncludeA6 ? d.A6 : [];
        private readonly Dictionary<int, LinkPair> pairByHmed = PairsByHmed(d.Link);

        private static Dictionary<int, LinkPair> PairsByHmed(LinkResult link)
        {
            var map = new Dictionary<int, LinkPair>();
            foreach (var pair in link.Pairs)
            {
                map[pair.HmedIdx] = pair;
            }

            return map;
        }

        private HivLinkRecord? Hiv(int? i) => i is { } x && x >= 0 && x < d.Hiv.Count ? d.Hiv[x] : null;

        private HmedPatient? Hmed(int? i) => i is { } x && x >= 0 && x < d.Patients.Count ? d.Patients[x] : null;

        private A6Row? A6(int? i) => i is { } x && x >= 0 && x < a6.Count ? a6[x] : null;

        public List<XlsxSheet> Build(string kind)
        {
            var sheets = new List<XlsxSheet>();
            switch (kind)
            {
                case LinkExportKinds.Reconciliation:
                    Reconciliation(sheets);
                    break;
                case LinkExportKinds.Warnings:
                    Warnings(sheets);
                    break;
                case LinkExportKinds.Combined:
                    sheets.Add(Notes());
                    sheets.Add(CombinedSheet());
                    break;
                default:
                    sheets.Add(Notes());
                    sheets.Add(Sheet("Doi_soat_tu_vong_A6", DeathHeaders, DeathRows().Where(r => r.A6Idx != null).Select(DeathValues)));
                    break;
            }

            return sheets;
        }

        // ——— Ô như toExcelDateCell và aoa_to_sheet ———

        /// <summary>Chuỗi "yyyy-mm-dd" hợp lệ (1900–2100) thành ô ngày giờ địa phương; chuỗi khác giữ nguyên; null là undefined.</summary>
        private static XlsxCell? S(string? value)
        {
            if (value is null)
            {
                return null;
            }

            var m = IsoDate.Match(value.Trim());
            if (m.Success)
            {
                var y = int.Parse(m.Groups[1].Value, System.Globalization.CultureInfo.InvariantCulture);
                var mo = int.Parse(m.Groups[2].Value, System.Globalization.CultureInfo.InvariantCulture);
                var day = int.Parse(m.Groups[3].Value, System.Globalization.CultureInfo.InvariantCulture);
                if (y is >= 1900 and <= 2100 && mo is >= 1 and <= 12 && day >= 1 && day <= DateTime.DaysInMonth(y, mo))
                {
                    return XlsxCell.Date(JsLocalTime.FromLocal(y, mo - 1, day), DateFormat);
                }
            }

            return XlsxCell.Str(value);
        }

        private static XlsxCell? N(double? value) => value is { } v ? (XlsxCell?)XlsxCell.Num(v) : null;

        private static XlsxSheet Sheet(string name, IReadOnlyList<string> headers, IEnumerable<IReadOnlyList<XlsxCell?>> rows)
        {
            var aoa = new List<IReadOnlyList<XlsxCell?>> { headers.Select(h => (XlsxCell?)XlsxCell.Str(h)).ToList() };
            aoa.AddRange(rows);
            var widths = headers.Select(h => (double)Math.Min(55, Math.Max(16, h.Length + 3))).ToList();
            return new XlsxSheet(name, aoa, widths)
            {
                AutoFilter = aoa.Count > 1 ? $"A1:{Column(headers.Count - 1)}{aoa.Count}" : null,
            };
        }

        private static string Column(int index)
        {
            var s = "";
            for (var n = index + 1; n > 0; n = (n - 1) / 26)
            {
                s = (char)('A' + ((n - 1) % 26)) + s;
            }

            return s;
        }

        /// <summary><c>identity(left, right)</c>: mã HIV INFO, mã OPC, họ tên, năm sinh, giới (bên HIV INFO trước).</summary>
        private static List<XlsxCell?> Id(HivLinkRecord? left, HmedPatient? right)
        {
            var name = Or(left?.Name, right?.Name);
            var year = left?.BirthYear is > 0 ? left.BirthYear : right?.BirthYear is > 0 ? right.BirthYear : null;
            return
            [
                S(left?.PatientCode ?? ""), S(right?.CaseCode ?? ""), S(name),
                year is { } y ? XlsxCell.Num(y) : XlsxCell.Str(""), S(Or(left?.Sex, right?.Sex)),
            ];
        }

        private static string Or(string? a, string? b) => !string.IsNullOrEmpty(a) ? a : b ?? "";

        // ——— Ghi chú ———

        private List<(string Key, string Value)> NoteRows() =>
        [
            ("Bảo mật", "Tài liệu chứa thông tin định danh – bảo mật"),
            ("Ngày chốt", d.Cutoff),
            ("Nguồn HIV INFO", d.HivSource),
            ("Nguồn HMED", string.Join(", ", d.HmedSources)),
            ("Nguồn Sổ A6", string.Join(", ", d.A6Sources)),
            ("Nguồn số đang điều trị", string.IsNullOrEmpty(d.TreatmentNote) ? DefaultTreatment : d.TreatmentNote),
            ("Có ở cả hai", "Một cặp HIV INFO và HMED đã ghép theo năm tầng"),
            ("Nghi trùng", "Khớp duy nhất theo ngày XNKĐ, BHYT, thường trú hoặc tạm trú/hiện tại. Cần rà soát hồ sơ."),
            ("Chỉ HIV INFO", "Hồ sơ HIV INFO chưa có cặp HMED, phân theo trạng thái sống còn"),
            ("Chỉ HMED", "Hồ sơ HMED chưa có cặp HIV INFO, phân theo trạng thái điều trị và tỉnh thường trú"),
            ("Khớp nhiều – cần xác minh", "Nhiều ứng viên ở cùng tầng hoặc các nguồn tử vong mâu thuẫn về đối tượng ghép"),
            (HmedStatus.TransferredIn, "Nhóm riêng, tính trong danh sách quản lý hiện tại cùng Đang điều trị"),
            (HmedStatus.MissingVisit,
                "Có đợt điều trị và không có tình trạng ra khỏi chương trình nhưng thiếu cả ngày khám gần nhất và ngày hẹn tái khám; không tính đang điều trị và không tính mất dấu"),
            ("Ngày tử vong", "A6, sau đó HMED, sau đó HIV INFO. Mọi đề xuất đều cần rà soát."),
        ];

        /// <summary>Trang "Ghi chu"; tuyến không dùng Sổ A6 thì dựng lại như bộ xử lý nền (bỏ nguồn Sổ A6, bỏ "A6, sau đó").</summary>
        private XlsxSheet Notes()
        {
            var rows = NoteRows();
            if (!d.IncludeA6)
            {
                rows = rows.Where(r => r.Key != "Nguồn Sổ A6")
                    .Select(r => r.Key == "Ngày tử vong" ? (r.Key, A6First.Replace(r.Value, "", 1)) : r)
                    .ToList();
            }

            return Sheet("Ghi chu", ["Nội dung", "Giá trị"], rows.Select(r => (IReadOnlyList<XlsxCell?>)[XlsxCell.Str(r.Key), S(r.Value)]));
        }

        // ——— Danh sách đối soát ———

        private void Reconciliation(List<XlsxSheet> sheets)
        {
            var cutoff = d.Cutoff;
            var total = d.Link.Pairs.Count;
            var summary = Counts(d.Comparisons.Select(c => c.Check.HmedStatus));
            var all = Counts(d.Patients.Select(p => HmedStatus.Classify(p, cutoff))).ToDictionary(kv => kv.Key, kv => kv.Value, StringComparer.Ordinal);
            sheets.Add(Sheet("Tong_hop_trang_thai", ["Trạng thái HMED", "Toàn bộ OPC", "Đã ghép", "Tỷ lệ (%) trên cặp đã ghép"],
                summary.Select(kv => (IReadOnlyList<XlsxCell?>)
                [
                    XlsxCell.Str(kv.Key), all.TryGetValue(kv.Key, out var n) ? (XlsxCell?)XlsxCell.Num(n) : null, XlsxCell.Num(kv.Value),
                    total > 0 ? (XlsxCell?)XlsxCell.Num(100.0 * kv.Value / total) : null,
                ])));

            var active = new List<IReadOnlyList<XlsxCell?>>();
            for (var i = 0; i < d.Patients.Count; i++)
            {
                var p = d.Patients[i];
                if (!LinkCheck.IsManaged(HmedStatus.Classify(p, cutoff)))
                {
                    continue;
                }

                var pair = pairByHmed.GetValueOrDefault(i);
                var expiry = p.BhytExpiry;
                var bhyt = p.Bhyt.Length > 0
                    ? expiry.Length > 0 && cutoff.Length > 0 && string.CompareOrdinal(expiry, cutoff) < 0 ? "Hết hạn"
                    : expiry.Length > 0 && cutoff.Length > 0 ? "Còn hạn" : "Có thẻ, chưa xác định hạn"
                    : "Chưa ghi nhận thẻ";
                var row = Id(Hiv(pair?.HivIdx), p);
                row.AddRange([S(p.Facility), S(Or(p.FirstArvDate, p.ArvDate)), S(p.Regimen), S(bhyt), S(p.BhytExpiry)]);
                active.Add(row);
            }

            sheets.Add(Sheet("Danh_sach_quan_ly_hien_tai",
                [.. Identity, "Cơ sở OPC", "Ngày bắt đầu ARV", "Phác đồ hiện tại", "Tình trạng BHYT", "Ngày hết hạn BHYT"], active));

            var deathRows = DeathRows().ToList();
            if (d.IncludeA6)
            {
                sheets.Add(Sheet("Doi_soat_tu_vong_3_file", DeathHeaders, deathRows.Select(DeathValues)));
                sheets.Add(A6Alerts(deathRows));
            }
            else
            {
                sheets.Add(TwoSourceDeaths(deathRows));
            }

            sheets.Add(Sheet("Lech_trang_thai_OPC_DT",
                [.. Identity, "Trạng thái người nhiễm", "Điều trị HIV INFO", "Điều trị HMED", "XNKĐ HIV INFO", "XNKĐ HMED", "Ngày ARV HIV INFO",
                    "Ngày ARV HMED", "Cảnh báo"],
                d.Comparisons.Where(c => c.Check.StatusFlags.Count > 0).Select(c =>
                {
                    var left = Hiv(c.HivIdx);
                    var right = Hmed(c.HmedIdx);
                    var row = Id(left, right);
                    row.AddRange(
                    [
                        S(c.Check.HivStatus), S(left?.TreatStatus), S(c.Check.HmedStatus), S(left?.DxDate), S(right?.DxDate), S(left?.ArvDate),
                        S(Or(right?.FirstArvDate, right?.ArvDate)), S(string.Join("; ", c.Check.StatusFlags)),
                    ]);
                    return (IReadOnlyList<XlsxCell?>)row;
                })));

            sheets.Add(Sheet("Chua_ghep_duoc", [.. Identity, "Nhóm", "Nguồn hồ sơ", "HIV INFO", "HMED", "Tầng"],
                d.Combined.Where(r => r.Nhom != Both).Select(r =>
                {
                    var row = Id(Hiv(r.HivIdx), Hmed(r.HmedIdx));
                    row.AddRange([S(r.Nhom), S(r.HivIdx != null ? "HIV INFO" : "HMED"), S(r.HivStatus), S(r.HmedStatus), N(r.Tier)]);
                    return (IReadOnlyList<XlsxCell?>)row;
                })));
        }

        /// <summary><c>counts(items, STATES)</c>: chín trạng thái theo thứ tự, trạng thái khác nối sau theo lần gặp đầu.</summary>
        private static List<KeyValuePair<string, int>> Counts(IEnumerable<string> items)
        {
            var keys = new List<string>(HmedStatus.Order);
            var values = HmedStatus.Order.ToDictionary(s => s, _ => 0, StringComparer.Ordinal);
            foreach (var item in items)
            {
                if (!values.TryGetValue(item, out var n))
                {
                    keys.Add(item);
                }

                values[item] = n + 1;
            }

            return [.. keys.Select(k => new KeyValuePair<string, int>(k, values[k]))];
        }

        private static readonly string[] DeathHeaders =
        [
            .. Identity, "Tình huống", "HIV INFO", "HMED", "Sổ A6", "Ngày tử vong HIV INFO", "Ngày tử vong HMED", "Ngày tử vong A6",
            "A6 trừ HIV INFO (ngày)", "A6 trừ HMED (ngày)", "HMED trừ HIV INFO (ngày)", "Trạng thái đề xuất", "Ngày tử vong đề xuất",
            "Nguồn ngày đề xuất", "Nơi tử vong A6", "Nguyên nhân chính A6", "Mã VN (ICD)", "Nhóm HIV INFO đề xuất", "Mã nhóm HIV INFO",
            "Hướng xử lý", "Cảnh báo",
        ];

        private IEnumerable<DeathCase> DeathRows() =>
            d.Deaths.Cases.Where(r => (Hiv(r.HivIdx) is not null || Hmed(r.HmedIdx) is not null) && r.DeathEvidence);

        private IReadOnlyList<XlsxCell?> DeathValues(DeathCase r)
        {
            var row = Id(Hiv(r.HivIdx), Hmed(r.HmedIdx));
            var record = A6(r.A6Idx);
            row.AddRange(
            [
                S(r.Scenario), S(r.HivStatus), S(r.HmedStatus), S(r.A6Status), S(r.HivDate), S(r.HmedDate), S(r.A6Date),
                N(r.CompareDays.HivToA6), N(r.CompareDays.HmedToA6), N(r.CompareDays.HivToHmed), S(r.TargetStatus),
                S(r.StandardDeathDate), S(r.DeathDateSource), S(record?.DeathPlace), S(record?.DeathCause), S(record?.Icd),
                S(r.ProposedCause?.Label), r.ProposedCause is { } c ? (XlsxCell?)XlsxCell.Num(c.Id) : null, S(r.Action), S(string.Join("; ", r.Flags)),
            ]);
            return row;
        }

        private XlsxSheet A6Alerts(List<DeathCase> deathRows)
        {
            var alerts = deathRows
                .Where(r => A6(r.A6Idx) is not null && r.HivStatus == LinkCheck.Alive)
                .Select(r => (Row: r, Record: A6(r.A6Idx)!, Hiv: Hiv(r.HivIdx)))
                .Select(a => (a.Row, a.Record, a.Hiv,
                    Province: Or(a.Record.CurProvince, a.Hiv?.CurProvince), Commune: Or(a.Record.CurCommune, a.Hiv?.CurCommune)))
                .OrderBy(a => a.Province, ViCollation.Instance)
                .ThenBy(a => a.Commune, ViCollation.Instance)
                .ToList();
            return Sheet("Canh_bao_A6_chua_cap_nhat_DT",
                [.. Identity, "Tỉnh", "Xã/phường", "Ngày tử vong", "Nơi tử vong", "Nguyên nhân chính A6", "Mã VN (ICD)", "Nhóm HIV INFO đề xuất",
                    "Đầu mối xã/phường", "Đầu mối CDC", "Cảnh báo"],
                alerts.Select(a =>
                {
                    var row = Id(Hiv(a.Row.HivIdx), Hmed(a.Row.HmedIdx));
                    row.AddRange(
                    [
                        S(a.Province), S(a.Commune), S(a.Row.A6Date), S(a.Record.DeathPlace), S(a.Record.DeathCause), S(a.Record.Icd),
                        S(a.Row.ProposedCause?.Label ?? ""), S(a.Commune.Length > 0 ? "Trạm Y tế " + a.Commune : ""),
                        S(a.Province.Length > 0 ? "CDC " + a.Province : ""), S(string.Join("; ", a.Row.Flags)),
                    ]);
                    return (IReadOnlyList<XlsxCell?>)row;
                }));
        }

        /// <summary>
        /// Tuyến không dùng Sổ A6: trang "Doi_soat_tu_vong_HIV_OPC" dựng lại từ trang đối soát ba nguồn như bộ xử lý nền (đọc bằng
        /// <c>sheet_to_json</c> với ô trống là "", bỏ mười cột A6, sửa hướng xử lý và cảnh báo nhắc Sổ A6).
        /// </summary>
        private XlsxSheet TwoSourceDeaths(List<DeathCase> deathRows)
        {
            var drop = new HashSet<string>(StringComparer.Ordinal)
            {
                "Tình huống", "Sổ A6", "Ngày tử vong A6", "A6 trừ HIV INFO (ngày)", "A6 trừ HMED (ngày)", "Nơi tử vong A6", "Nguyên nhân chính A6",
                "Mã VN (ICD)", "Nhóm HIV INFO đề xuất", "Mã nhóm HIV INFO",
            };
            var keep = Enumerable.Range(0, DeathHeaders.Length).Where(i => !drop.Contains(DeathHeaders[i])).ToList();
            int Col(string h) => Array.IndexOf(DeathHeaders, h);
            var action = Col("Hướng xử lý");
            var flag = Col("Cảnh báo");
            var hivCol = Col("HIV INFO");
            var hmedCol = Col("HMED");
            var diff = Col("HMED trừ HIV INFO (ngày)");
            var hivDate = Col("Ngày tử vong HIV INFO");
            var hmedDate = Col("Ngày tử vong HMED");
            static bool Empty(XlsxCell? c) => c is null || (c.Value.Kind == XlsxCellKind.Text && c.Value.Text!.Length == 0);
            static string Text(XlsxCell? c) => c is { Kind: XlsxCellKind.Text } t ? t.Text! : "";

            var rows = deathRows.Select(r =>
            {
                var values = DeathValues(r);
                return (IReadOnlyList<XlsxCell?>)keep.Select(i =>
                {
                    var value = values[i] ?? XlsxCell.Str("");
                    if (i == action && MentionsA6.IsMatch(Text(value)))
                    {
                        if (Text(values[hivCol]) == "Tử vong" && Text(values[hmedCol]) == "Tử vong")
                        {
                            var gap = values[diff];
                            var hasDiff = (!Empty(gap) && !(gap is { Kind: XlsxCellKind.Number } n && n.Number == 0)) || Empty(values[hivDate]) || Empty(values[hmedDate]);
                            return hasDiff ? XlsxCell.Str("Đối chiếu ngày tử vong giữa HIV INFO và OPC") : XlsxCell.Str("Khớp tử vong giữa HIV INFO và OPC");
                        }

                        return XlsxCell.Str("Đối chiếu thông tin tử vong giữa HIV INFO và OPC");
                    }

                    if (i == flag && Text(value).Length > 0)
                    {
                        return XlsxCell.Str(string.Join("; ", Text(value).Split("; ").Where(part => !MentionsA6.IsMatch(part))));
                    }

                    return (XlsxCell?)value;
                }).ToList();
            });
            return Sheet("Doi_soat_tu_vong_HIV_OPC", [.. keep.Select(i => DeathHeaders[i])], rows);
        }

        // ——— Ca chưa khớp, cảnh báo ———

        private void Warnings(List<XlsxSheet> sheets)
        {
            var cmnd = new List<IReadOnlyList<XlsxCell?>>();
            for (var i = 0; i < d.Patients.Count; i++)
            {
                var p = d.Patients[i];
                var id = HmedText.NormalizeId(p.Id.Length > 0 ? p.Id : p.Cmnd);
                if (!NineDigits.IsMatch(id))
                {
                    continue;
                }

                var row = Id(Hiv(pairByHmed.GetValueOrDefault(i)?.HivIdx), p);
                row.AddRange([S(p.Facility), S(id), S(CmndFlag)]);
                cmnd.Add(row);
            }

            sheets.Add(Sheet("Canh_bao_Doi_CCCD", [.. Identity, "Cơ sở", "CMND", "Cảnh báo"], cmnd));

            foreach (var (permanent, flag, name) in new[]
            {
                (true, LinkCheck.Flags.Permanent, "Lech_Dia_chi_Thuong_tru"),
                (false, LinkCheck.Flags.Current, "Lech_Dia_chi_Hien_tai"),
            })
            {
                sheets.Add(Sheet(name, [.. Identity, "Địa chỉ HIV INFO", "Địa chỉ HMED", "Cảnh báo"],
                    Flagged(flag).Select(c =>
                    {
                        var left = Hiv(c.HivIdx);
                        var right = Hmed(c.HmedIdx);
                        var row = Id(left, right);
                        row.AddRange([S(Address(left, permanent)), S(Address(right, permanent)), S(flag)]);
                        return (IReadOnlyList<XlsxCell?>)row;
                    })));
            }

            sheets.Add(Sheet("Lech_Doi_tuong", [.. Identity, "Nhóm HIV INFO", "Nhóm HMED", "Cảnh báo"],
                Flagged(LinkCheck.Flags.Risk).Select(c =>
                {
                    var left = Hiv(c.HivIdx);
                    var right = Hmed(c.HmedIdx);
                    var row = Id(left, right);
                    row.AddRange(
                    [
                        S(string.Join("; ", HmedStatus.RiskGroups(left?.Risk ?? ""))), S(string.Join("; ", HmedStatus.RiskGroups(right?.Risk ?? ""))),
                        S(LinkCheck.Flags.Risk),
                    ]);
                    return (IReadOnlyList<XlsxCell?>)row;
                })));

            sheets.Add(Sheet("Lech_Ngay_XNKD", [.. Identity, "Ngày XNKĐ HIV INFO", "Ngày XNKĐ HMED", "HMED trừ HIV INFO (ngày)", "Cảnh báo"],
                Flagged(LinkCheck.Flags.DxDate).Select(c =>
                {
                    var left = Hiv(c.HivIdx);
                    var right = Hmed(c.HmedIdx);
                    var row = Id(left, right);
                    row.AddRange([S(left?.DxDate), S(HmedText.NormalizeDate(right?.DxDate)), N(c.Check.DxDateDeltaDays), S(LinkCheck.Flags.DxDate)]);
                    return (IReadOnlyList<XlsxCell?>)row;
                })));
        }

        private IEnumerable<LinkComparison> Flagged(string flag) => d.Comparisons.Where(c => c.Check.Flags.Contains(flag));

        private static string Address(HivLinkRecord? r, bool permanent) => r is null ? "" : Join(
            permanent ? [r.PermAddress, r.PermCommune, r.PermProvince] : [r.CurAddress, r.CurCommune, r.CurProvince]);

        private static string Address(HmedPatient? p, bool permanent) => p is null ? "" : Join(
            permanent ? [p.PermAddress, p.PermCommune, p.PermProvince] : [p.CurAddress, p.CurCommune, p.CurProvince]);

        private static string Join(string[] parts) => string.Join(", ", parts.Where(x => x.Length > 0));

        // ——— Bộ dữ liệu chung ———

        private XlsxSheet CombinedSheet() => Sheet("Bo_du_lieu_chung",
            [
                .. Identity, "STT", "Nhóm", "Phân nhóm", "Tầng ghép", "HIV INFO", "Trạng thái HMED", "Chuyển đến", "Địa bàn", "Nhóm tuổi",
                "Tỉnh thường trú", "Xã thường trú", "Tỉnh hiện tại", "Xã hiện tại", "Ngày bắt đầu ARV", "Cơ sở", "Phác đồ", "TLVR gần nhất",
                "Ngày khám gần nhất", "Ngày hẹn gần nhất",
            ],
            d.Combined.Select(r =>
            {
                var row = Id(Hiv(r.HivIdx), Hmed(r.HmedIdx));
                row.AddRange(
                [
                    XlsxCell.Num(r.Id), S(r.Nhom), S(r.SubGroup), N(r.Tier), S(r.HivStatus), S(r.HmedStatus), S(r.TransferredIn ? "Có" : ""),
                    S(r.Jurisdiction), S(r.AgeGroup), S(r.PermProvince), S(r.PermCommune), S(r.CurProvince), S(r.CurCommune), S(r.ArvDate),
                    S(r.Facility), S(r.Regimen), S(r.ViralLoad), S(r.LastVisitDate), S(r.NextVisitDate),
                ]);
                return (IReadOnlyList<XlsxCell?>)row;
            }));
    }
}
