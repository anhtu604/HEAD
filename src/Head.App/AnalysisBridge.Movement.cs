using System.Text.Json.Nodes;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Reports;

namespace Head.App;

internal sealed partial class AnalysisBridge
{
    private static NewCaseMovement? Movement(Tier? tier, EpiAggregate epi, ReportPeriod period, DateOnly? cutoff)
    {
        var years = ReportPeriods.Years(period, cutoff);
        // Như nhãn phần trăm của "Hai năm cuối kỳ" (EpiCharts periodCompare).
        var comparable = years.Count < 2
            || !(period.Comparison == PeriodComparison.Full && years[^1] == ReportPeriods.PartialCutoffYear(cutoff));
        var area = tier?.Id switch
        {
            TierIds.Commune => NewCaseMovement.Area.None,
            TierIds.Institute or TierIds.Central => NewCaseMovement.Area.Province,
            _ => NewCaseMovement.Area.Commune,
        };
        return NewCaseMovement.Compute(epi, years, comparable, area);
    }

    private static JsonObject? MovementJson(NewCaseMovement? m) => m is null ? null : new JsonObject
    {
        ["previous"] = m.Previous, ["year"] = m.Year, ["before"] = m.Before, ["after"] = m.After, ["comparable"] = m.Comparable,
        ["groups"] = new JsonArray([.. m.Groups.Select(g => (JsonNode?)new JsonObject
        {
            ["id"] = g.Id, ["label"] = g.Label,
            ["rows"] = new JsonArray([.. g.Rows.Select(r => (JsonNode?)new JsonObject
            {
                ["label"] = r.Label, ["before"] = r.Before, ["after"] = r.After, ["unknown"] = r.Unknown,
            })]),
        })]),
    };

    /// <summary>Excel của thẻ: bảng đủ mọi cách chia; biểu đồ vẽ hai năm theo nhóm đối tượng (cách chia đầu tiên).</summary>
    private static ChartSheet MovementSheet(NewCaseMovement? m, ReportPeriod period, DateOnly? cutoff)
    {
        if (m is not { Comparable: true })
        {
            throw new BridgeException("invalid_params", "Không có biểu đồ để xuất.");
        }

        var rows = new JsonArray();
        foreach (var g in m.Groups)
        {
            if (rows.Count > 0)
            {
                rows.Add(new JsonArray());
                rows.Add(new JsonArray(g.Label, m.Previous, m.Year, "Tăng, giảm"));
            }

            foreach (var r in g.Rows)
            {
                rows.Add(new JsonArray(r.Label, (double)r.Before, (double)r.After, (double)(r.After - r.Before)));
            }

            rows.Add(new JsonArray("Tổng", (double)m.Before, (double)m.After, (double)(m.After - m.Before)));
        }

        JsonObject Series(string name, string color, Func<MovementRow, int> value) => new()
        {
            ["name"] = name, ["color"] = color,
            ["data"] = new JsonArray([.. m.Groups[0].Rows.Select(r => (JsonNode?)(double)value(r))]),
        };
        return new ChartSheet(new JsonObject
        {
            ["id"] = EpiCharts.MovementId, ["type"] = "bar", ["title"] = "Ca mới tăng, giảm ở nhóm nào", ["tab"] = EpiCharts.EpiTab,
            ["note"] = ReportPeriods.ComparisonLabel(period, cutoff) + ". Ca mới tăng có thể do xét nghiệm nhiều hơn.",
            ["yTitle"] = "Số ca", ["plotRows"] = m.Groups[0].Rows.Count,
            ["series"] = new JsonArray(Series(m.Previous, "#88c3ea", r => r.Before), Series(m.Year, "#005eaa", r => r.After)),
            ["table"] = new JsonObject
            {
                ["headers"] = new JsonArray(m.Groups[0].Label, m.Previous, m.Year, "Tăng, giảm"), ["rows"] = rows,
            },
        });
    }
}
