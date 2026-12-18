using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Issues;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Text;
using Head.Engine.Tiers;

namespace Head.Engine.Reports;

/// <summary>Dữ liệu vào của các báo cáo theo NĐ30 (<see cref="Nd30Payload"/>): kết quả phân tích của bộ lọc, kỳ, ngày chốt hiện tại.</summary>
/// <param name="Records">Các tập bản ghi sau lọc.</param>
/// <param name="Summary">Kết quả phân tích (<c>mn()</c>).</param>
/// <param name="Quality">Bộ tổng hợp chất lượng (ô gốc của hồ sơ).</param>
/// <param name="State">Trạng thái trùng lặp của lần nạp.</param>
/// <param name="Tier">Tuyến đang chọn; null là chưa chọn tuyến.</param>
/// <param name="Map">Cột nhận diện được của tệp.</param>
/// <param name="Context">Ngữ cảnh các bảng tình hình dịch (<c>En()</c>, đủ các năm của kỳ).</param>
/// <param name="Population">Dân số của tập tỉnh (<c>zzPopVal</c>).</param>
/// <param name="Kvpn">Khối so sánh với số tham chiếu (<c>En().kvpn</c>).</param>
/// <param name="RegionsByCommune">Khu vực theo xã của dữ liệu thô (bảng 13–19).</param>
/// <param name="ReportState">Giữ ca phụ, số bản ghi đã gỡ gộp trùng (bảng 13–19, dòng gỡ gộp trùng).</param>
/// <param name="Phcr">Tham số PHCR.</param>
/// <param name="SourceName">Tên tệp HIV INFO (<c>ve</c>).</param>
/// <param name="Filters">Bộ lọc chung đang áp dụng (<c>un(false)</c>): nhãn, giá trị.</param>
/// <param name="Today">Hôm nay theo giờ Việt Nam.</param>
public sealed record Nd30Inputs(
    FilteredRecords Records,
    AnalysisSummary Summary,
    QualityAggregator Quality,
    DuplicateState State,
    Tier? Tier,
    ColumnMap Map,
    EpiReportContext Context,
    PopulationEstimate Population,
    KvpnComparison Kvpn,
    IReadOnlyDictionary<string, string> RegionsByCommune,
    ReportTables.QualityReportState ReportState,
    PhcrSettings Phcr,
    string SourceName,
    IReadOnlyList<(string Label, string Value)> Filters,
    DateOnly Today)
{
    /// <summary>Chỉ dùng dân số của địa bàn con, kể cả khi lập bảng so sánh các tỉnh và Viện.</summary>
    public bool SubProvince { get; init; }
}

/// <summary>
/// Số liệu của hai báo cáo theo NĐ30 của HEAD 1.0 (legacy/src/app.js): báo cáo tuyến xã (<c>collectXaReportPayload</c>) và
/// báo cáo tuyến tỉnh, Viện, trung ương (<c>collectTierReportPayload</c>), dạng JSON như đối tượng JS mà phần dựng tệp
/// (Head.Export.Nd30) đọc. Chỉ có số tổng hợp, tên địa bàn và lời cảnh báo, không có dòng hồ sơ. Không có ngày chốt thì
/// không dựng được (HEAD 1.0 báo lỗi), hàm trả về null. Chưa có HMED, TT05: chuỗi 95-95-95 "chưa có dữ liệu".
/// </summary>
public static class Nd30Payload
{
    private const string Unknown = RecordNormalizer.UnknownPlace;

    private static readonly Regex Male = JsRegex.Create("nam|male", ignoreCase: true);
    private static readonly Regex Female = JsRegex.Create("nữ|female", ignoreCase: true);

    private static string W(double n) => Kpi.Number((long)n);

    /// <summary><c>R</c>: một chữ số thập phân, dấu phẩy.</summary>
    private static string R(double x) => JsNumber.ToFixed(x, 1).Replace('.', ',');

    private static string Date(DateOnly d) => Kvpn.DateLabel(d);

    private static string Iso(DateOnly d) => Kvpn.IsoDate(d);

    private static JsonNode? Num(double? v) => v is { } x ? JsonValue.Create(x) : null;

