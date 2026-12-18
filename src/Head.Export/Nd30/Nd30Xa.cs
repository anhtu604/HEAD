using System.Text.Json.Nodes;
using Head.Domain.Js;
using Head.Export.Xlsx;
using static Head.Export.Nd30.JsNode;

namespace Head.Export.Nd30;

/// <summary>
/// Báo cáo tình hình dịch HIV/AIDS tuyến xã theo NĐ30 (legacy/src/modules/report-xa/report-xa.js): tệp Word (thể thức NĐ30,
/// sáu mục, biểu đồ ca mới theo giới) và tệp Excel một trang A4. Số liệu là đối tượng <c>collectXaReportPayload</c> dạng JSON.
/// </summary>
public static class Nd30Xa
{
    public const string Title = "Báo cáo tình hình dịch HIV/AIDS tuyến xã";

    private const string AdminUnitUpper = "XÃ/PHƯỜNG ......";
    private const string AdminUnitDisplay = "xã/phường ......";

    /// <summary>Tên tệp: <c>Bao_cao_HIV_tuyen_xa_yyyyMMdd.docx|xlsx</c>.</summary>
    public static string FileName(double exportUtcMs, string ext) => $"Bao_cao_HIV_tuyen_xa_{Nd30Format.DateStamp(exportUtcMs)}.{ext}";

    /// <summary>Dòng thể thức mặc định (khi không nhập tay): cơ quan chủ quản, cơ quan ban hành, chức danh người ký.</summary>
    public static (string Parent, string Unit, string Signer) DefaultHeader =>
        ("ỦY BAN NHÂN DÂN " + AdminUnitUpper, "TRẠM Y TẾ " + AdminUnitUpper, "TRƯỞNG TRẠM");

    private sealed record ReviewItem(int Stt, string Label, double Count, string Note);

    private sealed class Model
    {
        public required IReadOnlyList<string> ParentLines { get; init; }
        public required IReadOnlyList<string> UnitLines { get; init; }
        public required string SignerTitle { get; init; }
        public required string SubjectLine { get; init; }
        public required string PlaceDate { get; init; }
        public required string CommuneName { get; init; }
        public required string ProvinceName { get; init; }
        public required string PeriodLabel { get; init; }
        public required string Cutoff { get; init; }
        public required string RatePer100k { get; init; }
        public required string KpiNotes { get; init; }
        public required string SourceLine { get; init; }
        public required double SecondaryRemoved { get; init; }
        public required double Total { get; init; }
        public required double Alive { get; init; }
        public required double Dead { get; init; }
        public required double New12 { get; init; }
        public required string New12Range { get; init; }
        public required double ArtN { get; init; }
        public required string ArtDisplay { get; init; }
        public required IReadOnlyList<JsonNode?> Yearly5 { get; init; }
        public required (double Male, double Female, double Unknown, double Total) YTotals { get; init; }
        public required string Yearly5Note { get; init; }
        public required JsonNode? Phcr { get; init; }
        public required (string HasAlert, string Level) PhcrStatus { get; init; }
        public required IReadOnlyList<ReviewItem> ReviewItems { get; init; }
    }

    /// <summary><c>splitXaHeaderLines</c>: chữ hoa, tách hai dòng cân nhau khi dài hơn 22 ký tự.</summary>
    private static IReadOnlyList<string> SplitHeader(string text, int maxChars = 22)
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

    private static string SourceLine(JsonNode? p)
    {
        var hiv = Truthy(Get(p, "hivSourceName")) ? $"HIV INFO ({Str(Get(p, "hivSourceName"))})" : "HIV INFO";
        if (Truthy(Get(p, "hmedLinked")))
        {
            return hiv + "; HMED (đã nạp và ghép nối)";
        }

        return Truthy(Get(p, "hmedLoaded")) ? hiv + "; HMED (đã nạp)" : hiv;
    }

