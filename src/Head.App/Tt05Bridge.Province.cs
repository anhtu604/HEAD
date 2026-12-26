using System.Globalization;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Nd30;
using Head.Export.Tt05;
using Head.Session;

namespace Head.App;

/// <summary>
/// Báo cáo Word tuyến Tỉnh (G15): <c>tt05.provinceCheck</c> { year, months, cut } cho hộp thoại, <c>tt05.exportProvince</c> cùng tham số.
/// Phần này của tuyến Tỉnh, kiểm ở đây; Viện và Trung ương ở <c>Tt05Bridge.Region.cs</c>. Luôn lấy toàn tỉnh: không đọc bộ lọc nào của màn hình, tham số lạ bị bỏ qua. Không bắt buộc có tệp
/// TT05 hay HIV INFO, chỉ cần một trong hai hoặc báo cáo năm.
/// </summary>
internal sealed partial class Tt05Bridge
{
    private sealed record ProvinceJob(Tt05ProvinceInput Input, Tt05ProvinceFigures Figures, Tt05RegionInput Region, Model Model, string FileName,
        IReadOnlyList<int> Years, DateOnly? Data, string? HivReason);

    private static CatalogProvince ReportProvince(Tier? tier)
    {
        if (tier?.Id != TierIds.Province) throw new BridgeException("data.forbidden", "Báo cáo Word, chỉ tiêu năm dùng ở tuyến Tỉnh.");
        return AreaCatalog.Default.Provinces.FirstOrDefault(p => p.Code == tier.Area.ProvinceCode)
            ?? throw new BridgeException("data.forbidden", "Chưa chọn tỉnh ở Tuyến và địa bàn.");
    }

    private Func<ProvinceJob> PrepareProvince(SessionToken token, HeadDatabase db, JsonNode? p, Tier? tier)
    {
        var own = ReportProvince(tier);
        var name = TierScope.ProvinceShortName(own.Name);
        var (asked, months, wanted) = PeriodAsked(p);
        var load = PrepareModel(token, db, national: false, allowEmpty: true);
        var today = DateOnly.FromDateTime(time.GetUtcNow().AddHours(7).Date);
        var hiv = db.Datasets.Active(DatasetKinds.HivInfo) is null ? null : analysis.HivLoader(db, token, tier, today);
        var populations = AnalysisBridge.ReadPopulationOverrides(db);
        var plhiv = AnalysisBridge.PlhivOf(AnalysisBridge.ReadPlhiv(db), name).Select(e => e.Number).ToList();
        var targets = ReadTargets(db).Where(t => t.Province == own.Code).ToList();
        var hidden = Hidden(db);
        // Đọc cùng lúc với PrepareModel nên đúng là ngưỡng đã dùng để kiểm tra.
        var limits = ReadLimits(db);
        return () =>
        {
            var model = load();
            var loaded = hiv?.Invoke();
            scope.EnsureValid(token);
            var unit = new Tt05UnitKey(name, null);
            var series = model.Analytics.Series;
            var quarters = model.Periods.Where(q => Enumerable.Range(1, 9).Any(t => series.Has(unit, q, $"Bảng {t}"))).ToList();
            var people = loaded?.Scoped ?? [];
            var plan = PlanOf(asked, months, wanted, quarters, people.Count == 0 ? null : loaded, model.Annual.Years, hiv is not null, name, today);

            var former = Tt05Estimates.Former(name);
            var input = new Tt05ProvinceInput
            {
                Province = name, Key = name, City = own.Name.StartsWith("Thành phố", StringComparison.OrdinalIgnoreCase), Now = plan.Now, Cut = plan.Cut,
                Hiv = plan.HivReason is null ? AnalysisBridge.ProvinceHiv(loaded!, populations) : null,
                Quarterly = model.Analytics, Annual = model.Annual, Estimates = model.Estimates,
                Targets = targets.GroupBy(t => t.Year).ToDictionary(g => g.Key, g => Enumerable.Range(1, Tt05Goals.Names.Count).Select(i => g.FirstOrDefault(t => t.Row == i)?.Value).ToArray()),
                Plhiv = plhiv, Regions = former,
            };
            var figures = new Tt05ProvinceFigures(input);
            // Excel dùng phép tính của Viện và Trung ương trên một tỉnh cho so cùng kỳ, theo quý và phát hiện.
            var region = Tt05RegionInput.Of(input, own.Name, own.Code) with { Flags = model.Flags, Hidden = hidden, Rules = limits.Rules, RuleProblems = limits.Problems };
            scope.EnsureValid(token);
            var file = $"{Nd30Tier.FileSlug(name)}_{(plan.Now.IsYear ? "nam" : $"{3 * plan.Now.To}_thang")}_{plan.Now.Year}.docx";
            return new(input, figures, region, model, file, plan.Years, plan.Data, plan.HivReason);
        };
    }