    private static string FirstPlace(IEnumerable<CaseRecord> records, Func<CaseRecord, string> pick) =>
        records.Select(pick).FirstOrDefault(p => p.Length > 0 && p != Unknown) ?? Unknown;

    private static int New12(IReadOnlyList<CaseRecord> dedup, DateOnly start12, DateOnly end12) =>
        dedup.Count(r => r.DxDate is { } d && d >= start12 && d <= end12);

    private static JsonArray Table(ReportTable? t) => new([.. (t?.Rows ?? []).Select(r => (JsonNode?)Row(r))]);

    private static JsonArray Row(IReadOnlyList<ReportCell> r) =>
        new([.. r.Select(c => c.Number is { } n ? JsonValue.Create(n) : (JsonNode?)JsonValue.Create(c.Text))]);

    private static JsonObject TableJson(ReportTable? t) => new()
    {
        ["headers"] = new JsonArray([.. (t?.Headers ?? []).Select(h => (JsonNode?)h)]),
        ["rows"] = Table(t),
    };

    private static ReportTable? Find(IEnumerable<ReportTable> tables, string prefix) =>
        tables.FirstOrDefault(t => t.Title.StartsWith(prefix, StringComparison.Ordinal));

    private static JsonObject Level(KvpnLevel l) => new()
    {
        ["label"] = l.Label,
        ["noteName"] = l.NoteName,
        ["alive"] = Num(l.Alive),
        ["dead"] = Num(l.Dead),
        ["hasData"] = l.HasData,
        ["refDate"] = l.Date.RefDate,
        ["refDateLabel"] = l.Date.RefDateLabel,
        ["diffDays"] = l.Date.DiffDays,
        ["stale"] = l.Date.Stale,
        ["periodNote"] = l.Date.PeriodNote,
        ["warnNote"] = l.Date.WarnNote,
    };

