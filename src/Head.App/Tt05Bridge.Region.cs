using System.Globalization;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Tt05;
using Head.Session;

namespace Head.App;

/// <summary>
/// Báo cáo Word của Viện và Trung ương (4a) và số người nhiễm ước tính theo tỉnh. Dùng chung tên lệnh với tuyến Tỉnh
/// (<c>tt05.provinceCheck</c>, <c>tt05.exportProvince</c>, <c>tt05.goals</c>, <c>tt05.saveGoals</c>, <c>tt05.goalsImport</c>,
/// <c>tt05.goalsTemplate</c>); tuyến trong phiên quyết định địa bàn. Lệnh nêu tỉnh ngoài địa bàn thì bị từ chối.
/// </summary>
internal sealed partial class Tt05Bridge
{
    /// <param name="Name">"khu vực miền Bắc", "toàn quốc".</param>
    /// <param name="Provinces">Các tỉnh theo thứ tự danh mục, cũng là thứ tự in trong báo cáo.</param>
    private sealed record RegionArea(string Name, string File, Institute? Institute, IReadOnlyList<Tt05RegionProvince> Provinces, IReadOnlyList<Tt05RegionGroup> Groups)
    {
        public bool Has(string province) => Provinces.Any(p => p.Name == province);
        public string Group(string province) => Groups.FirstOrDefault(g => g.Provinces.Contains(province))?.Name ?? "";
    }

    private sealed record RegionJob(RegionArea Area, Tt05RegionInput Input, Tt05RegionFigures Figures, RegionHeading Heading, Tt05Flags Flags, string FileName,
        IReadOnlyList<int> Years, DateOnly? Data, string? HivReason);

    private static bool IsRegion(Tier? tier) => tier?.Id is TierIds.Institute or TierIds.Central;

    private static RegionArea AreaOfRegion(Tier? tier)
    {
        var institute = tier?.Id switch
        {
            TierIds.Institute => TierScope.SelectedInstitute(tier) ?? throw new BridgeException("data.forbidden", "Chưa chọn Viện ở Tuyến và địa bàn."),
            TierIds.Central => null,
            _ => throw new BridgeException("data.forbidden", "Lệnh này dùng ở tuyến Viện và Trung ương."),
        };
        static string Short(InstituteProvince p) => TierScope.ProvinceShortName(p.Name);
        IReadOnlyList<Institute> parts = institute is null ? TierRegistry.Institutes : [institute];
        var name = RegionHeading.Of(institute).Area;
        return new(name, Head.Export.Nd30.Nd30Tier.FileSlug(char.ToUpperInvariant(name[0]) + name[1..]), institute,
            [.. parts.SelectMany(i => i.Provinces).Select(p => new Tt05RegionProvince(Short(p), p.Name, p.Code))],
            institute is null ? [.. parts.Select(i => new Tt05RegionGroup(i.ShortName, [.. i.Provinces.Select(Short)]))] : []);
    }

    /// <summary>Báo cáo luôn gồm cả địa bàn của tuyến. Lệnh nêu Viện khác hoặc tỉnh ngoài địa bàn thì từ chối, không lặng lẽ bỏ qua.</summary>
    private static void OnlyOwnArea(JsonNode? p, RegionArea area)
    {
        var asked = (p?["provinces"] as JsonArray)?.Select(x => x is JsonValue v && v.TryGetValue<string>(out var s) ? s : "") ?? [];
        if (Field(p, "province") is { Length: > 0 } one) asked = asked.Append(one);
        if (Field(p, "institute") is { Length: > 0 } other && area.Institute is { } own && own.Id != other
            || asked.Any(x => !area.Has(TierScope.ProvinceShortName(x))))
            throw new BridgeException("data.forbidden", "Địa bàn này không thuộc tuyến đang dùng.");
    }

