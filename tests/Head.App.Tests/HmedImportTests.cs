using System.Text.Json;
using System.Text.Json.Nodes;
using Head.App;
using Head.Data;
using Head.Engine.Hmed;
using Head.Import;
using Head.Security;
using Head.Session;
using Microsoft.Data.Sqlite;

namespace Head.App.Tests;

/// <summary>
/// Nạp HMED qua <c>data.import</c> (bước H2): thay và thêm tệp, bỏ tệp trùng, từ chối tệp lỗi, gỡ một tệp hoặc tất cả, đọc lại
/// từ CSDL mã hóa cho đúng kết quả gộp như khi đọc thẳng tệp. Dùng các tệp HMED giả của <c>oracle/make-synth-hmed.cjs</c>
/// (CI sinh ở bước oracle HMED; chạy tại máy: <c>node oracle/hmed-probes.cjs</c>).
/// </summary>
public sealed class HmedImportTests : IDisposable
{
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private static readonly DateTimeOffset Now = new(2026, 12, 13, 2, 0, 0, TimeSpan.Zero);
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-hmed-");
    private readonly SessionManager session;
    private readonly WorkBridge work;

    public HmedImportTests()
    {
        session = new SessionManager(dir.FullName, "2.0.0-test", kdf: Fast);
        session.CreateAccount("Cán bộ thử", "mat-khau-thu-nghiem-1", withRecovery: false);
        work = new WorkBridge(session, dir.FullName, new FixedClock(Now));
    }

    public void Dispose()
    {
        session.Dispose();
        SqliteConnection.ClearAllPools();
        dir.Delete(recursive: true);
    }

