using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Export.Xlsx;
using static Head.Export.Nd30.JsNode;

namespace Head.Export.Nd30;

/// <summary>
/// Báo cáo tình hình dịch HIV/AIDS tuyến tỉnh, khu vực Viện và toàn quốc theo NĐ30
/// (legacy/src/modules/report-tier/report-tier.js): tệp Word (thể thức NĐ30, các mục đánh số La Mã, biểu đồ) và tệp Excel
/// (trang "Bao_cao" khổ A4 cùng một trang cho mỗi bảng). Số liệu là đối tượng <c>collectTierReportPayload</c> dạng JSON;
/// mô hình chỉ lấy các trường đã liệt kê.
/// </summary>
public static class Nd30Tier
{
    private const int PrintWidth = Nd30Word.PrintWidth;

    // Ô của bảng trong mô hình: số (double), chữ (string) hoặc ô thiếu (Missing, undefined của JS), như mảng của HEAD 1.0.
    private sealed record Table(IReadOnlyList<string> Headers, IReadOnlyList<IReadOnlyList<object>> Rows);

    /// <summary>Ô thiếu của một hàng (<c>undefined</c>): in vào bảng Word là chữ rỗng, không ghi ô Excel.</summary>
    private sealed class MissingCell
    {
        public static readonly MissingCell Value = new();
    }

    private sealed record Level(string Label, double Alive, double Dead, string RefDateLabel, double DiffDays);

    private sealed record Column(string Key, string Label, double Alive, double Dead, string RefDateLabel, double DiffDays);

    private sealed record Commune(string Name, string Level, double X, double Mu, double Sd, double Threshold, double MonthT);

    private sealed record ProvinceSummary(string Province, double AlertCount, double TotalCommunes, double Red, double Yellow, string PctAlerted);

    private sealed record ProvinceRow(string Province, double Total, double Alive, double Dead, double New12, string Rate, double ArtN, string ArtPct);

    private sealed record InstituteRow(string Name, double Assigned, double Active, double Total, double Alive, double Dead, double New12, string Rate, string ArtPct, string SharePct);

    private sealed record AreaRow(string Name, double Total, double Alive, double Dead, string Pct);

    private sealed record Problem(string Level, string Group, string Fact, string Question);

    private sealed class Cascade
    {
        public bool Available { get; init; }
        public string SourceLabel { get; init; } = "";
        public string SourceSummary { get; init; } = "";
        public string CutoffDate { get; init; } = "";
        public string PeriodLabel { get; init; } = "";
        public double? Estimate { get; init; }
        public double? AliveHivInfo { get; init; }
        public double? Treated { get; init; }
        public double? ViralTested { get; init; }
        public double? Suppressed { get; init; }
        public string First95 { get; init; } = "";
        public string Second95 { get; init; } = "";
        public string Coverage { get; init; } = "";
        public string Third95 { get; init; } = "";

        /// <summary>Ghi chú mẫu số của 95 thứ ba; TT05 chia cho số được xét nghiệm nên phải ghi khác.</summary>
        public string Third95Note { get; init; } = "";
        public IReadOnlyList<string> Notes { get; init; } = [];
    }

    private sealed class Model
    {
        public required string Tier { get; init; }
        public required string SignerTitle { get; init; }
        public required IReadOnlyList<string> ParentLines { get; init; }
        public required IReadOnlyList<string> UnitLines { get; init; }
        public required string DocNumberText { get; init; }
        public required string PlaceDate { get; init; }
        public required string SubjectLine { get; init; }
        public required IReadOnlyList<string> RecipientLines { get; init; }

        public required string SourceLine { get; init; }
        public required string DataCutoffDate { get; init; }
        public required string PeriodLabel { get; init; }
        public required string ComparisonLabel { get; init; }
        public required string MilestoneDate { get; init; }
        public required string FiltersText { get; init; }
        public required double SecondaryRemovedInScope { get; init; }
        public required double SecondaryRemovedTotal { get; init; }
        public required double DupTotal { get; init; }
        public required double DupCccd { get; init; }
        public required double DupCmnd { get; init; }
        public required double DupXnkd { get; init; }
        public required double? DupSuspectTotal { get; init; }
        public required string DupSuspectDetail { get; init; }
        public required double DedupUnmergedCount { get; init; }

        public required double Total { get; init; }
        public required double Alive { get; init; }
        public required double Dead { get; init; }
        public required double Unknown { get; init; }
        public required double New12 { get; init; }
        public required string New12Range { get; init; }
        public required double? PopVal { get; init; }
        public required string PopSource { get; init; }
        public required string RatePer100k { get; init; }
        public required double ArtN { get; init; }
        public required string ArtPct { get; init; }
        public required string ArtDisplay { get; init; }
        public required string KpiNotes { get; init; }

        public required string LocalLabel { get; init; }
        public required double LocalAlive { get; init; }
        public required double LocalDead { get; init; }
        public required string CmpMilestone { get; init; }
        public required Level? National { get; init; }
        public required Level? Region { get; init; }
        public required bool Missing { get; init; }
        public required string MissingNote { get; init; }
        public required string PeriodNote { get; init; }
        public required string WarnNote { get; init; }

        public required string Yearly5ComparisonLabel { get; init; }
        public required Table? Overview { get; init; }
        public required Table? BySex { get; init; }
        public required Table? ByRoute { get; init; }
        public required Table? ByRisk { get; init; }
        public required IReadOnlyList<AreaRow> ByRegion { get; init; }
        public required IReadOnlyList<AreaRow> Top5Communes { get; init; }

        public required IReadOnlyList<ProvinceRow>? ProvinceRows { get; init; }
        public required ProvinceRow? ProvinceTotals { get; init; }
        public required IReadOnlyList<string> MissingProvinces { get; init; }
        public required IReadOnlyList<InstituteRow>? InstituteRows { get; init; }
        public required InstituteRow? InstituteTotals { get; init; }

        public required Cascade Cascade { get; init; }

        public required string EvalMonthVi { get; init; }
        public required string SdLabel { get; init; }
        public required double ExcessOverMean { get; init; }
        public required bool HasSufficientBaseline { get; init; }
        public required string InsufficientBaselineMessage { get; init; }
        public required IReadOnlyList<Commune> AlertedCommunes { get; init; }
        public required IReadOnlyList<ProvinceSummary> ProvinceSummary { get; init; }

        public required Table QualityA { get; init; }
        public required Table QualityB { get; init; }
        public required Table QualityC { get; init; }
        public required IReadOnlyList<Problem> Problems { get; init; }
    }

    private static readonly HashSet<string> CentralCities = new(StringComparer.Ordinal) { "ha noi", "hai phong", "da nang", "hue", "can tho", "ho chi minh" };

    private static string StripMarks(string s)
    {
        var sb = new StringBuilder(s.Length);
        foreach (var ch in s.Normalize(NormalizationForm.FormD))
        {
            if (ch is < '̀' or > 'ͯ')
            {
                sb.Append(ch);
            }
        }

        return sb.ToString();
    }

    /// <summary><c>normKey</c>: bỏ dấu, chữ thường, bỏ tiền tố "thành phố", "tp", "tỉnh".</summary>
    private static string NormKey(string s) =>
        JsString.Trim(Spaces.Replace(KeyPrefix.Replace(JsString.ToLower(StripMarks(s).Replace('đ', 'd').Replace('Đ', 'd')), "", 1), " "));

    /// <summary><c>slugifyAscii</c>: bỏ dấu, ký tự khác chữ số và chữ cái Latin thành "_".</summary>
    private static string Slug(string s, string fallback)
    {
        var clean = SlugEdges.Replace(NonAlnum.Replace(StripMarks(s).Replace('đ', 'd').Replace('Đ', 'D'), "_"), "");
        return clean.Length > 0 ? clean : fallback;
    }

    /// <summary>Tên không dấu cho tên tệp: "Hà Tĩnh" thành "Ha_Tinh".</summary>
    public static string FileSlug(string name) => Slug(name, "Tinh");

    /// <summary><c>formatProvinceSubject</c>: "tỉnh X" hoặc "thành phố X" (thành phố trực thuộc trung ương).</summary>
    public static string ProvinceSubject(string? provinceName)
    {
        var clean = CleanSpaces(provinceName ?? "");
        if (clean.Length == 0 || clean == "Không xác định")
        {
            return "tỉnh …";
        }

        if (ProvincePrefix.IsMatch(clean))
        {
            return clean;
        }

        return CentralCities.Contains(NormKey(clean)) ? "thành phố " + clean : "tỉnh " + clean;
    }

    /// <summary><c>splitHeaderLines</c>: chữ hoa, tách hai dòng cân nhau khi dài hơn giới hạn.</summary>
    private static IReadOnlyList<string> SplitHeader(string text, int maxChars)
    {
        var clean = JsString.ToUpper(CleanSpaces(text));
        if (clean.Length == 0)
        {
            return [""];
        }

        if (clean.Length <= maxChars)
        {
            return [clean];
        }

        var words = clean.Split(' ');
        var best = -1;
        var bestDiff = double.PositiveInfinity;
        for (var i = 1; i < words.Length; i++)
        {
            var diff = Math.Abs(string.Join(" ", words[..i]).Length - string.Join(" ", words[i..]).Length);
            if (diff < bestDiff)
            {
                bestDiff = diff;
                best = i;
            }
        }

        return best > 0 ? [string.Join(" ", words[..best]), string.Join(" ", words[best..])] : [clean];
    }

    /// <summary>Thể thức mặc định theo tuyến (<c>defaultHeaderConfig</c>): cơ quan chủ quản, cơ quan ban hành, người ký, số.</summary>
    public static (string Parent, string Unit, string Signer, string DocNumber) DefaultHeader(string? tier, string? instituteName)
    {
        var t = JsString.ToUpper(string.IsNullOrEmpty(tier) ? "TINH" : tier);
        return t switch
        {
            "XA" => ("ỦY BAN NHÂN DÂN XÃ/PHƯỜNG ......", "TRẠM Y TẾ XÃ/PHƯỜNG ......", "TRƯỞNG TRẠM", "Số:        /BC-TYT"),
            "VIEN" => ("BỘ Y TẾ", JsString.ToUpper(CleanSpaces(string.IsNullOrEmpty(instituteName) ? "VIỆN KHU VỰC" : instituteName)), "VIỆN TRƯỞNG", "Số:        /BC-…"),
            "TW" => ("BỘ Y TẾ", "CỤC PHÒNG BỆNH", "CỤC TRƯỞNG", "Số:        /BC-PB"),
            _ => ("SỞ Y TẾ ......", "TRUNG TÂM KIỂM SOÁT BỆNH TẬT", "GIÁM ĐỐC", "Số:        /BC-KSBT"),
        };
    }

    /// <summary><c>getExportFilename</c>: theo tuyến, kèm ngày xuất.</summary>
    public static string FileName(JsonNode? p, double exportUtcMs, string ext)
    {
        var tier = JsString.ToUpper(StrOr(Get(p, "tier"), "TINH"));
        var stamp = Nd30Format.DateStamp(exportUtcMs);
        var e = ext.StartsWith('.') ? ext[1..] : ext;
        if (tier == "VIEN")
        {
            var inst = Get(p, "institute");
            var raw = Truthy(Get(inst, "id")) ? Get(inst, "id") : Truthy(Get(inst, "shortName")) ? Get(inst, "shortName") : Get(inst, "name");
            return $"Bao_cao_HIV_khu_vuc_{Slug(StrOr(raw, "VIEN"), "VIEN")}_{stamp}.{e}";
        }

        return tier == "TW" ? $"Bao_cao_HIV_toan_quoc_{stamp}.{e}" : $"Bao_cao_HIV_tuyen_tinh_{stamp}.{e}";
    }

