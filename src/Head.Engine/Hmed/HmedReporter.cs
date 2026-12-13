using System.Globalization;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using static Head.Engine.Hmed.HmedStatus;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Hmed;

/// <summary>
/// Phần tính của tab Phân tích HMED trong HEAD 1.0 (<c>legacy/src/modules/hmed/hmed.js</c>): <c>prepareRecords</c> (chuẩn bị
/// bản ghi tại ngày chốt), <c>filterRecords</c> (8 bộ lọc), <c>computeReport</c> (chỉ số, cơ sở, xu hướng, tháp tuổi, nhóm
/// đối tượng, giữ chân 6/12/24 tháng, quá hẹn, tải lượng virus, lao, địa bàn, chất lượng) và <c>buildInsights</c>.
/// </summary>
public static class HmedReporter
{
    private const string UnknownYear = "Không rõ năm";

    private static readonly CompareInfo Vi = CultureInfo.GetCultureInfo("vi-VN").CompareInfo;
    private static readonly Regex Dashes = JsRegex.Create("[-–—]");
    private static readonly Regex AdminPrefix = JsRegex.Create(
        @"^(?:thanh pho|thi tran|thi xa|khu pho|dac khu|tinh|huyen|quan|phuong|xa|ap|thon|tp|tx|tt|q|p|x)(?:[\s.:,-]+|(?=\d))");
    private static readonly Regex Punctuation = JsRegex.Create("[.,:]+");
    private static readonly Regex Spaces = JsRegex.Create(@"\s+");
    private static readonly Regex ProvincePrefix = JsRegex.Create(@"^(?:Thành phố|Tỉnh|TP\.?)\s+", ignoreCase: true);
    private static readonly Regex LostReasonText = JsRegex.Create("bo tri|mat dau");
    private static readonly Regex IsoDate = JsRegex.Create(@"^\d{4}-\d{2}-\d{2}$");
    private static readonly Regex QuarterKey = JsRegex.Create("^(\\d{4})-?Q?([1-4])$", ignoreCase: true);

