using System.Text;
using System.Text.Json;
using Head.Engine.Hmed;
using Head.Engine.Linkage;
using Head.Export.Linkage;
using Head.Export.Xlsx;
using static Head.Parity.Tests.LinkageParityTests;

namespace Head.Parity.Tests;

/// <summary>
/// So khớp bốn sổ đối soát của tab Ghép nối (bước G5) với tệp HEAD 1.0 ghi ra (<c>oracle/linkage-probes.cjs</c>, lệnh
/// <c>export</c> của bộ xử lý nền, SheetJS 0.18.5): cùng danh sách phần, cùng nội dung từng phần. Lượt tuyến xã (dùng Sổ A6)
/// xuất cả bốn sổ; lượt tuyến tỉnh (không dùng Sổ A6) xuất ba sổ đã bỏ trang, cột Sổ A6 và báo lỗi khi xuất sổ tử vong A6.
/// </summary>
public sealed class LinkExportParityTests
{
    private static LinkExportData Data(JsonElement run, Func<List<HmedPatient>, List<HmedPatient>>? edit = null)
    {
        var job = run.GetProperty("job");
        var includeA6 = job.GetProperty("includeA6").GetBoolean();
        var cutoff = job.GetProperty("cutoff").GetString()!;
        var a6 = includeA6
            ? A6Register.Merge([.. job.GetProperty("a6Files").EnumerateArray()
                .Select(f => A6Register.Parse(Head.Import.Xlsx.XlsxReader.ReadAll(File.ReadAllBytes(Path.Combine(DataDirectory, f.GetString()!))), CurrentYear))])
            : [];
        var hiv = Hiv.Value.Records;
        var original = Hmed.Value.Patients;
        var link = Link.Value;
        var deaths = DeathReconciler.Reconcile(hiv, original, a6, link, cutoff, Hmed.Value.MaxVisitDate, CurrentYear);
        var combined = CombinedSet.Build(hiv, original, link, cutoff, job.GetProperty("localProvince").GetString(), Hmed.Value.MaxVisitDate);
        IReadOnlyList<HmedPatient> patients = edit is null ? original : edit([.. original]);
        var sources = job.GetProperty("sources");
        return new LinkExportData(
            hiv,
            patients,
            a6,
            link,
            LinkCheck.Comparisons(hiv, patients, link, cutoff),
            combined,
            deaths,
            cutoff,
            sources.GetProperty("hiv").GetString()!,
            [.. sources.GetProperty("hmed").EnumerateArray().Select(x => x.GetString()!)],
            sources.TryGetProperty("a6", out var a6Names) ? [.. a6Names.EnumerateArray().Select(x => x.GetString()!)] : [],
            includeA6,
            "Bản ghi sau ghép HIV INFO – HMED");
    }

    [Fact]
    public void Export_workbooks_match_head10()
    {
        var compared = 0;
        foreach (var run in Root.GetProperty("runs").EnumerateArray())
        {
            if (!run.TryGetProperty("exports", out var exports))
            {
                continue;
            }

            var name = run.GetProperty("name").GetString()!;
            var data = Data(run);
            foreach (var kind in LinkExportKinds.All)
            {
                if (exports.TryGetProperty(kind, out var parts))
                {
                    var mine = XlsxWriter.Parts(LinkWorkbooks.Sheets(kind, data)).Select(p => (p.Path, Encoding.UTF8.GetBytes(p.Content))).ToList();
                    HmedExportParityTests.Compare($"{name} · {kind}", mine, parts);
                    compared++;
                }
            }

            if (exports.TryGetProperty("deathsError", out var error))
            {
                var ex = Assert.Throws<LinkExportException>(() => LinkWorkbooks.Sheets(LinkExportKinds.Deaths, data));
                Assert.Equal(error.GetString(), ex.Message);
            }
        }

        Assert.Equal(7, compared);
    }

    /// <summary>
    /// Lượt đầu với vài hồ sơ HMED sửa tay như <c>exportEdges</c> của oracle (hạn BHYT đúng ngày chốt, thẻ không có hạn, hạn không
    /// có thẻ, năm sinh khác HIV INFO hoặc trống, CCCD và CMND 9 số khác nhau); kết quả ghép, bộ dữ liệu chung, đối soát tử vong
    /// giữ nguyên.
    /// </summary>
    [Fact]
    public void Edited_records_export_like_head10()
    {
        var edges = Root.GetProperty("exportEdges");
        var run = Root.GetProperty("runs").EnumerateArray().First(r => r.GetProperty("name").GetString() == edges.GetProperty("run").GetString());
        var data = Data(run, patients =>
        {
            foreach (var e in edges.GetProperty("patches").EnumerateArray())
            {
                var i = e.GetProperty("hmedIdx").GetInt32();
                var p = patients[i] = patients[i].Copy();
                foreach (var f in e.GetProperty("patch").EnumerateObject())
                {
                    switch (f.Name)
                    {
                        case "bhyt": p.Bhyt = f.Value.GetString()!; break;
                        case "bhytExpiry": p.BhytExpiry = f.Value.GetString()!; break;
                        case "id": p.Id = f.Value.GetString()!; break;
                        case "cmnd": p.Cmnd = f.Value.GetString()!; break;
                        case "birthYear": p.BirthYear = f.Value.ValueKind == JsonValueKind.Null ? null : f.Value.GetInt32(); break;
                        default: throw new InvalidOperationException("Trường sửa tay chưa hỗ trợ: " + f.Name);
                    }
                }
            }

            return patients;
        });
        var exports = edges.GetProperty("exports");
        foreach (var kind in new[] { LinkExportKinds.Reconciliation, LinkExportKinds.Warnings })
        {
            var mine = XlsxWriter.Parts(LinkWorkbooks.Sheets(kind, data)).Select(p => (p.Path, Encoding.UTF8.GetBytes(p.Content))).ToList();
            HmedExportParityTests.Compare("sửa tay · " + kind, mine, exports.GetProperty(kind));
        }
    }

    [Fact]
    public void File_names_follow_head10()
    {
        var created = DateTimeOffset.Parse("2026-12-01T15:30:00+07:00", System.Globalization.CultureInfo.InvariantCulture).ToUnixTimeMilliseconds();
        Assert.Equal("HEAD_Danh_sach_doi_soat_2026-12-01.xlsx", LinkWorkbooks.FileName(LinkExportKinds.Reconciliation, created));
        Assert.Equal("HEAD_Ca_chua_khop_Canh_bao_2026-12-01.xlsx", LinkWorkbooks.FileName(LinkExportKinds.Warnings, created));
        Assert.Equal("HEAD_Bo_du_lieu_chung_2026-12-01.xlsx", LinkWorkbooks.FileName(LinkExportKinds.Combined, created));
        // 23:30 giờ UTC ngày 1 là ngày 2 ở Việt Nam.
        var late = DateTimeOffset.Parse("2026-12-01T23:30:00Z", System.Globalization.CultureInfo.InvariantCulture).ToUnixTimeMilliseconds();
        Assert.Equal("HEAD_Doi_soat_tu_vong_A6_2026-12-02.xlsx", LinkWorkbooks.FileName(LinkExportKinds.Deaths, late));
    }
}