    /// <summary>Số liệu báo cáo tuyến xã (<c>collectXaReportPayload</c>, không có <c>exportDateObj</c>).</summary>
    public static JsonObject? Xa(Nd30Inputs input)
    {
        var records = input.Records;
        if (records.LifeCutoff is not { } end12 || records.Cutoff is not { } z)
        {
            return null;
        }

        var summary = input.Summary;
        var kpi = summary.Kpi;
        var dedup = records.Analysis;
        var rawAlive = records.Raw.Where(r => CaseLife.AtCutoff(r, end12) == LifeState.Alive).ToList();
        var area = input.Tier?.Area;
        var communeName = !string.IsNullOrEmpty(area?.CommuneName) ? area.CommuneName : FirstPlace(dedup, r => r.Commune);
        var provinceName = !string.IsNullOrEmpty(area?.ProvinceName) ? area.ProvinceName : FirstPlace(dedup, r => r.Province);
        var start12 = QualityContext.PriorYearDate(end12, 1);

        var endYear = end12.Year;
        var partialCutoff = end12.Month < 12 || end12.Day < 31;
        var yearly5 = new JsonArray();
        for (var y = endYear - 4; y <= endYear; y++)
        {
            int male = 0, female = 0, unknown = 0, total = 0;
            foreach (var r in dedup)
            {
                if (JsString.ToNumber(r.Year) != y || (r.DxDate is { } d && d > end12))
                {
                    continue;
                }

                total++;
                if (Male.IsMatch(r.Sex))
                {
                    male++;
                }
                else if (Female.IsMatch(r.Sex))
                {
                    female++;
                }
                else
                {
                    unknown++;
                }
            }

            var partial = y == endYear && partialCutoff;
            yearly5.Add(new JsonObject
            {
                ["year"] = y,
                ["label"] = partial ? $"{y}*" : y.ToString(System.Globalization.CultureInfo.InvariantCulture),
                ["male"] = male,
                ["female"] = female,
                ["unknown"] = unknown,
                ["total"] = total,
                ["isPartial"] = partial,
            });
        }

        // PHCR của xã: xã có tên của tuyến, không có thì xã đầu tiên, không có xã nào thì tính trên tập rỗng.
        var phcrAll = Phcr.EvaluateAll(dedup, z, input.Phcr, Phcr.DefaultEvalMonth(z, records.Deduped, input.Today));
        var item = phcrAll.Communes.FirstOrDefault(c => c.Commune == communeName) ?? phcrAll.Communes.FirstOrDefault();
        var k = item?.Counts ?? Phcr.EvaluateCounts(
            0, 0, 0, 0, 0, false, phcrAll.Windows.AStart.Vi, phcrAll.ExcessOverMean, input.Phcr.PopulationSd,
            Phcr.EffectiveMinMonthly(provinceName, input.Phcr.MinMonthlyByProvince));
        var dup = input.Quality.SuspectDuplicates(records.Raw, input.State);

        var payload = new JsonObject
        {
            ["communeName"] = communeName,
            ["provinceName"] = provinceName,
            ["periodLabel"] = ReportPeriods.PeriodLabel(records.Period, z),
            ["cutoffDate"] = Date(end12),
            ["cutoffIso"] = Iso(end12),
            ["hivSourceName"] = input.SourceName,
            ["hmedLoaded"] = false,
            ["hmedLinked"] = false,
            ["secondaryRemovedInScope"] = records.Secondary.Count,
            ["kpis"] = new JsonObject
            {
                ["total"] = kpi.Total,
                ["alive"] = kpi.Alive,
                ["dead"] = kpi.Dead,
                ["unknown"] = kpi.UnknownDeath,
                ["missingDx"] = kpi.MissingDx,
                ["artUnknown"] = kpi.ArtUnknown,
                ["missingArvStart"] = kpi.MissingArvStart,
                ["connected"] = kpi.Connected,
                ["new12"] = New12(dedup, start12, end12),
                ["new12Range"] = $"{Date(start12)} – {Date(end12)}",
                ["artN"] = kpi.OnArt,
                ["artPct"] = kpi.ArtPercent,
            },
            ["yearly5"] = yearly5,
            ["yearly5Note"] = partialCutoff
                ? $"*Năm {endYear} tính đến ngày chốt số liệu {Date(end12)}."
                : $"Tính theo năm chẩn đoán đến ngày chốt số liệu {Date(end12)}.",
            ["phcr"] = new JsonObject
            {
                ["available"] = true,
                ["alert"] = k.Level is not null,
                ["level"] = k.Level,
                ["evalMonthVi"] = phcrAll.Windows.T.Vi,
                ["A"] = k.A,
                ["B"] = k.B,
                ["C"] = k.C,
                ["X"] = k.X,
                ["mu"] = k.Mean,
                ["sd"] = k.Sd,
                ["sdLabel"] = input.Phcr.SdLabel,
                ["threshold"] = k.Threshold,
                ["excessOverMean"] = k.ExcessOverMean,
                ["meanPlusK"] = k.MeanPlusK,
                ["monthT"] = k.MonthT,
                ["minMonthly"] = Num(k.MinMonthly),
                ["hasSufficientBaseline"] = k.HasSufficientBaseline,
                ["insufficientBaselineMessage"] = k.InsufficientBaselineMessage,
                ["criteriaStatus"] = k.CriteriaStatus,
            },
            ["review"] = new JsonObject
            {
                ["htctCount"] = rawAlive.Count(input.Quality.ResidenceForReview),
                ["missingIdCount"] = summary.Quality.Missing[0],
                ["logicErrorCount"] = summary.Quality.LogicAny,
                ["dupCount"] = dup.Total,
                ["dupDetail"] = dup.Detail,
                ["rawAliveDenom"] = rawAlive.Count,
                ["hmedLinked"] = false,
                ["hivOnlyNoArtCount"] = null,
            },
        };
        if (input.SubProvince)
        {
            payload["kpis"]!["ratePer100k"] = Population.RatePer100k(kpi.Alive, input.Population.Value);
        }

        return payload;
    }