    /// <summary>63 tỉnh cũ sang 34 tỉnh sau sáp nhập 2025 (khóa đã chuẩn hóa).</summary>
    public static readonly IReadOnlyDictionary<string, string> OldToNewProvince = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["ha noi"] = "ha noi", ["cao bang"] = "cao bang", ["tuyen quang"] = "tuyen quang", ["ha giang"] = "tuyen quang",
        ["dien bien"] = "dien bien", ["lai chau"] = "lai chau", ["son la"] = "son la", ["lao cai"] = "lao cai", ["yen bai"] = "lao cai",
        ["thai nguyen"] = "thai nguyen", ["bac kan"] = "thai nguyen", ["lang son"] = "lang son", ["quang ninh"] = "quang ninh",
        ["bac ninh"] = "bac ninh", ["bac giang"] = "bac ninh", ["phu tho"] = "phu tho", ["vinh phuc"] = "phu tho", ["hoa binh"] = "phu tho",
        ["hai phong"] = "hai phong", ["hai duong"] = "hai phong", ["hung yen"] = "hung yen", ["thai binh"] = "hung yen",
        ["ninh binh"] = "ninh binh", ["ha nam"] = "ninh binh", ["nam dinh"] = "ninh binh", ["thanh hoa"] = "thanh hoa",
        ["nghe an"] = "nghe an", ["ha tinh"] = "ha tinh", ["quang tri"] = "quang tri", ["quang binh"] = "quang tri", ["hue"] = "hue",
        ["thua thien hue"] = "hue", ["da nang"] = "da nang", ["quang nam"] = "da nang", ["quang ngai"] = "quang ngai",
        ["kon tum"] = "quang ngai", ["gia lai"] = "gia lai", ["binh dinh"] = "gia lai", ["khanh hoa"] = "khanh hoa",
        ["ninh thuan"] = "khanh hoa", ["dak lak"] = "dak lak", ["phu yen"] = "dak lak", ["lam dong"] = "lam dong",
        ["binh thuan"] = "lam dong", ["dak nong"] = "lam dong", ["dong nai"] = "dong nai", ["binh phuoc"] = "dong nai",
        ["ho chi minh"] = "ho chi minh", ["binh duong"] = "ho chi minh", ["ba ria vung tau"] = "ho chi minh",
        ["ba ria - vung tau"] = "ho chi minh", ["tay ninh"] = "tay ninh", ["long an"] = "tay ninh", ["dong thap"] = "dong thap",
        ["tien giang"] = "dong thap", ["vinh long"] = "vinh long", ["ben tre"] = "vinh long", ["tra vinh"] = "vinh long",
        ["an giang"] = "an giang", ["kien giang"] = "an giang", ["can tho"] = "can tho", ["soc trang"] = "can tho",
        ["hau giang"] = "can tho", ["ca mau"] = "ca mau", ["bac lieu"] = "ca mau",
    };

    /// <summary>Tên hiển thị của 34 tỉnh mới.</summary>
    public static readonly IReadOnlyDictionary<string, string> NewProvinceLabels = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["ha noi"] = "Hà Nội", ["cao bang"] = "Cao Bằng", ["tuyen quang"] = "Tuyên Quang", ["dien bien"] = "Điện Biên",
        ["lai chau"] = "Lai Châu", ["son la"] = "Sơn La", ["lao cai"] = "Lào Cai", ["thai nguyen"] = "Thái Nguyên",
        ["lang son"] = "Lạng Sơn", ["quang ninh"] = "Quảng Ninh", ["bac ninh"] = "Bắc Ninh", ["phu tho"] = "Phú Thọ",
        ["hai phong"] = "Hải Phòng", ["hung yen"] = "Hưng Yên", ["ninh binh"] = "Ninh Bình", ["thanh hoa"] = "Thanh Hóa",
        ["nghe an"] = "Nghệ An", ["ha tinh"] = "Hà Tĩnh", ["quang tri"] = "Quảng Trị", ["hue"] = "Huế", ["da nang"] = "Đà Nẵng",
        ["quang ngai"] = "Quảng Ngãi", ["gia lai"] = "Gia Lai", ["khanh hoa"] = "Khánh Hòa", ["dak lak"] = "Đắk Lắk",
        ["lam dong"] = "Lâm Đồng", ["dong nai"] = "Đồng Nai", ["ho chi minh"] = "TP. Hồ Chí Minh", ["tay ninh"] = "Tây Ninh",
        ["dong thap"] = "Đồng Tháp", ["vinh long"] = "Vĩnh Long", ["an giang"] = "An Giang", ["can tho"] = "Cần Thơ", ["ca mau"] = "Cà Mau",
    };

    /// <summary><c>normAdmin</c>: tên địa danh bỏ dấu, bỏ tiền tố hành chính ("Tỉnh", "Xã", "P.", …) và dấu câu.</summary>
    public static string NormAdmin(string? value)
    {
        if (IsUnknown(value))
        {
            return "";
        }

        var s = Dashes.Replace(Fold(value), " ");
        while (AdminPrefix.IsMatch(s))
        {
            s = AdminPrefix.Replace(s, "", 1);
        }

        return JsString.Trim(Spaces.Replace(Punctuation.Replace(s, " "), " "));
    }

    /// <summary><c>toNewProvinceKey</c>: khóa tỉnh sau sáp nhập (tỉnh không có trong bảng giữ nguyên khóa).</summary>
    public static string ToNewProvinceKey(string? raw)
    {
        var k = NormAdmin(raw);
        return k.Length == 0 ? "" : OldToNewProvince.GetValueOrDefault(k, k);
    }

    /// <summary><c>stripProvPrefix</c>: bỏ "Thành phố", "Tỉnh", "TP." ở đầu tên tỉnh.</summary>
    internal static string StripProvincePrefix(string name) => JsString.Trim(ProvincePrefix.Replace(Clean(name), "", 1));

    /// <summary><c>cmpVi</c>: <c>localeCompare(…, "vi", { numeric: true, sensitivity: "base" })</c>.</summary>
    internal static int CompareVi(string? a, string? b) =>
        Math.Sign(Vi.Compare(a ?? "", b ?? "", CompareOptions.IgnoreCase | CompareOptions.IgnoreNonSpace | CompareOptions.NumericOrdering));

    /// <summary><c>normSex</c>.</summary>
    private static string NormSex(string sex) => CountrySex(sex) is { Length: > 0 } s ? s : Unknown;

    /// <summary>
    /// <c>prepareRecords(patients, cutoffDate)</c>. Danh sách là bệnh nhân đã gửi qua <c>postMessage</c> (không còn
    /// <c>maxVisitDate</c>), nên ngày dữ liệu là ngày khám mới nhất của danh sách. Không có ngày chốt và không có lần khám
    /// nào thì lấy <paramref name="today"/>.
    /// </summary>
    public static HmedPrepared Prepare(IReadOnlyList<HmedPatient> patients, string? cutoffDate, DateOnly today)
    {
        var cutoff = NormalizeDate(cutoffDate);
        if (cutoff.Length == 0)
        {
            cutoff = DefaultCutoff(patients);
        }

        if (cutoff.Length == 0)
        {
            cutoff = FormatDate(today.Year, today.Month, today.Day);
        }

        var start12m = MonthAnniversaryUtc(cutoff, -12);
        var dataCutoff = DefaultCutoff(patients);
        if (dataCutoff.Length == 0)
        {
            dataCutoff = cutoff;
        }

        var items = new List<HmedRecord>();
        var opcCounts = new Dictionary<string, int>(StringComparer.Ordinal);
        var opcOrder = new List<string>();
        foreach (var p in patients)
        {
            var episode = EpisodeAtCutoff(p, cutoff);
            if (episode.StartsAfterCutoff)
            {
                continue;
            }

            var baseStatus = Classify(p, cutoff, dataCutoff);
            var transIn = IsTransferredIn(episode.PatientType);
            var status6 = baseStatus == Active && transIn ? TransferredIn : baseStatus;
            var endReasonFold = Gt(episode.EndDate, cutoff) ? "" : Fold(episode.EndReason);
            var isLostReason = baseStatus == Lost && LostReasonText.IsMatch(endReasonFold);
            var risks = RiskGroups(p.Risk);
            var facility = Clean(p.Facility) is { Length: > 0 } f ? f : "Không rõ cơ sở";
            var opcProvNew = ToNewProvinceKey(p.Province);
            if (opcProvNew.Length > 0)
            {
                if (!opcCounts.ContainsKey(opcProvNew))
                {
                    opcOrder.Add(opcProvNew);
                }

                opcCounts[opcProvNew] = opcCounts.GetValueOrDefault(opcProvNew) + 1;
            }

            var permProvRaw = Clean(p.PermProvince);
            var permProvNorm = NormAdmin(permProvRaw);
            var permProvDisplay = permProvRaw.Length > 0 ? permProvRaw : Unknown;
            var permCommRaw = Clean(p.PermCommune);
            var permCommNorm = NormAdmin(permCommRaw);
            var permCommDisplay = permCommRaw.Length > 0 ? permCommRaw : Unknown;
            var startDate = NormalizeDate(p.FirstArvDate) is { Length: > 0 } s ? s : NormalizeDate(p.ArvDate);
            var hasEpisode = baseStatus != NoEpisode;
            var terminal = baseStatus is Dead or TransferredOut or Stopped or ArvUnknown || isLostReason;
            string? overdue = null;
            if (hasEpisode && !terminal)
            {
                var appt = NormalizeDate(episode.NextVisitDate);
                var visit = NormalizeDate(episode.LastVisitDate);
                if (appt.Length == 0)
                {
                    overdue = "noAppt";
                }
                else if (visit.Length > 0 && Gt(visit, appt))
                {
                    overdue = "onTime";
                }
                else
                {
                    var diff = DaysBetween(appt, cutoff);
                    overdue = diff is null || diff <= 0 ? "onTime" : diff <= 30 ? "le30" : diff <= 90 ? "d31_90" : "gt90";
                }
            }

            var ltbiTreated = p.LtbiTreated == true;
            var ltbiCompleted = p.LtbiCompleted == true;
            items.Add(new HmedRecord
            {
                Raw = p,
                Idx = p.Idx,
                Uuid = p.Uuid,
                DuplicateUuid = p.DuplicateUuid,
                HasEpisode = hasEpisode,
                BaseStatus = baseStatus,
                Status6 = status6,
                TransIn = transIn,
                IsManaged = status6 is Active or TransferredIn,
                IsLostReason = isLostReason,
                IsLostOverdue = baseStatus == Lost && !isLostReason,
                Sex = NormSex(p.Sex),
                AgeBand = AgeBand(p.BirthYear, cutoff),
                Risks = risks.Count > 0 ? risks : [Unknown],
                HasRisk = !IsUnknown(p.Risk),
                Facility = facility,
                OpcProvNew = opcProvNew,
                PermProvDisplay = permProvDisplay,
                PermProvNorm = permProvNorm,
                PermProvNew = ToNewProvinceKey(permProvRaw),
                PermCommDisplay = permCommDisplay,
                PermCommNorm = permCommNorm,
                CommuneKey = permProvDisplay + "|" + permCommDisplay,
                StartDate = startDate,
                IsNewType = HmedAnalyzer.IsNewPatient(p),
                OverdueBucket = overdue,
                Vl = VlInfo(p, cutoff, start12m),
                TbScreened = p.TbScreened,
                TbTreated = p.TbTreated,
                LtbiScreened = ltbiTreated || ltbiCompleted,
                LtbiTreated = ltbiTreated,
                LtbiCompleted = ltbiCompleted,
                IdCheck = p.IdCheck,
                MissingBirthYear = p.BirthYear is null or 0,
                MissingPermanentAddress = permProvNorm.Length == 0 || permCommNorm.Length == 0,
                MissingCurrentAddress = NormAdmin(p.CurProvince).Length == 0 || NormAdmin(p.CurCommune).Length == 0,
                AppointmentBeforeVisit = p.LastVisitDate.Length > 0 && p.NextVisitDate.Length > 0 && Lt(p.NextVisitDate, p.LastVisitDate),
                EndDateNoReason = p.EndDate.Length > 0 && Clean(p.EndReason).Length == 0,
                MissingVisitOrAppointment = hasEpisode && (episode.LastVisitDate.Length == 0 || episode.NextVisitDate.Length == 0),
                ArvBeforeDiagnosis = startDate.Length > 0 && p.DxDate.Length > 0 && Lt(startDate, p.DxDate),
                EpisodeEndBeforeStart = p.ArvDate.Length > 0 && p.EndDate.Length > 0 && Lt(p.EndDate, p.ArvDate),
            });
        }

        // [...opcNewCounts.entries()].sort((a, b) => b[1] - a[1]): sắp ổn định theo số giảm dần.
        var opcProvs = opcOrder.Select(k => new KeyValuePair<string, int>(k, opcCounts[k])).ToList();
        JsArray.Sort(opcProvs, (a, b) => b.Value - a.Value);
        return new HmedPrepared
        {
            Cutoff = cutoff,
            Start12m = start12m,
            Items = items,
            LocalProvKey = opcProvs.Count == 1 ? opcProvs[0].Key : "",
            OpcProvs = opcProvs,
        };
    }

    // parseVlInfo(p, cutoff, start12m)
    private static HmedVlInfo VlInfo(HmedPatient p, string cutoff, string start12m)
    {
        var lab = LatestViralLoadAtCutoff(p, cutoff);
        var reading = ReadViralLoad(lab, detailFirst: true);
        var date = lab?.Date ?? "";
        return new HmedVlInfo
        {
            HasTest = reading.HasTest,
            In12m = reading.HasTest && date.Length > 0 && start12m.Length > 0 && cutoff.Length > 0 && Ge(date, start12m) && Le(date, cutoff),
            Undetected = reading.Undetected,
            Suppressed = reading.Suppressed,
            Measurable = reading.Measurable,
            Date = date,
            Year = date.Length > 0 ? JsString.Slice(date, 0, 4) : reading.HasTest ? UnknownYear : "",
        };
    }

    /// <summary><c>monthAnniversary</c> của hmed.js (năm ngoài 1900–9999 thì rỗng).</summary>
    private static string MonthAnniversaryUtc(string date, int months)
    {
        var parts = date.Split('-');
        var total = ((int)JsString.ToNumber(parts[0]) * 12) + ((int)JsString.ToNumber(parts[1]) - 1) + months;
        var y = (int)Math.Floor(total / 12.0);
        var m = total - (y * 12) + 1;
        if (y < 1900 || y > 9999)
        {
            return "";
        }

        return FormatDate(y, m, Math.Min((int)JsString.ToNumber(parts[2]), DateTime.DaysInMonth(y, m)));
    }

    /// <summary><c>filterRecords</c>.</summary>
    public static List<HmedRecord> Filter(HmedPrepared prepared, HmedFilters filters)
    {
        var hasDateFilter = filters.ArvFrom.Length > 0 || filters.ArvTo.Length > 0;
        var output = new List<HmedRecord>();
        foreach (var r in prepared.Items)
        {
            if ((filters.Facilities is { } f && !f.Contains(r.Facility)) ||
                (filters.Provinces is { } pr && !pr.Contains(r.PermProvDisplay)) ||
                (filters.Communes is { } c && !c.Contains(r.CommuneKey)) ||
                (filters.Sexes is { } sx && !sx.Contains(r.Sex)) ||
                (filters.Ages is { } a && !a.Contains(r.AgeBand)) ||
                (filters.Risks is { } rk && !r.Risks.Any(rk.Contains)))
            {
                continue;
            }

            if (hasDateFilter && (r.StartDate.Length == 0 ||
                (filters.ArvFrom.Length > 0 && Lt(r.StartDate, filters.ArvFrom)) ||
                (filters.ArvTo.Length > 0 && Gt(r.StartDate, filters.ArvTo))))
            {
                continue;
            }

            output.Add(r);
        }

        return output;
    }

    // evalRetentionForMonths(records, cutoff, months)
    private static (HmedRetention Overall, Dictionary<string, HmedRetention> ByCohort) Retention(List<HmedRecord> records, string cutoff, int months)
    {
        var overall = new HmedRetention();
        var byCohort = new Dictionary<string, HmedRetention>(StringComparer.Ordinal);
        foreach (var r in records)
        {
            var p = r.Raw;
            if (!r.IsNewType || p.FirstArvDate.Length == 0 || cutoff.Length == 0)
            {
                continue;
            }

            var milestone = MonthAnniversaryUtc(p.FirstArvDate, months);
            if (milestone.Length == 0 || Gt(milestone, cutoff))
            {
                continue;
            }

            var cohort = JsString.Slice(p.FirstArvDate, 0, 4);
            if (!byCohort.TryGetValue(cohort, out var bucket))
            {
                bucket = new HmedRetention();
                byCohort[cohort] = bucket;
            }

            overall.Eligible++;
            bucket.Eligible++;
            switch (HmedAnalyzer.Outcome(p, milestone, cutoff))
            {
                case 1:
                    overall.Retained++;
                    bucket.Retained++;
                    break;
                case -1:
                    overall.Discontinued++;
                    bucket.Discontinued++;
                    break;
                default:
                    overall.Unknown++;
                    bucket.Unknown++;
                    break;
            }
        }

        overall.Finish();
        foreach (var b in byCohort.Values)
        {
            b.Finish();
        }

        return (overall, byCohort);
    }

    /// <summary><c>computeReport(prepared, filters)</c>, kèm nhận định.</summary>
    public static HmedReport Compute(HmedPrepared prepared, HmedFilters filters)
    {
        var cutoff = prepared.Cutoff;
        var filtered = Filter(prepared, filters);
        var total = filtered.Count;
        var hasCustomRange = filters.ArvFrom.Length > 0 || filters.ArvTo.Length > 0;
        var periodFrom = hasCustomRange ? filters.ArvFrom : prepared.Start12m;
        var periodTo = hasCustomRange ? (filters.ArvTo.Length > 0 ? filters.ArvTo : cutoff) : cutoff;
        var newPeriodLabel = hasCustomRange
            ? $"{(periodFrom.Length > 0 ? FormatIsoVi(periodFrom) : "Đầu kỳ")} – {(periodTo.Length > 0 ? FormatIsoVi(periodTo) : "Hiện tại")}"
            : $"12 tháng đến {FormatIsoVi(cutoff)}";

        var status6 = Order.ToDictionary(s => s, _ => 0, StringComparer.Ordinal);
        var facilities = new Dictionary<string, HmedFacilityRow>(StringComparer.Ordinal);
        var facilityOrder = new List<HmedFacilityRow>();
        var quarterNew = new Dictionary<string, int>(StringComparer.Ordinal);
        var quarterAll = new Dictionary<string, int>(StringComparer.Ordinal);
        var yearNew = new Dictionary<string, int>(StringComparer.Ordinal);
        var yearAll = new Dictionary<string, int>(StringComparer.Ordinal);
        var pyramid = new HmedPyramid();
        var riskCounts = RiskAliases.ToDictionary(r => r.Label, _ => 0, StringComparer.Ordinal);
        var riskOrder = RiskAliases.Select(r => r.Label).ToList();
        var overdue = new HmedOverdue();
        var vlYears = new Dictionary<string, HmedVlYear>(StringComparer.Ordinal);
        var vlYearOrder = new List<HmedVlYear>();
        var provinces = new Dictionary<string, HmedProvinceRow>(StringComparer.Ordinal);
        var provinceOrder = new List<HmedProvinceRow>();
        var communes = new Dictionary<string, HmedCommuneRow>(StringComparer.Ordinal);
        var communeOrder = new List<HmedCommuneRow>();
        var uuids = new HashSet<string>(StringComparer.Ordinal);
        var kpi = new HmedReportKpi { Total = total, NewPeriodLabel = newPeriodLabel };
        int withEpisode = 0, tbScreened = 0, tbTreated = 0, ltbiScreened = 0, ltbiTreated = 0, ltbiCompleted = 0;
        int inProvince = 0, outProvince = 0, unknownProvince = 0;
        var localSet = prepared.OpcProvs.Select(kv => kv.Key).ToList();
        var quality = new HmedReportQuality { Total = total };

        static void Add(Dictionary<string, int> map, string key) => map[key] = map.GetValueOrDefault(key) + 1;

        foreach (var r in filtered)
        {
            if (r.Uuid.Length > 0)
            {
                uuids.Add(r.Uuid);
            }

            withEpisode += r.HasEpisode ? 1 : 0;
            status6[r.Status6] = status6.GetValueOrDefault(r.Status6) + 1;
            kpi.TransferredInAll += r.TransIn ? 1 : 0;
            kpi.LostByReason += r.IsLostReason ? 1 : 0;
            kpi.LostByOverdue += r.IsLostOverdue ? 1 : 0;

            if (!facilities.TryGetValue(r.Facility, out var fac))
            {
                fac = new HmedFacilityRow { Facility = r.Facility, Statuses = Order.ToDictionary(s => s, _ => 0, StringComparer.Ordinal) };
                facilities[r.Facility] = fac;
                facilityOrder.Add(fac);
            }

            fac.Total++;
            fac.Statuses[r.Status6] = fac.Statuses.GetValueOrDefault(r.Status6) + 1;

            if (r.StartDate.Length > 0 && (cutoff.Length == 0 || Le(r.StartDate, cutoff)))
            {
                var y = JsString.Slice(r.StartDate, 0, 4);
                var q = HmedAnalyzer.QuarterOf(r.StartDate);
                Add(yearAll, y);
                Add(quarterAll, q);
                if (r.IsNewType)
                {
                    Add(yearNew, y);
                    Add(quarterNew, q);
                    if ((periodFrom.Length == 0 || Ge(r.StartDate, periodFrom)) && (periodTo.Length == 0 || Le(r.StartDate, periodTo)))
                    {
                        kpi.NewInPeriod++;
                    }
                }
            }

            foreach (var rk in r.Risks)
            {
                if (!riskCounts.ContainsKey(rk))
                {
                    riskOrder.Add(rk);
                }

                Add(riskCounts, rk);
            }

            switch (r.OverdueBucket)
            {
                case "le30": overdue.Le30++; break;
                case "d31_90": overdue.D31To90++; break;
                case "gt90": overdue.Gt90++; break;
                case "onTime": overdue.OnTime++; break;
                case "noAppt": overdue.NoAppt++; break;
            }

            if (r.Vl.HasTest)
            {
                var vy = r.Vl.Year.Length > 0 ? r.Vl.Year : UnknownYear;
                if (!vlYears.TryGetValue(vy, out var vo))
                {
                    vo = new HmedVlYear { Year = vy };
                    vlYears[vy] = vo;
                    vlYearOrder.Add(vo);
                }

                vo.Tested++;
                vo.Interpretable += r.Vl.Measurable ? 1 : 0;
                vo.Suppressed += r.Vl.Suppressed ? 1 : 0;
                vo.Undetected += r.Vl.Undetected ? 1 : 0;
            }

            tbScreened += r.TbScreened ? 1 : 0;
            tbTreated += r.TbTreated ? 1 : 0;
            ltbiScreened += r.LtbiScreened ? 1 : 0;
            ltbiTreated += r.LtbiTreated ? 1 : 0;
            ltbiCompleted += r.LtbiCompleted ? 1 : 0;

            if (r.IsManaged)
            {
                kpi.Managed++;
                var band = Array.IndexOf(AgeBands, r.AgeBand);
                if (band < 0)
                {
                    pyramid.UnknownAge++;
                }
                else if (r.Sex == "Nam")
                {
                    pyramid.Male[band]++;
                }
                else if (r.Sex == "Nữ")
                {
                    pyramid.Female[band]++;
                }
                else
                {
                    pyramid.UnknownSex++;
                }

                if (r.Vl.HasTest)
                {
                    kpi.VlAnyManagedCount++;
                    kpi.VlUndatedManagedCount += r.Vl.Date.Length == 0 ? 1 : 0;
                    if (r.Vl.In12m)
                    {
                        kpi.Vl12mCount++;
                        kpi.Vl12mInterpretableCount += r.Vl.Measurable ? 1 : 0;
                        kpi.Vl12mSuppressedCount += r.Vl.Suppressed ? 1 : 0;
                    }

                    kpi.VlInterpretableCount += r.Vl.Measurable ? 1 : 0;
                    kpi.VlSuppressedCount += r.Vl.Suppressed ? 1 : 0;
                    kpi.VlUndetectedCount += r.Vl.Undetected ? 1 : 0;
                }

                var pNew = r.PermProvNew;
                if (pNew.Length == 0)
                {
                    unknownProvince++;
                }
                else if (localSet.Count > 0)
                {
                    if (localSet.Contains(pNew))
                    {
                        inProvince++;
                    }
                    else
                    {
                        outProvince++;
                    }
                }
                else
                {
                    unknownProvince++;
                }

                var pKey = pNew.Length > 0 ? pNew : "__unknown__";
                var pLabel = pNew.Length > 0 ? NewProvinceLabels.GetValueOrDefault(pNew) ?? StripProvincePrefix(r.PermProvDisplay) : Unknown;
                if (!provinces.TryGetValue(pKey, out var po))
                {
                    po = new HmedProvinceRow { NormKey = pNew, Province = pLabel, IsLocal = pNew.Length > 0 && localSet.Contains(pNew) };
                    provinces[pKey] = po;
                    provinceOrder.Add(po);
                }

                po.Count++;
                if (pNew.Length > 0 && r.PermCommNorm.Length > 0)
                {
                    var ck = pNew + "|" + r.PermCommNorm;
                    if (!communes.TryGetValue(ck, out var co))
                    {
                        co = new HmedCommuneRow
                        {
                            ProvinceNew = pNew,
                            ProvinceLabel = pLabel,
                            CommuneNorm = r.PermCommNorm,
                            CommuneLabel = r.PermCommDisplay,
                        };
                        communes[ck] = co;
                        communeOrder.Add(co);
                    }

                    co.Count++;
                }
            }

            quality.MissingBirthYear += r.MissingBirthYear ? 1 : 0;
            quality.MissingPermanentAddress += r.MissingPermanentAddress ? 1 : 0;
            quality.MissingCurrentAddress += r.MissingCurrentAddress ? 1 : 0;
            quality.MissingRisk += r.HasRisk ? 0 : 1;
            quality.AppointmentBeforeVisit += r.AppointmentBeforeVisit ? 1 : 0;
            quality.EndDateNoReason += r.EndDateNoReason ? 1 : 0;
            quality.DuplicateUuidRows += r.DuplicateUuid ? 1 : 0;
            quality.MissingVisitOrAppointment += r.MissingVisitOrAppointment ? 1 : 0;
            quality.ArvBeforeDiagnosis += r.ArvBeforeDiagnosis ? 1 : 0;
            quality.EpisodeEndBeforeStart += r.EpisodeEndBeforeStart ? 1 : 0;
            var idc = r.IdCheck;
            switch (idc.Kind)
            {
                case "EMPTY":
                    quality.MissingId++;
                    break;
                case "CMND9":
                    quality.Cmnd9++;
                    break;
                case "CCCD12":
                    quality.Cccd12++;
                    quality.CccdErrors += idc.Flags.Count > 0 ? 1 : 0;
                    break;
                case "INVALID":
                    quality.InvalidFormat++;
                    break;
            }

            foreach (var fl in idc.Flags)
            {
                Add(quality.IdFlags, fl);
            }
        }

        quality.CccdInvalidTotal = quality.CccdErrors + quality.InvalidFormat;
        overdue.TotalOverdue = overdue.Le30 + overdue.D31To90 + overdue.Gt90;

        var qKeys = JsArray.SortedStrings(quarterNew.Keys.Concat(quarterAll.Keys).Distinct(StringComparer.Ordinal).ToList());
        var yKeys = JsArray.SortedStrings(yearNew.Keys.Concat(yearAll.Keys).Distinct(StringComparer.Ordinal).ToList());
        var trend = new HmedTrend
        {
            ByQuarter = qKeys.Select(k => new HmedQuarterPoint
            {
                Key = k, Label = FormatQuarterVi(k), NewCount = quarterNew.GetValueOrDefault(k), AllCount = quarterAll.GetValueOrDefault(k),
            }).ToList(),
            ByYear = yKeys.Select(k => new HmedYearPoint { Label = k, NewCount = yearNew.GetValueOrDefault(k), AllCount = yearAll.GetValueOrDefault(k) }).ToList(),
        };

        JsArray.Sort(facilityOrder, (a, b) => a.Total != b.Total ? b.Total - a.Total : CompareVi(a.Facility, b.Facility));

        var riskList = riskOrder.Where(l => riskCounts[l] > 0).Select(l => (Label: l, Count: riskCounts[l])).ToList();
        JsArray.Sort(riskList, (a, b) =>
            a.Label == Unknown ? 1 : b.Label == Unknown ? -1 : a.Count != b.Count ? b.Count - a.Count : CompareVi(a.Label, b.Label));

        var r6 = Retention(filtered, cutoff, 6);
        var r12 = Retention(filtered, cutoff, 12);
        var r24 = Retention(filtered, cutoff, 24);
        var cohortYears = JsArray.SortedStrings(r6.ByCohort.Keys.Concat(r12.ByCohort.Keys).Concat(r24.ByCohort.Keys).Distinct(StringComparer.Ordinal).ToList());
        HmedRetention Bucket(Dictionary<string, HmedRetention> map, string cohort) => map.GetValueOrDefault(cohort) ?? new HmedRetention();

        JsArray.Sort(vlYearOrder, (a, b) =>
            a.Year == UnknownYear ? 1 : b.Year == UnknownYear ? -1 : JsCollator.Compare(a.Year, b.Year));
        foreach (var v in vlYearOrder)
        {
            v.SupPct = v.Interpretable != 0 ? (double)v.Suppressed / v.Interpretable : null;
        }

        JsArray.Sort(provinceOrder, (a, b) =>
            a.NormKey.Length == 0 ? 1 : b.NormKey.Length == 0 ? -1 : a.Count != b.Count ? b.Count - a.Count : CompareVi(a.Province, b.Province));
        JsArray.Sort(communeOrder, (a, b) => a.Count != b.Count ? b.Count - a.Count : CompareVi(a.CommuneLabel, b.CommuneLabel));

        var localLabel = localSet.Count == 1
            ? NewProvinceLabels.GetValueOrDefault(localSet[0]) ?? localSet[0]
            : localSet.Count > 1
                ? string.Join(", ", localSet.Select(k => NewProvinceLabels.GetValueOrDefault(k) ?? k))
                : Unknown;

        var managed = kpi.Managed;
        kpi.UniqueUuids = uuids.Count;
        kpi.Active = status6[Active];
        kpi.TransferredIn = status6[TransferredIn];
        kpi.TransferredOut = status6[TransferredOut];
        kpi.Lost = status6[Lost];
        kpi.MissingVisit = status6[MissingVisit];
        kpi.Deaths = status6[Dead];
        kpi.NoEpisode = status6[NoEpisode];
        kpi.ArvUnknown = status6[ArvUnknown];
        kpi.Stopped = status6[Stopped];
        kpi.Vl12mPct = managed != 0 ? (double)kpi.Vl12mCount / managed : null;
        kpi.VlSuppressedPct = kpi.VlInterpretableCount != 0 ? (double)kpi.VlSuppressedCount / kpi.VlInterpretableCount : null;
        pyramid.TotalManaged = managed;

        var report = new HmedReport
        {
            CutoffDate = cutoff,
            Kpi = kpi,
            Status6 = status6,
            ByFacility = facilityOrder,
            Trend = trend,
            Pyramid = pyramid,
            Risk = riskList.Select(x => new HmedRiskRow { Label = x.Label, Count = x.Count, Pct = total != 0 ? (double)x.Count / total : 0 }).ToList(),
            Retention = new HmedRetentionReport
            {
                Overall = new HmedRetentionSet { M6 = r6.Overall, M12 = r12.Overall, M24 = r24.Overall },
                ByCohort = cohortYears.Select(c => new HmedCohortRow
                {
                    Cohort = c, M6 = Bucket(r6.ByCohort, c), M12 = Bucket(r12.ByCohort, c), M24 = Bucket(r24.ByCohort, c),
                }).ToList(),
            },
            Overdue = overdue,
            VlByYear = vlYearOrder,
            Tb = new HmedTbReport
            {
                WithEpisode = withEpisode,
                Managed = managed,
                Screened = tbScreened,
                Treated = tbTreated,
                ScreenedPct = withEpisode != 0 ? (double)tbScreened / withEpisode : null,
                TreatedPct = withEpisode != 0 ? (double)tbTreated / withEpisode : null,
            },
            Ltbi = new HmedLtbiReport
            {
                HasData = ltbiScreened > 0 || ltbiTreated > 0 || ltbiCompleted > 0,
                Eligible = Math.Max(0, managed - tbTreated),
                Screened = ltbiScreened,
                Treated = ltbiTreated,
                Completed = ltbiCompleted,
            },
            Jurisdiction = new HmedJurisdiction
            {
                LocalProvinceLabel = localLabel,
                InProvince = inProvince,
                OutProvince = outProvince,
                UnknownProvince = unknownProvince,
                ByProvince = provinceOrder,
                ByCommune = communeOrder,
            },
            Quality = quality,
        };
        report.Insights = HmedInsights.Build(report);
        return report;
    }

    /// <summary><c>fmtIsoVi</c>: "dd/mm/yyyy"; không phải ngày yyyy-mm-dd thì "–".</summary>
    internal static string FormatIsoVi(string? iso) =>
        string.IsNullOrEmpty(iso) || !IsoDate.IsMatch(iso) ? "–" : $"{iso[8..10]}/{iso[5..7]}/{iso[..4]}";

    /// <summary><c>fmtQuarterVi</c>: "2024-Q3" thành "Quý 3/2024".</summary>
    internal static string FormatQuarterVi(string key)
    {
        var m = QuarterKey.Match(JsString.Trim(key));
        return m.Success ? $"Quý {m.Groups[2].Value}/{m.Groups[1].Value}" : key.Length > 0 ? key : "–";
    }
}
