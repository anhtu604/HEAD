using System.IO.Compression;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Tiers;

namespace Head.App.Tests;

/// <summary>Bước 3B: chuỗi 95-95-95 của báo cáo NĐ30 lấy từ TT05 khi chưa có kết quả ghép nối.</summary>
public sealed partial class Tt05BridgeTests
{
    private AnalysisBridge Nd30Bridge(bool wired)
    {
        var analysis = new AnalysisBridge(session, new FixedClock(Now));
        if (wired) analysis.Cascade95 = tt05.PrepareNd30;
        return analysis;
    }

    private byte[] Nd30(bool wired, string format, JsonObject? extra = null)
    {
        var p = new JsonObject { ["format"] = format, ["cutoff"] = "2026-09-30" };
        foreach (var (key, value) in extra ?? []) p[key] = value?.DeepClone();
        return Nd30Bridge(wired).BeginExport("analysis.exportNd30", p, work.CurrentTier())().Bytes;
    }

    private static string Row(string text, string label) => text[text.IndexOf(label, StringComparison.Ordinal)..].Split('\n') is var x ? string.Join("|", x.Take(4)) : "";

    [Theory]
    [InlineData("TINH", "Hà Tĩnh")]
    [InlineData("VIEN", "NIHE")]
    [InlineData("TW", "")]
    public void Nd30IsByteIdenticalUntilQuarterlyFilesAreLoaded(string tier, string area)
    {
        UseTier(tier, area);
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60), ("Cần Thơ", 35));
        ImportAnnual(true, "tinh-nam.xlsx"); // báo cáo năm không có Bảng 4 quý
        foreach (var format in new[] { "docx", "xlsx" }) Assert.Equal(Nd30(false, format), Nd30(true, format));

        Import(true, Copy("indicators/toan-quoc-1.xlsx"));
        foreach (var format in new[] { "docx", "xlsx" }) Assert.NotEqual(Nd30(false, format), Nd30(true, format));

        // Đang lọc: TT05 không lọc theo được nên giữ như trước.
        var filter = new JsonObject { ["filter"] = new JsonObject { ["sex"] = new JsonArray("Nam") } };
        Assert.Equal(Nd30(false, "docx", filter), Nd30(true, "docx", filter));

        // Ngày chốt trước quý đầu tiên của tệp: không lấy số của quý sau.
        var early = new JsonObject { ["cutoff"] = "2023-01-31" };
        Assert.Equal(Nd30(false, "docx", early), Nd30(true, "docx", early));
    }

    [Fact]
    public void Nd30ShowsTheSameGoalsAsTheScreenAndDividesByPeopleTested()
    {
        UseTier("TINH", "Hà Tĩnh");
        Import(true, Copy("indicators/tinh-1.xlsx"));
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60));
        Run("tt05.saveGoals", Items(Item("plhiv", 2026, "", "80", "Khảo sát giả")));
        var text = WordText(Nd30(true, "docx"));
        var goals = Run("tt05.view", new JsonObject { ["year"] = 2026, ["period"] = "9" })["cascade"]!.AsArray().Select(g => g!["figure"]!).ToList();
        static string N(JsonNode? n) => ((double)n!).ToString("#,##0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN"));
        static string P(JsonNode f) => (Math.Round(100m * (decimal)(double)f["num"]! / (decimal)(double)f["den"]!, 1, MidpointRounding.AwayFromZero)).ToString("0.0", System.Globalization.CultureInfo.GetCultureInfo("vi-VN")) + "%";

        Assert.Contains("TT05 (đã nạp)", text, StringComparison.Ordinal);
        Assert.Equal($"95 thứ hai · Đang điều trị ARV|{N(goals[1]["num"])}|{P(goals[1])}|Nguồn: Số báo cáo TT05 (Bảng 4)", Row(text, "95 thứ hai · Đang"));
        Assert.Equal($"95 thứ ba · Ức chế TLVR &lt; 1.000 bản sao/ml|{N(goals[2]["num"])}|{P(goals[2])}|Mẫu số là {N(goals[2]["den"])} xét nghiệm tải lượng có kết quả, 9 tháng/2026", Row(text, "95 thứ ba · Ức chế"));
        Assert.Contains($"95 thứ nhất · Biết tình trạng nhiễm HIV\n{N(goals[1]["den"])}", text, StringComparison.Ordinal);
        Assert.Contains("Số người nhiễm ước tính: năm 2026, nguồn Khảo sát giả.", text, StringComparison.Ordinal);
    }

    /// <summary>Số ước tính là của cả vùng, nên chỉ chia khi mọi tỉnh trong vùng đều có số.</summary>
    [Fact]
    public void Nd30LeavesTheFirstGoalBlankWhenAProvinceIsMissing()
    {
        UseTier("VIEN", "NIHE");
        var provinces = TierScope.SelectedInstitute(work.CurrentTier()!)!.Provinces.Select(x => TierScope.ProvinceShortName(x.Name)).ToArray();
        Import(true, Copy("indicators/toan-quoc-1.xlsx"));
        void Estimate()
        {
            var analysis = new AnalysisBridge(session, new FixedClock(Now));
            var card = analysis.Begin("analysis.run", new JsonObject { ["cutoff"] = "2026-09-30" }, work.CurrentTier())()!["epi"]!["cascade"]!;
            analysis.Begin("analysis.estimateSet", new JsonObject { ["key"] = (string)card["key"]!, ["value"] = 5000 }, work.CurrentTier())();
        }

        ImportHiv("2026-09-30", [.. provinces.Select(n => (n, 20))]);
        Estimate();
        string Text(string cutoff) => WordText(Nd30(true, "docx", new JsonObject { ["cutoff"] = cutoff }));
        static string Gap(string text) => text.Split('\n').Single(l => l.StartsWith("Số điều trị lấy từ TT05", StringComparison.Ordinal));

        // Quý II/2026 đủ 18 tỉnh: 342/5.000.
        var full = Text("2026-06-30");
        Assert.Equal("95 thứ nhất · Biết tình trạng nhiễm HIV|342|6,8%|Mẫu số ước tính: 5.000 người", Row(full, "95 thứ nhất · Biết"));
        Assert.Contains("95 thứ hai 18/18", Gap(full), StringComparison.Ordinal);

        // Quý III/2026 một tỉnh không có số ở Bảng 4: bỏ hẳn dòng, vẫn giữ 95 thứ hai và nói rõ thiếu tỉnh.
        var part = Text("2026-09-30");
        Assert.Contains("95 thứ hai 17/18", Gap(part), StringComparison.Ordinal);
        Assert.Contains("95 thứ hai · Đang điều trị ARV", part, StringComparison.Ordinal);
        Assert.DoesNotContain("95 thứ nhất · Biết", part, StringComparison.Ordinal);
        Assert.DoesNotContain("Mẫu số ước tính", part, StringComparison.Ordinal);
    }
}
