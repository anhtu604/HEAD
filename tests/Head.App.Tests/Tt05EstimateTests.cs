using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Domain.Tables;
using Head.Engine.Tt05;
using Head.Import;
using Head.Session;

namespace Head.App.Tests;

/// <summary>QĐ-T63: nhập tay số ước tính qua cầu nối: quyền từng tuyến, lưu cả bảng một lần, bộ nhớ đệm, mở lại HEAD, khóa phiên.</summary>
public sealed partial class Tt05BridgeTests
{
    private static JsonObject Entry(int year, string? province, params (string Group, string Value, string Source)[] rows) => new()
    {
        ["province"] = province ?? "", ["year"] = year,
        ["rows"] = new JsonArray(rows.Select(r => (JsonNode?)new JsonObject { ["group"] = r.Group, ["value"] = r.Value, ["source"] = r.Source }).ToArray()),
    };

    private JsonNode Sheet(int year, string? province = null) => Run("tt05.estimates", new JsonObject { ["province"] = province ?? "", ["year"] = year });

    private JsonNode SheetRow(int year, string group, string? province = null) => Sheet(year, province)["rows"]!.AsArray().Single(r => r!["group"]!.GetValue<string>() == group)!;

    private JsonNode CoverageChart(int year, string? province = null) => Run("tt05.view", Q(year, "12", province))["topics"]![0]!["charts"]!.AsArray().Single(c => c!["id"]!.GetValue<string>() == "harm.coverage")!;

    /// <param name="group">0 NCMT, 1 PNBD, 2 MSM, 3 TG.</param>
    private JsonNode CoveragePoint(int year, int group, string? province = null) => CoverageChart(year, province)["lines"]![0]!["points"]![group]!;

    private double? Denominator(int year, int group, string? province = null) => CoveragePoint(year, group, province)["den"]?.GetValue<double>();

    [Fact]
    public void TypedEstimateWinsOverTheFileAndDeletingReturnsToTheFile()
    {
        UseTier("TINH", "Phú Thọ");
        Import(true, Copy("indicators/nam-tinh-cu-1.xlsx"));

        // Chỉ có tệp quý: nhập tay xong màn hình đổi ngay, không cần nạp lại tệp nào.
        Assert.Equal("Thiếu số ước tính của 4 nhóm. Nạp báo cáo năm hoặc nhập tay để tính độ bao phủ.", CoverageChart(2024)["estimates"]!.GetValue<string>());
        Run("tt05.setEstimates", Entry(2024, null, ("NCMT", "1.250", "  Khảo sát   giả "), ("MSM", "", "")));
        Assert.Equal((1250, 0.2), (Denominator(2024, 0), CoveragePoint(2024, 0)["value"]!.GetValue<double>())); // 250 / 1.250
        Assert.Equal("Số ước tính nhập tay ngày 21/12/2026. Nguồn: Khảo sát giả", CoveragePoint(2024, 0)["typed"]!.GetValue<string>());
        Assert.Null(CoveragePoint(2024, 2)["value"]);
        Assert.Equal("Chưa có số ước tính năm 2025", CoveragePoint(2025, 0)["reason"]!.GetValue<string>());

        // Nạp thêm tệp sau đó: số nhập tay vẫn được dùng, số của tệp hiện bên cạnh.
        ImportAnnual(true, "nam-tinh-cu-nam.xlsx");
        Assert.Equal(1250, Denominator(2024, 0));
        var row = SheetRow(2024, "NCMT");
        Assert.Equal(("1.000", "1.250", "Khảo sát giả", "Nhập ngày 21/12/2026. Khác số trong tệp."),
            (row["file"]!.GetValue<string>(), row["value"]!.GetValue<string>(), row["source"]!.GetValue<string>(), row["status"]!.GetValue<string>()));
        Assert.Equal("Tệp có số nhưng chưa xác nhận đúng cột", SheetRow(2024, "PNBD")["file"]!.GetValue<string>());
        Assert.False(SheetRow(2024, "PNBD")["hasFile"]!.GetValue<bool>());
        Assert.StartsWith("Nhập số của toàn tỉnh hiện nay, gồm Phú Thọ, ", Sheet(2024)["scope"]!.GetValue<string>(), StringComparison.Ordinal);

        // Xóa: trở về số của tệp ngay.
        Run("tt05.setEstimates", Entry(2024, null, ("NCMT", "", "")));
        Assert.Equal((1000, 0.25), (Denominator(2024, 0), CoveragePoint(2024, 0)["value"]!.GetValue<double>()));
        Assert.Null(CoveragePoint(2024, 0)["typed"]);
        Assert.Null(session.Database.Settings.Get(Tt05Bridge.EstimatesKey));
        Assert.Null(session.Database.Settings.Get("plhiv.estimates"));
    }