    private static (string, string) PhcrStatus(JsonNode? phcr)
    {
        if (!Truthy(phcr) || !Truthy(Get(phcr, "available")))
        {
            return ("Không đủ dữ liệu để đánh giá PHCR", "Không");
        }

        if (Truthy(Get(phcr, "alert")))
        {
            var level = StrOrEmpty(Get(phcr, "level")) switch { "red" => "Đỏ", "yellow" => "Vàng", _ => "Có" };
            if (!IsString(Get(phcr, "level")))
            {
                level = "Có";
            }

            return ($"Có cảnh báo (Mức {level})", level);
        }

        return ("Không có cảnh báo", "Không");
    }

    private static Model BuildModel(JsonNode? p)
    {
        var k = Get(p, "kpis");
        var alive = NumberOr0(Get(k, "alive"));
        var artN = NumberOr0(Get(k, "artN"));
        var artPct = Truthy(Get(k, "artPct"))
            ? Str(Get(k, "artPct"))
            : alive != 0 && !double.IsNaN(alive) ? Nd30Format.FixedComma(100 * artN / alive, 1) + "%" : "—";

        var notes = new List<string>();
        if (Truthy(Get(k, "unknown")))
        {
            notes.Add($"{Nd30Format.Int(Get(k, "unknown"))} ca tử vong không rõ ngày – chưa tính vào còn sống/tử vong");
        }

        if (Truthy(Get(k, "missingDx")))
        {
            notes.Add($"{Nd30Format.Int(Get(k, "missingDx"))} hồ sơ thiếu/sai ngày XNKĐ");
        }

        if (Get(k, "connected") is not null)
        {
            notes.Add($"Từng kết nối điều trị theo hồ sơ: {Nd30Format.Int(Get(k, "connected"))} ca còn sống");
        }

        if (Truthy(Get(k, "missingArvStart")))
        {
            notes.Add($"{Nd30Format.Int(Get(k, "missingArvStart"))} ca có ghi nhận điều trị nhưng thiếu/sai ngày bắt đầu ARV");
        }

        if (Truthy(Get(k, "artUnknown")))
        {
            notes.Add($"{Nd30Format.Int(Get(k, "artUnknown"))} ca chưa xác định ARV tại mốc báo cáo");
        }

        var yearly5 = Items(Get(p, "yearly5")).Take(5).ToList();
        (double M, double F, double U, double T) yt = (0, 0, 0, 0);
        foreach (var row in yearly5)
        {
            yt = (yt.M + NumberOr0(Get(row, "male")), yt.F + NumberOr0(Get(row, "female")), yt.U + NumberOr0(Get(row, "unknown")), yt.T + NumberOr0(Get(row, "total")));
        }

        var phcr = Truthy(Get(p, "phcr")) ? Get(p, "phcr") : null;
        var rev = Get(p, "review");
        var review = new List<ReviewItem>
        {
            new(1, "Số ca cần rà soát hiện trạng cư trú (không có thực tế / mất dấu / chưa rõ)", NumberOr0(Get(rev, "htctCount")), "Người còn sống (dữ liệu thô)"),
            new(2, "Số ca thiếu CCCD/CMND", NumberOr0(Get(rev, "missingIdCount")), "Người còn sống thiếu cả CCCD và CMND"),
            new(3, "Số ca có lỗi logic", NumberOr0(Get(rev, "logicErrorCount")), "Người còn sống có ≥ 1 cờ logic"),
            new(4, "Số ca nghi trùng", NumberOr0(Get(rev, "dupCount")), StrOr(Get(rev, "dupDetail"), "Bản ghi trùng đã gộp / nghi trùng")),
        };
        if (Truthy(Get(rev, "hmedLinked")) && Get(rev, "hivOnlyNoArtCount") is not null)
        {
            review.Add(new(5, "Số ca “Chỉ HIV INFO – chưa có thông tin điều trị” (đối chiếu HMED)", NumberOr0(Get(rev, "hivOnlyNoArtCount")), "Chưa ghép được hồ sơ điều trị HMED"));
        }

        var ov = Get(p, "headerOverride");
        var ovParent = CleanSpaces(Get(ov, "parentAgency"));
        var ovUnit = CleanSpaces(Get(ov, "issuingAgency"));
        var ovSigner = CleanSpaces(Get(ov, "signerTitle"));
        var cutoff = Nd30Format.Cutoff(Get(p, "cutoffDate"), Get(p, "cutoffIso"));
        return new Model
        {
            ParentLines = ovParent.Length > 0 ? SplitHeader(ovParent) : ["ỦY BAN NHÂN DÂN", AdminUnitUpper],
            UnitLines = ovUnit.Length > 0 ? SplitHeader(ovUnit) : ["TRẠM Y TẾ", AdminUnitUpper],
            SignerTitle = ovSigner.Length > 0 ? ovSigner : "TRƯỞNG TRẠM",
            SubjectLine = $"Tình hình dịch HIV/AIDS trên địa bàn {AdminUnitDisplay} đến ngày {cutoff}",
            PlaceDate = Nd30Format.DateBlank(CleanSpaces(Get(ov, "place"))),
            CommuneName = JsString.Trim(StrOr(Get(p, "communeName"), "Không xác định")),
            ProvinceName = JsString.Trim(StrOr(Get(p, "provinceName"), "Không xác định")),
            PeriodLabel = Nd30Format.DisplayDates(StrOr(Get(p, "periodLabel"), "—")),
            Cutoff = cutoff,
            RatePer100k = StrOr(Get(k, "ratePer100k"), ""),
            KpiNotes = Nd30Format.DisplayDates(string.Join(" · ", notes)),
            SourceLine = SourceLine(p),
            SecondaryRemoved = NumberOr0(Get(p, "secondaryRemovedInScope")),
            Total = NumberOr0(Get(k, "total")),
            Alive = alive,
            Dead = NumberOr0(Get(k, "dead")),
            New12 = NumberOr0(Get(k, "new12")),
            New12Range = Nd30Format.DisplayDates(StrOr(Get(k, "new12Range"), "")),
            ArtN = artN,
            ArtDisplay = $"{Nd30Format.Int(artN)} ({artPct})",
            Yearly5 = yearly5,
            YTotals = yt,
            Yearly5Note = Nd30Format.DisplayDates(StrOr(Get(p, "yearly5Note"), "")),
            Phcr = phcr,
            PhcrStatus = PhcrStatus(phcr),
            ReviewItems = review,
        };
    }

