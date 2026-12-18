using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Filters;
using Head.Engine.Quality;
using Head.Engine.Records;

namespace Head.Engine.Epi;

/// <summary>
/// Kết quả tổng hợp dịch tễ (đối tượng do hàm <c>Kn</c> của HEAD 1.0 trả về). Các mục theo năm dùng khóa năm ("2024"),
/// hoặc "năm-tháng" ("2024-5") khi tổng hợp theo tháng.
/// </summary>
public sealed class EpiAggregate
{
    /// <summary><c>t</c>: hồ sơ có XNKĐ đến ngày tính (không "ngoài kỳ").</summary>
    public int Total { get; internal set; }

    /// <summary><c>a</c>: còn sống.</summary>
    public int Alive { get; internal set; }

    /// <summary><c>d</c>: tử vong.</summary>
    public int Dead { get; internal set; }

    /// <summary><c>unknown</c>: tử vong không rõ ngày.</summary>
    public int UnknownDeath { get; internal set; }

    /// <summary><c>missingDx</c>: thiếu hoặc sai Ngày XNKĐ.</summary>
    public int MissingDx { get; internal set; }

    /// <summary><c>artUnknown</c>: chưa xác định ARV tại mốc báo cáo.</summary>
    public int ArtUnknown { get; internal set; }

    /// <summary><c>missingArvStart</c>: có ghi nhận điều trị nhưng thiếu hoặc sai ngày bắt đầu ARV.</summary>
    public int MissingArvStart { get; internal set; }

    /// <summary><c>connected</c>: còn sống đã kết nối điều trị.</summary>
    public int Connected { get; internal set; }

    /// <summary><c>unm</c>: chưa xác định xã hoặc khu vực.</summary>
    public int Unmapped { get; internal set; }

    /// <summary><c>C</c>: theo xã: [số hồ sơ, còn sống, tử vong, tử vong không rõ ngày].</summary>
    public JsObject<int[]> Communes { get; } = new();

    /// <summary><c>R</c>: theo khu vực (bản TỈNH: xã không xác định gộp vào "Không xác định").</summary>
    public JsObject<int[]> Regions { get; } = new();

    /// <summary><c>P</c>: theo tỉnh.</summary>
    public JsObject<int[]> Provinces { get; } = new();

    /// <summary><c>ny</c>: ca mới phát hiện theo năm (hoặc tháng).</summary>
    public JsObject<int> NewCases { get; } = new();

    /// <summary><c>dy</c>: tử vong theo năm (hoặc tháng).</summary>
    public JsObject<int> Deaths { get; } = new();

    /// <summary><c>nyC</c>: ca mới theo xã, theo năm.</summary>
    public JsObject<JsObject<int>> NewByCommune { get; } = new();

    /// <summary><c>nyP</c>: ca mới theo tỉnh, theo năm.</summary>
    public JsObject<JsObject<int>> NewByProvince { get; } = new();

    /// <summary><c>sx</c>: ca mới theo năm, theo giới.</summary>
    public JsObject<JsObject<int>> NewBySex { get; } = new();

    /// <summary><c>ag</c>: ca mới theo năm, theo nhóm tuổi.</summary>
    public JsObject<JsObject<int>> NewByAge { get; } = new();

    /// <summary><c>rt</c>: ca mới theo năm, theo đường lây.</summary>
    public JsObject<JsObject<int>> NewByRoute { get; } = new();

    /// <summary><c>rk</c>: ca mới theo năm, theo đối tượng.</summary>
    public JsObject<JsObject<int>> NewByRisk { get; } = new();

    /// <summary><c>het</c>: ca mới tình dục khác giới theo năm.</summary>
    public JsObject<int> NewHeterosexual { get; } = new();

    /// <summary><c>msm</c>: ca mới MSM theo năm.</summary>
    public JsObject<int> NewMsm { get; } = new();

    /// <summary><c>da</c>: tử vong theo năm, theo tuổi lúc tử vong.</summary>
    public JsObject<JsObject<int>> DeathsByAge { get; } = new();

    /// <summary><c>py</c>: tháp tuổi người còn sống, khóa "nhóm tuổi|F/M/U".</summary>
    public JsObject<int> AlivePyramid { get; } = new();

    /// <summary><c>eth</c>: người còn sống theo dân tộc.</summary>
    public JsObject<int> AliveEthnicity { get; } = new();

    /// <summary><c>ar</c>: người còn sống theo đối tượng.</summary>
    public JsObject<int> AliveRisk { get; } = new();

    /// <summary><c>dr</c>: tử vong theo đối tượng.</summary>
    public JsObject<int> DeadRisk { get; } = new();