    private Func<RegionJob> PrepareRegion(SessionToken token, HeadDatabase db, JsonNode? p, Tier? tier)
    {
        var area = AreaOfRegion(tier);
        OnlyOwnArea(p, area);
        var (asked, months, wanted) = PeriodAsked(p);
        var load = PrepareModel(token, db, national: area.Institute is null, allowEmpty: true);
        var today = DateOnly.FromDateTime(time.GetUtcNow().AddHours(7).Date);
        // Trung ương dùng tập đã gộp trùng như Word tuyến Tỉnh, kể cả khi màn Tình hình dịch đang bật chế độ xem dòng gốc.
        var hiv = db.Datasets.Active(DatasetKinds.HivInfo) is null ? null : analysis.HivLoader(db, token, area.Institute is null ? null : tier, today);
        var stored = AnalysisBridge.ReadPlhiv(db);
        var plhiv = area.Provinces.ToDictionary(x => x.Name, x => (IReadOnlyList<PlhivEstimate>)[.. AnalysisBridge.PlhivOf(stored, x.Name).Select(e => e.Number)], StringComparer.Ordinal);
        var hidden = Hidden(db);
        // Đọc cùng lúc với PrepareModel nên đúng là ngưỡng đã dùng để kiểm tra.
        var limits = ReadLimits(db);
        return () =>
        {
            var model = load();
            var loaded = hiv?.Invoke();
            scope.EnsureValid(token);
            var series = model.Analytics.Series;
            var units = area.Provinces.Select(x => new Tt05UnitKey(x.Name, null)).ToList();
            var quarters = model.Periods.Where(q => units.Any(u => Enumerable.Range(1, 9).Any(t => series.Has(u, q, $"Bảng {t}")))).ToList();
            var people = loaded?.Scoped ?? [];
            var plan = PlanOf(asked, months, wanted, quarters, people.Count == 0 ? null : loaded, [], hiv is not null, area.Name, today);
            var input = new Tt05RegionInput
            {
                Provinces = area.Provinces, Groups = area.Groups, Now = plan.Now, Cut = plan.Cut, Quarterly = model.Analytics,
                Hiv = plan.HivReason is null ? (loaded!.Epi, people) : null, Plhiv = plhiv, Flags = model.Flags, Hidden = hidden, Rules = limits.Rules, RuleProblems = limits.Problems,
            };
            var figures = new Tt05RegionFigures(input);
            scope.EnsureValid(token);
            return new(area, input, figures, RegionHeading.Of(area.Institute) with { HivReason = plan.HivReason }, model.Flags,
                $"{area.File}_{(plan.Now.IsYear ? "nam" : $"{3 * plan.Now.To}_thang")}_{plan.Now.Year}.docx", plan.Years, plan.Data, plan.HivReason);
        };
    }

    private static bool Ready(RegionJob j) => j.Figures.HasQuarterly || j.Figures.HasHiv;

    private Func<ExportFile> PrepareRegionExport(SessionToken token, HeadDatabase db, JsonNode? p, Tier? tier, string? folder)
    {
        var format = FormatAsked(p);
        var job = PrepareRegion(token, db, p, tier);
        var created = (double)time.GetUtcNow().ToUnixTimeMilliseconds();
        return () =>
        {
            var done = job();
            if (!Ready(done)) throw new BridgeException("data.missing", "Chưa có nguồn nào để lập báo cáo. Nạp tệp TT05 hoặc HIV INFO.");
            return ReportFile(token, format, done.FileName, format switch
            {
                ReportFormat.Word => new RegionReport(done.Input, done.Heading, done.Figures).Render(created),
                ReportFormat.Excel => new ReportWorkbook(done.Input, done.Figures, done.Heading).Render(created),
                _ => new ReportDeck(done.Input, done.Figures, done.Heading).Render(created),
            }, folder);
        };
    }

    private Func<JsonNode?> PrepareRegionCheck(SessionToken token, HeadDatabase db, JsonNode? p, Tier? tier)
    {
        var job = PrepareRegion(token, db, p, tier);
        return () =>
        {
            var done = job();
            var reply = CheckJson(done.Input.Now, done.Input.Cut, done.Data, done.HivReason, done.Years, Ready(done), done.FileName, RegionSources(done));
            reply["province"] = done.Area.Name;
            reply["place"] = "";
            reply["region"] = true;
            // Đếm như bảng V của báo cáo: dòng cấp tỉnh, các quý trong kỳ.
            reply["flags"] = done.Figures.Issues.Sum(i => i.Fix);
            reply["flagFile"] = done.Flags.Count(done.Figures.Used, done.Input.Hidden)?.File;
            reply["manual"] = "Nhận xét, kiến nghị do đơn vị bổ sung sau khi xuất.";
            return reply;
        };
    }

    /// <summary>Tối đa sáu tỉnh thì nêu tên, nhiều hơn thì chỉ ghi số lượng.</summary>
    private static string Named(IReadOnlyCollection<string> provinces) => provinces.Count <= 6 ? string.Join(", ", provinces) : $"{provinces.Count} tỉnh";

