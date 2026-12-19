using System.Text.Json.Nodes;
using Head.Engine.Dates;
using Head.Engine.Issues;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Tiers;
using Head.Export.Xlsx;

namespace Head.App;

internal sealed partial class AnalysisBridge
{
    private static readonly string[] GroupsReview = ["Thiếu/sai ngày XNKĐ", "Lỗi logic", "Địa bàn", "Tử vong thiếu ngày",
        "Định dạng ngày", "Nghi trùng", "Cờ HIV INFO", "Trùng giấy tờ", "Vấn đề"];
    private static readonly string[] ActionsReview = [
        "Đối chiếu phiếu khẳng định, sửa ngày XNKĐ", "Đối chiếu hồ sơ gốc, sửa trường mâu thuẫn",
        "Xác minh và chọn lại xã hiện tại", "Xác minh ngày tử vong với sổ A6",
        "Sửa ngày về dd/mm/yyyy", "Đối chiếu các dòng cùng nhóm trước khi xác nhận ca phụ",
        "Rà cờ nghi trùng trên HIV INFO", "Xác minh giấy tờ với hồ sơ gốc", "Kiểm tra cảnh báo ở màn Vấn đề"];
    private sealed record ReviewRow(CaseRecord Record)
    {
        public Dictionary<int, HashSet<string>> Findings { get; } = [];
        public void Add(int group, string note)
        {
            if (!Findings.TryGetValue(group, out var notes)) Findings[group] = notes = [];
            notes.Add(note);
        }
    }

    private sealed record UnitReview(string Label, int Total, int[] Counts, List<ReviewRow> Rows)
    {
        public double Rate => (double)Rows.Count / Total;
        public static UnitReview From(IGrouping<string, ReviewRow> group)
        {
            var rows = group.Where(r => r.Findings.Count > 0).ToList();
            var counts = new int[GroupsReview.Length];
            foreach (var row in rows)
                foreach (var key in row.Findings.Keys) counts[key]++;
            return new(group.Key, group.Count(), counts, rows);
        }
    }

    private sealed record ReviewData(List<UnitReview> Units, List<UnitReview> Years, double Mean, double Threshold, string Period);

    private static ReviewData BuildReview(LoadedAnalysis data, AnalysisRequest request, PhcrSettings phcr, DateOnly today)
    {
        var (records, cutoff, period, _, _) = Filter(data, request, today);
        var context = QualityContext.Create(cutoff, period, today);
        var rows = records.Raw.ToDictionary(r => r.Src, r => new ReviewRow(r));
        foreach (var r in records.Analysis)
        {
            if (!rows.TryGetValue(r.Src, out var row)) rows[r.Src] = row = new(r);
            var life = CaseLife.AtCutoff(r, context.LifeCutoff);
            if (r.DxDate is null) row.Add(0, GroupsReview[0]);
            if (life != LifeState.Out && (r.Commune == RecordNormalizer.UnknownPlace || r.Region == "Chưa mapping"))
                row.Add(2, "Thiếu xã hoặc chưa mapping");
            if (life == LifeState.Unknown) row.Add(3, GroupsReview[3]);
        }
        foreach (var warning in data.Intake.DateFormatWarnings)
            foreach (var r in records.Raw)
                if (ViDateParser.DetectFormatIssue(data.Quality.Value(r, warning.ColumnName)) is not null)
                    rows[r.Src].Add(4, warning.Label);

        foreach (var item in data.Quality.ListItems(context, data.State))
        {
            var group = item.Id switch
            {
                "suspect" => 5, "suspectFlag" => 6, "cccdConflict" => 7,
                _ when item.Id.StartsWith("logic.", StringComparison.Ordinal) => 1,
                _ => -1,
            };
            if (group < 0) continue;
            foreach (var r in QualityAggregator.Select(item, records, context, data.State))
            {
                var detail = item.Label;
                if (group == 5 && data.Details.SuspectBySrc.TryGetValue(r.Src, out var suspect))
                    detail += " · dòng liên quan " + string.Join(", ", suspect.PartnersOf(r.Src).Where(m => rows.ContainsKey(m.Src)).Select(m => m.Src));
                rows[r.Src].Add(group, detail);
            }
        }
        foreach (var issue in FindIssues(data, request, phcr, today).Issues)
            foreach (var r in issue.Subset)
                if (rows.TryGetValue(r.Src, out var row)) row.Add(8, IssueLabel(issue));

        var units = rows.Values.GroupBy(x => data.Tier?.Id is TierIds.Province or TierIds.Commune
                ? x.Record.Commune : x.Record.Province)
            .Select(UnitReview.From).OrderByDescending(u => u.Rate).ThenBy(u => u.Label).ToList();
        var mean = units.Select(u => u.Rate).DefaultIfEmpty().Average();
        var sd = Math.Sqrt(units.Select(u => Math.Pow(u.Rate - mean, 2)).DefaultIfEmpty().Average());
        List<UnitReview> years = data.Tier?.Id == TierIds.Institute
            ? rows.Values.GroupBy(x => x.Record.Year.Length > 0 ? x.Record.Year : "Không rõ")
                .Select(UnitReview.From).OrderBy(u => u.Label).ToList() : [];
        return new(units, years, mean, mean + sd, Head.Engine.Filters.ReportPeriods.PeriodLabel(period, cutoff)
            + " · Ngày chốt " + Iso(cutoff ?? context.LifeCutoff) + (data.Stamp == RawStamp ? " · " + RawNote : ""));
    }