    /// <summary><c>dc</c>: tử vong theo nguyên nhân.</summary>
    public JsObject<int> DeathCauses { get; } = new();

    /// <summary><c>art</c>: còn sống đang điều trị ARV.</summary>
    public int OnArt { get; internal set; }

    /// <summary><c>cas</c>: chuỗi XNNM: có XNKĐ, đồng ý XNNM, có kết quả sinh phẩm nhanh, nhanh nhiễm mới, kết luận nhiễm mới.</summary>
    public int[] Cascade { get; } = new int[5];

    /// <summary><c>casY</c>: chuỗi XNNM theo năm XNKĐ.</summary>
    public JsObject<int[]> CascadeByYear { get; } = new();

    /// <summary>
    /// <c>xn</c>: có kết quả sinh phẩm nhanh, trong đó nhóm lao/nghi AIDS; kết quả nhanh nhiễm mới, trong đó thiếu kết luận.
    /// </summary>
    public int[] RecentTesting { get; } = new int[4];

    /// <summary><c>dup</c>: số dòng bị gộp ở bước CCCD, CMND, XNKĐ (ghép từ tổng hợp chất lượng).</summary>
    public int[]? Dedup { get; internal set; }

    /// <summary><c>raw</c>: số hồ sơ thô sau lọc.</summary>
    public int? Raw { get; internal set; }

    /// <summary><c>sec</c>: số ca phụ đã loại sau lọc.</summary>
    public int? Secondary { get; internal set; }

    /// <summary><c>secTotal</c>: tổng số ca phụ đã loại.</summary>
    public int? SecondaryTotal { get; internal set; }

    /// <summary>Số ca mới phát hiện trong kỳ báo cáo (khớp <see cref="FilteredRecords.PeriodNew"/>).</summary>
    public int PeriodNew { get; internal set; }

    /// <summary>Ca mới phát hiện trong kỳ theo giới tính.</summary>
    public JsObject<int> PeriodSex { get; } = new();

    /// <summary>Ca mới phát hiện trong kỳ theo nhóm tuổi phát hiện.</summary>
    public JsObject<int> PeriodAge { get; } = new();

    /// <summary>Ca mới phát hiện trong kỳ theo nhóm đường lây.</summary>
    public JsObject<int> PeriodRoute { get; } = new();

    /// <summary>Ca mới phát hiện trong kỳ theo nhóm đối tượng.</summary>
    public JsObject<int> PeriodRisk { get; } = new();

    /// <summary>Ca mới trong kỳ theo nhóm tuổi, giữ thứ tự <see cref="HivClassifier.AgeGroups"/> trước.</summary>
    public IReadOnlyList<(string Label, int Count)> OrderedPeriodAge() =>
        EpiAggregator.OrderCounts(PeriodAge, HivClassifier.AgeGroups);

    /// <summary>Ca mới trong kỳ theo giới tính, sắp giảm dần theo số ca rồi tăng dần theo tên; "Không rõ" luôn đứng cuối.</summary>
    public IReadOnlyList<(string Label, int Count)> OrderedPeriodSex() =>
        EpiAggregator.OrderCounts(PeriodSex, [], unknownLast: true);

    /// <summary>Ca mới trong kỳ theo đường lây, sắp giảm dần theo số ca rồi tăng dần theo tên; "Không rõ" luôn đứng cuối.</summary>
    public IReadOnlyList<(string Label, int Count)> OrderedPeriodRoute() =>
        EpiAggregator.OrderCounts(PeriodRoute, [], unknownLast: true);

    /// <summary>Ca mới trong kỳ theo đối tượng, sắp giảm dần theo số ca rồi tăng dần theo tên.</summary>
    public IReadOnlyList<(string Label, int Count)> OrderedPeriodRisk() =>
        EpiAggregator.OrderCounts(PeriodRisk, []);
}

/// <summary>Tổng hợp dịch tễ của HEAD 1.0 (hàm <c>Kn</c>).</summary>
/// <param name="columns">Cột của bảng, theo chỉ số của dòng gốc.</param>
/// <param name="map">Cột nhận diện được.</param>
/// <param name="instituteBuild">Bản VIỆN (<c>ht</c>): khu vực lấy thẳng từ bản ghi.</param>
public sealed class EpiAggregator(IReadOnlyList<string> columns, ColumnMap map, bool instituteBuild)
{
    private static readonly Regex RapidAny = JsRegex.Create("nhiễm mới|nhiễm lâu|recent|long", ignoreCase: true);
    private static readonly Regex RapidRecent = JsRegex.Create("nhiễm mới|recent", ignoreCase: true);
    private static readonly Regex TbOrAids = JsRegex.Create("lao|nghi ngờ.*aids|triệu chứng.*aids", ignoreCase: true);
    private static readonly Regex Consent = JsRegex.Create("^(có|co|yes|1|true)$", ignoreCase: true);
    private static readonly Regex Heterosexual = JsRegex.Create("tình dục khác giới", ignoreCase: true);
    private static readonly Regex Female = JsRegex.Create("nữ|female", ignoreCase: true);
    private static readonly Regex Male = JsRegex.Create("nam|male", ignoreCase: true);

