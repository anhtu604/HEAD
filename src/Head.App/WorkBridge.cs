using System.Globalization;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Domain.Tables;
using Head.Engine.Geo;
using Head.Engine.Columns;
using Head.Engine.Intake;
using Head.Engine.Tiers;
using Head.Import;
using Head.Import.Xlsx;
using Head.Session;

namespace Head.App;

/// <summary>Tệp đã đọc và kiểm tra xong, chờ lưu vào CSDL (bước 2 của <c>data.import</c>).</summary>
internal sealed record ImportPlan(
    string Kind, string FileName, string Sha256, DateOnly ExportDate, ImportedTable Table, string ColumnMapJson,
    IReadOnlyList<string> Warnings, int CaseCount, int SecondaryCount, int CurrentYear, IntakeResult Intake);

/// <summary>
/// Các phương thức <c>tier.*</c> (tuyến và địa bàn, thiết kế 4.2 bước 3) và <c>data.*</c> (nguồn dữ liệu, bước 4) của cầu
/// nối. Nạp tệp chia hai bước: <see cref="PrepareImport"/> đọc, kiểm tra tệp (chạy nền, không chạm CSDL) và
/// <see cref="CommitImport"/> lưu vào CSDL (chạy trên luồng giao diện, như mọi lệnh khác dùng kết nối CSDL).
/// </summary>
internal sealed partial class WorkBridge(SessionManager session, string dataDirectory, TimeProvider? clock = null)
{
    /// <summary>Khóa trong bảng <c>settings</c>: { id, area } của tuyến đã chọn.</summary>
    public const string TierSettingKey = "tier";

    /// <summary>Tệp lớn hơn mức này bị từ chối trước khi đọc (tệp HIV INFO cả nước cỡ vài chục MB).</summary>
    public const long MaxFileBytes = 300L * 1024 * 1024;

    private static readonly TimeSpan VietnamOffset = TimeSpan.FromHours(7);
    private static readonly CultureInfo Vi = CultureInfo.GetCultureInfo("vi-VN");
    private readonly TimeProvider time = clock ?? TimeProvider.System;

    public bool Handles(string method) =>
        method.StartsWith("columns.saved.", StringComparison.Ordinal) || method.StartsWith("tier.", StringComparison.Ordinal) || method.StartsWith("data.", StringComparison.Ordinal);