    private static ChartSpec? Yearly5Chart(Model m, bool includeUnknown)
    {
        if (m.Yearly5.Count == 0)
        {
            return null;
        }

        var series = new List<ChartSeries>
        {
            new("Nam", "2A78D6", [.. m.Yearly5.Select(r => NumberOr0(Get(r, "male")))]),
            new("Nữ", "E87BA4", [.. m.Yearly5.Select(r => NumberOr0(Get(r, "female")))]),
        };
        if (includeUnknown && m.YTotals.Unknown > 0)
        {
            series.Add(new("Chưa rõ", "9AA5B4", [.. m.Yearly5.Select(r => NumberOr0(Get(r, "unknown")))]));
        }

        return new ChartSpec(
            "Ca mới phát hiện theo năm và giới tính (5 năm gần nhất)",
            "col-stacked",
            "Năm",
            [.. m.Yearly5.Select(r => Truthy(Get(r, "label")) ? Str(Get(r, "label")) : StrOr(Get(r, "year"), ""))],
            series);
    }

    private static string Para(string run, string align, int before, int after, int line) => Nd30Word.P(run, new ParaStyle(align, before, after, line));

    private static string HeadCell(string text, int width, int sz = 24) =>
        Nd30Word.Cell(Para(Nd30Word.Run(text, sz, bold: true), "center", 20, 20, 240), width, "F2F2F2");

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
        parts.AddRange(Nd30Word.HeaderParts(
            m.ParentLines,
            m.UnitLines,
            "Số:        /BC-TYT",
            m.PlaceDate,
            m.SubjectLine,
            maxAgency > 21 ? 24 : 26,
            m.PlaceDate.Length > 46 ? 24 : 26));

