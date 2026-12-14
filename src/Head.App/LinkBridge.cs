using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Engine.Hmed;
using Head.Engine.Linkage;
using Head.Engine.Text;
using Head.Engine.Tiers;
using Head.Export.Linkage;
using Head.Export.Xlsx;
using Head.Session;

namespace Head.App;

/// <summary>Tham số chung của <c>link.run</c>, <c>link.cascade</c>: ngày chốt, tỉnh tham chiếu, ngày chốt của HIV INFO.</summary>
internal sealed record LinkRequest(string? Cutoff, string LocalProvince, string? DataCutoff)
{
    public static LinkRequest Parse(JsonNode? p) => new(
        Date(p?["cutoff"], "Ngày chốt"),
        Text(p?["localProvince"], "Tỉnh tham chiếu"),
        Date(p?["dataCutoff"], "Ngày chốt HIV INFO"));

    internal static string? Date(JsonNode? node, string label)
    {
        var s = Text(node, label);
        if (s.Length == 0)
        {
            return null;
        }

        return DateOnly.TryParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out _)
            ? s
            : throw Invalid($"{label} không hợp lệ.");
    }

    internal static string Text(JsonNode? node, string label) => node switch
    {
        null => "",
        JsonValue v when v.TryGetValue<string>(out var s) && s.Length <= 200 => s,
        _ => throw Invalid($"{label} không hợp lệ."),
    };

    internal static BridgeException Invalid(string message) => new("link.invalid", message);
}

/// <summary>Kết quả ghép đang giữ: đủ để tính lại chuỗi 95-95-95 theo bộ lọc mà không ghép lại.</summary>
internal sealed record LinkSnapshot(
    string Key,
    IReadOnlyList<HivLinkRecord> Hiv,
    IReadOnlyList<HmedPatient> Patients,
    IReadOnlyList<A6Row> A6,
    LinkResult Link,
    IReadOnlyList<CombinedRow> Combined,
    DeathSummary Deaths,
    IReadOnlyList<LinkComparison> Comparisons,
    IReadOnlyList<CascadePerson>? Population,
    HmedAnalysis? Opc,
    string Cutoff,
    string DefaultCutoff,
    string DataCutoff,
    string LocalProvince,
    IReadOnlyList<string> HmedProvinces,
    int HmedFiles,
    int A6Files,
    double ElapsedMs,
    string HivFile);