    /// <summary>
    /// Số liệu báo cáo tuyến tỉnh, Viện, trung ương (<c>collectTierReportPayload</c>, không có <c>exportDateObj</c>); tuyến
    /// xã hoặc chưa chọn tuyến dùng báo cáo tuyến tỉnh.
    /// </summary>
    /// <param name="input">Kết quả phân tích.</param>
    /// <param name="headerOverride">Thể thức người dùng sửa (<c>parentAgency</c>, <c>issuingAgency</c>, <c>signerTitle</c>).</param>
    public static JsonObject? Tier(Nd30Inputs input, JsonObject? headerOverride = null)
    {
        var records = input.Records;
        if (records.LifeCutoff is not { } end12 || records.Cutoff is not { } z)
        {
            return null;
        }

        var tier = input.Tier;
        var tierId = tier?.Id is TierIds.Institute or TierIds.Central ? tier.Id : TierIds.Province;
        var dedup = records.Analysis;
        var provinceName = !string.IsNullOrEmpty(tier?.Area.ProvinceName) ? tier.Area.ProvinceName : FirstPlace(dedup, r => r.Province);
        var inst = tierId == TierIds.Institute ? TierScope.SelectedInstitute(tier)
            : tierId == TierIds.Province ? TierScope.ProvinceInstitute(tier)
            : null;

        var summary = input.Summary;
        var agg = summary.Epi;
        var kpi = summary.Kpi;
        var start12 = QualityContext.PriorYearDate(end12, 1);
        var new12 = New12(dedup, start12, end12);
        var pop = input.Population;
        double? popVal = pop.Value > 0 ? pop.Value : null;
        var ratePer100k = Population.RatePer100k(kpi.Alive, pop.Value);
        var popSource = pop.Overridden ? "dân số nhập tay"
            : pop.Missing.Count > 0 ? "dân số TB 2025 (thiếu một số tỉnh)"
            : "dân số TB 2025 (Cục Thống kê)";

        var context = input.Context;
        var epiTables = ReportTables.Epidemic(agg, context with { Years = [.. context.Years.TakeLast(5)] });
        var qTables = ReportTables.Quality(summary, input.Map, input.RegionsByCommune, input.ReportState);

        JsonNode? yearly5 = null, distribution = null, provinceTable = null, instituteTable = null;
        if (tierId == TierIds.Province)
        {
            yearly5 = new JsonObject
            {
                ["comparisonLabel"] = context.ComparisonLabel,
                ["overview"] = TableJson(Find(epiTables, "2. ")),
                ["bySex"] = TableJson(Find(epiTables, "3. ")),
                ["byRoute"] = TableJson(Find(epiTables, "5. ")),
                ["byRisk"] = TableJson(Find(epiTables, "6. ")),
            };
            var regions = agg.Regions.OrderBy(e => e, Comparer<KeyValuePair<string, int[]>>.Create((a, b) =>
                b.Value[0] - a.Value[0] is var d and not 0 ? d : ViCollation.Instance.Compare(a.Key, b.Key)));
            distribution = new JsonObject
            {
                ["byRegion"] = new JsonArray([.. regions.Select(e => (JsonNode?)new JsonObject
                {
                    ["name"] = e.Key,
                    ["total"] = e.Value[0],
                    ["alive"] = e.Value[1],
                    ["dead"] = e.Value[2],
                    ["pct"] = Kpi.Percent(e.Value[0], kpi.Total),
                })]),
                ["top5Communes"] = new JsonArray([.. (Find(epiTables, "7. ")?.Rows ?? []).Take(5).Select(r => (JsonNode?)new JsonObject
                {
                    ["name"] = CellString(r, 0) is { Length: > 0 } name ? name : Unknown,
                    ["total"] = CellNumber(r, 1),
                    ["alive"] = CellNumber(r, 2),
                    ["dead"] = CellNumber(r, 3),
                })]),
            };
        }
        else
        {
            (provinceTable, instituteTable) = Provinces(input, tierId, dedup, start12, end12, new12, ratePer100k);
        }

        var issues = IssueFinder.Find(new IssueInputs(
            records, summary.Quality, input.Quality, input.State, tier?.Config?.Thresholds, input.Phcr, input.Today));
        var phcrAll = issues.Phcr;
        var phcr = new JsonObject
        {
            ["available"] = true,
            ["evalMonthVi"] = phcrAll.Windows.T.Vi,
            ["sdLabel"] = phcrAll.SdLabel,
            ["excessOverMean"] = phcrAll.ExcessOverMean,
            ["hasSufficientBaseline"] = phcrAll.HasSufficientBaseline,
            ["insufficientBaselineMessage"] = phcrAll.InsufficientBaselineMessage,
            ["alertedCommunes"] = new JsonArray(tierId == TierIds.Province
                ? [.. phcrAll.Alerted.Select(c => (JsonNode?)new JsonObject
                {
                    ["commune"] = c.Commune,
                    ["level"] = c.Counts.Level,
                    ["X"] = c.Counts.X,
                    ["mu"] = c.Counts.Mean,
                    ["sd"] = c.Counts.Sd,
                    ["threshold"] = c.Counts.Threshold,
                    ["monthT"] = c.Counts.MonthT,
                })]
                : []),
            ["provinceSummary"] = new JsonArray(tierId != TierIds.Province
                ? [.. phcrAll.Provinces.Select(r => (JsonNode?)new JsonObject
                {
                    ["province"] = r.Province,
                    ["alertCount"] = r.Alerted,
                    ["totalCommunesWithCases"] = r.CommunesWithCases,
                    ["redCount"] = r.Red,
                    ["yellowCount"] = r.Yellow,
                    ["pctAlerted"] = Kpi.Percent(r.Alerted, r.CommunesWithCases),
                })]
                : []),
            ["totalAlertedCommunes"] = phcrAll.Alerted.Count,
            ["totalRed"] = phcrAll.Red,
            ["totalYellow"] = phcrAll.Yellow,
        };

        var dup = input.Quality.SuspectDuplicates(records.Raw, input.State);
        var partC = Find(qTables, "17. ");
        var partCRows = Table(partC);
        partCRows.Add(new JsonArray($"Số ca nghi trùng ({dup.Detail})", dup.Total));
        var quality = new JsonObject
        {
            ["partA"] = TableJson(Find(qTables, "14. ")),
            ["partB"] = TableJson(Find(qTables, "15. ")),
            ["partC"] = new JsonObject
            {
                ["headers"] = new JsonArray([.. (partC?.Headers ?? []).Select(h => (JsonNode?)h)]),
                ["rows"] = partCRows,
            },
            ["dupSummary"] = new JsonObject
            {
                ["total"] = dup.Total,
                ["detail"] = dup.Detail,
                ["merged"] = dup.Merged,
                ["conflict"] = dup.Conflict,
                ["htnsg"] = dup.Htnsg,
                ["htnsgGroups"] = dup.HtnsgGroups,
                ["hivFlag"] = dup.HivFlag,
            },
        };

        // Tuyến Viện, trung ương: gộp các cảnh báo PHCR theo xã thành một dòng, báo cáo không nêu tên xã.
        var problems = new JsonArray();
        var phcrInserted = false;
        foreach (var item in issues.Issues)
        {
            if (tierId != TierIds.Province && item.Code == IssueCatalog.Phcr)
            {
                if (!phcrInserted && phcrAll.Alerted.Count > 0)
                {
                    phcrInserted = true;
                    var kind = IssueCatalog.Get(IssueCatalog.Phcr);
                    var provAlerted = phcrAll.Provinces.Count(r => r.Alerted > 0);
                    problems.Add(new JsonObject
                    {
                        ["code"] = IssueCatalog.Phcr,
                        ["level"] = phcrAll.Red > 0 ? "red" : "yellow",
                        ["group"] = kind.Group,
                        ["fact"] = $"Phát hiện {W(phcrAll.Alerted.Count)} xã/phường vượt ngưỡng cảnh báo dịch PHCR tại {W(provAlerted)} tỉnh/thành phố "
                            + $"(Đỏ: {W(phcrAll.Red)}, Vàng: {W(phcrAll.Yellow)}; tháng T = {phcrAll.Windows.T.Vi}). "
                            + "Chi tiết số xã cảnh báo theo từng tỉnh xem tại mục Cảnh báo dịch PHCR.",
                        ["question"] = kind.Question,
                    });
                }

                continue;
            }

            problems.Add(new JsonObject
            {
                ["code"] = item.Code,
                ["level"] = item.Level,
                ["group"] = item.Kind.Group,
                ["fact"] = item.Problem,
                ["question"] = item.Kind.Question,
            });
        }

        var kv = input.Kvpn;
        return new JsonObject
        {
            ["tier"] = tierId,
            ["provinceName"] = provinceName,
            ["provinceCode"] = tier?.Area.ProvinceCode ?? "",
            ["institute"] = inst is null
                ? null
                : new JsonObject
                {
                    ["id"] = inst.Id,
                    ["name"] = inst.Name,
                    ["shortName"] = inst.ShortName,
                    ["regionLabel"] = inst.RegionLabel,
                    ["provinceCount"] = inst.Provinces.Count,
                },
            ["headerOverride"] = headerOverride?.DeepClone(),
            ["info"] = new JsonObject
            {
                ["hivSourceName"] = input.SourceName,
                ["hmedLoaded"] = false,
                ["hmedLinked"] = false,
                ["tt05Loaded"] = false,
                ["dataCutoffDate"] = Date(z),
                ["dataCutoffIso"] = Iso(z),
                ["periodLabel"] = ReportPeriods.PeriodLabel(records.Period, z),
                ["comparisonLabel"] = ReportPeriods.ComparisonLabel(records.Period, z),
                ["milestoneDate"] = Date(end12),
                ["milestoneIso"] = Iso(end12),
                ["filters"] = new JsonArray([.. input.Filters.Select(f => (JsonNode?)new JsonArray(f.Label, f.Value))]),
                ["secondaryRemovedInScope"] = records.Secondary.Count,
                ["secondaryRemovedTotal"] = agg.SecondaryTotal ?? 0,
                ["dupTotal"] = kpi.Dedup.Total,
                ["dupCCCD"] = kpi.Dedup.Cccd,
                ["dupCMND"] = kpi.Dedup.Cmnd,
                ["dupXNKD"] = kpi.Dedup.Xnkd,
                ["dupSuspectTotal"] = dup.Total,
                ["dupSuspectDetail"] = dup.Detail,
                ["dupHtnsg"] = dup.Htnsg,
                ["dupHtnsgGroups"] = dup.HtnsgGroups,
                ["dedupUnmergedCount"] = input.ReportState.UnmergedCount,
            },
            ["kpis"] = new JsonObject
            {
                ["total"] = kpi.Total,
                ["alive"] = kpi.Alive,
                ["dead"] = kpi.Dead,
                ["unknown"] = kpi.UnknownDeath,
                ["new12"] = new12,
                ["new12Range"] = $"{Date(start12)} – {Date(end12)}",
                ["popVal"] = Num(popVal),
                ["popSource"] = popSource,
                ["ratePer100k"] = ratePer100k,
                ["artN"] = kpi.OnArt,
                ["artPct"] = kpi.ArtPercent,
                ["connected"] = kpi.Connected,
                ["missingDx"] = kpi.MissingDx,
                ["missingArvStart"] = kpi.MissingArvStart,
                ["artUnknown"] = kpi.ArtUnknown,
                ["notes"] = kpi.Notes(),
            },
            ["comparison"] = new JsonObject
            {
                ["mode"] = tierId,
                ["title"] = kv.Title,
                ["localLabel"] = kv.LocalName.Length > 0 ? kv.LocalName : provinceName,
                ["localAlive"] = kpi.Alive,
                ["localDead"] = kpi.Dead,
                ["milestoneDate"] = context.LifeDate,
                ["national"] = kv.National is null ? null : Level(kv.National),
                ["region"] = tierId == TierIds.Province && kv.Region is not null ? Level(kv.Region) : null,
                ["missing"] = kv.Missing,
                ["missingNote"] = kv.MissingNote,
                ["periodNote"] = kv.PeriodNote,
                ["warnNote"] = kv.WarnNote,
            },
            ["yearly5"] = yearly5,
            ["distribution"] = distribution,
            ["provinceTable"] = provinceTable,
            ["instituteTable"] = instituteTable,
            ["cascade959595"] = new JsonObject { ["available"] = false },
            ["phcr"] = phcr,
            ["quality"] = quality,
            ["problems"] = problems,
        };
    }