    private readonly RawFields raw = new(columns, map);

    /// <summary>
    /// Sắp xếp bảng đếm theo nhóm: các nhóm thuộc <paramref name="order"/> có số ca dương đứng trước theo đúng thứ tự
    /// <paramref name="order"/>; các nhóm còn lại có số ca dương sắp giảm dần theo số ca rồi tăng dần theo tên
    /// (<see cref="StringComparer.Ordinal"/>). Khi <paramref name="unknownLast"/> bật, nhóm "Không rõ" luôn đứng cuối.
    /// </summary>
    public static IReadOnlyList<(string Label, int Count)> OrderCounts(
        JsObject<int> counts, IReadOnlyList<string> order, bool unknownLast = false)
    {
        static bool IsUnknown(string label) =>
            string.Equals(label.Trim(), HivClassifier.Unknown, StringComparison.OrdinalIgnoreCase);

        var result = new List<(string Label, int Count)>();
        var known = new HashSet<string>(StringComparer.Ordinal);
        foreach (var key in order)
        {
            if (unknownLast && IsUnknown(key))
            {
                continue;
            }

            if (known.Add(key) && counts.TryGetValue(key, out var count) && count > 0)
            {
                result.Add((key, count));
            }
        }

        foreach (var (key, count) in counts
            .Where(kv => kv.Value > 0 && !known.Contains(kv.Key))
            .OrderBy(kv => unknownLast && IsUnknown(kv.Key) ? 1 : 0)
            .ThenByDescending(kv => kv.Value)
            .ThenBy(kv => kv.Key, StringComparer.Ordinal))
        {
            result.Add((key, count));
        }

        return result;
    }

