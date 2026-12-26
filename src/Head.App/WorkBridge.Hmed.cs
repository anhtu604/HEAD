using System.Globalization;
using System.Text.Json;
using System.Text.Json.Nodes;
using Head.Data;
using Head.Domain.Tables;
using Head.Engine.Hmed;
using Head.Import;
using Head.Import.Xlsx;
using Head.Session;

namespace Head.App;

/// <summary>Tệp HMED đang dùng, để bỏ tệp trùng khi thêm tệp (tên + kích thước, hoặc nội dung).</summary>
internal sealed record HmedKnownFile(string Name, long Size, string Sha256);

/// <summary>Tệp không nạp: bị bỏ qua vì trùng, hoặc bị từ chối vì không đọc được.</summary>
internal sealed record HmedFileNote(string Name, string Reason);

/// <summary>
/// Các tệp HMED hoặc Sổ A6 đã đọc xong, chờ lưu (bước 2 của <c>data.import</c> với <c>kind: "hmed"</c> hoặc <c>"a6"</c>).
/// </summary>
internal sealed record HmedImportPlan(
    bool Replace, IReadOnlyList<DocumentSet> Accepted, IReadOnlyList<HmedFileNote> Skipped, IReadOnlyList<HmedFileNote> Rejected)
{
    /// <summary>Loại nguồn của các tệp.</summary>
    public string Kind { get; init; } = DatasetKinds.Hmed;
}

/// <summary>
/// Nạp HMED như màn Ghép nối của HEAD 1.0 (<c>linkage/ui.js</c>, việc <c>load</c>): chọn một hay nhiều tệp, chế độ thay
/// (<c>replace</c>: tệp mới thay mọi tệp cũ, nếu có tệp đọc được) hoặc thêm (<c>append</c>). Bỏ qua tệp trùng tên và kích
/// thước, hoặc trùng nội dung, với tệp đã nạp hay tệp trước đó trong lần chọn. Mỗi tệp đọc được lưu thành một bộ dữ liệu
/// đang dùng: kết quả <c>parseHmed</c> (thông tin tệp và từng bệnh nhân, JSON) thay cho dòng gốc.
/// </summary>
internal sealed partial class WorkBridge
{
    /// <summary>Nhóm tài liệu: thông tin tệp (một tài liệu) và bệnh nhân (theo thứ tự của <c>parseHmed</c>).</summary>
    internal const string HmedMetaSheet = "meta";
    internal const string HmedPatientSheet = "patients";

    /// <summary>Tệp HMED đang dùng (đọc trên luồng giao diện trước khi đọc tệp ở luồng nền).</summary>
    public IReadOnlyList<HmedKnownFile> HmedKnownFiles() => KnownFiles(DatasetKinds.Hmed);