    private static IEnumerable<SourceState> RegionSources(RegionJob j)
    {
        var (f, now, all) = (j.Figures, j.Input.Now, j.Area.Provinces.Count);
        var range = now.Single ? "quý I" : $"quý I–{Roman(now.To)}";
        var short_ = f.Incomplete;
        var notes = new List<string>();
        if (!f.HasQuarterly) notes.Add("Xét nghiệm, Methadone, PrEP, điều trị ARV, 95 thứ hai, 95 thứ ba và xếp thứ tự.");
        else
        {
            foreach (var g in short_.GroupBy(p => Tt05RegionFigures.Quarters(now.Quarters.Where(q => !f.HasQuarter(p, q))))) notes.Add($"Thiếu {g.Key}: {Named([.. g])}.");
            if (short_.Count > 0) notes.Add("Tổng có dấu *, tỷ lệ cộng từ đầu năm không xếp các tỉnh này.");
            var before = now with { Year = now.Year - 1 };
            var compared = f.Names.Count(p => before.Quarters.All(q => f.HasQuarter(p, q)));
            if (compared < all) notes.Add($"So cùng kỳ: {compared}/{all} tỉnh có đủ {range}/{before.Year}.");
            if (j.Area.Institute is not null) notes.Add(f.WithFacilities.Count == 0 ? "Bảng cơ sở cần rà soát: cần tệp liệt kê cơ sở của tỉnh." : $"Tệp liệt kê cơ sở: {f.WithFacilities.Count}/{all} tỉnh.");
            if (notes.Count == 0) notes.Add("Không thiếu quý trong kỳ báo cáo.");
        }

        yield return new("quarterly", "TT05 quý", !f.HasQuarterly ? "none" : short_.Count > 0 ? "part" : "ok",
            !f.HasQuarterly ? $"Chưa có {range}/{now.Year}" : $"{all - short_.Count}/{all} tỉnh đủ {range}", string.Join(" ", notes), !f.HasQuarterly || short_.Count > 0 ? "Nạp tệp quý" : null);

        var without = f.WithoutHiv;
        yield return new("hiv", "HIV INFO", j.HivReason is not null ? "none" : without.Count > 0 ? "part" : "ok", j.HivReason ?? $"Có số đến {j.Data:dd/MM/yyyy}",
            j.HivReason is not null ? "Người mới phát hiện, 95 thứ nhất và 95 thứ hai." : without.Count > 0 ? $"Không có ca của {Named(without)}. Tổng có dấu *." : "Đủ người mới phát hiện và người còn sống.",
            j.HivReason is null ? null : "Nạp danh sách ca");

        var empty = f.WithoutEstimate();
        var none = empty.Where(e => !e.Conflict).Select(e => e.Province).ToList();
        var clash = empty.Where(e => e.Conflict).Select(e => e.Province).ToList();
        var older = f.Names.Where(p => f.Estimates[p].Number is { Year: { } y } && y != now.Year).ToList();
        var undated = f.Names.Where(p => f.Estimates[p].Number is { Year: null }).ToList();
        var lacking = new List<string>();
        if (none.Count > 0) lacking.Add($"Chưa có số của {Named(none)}.");
        if (clash.Count > 0) lacking.Add($"Có hai số khác nhau, chưa chọn: {Named(clash)}.");
        if (empty.Count > 0) lacking.Add($"95 thứ nhất của {j.Area.Name} để trống.");
        if (older.Count > 0) lacking.Add($"Dùng số của năm gần nhất trước {now.Year}: {Named(older)}.");
        if (undated.Count > 0) lacking.Add($"Dùng số chưa ghi năm: {Named(undated)}.");
        yield return new("goals", "Số người nhiễm ước tính", lacking.Count == 0 ? "ok" : none.Count == all ? "none" : "part", none.Count == all ? "Chưa có" : $"{all - empty.Count}/{all} tỉnh có số",
            lacking.Count == 0 ? $"Đủ số ước tính năm {now.Year}." : string.Join(" ", lacking), "Nhập tay hoặc nạp Excel");
    }

    // ---- Số người nhiễm ước tính theo tỉnh

    private sealed record RegionSaved(RegionArea Area, IReadOnlyDictionary<string, List<AnalysisBridge.StoredPlhiv>> Numbers, IReadOnlyList<AnalysisBridge.StoredPlhiv> Parts)
    {
        public PlhivChoice At(string province, int? year) => PlhivEstimate.Pick(Numbers[province].Select(e => e.Number).Where(n => n.Year == year));
    }

    private static RegionSaved RegionSavedOf(HeadDatabase db, Tier? tier)
    {
        var area = AreaOfRegion(tier);
        var all = AnalysisBridge.ReadPlhiv(db);
        return new(area, area.Provinces.ToDictionary(p => p.Name, p => AnalysisBridge.PlhivOf(all, p.Name), StringComparer.Ordinal),
            [.. all.Where(e => area.Provinces.Any(p => PlhivArea.IsPartOf(e.Area, p.Code)))]);
    }