    /// <summary>Tiêu đề tài liệu Word theo tuyến.</summary>
    public static string Title(string tier) => tier switch
    {
        "TINH" => "Báo cáo tình hình dịch HIV/AIDS tuyến tỉnh",
        "VIEN" => "Báo cáo tình hình dịch HIV/AIDS khu vực",
        _ => "Báo cáo tình hình dịch HIV/AIDS toàn quốc",
    };

    /// <summary><c>cleanSpaces(x || fallback)</c>.</summary>
    private static string Clean(JsonNode? n, string fallback) => CleanSpaces(StrOr(n, fallback));

    private static string Pct1(double num, double den) => Nd30Format.FixedComma(100 * num / den, 1) + "%";

    private static bool NumTruthy(double v) => v != 0 && !double.IsNaN(v);

    private static Table SanitizeTable(JsonNode? tbl) => new(
        IsArray(Get(tbl, "headers")) ? [.. Items(Get(tbl, "headers")).Select(CleanSpaces)] : [],
        IsArray(Get(tbl, "rows"))
            ? [.. Items(Get(tbl, "rows")).Select(row => IsArray(row)
                ? (IReadOnlyList<object>)[.. Items(row).Select(cell => IsNumber(cell) ? (object)Number(cell) : CleanSpaces(cell))]
                : [])]
            : []);

    private static Level? NormLevel(JsonNode? lv)
    {
        if (!Truthy(lv) || !Truthy(Get(lv, "hasData")))
        {
            return null;
        }

        var refDate = Truthy(Get(lv, "refDateLabel"))
            ? Nd30Format.Cutoff(Get(lv, "refDateLabel"), Truthy(Get(lv, "refDate")) ? Get(lv, "refDate") : JsonValue.Create(""))
            : "";
        return new Level(Clean(Get(lv, "label"), ""), NumberOr0(Get(lv, "alive")), NumberOr0(Get(lv, "dead")), refDate, NumberOr0(Get(lv, "diffDays")));
    }

    private static IReadOnlyList<string> CleanList(JsonNode? n) =>
        IsArray(n) ? [.. Items(n).Select(CleanSpaces).Where(s => s.Length > 0)] : [];

    private static double? NumberOrNull(JsonNode? n) => n is null ? null : Number(n);

    /// <summary><c>Number(x ?? 0)</c>.</summary>
    private static double Coalesce0(JsonNode? n) => n is null ? 0 : Number(n);

    private static Model BuildModel(JsonNode? p)
    {
        var rawTier = JsString.ToUpper(StrOr(Get(p, "tier"), ""));
        var tier = rawTier is "TINH" or "VIEN" or "TW" ? rawTier : "TINH";
        var provinceName = Clean(Get(p, "provinceName"), "Không xác định");
        var inst = Truthy(Get(p, "institute")) ? Get(p, "institute") : null;
        var instName = inst is null ? null : Clean(Get(inst, "name"), "");
        var instShort = inst is null ? null : Clean(Get(inst, "shortName"), "");
        var defaults = DefaultHeader(tier, instName);
        var ov = Get(p, "headerOverride");
        static string Or(string a, string b) => a.Length > 0 ? a : b;
        var parentAgency = Or(CleanSpaces(Get(ov, "parentAgency")), defaults.Parent);
        var issuingAgency = Or(CleanSpaces(Get(ov, "issuingAgency")), defaults.Unit);
        var signerTitle = Or(CleanSpaces(Get(ov, "signerTitle")), defaults.Signer);
        var place = Or(CleanSpaces(Get(ov, "place")), "......");

        var ri = Get(p, "info");
        var milestone = Nd30Format.Cutoff(Get(ri, "milestoneDate"), Get(ri, "milestoneIso"));
        var dataCutoff = Nd30Format.Cutoff(Get(ri, "dataCutoffDate"), Get(ri, "dataCutoffIso"));
        var filters = IsArray(Get(ri, "filters"))
            ? Items(Get(ri, "filters")).Where(pair => pair is JsonArray a && a.Count >= 2).Select(pair => (K: CleanSpaces(At(pair, 0)), V: CleanSpaces(At(pair, 1)))).ToList()
            : [];
        var hivSource = Clean(Get(ri, "hivSourceName"), "");
        var sourceParts = new List<string> { hivSource.Length > 0 ? $"HIV INFO ({hivSource})" : "HIV INFO" };
        if (Truthy(Get(ri, "hmedLinked")))
        {
            sourceParts.Add("HMED (đã nạp và ghép nối)");
        }
        else if (Truthy(Get(ri, "hmedLoaded")))
        {
            sourceParts.Add("HMED (đã nạp)");
        }

        if (Truthy(Get(ri, "tt05Loaded")))
        {
            sourceParts.Add("TT05 (đã nạp)");
        }

        var rk = Get(p, "kpis");
        var alive = NumberOr0(Get(rk, "alive"));
        var artN = NumberOr0(Get(rk, "artN"));
        var artPct = Or(CleanSpaces(Get(rk, "artPct")), NumTruthy(alive) ? Pct1(artN, alive) : "—");
        double? popVal = Get(rk, "popVal") is { } pv && double.IsFinite(Number(pv)) && Number(pv) > 0 ? Number(pv) : null;
        var rate = Or(CleanSpaces(Get(rk, "ratePer100k")), popVal is { } pop ? Nd30Format.FixedComma(1e5 * alive / pop, 1) : "—");
        var total = NumberOr0(Get(rk, "total"));
        var dead = NumberOr0(Get(rk, "dead"));
        var new12 = NumberOr0(Get(rk, "new12"));

        var rc = Get(p, "comparison");
        var localDefault = tier == "TINH"
            ? provinceName
            : tier == "VIEN" ? (instShort is { Length: > 0 } ? instShort : instName is { Length: > 0 } ? instName : "Khu vực") : "Toàn quốc";
        var y5 = Get(p, "yearly5");
        var dist = Get(p, "distribution");

        List<ProvinceRow>? provinceRows = null;
        ProvinceRow? provinceTotals = null;
        IReadOnlyList<string> missingProvinces = [];
        if (tier is "VIEN" or "TW")
        {
            var pt = Get(p, "provinceTable");
            provinceRows = [.. Items(Get(pt, "rows")).Select(r => new ProvinceRow(
                Clean(Get(r, "province"), "Không xác định"), NumberOr0(Get(r, "total")), NumberOr0(Get(r, "alive")), NumberOr0(Get(r, "dead")),
                NumberOr0(Get(r, "new12")), Clean(Get(r, "ratePer100k"), "—"), NumberOr0(Get(r, "artN")), Clean(Get(r, "artPct"), "—")))];
            var t = Get(pt, "totals");
            provinceTotals = Truthy(t)
                ? new ProvinceRow("", NumberOr0(Get(t, "total")), NumberOr0(Get(t, "alive")), NumberOr0(Get(t, "dead")), NumberOr0(Get(t, "new12")),
                    Clean(Get(t, "ratePer100k"), "—"), NumberOr0(Get(t, "artN")), Clean(Get(t, "artPct"), "—"))
                : new ProvinceRow("", total, alive, dead, new12, rate, artN, artPct);
            missingProvinces = CleanList(Get(pt, "missingProvinces"));
        }

        List<InstituteRow>? instituteRows = null;
        InstituteRow? instituteTotals = null;
        if (tier == "TW")
        {
            var it = Get(p, "instituteTable");
            instituteRows = [.. Items(Get(it, "rows")).Select(r => new InstituteRow(
                Clean(Get(r, "name"), ""), NumberOr0(Get(r, "assignedProvinces")), NumberOr0(Get(r, "activeProvinces")), NumberOr0(Get(r, "total")),
                NumberOr0(Get(r, "alive")), NumberOr0(Get(r, "dead")), NumberOr0(Get(r, "new12")), Clean(Get(r, "ratePer100k"), "—"),
                Clean(Get(r, "artPct"), "—"), Clean(Get(r, "sharePct"), "—")))];
            var t = Get(it, "totals");
            instituteTotals = Truthy(t)
                ? new InstituteRow("", NumberOr0(Get(t, "assignedProvinces")), NumberOr0(Get(t, "activeProvinces")), NumberOr0(Get(t, "total")),
                    NumberOr0(Get(t, "alive")), NumberOr0(Get(t, "dead")), NumberOr0(Get(t, "new12")), Clean(Get(t, "ratePer100k"), "—"), Clean(Get(t, "artPct"), "—"), "")
                : null;
        }

        var r95 = Get(p, "cascade959595");
        var tt05 = IsString(Get(r95, "sourceKind")) && Str(Get(r95, "sourceKind")) == "tt05";
        var cascade = Truthy(Get(r95, "available"))
            ? new Cascade
            {
                Available = true,
                SourceLabel = Clean(Get(r95, "sourceLabel"), tt05 ? "Số báo cáo TT05 (Bảng 4)" : "Bản ghi sau ghép HIV INFO – HMED"),
                SourceSummary = Nd30Format.DisplayDates(Clean(Get(r95, "sourceSummary"), "")),
                CutoffDate = Nd30Format.Cutoff(Truthy(Get(r95, "cutoffDate")) ? Get(r95, "cutoffDate") : JsonValue.Create(milestone), JsonValue.Create("")),
                PeriodLabel = Nd30Format.Quarter(Clean(Get(r95, "periodLabel"), "")),
                Estimate = Get(r95, "estimate") is { } est && double.IsFinite(Number(est)) ? Number(est) : null,
                AliveHivInfo = NumberOrNull(Get(r95, "aliveHivInfo")),
                Treated = NumberOrNull(Get(r95, "treated")),
                ViralTested = NumberOrNull(Get(r95, "viralTested")),
                Suppressed = NumberOrNull(Get(r95, "suppressed")),
                First95 = Clean(Get(r95, "first95"), "—"),
                Second95 = Clean(Get(r95, "second95"), "—"),
                Coverage = Clean(Get(r95, "coverage"), "—"),
                Third95 = Clean(Get(r95, "third95"), "—"),
                Third95Note = Clean(Get(r95, "third95Note"), "Mẫu số là số đang điều trị ARV"),
                Notes = CleanList(Get(r95, "notes")),
            }
            : new Cascade { Available = false, SourceLabel = Clean(Get(r95, "sourceLabel"), "Chưa chọn"), Notes = CleanList(Get(r95, "notes")) };

        var rp = Get(p, "phcr");
        var communes = tier == "TINH"
            ? Items(Get(rp, "alertedCommunes")).Select(c => new Commune(
                Clean(Get(c, "commune"), "Không xác định"),
                IsString(Get(c, "level")) && Str(Get(c, "level")) == "red" ? "red" : "yellow",
                NumberOr0(Get(c, "X")),
                Coalesce0(Get(c, "mu")),
                Coalesce0(Get(c, "sd")),
                Coalesce0(Get(c, "threshold")),
                Coalesce0(Get(c, "monthT")))).ToList()
            : [];
        var summary = tier is "VIEN" or "TW"
            ? Items(Get(rp, "provinceSummary")).Select(r => new ProvinceSummary(
                Clean(Get(r, "province"), "Không xác định"),
                NumberOr0(Get(r, "alertCount")),
                NumberOr0(Get(r, "totalCommunesWithCases")),
                NumberOr0(Get(r, "redCount")),
                NumberOr0(Get(r, "yellowCount")),
                Clean(Get(r, "pctAlerted"), Truthy(Get(r, "totalCommunesWithCases")) ? Pct1(NumberOr0(Get(r, "alertCount")), Number(Get(r, "totalCommunesWithCases"))) : "—"))).ToList()
            : [];

        var subject = tier switch
        {
            "TINH" => $"Tình hình dịch HIV/AIDS trên địa bàn tỉnh/thành phố ...... đến ngày {milestone}",
            "VIEN" => $"Tình hình dịch HIV/AIDS khu vực {(instName is { Length: > 0 } ? instName : "Viện")} phụ trách đến ngày {milestone}",
            _ => $"Tình hình dịch HIV/AIDS toàn quốc đến ngày {milestone}",
        };
        IReadOnlyList<string> recipients = tier switch
        {
            "TINH" =>
            [
                "- UBND tỉnh/thành phố ...... (để b/c);",
                "- Sở Y tế ...... (để b/c);",
                .. instName is { Length: > 0 } ? [$"- {instName} (để b/c);"] : Array.Empty<string>(),
                "- Cục Phòng bệnh – Bộ Y tế (để b/c);",
                "- Lưu: VT, PC HIV/AIDS.",
            ],
            "VIEN" => ["- Cục Phòng bệnh – Bộ Y tế (để b/c);", "- Lãnh đạo Viện (để b/c);", "- Sở Y tế, CDC các tỉnh/TP thuộc khu vực phụ trách;", "- Lưu: VT."],
            _ => ["- Lãnh đạo Bộ Y tế (để b/c);", "- Các Viện Vệ sinh dịch tễ, Viện Pasteur;", "- Sở Y tế, CDC các tỉnh/thành phố;", "- Lưu: VT."],
        };

        var comparisonLabel = Nd30Format.DisplayDates(Clean(Get(ri, "comparisonLabel"), ""));
        return new Model
        {
            Tier = tier,
            SignerTitle = signerTitle,
            ParentLines = SplitHeader(parentAgency, 22),
            UnitLines = SplitHeader(issuingAgency, 22),
            DocNumberText = defaults.DocNumber,
            PlaceDate = Nd30Format.DateBlank(place),
            SubjectLine = subject,
            RecipientLines = recipients,
            SourceLine = string.Join("; ", sourceParts),
            DataCutoffDate = dataCutoff,
            PeriodLabel = Nd30Format.DisplayDates(Clean(Get(ri, "periodLabel"), "—")),
            ComparisonLabel = comparisonLabel,
            MilestoneDate = milestone,
            FiltersText = filters.Count > 0 ? Nd30Format.DisplayDates(string.Join("; ", filters.Select(f => $"{f.K}: {f.V}"))) : "Toàn bộ dữ liệu trong phạm vi tuyến",
            SecondaryRemovedInScope = NumberOr0(Get(ri, "secondaryRemovedInScope")),
            SecondaryRemovedTotal = NumberOr0(Get(ri, "secondaryRemovedTotal")),
            DupTotal = NumberOr0(Get(ri, "dupTotal")),
            DupCccd = NumberOr0(Get(ri, "dupCCCD")),
            DupCmnd = NumberOr0(Get(ri, "dupCMND")),
            DupXnkd = NumberOr0(Get(ri, "dupXNKD")),
            DupSuspectTotal = NumberOrNull(Get(ri, "dupSuspectTotal")),
            DupSuspectDetail = Clean(Get(ri, "dupSuspectDetail"), ""),
            DedupUnmergedCount = NumberOr0(Get(ri, "dedupUnmergedCount")),
            Total = total,
            Alive = alive,
            Dead = dead,
            Unknown = NumberOr0(Get(rk, "unknown")),
            New12 = new12,
            New12Range = Nd30Format.DisplayDates(Clean(Get(rk, "new12Range"), "")),
            PopVal = popVal,
            PopSource = Clean(Get(rk, "popSource"), ""),
            RatePer100k = rate,
            ArtN = artN,
            ArtPct = artPct,
            ArtDisplay = $"{Nd30Format.Int(artN)} ({artPct})",
            KpiNotes = Nd30Format.DisplayDates(Clean(Get(rk, "notes"), "")),
            LocalLabel = Clean(Truthy(Get(rc, "localLabel")) ? Get(rc, "localLabel") : null, localDefault),
            LocalAlive = Get(rc, "localAlive") is { } la ? Number(la) : alive,
            LocalDead = Get(rc, "localDead") is { } ld ? Number(ld) : dead,
            CmpMilestone = Nd30Format.Cutoff(Truthy(Get(rc, "milestoneDate")) ? Get(rc, "milestoneDate") : JsonValue.Create(milestone), JsonValue.Create("")),
            National = NormLevel(Get(rc, "national")),
            Region = tier == "TINH" ? NormLevel(Get(rc, "region")) : null,
            Missing = Truthy(Get(rc, "missing")),
            MissingNote = Nd30Format.DisplayDates(Clean(Get(rc, "missingNote"), "")),
            PeriodNote = Nd30Format.DisplayDates(Clean(Get(rc, "periodNote"), "")),
            WarnNote = Nd30Format.DisplayDates(Clean(Get(rc, "warnNote"), "")),
            Yearly5ComparisonLabel = tier == "TINH" ? CleanSpaces(Truthy(Get(y5, "comparisonLabel")) ? Str(Get(y5, "comparisonLabel")) : comparisonLabel) : "",
            Overview = tier == "TINH" ? SanitizeTable(Get(y5, "overview")) : null,
            BySex = tier == "TINH" ? SanitizeTable(Get(y5, "bySex")) : null,
            ByRoute = tier == "TINH" ? SanitizeTable(Get(y5, "byRoute")) : null,
            ByRisk = tier == "TINH" ? SanitizeTable(Get(y5, "byRisk")) : null,
            ByRegion = tier == "TINH"
                ? [.. Items(Get(dist, "byRegion")).Select(r => new AreaRow(
                    Clean(Get(r, "name"), "Không xác định"), NumberOr0(Get(r, "total")), NumberOr0(Get(r, "alive")), NumberOr0(Get(r, "dead")),
                    Clean(Get(r, "pct"), NumTruthy(total) ? Pct1(NumberOr0(Get(r, "total")), total) : "—")))]
                : [],
            Top5Communes = tier == "TINH"
                ? [.. Items(Get(dist, "top5Communes")).Take(5).Select(r => new AreaRow(
                    Clean(Get(r, "name"), "Không xác định"), NumberOr0(Get(r, "total")), NumberOr0(Get(r, "alive")), NumberOr0(Get(r, "dead")), ""))]
                : [],
            ProvinceRows = provinceRows,
            ProvinceTotals = provinceTotals,
            MissingProvinces = missingProvinces,
            InstituteRows = instituteRows,
            InstituteTotals = instituteTotals,
            Cascade = cascade,
            EvalMonthVi = Clean(Get(rp, "evalMonthVi"), "—"),
            SdLabel = Clean(Get(rp, "sdLabel"), "SD mẫu (n−1)"),
            ExcessOverMean = Get(rp, "excessOverMean") is { } ex ? Number(ex) : 2,
            HasSufficientBaseline = Truthy(Get(rp, "hasSufficientBaseline")),
            InsufficientBaselineMessage = Clean(Get(rp, "insufficientBaselineMessage"), ""),
            AlertedCommunes = communes,
            ProvinceSummary = summary,
            QualityA = SanitizeTable(Get(Get(p, "quality"), "partA")),
            QualityB = SanitizeTable(Get(Get(p, "quality"), "partB")),
            QualityC = SanitizeTable(Get(Get(p, "quality"), "partC")),
            Problems = [.. Items(Get(p, "problems")).Select(item => new Problem(
                IsString(Get(item, "level")) && Str(Get(item, "level")) == "red" ? "red" : "yellow",
                Clean(Get(item, "group"), ""),
                Nd30Format.DisplayDates(Clean(Get(item, "fact"), "")),
                Nd30Format.DisplayDates(Clean(Get(item, "question"), ""))))],
        };
    }