    /// <summary>Kỳ người dùng chọn; bỏ trống thì chọn theo số liệu đang có.</summary>
    private static (int? Year, int? Months, DateOnly? Cut) PeriodAsked(JsonNode? p)
    {
        int? asked = p?["year"] is JsonValue y && y.TryGetValue<int>(out var year) ? year : null;
        int? months = p?["months"] is JsonValue m && m.TryGetValue<int>(out var count) ? count : null;
        if (asked is < Tt05GoalFile.MinYear or > Tt05GoalFile.MaxYear || months is not (null or 3 or 6 or 9 or 12)) throw new BridgeException("invalid_params", "Kỳ báo cáo không hợp lệ.");
        DateOnly? wanted = Field(p, "cut") is { Length: > 0 } text
            ? DateOnly.TryParseExact(text, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : throw new BridgeException("invalid_params", "Ngày chốt không hợp lệ.")
            : null;
        return (asked, months, wanted);
    }

    private sealed record ReportPlan(Tt05Span Now, DateOnly Cut, DateOnly? Data, string? HivReason, IReadOnlyList<int> Years);

    /// <summary>Kỳ báo cáo, ngày chốt HIV INFO và lý do không dùng được HIV INFO, chung cho cả ba tuyến.</summary>
    /// <param name="loaded">Danh sách ca đã nạp; null khi chưa có tệp hoặc tệp không có ca của địa bàn.</param>
    private static ReportPlan PlanOf(int? asked, int? months, DateOnly? wanted, IReadOnlyList<Tt05Period> quarters, LoadedAnalysis? loaded,
        IEnumerable<int> annual, bool hasFile, string area, DateOnly today)
    {
        DateOnly? data = loaded is null ? null
            : DateOnly.TryParseExact(loaded.Info.ExportDate, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day) ? day : loaded.Intake.DefaultCutoff;
        var latest = quarters.Count > 0 ? quarters[^1] : data is { } at ? Finished(at) : new Tt05Period(annual.DefaultIfEmpty(today.Year - 1).Max(), 4);
        var reportYear = asked ?? latest.Year;
        var length = months ?? 3 * (reportYear == latest.Year ? latest.Quarter : quarters.Where(q => q.Year == reportYear).Select(q => q.Quarter).DefaultIfEmpty(4).Max());
        var end = new DateOnly(reportYear, length, DateTime.DaysInMonth(reportYear, length));

        // Danh sách ca phải có số trong năm báo cáo; tệp cũ hơn thì các mục HIV INFO để trống, không lấy số năm trước thay vào.
        string? reason = !hasFile ? "Chưa nạp" : loaded is null ? $"Tệp HIV INFO không có ca của {area}" : null;
        if (reason is null && data!.Value.Year < reportYear) reason = $"Tệp chỉ có số đến {data:dd/MM/yyyy}";
        var last = reason is null && data < end ? data.Value : end;
        var cut = wanted ?? last;
        if (cut.Year != reportYear || cut > last) throw new BridgeException("invalid_params", $"Ngày chốt phải từ 01/01/{reportYear} đến {last:dd/MM/yyyy}.");
        return new(Tt05Span.FromStart(reportYear, length / 3), cut, data, reason,
            [.. quarters.Select(q => q.Year).Concat(annual).Concat(data is { } x ? [x.Year, x.Year - 1] : []).Append(reportYear).Distinct().OrderDescending()]);
    }

    /// <summary>Quý gần nhất đã hết trước ngày dữ liệu.</summary>
    private static Tt05Period Finished(DateOnly at)
    {
        var next = at.AddDays(1);
        var quarter = (next.Month - 1) / 3;
        return quarter == 0 ? new(next.Year - 1, 4) : new(next.Year, quarter);
    }

    private Func<ExportFile> PrepareProvinceExport(SessionToken token, HeadDatabase db, JsonNode? p, Tier? tier, string? folder)
    {
        var format = FormatAsked(p);
        var job = PrepareProvince(token, db, p, tier);
        var created = (double)time.GetUtcNow().ToUnixTimeMilliseconds();
        return () =>
        {
            var done = job();
            if (!Ready(done)) throw new BridgeException("data.missing", "Chưa có nguồn nào để lập báo cáo. Nạp tệp TT05, báo cáo năm hoặc HIV INFO.");
            if (format == ReportFormat.Word) return ReportFile(token, format, done.FileName, new ProvinceReport(done.Input, done.Figures).Render(created), folder);
            var figures = new Tt05RegionFigures(done.Region);
            var heading = RegionHeading.Of(null) with { HivReason = done.HivReason };
            var own = new ReportProvince(done.Input, done.Figures);
            return ReportFile(token, format, done.FileName, format == ReportFormat.Excel ? new ReportWorkbook(done.Region, figures, heading, own).Render(created) : new ReportDeck(done.Region, figures, heading, own).Render(created), folder);
        };
    }

    private enum ReportFormat { Word, Excel, PowerPoint }

    /// <summary>Dạng tệp của báo cáo; bỏ trống là Word.</summary>
    private static ReportFormat FormatAsked(JsonNode? p) => p?["format"] is null ? ReportFormat.Word : Field(p, "format") switch
    {
        "word" => ReportFormat.Word,
        "excel" => ReportFormat.Excel,
        "pptx" => ReportFormat.PowerPoint,
        _ => throw new BridgeException("invalid_params", "Dạng tệp không hợp lệ."),
    };

    private ExportFile ReportFile(SessionToken token, ReportFormat format, string word, byte[] bytes, string? folder)
    {
        scope.EnsureValid(token);
        return new ExportFile("tt05Province", Path.ChangeExtension(word, format switch { ReportFormat.Word => ".docx", ReportFormat.Excel => ".xlsx", _ => ".pptx" }), bytes, 1, 0, folder);
    }

    private static bool Ready(ProvinceJob j) => j.Figures.HasQuarterly || j.Figures.Epi is not null || j.Figures.HasAnnual;

    private Func<JsonNode?> PrepareProvinceCheck(SessionToken token, HeadDatabase db, JsonNode? p, Tier? tier)
    {
        var job = PrepareProvince(token, db, p, tier);
        var hidden = Hidden(db);
        return () =>
        {
            var done = job();
            var flag = done.Model.Flags.Count(done.Figures.Used, hidden);
            var reply = CheckJson(done.Input.Now, done.Input.Cut, done.Data, done.HivReason, done.Years, Ready(done), done.FileName, SourceRows(done));
            reply["province"] = done.Input.Province;
            reply["place"] = done.Input.City ? "Thành phố" : "Tỉnh";
            reply["flags"] = flag?.Count ?? 0;
            reply["flagFile"] = flag?.File;
            reply["manual"] = (done.HivReason is not null && done.Figures.Cascade()[2].Has ? "Mục tiêu 95 thứ ba vẫn tính được từ TT05. " : "") + "Giám sát trọng điểm, nhiễm mới, dự án và kiến nghị do đơn vị bổ sung sau khi xuất.";
            return reply;
        };
    }

    /// <summary>Phần chung của câu trả lời cho hộp thoại Xuất Word.</summary>
    private static JsonObject CheckJson(Tt05Span now, DateOnly cut, DateOnly? data, string? hivReason, IReadOnlyList<int> years, bool ready, string fileName, IEnumerable<SourceState> sources)
    {
        var end = new DateOnly(now.Year, 3 * now.To, DateTime.DaysInMonth(now.Year, 3 * now.To));
        return new JsonObject
        {
            ["years"] = new JsonArray(years.Select(y => (JsonNode?)y).ToArray()),
            ["year"] = now.Year, ["months"] = 3 * now.To,
            ["cut"] = Iso(cut), ["cutMin"] = $"{now.Year}-01-01", ["cutMax"] = Iso(hivReason is null && data < end ? data.Value : end), ["hasHiv"] = hivReason is null,
            ["quarterEnd"] = $"Quý {Roman(now.To)} của TT05 kết thúc ngày 14/{3 * now.To:00}/{now.Year}.",
            ["ready"] = ready, ["fileName"] = fileName,
            ["sources"] = new JsonArray(sources.Select(r => (JsonNode?)new JsonObject
            {
                ["id"] = r.Id, ["name"] = r.Name, ["level"] = r.Level, ["state"] = r.State, ["note"] = r.Note, ["action"] = r.Action,
            }).ToArray()),
        };
    }

    private sealed record SourceState(string Id, string Name, string Level, string State, string Note, string? Action);

    /// <summary>Từng nguồn: có gì, thiếu gì, phần nào của báo cáo sẽ để trống. <c>level</c>: ok, part hoặc none.</summary>
    private static IEnumerable<SourceState> SourceRows(ProvinceJob j)
    {
        var (f, now) = (j.Figures, j.Input.Now);
        static string Names(IEnumerable<Tt05Period> q) => string.Join(", ", q.Select(x => $"quý {Roman(x.Quarter)}/{x.Year}"));

        // Quý trước kỳ báo cáo cũng cần: bảng 12 nhóm dùng 4 quý liền nhau, bảng cả năm dùng năm trước.
        var need = now.Quarters.Concat(Enumerable.Range(0, 4).Select(now.End.Back)).Concat(f.CoverageYear.Quarters).Distinct().Order().ToList();
        var before = need.Where(q => !now.Quarters.Contains(q) && !f.HasQuarter(q)).ToList();
        var inside = f.MissingQuarters;
        var notes = new List<string>();
        if (!f.HasQuarterly) notes.Add("Can thiệp giảm hại, xét nghiệm, điều trị, PrEP, chỉ tiêu và 95 thứ ba.");
        else
        {
            if (inside.Count > 0) notes.Add($"Số cộng cả kỳ có dấu *, chỉ gồm các quý đã có. Tiến độ các dòng cộng quý để trống.");
            if (before.Count > 0) notes.Add($"Thiếu {Names(before)}: ảnh hưởng số năm {f.CoverageYear.Year} và bảng 12 nhóm 4 quý.");
            if (f.Facilities.Count == 0) notes.Add("Bảng ARV theo cơ sở: cần tệp liệt kê cơ sở.");
            if (notes.Count == 0) notes.Add("Không thiếu quý trong kỳ báo cáo.");
        }

        var range = now.Single ? "quý I" : $"quý I–{Roman(now.To)}";
        yield return new("quarterly", "TT05 quý", !f.HasQuarterly ? "none" : inside.Count > 0 || before.Count > 0 ? "part" : "ok",
            !f.HasQuarterly ? $"Chưa có {range}/{now.Year}" : inside.Count > 0 ? "Thiếu " + Names(inside) : $"Đủ {range}", string.Join(" ", notes),
            !f.HasQuarterly || inside.Count > 0 || before.Count > 0 || f.Facilities.Count == 0 ? "Nạp tệp quý" : null);

        var due = now.IsYear ? now.Year : now.Year - 1;
        yield return new("annual", "TT05 năm", !f.HasAnnual ? "none" : f.AnnualYear < due ? "part" : "ok", f.HasAnnual ? $"Có năm {f.AnnualYear}" : "Chưa nạp",
            !f.HasAnnual ? $"Viêm gan C, mạng lưới, BHYT, ngân sách năm {due}." : f.AnnualYear < due ? $"Chưa có năm {due}. Báo cáo dùng năm {f.AnnualYear} và ghi rõ năm." : "Đủ số viêm gan C, mạng lưới, BHYT và ngân sách.",
            f.HasAnnual && f.AnnualYear >= due ? null : "Nạp báo cáo năm");

        yield return new("hiv", "HIV INFO", j.HivReason is null ? "ok" : "none", j.HivReason ?? $"Có số đến {j.Data:dd/MM/yyyy}",
            j.HivReason is null ? "Đủ phần tình hình dịch." : "Tình hình dịch, chỉ tiêu 6 và hai mục tiêu 95 đầu.", j.HivReason is null ? null : "Nạp danh sách ca");

        var set = j.Input.Targets.GetValueOrDefault(now.Year)?.Count(v => v is not null) ?? 0;
        var groups = f.GroupEstimates.Count(g => g.Value is not null);
        var covered = Tt05Estimates.Groups.Count(g => f.Estimate(f.CoverageYear.Year, g.Id) is not null);
        var lacking = new List<string>();
        if (set < Tt05Goals.Names.Count) lacking.Add(set == 0 ? $"Chỉ tiêu năm {now.Year} và cột tiến độ." : $"{Tt05Goals.Names.Count - set} dòng chưa có chỉ tiêu năm {now.Year}.");
        if (f.PlhivConflict.Length > 0) lacking.Add(f.PlhivConflict + " 95 thứ nhất để trống.");
        else if (f.Plhiv is null) lacking.Add("Số người nhiễm ước tính và 95 thứ nhất.");
        else if (f.Plhiv.Year != now.Year) lacking.Add($"Số người nhiễm ước tính dùng số {(f.Plhiv.Year is { } py ? $"năm {py}" : "chưa ghi năm")}.");
        if (groups < 4) lacking.Add(groups == 0 ? "Ước tính 4 nhóm nguy cơ." : $"Ước tính của {4 - groups} nhóm nguy cơ.");
        if (covered < 4) lacking.Add($"Độ bao phủ giảm hại {f.CoverageYear.Year} của {4 - covered} nhóm.");
        var nothing = set == 0 && f.Plhiv is null && f.PlhivConflict.Length == 0 && groups == 0;
        yield return new("goals", "Chỉ tiêu, ước tính", lacking.Count == 0 ? "ok" : nothing ? "none" : "part",
            lacking.Count == 0 ? "Đã nhập đủ" : nothing ? "Chưa có" : "Còn thiếu",
            lacking.Count == 0 ? "Đủ chỉ tiêu và số ước tính." : string.Join(" ", lacking), "Nhập tay hoặc nạp Excel");
    }

    private static string Iso(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    private static string Roman(int quarter) => quarter switch { 1 => "I", 2 => "II", 3 => "III", _ => "IV" };
}