    private static string[] ReviewCells(LoadedAnalysis data, ReviewRow row)
    {
        var r = row.Record;
        var map = data.Intake.Map;
        string Value(string col) => data.Quality.Value(r, col);
        var groups = row.Findings.Keys.Order().ToList();
        return [r.Src.ToString(System.Globalization.CultureInfo.InvariantCulture), Value(map.PatientCode), Value(map.Name),
            Value(map.Birth), Value(map.Sex), r.Province, r.Commune, Value(map.Dx),
            string.Join(" · ", groups.Select(g => GroupsReview[g])), string.Join(" · ", groups.SelectMany(g => row.Findings[g])),
            string.Join(" · ", groups.Select(g => ActionsReview[g])) + " trên HIV INFO", "", ""];
    }

    private static JsonObject ReviewJson(LoadedAnalysis data, AnalysisRequest request, PhcrSettings phcr, DateOnly today, JsonNode? p)
    {
        var area = p?["unit"]?.GetValue<string>();
        if (data.Tier is null || (area != null && data.Tier.Config?.AllowIdentified != true))
            throw new BridgeException("analysis.forbidden", "Tuyến này không được xem hồ sơ.");
        var review = BuildReview(data, request, phcr, today);
        JsonNode Summary(UnitReview u) => new JsonObject
        {
            ["label"] = u.Label, ["total"] = u.Total, ["affected"] = u.Rows.Count,
            ["counts"] = Array(u.Counts.Select(c => (JsonNode?)c)),
        };
        var details = data.Tier.Id == TierIds.Commune || area != null
            ? review.Units.Where(u => area == null || u.Label == area).SelectMany(u => u.Rows)
                .OrderBy(r => r.Findings.Keys.Min()).ThenBy(r => r.Record.Src).ToList() : [];
        return new JsonObject
        {
            ["groups"] = Array(GroupsReview.Select(g => (JsonNode?)g)),
            ["units"] = Array(review.Units.Select(Summary)), ["years"] = Array(review.Years.Select(Summary)),
            ["mean"] = review.Mean, ["threshold"] = review.Threshold, ["period"] = review.Period,
            ["size"] = details.Count, ["rows"] = Array(details.Skip(Math.Max(0, p?["offset"]?.GetValue<int>() ?? 0)).Take(50)
                .Select(r => (JsonNode?)Array(ReviewCells(data, r).Select(s => (JsonNode?)s)))),
        };
    }