    /// <summary>Tệp đang dùng của một nguồn nhiều tệp (HMED, Sổ A6), để bỏ tệp trùng khi thêm tệp.</summary>
    public IReadOnlyList<HmedKnownFile> KnownFiles(string kind)
    {
        try
        {
            // Tệp của xã khác vẫn nằm trong hồ sơ, không tính là đã nạp cho xã đang chọn.
            var area = kind == DatasetKinds.Tt05Commune && CurrentTier() is { } tier ? AreaCode(tier.Area) : null;
            return session.Database.Datasets.List(kind)
                .Where(d => d.Active && (area is null || AreaOf(d) == area))
                .Select(d => new HmedKnownFile(d.FileName, SummaryOf(d)?["size"]?.GetValue<long>() ?? -1, d.Sha256))
                .ToList();
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
    }

    /// <summary>Đọc các tệp đã chọn; không ghi gì. Tệp lỗi không làm hỏng cả lần nạp mà vào danh sách từ chối.</summary>
    public HmedImportPlan PrepareHmedImport(IReadOnlyList<string> paths, bool replace, IReadOnlyList<HmedKnownFile> known) =>
        PrepareFiles(
            paths,
            replace,
            known,
            "Tệp lớn hơn 300 MB, không phải tệp xuất từ HMED.",
            "Không đọc được tệp. Cần tệp .xlsx xuất từ HMED.",
            (workbook, name, year) =>
            {
                try
                {
                    var parsed = HmedParser.Parse(workbook, name, year);
                    return (size, hash, exportDate) => HmedDocuments(parsed, name, size, hash, exportDate);
                }
                catch (HmedParseException ex)
                {
                    throw new FileRejectedException(ex.Message);
                }
            }) with { Kind = DatasetKinds.Hmed };

    /// <summary>Tệp không nhận: lý do hiện cho người dùng.</summary>
    private sealed class FileRejectedException(string message) : Exception(message);

    /// <summary>
    /// Phần chung của nạp nhiều tệp: bỏ tệp trùng tên và kích thước hoặc trùng nội dung, đọc bảng tính, rồi
    /// <paramref name="parse"/> đọc nội dung (báo <see cref="FileRejectedException"/> khi tệp không đúng loại) và trả về hàm
    /// dựng tài liệu lưu theo kích thước, dấu vân, ngày xuất của tệp.
    /// </summary>
    private HmedImportPlan PrepareFiles(
        IReadOnlyList<string> paths,
        bool replace,
        IReadOnlyList<HmedKnownFile> known,
        string tooLarge,
        string unreadable,
        Func<RawWorkbook, string, int, Func<long, string, string?, DocumentSet>> parse)
    {
        var baseList = replace ? [] : known;
        var seenNameSize = new HashSet<string>(baseList.Select(k => k.Name + "\0" + k.Size), StringComparer.Ordinal);
        var seenHash = new HashSet<string>(baseList.Select(k => k.Sha256), StringComparer.Ordinal);
        var currentYear = (time.GetUtcNow() + VietnamOffset).Year;
        var accepted = new List<DocumentSet>();
        var skipped = new List<HmedFileNote>();
        var rejected = new List<HmedFileNote>();

        foreach (var path in paths)
        {
            var file = new FileInfo(path);
            var name = DatasetStore.FileNameOnly(file.Name);
            if (!file.Exists)
            {
                rejected.Add(new HmedFileNote(name, "Không tìm thấy tệp."));
                continue;
            }

            var size = file.Length;
            if (size > 0 && seenNameSize.Contains(name + "\0" + size))
            {
                skipped.Add(new HmedFileNote(name, "Trùng tên và kích thước với tệp đã nạp"));
                continue;
            }

            if (size > MaxFileBytes)
            {
                rejected.Add(new HmedFileNote(name, tooLarge));
                continue;
            }

            byte[] bytes;
            try
            {
                bytes = File.ReadAllBytes(file.FullName);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // Không đưa thông báo của hệ điều hành ra giao diện: có thể chứa đường dẫn.
                rejected.Add(new HmedFileNote(name, "Không đọc được nội dung tệp."));
                continue;
            }

            var hash = DatasetStore.Hash(bytes);
            if (seenHash.Contains(hash))
            {
                skipped.Add(new HmedFileNote(name, "Nội dung tệp trùng hệt tệp đã nạp"));
                continue;
            }

            Func<long, string, string?, DocumentSet> documents;
            try
            {
                documents = parse(SpreadsheetImport.ReadWorkbook(bytes), name, currentYear);
            }
            catch (FileRejectedException ex)
            {
                rejected.Add(new HmedFileNote(name, ex.Message));
                continue;
            }
            catch (SpreadsheetReadException ex) when (ex.Message.StartsWith("Tệp Excel 97-2003", StringComparison.Ordinal))
            {
                rejected.Add(new HmedFileNote(name, ex.Message));
                continue;
            }
            catch (Exception ex) when (ex is SpreadsheetReadException or InvalidDataException or IOException or FormatException
                or System.Xml.XmlException or ArgumentException)
            {
                rejected.Add(new HmedFileNote(name, unreadable));
                continue;
            }

            // Ngày xuất dữ liệu: ngày sửa tệp theo giờ Việt Nam, như tệp HIV INFO.
            var exportDate = DateOnly.FromDateTime((file.LastWriteTimeUtc + VietnamOffset).Date);
            accepted.Add(documents(size, hash, exportDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)));
            seenNameSize.Add(name + "\0" + size);
            seenHash.Add(hash);
        }

        return new HmedImportPlan(replace, accepted, skipped, rejected);
    }