    public JsonNode? Invoke(string method, JsonNode? p)
    {
        try
        {
            return method switch
            {
                "tier.catalog" => Catalog(),
                "tier.communes" => Communes(Required(p, "provinceCode")),
                "tier.get" => TierJson(ReadTier()),
                "tier.set" => SetTier(p),
                "data.list" => List(),
                "data.importCancel" => CancelMapping(p),
                "data.importConfirm" => ConfirmTt05Commune(p),
                "data.columns" => BeginColumns(p).Compute(),
                "data.setColumns" => SetColumns(p),
                "columns.saved.list" => SavedColumns(),
                "columns.saved.remove" => RemoveSavedColumns(p),
                "data.remove" => Remove(p?["id"]?.GetValue<long>() ?? throw new BridgeException("invalid_params", "Thiếu tham số id.")),
                "data.removeAll" => RemoveAll(Required(p, "kind")),
                _ => throw new BridgeException("unknown_method", $"Phương thức không tồn tại: {method}"),
            };
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
    }

    /// <summary>Báo lỗi sớm (trước khi mở hộp thoại chọn tệp) khi phiên khóa hoặc loại nguồn chưa nạp được.</summary>
    public void EnsureCanImport(string kind)
    {
        try
        {
            _ = session.Database;
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }

        if (kind is not (DatasetKinds.HivInfo or DatasetKinds.Hmed or DatasetKinds.A6 or DatasetKinds.Tt05 or DatasetKinds.Tt05Annual))
        {
            throw new BridgeException("data.unsupported", "Bản này chưa nạp được nguồn dữ liệu này.");
        }
    }

    public ImportPlan PrepareImport(string kind, string path)
        => BuildImport(ReadImport(kind, path), []);

    private ImportSource ReadImport(string kind, string path)
    {
        if (kind != DatasetKinds.HivInfo)
        {
            throw new BridgeException("data.unsupported", "Bản này chưa nạp được nguồn dữ liệu này.");
        }

        var file = new FileInfo(path);
        if (!file.Exists)
        {
            throw new BridgeException("file.missing", "Không tìm thấy tệp đã chọn.");
        }

        if (file.Length > MaxFileBytes)
        {
            throw new BridgeException("file.tooLarge", "Tệp lớn hơn 300 MB, không phải tệp xuất từ HIV INFO.");
        }

        var bytes = File.ReadAllBytes(file.FullName);
        var fileName = DatasetStore.FileNameOnly(file.Name);

        // Ngày xuất dữ liệu: ngày sửa tệp theo giờ Việt Nam, như HEAD 1.0.
        var exportDate = DateOnly.FromDateTime((file.LastWriteTimeUtc + VietnamOffset).Date);
        var currentYear = (time.GetUtcNow() + VietnamOffset).Year;

        ImportedTable table;
        try
        {
            table = SpreadsheetImport.Read(bytes, fileName);
        }
        catch (SpreadsheetReadException)
        {
            throw new BridgeException("file.unreadable", "Không đọc được tệp. Kiểm tra định dạng tệp HIV INFO.");
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or FormatException or System.Xml.XmlException or ArgumentException)
        {
            throw new BridgeException("file.unreadable", "Không đọc được tệp. Cần tệp .xlsx hoặc .csv xuất từ HIV INFO.");
        }

        return new ImportSource(kind, fileName, DatasetStore.Hash(bytes), exportDate, currentYear, table);
    }

    private static ImportPlan BuildImport(ImportSource source, IReadOnlyList<ColumnAssignment> manual)
    {
        IntakeResult intake;
        try
        {
            intake = CaseIntake.Prepare(ManualColumns.Apply(source.Table, manual), new IntakeOptions(source.ExportDate, source.Year, UseTableHeaders: manual.Count != 0));
        }
        catch (IntakeException ex)
        {
            var message = ex.Message == "File không có dữ liệu"
                ? "Tệp không có dòng dữ liệu nào."
                : $"{ex.Message} Cần tệp danh sách ca xuất từ HIV INFO có cột này.";
            throw new BridgeException("file.invalid", message);
        }

        var map = new JsonObject();
        foreach (var (key, value) in intake.Map.Entries())
        {
            map[key] = value is IReadOnlyList<string> list ? new JsonArray(list.Select(x => (JsonNode?)x).ToArray()) : value.ToString();
        }

        map["manual"] = ManualJson(manual);
        return new ImportPlan(
            source.Kind, source.Name, source.Hash, source.ExportDate, source.Table, map.ToJsonString(),
            DateWarnings(intake.DateFormatWarnings), intake.DedupedRecords.Count, intake.SecondarySrcs.Count, source.Year, intake);
    }

    /// <summary>Lưu tệp đã kiểm tra làm bộ đang dùng; dòng gốc của bộ cũ cùng loại bị xóa, chỉ giữ thông tin tệp.</summary>
    public JsonObject CommitImport(ImportPlan plan)
    {
        try
        {
            var db = session.Database;
            var now = time.GetUtcNow();
            var id = db.Datasets.Save(
                plan.Kind, plan.FileName, plan.Sha256, plan.ExportDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), plan.Table,
                plan.ColumnMapJson, now, dropPrevious: true);
            var detail = new JsonObject { ["kind"] = plan.Kind, ["file"] = plan.FileName, ["rows"] = plan.Table.Rows.Count };
            db.Audit.Append(AuditKinds.DatasetImported, detail.ToJsonString(), now);
            var info = db.Datasets.List(plan.Kind).First(d => d.Id == id);
            return new JsonObject
            {
                ["dataset"] = DatasetJson(info),
                ["cases"] = plan.CaseCount,
                ["secondary"] = plan.SecondaryCount,
                ["warnings"] = new JsonArray(plan.Warnings.Select(w => (JsonNode?)w).ToArray()),
            };
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
    }

    /// <summary>Cảnh báo định dạng ngày (<c>inspectDateColumns</c>) thành câu hiển thị.</summary>
    internal static IReadOnlyList<string> DateWarnings(IEnumerable<DateFormatWarning> warnings)
    {
        var list = new List<string>();
        foreach (var w in warnings)
        {
            if (w.InvalidCount > 0)
            {
                list.Add($"{w.Label} (cột “{w.ColumnName}”): {w.InvalidCount.ToString("N0", Vi)} ô không đọc được ngày.");
            }

            if (w.MonthDayCount > 0)
            {
                list.Add($"{w.Label} (cột “{w.ColumnName}”): {w.MonthDayCount.ToString("N0", Vi)} ô có thể ghi tháng trước ngày.");
            }
        }

        return list;
    }

    private static JsonObject Catalog() => new()
    {
        ["provinces"] = new JsonArray(AreaCatalog.Default.Provinces
            .Select(p => (JsonNode?)new JsonObject { ["code"] = p.Code, ["name"] = p.Name, ["communes"] = p.Communes.Count })
            .ToArray()),
        ["institutes"] = new JsonArray(TierRegistry.Institutes
            .Select(i => (JsonNode?)new JsonObject
            {
                ["id"] = i.Id,
                ["name"] = i.Name,
                ["shortName"] = i.ShortName,
                ["regionLabel"] = i.RegionLabel,
                ["provinces"] = i.Provinces.Count,
            })
            .ToArray()),
    };

    private static JsonArray Communes(string provinceCode)
    {
        var province = AreaCatalog.Default.FindProvince(provinceCode)
            ?? throw new BridgeException("tier.area", "Không có tỉnh, thành phố này trong danh mục.");
        return new JsonArray(province.Communes.Select(c => (JsonNode?)new JsonObject { ["code"] = c.Code, ["name"] = c.Name }).ToArray());
    }

    /// <summary>Tuyến đã lưu, đổi lỗi phiên thành lỗi cầu nối.</summary>
    public Tier? CurrentTier()
    {
        try
        {
            return ReadTier();
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
    }

    /// <summary>Tuyến đã lưu; chưa chọn hoặc giá trị hỏng thì null.</summary>
    internal Tier? ReadTier() => TierOf(session.Database.Settings.Get(TierSettingKey));

    private static Tier? TierOf(string? stored)
    {
        if (stored is null || JsonNode.Parse(stored) is not JsonObject o || o["id"]?.GetValue<string>() is not { } id)
        {
            return null;
        }

        var a = o["area"] as JsonObject;
        string? S(string name) => a?[name]?.GetValue<string>();
        var area = new TierArea(S("provinceCode"), S("provinceName"), S("communeCode"), S("communeName"), S("institute"));
        return TierRegistry.Tiers.ContainsKey(id) ? new Tier(id, area) : null;
    }

    /// <summary>Kiểm tra tuyến và địa bàn theo danh mục; tên lấy từ danh mục, không lấy từ giao diện.</summary>
    private JsonNode? SetTier(JsonNode? p)
    {
        var id = Required(p, "id");
        string? S(string name) => p?["area"]?[name]?.GetValue<string>();
        TierArea area;
        switch (id)
        {
            case TierIds.Commune:
            {
                var province = AreaCatalog.Default.FindProvince(S("provinceCode")) ?? throw MissingArea();
                var commune = AreaCatalog.Default.FindCommune(province.Code, S("communeCode")) ?? throw MissingArea();
                area = new TierArea(province.Code, province.Name, commune.Code, commune.Name);
                break;
            }

            case TierIds.Province:
            {
                var province = AreaCatalog.Default.FindProvince(S("provinceCode")) ?? throw MissingArea();
                area = new TierArea(province.Code, province.Name);
                break;
            }

            case TierIds.Institute:
            {
                var institute = TierRegistry.FindInstitute(S("institute")) ?? throw MissingArea();
                area = new TierArea(Institute: institute.Id);
                break;
            }

            case TierIds.Central:
                area = new TierArea();
                break;

            default:
                throw new BridgeException("invalid_params", "Tuyến không hợp lệ.");
        }

        var stored = new JsonObject
        {
            ["id"] = id,
            ["area"] = new JsonObject
            {
                ["provinceCode"] = area.ProvinceCode,
                ["provinceName"] = area.ProvinceName,
                ["communeCode"] = area.CommuneCode,
                ["communeName"] = area.CommuneName,
                ["institute"] = area.Institute,
            },
        };
        session.Database.Settings.Set(TierSettingKey, stored.ToJsonString(), time.GetUtcNow());
        return TierJson(new Tier(id, area));
    }

    private static BridgeException MissingArea() => new("tier.area", "Chưa chọn đủ địa bàn cho tuyến này.");

    private static JsonNode? TierJson(Tier? tier)
    {
        if (tier is null)
        {
            return null;
        }

        var meta = TierScope.Meta(tier, instituteBuild: false);
        var a = tier.Area;
        return new JsonObject
        {
            ["id"] = tier.Id,
            ["area"] = new JsonObject
            {
                ["provinceCode"] = a.ProvinceCode,
                ["provinceName"] = a.ProvinceName,
                ["communeCode"] = a.CommuneCode,
                ["communeName"] = a.CommuneName,
                ["institute"] = a.Institute,
            },
            ["label"] = meta.Label,
            ["shortLabel"] = meta.ShortLabel,
            ["areaLabel"] = meta.AreaLabel,
        };
    }

    private JsonObject List() => new()
    {
        ["datasets"] = new JsonArray(session.Database.Datasets.List().Select(d => (JsonNode?)DatasetJson(d)).ToArray()),
        ["storageBytes"] = StorageBytes(),
    };

    private JsonNode? Remove(long id)
    {
        var db = session.Database;
        var info = db.Datasets.List().FirstOrDefault(d => d.Id == id) ?? throw new BridgeException("data.missing", "Không có bộ dữ liệu này.");
        // Một hồ sơ có thể giữ tệp của nhiều xã; tuyến xã chỉ gỡ được tệp của xã đang chọn.
        if (info.Kind == DatasetKinds.Tt05Commune && CurrentTier() is { Id: Head.Engine.Tiers.TierIds.Commune } tier && AreaOf(info) != AreaCode(tier.Area))
            throw new BridgeException("data.forbidden", "Tệp này của xã khác. Chuyển sang xã đó để gỡ.");
        if (db.Datasets.Retire(id))
        {
            var detail = new JsonObject { ["kind"] = info.Kind, ["file"] = info.FileName };
            db.Audit.Append(AuditKinds.DatasetRemoved, detail.ToJsonString(), time.GetUtcNow());
        }

        return null;
    }

    /// <summary>Dung lượng CSDL mã hóa trên đĩa (kể cả tệp WAL).</summary>
    private long StorageBytes()
    {
        long total = 0;
        foreach (var suffix in new[] { "", "-wal", "-shm" })
        {
            var file = new FileInfo(Path.Combine(dataDirectory, HeadDatabase.FileName + suffix));
            if (file.Exists)
            {
                total += file.Length;
            }
        }

        return total;
    }

    private static JsonObject DatasetJson(DatasetInfo d)
    {
        var json = new JsonObject
        {
            ["id"] = d.Id,
            ["kind"] = d.Kind,
            ["fileName"] = d.FileName,
            ["fingerprint"] = d.Sha256.Length >= 8 ? $"{d.Sha256[..4]}·{d.Sha256[4..8]}" : d.Sha256,
            ["exportDate"] = d.ExportDate,
            ["importedAt"] = d.ImportedAt,
            ["rowCount"] = d.RowCount,
            ["active"] = d.Active,
        };

        if (d.Kind == DatasetKinds.HivInfo && d.ColumnMap is { } map)
        {
            json["columnRevision"] = DatasetStore.Hash(System.Text.Encoding.UTF8.GetBytes(map))[..16];
        }

        if (d.Kind is DatasetKinds.Tt05 or DatasetKinds.Tt05Commune && SummaryOf(d)?["periods"] is JsonArray periods)
        {
            var latest = periods.Select(n => Head.Engine.Tt05.Tt05Period.Parse(n?.GetValue<string>())).Max();
            if (latest is { } q) json["tt05Period"] = $"Quý {q.Quarter}/{q.Year}";
        }

        if (d.Kind == DatasetKinds.Tt05Commune && SummaryOf(d) is { } xa)
        {
            json["tt05Commune"] = xa["commune"]?.DeepClone();
            json["tt05Area"] = AreaOf(d);
            json["tt05Periods"] = xa["periods"]?.DeepClone();
            return json;
        }

        // Báo cáo năm TT05: các năm có trong tệp, biểu không đọc được.
        if (d.Kind == DatasetKinds.Tt05Annual)
        {
            json["tt05Years"] = SummaryOf(d)?["years"]?.DeepClone() ?? new JsonArray();
            return json;
        }

        // Tệp Sổ A6: khoảng ngày tử vong, xã/phường nơi cư trú.
        if (d.Kind == DatasetKinds.A6 && SummaryOf(d) is { } a6)
        {
            json["a6"] = new JsonObject
            {
                ["minDeathDate"] = a6["minDeathDate"]?.GetValue<string>() ?? "",
                ["maxDeathDate"] = a6["maxDeathDate"]?.GetValue<string>() ?? "",
                ["communes"] = a6["communes"]?.DeepClone() ?? new JsonArray(),
            };
            return json;
        }

        // Tệp HMED: cơ sở, tỉnh cũ, ngày khám mới nhất (danh sách tệp như màn Ghép nối của HEAD 1.0).
        if (SummaryOf(d) is { } summary)
        {
            json["hmed"] = new JsonObject
            {
                ["facilities"] = summary["facilities"]?.DeepClone() ?? new JsonArray(),
                ["provinces"] = summary["provinces"]?.DeepClone() ?? new JsonArray(),
                ["maxVisitDate"] = summary["maxVisitDate"]?.GetValue<string>() ?? "",
            };
        }

        return json;
    }

    private static string Required(JsonNode? p, string name) =>
        p?[name]?.GetValue<string>() ?? throw new BridgeException("invalid_params", $"Thiếu tham số {name}.");
}