    /// <summary><c>String(r[i] || "")</c> của một ô bảng.</summary>
    private static string CellString(IReadOnlyList<ReportCell> r, int i)
    {
        if (i >= r.Count)
        {
            return "";
        }

        var c = r[i];
        return c.Number is { } n ? (n != 0 && !double.IsNaN(n) ? JsNumber.ToString(n) : "") : c.Text ?? "";
    }

    /// <summary><c>Number(r[i] || 0)</c> của một ô bảng.</summary>
    private static double CellNumber(IReadOnlyList<ReportCell> r, int i)
    {
        if (i >= r.Count)
        {
            return 0;
        }

        var c = r[i];
        return c.Number is { } n ? (double.IsNaN(n) ? 0 : n) : string.IsNullOrEmpty(c.Text) ? 0 : JsString.ToNumber(c.Text);
    }

    private sealed class ProvinceCount(string province)
    {
        public string Province { get; } = province;
        public int Total { get; set; }
        public int Alive { get; set; }
        public int Dead { get; set; }
        public int New12 { get; set; }
        public int ArtN { get; set; }
    }

    private sealed class InstituteCount(string id, string name, int assigned)
    {
        public string Id { get; } = id;
        public string Name { get; } = name;
        public int Assigned { get; } = assigned;
        public int Active { get; set; }
        public int Total { get; set; }
        public int Alive { get; set; }
        public int Dead { get; set; }
        public int New12 { get; set; }
        public int ArtN { get; set; }
        public double Pop { get; set; }
    }

