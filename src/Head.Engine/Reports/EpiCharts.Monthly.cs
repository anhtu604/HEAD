using Head.Engine.Text;
using System.Text.Json.Nodes;
using Head.Engine.Classification;
using Head.Engine.Filters;
using Head.Engine.Records;

namespace Head.Engine.Reports;

public static partial class EpiCharts
{
    // LECH-35. Dùng cùng hai tập ca với monthlyPeriod, không dùng năm so sánh của báo cáo.
    public static Dictionary<string, JsonObject> ForReport(ChartInputs input)
    {
        var charts = Epidemic(input);
        var records = input.Records;
        var period = records.Period;
        if (period.Y1 <= 0 || period.Y1 != period.Y2)
        {
            return charts;
        }

        charts.Remove("trend");
        var months = ReportPeriods.Months(period);
        var periodNote = charts["monthlyPeriod"]["periodNote"]!.GetValue<string>();
        const string unknown = HivClassifier.Unknown;
        void Area(string id, string title, Func<CaseRecord, string> select, IReadOnlyList<string> groups,
            IReadOnlyList<string> colors, bool deaths = false)
        {
            var counts = new Dictionary<(string, int), int>();
            foreach (var row in deaths ? records.PeriodDeaths : records.PeriodNew)
            {
                if ((deaths ? row.DeathMonth : row.Month) is not { } month)
                {
                    continue;
                }

                var group = select(row);
                var key = (groups.Contains(group) ? group : unknown, month);
                counts[key] = counts.GetValueOrDefault(key) + 1;
            }

            var series = new JsonArray();
            foreach (var (group, index) in groups.Append(unknown).Select((g, i) => (g, i)))
            {
                var values = months.Select(m => counts.GetValueOrDefault((group, m))).ToList();
                if (values.Any(v => v > 0))
                {
                    series.Add(Series(group, group == unknown ? O.Grey : colors[index], Nums(values)));
                }
            }

            charts[id] = new JsonObject
            {
                ["id"] = id, ["type"] = "area", ["title"] = $"{title} theo tháng, năm {period.Y1}",
                ["labels"] = Strs(months.Select(m => $"Tháng {m}")), ["series"] = series,
                ["yTitle"] = "Số ca", ["periodNote"] = periodNote,
            };
            if (deaths && input.Analysis.UnknownDeath > 0)
            {
                charts[id]["warnNote"] = $"{W(input.Analysis.UnknownDeath)} ca tử vong không rõ ngày, không xếp được theo tháng";
            }
        }

        Area("sexNew", "Ca mới theo giới tính", r => r.Sex, ["Nam", "Nữ"], [O.Blue, O.Magenta]);
        Area("ageChart", "Ca mới theo nhóm tuổi", r => r.Age, HivClassifier.AgeGroups, Scale(HivClassifier.AgeGroups.Count));
        Area("routeChart", "Ca mới theo đường lây", r => r.Route, [.. HivClassifier.RouteGroups.Where(g => g != unknown)],
            [.. HivClassifier.RouteGroups.Select(g => RouteColors[g])]);
        Area("deadAge", "Tử vong theo nhóm tuổi", r => r.DeathAge, DeathAgeGroups, Scale(DeathAgeGroups.Length), deaths: true);
        const string hetero = "Tình dục khác giới";
        const string other = "Các nhóm còn lại";
        Area("riskTrend", "Ca mới theo nhóm đối tượng", r => r.Risk == unknown ? unknown
            : HivClassifier.IsMsm(r.Risk) ? "MSM" : r.Risk.Contains(hetero, StringComparison.OrdinalIgnoreCase) ? hetero : other,
            [hetero, "MSM", other], [O.Orange, O.Aqua, O.Violet]);
        var top = records.PeriodNew.GroupBy(r => r.Risk).Where(g => g.Key != unknown && g.Key != OtherRisks)
            .OrderByDescending(g => g.Count()).ThenBy(g => g.Key, ViCollation.Instance).Take(5).Select(g => g.Key).ToList();
        Area("riskTrend2", "Ca mới theo nhóm đối tượng", r => r.Risk == unknown || top.Contains(r.Risk) ? r.Risk : OtherRisks,
            [.. top, OtherRisks], [O.Blue, O.Orange, O.Aqua, O.Magenta, O.Violet, O.Navy]);

        var places = records.PeriodNew.Where(r => r.Commune != RecordNormalizer.UnknownPlace)
            .GroupBy(r => r.CommuneKey).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, ViCollation.Instance).Take(5).ToList();
        charts["communeTrend"] = new JsonObject
        {
            ["id"] = "communeTrend", ["type"] = "hbar", ["title"] = "Xã, phường có nhiều ca mới nhất trong kỳ",
            ["periodNote"] = periodNote, ["yTitle"] = "Số ca",
            ["labels"] = Strs(places.Select(g => input.Vien ? g.Key.Replace("|", " · ", StringComparison.Ordinal) : AfterBar(g.Key))),
            ["series"] = new JsonArray(Series("Mới phát hiện", Total, Nums(places.Select(g => g.Count())))),
        };
        return charts;
    }
}