        parts.Add(Nd30Word.Heading("I. Thông tin chung"));
        string[][] info =
        [
            ["Tên xã/phường: ", m.CommuneName, "   |   Tỉnh/Thành phố: ", m.ProvinceName],
            ["Kỳ báo cáo: ", m.PeriodLabel, "   |   Tính đến ngày: ", m.Cutoff],
            ["Nguồn dữ liệu: ", m.SourceLine],
        ];
        foreach (var segs in info)
        {
            parts.Add(Nd30Word.P(segs.Select((t, i) => Nd30Word.Run(t, 26, bold: i % 2 == 0)), new ParaStyle("left", 0, 120, 276)));
        }

        if (m.SecondaryRemoved > 0)
        {
            parts.Add(Para(
                Nd30Word.Run($"Ghi chú dữ liệu: Số liệu đã loại {Nd30Format.Int(m.SecondaryRemoved)} Ca phụ và gộp trùng 3 bước (CCCD → CMND → Ngày XNKĐ).", 26, italic: true),
                "left", 0, 120, 276));
        }

        parts.Add(Nd30Word.Heading("II. Năm chỉ số chính"));
        int[] kpiWidths = [1650, 1550, 1450, 2100, 2321];
        string[] kpiHeaders = ["Lũy tích phát hiện", "Số còn sống", "Số tử vong", "Mới phát hiện (12 tháng gần nhất)", "Còn sống đang điều trị ARV (tỷ lệ %)"];
        string[] kpiValues = [Nd30Format.Int(m.Total), Nd30Format.Int(m.Alive), Nd30Format.Int(m.Dead), Nd30Format.Int(m.New12), m.ArtDisplay];
        parts.Add(Nd30Word.Table(kpiWidths, [
            Nd30Word.Tr(kpiHeaders.Select((h, i) => HeadCell(h, kpiWidths[i])), isHeader: true),
            Nd30Word.Tr(kpiValues.Select((v, i) => Nd30Word.Cell(Para(Nd30Word.Run(v, 26, bold: true), "center", 30, 30, 240), kpiWidths[i]))),
        ]));
        if (m.RatePer100k.Length > 0)
        {
            parts.Add(Para(Nd30Word.Run($"Tỷ lệ nhiễm HIV/100.000 dân: {m.RatePer100k}", 26), "left", 120, 120, 276));
        }

        if (m.New12Range.Length > 0)
        {
            parts.Add(Para(Nd30Word.Run(KpiSentence(m), 26, italic: true), "left", 120, 120, 276));
        }

        parts.Add(Nd30Word.Heading("III. Ca mới phát hiện theo năm (5 năm gần nhất)"));
        int[] yrWidths = [2471, 2200, 2200, 2200];
        var yrRows = new List<string>
        {
            Nd30Word.Tr(new[] { "Năm", "Nam", "Nữ", "Tổng" }.Select((h, i) => HeadCell(h, yrWidths[i], 26)), isHeader: true),
        };
        foreach (var row in m.Yearly5)
        {
            yrRows.Add(Nd30Word.Tr([
                Nd30Word.Cell(Para(Nd30Word.Run(StrOrEmpty(Get(row, "label")), 26), "center", 20, 20, 240), yrWidths[0]),
                Nd30Word.Cell(Para(Nd30Word.Run(Nd30Format.Int(Get(row, "male")), 26), "right", 20, 20, 240), yrWidths[1]),
                Nd30Word.Cell(Para(Nd30Word.Run(Nd30Format.Int(Get(row, "female")), 26), "right", 20, 20, 240), yrWidths[2]),
                Nd30Word.Cell(Para(Nd30Word.Run(Nd30Format.Int(Get(row, "total")), 26, bold: true), "right", 20, 20, 240), yrWidths[3]),
            ]));
        }

        string TotalCell(string text, int i, string align) =>
            Nd30Word.Cell(Para(Nd30Word.Run(text, 26, bold: true), align, 20, 20, 240), yrWidths[i], "F7F7F7");
        yrRows.Add(Nd30Word.Tr([
            TotalCell("Tổng 5 năm", 0, "center"),
            TotalCell(Nd30Format.Int(m.YTotals.Male), 1, "right"),
            TotalCell(Nd30Format.Int(m.YTotals.Female), 2, "right"),
            TotalCell(Nd30Format.Int(m.YTotals.Total), 3, "right"),
        ]));
        parts.Add(Nd30Word.Table(yrWidths, yrRows));
        var yrNotes = new List<string>();
        if (m.Yearly5Note.Length > 0)
        {
            yrNotes.Add(m.Yearly5Note);
        }

