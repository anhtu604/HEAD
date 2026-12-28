using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Tt05;
using Head.Import;

namespace Head.App.Tests;

// Cài đặt ngưỡng (QĐ-T81): cùng một ngưỡng cho màn Kiểm tra, số phát hiện và Excel. Chưa chỉnh thì không gì thay đổi.
public sealed partial class Tt05BridgeTests
{
    private JsonObject OneFile()
    {
        Import(true, Copy(ListingFile));
        return new() { ["id"] = session.Database.Datasets.List(DatasetKinds.Tt05).Single(d => d.Active).Id };
    }

    private JsonNode Set(string code, decimal percent) => Run("tt05.setThresholds", new JsonObject { ["values"] = new JsonObject { [code] = percent } });

    private byte[] Excel(JsonObject req) => tt05.BeginExportScoped("tt05.exportCheck", req.DeepClone(), work.CurrentTier()).Build().Bytes;

    /// <summary>Đếm thẳng trên tệp, không qua bộ quy tắc: mỗi mốc 6 tháng hoặc hằng năm có tỷ lệ dưới 1.000 thấp hơn mức này, từ 20 kết quả (QĐ-T91).</summary>
    private static int LowViral(string file, double limit) => Tt05Parser.Parse(SpreadsheetImport.ReadWorkbook(File.ReadAllBytes(file)), "x")
        .Sheet("Bảng 4")!.Blocks.SelectMany(b => b.Rows).SelectMany(r => new[] { (Low: r.Numbers[79], All: r.Numbers[72]), (Low: r.Numbers[93], All: r.Numbers[86]) })
            .Count(x => x.Low is { } low && x.All is >= 20 and var all && low / all < limit);

    private int Findings(JsonObject req, string code) => Names(Run("tt05.findings", req.DeepClone())["findings"], "code").Count(c => c == code);

    [Fact]
    public void ChangedThresholdIsUsedByTheScreenTheCountsAndExcel()
    {
        var req = OneFile();
        var file = Copy(ListingFile);
        var (before, excel, overview) = (Run("tt05.findings", req.DeepClone()), Excel(req), Run("tt05.overview"));
        Assert.Equal(LowViral(file, 0.9), Findings(req, "B4-08"));

        var reply = Set("B4-08", 99.5m);
        var row = reply["rows"]!.AsArray().Single(r => r!["code"]!.GetValue<string>() == "B4-08")!;
        Assert.Equal((99.5m, 90m, "below", 20d, true), (row["percent"]!.GetValue<decimal>(), row["defaultPercent"]!.GetValue<decimal>(), row["compare"]!.GetValue<string>(), row["minimum"]!.GetValue<double>(), row["changed"]!.GetValue<bool>()));
        var many = LowViral(file, 0.995);
        Assert.True(many > LowViral(file, 0.9));
        Assert.Equal(many, Findings(req, "B4-08"));
        var shown = Run("tt05.findings", req.DeepClone());
        Assert.Equal(shown["counts"]!.ToJsonString(), Run("tt05.overview")["files"]![0]!["findings"]!.ToJsonString());
        // Chỉ quy tắc được chỉnh đổi kết quả.
        Assert.Equal(Names(before["findings"], "code").Where(c => c != "B4-08"), Names(shown["findings"], "code").Where(c => c != "B4-08"));
        var guide = Run("tt05.rules").AsArray().Single(r => r!["code"]!.GetValue<string>() == "B4-08")!;
        Assert.Contains("thấp hơn 99,5%", guide["checks"]!.GetValue<string>(), StringComparison.Ordinal);
        Assert.EndsWith("Ví dụ theo ngưỡng mặc định 90%.", guide["example"]!.GetValue<string>(), StringComparison.Ordinal);

        var sheet = SpreadsheetImport.ReadWorkbook(Excel(req)).Sheet("Kết quả kiểm tra")!;
        var rows = Enumerable.Range(0, sheet.Range!.Value.EndRow + 1).Select(r => (Code: sheet.Cell(r, 0) as string, Limit: sheet.Cell(r, 3), State: sheet.Cell(r, 5) as string)).ToList();
        Assert.Equal(many, rows.TakeWhile(r => r.Code?.StartsWith("Bộ quy tắc", StringComparison.Ordinal) != true || rows.IndexOf(r) < 3).Count(r => r.Code == "B4-08"));
        Assert.Equal(["B4-08"], rows.Where(r => r.State == "đã chỉnh, khác mặc định").Select(r => r.Code));
        Assert.Equal(0.995, (double)rows.Single(r => r.State == "đã chỉnh, khác mặc định").Limit!, 12);

        // Trả về mặc định, bằng nút hoặc bằng cách nhập lại 90: mọi kết quả và tệp giống từng byte.
        Set("B4-08", 90);
        Assert.Equal("{}", session.Database.Settings.Get(Tt05Bridge.ThresholdsKey));
        Assert.Equal(excel, Excel(req));
        Set("K-01", 10);
        Assert.NotEqual(excel, Excel(req));
        Run("tt05.setThresholds", new JsonObject { ["reset"] = true });
        Assert.Equal(excel, Excel(req));
        Assert.True(JsonNode.DeepEquals(before, Run("tt05.findings", req.DeepClone())));
        Assert.True(JsonNode.DeepEquals(overview, Run("tt05.overview")));
    }