    private static ExportFile ReviewExport(LoadedAnalysis data, AnalysisRequest request, PhcrSettings phcr, DateOnly today,
        JsonNode? p, string? folder)
    {
        var tier = data.Tier ?? throw new BridgeException("analysis.forbidden", "Chưa chọn tuyến.");
        var review = BuildReview(data, request, phcr, today);
        var meta = TierScope.Meta(tier, tier.Id == TierIds.Institute);
        const string note = "Tỷ lệ trên số dòng trong phạm vi sau lọc. Một hồ sơ có nhiều vấn đề chỉ tính một lần trong tổng.";
        static IReadOnlyList<XlsxCell?> Row(params string[] cells) => [.. cells.Select(v => (XlsxCell?)XlsxCell.Str(v))];
        if (tier.Id == TierIds.Institute)
        {
            if (p?["units"] != null || p?["identified"]?.GetValue<bool>() == true)
                throw new BridgeException("analysis.forbidden", "Viện chỉ xuất được số tổng hợp.");
            XlsxSheet Summary(string name, List<UnitReview> units, bool province)
            {
                List<IReadOnlyList<XlsxCell?>> rows = [Row(review.Period), Row(note),
                    Row("Hỗ trợ khi tỷ lệ > trung bình cộng tỷ lệ tỉnh + 1 độ lệch chuẩn tổng thể", $"{review.Threshold:P2}"),
                    Row([name, "Số hồ sơ", "Có vấn đề", "Tỷ lệ", .. GroupsReview, .. province ? new[] { "Chênh (điểm %)", "Cần hỗ trợ" } : System.Array.Empty<string>()])];
                foreach (var u in units)
                {
                    List<XlsxCell?> cells = [u.Label, XlsxCell.Num(u.Total), XlsxCell.Num(u.Rows.Count), XlsxCell.Num(u.Rate, "0.00%")];
                    cells.AddRange(u.Counts.Select(n => (XlsxCell?)XlsxCell.Num((double)n / u.Total, "0.00%")));
                    if (province)
                    {
                        cells.Add(XlsxCell.Num((u.Rate - review.Mean) * 100));
                        cells.Add(u.Rate > review.Threshold ? "Có" : "");
                    }
                    rows.Add(cells);
                }
                return new(name, rows, [.. Enumerable.Repeat(24d, 15)]);
            }
            return new("reviewSummary", "Tong_hop_ra_soat.xlsx", XlsxWriter.Write([Summary("Tỉnh", review.Units, true),
                Summary("Năm phát hiện", review.Years, false)]), 2, review.Units.Count, folder);
        }

        if (tier.Config?.AllowIdentified != true) throw new BridgeException("analysis.forbidden", "Không được xuất định danh.");
        var selected = p?["units"]?.AsArray().Select(n => n!.GetValue<string>()).ToHashSet();
        var files = new List<ExportFile>();
        foreach (var u in review.Units.Where(u => selected == null || selected.Contains(u.Label)))
        {
            var sheets = new List<XlsxSheet>();
            if (tier.Id != TierIds.Commune)
            {
                List<IReadOnlyList<XlsxCell?>> summary = [Row(u.Label), Row(review.Period), Row(note),
                    Row("Số hồ sơ", $"{u.Total}"), Row("Nhóm", "Số hồ sơ", "Tỷ lệ")];
                void Count(string label, int n) => summary.Add([label, XlsxCell.Num(n), XlsxCell.Num((double)n / u.Total, "0.00%")]);
                Count("Có ít nhất một vấn đề", u.Rows.Count);
                for (var i = 0; i < GroupsReview.Length; i++) Count(GroupsReview[i], u.Counts[i]);
                sheets.Add(new("Tổng hợp", summary, [42, 16, 16]));
            }
            List<IReadOnlyList<XlsxCell?>> list = [Row("Dòng", "Mã HIV INFO", "Họ tên", "Năm sinh", "Giới tính", "Tỉnh", "Xã",
                "Ngày XNKĐ", "Nhóm vấn đề", "Mô tả", "Cách xử lý", "Kết quả rà soát", "Ghi chú")];
            foreach (var r in u.Rows.OrderBy(r => r.Findings.Keys.Min())) list.Add(Row(ReviewCells(data, r)));
            sheets.Add(new("Danh sách", list, [10, 18, 26, 12, 12, 24, 26, 16, 36, 64, 72, 24, 32]));
            var safe = new string(u.Label.Where(c => char.IsLetterOrDigit(c) || c == ' ').Take(70).ToArray()).Trim();
            files.Add(new("review", $"Ra_soat_{safe}.xlsx", XlsxWriter.Write(sheets), sheets.Count, u.Rows.Count,
                folder, true, tier.Id, meta.ShortLabel));
        }
        if (files.Count == 0 || (selected != null && selected.Count != files.Count))
            throw new BridgeException("invalid_params", "Chọn đơn vị trong phạm vi đang xem.");
        return files[0] with { Additional = files.Skip(1).ToList() };
    }
}