    private JsonObject RegionGoalsJson(HeadDatabase db, Tier? tier)
    {
        var s = RegionSavedOf(db, tier);
        var year = time.GetUtcNow().AddHours(7).Year;
        var years = new[] { year - 1, year, year + 1 }.Concat(s.Numbers.Values.SelectMany(n => n).Select(e => e.Number.Year).OfType<int>()).Distinct().OrderDescending().ToList();
        var dated = new JsonArray();
        var used = new JsonArray();
        foreach (var p in s.Area.Provinces)
        {
            var own = s.Numbers[p.Name];
            foreach (var y in own.GroupBy(e => e.Number.Year).OrderByDescending(g => g.Key ?? 0))
            {
                var row = PlhivYearJson(y.Key, PlhivEstimate.Pick(y.Select(e => e.Number)), own);
                row["key"] = p.Name;
                dated.Add(row);
            }

            // Năm chưa có số: số mà báo cáo của năm đó sẽ dùng.
            foreach (var y in years.Where(y => !own.Exists(e => e.Number.Year == y)))
                if (PlhivEstimate.For(own.Select(e => e.Number), y) is { Number: { } n }) used.Add(new JsonObject { ["key"] = p.Name, ["year"] = y, ["text"] = $"Báo cáo dùng {Tt05Text.Number(n.Value)} ({(n.Year is { } from ? $"năm {from}" : "chưa ghi năm")})" });
        }

        return new JsonObject
        {
            ["province"] = s.Area.Name, ["region"] = true, ["scope"] = null,
            ["years"] = new JsonArray(years.Select(y => (JsonNode?)y).ToArray()), ["year"] = year,
            ["provinces"] = new JsonArray(s.Area.Provinces.Select(p => (JsonNode?)new JsonObject { ["name"] = p.Name, ["group"] = s.Area.Group(p.Name) }).ToArray()),
            ["plhiv"] = dated, ["used"] = used, ["plhivParts"] = PlhivParts(s.Parts),
            ["names"] = new JsonArray(), ["targets"] = new JsonArray(), ["groups"] = new JsonArray(), ["groupNames"] = new JsonArray(),
        };
    }

    private Func<ExportFile> PrepareRegionTemplate(HeadDatabase db, JsonNode? p, Tier? tier, string? folder)
    {
        var s = RegionSavedOf(db, tier);
        var year = p?["year"] is null ? time.GetUtcNow().AddHours(7).Year : EstimateYear(p);
        return () => new ExportFile("tt05Goals", $"So_uoc_tinh_{s.Area.File}_{year}.xlsx",
            Tt05GoalWorkbook.Region(s.Area.Name, year, [.. s.Area.Provinces.Select(x => (x.Name, s.At(x.Name, year).Number))]), 1, 0, folder);
    }

    private (IReadOnlyList<Tt05GoalItem> Items, IReadOnlyList<Tt05GoalError> Errors, Func<Tt05GoalItem, JsonObject?> Row) ReadRegionFile(Head.Domain.Tables.RawWorkbook book, RegionSaved s)
    {
        var (items, errors) = Tt05GoalFile.ReadRegion(book, [.. s.Area.Provinces.Select(p => p.Name)], s.Area.Name);
        return (items, errors, i =>
        {
            var saved = s.At(i.Key, i.Year);
            return ImportRow(i, Tt05GoalFile.RegionSheet, i.Key, saved.Number?.Value, saved.Number?.Source ?? "", saved.Conflict.Count > 0 ? saved : null);
        });
    }

    /// <summary>{ items: [{ kind: "plhiv", year, key: tỉnh, value, source }] }. Chỉ ghi số có năm, vào <c>plhiv.estimatesByYear</c>.</summary>
    private void SaveRegionGoals(HeadDatabase db, JsonNode? p, Tier? tier)
    {
        var s = RegionSavedOf(db, tier);
        if (p?["items"] is not JsonArray { Count: > 0 } items) throw new BridgeException("invalid_params", "Không có số nào cần lưu.");
        var now = time.GetUtcNow();
        var today = now.AddHours(7).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var changes = new List<(string Area, int? Year, PlhivEstimate? Number)>();
        var seen = new HashSet<(string, int)>();
        foreach (var item in items)
        {
            if (Field(item, "kind") != "plhiv") throw new BridgeException("invalid_params", "Tuyến này chỉ nhập số người nhiễm ước tính.");
            var province = Field(item, "key");
            if (!s.Area.Has(province)) throw new BridgeException("data.forbidden", "Địa bàn này không thuộc tuyến đang dùng.");
            var year = EstimateYear(item);
            var name = $"{province} năm {year}";
            var (value, source) = TypedNumber(item, name);
            if (!seen.Add((province, year))) throw new BridgeException("invalid_params", $"{name} gửi hai lần.");
            var saved = s.At(province, year);
            if (saved.Conflict.Count == 0 && saved.Number?.Value == value && (saved.Number?.Source ?? "") == source) continue;
            changes.Add((province, year, value is { } n ? new(year, n, source, today) : null));
        }

        if (changes.Count > 0) db.Settings.InTransaction(() => AnalysisBridge.WritePlhiv(db, changes, now));
    }
}