    [Fact]
    public void MergedProvinceMissingAPartGetsANumberAfterTyping()
    {
        Import(true, Copy("indicators/nam-tinh-cu-1.xlsx"));
        ImportAnnual(true, "nam-tinh-cu-nam.xlsx");
        Assert.Null(Denominator(2024, 0, "Cần Thơ"));
        Assert.Equal("Thiếu số của 1 trong 3 tỉnh cũ", SheetRow(2024, "NCMT", "Cần Thơ")["file"]!.GetValue<string>());
        Run("tt05.setEstimates", Entry(2024, "Cần Thơ", ("NCMT", "700", "")));
        Assert.Equal(0.2, CoveragePoint(2024, 0, "Cần Thơ")["value"]!.GetValue<double>()); // 140 / 700
        Assert.Equal("Số ước tính nhập tay ngày 21/12/2026", CoveragePoint(2024, 0, "Cần Thơ")["typed"]!.GetValue<string>());
        Assert.Equal("Có 1 tỉnh dùng số nhập tay", CoveragePoint(2024, 0)["typed"]!.GetValue<string>());
        Assert.Null(Sheet(2024, "Cao Bằng")["scope"]);

        // Tệp Excel ghi rõ hàng nào là số nhập tay; không có thì giữ nguyên các cột cũ.
        RawSheet Excel(JsonObject p)
        {
            var book = SpreadsheetImport.ReadWorkbook(tt05.BeginExportScoped("tt05.exportChart", p, work.CurrentTier()).Build().Bytes);
            return book.Sheets[book.SheetNames[1]];
        }

        JsonObject Ask(int year, string chart) { var q = Q(year, "12", "Cần Thơ"); q["chart"] = chart; q["metric"] = "CS-03:NCMT.BKT"; q["level"] = "province"; return q; }
        var typed = Excel(Ask(2024, "harm.coverage"));
        Assert.Equal(("Ghi chú", "Số ước tính nhập tay ngày 21/12/2026", 700d), (typed.Cell(2, 4), typed.Cell(3, 4), typed.Cell(3, 3)));
        Assert.Null(Excel(Ask(2025, "harm.coverage")).Cell(2, 4));
        var ranking = Excel(Ask(2024, "compare"));
        Assert.Contains(Enumerable.Range(0, ranking.Range!.Value.EndRow + 1), r => ranking.Cell(r, 0) as string == "Cần Thơ" &&
            Enumerable.Range(0, 6).Any(c => (ranking.Cell(r, c) as string)?.Contains("nhập tay ngày 21/12/2026", StringComparison.Ordinal) == true));
    }

    [Fact]
    public void WrongRowSavesNothingAndUnchangedRowsKeepTheirDate()
    {
        UseTier("TINH", "Hà Tĩnh");
        Import(true, Copy("indicators/tinh-1.xlsx"));
        string? Stored() => session.Database.Settings.Get(Tt05Bridge.EstimatesKey);
        foreach (var bad in new[] { "0", "-3", "12,5", "12.5", "vài trăm" })
        {
            var error = Assert.Throws<BridgeException>(() => Run("tt05.setEstimates", Entry(2025, null, ("NCMT", "900", ""), ("MSM", bad, ""))));
            Assert.Equal("invalid_params", error.Code);
            Assert.Contains("Nam quan hệ tình dục đồng giới", error.Message, StringComparison.Ordinal);
        }

        Assert.Contains("Nhập số ước tính hoặc xóa nguồn", Assert.Throws<BridgeException>(() => Run("tt05.setEstimates", Entry(2025, null, ("NCMT", "900", ""), ("TG", " ", "Khảo sát giả")))).Message, StringComparison.Ordinal);
        Assert.Equal("invalid_params", Refused("tt05.setEstimates", Entry(2025, null, ("NCMT", "1", ""), ("NCMT", "2", ""))));
        Assert.Equal("invalid_params", Refused("tt05.setEstimates", Entry(2025, null, ("KHAC", "1", ""))));
        Assert.Equal("invalid_params", Refused("tt05.setEstimates", new JsonObject { ["year"] = 2025, ["rows"] = new JsonArray(new JsonObject { ["group"] = "NCMT" }) }));
        Assert.Null(Stored());

        Run("tt05.setEstimates", Entry(2025, null, ("NCMT", "900", "Khảo sát giả"), ("TG", "40", "")));
        var later = new Tt05Bridge(session, new FixedClock(Now.AddDays(5)));
        later.BeginScoped("tt05.setEstimates", Entry(2025, null, ("NCMT", "900", "Khảo sát giả"), ("TG", "45", "")), work.CurrentTier()).Compute();
        Assert.Equal(("Nhập ngày 21/12/2026.", "Nhập ngày 26/12/2026."), (SheetRow(2025, "NCMT")["status"]!.GetValue<string>(), SheetRow(2025, "TG")["status"]!.GetValue<string>()));
        Assert.Equal("", SheetRow(2026, "NCMT")["value"]!.GetValue<string>());
    }