    // ==================== Ô bảng ====================

    /// <summary>Chữ của ô khi in vào bảng Word (<c>buildStyledTable</c>): số theo vi-VN, chữ giữ nguyên, ô thiếu rỗng.</summary>
    private static string CellText(object v) => v switch
    {
        double d => Nd30Format.Int(d),
        string s => s,
        _ => "",
    };

    /// <summary><c>String(x)</c> của ô (số theo JS).</summary>
    private static string CellString(object v) => v switch
    {
        double d => JsNumber.ToString(d),
        string s => s,
        _ => "undefined",
    };

    private static bool CellTruthy(object? v) => v switch
    {
        double d => NumTruthy(d),
        string s => s.Length > 0,
        _ => false,
    };

    /// <summary><c>Number(row[i] || 0)</c>.</summary>
    private static double CellNumberOr0(IReadOnlyList<object> row, int i) =>
        i < row.Count && CellTruthy(row[i]) ? row[i] is double d ? d : JsString.ToNumber((string)row[i]) : 0;

    // ==================== Bảng Word ====================

    /// <summary>Bề rộng cột i; ngoài mảng là <c>undefined</c> của JS.</summary>
    private static int? Width(IReadOnlyList<int> widths, int i) => i < widths.Count ? widths[i] : null;

    private static string StyledTable(
        IReadOnlyList<int> widths,
        IReadOnlyList<string> headers,
        IReadOnlyList<IReadOnlyList<object>> rows,
        IReadOnlyList<string> aligns,
        int fontSize = 24,
        IReadOnlyCollection<int>? boldCols = null,
        bool lastRowBold = false)
    {
        var trs = new List<string>
        {
            Nd30Word.Tr(headers.Select((h, i) => Nd30Word.Cell(Nd30Word.P(Nd30Word.Run(h, fontSize, bold: true), new ParaStyle("center", 20, 20, 240)), Width(widths, i), "F2F2F2")), isHeader: true),
        };
        for (var r = 0; r < rows.Count; r++)
        {
            var summary = lastRowBold && r == rows.Count - 1;
            trs.Add(Nd30Word.Tr(rows[r].Select((val, c) =>
            {
                var align = c < aligns.Count && aligns[c].Length > 0 ? aligns[c] : val is double ? "right" : "left";
                return Nd30Word.Cell(
                    Nd30Word.P(Nd30Word.Run(CellText(val), fontSize, bold: summary || boldCols?.Contains(c) == true), new ParaStyle(align, 20, 20, 240)),
                    Width(widths, c),
                    summary ? "F7F7F7" : null);
            })));
        }

        return Nd30Word.Table(widths, trs);
    }

    /// <summary><c>compactYearBreakdownForWord</c>: [Nhóm, năm n, năm %, …] thành [Nhóm, "n (%)" theo năm].</summary>
    private static Table CompactYears(Table? tbl)
    {
        if (tbl is null || tbl.Headers.Count == 0)
        {
            return new Table([], []);
        }

        var years = new List<(string Label, int N, int P)>();
        for (var i = 1; i + 1 < tbl.Headers.Count; i += 2)
        {
            years.Add((JsString.Trim(TrailingN.Replace(tbl.Headers[i], "")), i, i + 1));
        }

        if (years.Count == 0)
        {
            return tbl;
        }

        return new Table(
            [tbl.Headers[0], .. years.Select(y => y.Label + " (n / %)")],
            [.. tbl.Rows.Select(row => (IReadOnlyList<object>)[
                row.Count > 0 ? row[0] : MissingCell.Value,
                .. years.Select(y =>
                {
                    var n = y.N < row.Count ? (row[y.N] is double d ? Nd30Format.Int(d) : CellString(row[y.N])) : "0";
                    var pct = y.P < row.Count ? CellString(row[y.P]) : "0,0%";
                    return (object)$"{n} ({pct})";
                }),
            ])]);
    }

