using System.Text.Json.Nodes;
using Head.Engine.Tt05;
using Head.Export.Reports;

namespace Head.Export.Tt05;

/// <summary>Trang Excel cho biểu đồ và bảng so sánh của màn Thông tư 05: lấy đúng số đã hiện, không tính lại.</summary>
public static class Tt05ChartSheets
{
    private const string Tab = "Thông tư 05";

    // Màu sáng của các dãy s-a…s-d.
    private static readonly Dictionary<string, string> Colors = new(StringComparer.Ordinal) { ["a"] = "#005eaa", ["b"] = "#bb4d00", ["c"] = "#88c3ea", ["d"] = "#29434e" };

    public static ChartSheet Chart(Tt05Chart chart, string source)
    {
        var bars = chart.Kind == "bars";
        var headers = new JsonArray("Nhóm");
        var percent = new JsonArray();
        var series = new JsonArray();
        foreach (var line in chart.Lines)
        {
            if (line.Rate || chart.Unit == Tt05Unit.Percent) percent.Add(headers.Count);
            headers.Add(line.Label);
            series.Add(new JsonObject
            {
                ["name"] = line.Label, ["color"] = Colors[line.Color], ["y2"] = line.Rate, ["line"] = line.Rate,
                ["data"] = new JsonArray(line.Points.Select(p => (JsonNode?)(line.Rate ? Percent(p) : p.Value)).ToArray()),
            });
        }

        // Tỷ lệ vẽ một mình thì kèm tử số, mẫu số.
        if (bars)
        {
            headers.Add("Tử số");
            headers.Add("Mẫu số");
        }

        // Số ước tính nhập tay phải ghi rõ trong tệp; không có thì tệp giữ nguyên các cột cũ.
        var typed = bars && chart.Lines[0].Points.Any(p => p.Typed is not null);
        if (typed) headers.Add("Ghi chú");
        var rows = new JsonArray(chart.X.Select((x, i) => (JsonNode?)new JsonArray([x, .. chart.Lines.Select(l => (JsonNode?)l.Points[i].Value),
            .. bars ? new JsonNode?[] { chart.Lines[0].Points[i].Num, chart.Lines[0].Points[i].Den } : [],
            .. typed ? new JsonNode?[] { chart.Lines[0].Points[i].Typed ?? "" } : []])).ToArray());
        return Sheet(chart.Title, Note(chart.Sub, chart.Note, source), bars ? "hbar" : chart.Kind == "line" ? "line" : "bar", chart.Unit == Tt05Unit.Percent, headers, rows, percent, series);
    }

    /// <summary>Mọi đơn vị: nhóm xếp hạng, nhóm mẫu số nhỏ, đơn vị chưa có số, rồi dòng tổng. Biểu đồ chỉ vẽ nhóm xếp hạng.</summary>
    public static ChartSheet Ranking(Tt05Ranking r, string unitHeader, string source)
    {
        var rate = r.Unit != Tt05Unit.Count;
        var headers = new JsonArray(unitHeader, r.Label);
        if (rate)
        {
            headers.Add("Tử số");
            headers.Add("Mẫu số");
        }

        headers.Add(r.Unit == Tt05Unit.Percent ? r.Against + " (điểm %)" : r.Against);
        headers.Add("Ghi chú");
        JsonNode Row(Tt05CompareRow x)
        {
            var cells = new JsonArray(x.Name, x.Figure.Value);
            if (rate)
            {
                cells.Add(x.Figure.Num);
                cells.Add(x.Figure.Den);
            }

            cells.Add(x.Delta.Shown is { } c ? (double)c : x.Delta.Text);
            cells.Add(string.Join(". ", new[] { x.Figure.Reason, x.Figure.Small ? "Mẫu số nhỏ" : null, x.Figure.Over, x.Figure.Typed }.OfType<string>()));
            return cells;
        }

        var rows = new JsonArray(r.Rows.Concat(r.Small).Concat(r.Missing).Append(r.Total).Select(x => (JsonNode?)Row(x)).ToArray());
        var series = new JsonArray(new JsonObject
        {
            ["name"] = r.Label, ["color"] = Colors["a"], ["data"] = new JsonArray(r.Rows.Select(x => (JsonNode?)x.Figure.Value).ToArray()),
        });
        var sheet = Sheet(r.Label, Note(r.PeriodLabel, null, source), "hbar", r.Unit == Tt05Unit.Percent, headers, rows, r.Unit == Tt05Unit.Percent ? new JsonArray(1) : [], series);
        sheet.Spec["plotRows"] = r.Rows.Count;
        return sheet;
    }

    /// <summary>Tỷ lệ phần trăm chưa làm tròn, chia bằng số thập phân để 23/80 là 28,75 và Excel hiện 28,8.</summary>
    private static double? Percent(Tt05Figures p) => p is { Value: not null, Num: { } a, Den: > 0 and var b } ? (double)(100m * (decimal)a / (decimal)b) : p.Value * 100;

    private static string Note(string sub, string? note, string source) => string.Join(". ", new[] { sub, note?.TrimEnd('.'), source }.OfType<string>().Where(x => x.Length > 0));

    private static ChartSheet Sheet(string title, string note, string type, bool pct, JsonArray headers, JsonArray rows, JsonArray percent, JsonArray series) => new(new JsonObject
    {
        ["title"] = title, ["note"] = note, ["tab"] = Tab, ["type"] = type, ["pct"] = pct,
        ["table"] = new JsonObject { ["headers"] = headers, ["rows"] = rows, ["percentages"] = percent }, ["series"] = series,
    });
}