    [Fact]
    public void EachTierTypesOnlyForItsOwnProvinces()
    {
        Import(true, Copy("indicators/toan-quoc-1.xlsx"));
        Assert.Equal(34, Sheet(2025)["provinces"]!.AsArray().Count);
        Assert.Empty(Sheet(2025)["rows"]!.AsArray());
        Assert.Equal("invalid_params", Refused("tt05.setEstimates", Entry(2025, null, ("NCMT", "900", ""))));
        Run("tt05.setEstimates", Entry(2025, "Cần Thơ", ("NCMT", "900", "")));

        UseTier("VIEN", "NIHE");
        Assert.DoesNotContain("Cần Thơ", Sheet(2025)["provinces"]!.AsArray().Select(p => p!.GetValue<string>()));
        Run("tt05.setEstimates", Entry(2025, "Hà Tĩnh", ("NCMT", "800", "")));
        foreach (var (tier, area) in new[] { ("VIEN", "NIHE"), ("TINH", "Hà Tĩnh") })
        {
            UseTier(tier, area);
            Assert.Equal("data.forbidden", Refused("tt05.setEstimates", Entry(2025, "Cần Thơ", ("NCMT", "1", ""))));
            Assert.Equal("data.forbidden", Refused("tt05.estimates", Entry(2025, "Cần Thơ")));
        }

        // Tuyến Tỉnh không cần gửi tên tỉnh; số Viện nhập trên cùng máy vẫn là số của tỉnh đó.
        Assert.Equal("800", SheetRow(2025, "NCMT")["value"]!.GetValue<string>());
        UseTier("TW");
        Assert.Equal("900", SheetRow(2025, "NCMT", "Cần Thơ")["value"]!.GetValue<string>());
        Assert.Equal("Có 2 tỉnh dùng số nhập tay", CoveragePoint(2025, 0)["typed"]!.GetValue<string>());

        var province = Head.Engine.Geo.AreaCatalog.Default.Provinces[0];
        work.Invoke("tier.set", new JsonObject { ["id"] = "XA", ["area"] = new JsonObject { ["provinceCode"] = province.Code, ["communeCode"] = province.Communes[0].Code } });
        foreach (var method in new[] { "tt05.estimates", "tt05.setEstimates" }) Assert.Equal("data.forbidden", Refused(method, Entry(2025, null, ("NCMT", "1", ""))));
    }

    [Fact]
    public void TypedEstimatesSurviveReopeningAndCannotBeSavedWhileLocked()
    {
        UseTier("TINH", "Hà Tĩnh");
        Import(true, Copy("indicators/tinh-1.xlsx"));
        Run("tt05.setEstimates", Entry(2025, null, ("TG", "77", "Quyết định giả")));
        Assert.Equal(77, Denominator(2025, 3));
        var tier = work.CurrentTier();
        session.Lock(LockReason.Manual);
        Assert.False(tt05.HasModel);
        Assert.ThrowsAny<Exception>(() => tt05.BeginScoped("tt05.setEstimates", Entry(2025, null, ("TG", "88", "")), tier));
        Assert.ThrowsAny<Exception>(() => tt05.BeginScoped("tt05.estimates", Entry(2025, null), tier));

        // Mở lại bằng phiên mới trên cùng thư mục dữ liệu.
        using var again = new SessionManager(dir.FullName, "2.1.0-test", kdf: Fast);
        Assert.Equal(UnlockOutcome.Success, again.Unlock("mat-khau-thu-nghiem-1").Outcome);
        var reopened = new Tt05Bridge(again, new FixedClock(Now));
        var sheet = reopened.BeginScoped("tt05.estimates", new JsonObject { ["year"] = 2025 }, tier).Compute()!;
        Assert.Contains(sheet["rows"]!.AsArray(), r => (string?)r!["group"] == "TG" && (string?)r["value"] == "77" && (string?)r["source"] == "Quyết định giả");
    }
}