    private static List<Column> ComparisonColumns(Model m)
    {
        var cols = new List<Column>();
        if (m.National is { } n)
        {
            cols.Add(new Column("national", n.Label.Length > 0 ? n.Label : "Cả nước", n.Alive, n.Dead, n.RefDateLabel, n.DiffDays));
        }

        if (m.Tier == "TINH" && m.Region is { } r)
        {
            cols.Add(new Column("region", r.Label.Length > 0 ? r.Label : "Khu vực", r.Alive, r.Dead, r.RefDateLabel, r.DiffDays));
        }

        cols.Add(new Column("local", m.LocalLabel, m.LocalAlive, m.LocalDead, m.CmpMilestone, 0));
        return cols;
    }

    private static (List<Column> Cols, List<string> Headers, List<IReadOnlyList<object>> Rows) ComparisonRows(Model m)
    {
        var cols = ComparisonColumns(m);
        static string PctStr(double num, double den) => den > 0 ? Pct1(num, den) : "—";
        var rows = new List<IReadOnlyList<object>>
        {
            Line("Số người nhiễm HIV còn sống", cols.Select(c => (object)c.Alive)),
            Line("Số người nhiễm HIV tử vong", cols.Select(c => (object)c.Dead)),
            Line("Ngày mốc / tham chiếu", cols.Select(c => (object)(c.DiffDays > 0 ? $"{c.RefDateLabel} (lệch {Nd30Format.Int(c.DiffDays)} ngày)" : c.RefDateLabel.Length > 0 ? c.RefDateLabel : "—"))),
        };
        if (cols.Count > 1)
        {
            var local = cols[^1];
            rows.Add(Line($"Tỷ trọng {local.Label} (còn sống)", cols.Select(c => (object)(c.Key == "local" ? "100,0%" : PctStr(local.Alive, c.Alive)))));
            rows.Add(Line($"Tỷ trọng {local.Label} (tử vong)", cols.Select(c => (object)(c.Key == "local" ? "100,0%" : PctStr(local.Dead, c.Dead)))));
        }

        return (cols, ["Chỉ số", .. cols.Select(c => c.Label)], rows);
    }

    private static IReadOnlyList<object> Line(string label, IEnumerable<object> rest) => [label, .. rest];

    private static List<IReadOnlyList<object>> CascadeRows(Cascade c)
    {
        static string N(double? v) => v is { } d ? Nd30Format.Int(d) : "—";
        var rows = new List<IReadOnlyList<object>>
        {
            new object[] { "Nguồn số đang điều trị", c.SourceLabel, c.PeriodLabel.Length > 0 ? c.PeriodLabel : c.CutoffDate.Length > 0 ? c.CutoffDate : "—", c.SourceSummary.Length > 0 ? c.SourceSummary : "—" },
            new object[] { "Người nhiễm HIV còn sống (HIV INFO)", N(c.AliveHivInfo), "—", $"Tính tại mốc {(c.CutoffDate.Length > 0 ? c.CutoffDate : "—")}" },
        };
        if (c.Estimate is { } est)
        {
            rows.Add(new object[] { "95 thứ nhất · Biết tình trạng nhiễm HIV", N(c.AliveHivInfo), c.First95, $"Mẫu số ước tính: {Nd30Format.Int(est)} người" });
        }

        rows.Add(new object[] { "95 thứ hai · Đang điều trị ARV", N(c.Treated), c.Second95, $"Nguồn: {c.SourceLabel}" });
        rows.Add(new object[] { "Độ phủ xét nghiệm TLVR 12 tháng", N(c.ViralTested), c.Coverage, "Mẫu số là số đang điều trị ARV" });
        rows.Add(new object[] { "95 thứ ba · Ức chế TLVR < 1.000 bản sao/ml", N(c.Suppressed), c.Third95, c.Third95Note });
        return rows;
    }

    // ==================== Biểu đồ ====================

    private static ChartSpec? ComparisonChart(List<Column> cols, string tier)
    {
        if (cols.Count < 2)
        {
            return null;
        }

        var local = cols.FirstOrDefault(c => c.Key == "local");
        var refs = cols.Where(c => c.Key != "local" && (c.Alive > 0 || c.Dead > 0)).ToList();
        if (local is null || refs.Count == 0)
        {
            return null;
        }

        var ordered = refs.Where(c => c.Key == "region").Concat(refs.Where(c => c.Key == "national")).ToList();
        static double Ratio(double n, double d) => !(d > 0) || !double.IsFinite(n) ? 0 : JsNumber.Round(n / d * 1e6) / 1e6;
        var series = ordered.Select(r => new ChartSeries(
            $"So với {r.Label}",
            r.Key == "region" ? "157F8C" : "2A78D6",
            [Ratio(local.Alive, r.Alive), Ratio(local.Dead, r.Dead)])).ToList();
        var max = series.SelectMany(s => s.Data).Aggregate(0.0, (a, b) => double.IsNaN(a) || double.IsNaN(b) ? double.NaN : Math.Max(a, b));
        var two = max > 0 && max < 0.01;
        var hasRegion = ordered.Any(c => c.Key == "region");
        var hasNational = ordered.Any(c => c.Key == "national");
        var title = tier switch
        {
            "TINH" => hasRegion && hasNational
                ? "Tỷ trọng của tỉnh so với khu vực và cả nước (%)"
                : hasRegion ? "Tỷ trọng của tỉnh so với khu vực (%)" : "Tỷ trọng của tỉnh so với cả nước (%)",
            "VIEN" => "Tỷ trọng của khu vực so với cả nước (%)",
            _ => "Tỷ trọng so với số đối chiếu cả nước (%)",
        };
        return new ChartSpec(title, "bar-clustered", "Chỉ số", ["Còn sống", "Tử vong"], series, IsPercent: true,
            AxisFormatCode: two ? "0.00%" : "0.0%", LabelFormatCode: two ? "0.00%;-0.00%;;" : "0.0%;-0.0%;;");
    }

    private static ChartSpec? Yearly5SexChart(Model m)
    {
        if (m.BySex is { } bySex && bySex.Headers.Count >= 3 && bySex.Rows.Count > 0)
        {
            var years = new List<(string Label, int N)>();
            for (var i = 1; i + 1 < bySex.Headers.Count; i += 2)
            {
                years.Add((JsString.Trim(TrailingN.Replace(bySex.Headers[i], "")), i));
            }

            if (years.Count > 0)
            {
                static string Color(object? lbl, int idx)
                {
                    var s = JsString.ToLower(CellTruthy(lbl) ? CellString(lbl!) : "");
                    if (s.Contains("nam", StringComparison.Ordinal))
                    {
                        return "2A78D6";
                    }

                    if (s.Contains("nữ", StringComparison.Ordinal) || s.Contains("nu", StringComparison.Ordinal))
                    {
                        return "E87BA4";
                    }

                    return idx == 0 ? "2A78D6" : idx == 1 ? "E87BA4" : "9AA5B4";
                }

                return new ChartSpec(
                    "Ca mới phát hiện theo năm và giới tính (5 năm gần nhất)",
                    "col-stacked",
                    "Năm",
                    [.. years.Select(y => y.Label)],
                    [.. bySex.Rows.Select((row, idx) =>
                    {
                        var first = row.Count > 0 ? row[0] : null;
                        return new ChartSeries(
                            CellTruthy(first) ? CellString(first!) : "Khác",
                            Color(first, idx),
                            [.. years.Select(y =>
                            {
                                var raw = y.N < row.Count ? row[y.N] : null;
                                var v = raw is double d
                                    ? d
                                    : JsString.ToNumber(ReplaceFirst((CellTruthy(raw) ? CellString(raw!) : "0").Replace(".", "", StringComparison.Ordinal), ",", "."));
                                return double.IsFinite(v) ? v : 0;
                            })]);
                    })]);
            }
        }

        if (m.Overview is { Rows.Count: > 0 } ov)
        {
            return new ChartSpec(
                "Ca mới phát hiện và tử vong theo năm (5 năm gần nhất)",
                "col-clustered",
                "Năm",
                [.. ov.Rows.Select(r => r.Count > 0 && CellTruthy(r[0]) ? CellString(r[0]) : "")],
                [
                    new("Mới phát hiện", "2A78D6", [.. ov.Rows.Select(r => CellNumberOr0(r, 1))]),
                    new("Tử vong", "EB6834", [.. ov.Rows.Select(r => CellNumberOr0(r, 2))]),
                ]);
        }

        return null;
    }

    private static string ReplaceFirst(string s, string a, string b)
    {
        var i = s.IndexOf(a, StringComparison.Ordinal);
        return i < 0 ? s : s[..i] + b + s[(i + a.Length)..];
    }

    private static ChartSpec? ProvinceChart(IReadOnlyList<ProvinceRow>? all, int maxRows = 15)
    {
        if (all is not { Count: > 0 })
        {
            return null;
        }

        var rows = all.Take(maxRows).ToList();
        var title = all.Count > rows.Count
            ? $"Top {rows.Count} tỉnh/TP có số ca nhiễm HIV cao nhất (Còn sống và Tử vong)"
            : "Phân bố người nhiễm HIV theo tỉnh/thành phố (Còn sống và Tử vong)";
        return new ChartSpec(title, "bar-clustered", "Tỉnh/TP", [.. rows.Select(r => r.Province)],
            [new("Còn sống", "1BAF7A", [.. rows.Select(r => r.Alive)]), new("Tử vong", "EB6834", [.. rows.Select(r => r.Dead)])], RowCount: rows.Count);
    }

    private static ChartSpec? InstituteChart(IReadOnlyList<InstituteRow>? rows) =>
        rows is not { Count: > 0 }
            ? null
            : new ChartSpec("Phân bố người nhiễm HIV theo 4 Viện khu vực (Còn sống và Tử vong)", "bar-clustered", "Viện khu vực", [.. rows.Select(r => r.Name)],
                [new("Còn sống", "1BAF7A", [.. rows.Select(r => r.Alive)]), new("Tử vong", "EB6834", [.. rows.Select(r => r.Dead)])], RowCount: rows.Count);

    // ==================== Word ====================

    private static string Para(string run, string align = "left", int before = 0, int after = 120, int line = 276) =>
        Nd30Word.P(run, new ParaStyle(align, before, after, line));

    /// <summary>Bề rộng cột: cột đầu cố định, các cột sau chia đều phần còn lại, cột cuối nhận phần dư.</summary>
    private static int[] SpreadWidths(int first, int nCols)
    {
        var other = (PrintWidth - first) / Math.Max(1, nCols - 1);
        return [first, .. Enumerable.Range(0, Math.Max(0, nCols - 1)).Select(i => i == nCols - 2 ? PrintWidth - first - (other * (nCols - 2)) : other)];
    }

    private static string[] Aligns(string first, string rest, int n) => [first, .. Enumerable.Repeat(rest, Math.Max(0, n - 1))];

