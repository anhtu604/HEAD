using System.Globalization;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Filters;
using Head.Engine.Reports;
using Head.Engine.Tiers;
using Head.Export.Reports;

namespace Head.App;

/// <summary>
/// Phụ lục 4 Thông tư 07/2023/TT-BYT: <c>analysis.tt07</c> (tính bảng theo kỳ quý/năm và 6 tùy chọn công thức Đ1–Đ6)
/// và <c>analysis.tt07Set</c> (lưu 6 tùy chọn công thức theo tuyến vào <c>db.Settings</c> với khóa
/// <c>"tt07.pl4." + TierScope.Key(tier)</c>). Kết quả chỉ gồm số tổng hợp, không có định danh nên cả 4 tuyến đều dùng được.
/// </summary>
internal sealed partial class AnalysisBridge
{
    /// <summary>Tiền tố khóa cài đặt lưu 6 tùy chọn công thức Phụ lục 4 theo tuyến.</summary>
    internal const string Tt07SettingPrefix = "tt07.pl4.";

    internal static string Tt07SettingKey(Tier? tier) => Tt07SettingPrefix + TierScope.Key(tier);

    /// <summary>Đọc 6 tùy chọn công thức Phụ lục 4 đã lưu theo tuyến; chưa có hoặc hỏng thì rơi từng trường về mặc định.</summary>
    internal static Tt07Options ReadTt07Options(HeadDatabase db, Tier? tier)
    {
        var stored = db.Settings.Get(Tt07SettingKey(tier));
        if (stored is null)
        {
            return Tt07Options.Default;
        }

        try
        {
            return ParseTt07OptionsLenient(JsonNode.Parse(stored));
        }
        catch (System.Text.Json.JsonException)
        {
            return Tt07Options.Default;
        }
    }

