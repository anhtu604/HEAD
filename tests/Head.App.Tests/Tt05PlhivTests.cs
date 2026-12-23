using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.App;

namespace Head.App.Tests;

/// <summary>Một kho số người nhiễm ước tính cho Tình hình dịch, Chỉ tiêu, Word tỉnh, NĐ30 và Excel chỉ tiêu: nhận theo địa bàn, lưu tách năm.</summary>
public sealed partial class Tt05BridgeTests
{
    private const string OldStore = AnalysisBridge.EstimateSetting, YearStore = AnalysisBridge.EstimateByYearSetting;
    private const string City = "Hồ Chí Minh", BothNames = "Hồ Chí Minh|Thành phố Hồ Chí Minh";

    private void Put(string setting, string json) => session.Database.Settings.Set(setting, json, Now);

    /// <summary>Nội dung kho, chữ tiếng Việt để nguyên cho dễ so.</summary>
    private string? Kept(string setting) => session.Database.Settings.Get(setting) is { } json
        ? JsonNode.Parse(json)!.ToJsonString(new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping }) : null;

    /// <summary>Thẻ chuỗi 95-95-95 ở Tình hình dịch, có thể lọc theo tên tỉnh ghi trong tệp.</summary>
    private JsonNode Card(params string[] provinces)
    {
        var p = new JsonObject { ["cutoff"] = "2026-09-30" };
        if (provinces.Length > 0) p["filter"] = new JsonObject { ["province"] = new JsonArray([.. provinces.Select(x => (JsonNode?)x)]) };
        return new AnalysisBridge(session, new FixedClock(Now)).Begin("analysis.run", p, work.CurrentTier())()!["epi"]!["cascade"]!;
    }

    /// <summary>Địa bàn chỉ gồm một tỉnh cũ: tuyến Tỉnh không nhận ca ghi tên tỉnh cũ, nên xem ở tuyến TW.</summary>
    private T AtFormer<T>(Func<JsonNode, T> read)
    {
        UseTier("TW");
        var result = read(Card("Bình Dương"));
        UseTier("TINH", City);
        return result;
    }

    private double? FormerNumber() => AtFormer(card => (double?)card["estimate"]);

    private void SetCard(JsonNode card, double? value) =>
        new AnalysisBridge(session, new FixedClock(Now)).Begin("analysis.estimateSet", new JsonObject { ["key"] = (string)card["key"]!, ["value"] = value }, work.CurrentTier())();

    private string Plhiv() => string.Join(" ", Run("tt05.goals")["plhiv"]!.AsArray().Select(g => $"{g!["year"]}={(g["conflict"] is { } c
        ? "[" + string.Join(" ", c["numbers"]!.AsArray().Select(n => $"{n!["area"]}:{n["value"]}")) + "]" : (string)g["value"]!)}"));

    /// <summary>Tệp ca ghi TP. Hồ Chí Minh theo hai cách, thêm ca còn ghi tên tỉnh cũ.</summary>
    private void OpenCity(bool former = false)
    {
        UseTier("TINH", City);
        ImportHiv(true, "2026-09-30", former ? [(City, 30), ("Thành phố Hồ Chí Minh", 30), ("Bình Dương", 30)] : [(City, 30), ("Thành phố Hồ Chí Minh", 30)]);
    }

    [Theory]
    [InlineData("""{"Hồ Chí Minh|Thành phố Hồ Chí Minh":60500}""", null, "=60.500", 60500d, null)]
    [InlineData("""{"Bình Dương":5000}""", null, "", null, 5000d)]
    [InlineData(null, """{"Hồ Chí Minh|2026":{"value":60500,"source":"","date":"2026-12-01"}}""", "2026=60.500", 60500d, null)]
    [InlineData("""{"Bình Dương":5000,"Thành phố Hồ Chí Minh":60500}""", null, "=60.500", 60500d, 5000d)]
    public void ANumberIsOnlyUsedForTheAreaItStandsFor(string? plain, string? dated, string goals, double? city, double? former)
    {
        OpenCity(former: true);
        if (plain is not null) Put(OldStore, plain);
        if (dated is not null) Put(YearStore, dated);
        Assert.Equal(goals, Plhiv());
        Assert.Equal(city, (double?)Card(City, "Thành phố Hồ Chí Minh")["estimate"]);
        Assert.Equal(city, (double?)Card(City)["estimate"]);
        Assert.Equal(former, FormerNumber());
        // Lẫn cả tỉnh cũ, vẫn thiếu Bà Rịa - Vũng Tàu: chưa phải toàn tỉnh hiện nay.
        UseTier("TW");
        Assert.Null(Card()["estimate"]);
        UseTier("TINH", City);
        var text = Word();
        Assert.Equal(city is not null, text.Contains("60.500", StringComparison.Ordinal));
        Assert.DoesNotContain("5.000", text, StringComparison.Ordinal);
    }

    [Fact]
    public void ANumberTypedOnEitherScreenIsUsedOnTheOther()
    {
        OpenCity(former: true);
        SetCard(Card(City, "Thành phố Hồ Chí Minh"), 60_500);
        Assert.Equal($$"""{"{{BothNames}}":60500}""", Kept(OldStore));
        Assert.Equal("=60.500", Plhiv());

        Run("tt05.saveGoals", Items(Item("plhiv", 2026, "", "61.000", "Khảo sát giả")));
        var card = Card(City, "Thành phố Hồ Chí Minh");
        Assert.Equal<(double, int, string?)>((61_000d, 2026, "Khảo sát giả"), ((double)card["estimate"]!, (int)card["estimateYear"]!, (string?)card["estimateSource"]));
        Assert.Null(FormerNumber());

        // Số của riêng tỉnh cũ: dùng ở đúng địa bàn đó, phần Chỉ tiêu chỉ báo là có.
        AtFormer(former => { SetCard(former, 5000); return 0; });
        Assert.Equal(5000d, FormerNumber());
        Assert.Equal("2026=61.000 =60.500", Plhiv());
        Assert.Equal(["Đã có số nhập cho Bình Dương: 5.000. Chưa dùng vì chưa gồm cả tỉnh hiện nay."], Run("tt05.goals")["plhivParts"]!.AsArray().Select(x => (string)x!));
        SetCard(card, null);
        Assert.Equal(60_500d, (double)Card(City)["estimate"]!);
        Assert.Equal(5000d, FormerNumber());
    }

    [Fact]
    public void AllFormerProvincesTogetherAreTheWholeProvinceButNotWithoutOneOrWithAnother()
    {
        UseTier("TINH", City);
        Put(OldStore, """{"Bà Rịa - Vũng Tàu|Bình Dương|Hồ Chí Minh":70000,"Bình Dương|Hồ Chí Minh":65000,"Bà Rịa - Vũng Tàu|Bình Dương":9000,"Bình Dương|Hà Tĩnh":8000}""");
        Assert.Equal("=70.000", Plhiv());
        Assert.Equal([
            "Đã có số nhập cho Bà Rịa - Vũng Tàu, Bình Dương: 9.000. Chưa dùng vì chưa gồm cả tỉnh hiện nay.",
            "Đã có số nhập cho Bình Dương, Hồ Chí Minh: 65.000. Chưa dùng vì chưa gồm cả tỉnh hiện nay."], Run("tt05.goals")["plhivParts"]!.AsArray().Select(x => (string)x!));
        UseTier("TINH", "Hà Tĩnh");
        Assert.Equal("", Plhiv());
        Assert.Empty(Run("tt05.goals")["plhivParts"]!.AsArray());
    }

    [Fact]
    public void EqualNumbersUnderTwoNamesAreOneAndEditingChangesBoth()
    {
        OpenCity();
        Put(YearStore, """{"Hồ Chí Minh|2026":{"value":60500,"source":"","date":"2026-12-01"},"Thành phố Hồ Chí Minh|2026":{"value":60500,"source":"Nguồn giả","date":"2026-12-02"},"Hồ Chí Minh|2025":{"value":59000,"source":"","date":""}}""");
        Assert.Equal("2026=60.500 2025=59.000", Plhiv());
        Assert.Equal("Nguồn giả", (string?)Run("tt05.goals")["plhiv"]![0]!["source"]);

        Run("tt05.saveGoals", Items(Item("plhiv", 2026, "", "62.000", "Quyết định giả")));
        Assert.Equal("2026=62.000 2025=59.000", Plhiv());
        SetCard(Card(), 63_000);
        Assert.Equal("2026=63.000 2025=59.000", Plhiv());
        Run("tt05.saveGoals", Items(Item("plhiv", 2026, "", "")));
        Assert.Equal("2025=59.000", Plhiv());
        Assert.Equal((59_000d, 2025), ((double)Card()["estimate"]!, (int)Card()["estimateYear"]!));
    }

    [Theory]
    [InlineData(2026, "năm 2026")]
    [InlineData(null, "chưa ghi năm")]
    public void TwoDifferentNumbersOfAYearStayBlankUntilTheUserKeepsOne(int? year, string when)
    {
        OpenCity();
        Import(true, Copy("indicators/toan-quoc-1.xlsx"));
        if (year is null) Put(OldStore, """{"Hồ Chí Minh":60500,"Thành phố Hồ Chí Minh":61000}""");
        else
        {
            Put(OldStore, """{"Hồ Chí Minh":50000}""");
            Put(YearStore, """{"Hồ Chí Minh|2026":{"value":60500,"source":"","date":""},"Thành phố Hồ Chí Minh|2026":{"value":61000,"source":"Nguồn giả","date":"2026-12-01"},"Hồ Chí Minh|2025":{"value":59000,"source":"","date":""}}""");
        }

        var reason = $"Số người nhiễm ước tính {when} có hai số khác nhau (60.500 và 61.000), cần giữ lại một số.";
        var goal = Run("tt05.goals")["plhiv"]![0]!;
        Assert.Equal("Có hai số khác nhau, giữ lại một số.", (string?)goal["conflict"]!["text"]);
        Assert.StartsWith($"{year}=[Hồ Chí Minh:60.500 Thành phố Hồ Chí Minh:61.000]", Plhiv(), StringComparison.Ordinal);
        Assert.Equal(["", year is null ? "" : "01/12/2026"], goal["conflict"]!["numbers"]!.AsArray().Select(n => (string)n!["date"]!));
        var card = Card();
        Assert.Null(card["estimate"]);
        Assert.Null(card["rates"]![0]);
        Assert.Equal(reason, (string?)card["estimateConflict"]);

        // Báo cáo để trống 95 thứ nhất và ghi lý do, không lấy số năm trước.
        var word = Word();
        Assert.Equal(2, word.Split(reason).Length - 1);
        foreach (var other in new[] { "59.000", "50.000", "cần số người nhiễm ước tính" }) Assert.DoesNotContain(other, word, StringComparison.Ordinal);
        Assert.Contains(reason, (string?)SourceRow(Run("tt05.provinceCheck"), "goals")["note"], StringComparison.Ordinal);
        var nd30 = WordText(Nd30(true, "docx"));
        Assert.Contains(reason, nd30, StringComparison.Ordinal);
        Assert.DoesNotContain("95 thứ nhất · Biết", nd30, StringComparison.Ordinal);

        // Tệp Excel vẫn dựng được; tệp có số thì phải hỏi, không lặng lẽ ghi đè.
        var file = Template();
        if (year is not null)
        {
            var asked = ImportGoals(Edit(file, ("Số người nhiễm ước tính", "B6", 61000d)))["items"]!.AsArray().Single()!;
            Assert.Equal(("60.500 và 61.000", "61.000", true), ((string)asked["old"]!, (string)asked["value"]!, (bool)asked["conflict"]!));
        }

        // Giữ một số thì mọi nơi có số; xóa thì không số nào của năm đó hiện lại.
        Run("tt05.saveGoals", Items(Item("plhiv", year, "", "61.000", "Nguồn giả")));
        Assert.StartsWith($"{year}=61.000", Plhiv(), StringComparison.Ordinal);
        Assert.Equal(61_000d, (double)Card()["estimate"]!);
        Assert.Null(Card()["estimateConflict"]);
        Assert.Contains("61.000", Word(), StringComparison.Ordinal);
        Run("tt05.saveGoals", Items(Item("plhiv", year, "", "")));
        Assert.Equal(year is null ? "" : "2025=59.000 =50.000", Plhiv());
    }

    [Fact]
    public void ConflictCanBeSettledOrDeletedFromEitherScreen()
    {
        OpenCity();
        const string two = """{"Hồ Chí Minh|2026":{"value":60500,"source":"","date":""},"Thành phố Hồ Chí Minh|2026":{"value":61000,"source":"Nguồn giả","date":""}}""";
        Put(YearStore, two);
        SetCard(Card(), 61_000);
        Assert.Equal("2026=61.000", Plhiv());
        Assert.Equal("Nguồn giả", (string?)Card()["estimateSource"]);
        Put(YearStore, two);
        Run("tt05.saveGoals", Items(Item("plhiv", 2026, "", "")));
        Assert.Equal("", Plhiv());
        Assert.Null(Kept(YearStore));
    }

    [Fact]
    public void ReportsOfTheCityNeverUseTheNumberOfOneFormerProvince()
    {
        OpenCity();
        Import(true, Copy("indicators/toan-quoc-1.xlsx"));
        var (word, nd30) = (Word(), WordText(Nd30(true, "docx")));
        Put(OldStore, """{"Bình Dương":5000}""");
        Assert.Equal(word, Word());
        Assert.Equal(nd30, WordText(Nd30(true, "docx")));
        Put(OldStore, """{"Bình Dương":5000,"TP. Hồ Chí Minh":60500}""");
        Assert.Contains("60.500", Word(), StringComparison.Ordinal);
        Assert.Contains("Mẫu số ước tính: 60.500 người", WordText(Nd30(true, "docx")), StringComparison.Ordinal);
    }

    [Fact]
    public void DatedNumbersLiveInTheirOwnSettingSoVersion203CannotEraseThem()
    {
        UseTier("TINH", "Hà Tĩnh");
        Put(OldStore, """{"Hà Tĩnh":1500,"Nghệ An":900}""");
        Run("tt05.saveGoals", Items(Item("plhiv", 2026, "", "2000", "Quyết định giả"), Item("plhiv", 2025, "", "1900")));
        Assert.Equal("""{"Hà Tĩnh":1500,"Nghệ An":900}""", Kept(OldStore));
        Assert.Equal("""{"Hà Tĩnh|2025":{"value":1900,"source":"","date":"2026-12-01"},"Hà Tĩnh|2026":{"value":2000,"source":"Quyết định giả","date":"2026-12-01"}}""", Kept(YearStore)!.Replace(Today, "2026-12-01", StringComparison.Ordinal));

        // 2.0.3 ghi lại cả khóa cũ, chỉ gồm các số nó đọc được.
        Put(OldStore, """{"Hà Tĩnh":1600,"Nghệ An":900}""");
        Assert.Equal("2026=2.000 2025=1.900 =1.600", Plhiv());
        Run("tt05.saveGoals", Items(Item("plhiv", null, "", "1700")));
        Assert.Equal("""{"Hà Tĩnh":1700,"Nghệ An":900}""", Kept(OldStore));
    }

    private static string Today => Now.AddHours(7).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void DatedNumbersOfTheTrialBuildMoveAtTheNextWriteInOneTransaction(bool fromScreen)
    {
        UseTier("TINH", "Hà Tĩnh");
        ImportHiv("2026-09-30", ("Hà Tĩnh", 30));
        const string old = """{"Hà Tĩnh":1500,"Hà Tĩnh|2025":{"value":1900,"source":"Nguồn giả","date":"2026-11-01"},"Tỉnh Hà Tĩnh|2026":{"value":1,"source":"","date":""},"Nghệ An|2026":{"value":3300,"source":"","date":""}}""";
        const string newer = """{"Hà Tĩnh|2026":{"value":2000,"source":"","date":"2026-12-01"}}""";
        Put(OldStore, old);
        Put(YearStore, newer);
        Assert.Equal("2026=2.000 2025=1.900 =1.500", Plhiv()); // cùng tỉnh, cùng năm: lấy khóa mới
        Assert.Equal(old, Kept(OldStore));
        void Change()
        {
            if (fromScreen) SetCard(Card(), 2100);
            else Run("tt05.saveGoals", Items(Item("target", 2026, "1", "5"), Item("plhiv", 2026, "", "2100")));
        }

        // Hỏng ở bất kỳ khóa nào trong hai khóa: cả hai trở về như trước.
        foreach (var setting in new[] { OldStore, YearStore })
        {
            Sql($"CREATE TRIGGER hong BEFORE INSERT ON settings WHEN NEW.key = '{setting}' BEGIN SELECT RAISE(ABORT, 'loi gia'); END");
            Assert.ThrowsAny<Exception>(Change);
            Sql("DROP TRIGGER hong");
            Assert.Equal((old, newer, null), (Kept(OldStore), Kept(YearStore), Kept(Tt05Bridge.TargetsKey)));
        }

        Change();
        Assert.Equal("""{"Hà Tĩnh":1500}""", Kept(OldStore));
        Assert.Equal(["Hà Tĩnh|2025", "Hà Tĩnh|2026", "Nghệ An|2026"], JsonNode.Parse(Kept(YearStore)!)!.AsObject().Select(e => e.Key));
        Assert.Equal("2026=2.100 2025=1.900 =1.500", Plhiv());
        Assert.Equal("Nguồn giả", (string?)Run("tt05.goals")["plhiv"]![1]!["source"]);
        UseTier("TINH", "Nghệ An");
        Assert.Equal("2026=3.300", Plhiv());
    }

    private void Sql(string text)
    {
        using var command = session.Database.Connection.CreateCommand();
        command.CommandText = text;
        command.ExecuteNonQuery();
    }
}
