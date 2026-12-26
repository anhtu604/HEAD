using System.IO.Compression;
using System.Text.Json.Nodes;
using System.Xml.Linq;
using Head.App;
using Head.Data;
using Head.Engine.Geo;
using Head.Engine.Tiers;
using Head.Engine.Tt05;

namespace Head.App.Tests;

/// <summary>Đợt 4b: Excel và PowerPoint ba tuyến qua cầu nối: dạng tệp, quyền địa bàn, ngưỡng đang dùng.</summary>
public sealed partial class Tt05BridgeTests
{
    /// <summary>Mọi chữ trong mọi phần XML của tệp, kể cả sổ nhúng, tên trang và thuộc tính.</summary>
    private static string AllText(byte[] bytes)
    {
        using var zip = new ZipArchive(new MemoryStream(bytes));
        var parts = new List<string>();
        foreach (var entry in zip.Entries)
        {
            using var stream = entry.Open();
            using var copy = new MemoryStream();
            stream.CopyTo(copy);
            if (entry.FullName.EndsWith(".xlsx", StringComparison.Ordinal)) parts.Add(AllText(copy.ToArray()));
            else if (entry.FullName.EndsWith(".xml", StringComparison.Ordinal))
            {
                copy.Position = 0;
                var root = XDocument.Load(copy).Root!;
                parts.AddRange(root.DescendantsAndSelf().SelectMany(e => e.Attributes().Select(a => a.Value).Concat(e.HasElements ? [] : [e.Value])));
            }
        }

        return string.Join("\n", parts);
    }

    private ExportFile Report(string format, JsonObject? ask = null, Tt05Bridge? bridge = null)
    {
        var p = (ask ?? NineMonths).DeepClone().AsObject();
        p["format"] = format;
        return (bridge ?? tt05).BeginExportScoped("tt05.exportProvince", p, work.CurrentTier()).Build();
    }

    private static readonly Dictionary<string, string> Endings = new() { ["word"] = ".docx", ["excel"] = ".xlsx", ["pptx"] = ".pptx" };