        if (m.YTotals.Unknown > 0)
        {
            yrNotes.Add($"Trong tổng 5 năm có {Nd30Format.Int(m.YTotals.Unknown)} ca chưa rõ giới tính.");
        }

        if (yrNotes.Count > 0)
        {
            parts.Add(Para(Nd30Word.Run(string.Join(" ", yrNotes), 26, italic: true), "left", 120, 120, 276));
        }

        PushChart(Yearly5Chart(m, includeUnknown: true), "CaMoi5NamTheoGioi", 5580000, 2950000);

        parts.Add(Nd30Word.Heading("IV. Cảnh báo dịch PHCR của xã"));
        var phcr = m.Phcr;
        var available = Truthy(Get(phcr, "available"));
        parts.Add(Nd30Word.P(
            [
                Nd30Word.Run("Kết quả đánh giá PHCR: ", 26, bold: true),
                Nd30Word.Run(m.PhcrStatus.HasAlert, 26, bold: true),
                Nd30Word.Run(
                    $"   |   Tháng đánh giá T: {StrOr(Get(phcr, "evalMonthVi"), "—")}"
                        + (Truthy(Get(phcr, "sdLabel")) ? $"   |   Cách tính SD: {Str(Get(phcr, "sdLabel"))}" : ""),
                    26),
            ],
            new ParaStyle("left", 0, 120, 276)));
        int[] phcrWidths = [1321, 950, 950, 950, 1050, 1250, 1300, 1300];
        string[] phcrHeaders = ["Tháng T", "A", "B", "C", "X", "μ (TB nền)", "Ngưỡng μ+2σ", $"Ngưỡng μ+{ExcessText(phcr)}"];
        string[] phcrVals = available
            ?
            [
                StrOr(Get(phcr, "evalMonthVi"), "—"),
                Nd30Format.Int(Get(phcr, "A")),
                Nd30Format.Int(Get(phcr, "B")),
                Nd30Format.Int(Get(phcr, "C")),
                Nd30Format.Int(Get(phcr, "X")),
                Nd30Format.Dec(Get(phcr, "mu")),
                Nd30Format.Dec(Get(phcr, "threshold")),
                Nd30Format.Dec(Get(phcr, "meanPlusK")),
            ]
            : ["—", "—", "—", "—", "—", "—", "—", "—"];
        parts.Add(Nd30Word.Table(phcrWidths, [
            Nd30Word.Tr(phcrHeaders.Select((h, i) => HeadCell(h, phcrWidths[i])), isHeader: true),
            Nd30Word.Tr(phcrVals.Select((v, i) => Nd30Word.Cell(Para(Nd30Word.Run(v, 24, bold: i == 4), "center", 20, 20, 240), phcrWidths[i]))),
        ]));
        var detail = new List<string>();
        if (available)
        {
            detail.Add($"Độ lệch chuẩn σ = {Nd30Format.Dec(Get(phcr, "sd"))}");
            detail.Add(Get(phcr, "minMonthly") is not null
                ? $"Ca tháng T = {Nd30Format.Int(Get(phcr, "monthT"))} (ngưỡng bổ sung theo tháng ≥ {Nd30Format.Int(Get(phcr, "minMonthly"))})"
                : $"Ca tháng T = {Nd30Format.Int(Get(phcr, "monthT"))}");
            if (!Truthy(Get(phcr, "hasSufficientBaseline")) && Truthy(Get(phcr, "insufficientBaselineMessage")))
            {
                detail.Add(Str(Get(phcr, "insufficientBaselineMessage")));
            }
        }

        if (detail.Count > 0)
        {
            parts.Add(Para(Nd30Word.Run(string.Join("; ", detail) + ".", 26), "left", 120, 120, 276));
        }

        parts.Add(Para(Nd30Word.Run(Nd30Word.PhcrDisclaimer, 26, bold: true, italic: true), "left", detail.Count > 0 ? 0 : 120, 120, 276));