    [Theory]
    [InlineData("\"chữ\"", "Không đọc được")]
    [InlineData("[1]", "Không đọc được")]
    [InlineData("""{"B4-08":{"percent":95},"B4-08":{"percent":96}}""", "Không đọc được")]
    [InlineData("""{"B4-08":{"percent":0},"K-01":{"percent":10}}""", "B4-08")]
    [InlineData("""{"B4-08":{"percent":"95"},"K-01":{"percent":10}}""", "B4-08")]
    [InlineData("""{"B4-08":95,"K-01":{"percent":10}}""", "B4-08")]
    [InlineData("""{"B4-08":null,"K-01":{"percent":1e400}}""", "B4-08, K-01")]
    public void DamagedThresholdsFallBackToTheDefaultAndSaySo(string saved, string named)
    {
        var req = OneFile();
        var own = Findings(req, "B4-08");
        session.Database.Settings.Set(Tt05Bridge.ThresholdsKey, saved, Now);
        var reply = Run("tt05.thresholds");
        var problem = Assert.Single(reply["problems"]!.AsArray())!.GetValue<string>();
        Assert.Contains(named, problem, StringComparison.Ordinal);
        Assert.Contains("ngưỡng mặc định", problem, StringComparison.Ordinal);
        Assert.False(reply["rows"]!.AsArray().First(r => r!["code"]!.GetValue<string>() == "B4-08")!["changed"]!.GetValue<bool>());
        Assert.Equal(own, Findings(req, "B4-08"));
        // Kho cài đặt không nhận chuỗi hỏng cú pháp, nhưng hàm đọc vẫn phải chịu được.
        Assert.StartsWith("Không đọc được", Assert.Single(Tt05Thresholds.Read("không phải JSON").Problems), StringComparison.Ordinal);
        // Nói rõ ở màn Kiểm tra và trong tệp Excel.
        Assert.Contains(problem, Run("tt05.findings", req.DeepClone())["notices"]!.AsArray().Select(n => n!.GetValue<string>()));
        Assert.Contains(problem, Assert.IsType<string>(SpreadsheetImport.ReadWorkbook(Excel(req)).Sheet("Kết quả kiểm tra")!.Cell(1, 0)), StringComparison.Ordinal);
        Assert.Empty(Run("tt05.setThresholds", new JsonObject { ["reset"] = true })["problems"]!.AsArray());
    }