    /// <summary>
    /// <c>Kn(t, e, n)</c>. <paramref name="monthly"/> tổng hợp theo tháng của mọi năm đến ngày chốt (khóa "năm-tháng");
    /// <paramref name="exportSameDay"/> chỉ đếm sự kiện đến cùng ngày của tháng ngày chốt (trang HTML nhúng, cần ngày chốt).
    /// </summary>
    public EpiAggregate Compute(IEnumerable<CaseRecord> records, QualityContext e, bool monthly = false, bool exportSameDay = false)
    {
        if (exportSameDay && e.Cutoff is null)
        {
            throw new ArgumentException("Tính đến cùng ngày cần ngày chốt.", nameof(exportSameDay));
        }

        var i = new EpiAggregate();
        var s = e.LifeCutoff;
        var inComparison = monthly
            ? ReportPeriods.Matcher(new ReportPeriod(1, 9999, 1, 12), e.Cutoff)
            : ReportPeriods.Matcher(e.Period, e.Cutoff, annual: true);
        var inPeriod = ReportPeriods.Matcher(e.Period, e.Cutoff);
        bool AnnualDayAllowed(DateOnly date) =>
            !exportSameDay || date.Month != e.Cutoff!.Value.Month || date.Day <= e.Cutoff.Value.Day;
        string RegionKey(CaseRecord o) =>
            instituteBuild ? o.Region : o.Commune == RecordNormalizer.UnknownPlace ? RecordNormalizer.UnknownPlace : o.Region;
        string YearKey(string year, int? month) => monthly ? year + "-" + month : year;

        foreach (var o in records)
        {
            var life = CaseLife.AtCutoff(o, s);
            var l = life == LifeState.Alive ? 1 : 0;
            var dead = life == LifeState.Dead ? 1 : 0;
            if (o.DxDate is null)
            {
                i.MissingDx++;
            }

            if (life != LifeState.Out)
            {
                i.Total++;
                i.Alive += l;
                i.Dead += dead;
                i.UnknownDeath += life == LifeState.Unknown ? 1 : 0;
                if (o.Commune == RecordNormalizer.UnknownPlace || o.Region == "Chưa mapping")
                {
                    i.Unmapped++;
                }

                var arv = CaseLife.ArvAtCutoff(o, s, e.Cutoff, life);
                i.OnArt += arv == ArvState.Active ? 1 : 0;
                i.ArtUnknown += arv == ArvState.Unknown ? 1 : 0;
                if (l == 1)
                {
                    var datedStart = CaseLife.ValidArvStart(o);
                    var currentConnection = e.Cutoff == s && !datedStart && o.Art;
                    i.Connected += (datedStart && o.ArvDate <= s) || currentConnection ? 1 : 0;
                    i.MissingArvStart += currentConnection ? 1 : 0;
                }
            }

            if (raw.Has("rapidRecent"))
            {
                var zr = raw.Text(o, "rapidRecent");
                if (RapidAny.IsMatch(zr))
                {
                    i.RecentTesting[0]++;
                    if (TbOrAids.IsMatch(raw.Text(o, "risk")))
                    {
                        i.RecentTesting[1]++;
                    }
                }

                if (RapidRecent.IsMatch(zr))
                {
                    i.RecentTesting[2]++;
                    if (raw.Has("recent") && raw.Text(o, "recent").Length == 0)
                    {
                        i.RecentTesting[3]++;
                    }
                }
            }

            if (life != LifeState.Out)
            {
                foreach (var (c, h) in (ReadOnlySpan<(JsObject<int[]>, string)>)[(i.Communes, o.CommuneKey), (i.Provinces, o.Province), (i.Regions, RegionKey(o))])
                {
                    var d = c.GetOrAdd(h, () => new int[4]);
                    d[0]++;
                    d[1] += l;
                    d[2] += dead;
                    d[3] += life == LifeState.Unknown ? 1 : 0;
                }
            }

            if (o.DxDate is { } dx && o.Year.Length > 0 && o.Month is > 0 && inComparison(o.Year, o.Month, dx) && AnnualDayAllowed(dx))
            {
                var c = YearKey(o.Year, o.Month);
                i.NewCases.Add(c);
                i.NewByCommune.Add(o.CommuneKey, c);
                i.NewByProvince.Add(o.Province, c);
                i.NewBySex.Add(c, o.Sex);
                i.NewByAge.Add(c, o.Age);
                i.NewByRoute.Add(c, o.Route);
                i.NewByRisk.Add(c, o.Risk);
                if (Heterosexual.IsMatch(o.Risk))
                {
                    i.NewHeterosexual.Add(c);
                }

                if (HivClassifier.IsMsm(o.Risk))
                {
                    i.NewMsm.Add(c);
                }
            }

            if (!monthly && inPeriod(o.Year, o.Month, o.DxDate) && (o.DxDate is null || AnnualDayAllowed(o.DxDate.Value)))
            {
                i.PeriodNew++;
                i.PeriodSex.Add(o.Sex);
                i.PeriodAge.Add(o.Age);
                i.PeriodRoute.Add(o.Route);
                i.PeriodRisk.Add(o.Risk);
            }

            if (CaseLife.ValidDeathEvent(o) && o.DeathYear.Length > 0 && o.DeathMonth is > 0
                && inComparison(o.DeathYear, o.DeathMonth, o.DeathDate) && AnnualDayAllowed(o.DeathDate!.Value))
            {
                var c = YearKey(o.DeathYear, o.DeathMonth);
                i.Deaths.Add(c);
                i.DeathsByAge.Add(c, o.DeathAge);
            }

            if (l == 1)
            {
                var sex = Female.IsMatch(o.Sex) ? "F" : Male.IsMatch(o.Sex) ? "M" : "U";
                i.AlivePyramid.Add(HivClassifier.AgeGroupAlive(o.BirthYear, s) + "|" + sex);
                i.AliveEthnicity.Add(o.Ethnicity);
                i.AliveRisk.Add(o.Risk);
            }

            if (dead == 1)
            {
                i.DeadRisk.Add(o.Risk);
                i.DeathCauses.Add(o.DeathCause.Length > 0 ? o.DeathCause : HivClassifier.Unknown);
            }

            if (o.DxDate is not null)
            {
                Span<int> c = [1, 0, 0, 0, 0];
                if (raw.Has("consentRecent") && Consent.IsMatch(raw.Text(o, "consentRecent")))
                {
                    c[1] = 1;
                }

                if (raw.Has("rapidRecent"))
                {
                    var d = raw.Text(o, "rapidRecent");
                    if (RapidAny.IsMatch(d))
                    {
                        c[2] = 1;
                    }

                    if (RapidRecent.IsMatch(d))
                    {
                        c[3] = 1;
                    }
                }

                if (raw.Has("recent") && RapidRecent.IsMatch(raw.Text(o, "recent")))
                {
                    c[4] = 1;
                }

                var h = i.CascadeByYear.GetOrAdd(o.Year, () => new int[5]);
                for (var d = 0; d < 5; d++)
                {
                    i.Cascade[d] += c[d];
                    h[d] += c[d];
                }
            }
        }

        return i;
    }
}