    /// <summary>Kết quả đọc một tệp thành các tài liệu JSON để lưu (mã hóa song song theo bệnh nhân).</summary>
    internal static DocumentSet HmedDocuments(HmedParsedFile parsed, string name, long size, string sha256, string? exportDate)
    {
        var docs = new StoredDocument[parsed.Patients.Count + 1];
        docs[0] = new StoredDocument(HmedMetaSheet, JsonSerializer.Serialize(parsed.Meta, HmedJson.Default.HmedFileMeta));
        Parallel.For(0, parsed.Patients.Count, i =>
            docs[i + 1] = new StoredDocument(HmedPatientSheet, JsonSerializer.Serialize(parsed.Patients[i], HmedJson.Default.HmedPatient)));
        var summary = new JsonObject
        {
            ["size"] = size,
            ["patientCount"] = parsed.Patients.Count,
            ["facilities"] = Strings(parsed.Meta.Facilities),
            ["provinces"] = Strings(parsed.Meta.Provinces),
            ["maxVisitDate"] = parsed.Meta.MaxVisitDate,
            ["sheetsFound"] = Strings(parsed.Meta.SheetsFound),
        };
        return new DocumentSet(name, sha256, exportDate, parsed.Patients.Count, summary.ToJsonString(), docs);
    }

    /// <summary>Lưu các tệp đã đọc. Chế độ thay mà không có tệp nào đọc được thì giữ nguyên các tệp cũ, như HEAD 1.0.</summary>
    public JsonObject CommitHmedImport(HmedImportPlan plan)
    {
        try
        {
            var db = session.Database;
            var now = time.GetUtcNow();
            var saved = new JsonArray();
            if (plan.Accepted.Count > 0)
            {
                var only = OwnFiles(plan.Kind);
                var retired = plan.Replace ? db.Datasets.List(plan.Kind).Where(d => d.Active && only?.Contains(d.Id) != false).ToList() : [];
                var ids = db.Datasets.SaveDocuments(plan.Kind, plan.Accepted, plan.Replace, now, only);
                foreach (var old in retired)
                {
                    db.Audit.Append(AuditKinds.DatasetRemoved, new JsonObject { ["kind"] = old.Kind, ["file"] = old.FileName }.ToJsonString(), now);
                }

                var infos = db.Datasets.List(plan.Kind);
                for (var i = 0; i < ids.Count; i++)
                {
                    var set = plan.Accepted[i];
                    var detail = new JsonObject { ["kind"] = plan.Kind, ["file"] = set.FileName, ["rows"] = set.RowCount };
                    db.Audit.Append(AuditKinds.DatasetImported, detail.ToJsonString(), now);
                    saved.Add(DatasetJson(infos.First(d => d.Id == ids[i])));
                }
            }

            return new JsonObject
            {
                ["accepted"] = saved,
                ["skipped"] = Notes(plan.Skipped),
                ["rejected"] = Notes(plan.Rejected),
            };
        }
        catch (SessionException ex)
        {
            throw new BridgeException(ex.Code, ex.Message);
        }
    }

    /// <summary>
    /// Các tệp HMED đang dùng, theo thứ tự nạp (thứ tự này quyết định kết quả <c>mergeHmed</c>, như danh sách tệp của HEAD 1.0).
    /// </summary>
    internal IReadOnlyList<HmedSource> LoadHmedSources()
    {
        var db = session.Database;
        var sources = new List<HmedSource>();
        foreach (var info in db.Datasets.List(DatasetKinds.Hmed).Where(d => d.Active).OrderBy(d => d.Id))
        {
            sources.Add(HmedSourceOf(info.FileName, db.Datasets.LoadDocuments(info.Id)));
        }

        return sources;
    }