    /// <summary>Đọc lỏng từ JSON đã lưu: trường nào sai hoặc thiếu thì rơi về mặc định của trường đó.</summary>
    internal static Tt07Options ParseTt07OptionsLenient(JsonNode? node)
    {
        if (node is not JsonObject o)
        {
            return Tt07Options.Default;
        }

        var d1 = Str(o["d1"]) is { } s1 && Tt07Options.TryParseDetectionDate(s1, out var v1) ? v1 : Tt07Options.Default.DetectionDate;
        var d2 = Str(o["d2"]) is { } s2 && Tt07Options.TryParseOutOfProvince(s2, out var v2) ? v2 : Tt07Options.Default.OutOfProvince;
        var d3 = Str(o["d3"]) is { } s3 && Tt07Options.TryParseRecentDate(s3, out var v3) ? v3 : Tt07Options.Default.RecentDate;
        var d4 = Str(o["d4"]) is { } s4 && Tt07Options.TryParseUnknownDeath(s4, out var v4) ? v4 : Tt07Options.Default.UnknownDeath;
        var d5 = Str(o["d5"]) is { } s5 && Tt07Options.TryParseScope(s5, out var v5) ? v5 : Tt07Options.Default.Scope;
        var d6 = Str(o["d6"]) is { } s6 && Tt07Options.TryParseUnknownSex(s6, out var v6) ? v6 : Tt07Options.Default.UnknownSex;
        return new Tt07Options(d1, d2, d3, d4, d5, d6);

        static string? Str(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
    }

    /// <summary>Đọc chặt 6 tùy chọn công thức từ yêu cầu cầu nối; trường nào gửi lên sai giá trị thì ném <c>invalid_params</c>.</summary>
    internal static Tt07Options ParseTt07OptionsStrict(JsonNode? node, Tt07Options baseOptions)
    {
        if (node is not JsonObject o)
        {
            throw new BridgeException("invalid_params", "Tùy chọn công thức Phụ lục 4 không hợp lệ.");
        }

        var d1 = baseOptions.DetectionDate;
        if (o["d1"] is { } n1)
        {
            if (n1 is not JsonValue v1 || !v1.TryGetValue<string>(out var s1) || !Tt07Options.TryParseDetectionDate(s1, out d1))
            {
                throw new BridgeException("invalid_params", "Tùy chọn Đ1 (ngày phát hiện mới) không hợp lệ.");
            }
        }

        var d2 = baseOptions.OutOfProvince;
        if (o["d2"] is { } n2)
        {
            if (n2 is not JsonValue v2 || !v2.TryGetValue<string>(out var s2) || !Tt07Options.TryParseOutOfProvince(s2, out d2))
            {
                throw new BridgeException("invalid_params", "Tùy chọn Đ2 (ngoại tỉnh) không hợp lệ.");
            }
        }

        var d3 = baseOptions.RecentDate;
        if (o["d3"] is { } n3)
        {
            if (n3 is not JsonValue v3 || !v3.TryGetValue<string>(out var s3) || !Tt07Options.TryParseRecentDate(s3, out d3))
            {
                throw new BridgeException("invalid_params", "Tùy chọn Đ3 (nhiễm mới theo phương cách) không hợp lệ.");
            }
        }

        var d4 = baseOptions.UnknownDeath;
        if (o["d4"] is { } n4)
        {
            if (n4 is not JsonValue v4 || !v4.TryGetValue<string>(out var s4) || !Tt07Options.TryParseUnknownDeath(s4, out d4))
            {
                throw new BridgeException("invalid_params", "Tùy chọn Đ4 (tử vong không rõ ngày) không hợp lệ.");
            }
        }

        var d5 = baseOptions.Scope;
        if (o["d5"] is { } n5)
        {
            if (n5 is not JsonValue v5 || !v5.TryGetValue<string>(out var s5) || !Tt07Options.TryParseScope(s5, out d5))
            {
                throw new BridgeException("invalid_params", "Tùy chọn Đ5 (phạm vi địa bàn) không hợp lệ.");
            }
        }

        var d6 = baseOptions.UnknownSex;
        if (o["d6"] is { } n6)
        {
            if (n6 is not JsonValue v6 || !v6.TryGetValue<string>(out var s6) || !Tt07Options.TryParseUnknownSex(s6, out d6))
            {
                throw new BridgeException("invalid_params", "Tùy chọn Đ6 (giới tính không rõ) không hợp lệ.");
            }
        }

        return new Tt07Options(d1, d2, d3, d4, d5, d6);
    }

    internal static JsonObject Tt07OptionsJson(Tt07Options opt) => new()
    {
        ["d1"] = opt.DetectionDateCode,
        ["d2"] = opt.OutOfProvinceCode,
        ["d3"] = opt.RecentDateCode,
        ["d4"] = opt.UnknownDeathCode,
        ["d5"] = opt.ScopeCode,
        ["d6"] = opt.UnknownSexCode,
    };

    /// <summary><c>analysis.tt07Set</c>: lưu 6 tùy chọn công thức Phụ lục 4 theo tuyến vào <c>db.Settings</c>.</summary>
    private JsonObject SaveTt07Options(HeadDatabase db, Tier? tier, JsonNode? p)
    {
        var current = ReadTt07Options(db, tier);
        var updated = ParseTt07OptionsStrict(p, current);
        var json = Tt07OptionsJson(updated);
        db.Settings.Set(Tt07SettingKey(tier), json.ToJsonString(), time.GetUtcNow());
        return json;
    }

    internal static Tt07Period? ParseTt07Period(JsonNode? node)
    {
        if (node is null)
        {
            return null;
        }

        if (node is not JsonObject o)
        {
            throw new BridgeException("invalid_params", "Kỳ báo cáo Phụ lục 4 không hợp lệ.");
        }

        var kind = o["kind"] is JsonValue kv && kv.TryGetValue<string>(out var ks) ? ks : null;
        if (kind is not ("quarter" or "year"))
        {
            throw new BridgeException("invalid_params", "Loại kỳ báo cáo Phụ lục 4 phải là \"quarter\" hoặc \"year\".");
        }

        if (o["year"] is not JsonValue yv || !yv.TryGetValue<int>(out var year) || year is < 1900 or > 2100)
        {
            throw new BridgeException("invalid_params", "Năm báo cáo Phụ lục 4 không hợp lệ.");
        }

        if (kind == "year")
        {
            return Tt07Period.ForYear(year);
        }

        if (o["quarter"] is not JsonValue qv || !qv.TryGetValue<int>(out var quarter) || quarter is < 1 or > 4)
        {
            throw new BridgeException("invalid_params", "Quý báo cáo Phụ lục 4 phải từ 1 đến 4.");
        }

        return Tt07Period.ForQuarter(year, quarter);
    }

    private static Tt07Period DefaultTt07Period(DateOnly referenceDate) =>
        Tt07Period.ForQuarter(referenceDate.Year, (referenceDate.Month - 1) / 3 + 1);

    private static (Tt07Result Result, IReadOnlyList<int> AvailableYears, IReadOnlyList<(string Label, string Value)> Filters)
        ComputeTt07(LoadedAnalysis data, AnalysisRequest request, Tt07Period? requestedPeriod, Tt07Options options, DateOnly today)
    {
        var (_, cutoff, _, selection, areaKeys) = Filter(data, request, today);
        var period = requestedPeriod ?? DefaultTt07Period(cutoff ?? today);

        // LECH-28: kỳ bắt đầu sau ngày chốt chưa có ngày nào để lập báo cáo.
        if (period.PeriodStart > (cutoff ?? today))
        {
            throw new BridgeException("analysis.tt07PeriodAfterCutoff", "Kỳ báo cáo bắt đầu sau ngày chốt số liệu.");
        }

        var result = Tt07Appendix4.Compute(
            data.Intake.DedupedRecords,
            data.Intake.Columns,
            data.Intake.Map,
            data.Tier,
            new CaseFilter(selection),
            period,
            cutoff,
            options);
        var years = data.DataYears
            .Append((cutoff ?? today).Year)
            .Append(period.Year)
            .Distinct()
            .OrderByDescending(y => y)
            .ToArray();
        return (result, years, FilterRows(data, selection, areaKeys));
    }

    private static JsonObject Tt07ResultJson(
        Tt07Result result,
        IReadOnlyList<int> availableYears,
        IReadOnlyList<(string Label, string Value)> filters,
        Tier? tier,
        Nd30Header? savedHeader,
        double createdUtcMs)
    {
        static JsonObject RowJson(Tt07Row row) => new()
        {
            ["id"] = row.Id,
            ["order"] = row.Order,
            ["label"] = row.Label,
            ["isSubRow"] = row.IsSubRow,
            ["male"] = row.Male is { } m ? JsonValue.Create(m) : null,
            ["female"] = row.Female is { } f ? JsonValue.Create(f) : null,
            ["total"] = row.Total is { } t ? JsonValue.Create(t) : null,
            ["unknownSex"] = row.UnknownSex,
            ["available"] = row.Available,
            ["allMissing"] = row.AllMissing,
            ["missingColumns"] = Array(row.MissingColumns.Select(c => (JsonNode?)c)),
        };

        static JsonObject SectionJson(Tt07Section sec) => new()
        {
            ["id"] = sec.Id,
            ["roman"] = sec.Roman,
            ["title"] = sec.Title,
            ["rows"] = Array(sec.Rows.Select(r => (JsonNode?)RowJson(r))),
        };

        var def = Tt07Export.DefaultHeader(tier);
        var defaultsObj = new JsonObject
        {
            ["parentAgency"] = def.Parent,
            ["issuingAgency"] = def.Unit,
            ["signerTitle"] = def.Signer,
        };
        var headerObj = new JsonObject
        {
            ["parentAgency"] = savedHeader is { ParentAgency.Length: > 0 } ? savedHeader.ParentAgency : def.Parent,
            ["issuingAgency"] = savedHeader is { IssuingAgency.Length: > 0 } ? savedHeader.IssuingAgency : def.Unit,
            ["signerTitle"] = savedHeader is { SignerTitle.Length: > 0 } ? savedHeader.SignerTitle : def.Signer,
        };

        return new JsonObject
        {
            ["period"] = new JsonObject
            {
                ["kind"] = result.Period.Kind == Tt07PeriodKind.Quarter ? "quarter" : "year",
                ["year"] = result.Period.Year,
                ["quarter"] = result.Period.Quarter is { } q ? JsonValue.Create(q) : null,
                ["label"] = result.Period.Label,
                ["start"] = Iso(result.Period.PeriodStart),
                ["end"] = Iso(result.Period.PeriodEnd),
            },
            ["dataCutoff"] = Iso(result.DataCutoff),
            ["effectiveCutoff"] = Iso(result.EffectiveCutoff),
            ["cutoffDisplay"] = result.EffectiveCutoff.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture),
            ["recipient"] = Tt07Export.Recipient(tier),
            ["docx"] = Tt07Export.FileName(result.Period, createdUtcMs, "docx"),
            ["xlsx"] = Tt07Export.FileName(result.Period, createdUtcMs, "xlsx"),
            ["header"] = headerObj,
            ["headerDefaults"] = defaultsObj,
            ["options"] = Tt07OptionsJson(result.Options),
            ["defaults"] = Tt07OptionsJson(Tt07Options.Default),
            ["formulaDescriptions"] = Array(result.FormulaDescriptions.Select(d => (JsonNode?)d)),
            ["scopeAvailable"] = result.ScopeAvailable,
            ["scopeMissingColumns"] = Array(result.ScopeMissingColumns.Select(c => (JsonNode?)c)),
            ["unknownDeathCount"] = result.UnknownDeathCount,
            ["availableYears"] = Array(availableYears.Select(y => (JsonNode?)y)),
            ["filters"] = Array(filters.Select(f => (JsonNode?)new JsonObject { ["label"] = f.Label, ["value"] = f.Value })),
            ["sections"] = Array(result.Sections.Select(s => (JsonNode?)SectionJson(s))),
            ["notes"] = Array(result.Notes.Select(n => (JsonNode?)n)),
        };
    }

