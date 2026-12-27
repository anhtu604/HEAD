using System.Text.Json.Nodes;
using Head.Engine.Filters;
using Head.Engine.Linkage;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Engine.Tt05;
using Head.Export.Reports;

namespace Head.App;

internal sealed partial class AnalysisBridge
{
    private static bool ShowsHivCascade(Tier? tier) =>
        tier?.Id is TierIds.Province or TierIds.Institute or TierIds.Central;

    private static CascadeResult HivCascade(LoadedAnalysis data, FilteredRecords records, DateOnly cutoff,
        PlhivEstimate? estimate)
    {
        // Chỉ chuyển các trường đã chuẩn hóa cần cho phép tính, không mang theo định danh.
        var hiv = records.Analysis.Select(r => new HivLinkRecord
        {
            DxDate = Iso(r.DxDate) ?? "", DeathDate = Iso(r.DeathDate) ?? "", DeathDateInvalid = r.DeathDateInvalid,
            Status = r.Status, ArvDate = Iso(r.ArvDate) ?? "", ArvEndDate = Iso(r.ArvEndDate) ?? "",
            TreatStatus = r.ArtStatus, Vl = r.Vl, VlDate = Iso(r.VlDate) ?? "",
        }).ToList();
        var date = Iso(cutoff);
        var population = Cascade.Population(hiv, [], new LinkResult([], [], [], []), null, date, Iso(data.Intake.DefaultCutoff), null);
        return Cascade.Compute(population, date, new CascadeFilters(), estimate?.Value);
    }

    /// <summary>Số người cần thêm để đạt từng mục tiêu 95%, tính như phần Thông tư 05 (95% mẫu số, làm tròn lên). Thiếu mẫu số thì null.</summary>
    private static double?[] Lacking(CascadeResult c) =>
    [
        new Tt05Goal95(c.AliveHivInfo, c.Estimate).Lacking,
        new Tt05Goal95(c.Treated, c.AliveHivInfo).Lacking,
        new Tt05Goal95(c.Suppressed, c.Treated).Lacking,
    ];

    private static ChartSheet CascadeSheet(CascadeResult c, PlhivChoice choice)
    {
        var estimate = choice.Number;
        var lacking = Lacking(c);
        var rows = new JsonArray
        {
            new JsonArray("Ước tính", c.Estimate, null, null),
            new JsonArray("Biết tình trạng và còn sống", c.AliveHivInfo, c.First95, lacking[0]),
            new JsonArray("Đang ARV", c.Treated, c.Second95, lacking[1]),
            new JsonArray("Ức chế tải lượng virus", c.Suppressed, c.Third95, lacking[2]),
        };
        return new ChartSheet(new JsonObject
        {
            ["id"] = "cascade", ["type"] = "bar", ["title"] = "Chuỗi 95-95-95", ["tab"] = EpiCharts.EpiTab,
            ["note"] = "Số theo HIV INFO; số đầy đủ hơn (có HMED) ở màn Ghép nối."
                + (estimate?.Year is { } y ? $" Số ước tính năm {y}{(estimate.Source.Length > 0 ? ", nguồn: " + estimate.Source.TrimEnd('.') : "")}." : "")
                + (choice.Reason.Length > 0 ? " " + choice.Reason : ""),
            ["yTitle"] = "Số người", ["plotRows"] = 4,
            ["series"] = new JsonArray(new JsonObject
            {
                ["name"] = "Số người", ["color"] = "#005eaa",
                ["data"] = new JsonArray(c.Estimate, c.AliveHivInfo, c.Treated, c.Suppressed),
            }),
            ["table"] = new JsonObject
            {
                ["headers"] = new JsonArray("Bậc", "Số người", "Tỷ lệ", "Cần thêm để đạt 95%"), ["rows"] = rows, ["percentages"] = new JsonArray(2),
            },
        });
    }
}