        parts.Add(Nd30Word.Heading("V. Việc cần rà soát (chỉ ghi số lượng, không định danh)"));
        int[] revWidths = [700, 5071, 1300, 2000];
        var revRows = new List<string>
        {
            Nd30Word.Tr(new[] { "STT", "Nội dung cần rà soát", "Số lượng (ca)", "Ghi chú" }.Select((h, i) => HeadCell(h, revWidths[i])), isHeader: true),
        };
        foreach (var item in m.ReviewItems)
        {
            revRows.Add(Nd30Word.Tr([
                Nd30Word.Cell(Para(Nd30Word.Run(item.Stt.ToString(System.Globalization.CultureInfo.InvariantCulture), 24), "center", 20, 20, 240), revWidths[0]),
                Nd30Word.Cell(Para(Nd30Word.Run(item.Label, 24), "left", 20, 20, 240), revWidths[1]),
                Nd30Word.Cell(Para(Nd30Word.Run(Nd30Format.Int(item.Count), 24, bold: true), "right", 20, 20, 240), revWidths[2]),
                Nd30Word.Cell(Para(Nd30Word.Run(item.Note, 24, italic: true), "left", 20, 20, 240), revWidths[3]),
            ]));
        }

        parts.Add(Nd30Word.Table(revWidths, revRows));

        parts.Add(Nd30Word.Heading("VI. Nhận xét, kiến nghị"));
        parts.Add(Nd30Word.BlankBox(4));
        parts.AddRange(Nd30Word.SignatureParts(Recipients, m.SignerTitle));