    /// <summary>Bảng theo tỉnh (tuyến Viện, trung ương) và bảng 4 Viện (tuyến trung ương).</summary>
    private static (JsonNode Provinces, JsonNode? Institutes) Provinces(
        Nd30Inputs input, string tierId, IReadOnlyList<CaseRecord> dedup, DateOnly start12, DateOnly end12, int new12, string ratePer100k)
    {
        var kpi = input.Summary.Kpi;
        var life = input.Summary.Context.LifeCutoff;
        var dataCutoff = input.Summary.Context.Cutoff;
        var byProvince = new Dictionary<string, ProvinceCount>(StringComparer.Ordinal);
        var order = new List<ProvinceCount>();
        foreach (var r in dedup)
        {
            var name = r.Province.Length > 0 ? r.Province : Unknown;
            var state = CaseLife.AtCutoff(r, life);
            var inNew12 = r.DxDate is { } d && d >= start12 && d <= end12;
            if (state == LifeState.Out && !inNew12)
            {
                continue;
            }

            if (!byProvince.TryGetValue(name, out var entry))
            {
                entry = new ProvinceCount(name);
                byProvince[name] = entry;
                order.Add(entry);
            }

            if (state != LifeState.Out)
            {
                entry.Total++;
                if (state == LifeState.Alive)
                {
                    entry.Alive++;
                }
                else if (state == LifeState.Dead)
                {
                    entry.Dead++;
                }

                if (CaseLife.ArvAtCutoff(r, life, dataCutoff, state) == ArvState.Active)
                {
                    entry.ArtN++;
                }
            }

            if (inNew12)
            {
                entry.New12++;
            }
        }

        var rows = order.OrderBy(p => p, Comparer<ProvinceCount>.Create((a, b) =>
            b.Total - a.Total is var d and not 0 ? d : ViCollation.Instance.Compare(a.Province, b.Province))).ToList();
        IEnumerable<Institute> institutes = TierRegistry.Institutes;
        var assigned = tierId == TierIds.Institute
            ? (TierScope.SelectedInstitute(input.Tier)?.Provinces ?? []).Select(p => p.Name)
            : institutes.SelectMany(i => i.Provinces.Select(p => p.Name));
        var present = rows.Select(r => TextNormalizer.ProvinceKey(r.Province)).ToHashSet(StringComparer.Ordinal);
        var provinceTable = new JsonObject
        {
            ["rows"] = new JsonArray([.. rows.Select(row =>
            {
                var pPop = input.SubProvince ? 0 : Population.Of(row.Province);
                return (JsonNode?)new JsonObject
                {
                    ["province"] = row.Province,
                    ["total"] = row.Total,
                    ["alive"] = row.Alive,
                    ["dead"] = row.Dead,
                    ["new12"] = row.New12,
                    ["ratePer100k"] = pPop > 0 ? R(1e5 * row.Alive / pPop) : "—",
                    ["artN"] = row.ArtN,
                    ["artPct"] = row.Alive != 0 ? Kpi.Percent(row.ArtN, row.Alive) : "—",
                };
            })]),
            ["totals"] = new JsonObject
            {
                ["total"] = kpi.Total,
                ["alive"] = kpi.Alive,
                ["dead"] = kpi.Dead,
                ["new12"] = new12,
                ["ratePer100k"] = ratePer100k,
                ["artN"] = kpi.OnArt,
                ["artPct"] = kpi.ArtPercent,
            },
            ["missingProvinces"] = new JsonArray([.. assigned.Where(n => !present.Contains(TextNormalizer.ProvinceKey(n))).Select(n => (JsonNode?)n)]),
        };
        if (tierId != TierIds.Central)
        {
            return (provinceTable, null);
        }

        var byInst = new Dictionary<string, InstituteCount>(StringComparer.Ordinal);
        var provToInst = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var inst in institutes)
        {
            byInst[inst.Id] = new InstituteCount(inst.Id, inst.Name, inst.Provinces.Count);
            foreach (var p in inst.Provinces)
            {
                provToInst[TextNormalizer.ProvinceKey(p.Name)] = inst.Id;
            }
        }