    /// <summary>Kết quả <c>parseHmed</c> của một tệp đã lưu (nhóm <c>meta</c> và <c>patients</c>), dùng cho <c>mergeHmed</c>.</summary>
    internal static HmedSource HmedSourceOf(string fileName, IReadOnlyList<StoredDocument> docs)
    {
        var meta = docs.FirstOrDefault(d => d.Sheet == HmedMetaSheet) is { } m
            ? JsonSerializer.Deserialize(m.Json, HmedJson.Default.HmedFileMeta) ?? new HmedFileMeta()
            : new HmedFileMeta();
        var rows = docs.Where(d => d.Sheet == HmedPatientSheet).ToList();
        var patients = new HmedPatient[rows.Count];
        Parallel.For(0, rows.Count, i => patients[i] = JsonSerializer.Deserialize(rows[i].Json, HmedJson.Default.HmedPatient)!);
        return new HmedSource(new HmedParsedFile { Patients = [.. patients], Meta = meta }, fileName);
    }

    /// <summary><c>data.removeAll</c>: gỡ mọi tệp đang dùng của một loại nguồn (nút "Gỡ tất cả" của HMED).</summary>
    private JsonNode? RemoveAll(string kind)
    {
        var db = session.Database;
        var now = time.GetUtcNow();
        // Màn hình chỉ biết một loại Thông tư 05; ở tuyến xã đó là tệp của xã đang chọn.
        if (kind == DatasetKinds.Tt05 && CurrentTier()?.Id == Head.Engine.Tiers.TierIds.Commune) kind = DatasetKinds.Tt05Commune;
        foreach (var info in db.Datasets.RetireKind(kind, OwnFiles(kind)))
        {
            db.Audit.Append(AuditKinds.DatasetRemoved, new JsonObject { ["kind"] = info.Kind, ["file"] = info.FileName }.ToJsonString(), now);
        }

        return null;
    }

    /// <summary>Tệp của xã đang chọn; tệp của xã khác trong cùng hồ sơ không được gỡ hay thay. Loại nguồn khác thì null, là tất cả.</summary>
    private HashSet<long>? OwnFiles(string kind)
    {
        if (kind != DatasetKinds.Tt05Commune) return null;
        var area = CurrentTier() is { Id: Head.Engine.Tiers.TierIds.Commune } tier ? AreaCode(tier.Area) : null;
        return session.Database.Datasets.List(kind).Where(d => d.Active && AreaOf(d) == area).Select(d => d.Id).ToHashSet();
    }

    /// <summary>Loại nguồn của một bộ dữ liệu (để biết có cần bỏ phân tích HIV INFO đang giữ không); không có thì null.</summary>
    public string? KindOf(long id)
    {
        try
        {
            return session.Database.Datasets.List().FirstOrDefault(d => d.Id == id)?.Kind;
        }
        catch (SessionException)
        {
            return null;
        }
    }

    /// <summary>Thông tin tệp HMED, Sổ A6, TT05, báo cáo năm TT05 lưu ở cột <c>column_map</c>; bộ khác hoặc giá trị hỏng thì null.</summary>
    private static JsonObject? SummaryOf(DatasetInfo d)
    {
        if (d.Kind is not (DatasetKinds.Hmed or DatasetKinds.A6 or DatasetKinds.Tt05 or DatasetKinds.Tt05Commune or DatasetKinds.Tt05Annual) || d.ColumnMap is null)
        {
            return null;
        }

        try
        {
            return JsonNode.Parse(d.ColumnMap) as JsonObject;
        }
        catch (JsonException)
        {
            return null;
        }
    }

    /// <summary>Mã địa bàn của một tệp TT05 tuyến xã.</summary>
    internal static string? AreaOf(DatasetInfo d) => SummaryOf(d)?["area"]?.GetValue<string>();

    /// <summary>Tệp TT05 có quý này không.</summary>
    internal static bool HasPeriod(DatasetInfo d, string label) =>
        SummaryOf(d)?["periods"] is JsonArray periods && periods.Any(p => p?.GetValue<string>() == label);

    private static JsonArray Strings(IEnumerable<string> values) => new(values.Select(v => (JsonNode?)v).ToArray());

    private static JsonArray Notes(IEnumerable<HmedFileNote> notes) =>
        new(notes.Select(n => (JsonNode?)new JsonObject { ["name"] = n.Name, ["reason"] = n.Reason }).ToArray());
}