        return Nd30Word.PackDocx(Nd30Word.Document(parts, charts.Count > 0), Title, "HEAD", exportUtcMs, charts);
    }

    private static readonly string[] Recipients =
    [
        $"- UBND {AdminUnitDisplay} (để b/c);",
        "- Trung tâm Y tế khu vực (để b/c);",
        "- Trung tâm Kiểm soát bệnh tật tỉnh/TP (để b/c);",
        "- Lưu: VT.",
    ];

    private static string ExcessText(JsonNode? phcr)
    {
        var s = Get(phcr, "excessOverMean") is { } e ? Str(e) : "2";
        var i = s.IndexOf('.', StringComparison.Ordinal);
        return i < 0 ? s : s[..i] + "," + s[(i + 1)..];
    }

    private static string KpiSentence(Model m) =>
        $"Tính đến ngày {m.Cutoff}. 12 tháng gần nhất từ {m.New12Range}. Tỷ lệ ARV tính trên số còn sống ({Nd30Format.Int(m.ArtN)}/{Nd30Format.Int(m.Alive)}).{(m.KpiNotes.Length > 0 ? " " + m.KpiNotes + "." : "")}";

    /// <summary>Ô Excel từ một giá trị của số liệu (chuỗi, số; null khi không có).</summary>
    internal static XlsxCell? Value(JsonNode? n) =>
        n is null ? null : IsNumber(n) ? XlsxCell.Num(Number(n)) : (XlsxCell?)XlsxCell.Str(Str(n));

    /// <summary><c>Number(Number(x || 0).toFixed(2))</c>.</summary>
    private static double Round2(JsonNode? n)
    {
        var v = NumberOr0(n);
        return JsString.ToNumber(JsNumber.ToFixed(v, 2));
    }

    /// <summary>Tệp Excel (<c>buildXlsxBytes</c>): một trang A4 "Bao_cao_tuyen_xa", biểu đồ ca mới theo giới.</summary>
    public static byte[] Xlsx(JsonNode? payload)
    {
        var m = BuildModel(payload);
        var phcr = m.Phcr;
        var aoa = new List<IReadOnlyList<XlsxCell?>>();
        var merges = new List<(int, int, int, int)>();
        static XlsxCell? S(string s) => XlsxCell.Str(s);
        static XlsxCell? N(double v) => XlsxCell.Num(v);
        void Push(params XlsxCell?[] row) => aoa.Add(row);
        void PushMerged(string text, int colEnd = 7)
        {
            merges.Add((aoa.Count, 0, aoa.Count, colEnd));
            aoa.Add([S(text)]);
        }

        void Merge(int c1, int c2) => merges.Add((aoa.Count - 1, c1, aoa.Count - 1, c2));

        var left = m.ParentLines.Concat(m.UnitLines).ToList();
        string[] right = ["CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", "Độc lập - Tự do - Hạnh phúc"];
        for (var i = 0; i < Math.Max(left.Count, right.Length); i++)
        {
            Push(S(i < left.Count ? left[i] : ""), S(""), S(""), S(i < right.Length ? right[i] : ""), S(""), S(""), S(""), S(""));
            Merge(0, 2);
            Merge(3, 7);
        }

        Push(S("Số:        /BC-TYT"), S(""), S(""), S(m.PlaceDate), S(""), S(""), S(""), S(""));
        Merge(0, 2);
        Merge(3, 7);
        Push();
        PushMerged("BÁO CÁO");
        PushMerged(m.SubjectLine);
        Push();

        PushMerged("I. THÔNG TIN CHUNG");
        Push(S("Tên xã/phường"), S(m.CommuneName), S(""), S("Tỉnh/Thành phố"), S(m.ProvinceName), S(""), S(""), S(""));
        Merge(1, 2);
        Merge(4, 7);
        Push(S("Kỳ báo cáo"), S(m.PeriodLabel), S(""), S("Tính đến ngày"), Nd30Format.ExcelDate(m.Cutoff) ?? S(m.Cutoff), S(""), S(""), S(""));
        Merge(1, 2);
        Merge(4, 7);
        Push(S("Nguồn dữ liệu"), S(m.SourceLine), S(""), S(""), S(""), S(""), S(""), S(""));
        Merge(1, 7);
        if (m.SecondaryRemoved > 0)
        {
            PushMerged($"Ghi chú dữ liệu: Đã loại {Nd30Format.Int(m.SecondaryRemoved)} Ca phụ và gộp trùng 3 bước (CCCD → CMND → Ngày XNKĐ).");
        }

        Push();

        PushMerged("II. NĂM CHỈ SỐ CHÍNH");
        Push(S("Lũy tích phát hiện"), S("Số còn sống"), S("Số tử vong"), S("Mới phát hiện (12 tháng gần nhất)"), S("Còn sống đang điều trị ARV (tỷ lệ %)"));
        Push(N(m.Total), N(m.Alive), N(m.Dead), N(m.New12), S(m.ArtDisplay));
        if (m.RatePer100k.Length > 0)
        {
            PushMerged($"Tỷ lệ nhiễm HIV/100.000 dân: {m.RatePer100k}");
        }

        if (m.New12Range.Length > 0)
        {
            PushMerged(KpiSentence(m));
        }

        Push();

        PushMerged("III. CA MỚI PHÁT HIỆN THEO NĂM (5 NĂM GẦN NHẤT)");
        var headerRow = aoa.Count + 1;
        Push(S("Năm"), S("Nam"), S("Nữ"), S("Tổng"));
        var dataStart = aoa.Count + 1;
        foreach (var row in m.Yearly5)
        {
            Push(Value(Get(row, "label")), N(NumberOr0(Get(row, "male"))), N(NumberOr0(Get(row, "female"))), N(NumberOr0(Get(row, "total"))));
        }

        var dataEnd = aoa.Count;
        Push(S("Tổng 5 năm"), N(m.YTotals.Male), N(m.YTotals.Female), N(m.YTotals.Total));
        if (m.Yearly5Note.Length > 0 || m.YTotals.Unknown > 0)
        {
            var notes = new List<string> { m.Yearly5Note };
            if (m.YTotals.Unknown > 0)
            {
                notes.Add($"Trong đó có {Nd30Format.Int(m.YTotals.Unknown)} ca chưa rõ giới tính.");
            }

            PushMerged(string.Join(" ", notes.Where(s => s.Length > 0)));
        }

        var charts = new List<SheetChart>();
        if (Yearly5Chart(m, includeUnknown: false) is { } chart && dataEnd >= dataStart)
        {
            var from = aoa.Count;
            for (var i = 0; i < 15; i++)
            {
                Push();
            }

            charts.Add(new SheetChart(chart, new ChartSheetRef("Bao_cao_tuyen_xa", headerRow, dataStart, dataEnd, 0, [1, 2]), new ChartAnchor(0, from, 7, from + 14)));
        }

        Push();

        PushMerged("IV. CẢNH BÁO DỊCH PHCR CỦA XÃ");
        Push(S("Tình trạng cảnh báo"), S(m.PhcrStatus.HasAlert), S(""), S("Mức cảnh báo"), S(m.PhcrStatus.Level), S(""), S("Tháng đánh giá T"), S(StrOr(Get(phcr, "evalMonthVi"), "—")));
        Merge(1, 2);
        Merge(4, 5);
        Push(S("Tháng đánh giá T"), S("A"), S("B"), S("C"), S("X"), S("μ (TB nền)"), S("Ngưỡng (μ+2σ)"), S($"Ngưỡng (μ+{ExcessText(phcr)})"));
        if (Truthy(Get(phcr, "available")))
        {
            Push(
                S(StrOr(Get(phcr, "evalMonthVi"), "—")),
                N(NumberOr0(Get(phcr, "A"))),
                N(NumberOr0(Get(phcr, "B"))),
                N(NumberOr0(Get(phcr, "C"))),
                N(NumberOr0(Get(phcr, "X"))),
                N(Round2(Get(phcr, "mu"))),
                N(Round2(Get(phcr, "threshold"))),
                N(Round2(Get(phcr, "meanPlusK"))));
            var meta = new List<string>
            {
                $"Cách tính SD: {StrOr(Get(phcr, "sdLabel"), "SD mẫu (n−1)")}",
                $"σ = {Nd30Format.Dec(Get(phcr, "sd"))}",
                $"Ca tháng T = {Nd30Format.Int(Get(phcr, "monthT"))}" + (Get(phcr, "minMonthly") is not null ? $" (ngưỡng bổ sung ≥ {Nd30Format.Int(Get(phcr, "minMonthly"))})" : ""),
            };
            if (!Truthy(Get(phcr, "hasSufficientBaseline")) && Truthy(Get(phcr, "insufficientBaselineMessage")))
            {
                meta.Add(Str(Get(phcr, "insufficientBaselineMessage")));
            }

            PushMerged(string.Join("; ", meta) + ".");
        }
        else
        {
            Push(S("—"), S("—"), S("—"), S("—"), S("—"), S("—"), S("—"), S("—"));
        }

        PushMerged(Nd30Word.PhcrDisclaimer);
        Push();

        PushMerged("V. VIỆC CẦN RÀ SOÁT (CHỈ GHI SỐ LƯỢNG, KHÔNG ĐỊNH DANH)");
        Push(S("STT"), S("Nội dung cần rà soát"), S(""), S(""), S(""), S("Số lượng (ca)"), S("Ghi chú"), S(""));
        Merge(1, 4);
        Merge(6, 7);
        foreach (var item in m.ReviewItems)
        {
            Push(N(item.Stt), S(item.Label), S(""), S(""), S(""), N(item.Count), S(item.Note), S(""));
            Merge(1, 4);
            Merge(6, 7);
        }

        Push();

        PushMerged("VI. NHẬN XÉT, KIẾN NGHỊ");
        for (var i = 0; i < 4; i++)
        {
            PushMerged("");
        }

        Push();
        Push(S("Nơi nhận:"), S(""), S(""), S(""), S(JsString.ToUpper(m.SignerTitle)), S(""), S(""), S(""));
        Merge(0, 3);
        Merge(4, 7);
        foreach (var line in Recipients)
        {
            Push(S(line), S(""), S(""), S(""), S(""), S(""), S(""), S(""));
            Merge(0, 3);
            Merge(4, 7);
        }

        Push(S(""), S(""), S(""), S(""), S(""), S(""), S(""), S(""));
        Merge(0, 3);
        Merge(4, 7);

        var sheet = new XlsxSheet("Bao_cao_tuyen_xa", aoa, [22, 16, 14, 24, 28, 15, 18, 18]) { Merges = merges };
        return Nd30Word.ReportXlsx([sheet], charts);
    }
}