    [Theory]
    [InlineData("""{"values":{"B4-08":0}}""")]
    [InlineData("""{"values":{"B4-08":100.1}}""")]
    [InlineData("""{"values":{"B4-08":90.123}}""")]
    [InlineData("""{"values":{"B4-08":"95"}}""")]
    [InlineData("""{"values":{"B4-08":null}}""")]
    [InlineData("""{"values":{"K-01":40,"B4-05":60}}""")]
    [InlineData("""{"values":{"K-01":40,"B4-08":0.05}}""")]
    [InlineData("""{"values":{}}""")]
    [InlineData("""{}""")]
    public void WrongThresholdSavesNothing(string payload)
    {
        OneFile();
        Set("B4-09", 4);
        var saved = session.Database.Settings.Get(Tt05Bridge.ThresholdsKey);
        Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => Run("tt05.setThresholds", JsonNode.Parse(payload))).Code);
        Assert.Equal(saved, session.Database.Settings.Get(Tt05Bridge.ThresholdsKey));
    }

    [Fact]
    public void ThresholdsSurviveReopeningAndMinimumsStay()
    {
        OneFile();
        foreach (var code in Tt05Thresholds.Codes) Set(code, 42.5m);
        var rows = new Tt05Bridge(session).BeginScoped("tt05.thresholds", null, work.CurrentTier()).Compute()!["rows"]!.AsArray();
        Assert.Equal(["B4-08", "B4-09", "B3-06", "B2-08", "B8-04", "K-01"], rows.Select(r => r!["code"]!.GetValue<string>()));
        Assert.All(rows, r => Assert.Equal((42.5m, true), (r!["percent"]!.GetValue<decimal>(), r["changed"]!.GetValue<bool>())));
        Assert.Equal([20, 20, 20, 20, 20, 30], rows.Select(r => r!["minimum"]!.GetValue<double>()));
    }

    /// <summary>Đổi ngưỡng giữa hai lần mở báo cáo trong cùng phiên: lần sau phải kiểm lại, không dùng số đã nhớ.</summary>
    [Theory]
    [InlineData("VIEN", "NIHE")]
    [InlineData("TW", null)]
    public void RegionWordUsesTheThresholdOfNowAndNamesEachChangedOne(string tier, string? institute)
    {
        UseTier("TW");
        Import(true, Copy(Nationwide));
        if (institute is not null) UseTier(tier, institute);
        // Đếm qua lần mở mới hoàn toàn, không có bộ nhớ đệm.
        byte[] Bytes(Tt05Bridge bridge) => bridge.BeginExportScoped("tt05.exportProvince", NineMonths.DeepClone(), work.CurrentTier()).Build().Bytes;
        Tt05Bridge Fresh() => new(session, new FixedClock(Now));
        string[] Table(string word) => [.. word.Split('\n').SkipWhile(l => !l.Contains("tỉnh có nhiều phát hiện nhất", StringComparison.Ordinal)).TakeWhile(l => !l.StartsWith("VI. ", StringComparison.Ordinal)).Skip(1)];

        var before = Bytes(tt05);
        var plain = WordText(before);
        Assert.DoesNotContain("đã chỉnh", plain, StringComparison.Ordinal);
        Set("B4-08", 99.5m);
        Set("K-01", 0.5m);
        var after = Bytes(tt05);
        if (Environment.GetEnvironmentVariable("HEAD_PREVIEW_DIR") is { } preview) File.WriteAllBytes(Path.Combine(preview, $"nguong-{tier}.docx"), after);
        var word = WordText(after);
        Assert.NotEqual(Table(plain), Table(word));
        Assert.Equal(Bytes(Fresh()), after);
        var lines = word.Split('\n').ToList();
        void Row(string name, string now, string usual)
        {
            var at = lines.IndexOf(name);
            Assert.True(at > 0, name);
            Assert.Equal([now, usual, "đã chỉnh, khác mặc định"], lines.Skip(at + 1).Take(3));
        }

        Row("Tỷ lệ ức chế tải lượng thấp (B4-08)", "Báo khi thấp hơn 99,5%", "90%");
        Row("Số tăng hoặc giảm mạnh so với quý trước (K-01)", "Báo khi thay đổi trên 0,5%", "50%");
        Assert.Equal(2, lines.Count(l => l == "đã chỉnh, khác mặc định"));
        Assert.True(lines.FindIndex(l => l.StartsWith("V. ", StringComparison.Ordinal)) < lines.IndexOf("đã chỉnh, khác mặc định"));

        // Quy tắc đã tắt hiển thị thì nói rõ là không đếm.
        Run("tt05.setVisibility", new JsonObject { ["code"] = "K-01", ["visible"] = false });
        Assert.Contains("đã chỉnh, khác mặc định; quy tắc đang tắt hiển thị nên không đếm", WordText(Bytes(tt05)), StringComparison.Ordinal);
        Run("tt05.setVisibility", new JsonObject { ["reset"] = true });

        // Khôi phục mặc định: giống từng byte. Cài đặt hỏng: số như mặc định và nói rõ.
        Run("tt05.setThresholds", new JsonObject { ["reset"] = true });
        Assert.Equal(before, Bytes(tt05));
        session.Database.Settings.Set(Tt05Bridge.ThresholdsKey, """{"B4-08":{"percent":0},"K-01":{"percent":50,"minimum":1}}""", Now);
        var damaged = WordText(Bytes(tt05));
        Assert.Equal(Table(plain), Table(damaged));
        Assert.Contains("Ngưỡng đã lưu của B4-08 không hợp lệ. HEAD đang dùng ngưỡng mặc định cho quy tắc này.", damaged, StringComparison.Ordinal);
        Assert.DoesNotContain("đã chỉnh", damaged, StringComparison.Ordinal);
    }
}