    private JsonObject Tt07(
        SessionToken token, LoadedAnalysis data, AnalysisRequest request, Tt07Period? period, Tt07Options options, DateOnly today)
    {
        var (result, years, filters) = ComputeTt07(data, request, period, options, today);
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        var json = Tt07ResultJson(result, years, filters, data.Tier, SavedHeader(token, data.Tier), created);
        if (data.Stamp == RawStamp) json["notes"]!.AsArray().Add(RawNote);
        return json;
    }

    private static ExportFile Tt07ExportFile(
        LoadedAnalysis data,
        AnalysisRequest request,
        Tt07Period? period,
        Tt07Options options,
        bool word,
        Nd30Header? header,
        DateOnly today,
        double createdUtcMs,
        string? folder)
    {
        var (result, _, filters) = ComputeTt07(data, request, period, options, today);
        var ov = header is null ? null : new Tt07HeaderOverride(header.ParentAgency, header.IssuingAgency, header.SignerTitle);
        var info = new Tt07ExportInfo(data.Tier, data.Info.FileName, filters, today, createdUtcMs, ov);
        var ext = word ? "docx" : "xlsx";
        var bytes = word ? Tt07Export.Docx(result, info) : Tt07Export.Xlsx(result, info);
        var rowCount = result.Sections.Sum(s => s.Rows.Count);
        return new ExportFile("tt07", Tt07Export.FileName(result.Period, createdUtcMs, ext), bytes, word ? 0 : 2, rowCount, folder);
    }
}