    [Theory]
    [InlineData("excel")]
    [InlineData("pptx")]
    public void AnInstituteFileNamesOnlyItsOwnProvinces(string format)
    {
        UseTier("TW");
        Import(true, Copy(Nationwide));
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60), ("Đà Nẵng", 40), ("Cần Thơ", 35));
        var ending = Endings[format];
        Assert.EndsWith(ending, Report(format).FileName, StringComparison.Ordinal);
        foreach (var institute in TierRegistry.Institutes)
        {
            UseTier("VIEN", institute.Id);
            var own = ProvincesOf(institute.Id);
            var file = Report(format);
            Assert.EndsWith(ending, file.FileName, StringComparison.Ordinal);
            var text = AllText(file.Bytes);
            // Trình chiếu là bản tóm tắt nên không nêu tên mọi tỉnh.
            if (format == "pptx") Assert.Contains(own, name => text.Contains(name, StringComparison.Ordinal));
            else foreach (var name in own) Assert.Contains(name, text, StringComparison.Ordinal);
            // "Huế" và các tên khác không nằm trong tên tỉnh nào khác nên tìm cả chuỗi con.
            foreach (var name in Everywhere.Except(own)) Assert.DoesNotContain(name, text, StringComparison.Ordinal);

            var outside = Everywhere.First(p => !own.Contains(p));
            var other = TierRegistry.Institutes.First(i => i.Id != institute.Id).Id;
            foreach (var ask in new[] { new JsonObject { ["province"] = outside }, new JsonObject { ["institute"] = other }, new JsonObject { ["provinces"] = new JsonArray(own[0], outside) }, new JsonObject { ["province"] = "Tỉnh không có" } })
                Assert.Equal("data.forbidden", Assert.Throws<BridgeException>(() => Report(format, ask)).Code);
        }
    }

    [Theory]
    [InlineData("excel")]
    [InlineData("pptx")]
    public void AProvinceFileHasNoOtherProvinceAndHigherTiersSeeNoFacility(string format)
    {
        UseTier("TINH", "Hà Tĩnh");
        Import(true, Copy("indicators/tinh-1.xlsx"), Copy("indicators/tinh-2.xlsx"));
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60), ("Cần Thơ", 35));
        var facilities = Run("tt05.view")["options"]!["facilities"]!.AsArray().Select(f => f!.GetValue<string>()).ToList();
        Assert.NotEmpty(facilities);
        // Nêu tỉnh khác thì vẫn là số của tỉnh mình.
        var own = AllText(Report(format, new JsonObject { ["year"] = 2026, ["months"] = 6, ["province"] = "Cần Thơ" }).Bytes);
        foreach (var name in Everywhere.Except(["Hà Tĩnh"])) Assert.DoesNotContain(name, own, StringComparison.Ordinal);
        Assert.Contains(facilities, f => own.Contains(f, StringComparison.Ordinal));

        foreach (var (tier, place) in new[] { ("TW", ""), ("VIEN", "NIHE") })
        {
            UseTier(tier, place);
            var above = AllText(Report(format, new JsonObject { ["year"] = 2026, ["months"] = 6 }).Bytes);
            if (tier == "TW") foreach (var f in facilities) Assert.DoesNotContain(f, above, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void ReportFormatIsCheckedAndACommuneHasOnlyWord()
    {
        UseTier("TW");
        Import(true, Copy(Nationwide));
        var word = tt05.BeginExportScoped("tt05.exportProvince", NineMonths.DeepClone(), work.CurrentTier()).Build();
        Assert.Equal((word.FileName, true), (Report("word").FileName, word.Bytes.SequenceEqual(Report("word").Bytes)));
        foreach (var bad in new JsonNode?[] { "pdf", "EXCEL", "", 1, true, new JsonArray("excel") })
            Assert.Equal("invalid_params", Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportProvince", new JsonObject { ["year"] = 2026, ["months"] = 9, ["format"] = bad }, work.CurrentTier())).Code);

        var home = AreaCatalog.Default.Provinces[0];
        work.Invoke("tier.set", new JsonObject { ["id"] = "XA", ["area"] = new JsonObject { ["provinceCode"] = home.Code, ["communeCode"] = home.Communes[0].Code } });
        foreach (var format in Endings.Keys.Except(["word"]))
        {
            Assert.Equal("data.forbidden", Assert.Throws<BridgeException>(() => Report(format)).Code);
            Assert.Equal("data.forbidden", Assert.Throws<BridgeException>(() => tt05.BeginExportScoped("tt05.exportCommune", new JsonObject { ["period"] = "Quý 2 - Năm 2026", ["format"] = format }, work.CurrentTier())).Code);
        }
    }

    [Theory]
    [InlineData("excel", "TINH", "Hà Tĩnh")]
    [InlineData("pptx", "TINH", "Hà Tĩnh")]
    [InlineData("excel", "VIEN", "NIHE")]
    [InlineData("pptx", "VIEN", "NIHE")]
    [InlineData("excel", "TW", null)]
    [InlineData("pptx", "TW", null)]
    public void ReportFilesUseTheThresholdOfNowAndNameEachChangedOne(string format, string tier, string? place)
    {
        UseTier("TW");
        Import(true, Copy(Nationwide));
        if (place is not null) UseTier(tier, place);
        var before = Report(format).Bytes;
        var plain = AllText(before);
        Assert.DoesNotContain("đã chỉnh", plain, StringComparison.Ordinal);
        Set("B4-08", 99.5m);
        Set("K-01", 0.5m);
        var after = Report(format).Bytes;
        var text = AllText(after);
        // Phiên mới hoàn toàn cho cùng tệp: không dùng số đã nhớ từ trước khi đổi ngưỡng.
        Assert.Equal(Report(format, bridge: new(session, new FixedClock(Now))).Bytes, after);
        Assert.Contains("Tính theo ngưỡng đã chỉnh, khác mặc định: ", text, StringComparison.Ordinal);
        Assert.Contains("báo khi thấp hơn 99,5%", text, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("báo khi thay đổi trên 0,5%", text, StringComparison.OrdinalIgnoreCase);

        Run("tt05.setVisibility", new JsonObject { ["code"] = "K-01", ["visible"] = false });
        Assert.Contains("; đang tắt hiển thị nên không đếm)", AllText(Report(format).Bytes), StringComparison.Ordinal);
        Run("tt05.setVisibility", new JsonObject { ["reset"] = true });
        Run("tt05.setThresholds", new JsonObject { ["reset"] = true });
        Assert.Equal(before, Report(format).Bytes);
        session.Database.Settings.Set(Tt05Bridge.ThresholdsKey, """{"B4-08":{"percent":0},"K-01":{"percent":50,"minimum":1}}""", Now);
        Assert.Contains("Ngưỡng đã lưu của B4-08 không hợp lệ", AllText(Report(format).Bytes), StringComparison.Ordinal);
    }

    /// <summary>
    /// Cùng nguồn, cùng kỳ thì màn hình, Word, Excel và PowerPoint ra cùng một số. Ngoại lệ duy nhất khi thiếu quý cuối kỳ: màn hình ghi số quý
    /// mới nhất kèm tên quý (QĐ-T18), ba loại tệp để trống và ghi quý thiếu (QĐ-T85, QĐ-T87).
    /// </summary>
    [Theory]
    [InlineData("TINH", "Hà Tĩnh")]
    [InlineData("VIEN", "NIHE")]
    [InlineData("TW", null)]
    public void TheScreenAndEveryFileShowTheSameNumbers(string tier, string? place)
    {
        UseTier("TW");
        Import(true, Copy(Nationwide));
        if (place is not null) UseTier(tier, place);
        ImportHiv("2026-09-30", ("Hà Tĩnh", 60), ("Đà Nẵng", 40), ("Cần Thơ", 35));
        var vi = System.Globalization.CultureInfo.GetCultureInfo("vi-VN");
        string Shown(double v) => "\n" + v.ToString("N0", vi);
        string Raw(double v) => "\n" + v.ToString("R", System.Globalization.CultureInfo.InvariantCulture) + "\n";
        var files = Endings.Keys.ToDictionary(f => f, f => AllText(Report(f).Bytes) + "\n");
        var view = Run("tt05.view", Q(2026, "9"));
        foreach (var id in new[] { "4.65", "4.23", "3.3", "2.171" })
        {
            var value = CardOf(view, id)["figure"]!["value"]!.GetValue<double>();
            Assert.Contains(Shown(value), files["word"], StringComparison.Ordinal);
            Assert.Contains(Shown(value), files["pptx"], StringComparison.Ordinal);
            Assert.Contains(Raw(value), files["excel"], StringComparison.Ordinal);
        }

        var third = view["cascade"]![2]!["figure"]!;
        var (num, den) = (third["num"]!.GetValue<double>(), third["den"]!.GetValue<double>());
        Assert.Contains(Raw(num / den), files["excel"], StringComparison.Ordinal);
        foreach (var f in new[] { "word", "pptx" })
        {
            Assert.Contains(Shown(num), files[f], StringComparison.Ordinal);
            Assert.Contains("\n" + Math.Round(num / den * 100, 1, MidpointRounding.AwayFromZero).ToString("N1", vi) + "%", files[f], StringComparison.Ordinal);
        }

        // Cả năm mà chưa có quý IV.
        var year = new JsonObject { ["year"] = 2026, ["months"] = 12 };
        var card = CardOf(Run("tt05.view", Q(2026, "12")), "4.65");
        Assert.Equal(CardOf(view, "4.65")["figure"]!["value"]!.GetValue<double>(), card["figure"]!["value"]!.GetValue<double>());
        Assert.Contains("Quý 3/2026", card["basis"]!.GetValue<string>(), StringComparison.Ordinal);
        // Word tuyến Tỉnh viết "Q4/2026", các tệp khác viết "quý IV/2026".
        foreach (var f in Endings.Keys)
            Assert.True(AllText(Report(f, year).Bytes) is var said && (said.Contains("quý IV/2026", StringComparison.OrdinalIgnoreCase) || said.Contains("thiếu số Q4/2026", StringComparison.Ordinal)), f);
        var deck = AllText(Report("pptx", year).Bytes);
        Assert.Contains("\nSố liệu chính\n", deck, StringComparison.Ordinal);
        Assert.DoesNotContain(Shown(card["figure"]!["value"]!.GetValue<double>()), deck, StringComparison.Ordinal);
    }
}