        InstituteCount? unmapped = null;
        foreach (var pr in rows)
        {
            var instId = pr.Province.Length > 0 && pr.Province != Unknown ? provToInst.GetValueOrDefault(TextNormalizer.ProvinceKey(pr.Province)) : null;
            var target = instId is null ? null : byInst.GetValueOrDefault(instId);
            if (target is null && pr.Total > 0)
            {
                target = unmapped ??= new InstituteCount("OTHER", "Chưa xác định Viện / địa bàn", 0);
            }

            if (target is null)
            {
                continue;
            }

            target.Total += pr.Total;
            target.Alive += pr.Alive;
            target.Dead += pr.Dead;
            target.New12 += pr.New12;
            target.ArtN += pr.ArtN;
            target.Pop += input.SubProvince ? 0 : Population.Of(pr.Province);
            if (pr.Total > 0)
            {
                target.Active++;
            }
        }

        var iRows = institutes.Select(i => byInst[i.Id]).ToList();
        if (unmapped is not null)
        {
            iRows.Add(unmapped);
        }

        var instituteTable = new JsonObject
        {
            ["rows"] = new JsonArray([.. iRows.Select(r => (JsonNode?)new JsonObject
            {
                ["id"] = r.Id,
                ["name"] = r.Name,
                ["assignedProvinces"] = r.Assigned,
                ["activeProvinces"] = r.Active,
                ["total"] = r.Total,
                ["alive"] = r.Alive,
                ["dead"] = r.Dead,
                ["new12"] = r.New12,
                ["ratePer100k"] = r.Pop > 0 ? R(1e5 * r.Alive / r.Pop) : "—",
                ["artPct"] = r.Alive != 0 ? Kpi.Percent(r.ArtN, r.Alive) : "—",
                ["sharePct"] = Kpi.Percent(r.Total, kpi.Total),
            })]),
            ["totals"] = new JsonObject
            {
                ["assignedProvinces"] = institutes.Sum(i => i.Provinces.Count),
                ["activeProvinces"] = iRows.Sum(r => r.Active),
                ["total"] = kpi.Total,
                ["alive"] = kpi.Alive,
                ["dead"] = kpi.Dead,
                ["new12"] = new12,
                ["ratePer100k"] = ratePer100k,
                ["artPct"] = kpi.ArtPercent,
            },
        };
        return (provinceTable, instituteTable);
    }
}