/// <summary>
/// Màn Ghép nối HMED và Tử vong A6 (tab Ghép nối, Tử vong A6 của HEAD 1.0, <c>linkage/ui.js</c>): việc <c>link</c> của bộ xử lý
/// nền trên hồ sơ HIV INFO đã gộp trùng, các tệp HMED đang dùng (gộp như màn Phân tích HMED) và, ở tuyến xã, các tệp Sổ A6
/// đang dùng (gộp theo thứ tự nạp). Chỉ tuyến xã và tuyến tỉnh (<c>tiers.json</c>: tab <c>linkage</c>); Sổ A6 chỉ ở tuyến xã;
/// chuỗi 95-95-95 ẩn ở tuyến xã (<c>hideCascade959595</c>). Tuyến kiểm tra ở đây, lấy từ phiên, không lấy từ giao diện.
/// Danh sách trong kết quả có họ tên và mã hồ sơ: hai tuyến này được xem danh sách có định danh.
/// </summary>
internal sealed class LinkBridge
{
    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);

    private readonly SessionManager session;
    private readonly AnalysisBridge analysis;
    private readonly HmedBridge hmed;
    private readonly TimeProvider time;
    private readonly object gate = new();
    private LinkSnapshot? snapshot;
    private (string Key, List<A6Row> Rows)? a6Cache;

    public LinkBridge(SessionManager session, AnalysisBridge analysis, HmedBridge hmed, TimeProvider? clock = null)
    {
        this.session = session;
        this.analysis = analysis;
        this.hmed = hmed;
        time = clock ?? TimeProvider.System;
        session.Locked += _ => Forget();
    }

    public static bool Handles(string method) => method.StartsWith("link.", StringComparison.Ordinal);

    /// <summary>Tuyến dùng màn Ghép nối.</summary>
    public static bool Allowed(Tier? tier) => tier?.Id is "XA" or "TINH";

    /// <summary>Tuyến dùng Sổ A6 (tab Tử vong A6).</summary>
    public static bool UsesA6(Tier? tier) => tier?.Id == "XA";

    /// <summary>Tuyến có chuỗi 95-95-95 trên màn Ghép nối.</summary>
    public static bool ShowsCascade(Tier? tier) => tier?.Id == "TINH";

    /// <summary>Bỏ kết quả đang giữ (khóa phiên).</summary>
    public void Forget()
    {
        lock (gate)
        {
            snapshot = null;
            a6Cache = null;
        }
    }

    /// <summary>Bước 1, trên luồng giao diện: kiểm tra tuyến và tham số, đọc dữ liệu đã lưu khi cần.</summary>
    /// <returns>Phần tính toán, chạy được ở luồng nền.</returns>
    public Func<JsonNode?> Begin(string method, JsonNode? p, Tier? tier)
    {
        if (method is not ("link.run" or "link.cascade"))
        {
            throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}");
        }

        if (!Allowed(tier))
        {
            throw new BridgeException("link.forbidden", "Ghép nối chỉ dùng ở tuyến xã và tuyến tỉnh.");
        }

        if (method == "link.cascade" && !ShowsCascade(tier))
        {
            throw new BridgeException("link.forbidden", "Tuyến xã không tính chuỗi 95-95-95.");
        }

        var cascade = method == "link.cascade" ? CascadeRequest.Parse(p) : null;
        var load = Prepare(Database(), p, tier);
        return () =>
        {
            var data = load();
            return cascade is null ? RunJson(data, tier) : CascadeJson(data, cascade);
        };
    }

    /// <summary>Lệnh xuất bốn sổ đối soát: lưu qua hộp thoại chọn thư mục như các tệp xuất khác.</summary>
    internal static readonly IReadOnlySet<string> ExportMethods = new HashSet<string>(StringComparer.Ordinal) { "link.export" };

    /// <summary>
    /// <c>link.export</c> (nút xuất của tab Ghép nối, Tử vong A6 HEAD 1.0), bước 1 trên luồng giao diện: kiểm tra tuyến (xã, tỉnh, được
    /// xuất danh sách có định danh; sổ tử vong A6 chỉ ở tuyến xã), loại tệp và tham số ghép như <c>link.run</c>, đọc dữ liệu khi
    /// cần, tên các tệp nguồn và thư mục lưu lần trước. Hàm trả về chạy ở luồng nền: dùng lại kết quả ghép đang giữ khi cùng tham
    /// số, dựng sổ (<see cref="LinkWorkbooks"/>). Tệp có họ tên và mã hồ sơ.
    /// </summary>
    public Func<ExportFile> BeginExport(string method, JsonNode? p, Tier? tier)
    {
        if (!ExportMethods.Contains(method))
        {
            throw new BridgeException("unknown_method", "Lệnh không hợp lệ.");
        }

        if (!Allowed(tier))
        {
            throw new BridgeException("link.forbidden", "Ghép nối chỉ dùng ở tuyến xã và tuyến tỉnh.");
        }

        if (tier?.Config?.AllowIdentified != true)
        {
            throw new BridgeException("link.forbidden", "Tuyến hiện tại không cho phép xuất danh sách có định danh.");
        }

        var kind = p?["kind"] is JsonValue v && v.TryGetValue<string>(out var k) && LinkExportKinds.All.Contains(k)
            ? k
            : throw LinkRequest.Invalid("Loại tệp xuất không hợp lệ.");
        var includeA6 = UsesA6(tier);
        if (kind == LinkExportKinds.Deaths && !includeA6)
        {
            throw new BridgeException("link.forbidden", "Tuyến hiện tại không sử dụng Sổ A6.");
        }

        var db = Database();
        var load = Prepare(db, p, tier);
        var hmedNames = SourceNames(db, DatasetKinds.Hmed);
        var a6Names = includeA6 ? SourceNames(db, DatasetKinds.A6) : [];
        var folder = AnalysisBridge.ReadFolder(db.Settings.Get(AnalysisBridge.ExportFolderKey));
        var created = time.GetUtcNow().ToUnixTimeMilliseconds();
        return () =>
        {
            var s = load();
            if (kind == LinkExportKinds.Deaths && s.Deaths.Kpi.A6Deaths == 0)
            {
                throw new BridgeException("link.noA6Deaths", "Sổ A6 chưa có ca tử vong để xuất.");
            }

            var data = new LinkExportData(
                s.Hiv, s.Patients, s.A6, s.Link, s.Comparisons, s.Combined, s.Deaths, s.Cutoff, s.HivFile, hmedNames, a6Names, includeA6);
            var sheets = LinkWorkbooks.Sheets(kind, data);
            return new ExportFile(
                "link-" + kind, LinkWorkbooks.FileName(kind, created), XlsxWriter.Write(sheets), sheets.Count,
                sheets.Sum(x => Math.Max(0, x.Rows.Count - 1)), folder);
        };
    }

    private static List<string> SourceNames(HeadDatabase db, string kind) =>
        [.. db.Datasets.List(kind).Where(d => d.Active).OrderBy(d => d.Id).Select(d => d.FileName)];

    private HeadDatabase Database()
    {
        try
        {
            return session.Database;
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
    }

    /// <summary>Đọc tham số ghép và dữ liệu đã lưu (luồng giao diện); hàm trả về dựng hoặc dùng lại kết quả ghép (luồng nền).</summary>
    private Func<LinkSnapshot> Prepare(HeadDatabase db, JsonNode? p, Tier? tier)
    {
        var request = LinkRequest.Parse(p);
        var today = DateOnly.FromDateTime((time.GetUtcNow() + VietnamOffset).Date);
        var hiv = analysis.HivLoader(db, tier, today);
        var hmedSource = hmed.SourceOrNull(db, today);
        var a6 = UsesA6(tier) ? A6Source(db) : null;
        if (hmedSource is null && a6 is null)
        {
            throw new BridgeException("link.noSource", UsesA6(tier) ? "Chưa có tệp HMED hoặc Sổ A6." : "Chưa có tệp HMED.");
        }

        var tierKey = TierScope.Key(tier);
        return () => Snapshot(hiv, hmedSource, a6, request, tier, tierKey, today);
    }

    /// <summary>Các tệp Sổ A6 đang dùng (đọc trên luồng giao diện khi chưa có trong bộ nhớ); không có tệp thì null.</summary>
    private Func<(string Key, List<A6Row> Rows, int Files)>? A6Source(HeadDatabase db)
    {
        var infos = db.Datasets.List(DatasetKinds.A6).Where(d => d.Active).OrderBy(d => d.Id).ToList();
        if (infos.Count == 0)
        {
            return null;
        }

        var key = string.Join(",", infos.Select(i => i.Id));
        List<A6Row>? cached;
        lock (gate)
        {
            cached = a6Cache is { } c && c.Key == key ? c.Rows : null;
        }

        var docs = cached is null ? infos.Select(i => db.Datasets.LoadDocuments(i.Id)).ToList() : null;
        return () =>
        {
            if (cached is null)
            {
                cached = A6Register.Merge(docs!.Select(WorkBridge.A6RowsOf));
                lock (gate)
                {
                    a6Cache = (key, cached);
                }
            }

            return (key, cached, infos.Count);
        };
    }

    private LinkSnapshot Snapshot(
        Func<LoadedAnalysis> hivLoad,
        Func<(string Key, HmedMerged Merged, int Files)>? hmedLoad,
        Func<(string Key, List<A6Row> Rows, int Files)>? a6Load,
        LinkRequest request,
        Tier? tier,
        string tierKey,
        DateOnly today)
    {
        var hivData = hivLoad();
        var merged = hmedLoad?.Invoke();
        var a6 = a6Load?.Invoke();
        var intake = hivData.Intake;
        var dataCutoff = request.DataCutoff ?? Iso(intake.DefaultCutoff);
        var maxVisitDate = merged?.Merged.MaxVisitDate ?? "";

        // Ngày chốt mặc định như HEAD 1.0: ngày khám mới nhất của các tệp HMED, không có thì ngày chốt của HIV INFO.
        var defaultCutoff = maxVisitDate.Length > 0 ? maxVisitDate : dataCutoff;
        var cutoff = request.Cutoff ?? defaultCutoff;
        var key = string.Join(
            "|", hivData.DatasetId, today.Year, merged?.Key ?? "", a6?.Key ?? "", cutoff, request.LocalProvince, dataCutoff, tierKey);
        lock (gate)
        {
            if (snapshot is { } s && s.Key == key)
            {
                return s;
            }
        }

        var watch = Stopwatch.StartNew();
        var year = today.Year;
        var hiv = intake.DedupedRecords.Select(r => HivLinkRecord.Map(intake.Columns, r.Raw, year)).ToList();
        IReadOnlyList<HmedPatient> patients = merged?.Merged.Patients ?? [];
        IReadOnlyList<A6Row> a6Rows = a6?.Rows ?? [];
        var link = Linker.Link([.. hiv.Select(LinkIdentity.Of)], [.. patients.Select(LinkIdentity.Of)], year);
        var combined = CombinedSet.Build(hiv, patients, link, cutoff, request.LocalProvince, maxVisitDate);
        var deaths = DeathReconciler.Reconcile(hiv, patients, a6Rows, link, cutoff, maxVisitDate, year);
        DeathReconciler.AddViews(deaths, hiv, patients, a6Rows);
        var comparisons = LinkCheck.Comparisons(hiv, patients, link, cutoff);
        var population = ShowsCascade(tier) ? Cascade.Population(hiv, patients, link, deaths, cutoff, dataCutoff, maxVisitDate) : null;
        var opc = merged is null ? null : HmedAnalyzer.Analyze(patients, cutoff, maxVisitDate);
        var result = new LinkSnapshot(
            key, hiv, patients, a6Rows, link, combined, deaths, comparisons, population, opc, cutoff, defaultCutoff, dataCutoff,
            request.LocalProvince, merged?.Merged.Meta.Provinces ?? [], merged?.Files ?? 0, a6?.Files ?? 0, watch.Elapsed.TotalMilliseconds,
            hivData.Info.FileName);
        lock (gate)
        {
            snapshot = result;
        }

        return result;
    }

    private static JsonObject RunJson(LinkSnapshot s, Tier? tier)
    {
        var tiers = new int[Linker.TierLabels.Length];
        var matched = HmedStatus.Order.ToDictionary(x => x, _ => 0, StringComparer.Ordinal);
        foreach (var c in s.Comparisons)
        {
            tiers[c.Tier - 1]++;
            matched[c.Check.HmedStatus] = matched.GetValueOrDefault(c.Check.HmedStatus) + 1;
        }

        var summary = CombinedSet.Summarize(s.Combined);
        var groups = new List<(string Nhom, string Sub, string Jurisdiction, int Count)>();
        foreach (var item in summary.Counts)
        {
            var i = groups.FindIndex(g => g.Nhom == item.Nhom && g.Sub == item.SubGroup && g.Jurisdiction == item.Jurisdiction);
            if (i < 0)
            {
                groups.Add((item.Nhom, item.SubGroup, item.Jurisdiction, item.Count));
            }
            else
            {
                groups[i] = groups[i] with { Count = groups[i].Count + item.Count };
            }
        }

        var byOpc = s.Comparisons.ToDictionary(c => c.HmedIdx);
        return new JsonObject
        {
            ["tier"] = new JsonObject { ["a6"] = UsesA6(tier), ["cascade"] = ShowsCascade(tier) },
            ["source"] = new JsonObject
            {
                ["hivRecords"] = s.Hiv.Count,
                ["hmedFiles"] = s.HmedFiles,
                ["hmedPatients"] = s.Patients.Count,
                ["a6Files"] = s.A6Files,
                ["a6Rows"] = s.A6.Count,
                ["hmedProvinces"] = Strings(s.HmedProvinces),
            },
            ["cutoff"] = s.Cutoff,
            ["defaultCutoff"] = s.DefaultCutoff,
            ["dataCutoff"] = s.DataCutoff,
            ["localProvince"] = s.LocalProvince,
            ["elapsedMs"] = Math.Round(s.ElapsedMs),
            ["opc"] = s.Opc is { } opc ? OpcJson(opc) : null,
            ["link"] = new JsonObject
            {
                ["pairs"] = s.Link.Pairs.Count,
                ["ambiguous"] = s.Link.Ambiguous.Count,
                ["unmatchedHiv"] = s.Link.UnmatchedHiv.Count,
                ["unmatchedHmed"] = s.Link.UnmatchedHmed.Count,
            },
            ["tiers"] = new JsonArray([.. Linker.TierLabels.Select((label, i) => (JsonNode?)new JsonObject
            {
                ["tier"] = i + 1,
                ["label"] = label,
                ["count"] = tiers[i],
            })]),
            ["states"] = new JsonArray([.. HmedStatus.Order.Select(label => (JsonNode?)new JsonObject
            {
                ["label"] = label,
                ["all"] = s.Opc?.Statuses.GetValueOrDefault(label) ?? 0,
                ["matched"] = matched[label],
            })]),
            ["combined"] = new JsonObject
            {
                ["groups"] = new JsonArray([.. groups.Select(g => (JsonNode?)new JsonObject
                {
                    ["nhom"] = g.Nhom,
                    ["subGroup"] = g.Sub,
                    ["jurisdiction"] = g.Jurisdiction,
                    ["count"] = g.Count,
                })]),
                ["connection"] = JsonSerializer.SerializeToNode(summary.TreatmentConnection, LinkJson.Default.TreatmentConnection),
            },
            ["comparisons"] = new JsonArray([.. s.Comparisons.Select(c => (JsonNode?)ComparisonJson(s, c))]),
            ["identities"] = new JsonArray([.. s.Patients
                .Where(p => p.IdCheck.Flags.Count > 0 || p.IdCheck.Kind == "EMPTY")
                .Select(p => (JsonNode?)new JsonObject
                {
                    ["hmed"] = p.Idx,
                    ["hmedCode"] = p.CaseCode,
                    ["name"] = p.Name,
                    ["birthYear"] = p.BirthYear,
                    ["sex"] = p.Sex,
                    ["kind"] = p.IdCheck.Kind,
                    ["flags"] = Strings(p.IdCheck.Flags),
                })]),
            ["cmnd9"] = new JsonArray([.. s.Patients
                .Where(p => p.IdCheck.Kind == "CMND9")
                .Select(p => (JsonNode?)new JsonObject
                {
                    ["hiv"] = byOpc.TryGetValue(p.Idx, out var pair) ? pair.HivIdx : null,
                    ["hmed"] = p.Idx,
                    ["hivCode"] = byOpc.TryGetValue(p.Idx, out var pair2) ? s.Hiv[pair2.HivIdx].PatientCode : "",
                    ["hmedCode"] = p.CaseCode,
                    ["name"] = p.Name,
                    ["birthYear"] = p.BirthYear,
                    ["sex"] = p.Sex,
                    ["area"] = Join(p.CurCommune, p.CurProvince),
                })]),
            ["unmatched"] = new JsonArray([.. s.Combined
                .Where(r => r.HivIdx is null || r.HmedIdx is null)
                .Select(r => (JsonNode?)new JsonObject
                {
                    ["hiv"] = r.HivIdx,
                    ["hmed"] = r.HmedIdx,
                    ["hivCode"] = r.HivIdx is { } h ? s.Hiv[h].PatientCode : "",
                    ["hmedCode"] = r.HmedIdx is { } o ? s.Patients[o].CaseCode : "",
                    ["name"] = r.HivIdx is { } h2 ? s.Hiv[h2].Name : r.HmedIdx is { } o2 ? s.Patients[o2].Name : "",
                    ["nhom"] = r.Nhom,
                    ["status"] = r.HivStatus.Length > 0 ? r.HivStatus : r.HmedStatus,
                    ["area"] = Join(r.CurCommune.Length > 0 ? r.CurCommune : r.PermCommune, r.CurProvince.Length > 0 ? r.CurProvince : r.PermProvince),
                    ["sex"] = r.Sex,
                    ["ageGroup"] = r.AgeGroup,
                })]),
            ["deaths"] = DeathsJson(s),
            ["scenarioActions"] = new JsonObject([.. DeathReconciler.ScenarioActions.Select(kv => KeyValuePair.Create(kv.Key, (JsonNode?)kv.Value))]),
        };
    }

    private static JsonObject OpcJson(HmedAnalysis opc) => new()
    {
        ["total"] = opc.Kpi.Total,
        ["identity"] = new JsonObject
        {
            ["cmnd9"] = opc.Identity.Cmnd9,
            ["cccd12"] = opc.Identity.Cccd12,
            ["cccdErrors"] = opc.Identity.CccdErrors,
            ["invalidFormat"] = opc.Identity.InvalidFormat,
            ["missingId"] = opc.Quality.MissingId,
        },
    };

    private static JsonObject ComparisonJson(LinkSnapshot s, LinkComparison c)
    {
        var json = (JsonObject)JsonSerializer.SerializeToNode(c, LinkJson.Default.LinkComparison)!;
        var check = (JsonObject)json["check"]!;
        json.Remove("check");
        json.Remove("tierLabel");
        json.Remove("matchType");
        json["flags"] = check["flags"]!.DeepClone();
        json["statusFlags"] = check["statusFlags"]!.DeepClone();
        json["hivStatus"] = check["hivStatus"]!.DeepClone();
        json["hivTreatment"] = check["hivTreatment"]!.DeepClone();
        json["hmedStatus"] = check["hmedStatus"]!.DeepClone();
        json["hivCode"] = s.Hiv[c.HivIdx].PatientCode;
        json["hmedCode"] = s.Patients[c.HmedIdx].CaseCode;
        json["name"] = s.Hiv[c.HivIdx].Name.Length > 0 ? s.Hiv[c.HivIdx].Name : s.Patients[c.HmedIdx].Name;
        return json;
    }

    private static JsonObject DeathsJson(LinkSnapshot s)
    {
        var json = (JsonObject)JsonSerializer.SerializeToNode(s.Deaths, LinkJson.Default.DeathSummary)!;
        var cases = (JsonArray)json["cases"]!;
        for (var i = 0; i < s.Deaths.Cases.Count; i++)
        {
            var c = s.Deaths.Cases[i];
            var row = (JsonObject)cases[i]!;
            row["hivCode"] = c.HivIdx is { } h ? s.Hiv[h].PatientCode : "";
            row["hmedCode"] = c.HmedIdx is { } o ? s.Patients[o].CaseCode : "";
            row["name"] = c.HivIdx is { } h2 && s.Hiv[h2].Name.Length > 0 ? s.Hiv[h2].Name
                : c.HmedIdx is { } o2 ? s.Patients[o2].Name
                : c.A6Idx is { } a && a < s.A6.Count ? s.A6[a].Name : "";
            row.Remove("compareDays");
        }

        return json;
    }

    /// <summary>
    /// <c>link.cascade</c>: chuỗi 95-95-95 theo bộ lọc (<c>renderCascade</c> với nguồn "Bản ghi sau ghép HIV INFO – HMED") và
    /// các lựa chọn của bộ lọc (<c>populateFilters</c>). Nguồn số TT05 chờ module TT05.
    /// </summary>
    private static JsonObject CascadeJson(LinkSnapshot s, CascadeRequest request)
    {
        var population = s.Population ?? [];
        var permanent = request.Filters.Residence == "permanent";
        string Province(CascadePerson p) => permanent ? p.PermProvince : p.CurProvince;
        string Commune(CascadePerson p) => permanent ? p.PermCommune : p.CurCommune;
        static JsonArray Places(IEnumerable<string> names)
        {
            var labels = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var name in names)
            {
                var key = HmedText.NormalizeAddress(name);
                if (key.Length > 0)
                {
                    labels.TryAdd(key, name);
                }
            }

            return new JsonArray([.. labels.OrderBy(kv => kv.Value, ViCollation.Instance)
                .Select(kv => (JsonNode?)new JsonObject { ["value"] = kv.Key, ["label"] = kv.Value })]);
        }

        static JsonArray Distinct(IEnumerable<string> values) => new([.. values.Where(v => v.Length > 0).Distinct(StringComparer.Ordinal)
            .Order(ViCollation.Instance).Select(v => (JsonNode?)new JsonObject { ["value"] = v, ["label"] = v })]);

        var province = request.Filters.Province ?? "";
        var inProvince = province.Length > 0 ? population.Where(p => HmedText.NormalizeAddress(Province(p)) == province) : population;
        var value = Cascade.Compute(population, s.Cutoff, request.Filters, request.Estimate);
        return new JsonObject
        {
            ["cutoff"] = s.Cutoff,
            ["options"] = new JsonObject
            {
                ["provinces"] = Places(population.Select(Province)),
                ["communes"] = Places(inProvince.Select(Commune)),
                ["sexes"] = Distinct(population.Select(p => p.Sex)),
                ["ages"] = Distinct(population.Select(p => p.AgeGroup)),
            },
            ["result"] = JsonSerializer.SerializeToNode(value, LinkJson.Default.CascadeResult),
        };
    }

    private static JsonArray Strings(IEnumerable<string> values) => new([.. values.Select(v => (JsonNode?)v)]);

    private static string Join(string commune, string province) => string.Join(", ", new[] { commune, province }.Where(x => x.Length > 0));

    private static string Iso(DateOnly? d) => d?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) ?? "";
}

/// <summary>Bộ lọc và số ước tính của <c>link.cascade</c>.</summary>
internal sealed record CascadeRequest(CascadeFilters Filters, string Estimate)
{
    public static CascadeRequest Parse(JsonNode? p)
    {
        var f = p?["filters"];
        var residence = LinkRequest.Text(f?["residence"], "Địa bàn");
        if (residence is not ("" or "current" or "permanent"))
        {
            throw LinkRequest.Invalid("Địa bàn không hợp lệ.");
        }

        return new CascadeRequest(
            new CascadeFilters(
                residence.Length > 0 ? residence : "current",
                LinkRequest.Text(f?["province"], "Tỉnh"),
                LinkRequest.Text(f?["commune"], "Xã/phường"),
                LinkRequest.Text(f?["sex"], "Giới tính"),
                LinkRequest.Text(f?["ageGroup"], "Nhóm tuổi")),
            LinkRequest.Text(p?["estimate"], "Số ước tính"));
    }
}