    private static string ExcessText(double v) => ReplaceFirst(JsNumber.ToString(v), ".", ",");

    /// <summary>Tệp Word (<c>buildDocxBytes</c>).</summary>
    public static byte[] Docx(JsonNode? payload, double exportUtcMs)
    {
        var m = BuildModel(payload);
        var parts = new List<string>();
        var charts = new List<WordChart>();
        void PushChart(ChartSpec? spec, string name, double cx, double cy)
        {
            if (spec is null || spec.Categories.Count == 0 || spec.Series.Count == 0)
            {
                return;
            }

            var rId = $"rId{4 + charts.Count}";
            charts.Add(new WordChart(rId, spec));
            parts.Add(Nd30Word.ChartParagraph(rId, charts.Count, name, cx, cy));
        }

        var maxAgency = m.ParentLines.Concat(m.UnitLines).Max(s => s.Length);
        parts.AddRange(Nd30Word.HeaderParts(m.ParentLines, m.UnitLines, m.DocNumberText, m.PlaceDate, m.SubjectLine, maxAgency > 21 ? 24 : 26, m.PlaceDate.Length > 46 ? 24 : 26));

        string[] roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
        var sec = 0;
        string Next(string title) => Nd30Word.Heading($"{roman[sec++]}. {title}");
        string Empty(string text, int after = 100) => Para(Nd30Word.Run(text, 26, italic: true), after: after);

        parts.Add(Next("Thông tin chung"));
        var infoLines = new List<string[]>
        {
            new[] { "Nguồn dữ liệu: ", m.SourceLine },
            new[] { "Ngày chốt dữ liệu: ", m.DataCutoffDate, "   |   Kỳ báo cáo: ", m.PeriodLabel },
            m.ComparisonLabel.Length > 0 ? ["Mốc báo cáo (T): ", m.MilestoneDate, "   |   So sánh năm: ", m.ComparisonLabel] : ["Mốc báo cáo (T): ", m.MilestoneDate],
            new[] { "Bộ lọc chung đang áp dụng: ", m.FiltersText },
            new[]
            {
                "Xử lý trùng & ca phụ: ",
                $"Số ca phụ đã loại: {Nd30Format.Int(m.SecondaryRemovedInScope)}"
                    + (m.SecondaryRemovedTotal > m.SecondaryRemovedInScope ? $" (toàn file: {Nd30Format.Int(m.SecondaryRemovedTotal)})" : "")
                    + $"; Số bản ghi gộp trùng: {Nd30Format.Int(m.DupTotal)} (CCCD: {Nd30Format.Int(m.DupCccd)}, CMND: {Nd30Format.Int(m.DupCmnd)}, Ngày XNKĐ: {Nd30Format.Int(m.DupXnkd)})"
                    + (m.DupSuspectTotal is { } ds ? $"; Số ca nghi trùng: {Nd30Format.Int(ds)} ({(m.DupSuspectDetail.Length > 0 ? m.DupSuspectDetail : "Không có bản ghi nghi trùng")})" : "")
                    + ".",
            },
        };
        if (m.DedupUnmergedCount > 0)
        {
            infoLines.Add(["Gỡ gộp trùng: ", $"Đã gỡ {Nd30Format.Int(m.DedupUnmergedCount)} bản ghi khỏi gộp trùng theo quyết định người dùng."]);
        }

        foreach (var segs in infoLines)
        {
            parts.Add(Nd30Word.P(segs.Select((t, i) => Nd30Word.Run(t, 26, bold: i % 2 == 0)), new ParaStyle("left", 0, 100, 276)));
        }

        parts.Add(Next("Chỉ số chính"));
        var kpiRows = new List<IReadOnlyList<object>>
        {
            new object[] { "Lũy tích phát hiện", Nd30Format.Int(m.Total), $"Tính tại mốc {m.MilestoneDate}" },
            new object[] { "Số người nhiễm HIV còn sống", Nd30Format.Int(m.Alive), $"Tính tại mốc {m.MilestoneDate}" },
            new object[] { "Số người nhiễm HIV tử vong", Nd30Format.Int(m.Dead), $"Tính tại mốc {m.MilestoneDate}" },
            new object[] { "Số ca tử vong không rõ ngày", Nd30Format.Int(m.Unknown), "Chưa tính vào còn sống/tử vong" },
            new object[] { "Ca mới phát hiện (12 tháng gần nhất)", Nd30Format.Int(m.New12), m.New12Range.Length > 0 ? $"Từ {m.New12Range}" : "12 tháng tính đến mốc T" },
            new object[]
            {
                "Tỷ lệ nhiễm HIV/100.000 dân",
                m.RatePer100k,
                m.PopVal is { } pop ? $"Dân số: {Nd30Format.Int(pop)}{(m.PopSource.Length > 0 ? " (" + m.PopSource + ")" : "")}" : "Chưa có dữ liệu dân số",
            },
            new object[] { "Còn sống đang điều trị ARV (tỷ lệ %)", m.ArtDisplay, $"Tính trên {Nd30Format.Int(m.Alive)} người còn sống" },
        };
        parts.Add(StyledTable([3800, 1800, 3471], ["Chỉ số", "Giá trị", "Ghi chú"], kpiRows, ["left", "right", "left"], 24, [1]));
        if (m.KpiNotes.Length > 0)
        {
            parts.Add(Para(Nd30Word.Run("Ghi chú: " + m.KpiNotes + ".", 24, italic: true), before: 80));
        }

        var cmp = ComparisonRows(m);
        var cmpNotes = new[] { m.Missing ? m.MissingNote : "", m.PeriodNote, m.WarnNote }
            .Concat(cmp.Cols.Where(c => c.DiffDays > 0).Select(c => $"{c.Label}: lệch {Nd30Format.Int(c.DiffDays)} ngày so với mốc báo cáo."))
            .Where(s => s.Length > 0).ToList();
        void ComparisonSection(string title, int firstW, string chartName)
        {
            parts.Add(Next(title));
            var n = cmp.Headers.Count;
            parts.Add(StyledTable(SpreadWidths(firstW, n), cmp.Headers, cmp.Rows, Aligns("left", "right", n)));
            if (cmpNotes.Count > 0)
            {
                parts.Add(Para(Nd30Word.Run(string.Join(" ", cmpNotes), 24, italic: true), before: 80));
            }

            PushChart(ComparisonChart(cmp.Cols, m.Tier), chartName, 5580000, 2500000);
        }

        void ProvinceSection(string title, string totalLabel, string missingText, string chartName)
        {
            parts.Add(Next(title));
            var pRows = (m.ProvinceRows ?? []).Select(r => (IReadOnlyList<object>)[r.Province, r.Total, r.Alive, r.Dead, r.New12, r.Rate, r.ArtPct]).ToList();
            if (pRows.Count > 0)
            {
                var t = m.ProvinceTotals!;
                pRows.Add([totalLabel, t.Total, t.Alive, t.Dead, t.New12, t.Rate, t.ArtPct]);
                parts.Add(StyledTable([2171, 1150, 1150, 1050, 1150, 1250, 1150], ["Tỉnh/TP", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12T", "Tỷ lệ/100.000", "% ARV"], pRows,
                    ["left", "right", "right", "right", "right", "right", "right"], 24, lastRowBold: true));
            }
            else
            {
                parts.Add(Empty("Không có số liệu tỉnh/thành phố trong phạm vi lọc."));
            }

            if (m.MissingProvinces.Count > 0)
            {
                parts.Add(Para(Nd30Word.Run(missingText, 24, italic: true), before: 80));
            }

            if (ProvinceChart(m.ProvinceRows) is { } spec)
            {
                var cy = Math.Min(5400000, Math.Max(2700000, (spec.RowCount * 380000) + 1000000));
                PushChart(spec, chartName, 5580000, cy);
            }
        }

        if (m.Tier == "TINH")
        {
            ComparisonSection("So sánh Cả nước – Khu vực – Tỉnh", 3071, "SoSanh3Cap");

            parts.Add(Next("Ca mới phát hiện theo năm (5 năm gần nhất)"));
            if (m.Yearly5ComparisonLabel.Length > 0)
            {
                parts.Add(Para(Nd30Word.Run($"Chế độ so sánh: {m.Yearly5ComparisonLabel}.", 24, italic: true), after: 80));
            }

            if (m.Overview is { Rows.Count: > 0 } ov)
            {
                parts.Add(Nd30Word.SubHeading("1. Tổng số ca mới phát hiện và tử vong theo năm"));
                parts.Add(StyledTable([2271, 2300, 2250, 2250], ov.Headers, ov.Rows, ["center", "right", "right", "right"]));
            }

            void Breakdown(string subTitle, Table? raw)
            {
                var compact = CompactYears(raw);
                if (compact.Headers.Count == 0 || compact.Rows.Count == 0)
                {
                    return;
                }

                parts.Add(Nd30Word.SubHeading(subTitle));
                var nc = compact.Headers.Count;
                parts.Add(StyledTable(SpreadWidths(nc <= 4 ? 3071 : 2171, nc), compact.Headers, compact.Rows, Aligns("left", "right", nc), nc > 5 ? 22 : 24));
            }

            Breakdown("2. Ca mới phát hiện theo giới tính", m.BySex);
            PushChart(Yearly5SexChart(m), "CaMoi5NamTheoGioi", 5580000, 2950000);
            Breakdown("3. Ca mới phát hiện theo đường lây truyền", m.ByRoute);
            Breakdown("4. Ca mới phát hiện theo nhóm đối tượng", m.ByRisk);

            parts.Add(Next("Phân bố theo khu vực (tỉnh cũ) và 5 xã/phường cao nhất"));
            parts.Add(Nd30Word.SubHeading("1. Phân bố người nhiễm theo khu vực (tỉnh cũ)"));
            if (m.ByRegion.Count > 0)
            {
                parts.Add(StyledTable([3071, 1500, 1500, 1500, 1500], ["Khu vực (tỉnh cũ)", "Lũy tích", "Còn sống", "Tử vong", "Tỷ trọng (%)"],
                    [.. m.ByRegion.Select(r => (IReadOnlyList<object>)[r.Name, r.Total, r.Alive, r.Dead, r.Pct])], ["left", "right", "right", "right", "right"]));
            }
            else
            {
                parts.Add(Empty("Không có dữ liệu phân bố khu vực."));
            }

            parts.Add(Nd30Word.SubHeading("2. Năm xã/phường có số ca nhiễm cao nhất"));
            if (m.Top5Communes.Count > 0)
            {
                parts.Add(StyledTable([800, 3771, 1500, 1500, 1500], ["STT", "Xã/Phường", "Lũy tích", "Còn sống", "Tử vong"],
                    [.. m.Top5Communes.Select((r, i) => (IReadOnlyList<object>)[(i + 1).ToString(CultureInfo.InvariantCulture), r.Name, r.Total, r.Alive, r.Dead])],
                    ["center", "left", "right", "right", "right"]));
            }
            else
            {
                parts.Add(Empty("Không có dữ liệu xã/phường."));
            }
        }
        else if (m.Tier == "VIEN")
        {
            ComparisonSection("So sánh Khu vực với Cả nước", 3471, "SoSanhKhuVucCaNuoc");
            ProvinceSection(
                "Tổng hợp số liệu theo từng tỉnh/thành phố thuộc khu vực Viện",
                "Tổng cộng",
                $"Tỉnh/TP thuộc khu vực phụ trách chưa có bản ghi trong dữ liệu nạp: {string.Join(", ", m.MissingProvinces)}.",
                "PhanBoTheoTinhVien");
        }
        else
        {
            ComparisonSection("So sánh số liệu toàn quốc (đối chiếu)", 3471, "SoSanhToanQuoc");

            parts.Add(Next("Tổng hợp theo 4 Viện khu vực (theo QĐ 1108/QĐ-BYT)"));
            var instRows = (m.InstituteRows ?? []).Select(r => (IReadOnlyList<object>)[
                r.Name, $"{JsNumber.ToString(r.Active)}/{JsNumber.ToString(r.Assigned)}", r.Total, r.Alive, r.Dead, r.New12, r.ArtPct, r.SharePct]).ToList();
            if (instRows.Count > 0)
            {
                var it = m.InstituteTotals;
                if (it is not null)
                {
                    instRows.Add(["Tổng toàn quốc", $"{JsNumber.ToString(it.Active)}/{JsNumber.ToString(it.Assigned)}", it.Total, it.Alive, it.Dead, it.New12, it.ArtPct, "100,0%"]);
                }

                parts.Add(StyledTable([2471, 900, 1000, 1000, 900, 950, 900, 950],
                    ["Viện khu vực", "Tỉnh có DL/PC", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12T", "% ARV", "Tỷ trọng"], instRows,
                    ["left", "center", "right", "right", "right", "right", "right", "right"], 22, lastRowBold: it is not null));
            }
            else
            {
                parts.Add(Empty("Không có số liệu phân bố theo 4 Viện."));
            }

            PushChart(InstituteChart(m.InstituteRows), "PhanBo4Vien", 5580000, 2950000);
            ProvinceSection(
                "Tổng hợp theo từng tỉnh/thành phố toàn quốc",
                "Tổng toàn quốc",
                $"Tỉnh/TP chưa có bản ghi trong dữ liệu nạp ({m.MissingProvinces.Count} tỉnh): {string.Join(", ", m.MissingProvinces)}.",
                "PhanBoTheoTinhTQ");
        }

        parts.Add(Next("Chuỗi 95-95-95"));
        var c95 = m.Cascade;
        if (c95.Available)
        {
            parts.Add(Nd30Word.P(
                [
                    Nd30Word.Run("Nguồn số đang điều trị đang chọn: ", 26, bold: true),
                    Nd30Word.Run(c95.SourceLabel + (c95.PeriodLabel.Length > 0 ? $" ({c95.PeriodLabel})" : ""), 26),
                ],
                new ParaStyle("left", 0, 100, 276)));
            parts.Add(StyledTable([3200, 1400, 1200, 3271], ["Chỉ số 95-95-95", "Số người", "Tỷ lệ", "Ghi chú / Nguồn"], CascadeRows(c95), ["left", "right", "right", "left"], 24, [2]));
            if (c95.Notes.Count > 0)
            {
                parts.Add(Para(Nd30Word.Run(string.Join(" ", c95.Notes), 24, italic: true), before: 80));
            }
        }
        else
        {
            parts.Add(Nd30Word.P(
                [
                    Nd30Word.Run("Tình trạng dữ liệu 95-95-95: ", 26, bold: true),
                    Nd30Word.Run("chưa có dữ liệu (chưa thực hiện ghép nối HIV INFO – HMED và chưa có số liệu TT05 Bảng 4 cho phạm vi đang chọn).", 26, italic: true),
                ],
                new ParaStyle("left", 0, 120, 276)));
        }

        parts.Add(Next(m.Tier == "TINH" ? "Cảnh báo dịch PHCR" : "Cảnh báo dịch PHCR theo tỉnh/thành phố"));
        parts.Add(Nd30Word.P(
            [
                Nd30Word.Run("Tham số PHCR: ", 26, bold: true),
                Nd30Word.Run($"Tháng đánh giá T: {m.EvalMonthVi} | Cách tính SD: {m.SdLabel} | Ngưỡng vượt TB: X > μ + {ExcessText(m.ExcessOverMean)} (theo dự thảo HD PHCR 01/12/2026 – chưa ban hành).", 26),
            ],
            new ParaStyle("left", 0, 100, 276)));
        if (!m.HasSufficientBaseline && m.InsufficientBaselineMessage.Length > 0)
        {
            parts.Add(Para(Nd30Word.Run("Lưu ý nền dữ liệu: " + m.InsufficientBaselineMessage + ".", 24, italic: true), after: 80));
        }

        if (m.Tier == "TINH")
        {
            if (m.AlertedCommunes.Count > 0)
            {
                parts.Add(StyledTable([2771, 1000, 1000, 1100, 1100, 1100, 1000], ["Xã/Phường", "Mức", "X (12T)", "μ (TB nền)", "σ (SD)", "μ+2σ", "Ca tháng T"],
                    [.. m.AlertedCommunes.Select(c => (IReadOnlyList<object>)[c.Name, c.Level == "red" ? "Đỏ" : "Vàng", c.X, Nd30Format.Dec(c.Mu), Nd30Format.Dec(c.Sd), Nd30Format.Dec(c.Threshold), c.MonthT])],
                    ["left", "center", "right", "right", "right", "right", "right"], 24, [1, 2]));
            }
            else
            {
                parts.Add(Empty("Không có xã/phường nào vượt ngưỡng cảnh báo PHCR trong kỳ đánh giá."));
            }
        }
        else if (m.ProvinceSummary.Count > 0)
        {
            var pSum = m.ProvinceSummary;
            var totAlert = pSum.Aggregate(0.0, (s, r) => s + r.AlertCount);
            var totComm = pSum.Aggregate(0.0, (s, r) => s + r.TotalCommunes);
            var rows = pSum.Select(r => (IReadOnlyList<object>)[r.Province, $"{Nd30Format.Int(r.AlertCount)} / {Nd30Format.Int(r.TotalCommunes)}", r.Red, r.Yellow, r.PctAlerted]).ToList();
            if (pSum.Count > 1)
            {
                rows.Add(["Tổng cộng", $"{Nd30Format.Int(totAlert)} / {Nd30Format.Int(totComm)}", pSum.Aggregate(0.0, (s, r) => s + r.Red), pSum.Aggregate(0.0, (s, r) => s + r.Yellow),
                    NumTruthy(totComm) ? Pct1(totAlert, totComm) : "—"]);
            }

            parts.Add(StyledTable([2871, 1800, 1400, 1400, 1600], ["Tỉnh/TP", "Số xã cảnh báo / Tổng xã có ca", "Xã mức Đỏ", "Xã mức Vàng", "Tỷ lệ xã cảnh báo"], rows,
                ["left", "center", "right", "right", "right"], 24, lastRowBold: pSum.Count > 1));
        }
        else
        {
            parts.Add(Empty("Không có dữ liệu đánh giá PHCR theo tỉnh/thành phố trong phạm vi lọc."));
        }

        parts.Add(Para(Nd30Word.Run(Nd30Word.PhcrDisclaimer, 26, bold: true, italic: true), before: 80));

        parts.Add(Next("Chất lượng dữ liệu"));
        void Quality(string sub, Table t, int[] widths, int headerCount, string[] fallback, string[] aligns, string empty)
        {
            parts.Add(Nd30Word.SubHeading(sub));
            parts.Add(t.Rows.Count > 0 ? StyledTable(widths, t.Headers.Count == headerCount ? t.Headers : fallback, t.Rows, aligns) : Empty(empty, 80));
        }

        Quality("A. Thiếu thông tin (trong số còn sống)", m.QualityA, [4471, 1500, 1500, 1600], 4, ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"], ["left", "right", "right", "right"], "Không có số liệu mục A.");
        Quality("B. Tình hình thực hiện xét nghiệm nhiễm mới", m.QualityB, [6471, 2600], 2, ["Chỉ số", "Số hồ sơ / tỷ lệ"], ["left", "right"], "Không có số liệu mục B.");
        Quality("C. Lỗi logic và cờ chất lượng", m.QualityC, [7071, 2000], 2, ["Chỉ số", "Số hồ sơ"], ["left", "right"], "Không có số liệu mục C.");

        parts.Add(Next("Nhận xét, kiến nghị"));
        parts.Add(Para(Nd30Word.Run("Các tín hiệu dưới đây tổng hợp từ tab Vấn đề theo ngưỡng của tuyến (chỉ gồm dữ kiện và câu hỏi cần xác minh, không suy ra nguyên nhân):", 24, italic: true), after: 100));
        if (m.Problems.Count > 0)
        {
            parts.Add(StyledTable([650, 850, 1250, 3221, 3100], ["STT", "Mức", "Nhóm", "Dữ kiện ghi nhận", "Câu hỏi cần tìm hiểu"],
                [.. m.Problems.Select((pr, i) => (IReadOnlyList<object>)[(i + 1).ToString(CultureInfo.InvariantCulture), pr.Level == "red" ? "Đỏ" : "Vàng", pr.Group, pr.Fact, pr.Question])],
                ["center", "center", "left", "left", "left"], 22, [1]));
        }
        else
        {
            parts.Add(Empty("Không có tín hiệu Đỏ/Vàng nào vượt ngưỡng cảnh báo trong dữ liệu/bộ lọc đang chọn."));
        }

        parts.Add(Nd30Word.SubHeading("Nhận xét bổ sung và kiến nghị của đơn vị:"));
        parts.Add(Nd30Word.BlankBox(5));
        parts.AddRange(Nd30Word.SignatureParts(m.RecipientLines, m.SignerTitle));

        return Nd30Word.PackDocx(Nd30Word.Document(parts, charts.Count > 0), Title(m.Tier), "HEAD", exportUtcMs, charts);
    }

    // ==================== Excel ====================

    private static XlsxCell? ToCell(object? v) => v switch
    {
        double d => (XlsxCell?)XlsxCell.Num(d),
        string s => XlsxCell.Str(s),
        XlsxCell c => c,
        _ => null,
    };

    private static IReadOnlyList<XlsxCell?> Row(IEnumerable<object?> cells) => [.. cells.Select(ToCell)];

    /// <summary>Độ dài ô khi dò độ rộng cột của trang bảng (<c>appendTableSheet</c>).</summary>
    private static int CellLength(XlsxCell? c) => c switch
    {
        null => 2,
        { Kind: XlsxCellKind.Date } d => ((d.Format ?? "").Contains("hh", StringComparison.Ordinal) ? 18 : 12) + 2,
        { Kind: XlsxCellKind.Number, Format: not null } => 12,
        { Kind: XlsxCellKind.Number } n => JsNumber.ToString(n.Number).Length + 2,
        { } t => (t.Text ?? "").Length + 2,
    };

    private static XlsxSheet TableSheet(ISet<string> used, string rawName, string title, IReadOnlyList<XlsxCell?> headers, IReadOnlyList<IReadOnlyList<XlsxCell?>> rows, IReadOnlyList<string> notes)
    {
        var aoa = new List<IReadOnlyList<XlsxCell?>> { new XlsxCell?[] { XlsxCell.Str(title) }, Array.Empty<XlsxCell?>(), headers };
        aoa.AddRange(rows);
        if (notes.Count > 0)
        {
            aoa.Add([]);
            aoa.AddRange(notes.Select(n => (IReadOnlyList<XlsxCell?>)[XlsxCell.Str(n)]));
        }

        var widths = new List<double>();
        foreach (var row in aoa.Skip(2))
        {
            for (var i = 0; i < row.Count; i++)
            {
                var len = CellLength(row[i]);
                if (i >= widths.Count)
                {
                    widths.Add(Math.Min(48, Math.Max(12, len)));
                }
                else
                {
                    widths[i] = Math.Min(48, Math.Max(widths[i], len));
                }
            }
        }

        return new XlsxSheet(Nd30Format.SheetName(rawName, "Bang", used), aoa, widths);
    }

    /// <summary>Tệp Excel (<c>buildXlsxBytes</c>): trang "Bao_cao" khổ A4 cùng các trang số liệu, biểu đồ trên trang 1.</summary>
    public static byte[] Xlsx(JsonNode? payload)
    {
        var m = BuildModel(payload);
        var used = new HashSet<string>(StringComparer.Ordinal);
        var aoa = new List<IReadOnlyList<XlsxCell?>>();
        var merges = new List<(int, int, int, int)>();
        const int ColCount = 8;
        void PushMerged(string text, int colEnd = ColCount - 1)
        {
            merges.Add((aoa.Count, 0, aoa.Count, colEnd));
            aoa.Add([XlsxCell.Str(text), .. Enumerable.Repeat<XlsxCell?>(XlsxCell.Str(""), ColCount - 1)]);
        }

        void Push(params object?[] cells) => aoa.Add(Row(cells));
        void Merge(int c1, int c2) => merges.Add((aoa.Count - 1, c1, aoa.Count - 1, c2));
        static IReadOnlyList<XlsxCell?> H(IEnumerable<string> h) => [.. h.Select(x => (XlsxCell?)XlsxCell.Str(x))];
        static List<IReadOnlyList<XlsxCell?>> Rows(IEnumerable<IReadOnlyList<object>> rows) => [.. rows.Select(r => Row(r))];
        void Inline(IReadOnlyList<XlsxCell?> headers, IEnumerable<IReadOnlyList<XlsxCell?>> rows)
        {
            aoa.Add(headers);
            aoa.AddRange(rows);
        }

        var left = m.ParentLines.Concat(m.UnitLines).ToList();
        string[] right = ["CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", "Độc lập - Tự do - Hạnh phúc"];
        for (var i = 0; i < Math.Max(left.Count, right.Length); i++)
        {
            Push(i < left.Count ? left[i] : "", "", "", i < right.Length ? right[i] : "", "", "", "", "");
            Merge(0, 2);
            Merge(3, 7);
        }

        Push(m.DocNumberText, "", "", m.PlaceDate, "", "", "", "");
        Merge(0, 2);
        Merge(3, 7);
        Push();
        PushMerged("BÁO CÁO");
        PushMerged(m.SubjectLine);
        Push();

        string[] roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
        var sec = 0;
        void Section(string title) => PushMerged($"{roman[sec++]}. {JsString.ToUpper(title)}");

        Section("Thông tin chung");
        PushMerged($"Nguồn dữ liệu: {m.SourceLine}");
        Push("Ngày chốt dữ liệu", (object?)Nd30Format.ExcelDate(m.DataCutoffDate) ?? m.DataCutoffDate, "Kỳ báo cáo", m.PeriodLabel,
            "Mốc báo cáo (T)", (object?)Nd30Format.ExcelDate(m.MilestoneDate) ?? m.MilestoneDate, "", "");
        Merge(5, 7);
        PushMerged($"Bộ lọc chung đang áp dụng: {m.FiltersText}");
        PushMerged(
            $"Ca phụ đã loại: {Nd30Format.Int(m.SecondaryRemovedInScope)} | Bản ghi gộp trùng: {Nd30Format.Int(m.DupTotal)} (CCCD: {Nd30Format.Int(m.DupCccd)}, CMND: {Nd30Format.Int(m.DupCmnd)}, Ngày XNKĐ: {Nd30Format.Int(m.DupXnkd)})"
            + (m.DupSuspectTotal is { } ds ? $" | Số ca nghi trùng: {Nd30Format.Int(ds)} ({(m.DupSuspectDetail.Length > 0 ? m.DupSuspectDetail : "Không có bản ghi nghi trùng")})" : ""));
        if (m.DedupUnmergedCount > 0)
        {
            PushMerged($"Gỡ gộp trùng: Đã gỡ {Nd30Format.Int(m.DedupUnmergedCount)} bản ghi khỏi gộp trùng theo quyết định người dùng.");
        }

        Push();

        Section("Chỉ số chính");
        var kpiRows = Rows(
        [
            new object[] { "Lũy tích phát hiện", m.Total, $"Tính tại mốc {m.MilestoneDate}" },
            new object[] { "Số người nhiễm HIV còn sống", m.Alive, $"Tính tại mốc {m.MilestoneDate}" },
            new object[] { "Số người nhiễm HIV tử vong", m.Dead, $"Tính tại mốc {m.MilestoneDate}" },
            new object[] { "Số ca tử vong không rõ ngày", m.Unknown, "Chưa tính vào còn sống/tử vong" },
            new object[] { "Ca mới phát hiện (12 tháng gần nhất)", m.New12, m.New12Range.Length > 0 ? $"Từ {m.New12Range}" : "12 tháng tính đến mốc T" },
            new object[] { "Tỷ lệ nhiễm HIV/100.000 dân", m.RatePer100k, m.PopVal is { } pop ? $"Dân số: {Nd30Format.Int(pop)}" : "Chưa có dân số" },
            new object[] { "Còn sống đang điều trị ARV", m.ArtN, $"Tỷ lệ: {m.ArtPct}" },
        ]);
        var kpiHeaders = H(["Chỉ số", "Giá trị", "Ghi chú"]);
        Inline(kpiHeaders, kpiRows);
        if (m.KpiNotes.Length > 0)
        {
            PushMerged("Ghi chú: " + m.KpiNotes);
        }

        Push();

        var dataSheets = new List<(string Name, string Title, IReadOnlyList<XlsxCell?> Headers, IReadOnlyList<IReadOnlyList<XlsxCell?>> Rows, IReadOnlyList<string> Notes)>();
        var charts = new List<SheetChart>();
        ChartAnchor Reserve(int rowCount)
        {
            var from = aoa.Count;
            for (var i = 0; i < rowCount; i++)
            {
                aoa.Add([]);
            }

            return new ChartAnchor(0, from, 7, from + rowCount - 1);
        }

        dataSheets.Add(("Chi_so_chinh", "Chỉ số chính", kpiHeaders, kpiRows, m.KpiNotes.Length > 0 ? [m.KpiNotes] : []));

        var cmp = ComparisonRows(m);
        var cmpRows = Rows(cmp.Rows);
        var cmpNotes = new[] { m.Missing ? m.MissingNote : "", m.PeriodNote, m.WarnNote }.Where(s => s.Length > 0).ToList();
        void ComparisonBlock(string sectionTitle, string sheetName, string sheetTitle)
        {
            Section(sectionTitle);
            Inline(H(cmp.Headers), cmpRows);
            foreach (var note in cmpNotes)
            {
                PushMerged(note);
            }

            var extra = new List<IReadOnlyList<XlsxCell?>>();
            if (ComparisonChart(cmp.Cols, m.Tier) is { } spec)
            {
                var headerRow = 3 + cmp.Rows.Count + 2;
                var pct = spec.AxisFormatCode ?? "0.0%";
                extra.Add([]);
                extra.Add(H([spec.CategoryHeader ?? "Chỉ số", .. spec.Series.Select(s => s.Name)]));
                for (var r = 0; r < spec.Categories.Count; r++)
                {
                    var row = r;
                    extra.Add([XlsxCell.Str(spec.Categories[row]), .. spec.Series.Select(s => (XlsxCell?)XlsxCell.Num(NumTruthy(s.Data[row]) ? s.Data[row] : 0, pct))]);
                }

                charts.Add(new SheetChart(spec, new ChartSheetRef(sheetName, headerRow, headerRow + 1, headerRow + spec.Categories.Count, 0, [.. spec.Series.Select((_, i) => i + 1)]), Reserve(13)));
            }

            dataSheets.Add((sheetName, sheetTitle, H(cmp.Headers), [.. cmpRows, .. extra], cmpNotes));
            Push();
        }

        void ProvinceBlock(string sectionTitle, string totalLabel, string missText, string sheetName, string sheetTitle)
        {
            Section(sectionTitle);
            var headers = H(["Tỉnh/TP", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12 tháng", "Tỷ lệ/100.000 dân", "% ARV"]);
            var dataCount = m.ProvinceRows?.Count ?? 0;
            var rows = (m.ProvinceRows ?? []).Select(r => Row([r.Province, r.Total, r.Alive, r.Dead, r.New12, r.Rate, r.ArtPct])).ToList();
            if (rows.Count > 0 && m.ProvinceTotals is { } t)
            {
                rows.Add(Row([totalLabel, t.Total, t.Alive, t.Dead, t.New12, t.Rate, t.ArtPct]));
            }

            var headerRow = aoa.Count + 1;
            Inline(headers, rows);
            IReadOnlyList<string> miss = m.MissingProvinces.Count > 0 ? [missText] : [];
            foreach (var note in miss)
            {
                PushMerged(note);
            }

            if (ProvinceChart(m.ProvinceRows) is { } spec && dataCount > 0)
            {
                var chartRows = Math.Min(dataCount, spec.RowCount);
                charts.Add(new SheetChart(spec, new ChartSheetRef("Bao_cao", headerRow, headerRow + 1, headerRow + chartRows, 0, [2, 3]), Reserve(Math.Min(24, Math.Max(15, chartRows + 8)))));
            }

            Push();
            dataSheets.Add((sheetName, sheetTitle, headers, rows, miss));
        }

        if (m.Tier == "TINH")
        {
            ComparisonBlock("So sánh Cả nước – Khu vực – Tỉnh", "So_sanh_3_cap", "So sánh Cả nước – Khu vực – Tỉnh");

            Section("Ca mới phát hiện theo năm (5 năm gần nhất)");
            if (m.Overview is { Rows.Count: > 0 } ov)
            {
                PushMerged("1. Tổng ca mới và tử vong theo năm");
                var rows = Rows(ov.Rows);
                Inline(H(ov.Headers), rows);
                dataSheets.Add(("Ca_moi_5_nam", "Ca mới và tử vong 5 năm", H(ov.Headers), rows, []));
            }

            if (m.BySex is { Rows.Count: > 0 } bySex)
            {
                var c = CompactYears(bySex);
                PushMerged("2. Theo giới tính");
                Inline(H(c.Headers), Rows(c.Rows));
                var extra = new List<IReadOnlyList<XlsxCell?>>();
                if (Yearly5SexChart(m) is { } spec)
                {
                    var headerRow = 3 + bySex.Rows.Count + 2;
                    extra.Add([]);
                    extra.Add(H(["Năm", .. spec.Series.Select(s => s.Name)]));
                    for (var r = 0; r < spec.Categories.Count; r++)
                    {
                        var row = r;
                        extra.Add([XlsxCell.Str(spec.Categories[row]), .. spec.Series.Select(s => (XlsxCell?)XlsxCell.Num(NumTruthy(s.Data[row]) ? s.Data[row] : 0))]);
                    }

                    charts.Add(new SheetChart(spec, new ChartSheetRef("Ca_moi_gioi", headerRow, headerRow + 1, headerRow + spec.Categories.Count, 0, [.. spec.Series.Select((_, i) => i + 1)]), Reserve(15)));
                }

                dataSheets.Add(("Ca_moi_gioi", "Ca mới 5 năm theo giới tính", H(bySex.Headers), [.. Rows(bySex.Rows), .. extra], []));
            }

            void Breakdown(Table? t, string label, string sheet, string title)
            {
                if (t is not { Rows.Count: > 0 })
                {
                    return;
                }

                var c = CompactYears(t);
                PushMerged(label);
                Inline(H(c.Headers), Rows(c.Rows));
                dataSheets.Add((sheet, title, H(t.Headers), Rows(t.Rows), []));
            }

            Breakdown(m.ByRoute, "3. Theo đường lây", "Ca_moi_duong_lay", "Ca mới 5 năm theo đường lây");
            Breakdown(m.ByRisk, "4. Theo nhóm đối tượng", "Ca_moi_doi_tuong", "Ca mới 5 năm theo nhóm đối tượng");
            Push();

            Section("Phân bố theo khu vực (tỉnh cũ) và 5 xã/phường cao nhất");
            var regHeaders = H(["Khu vực (tỉnh cũ)", "Lũy tích", "Còn sống", "Tử vong", "Tỷ trọng (%)"]);
            var regRows = m.ByRegion.Select(r => Row([r.Name, r.Total, r.Alive, r.Dead, r.Pct])).ToList();
            PushMerged("1. Phân bố theo khu vực (tỉnh cũ)");
            Inline(regHeaders, regRows);
            dataSheets.Add(("Phan_bo_khu_vuc", "Phân bố theo khu vực (tỉnh cũ)", regHeaders, regRows, []));
            var topHeaders = H(["STT", "Xã/Phường", "Lũy tích", "Còn sống", "Tử vong"]);
            var topRows = m.Top5Communes.Select((r, i) => Row([(double)(i + 1), r.Name, r.Total, r.Alive, r.Dead])).ToList();
            PushMerged("2. 5 xã/phường có số ca nhiễm cao nhất");
            Inline(topHeaders, topRows);
            dataSheets.Add(("Top_5_xa", "5 xã/phường có số ca nhiễm cao nhất", topHeaders, topRows, []));
            Push();
        }
        else if (m.Tier == "VIEN")
        {
            ComparisonBlock("So sánh Khu vực với Cả nước", "So_sanh_KV_CN", "So sánh Khu vực với Cả nước");
            ProvinceBlock(
                "Tổng hợp theo từng tỉnh/thành phố thuộc khu vực Viện",
                "Tổng cộng",
                $"Chưa có dữ liệu trong file nạp: {string.Join(", ", m.MissingProvinces)}",
                "Theo_tinh_KV",
                "Tổng hợp theo từng tỉnh/TP thuộc khu vực Viện");
        }
        else
        {
            ComparisonBlock("So sánh số liệu toàn quốc (đối chiếu)", "So_sanh_Ca_nuoc", "So sánh số liệu toàn quốc");

            Section("Tổng hợp theo 4 Viện khu vực (QĐ 1108/QĐ-BYT)");
            string[] instHeaders = ["Viện khu vực", "Số tỉnh phụ trách", "Tỉnh có dữ liệu", "Lũy tích", "Còn sống", "Tử vong", "Ca mới 12 tháng", "% ARV", "Tỷ trọng"];
            var instCount = m.InstituteRows?.Count ?? 0;
            var instRows = (m.InstituteRows ?? []).Select(r => Row([r.Name, r.Assigned, r.Active, r.Total, r.Alive, r.Dead, r.New12, r.ArtPct, r.SharePct])).ToList();
            if (instRows.Count > 0 && m.InstituteTotals is { } it)
            {
                instRows.Add(Row(["Tổng toàn quốc", it.Assigned, it.Active, it.Total, it.Alive, it.Dead, it.New12, it.ArtPct, "100,0%"]));
            }

            var instHeaderRow = aoa.Count + 1;
            Inline(H(instHeaders.Take(8)), instRows.Select(r => (IReadOnlyList<XlsxCell?>)[.. r.Take(8)]));
            if (InstituteChart(m.InstituteRows) is { } spec && instCount > 0)
            {
                charts.Add(new SheetChart(spec, new ChartSheetRef("Bao_cao", instHeaderRow, instHeaderRow + 1, instHeaderRow + instCount, 0, [4, 5]), Reserve(15)));
            }

            Push();
            dataSheets.Add(("Theo_4_Vien", "Tổng hợp theo 4 Viện khu vực (QĐ 1108/QĐ-BYT)", H(instHeaders), instRows, []));

            ProvinceBlock(
                "Tổng hợp theo từng tỉnh/thành phố toàn quốc",
                "Tổng toàn quốc",
                $"Chưa có dữ liệu trong file nạp ({m.MissingProvinces.Count} tỉnh): {string.Join(", ", m.MissingProvinces)}",
                "Theo_tinh_TQ",
                "Tổng hợp theo từng tỉnh/TP toàn quốc");
        }

        Section("Chuỗi 95-95-95");
        if (m.Cascade.Available)
        {
            var headers = H(["Chỉ số 95-95-95", "Số người", "Tỷ lệ", "Ghi chú / Nguồn"]);
            var rows = Rows(CascadeRows(m.Cascade));
            Inline(headers, rows);
            dataSheets.Add(("Chuoi_95_95_95", "Chuỗi 95-95-95", headers, rows, m.Cascade.Notes));
        }
        else
        {
            PushMerged("Chưa có dữ liệu (chưa ghép nối HIV INFO – HMED và chưa có TT05 Bảng 4).");
            dataSheets.Add(("Chuoi_95_95_95", "Chuỗi 95-95-95", H(["Trạng thái"]), [H(["chưa có dữ liệu"])], []));
        }

        Push();

        Section(m.Tier == "TINH" ? "Cảnh báo dịch PHCR" : "Cảnh báo dịch PHCR theo tỉnh/thành phố");
        PushMerged($"Tháng đánh giá T: {m.EvalMonthVi} | Cách tính SD: {m.SdLabel} | X > μ + {ExcessText(m.ExcessOverMean)} (theo dự thảo HD PHCR 01/12/2026 – chưa ban hành).");
        if (m.Tier == "TINH")
        {
            var headers = H(["Xã/Phường", "Mức", "X (12T)", "μ (TB nền)", "σ (SD)", "Ngưỡng μ+2σ", "Ca tháng T"]);
            static double R2(double v) => JsString.ToNumber(JsNumber.ToFixed(v, 2));
            var rows = m.AlertedCommunes.Select(c => Row([c.Name, c.Level == "red" ? "Đỏ" : "Vàng", c.X, R2(c.Mu), R2(c.Sd), R2(c.Threshold), c.MonthT])).ToList();
            if (rows.Count > 0)
            {
                Inline(headers, rows);
            }
            else
            {
                PushMerged("Không có xã/phường nào vượt ngưỡng cảnh báo PHCR.");
            }

            dataSheets.Add(("Canh_bao_PHCR", "Cảnh báo dịch PHCR", headers, rows, [Nd30Word.PhcrDisclaimer]));
        }
        else
        {
            var headers = H(["Tỉnh/TP", "Số xã cảnh báo", "Tổng xã có ca", "Xã mức Đỏ", "Xã mức Vàng", "Tỷ lệ xã cảnh báo"]);
            var rows = m.ProvinceSummary.Select(r => Row([r.Province, r.AlertCount, r.TotalCommunes, r.Red, r.Yellow, r.PctAlerted])).ToList();
            if (rows.Count > 0)
            {
                Inline(headers, rows);
            }
            else
            {
                PushMerged("Không có dữ liệu cảnh báo PHCR theo tỉnh.");
            }

            dataSheets.Add(("PHCR_theo_tinh", "Cảnh báo dịch PHCR theo tỉnh/thành phố", headers, rows, [Nd30Word.PhcrDisclaimer]));
        }

        PushMerged(Nd30Word.PhcrDisclaimer);
        Push();

        Section("Chất lượng dữ liệu");
        void QualityBlock(string label, Table t, string[] fallback, string sheet, string title)
        {
            PushMerged(label);
            var headers = H(t.Headers.Count > 0 ? t.Headers : fallback);
            var rows = Rows(t.Rows);
            Inline(headers, rows);
            dataSheets.Add((sheet, title, headers, rows, []));
        }

        QualityBlock("A. Thiếu thông tin (trong số còn sống)", m.QualityA, ["Chỉ số", "Số hồ sơ", "Mẫu số", "Tỷ lệ"], "CLDL_Thieu_TT", "A. Thiếu thông tin (trong số còn sống)");
        QualityBlock("B. Xét nghiệm nhiễm mới", m.QualityB, ["Chỉ số", "Số hồ sơ / tỷ lệ"], "CLDL_XNNM", "B. Tình hình thực hiện xét nghiệm nhiễm mới");
        QualityBlock("C. Lỗi logic và cờ chất lượng", m.QualityC, ["Chỉ số", "Số hồ sơ"], "CLDL_Loi_logic", "C. Lỗi logic và cờ chất lượng");
        Push();

        Section("Nhận xét, kiến nghị");
        var prHeaders = H(["STT", "Mức", "Nhóm", "Dữ kiện ghi nhận", "Câu hỏi cần tìm hiểu"]);
        var prRows = m.Problems.Select((pr, i) => Row([(double)(i + 1), pr.Level == "red" ? "Đỏ" : "Vàng", pr.Group, pr.Fact, pr.Question])).ToList();
        if (prRows.Count > 0)
        {
            Inline(prHeaders, prRows);
        }
        else
        {
            PushMerged("Không có tín hiệu Đỏ/Vàng nào vượt ngưỡng cảnh báo.");
        }

        dataSheets.Add(("Nhan_xet_Van_de", "Tín hiệu Đỏ/Vàng từ tab Vấn đề (dữ kiện + câu hỏi)", prHeaders, prRows, []));
        for (var i = 0; i < 4; i++)
        {
            PushMerged("");
        }

        Push();
        Push("Nơi nhận:", "", "", "", JsString.ToUpper(m.SignerTitle), "", "", "");
        Merge(0, 3);
        Merge(4, 7);
        foreach (var line in m.RecipientLines)
        {
            Push(line, "", "", "", "", "", "", "");
            Merge(0, 3);
            Merge(4, 7);
        }

        Push("", "", "", "", "", "", "", "");
        Merge(0, 3);
        Merge(4, 7);

        var sheets = new List<XlsxSheet>
        {
            new(Nd30Format.SheetName("Bao_cao", "Bao_cao", used), aoa, [30, 16, 16, 24, 26, 16, 16, 16]) { Merges = merges },
        };
        sheets.AddRange(dataSheets.Select(d => TableSheet(used, d.Name, d.Title, d.Headers, d.Rows, d.Notes)));
        return Nd30Word.ReportXlsx(sheets, charts);
    }

    private static readonly Regex Spaces = JsRegex.Create(@"\s+");
    private static readonly Regex KeyPrefix = JsRegex.Create(@"^(?:thanh pho|tp\.?|tinh)\s+");
    private static readonly Regex ProvincePrefix = JsRegex.Create(@"^(?:tỉnh|thành phố|tp\.?)\s+", ignoreCase: true);
    private static readonly Regex NonAlnum = JsRegex.Create("[^A-Za-z0-9]+");
    private static readonly Regex SlugEdges = JsRegex.Create("^_+|_+$");
    private static readonly Regex TrailingN = JsRegex.Create(@"\s+n$", ignoreCase: true);
}