    private sealed class FixedClock(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private static string Source(string name)
    {
        for (var d = new DirectoryInfo(AppContext.BaseDirectory); d is not null; d = d.Parent)
        {
            if (File.Exists(Path.Combine(d.FullName, "Head.slnx")))
            {
                var path = Path.Combine(d.FullName, "oracle", "out", "hmed", name);
                return File.Exists(path)
                    ? path
                    : throw new InvalidOperationException($"Thiếu {path}. Chạy 'node oracle/hmed-probes.cjs' ở thư mục gốc repo trước.");
            }
        }

        throw new InvalidOperationException("Không tìm thấy thư mục gốc repo.");
    }

    /// <summary>Chép tệp giả vào thư mục tạm (có thể đổi tên), ngày sửa tệp cố định.</summary>
    private string Copy(string name, string? asName = null)
    {
        var path = Path.Combine(dir.FullName, asName ?? name);
        File.Copy(Source(name), path, overwrite: true);
        File.SetLastWriteTimeUtc(path, new DateTime(2026, 11, 28, 3, 0, 0, DateTimeKind.Utc));
        return path;
    }

    private JsonObject Import(bool replace, params string[] paths)
    {
        work.EnsureCanImport(DatasetKinds.Hmed);
        var plan = work.PrepareHmedImport(paths, replace, work.HmedKnownFiles());
        return work.CommitHmedImport(plan);
    }

    private static string[] Names(JsonNode? list, string field = "name") =>
        list!.AsArray().Select(n => n![field]!.GetValue<string>()).ToArray();

    private List<DatasetInfo> Active() => session.Database.Datasets.List(DatasetKinds.Hmed).Where(d => d.Active).OrderBy(d => d.Id).ToList();

    [Fact]
    public void Replace_and_append_keep_one_dataset_per_file_and_skip_duplicates()
    {
        var bd = Copy("HMED_BinhDuong_T11.xlsx");
        var hcm = Copy("HMED_HoChiMinh_T11.xlsx");
        var first = Import(replace: true, bd, hcm);
        Assert.Equal(["HMED_BinhDuong_T11.xlsx", "HMED_HoChiMinh_T11.xlsx"], Names(first["accepted"], "fileName"));
        Assert.Empty(first["skipped"]!.AsArray());
        Assert.Empty(first["rejected"]!.AsArray());
        var saved = first["accepted"]![0]!;
        Assert.Equal("2026-11-28", saved["exportDate"]!.GetValue<string>());
        Assert.True(saved["active"]!.GetValue<bool>());
        Assert.NotEmpty(saved["hmed"]!["facilities"]!.AsArray());
        Assert.Matches(@"^\d{4}-\d{2}-\d{2}$", saved["hmed"]!["maxVisitDate"]!.GetValue<string>());

        // Thêm: tệp trùng tên và kích thước, tệp trùng nội dung (đổi tên), trùng ngay trong lần chọn, tệp lỗi, tệp mới.
        var again = Copy("HMED_BinhDuong_T11.xlsx", "ban_sao_BinhDuong.xlsx");
        var dn = Copy("HMED_DongNai_T11.xlsx");
        var broken = Copy("Loi_thieu_cot_ma_benh_an.xlsx");
        var second = Import(replace: false, hcm, again, dn, broken, dn);
        Assert.Equal(["HMED_DongNai_T11.xlsx"], Names(second["accepted"], "fileName"));
        Assert.Equal(["HMED_HoChiMinh_T11.xlsx", "ban_sao_BinhDuong.xlsx", "HMED_DongNai_T11.xlsx"], Names(second["skipped"]));
        Assert.Equal(
            ["Trùng tên và kích thước với tệp đã nạp", "Nội dung tệp trùng hệt tệp đã nạp", "Trùng tên và kích thước với tệp đã nạp"],
            Names(second["skipped"], "reason"));
        Assert.Equal("Sheet THONG_TIN_BENH_NHAN_ thiếu cột bắt buộc: Mã bệnh án / Mã OPC.", second["rejected"]![0]!["reason"]!.GetValue<string>());
        Assert.Equal(3, Active().Count);

        // Thay mà mọi tệp đều lỗi: giữ nguyên các tệp cũ, như HEAD 1.0.
        var noSheet = Copy("Loi_thieu_sheet_benh_nhan.xlsx");
        var text = Path.Combine(dir.FullName, "khong_phai_excel.xlsx");
        File.WriteAllText(text, "Mã UUID,Họ tên\nx,y");
        var failed = Import(replace: true, noSheet, text);
        Assert.Empty(failed["accepted"]!.AsArray());
        Assert.Equal(
            ["HMED thiếu sheet bắt buộc THONG_TIN_BENH_NHAN_.", "Không đọc được tệp. Cần tệp .xlsx xuất từ HMED."],
            Names(failed["rejected"], "reason"));
        Assert.Equal(3, Active().Count);

        // Thay bằng một tệp: các tệp cũ thôi dùng, dòng của chúng bị xóa, thông tin tệp còn trong lịch sử.
        var la = Copy("HMED_LongAn_T09.xlsx");
        Import(replace: true, la);
        Assert.Equal(["HMED_LongAn_T09.xlsx"], Active().Select(d => d.FileName));
        var retired = session.Database.Datasets.List(DatasetKinds.Hmed).Where(d => !d.Active).ToList();
        Assert.Equal(3, retired.Count);
        Assert.All(retired, d => Assert.Empty(session.Database.Datasets.LoadDocuments(d.Id)));

        // Gỡ tất cả.
        Assert.Null(work.Invoke("data.removeAll", new JsonObject { ["kind"] = DatasetKinds.Hmed }));
        Assert.Empty(Active());

        var audit = session.Database.Audit.Recent();
        Assert.Equal(4, audit.Count(a => a.Kind == AuditKinds.DatasetImported));
        Assert.Equal(4, audit.Count(a => a.Kind == AuditKinds.DatasetRemoved));
        Assert.All(audit, a => Assert.DoesNotContain("uuid", a.Detail ?? "", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void Stored_files_merge_exactly_like_files_read_directly()
    {
        string[] names = ["HMED_DongNai_T11.xlsx", "HMED_BinhDuong_T11.xlsx", "HMED_HoChiMinh_T11.xlsx", "HMED_LongAn_T09.xlsx", "HMED_HoChiMinh_T11_ban2.xlsx"];
        var paths = names.Select(n => Copy(n)).ToArray();
        Import(replace: true, paths[0], paths[1]);
        Import(replace: false, paths[2..]);

        var loaded = work.LoadHmedSources();
        Assert.Equal(names, loaded.Select(s => s.FileName));
        var direct = names
            .Select(n => new HmedSource(HmedParser.Parse(SpreadsheetImport.ReadWorkbook(File.ReadAllBytes(Source(n))), n, 2026), n))
            .ToList();
        for (var i = 0; i < names.Length; i++)
        {
            Assert.Equal(Json(direct[i].Parsed), Json(loaded[i].Parsed));
        }

        var a = HmedMerge.Merge(direct, 2026);
        var b = HmedMerge.Merge(loaded, 2026);
        Assert.Equal(JsonSerializer.Serialize(a, HmedJson.Default.HmedMerged), JsonSerializer.Serialize(b, HmedJson.Default.HmedMerged));
        Assert.Equal(
            HmedMerge.Summary(a.Meta, a.Patients.Count, direct.Count),
            HmedMerge.Summary(b.Meta, b.Patients.Count, loaded.Count));

        // Gỡ một tệp: các tệp còn lại vẫn đọc lại được, theo đúng thứ tự nạp.
        var hcm = Active().First(d => d.FileName == "HMED_HoChiMinh_T11.xlsx");
        Assert.Equal(DatasetKinds.Hmed, work.KindOf(hcm.Id));
        work.Invoke("data.remove", new JsonObject { ["id"] = hcm.Id });
        Assert.Equal(names.Where(n => n != "HMED_HoChiMinh_T11.xlsx"), work.LoadHmedSources().Select(s => s.FileName));
    }

    [Fact]
    public void Stored_documents_hold_no_workbook_rows_only_parse_results()
    {
        Import(replace: true, Copy("HMED_DongNai_T11.xlsx"));
        var info = Active().Single();
        var docs = session.Database.Datasets.LoadDocuments(info.Id);
        Assert.Equal(info.RowCount + 1, docs.Count);
        Assert.Equal("meta", docs[0].Sheet);
        Assert.All(docs.Skip(1), d => Assert.Equal("patients", d.Sheet));
        Assert.Contains("\"facilities\"", docs[0].Json, StringComparison.Ordinal);

        // Thông tin tệp ở column_map không có định danh: chỉ kích thước, số bệnh nhân, cơ sở, tỉnh, ngày, sheet.
        var summary = JsonNode.Parse(info.ColumnMap!)!.AsObject();
        Assert.Equal(["size", "patientCount", "facilities", "provinces", "maxVisitDate", "sheetsFound"], summary.Select(kv => kv.Key));
    }

    private static string Json(HmedParsedFile parsed) => JsonSerializer.Serialize(parsed, HmedJson.Default.HmedParsedFile);
}
