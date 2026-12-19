using Head.Engine.Classification;
using Head.Engine.Columns;
using Head.Engine.Filters;
using Head.Engine.Geo;
using Head.Engine.Intake;
using Head.Engine.Records;
using Head.Export.Reports;
using Head.Import;
using CellSpec = Head.Parity.Tests.ImportDateFormatTests.CellSpec;

namespace Head.Parity.Tests;

/// <summary>
/// Kiểm thử D07 (LECH-39): nhận diện cột nơi sàng lọc / tỉnh NLM / tỉnh XNSL / mã tỉnh XNSL &amp; XNKĐ trên mẫu query 76 cột
/// (71 cột chuẩn query + 5 cột bổ sung, không có cột "Cơ sở XN sàng lọc"), thứ tự ưu tiên chuẩn hóa tỉnh, và bộ lọc nâng cao.
/// </summary>
public sealed class Query76ScreeningTests
{
    private static readonly DateOnly ExcelEpoch = new(1899, 12, 30);
    [Fact]
    public void E05_Query76_MapsTreatmentAndViralLoadInWorkbook()
    {
        var random = new Random(20305);
        var province = AreaCatalog.Default.Provinces[random.Next(34)];
        var values = new Dictionary<string, string>
        {
            ["Tinh HT"] = province.Name, ["Xa HT"] = province.Communes[0].Name,
            ["Ngay XNKD"] = "10/03/2021", ["Ngày ARV đầu tiên"] = "15/03/2021",
            ["Trạng thái điều trị"] = "Đang điều trị", ["Ngày kết thúc điều trị"] = "20/11/2026",
            ["Ngay lam XN TLVR"] = "16/07/2026", ["Nong do virus"] = "50", ["KQXN TLVR"] = "< 200 bản sao/ml",
        };
        var row = Query76Headers.Select(h => CellSpec.Str(values.GetValueOrDefault(h, ""))).ToArray();
        var bytes = ImportDateFormatTests.BuildXlsx([], [0, 14], Query76Headers, [row]);
        var table = SpreadsheetImport.Read(bytes, "query-76.xlsx");
        Assert.Equal(76, table.Columns.Count);
        var intake = CaseIntake.Prepare(table, new IntakeOptions(new DateOnly(2026, 12, 18), 2026));
        Assert.Equal("Ngày ARV đầu tiên", intake.Map.Arv);
        Assert.Equal("Trạng thái điều trị", intake.Map.ArtStatus);
        Assert.Contains("Ngày kết thúc điều trị", intake.Map.ArvEnd);
        Assert.Equal("KQXN TLVR", intake.Map.Vl);
        Assert.Equal("Ngay lam XN TLVR", intake.Map.VlDate);
        var record = Assert.Single(intake.DedupedRecords);
        Assert.Equal(new DateOnly(2021, 3, 15), record.ArvDate);
        Assert.Equal("Đang điều trị", record.ArtStatus);
        Assert.Equal(new DateOnly(2026, 11, 20), record.ArvEndDate);
        Assert.Equal("< 200 bản sao/ml", record.Vl);
        Assert.Equal(new DateOnly(2026, 7, 16), record.VlDate);
        var link = Head.Engine.Linkage.HivLinkRecord.Map(intake.Columns, record.Raw, 2026);
        Assert.Equal(record.Vl, link.Vl);
        Assert.Equal("2026-07-16", link.VlDate);
    }

    [Fact]
    public void E05_ViralConcentrationIsALastResortHeader()
    {
        Assert.Equal("Nong do virus", ColumnMap.Detect(Query76Headers.Where(h => h != "KQXN TLVR").ToArray()).Vl);
        Assert.Equal("KQXN TLVR", ColumnMap.Detect(Query76Headers).Vl);
    }


    private static double Serial(DateOnly d) => d.DayNumber - ExcelEpoch.DayNumber;

    /// <summary>76 cột mẫu query HIV INFO: 71 cột từ <see cref="Query71ColumnTests"/> + 5 cột bổ sung (không có "Cơ sở XN sàng lọc").</summary>
    private static readonly string[] Query76Headers =
    [
        "IDQL", "Mã MPI", "Họ tên", "Gioi tinh", "Nam sinh", "Dan toc", "Số giấy tờ", "Số thẻ BHYT",
        "ID Tinh XNSL", "Tinh XNSL", "ID Tinh XNKĐ", "Tinh XNKĐ", "Tinh TT", "ID Tinh TT", "Xa TT", "ID Xa TT",
        "Hiện trạng cư trú thường trú", "Tinh TT 3c", "ID Tinh TT 3c", "Huyen TT 3c", "ID Huyen TT 3c",
        "Xa TT 3c", "ID Xa TT 3c", "Tinh HT", "ID Tinh HT", "Xa HT", "ID Xa HT", "Hiện trạng cư trú hiện tại",
        "Tinh HT 3c", "ID Tinh HT 3c", "Huyen HT 3c", "ID Huyen HT 3c", "Xa HT 3c", "ID Xa HT 3c",
        "Doi tuong", "Duong lay", "Ngay nhap lieu", "Ngay chuyen ra soat", "Ngay chuyen quan ly", "Ngay XNKD",
        "Noi lay mau", "Tỉnh NLM", "Huyện NLM", "Noi XNKĐ", "Ngay bao tu vong", "Ngay tu vong",
        "Đề nghị làm XNNM", "Đồng ý làm XNNM", "Ngay XNNM", "Ket qua nhiem moi bang sinh pham nhanh",
        "Ngay lam XN TLVR", "Nong do virus", "KQXN TLVR", "RITA", "Trạng thái điều trị", "Cơ sở điều trị",
        "Ngày ARV đầu tiên", "Ngày đăng ký", "Loại đăng ký", "Phác đồ điều trị", "Ngày kết thúc điều trị",
        "Trang Thai Ket noi DLDT", "Trang Thai NN", "Trạng thái xác minh", "Ca phụ",
        "Năm XNKĐ", "Tuổi theo ngày XNKĐ", "Nhóm tuổi theo ngày XNKĐ", "Tuổi theo ngày hiện tại",
        "Nhóm tuổi theo ngày hiện tại", "Trạng thái quản lý",
        "Nguyên nhân tử vong", "Ngày cập nhật", "Tình trạng AIDS", "Ngày chẩn đoán AIDS", "Nghi trùng",
    ];

    [Fact]
    public void Query76_DetectsScreeningAndFiveExtraColumns_WithoutEmittingNewFieldsInEntries()
    {
        Assert.Equal(76, Query76Headers.Length);
        Assert.DoesNotContain("Cơ sở XN sàng lọc", Query76Headers);

        var map = ColumnMap.Detect(Query76Headers);
        Assert.Equal("Noi lay mau", map.ScreeningFacility);
        Assert.Equal("Noi lay mau", map.BloodSite);
        Assert.Equal("Tỉnh NLM", map.ProvinceNlm);
        Assert.Equal("Huyện NLM", map.DistrictScreening);
        Assert.Equal("Tinh XNSL", map.ProvinceXnsl);
        Assert.Equal("ID Tinh XNSL", map.ProvinceXnslCode);
        Assert.Equal("Tinh XNKĐ", map.ProvinceDx);
        Assert.Equal("ID Tinh XNKĐ", map.ProvinceDxCode);
        Assert.Equal("Tỉnh NLM", map.ProvinceScreening);
        Assert.True(map.HasScreeningProvince);
        Assert.True(map.HasDiagnosisProvince);

        Assert.Equal("Nguyên nhân tử vong", map.DeathCause);
        Assert.Equal("Ngày cập nhật", map.UpdatedAt);
        Assert.Equal("Tình trạng AIDS", map.AidsStatus);
        Assert.Equal("Ngày chẩn đoán AIDS", map.AidsDate);
        Assert.Equal("Nghi trùng", map.SuspectedDuplicate);

        var entryKeys = map.Entries().Select(e => e.Key).ToHashSet(StringComparer.Ordinal);
        foreach (var hidden in new[] { "screeningFacility", "provinceNlm", "districtScreening", "provinceXnsl", "provinceXnslCode", "provinceDxCode" })
        {
            Assert.DoesNotContain(hidden, entryKeys);
        }

        // Khi có đồng thời "Cơ sở XN sàng lọc" và "Nơi lấy máu", ScreeningFacility ưu tiên cột riêng còn BloodSite giữ nguyên cho bảng 16.
        // Đồng thời "Nơi lấy máu" không bị nhận nhầm thành ProvinceNlm ("Tỉnh nơi lấy máu").
        var bothMap = ColumnMap.Detect(["Tỉnh HT", "Xã HT", "Nơi lấy máu", "Cơ sở XN sàng lọc", "Tinh XNSL"]);
        Assert.Equal("Cơ sở XN sàng lọc", bothMap.ScreeningFacility);
        Assert.Equal("Nơi lấy máu", bothMap.BloodSite);
        Assert.Equal("", bothMap.ProvinceNlm);
        Assert.Equal("Tinh XNSL", bothMap.ProvinceScreening);
        Assert.True(bothMap.HasScreeningProvince);
        Assert.False(bothMap.HasDiagnosisProvince);

        // "Nơi lấy máu" và "Sàng lọc" không đụng "Tỉnh nơi lấy máu" / "Tỉnh sàng lọc", trong khi tên đầy đủ vẫn nhận đúng.
        var bareMap = ColumnMap.Detect(["Tỉnh HT", "Xã HT", "Nơi lấy máu", "Sàng lọc"]);
        Assert.Equal("", bareMap.ProvinceNlm);
        Assert.Equal("", bareMap.ProvinceXnsl);
        Assert.False(bareMap.HasScreeningProvince);

        var fullMap = ColumnMap.Detect(["Tỉnh HT", "Xã HT", "Nơi lấy máu", "Tỉnh nơi lấy máu", "Sàng lọc", "Tỉnh sàng lọc"]);
        Assert.Equal("Tỉnh nơi lấy máu", fullMap.ProvinceNlm);
        Assert.Equal("Tỉnh sàng lọc", fullMap.ProvinceXnsl);
    }

    [Fact]
    public void Query76_NormalizesScreeningFallbackOrder_And_SupportsCaseFilterAndFilterSummary()
    {
        var rng = new Random(20261218);
        var hn = AreaCatalog.Default.FindProvince("01")!;
        var hcm = AreaCatalog.Default.FindProvince("79")!;
        var ct = AreaCatalog.Default.FindProvince("92")!;
        (string Prov, string ProvId, string Comm, string CommId)[] places =
        [
            (hn.Name, hn.Code, hn.Communes[0].Name, hn.Communes[0].Code),
            (hcm.Name, hcm.Code, hcm.Communes[0].Name, hcm.Communes[0].Code),
            (ct.Name, ct.Code, ct.Communes[0].Name, ct.Communes[0].Code),
        ];

        var scenarios = new (string NoiLayMau, string TinhNlm, string HuyenNlm, string TinhXnsl, string IdXnsl, string TinhXnkd, string IdXnkd)[]
        {
            // 1. Tỉnh NLM thắng Tinh XNSL và chuẩn hóa tên ngắn "Hà Nội" → "Thành phố Hà Nội".
            ("BV Đa khoa A", "Hà Nội", "Quận Hoàn Kiếm", hcm.Name, hcm.Code, hcm.Name, hcm.Code),
            // 2. Tỉnh NLM trống → lùi về Tinh XNSL ("TP. Hồ Chí Minh" → "Thành phố Hồ Chí Minh"); Tinh XNKĐ trống → lùi về ID Tinh XNKĐ ("79").
            ("TTYT B", "", "Không rõ", "TP. Hồ Chí Minh", "01", "", "79"),
            // 3. Tỉnh NLM và Tinh XNSL đều trống/không rõ → lùi về ID Tinh XNSL ("1" → "01" → "Thành phố Hà Nội").
            ("Không rõ", "Không rõ", "", "", "1", "", "79"),
            // 4. Mã tỉnh không có trong danh mục ("99") → "Mã 99"; nơi lấy máu trống → "Không rõ"; tỉnh XNKĐ trống → "Không xác định".
            ("", "", "", "", "99", "", ""),
            // 5. Cả 3 cột tỉnh sàng lọc trống → "Không xác định".
            ("Phòng khám C", "", "Huyện 1", "", "", ct.Name, ct.Code),
        };

        const int extraRows = 35;
        var totalRows = scenarios.Length + extraRows;
        var rows = new List<CellSpec[]>(totalRows);
        var baseDx = new DateOnly(2023, 1, 1);
        string[] facilities = ["BV Đa khoa A", "TTYT B", "Phòng khám C"];

        for (var i = 0; i < totalRows; i++)
        {
            var place = places[i % places.Length];
            var dxDate = baseDx.AddDays(rng.Next(0, 1000));
            (string NoiLayMau, string TinhNlm, string HuyenNlm, string TinhXnsl, string IdXnsl, string TinhXnkd, string IdXnkd) sc = i < scenarios.Length
                ? scenarios[i]
                : (
                    facilities[rng.Next(facilities.Length)],
                    places[rng.Next(places.Length)].Prov,
                    "Quận " + (1 + rng.Next(5)),
                    places[rng.Next(places.Length)].Prov,
                    places[rng.Next(places.Length)].ProvId,
                    places[rng.Next(places.Length)].Prov,
                    places[rng.Next(places.Length)].ProvId
                );

            static CellSpec DateOrEmpty(DateOnly? d) => d is { } v ? CellSpec.Num(Serial(v), style: 1) : CellSpec.Str("");

            CellSpec[] row =
            [
                CellSpec.Str($"IDQ76_{i + 1:0000}"),             // 1. IDQL
                CellSpec.Str($"MPI76_{i + 1:0000}"),             // 2. Mã MPI
                CellSpec.Str($"Bệnh nhân thử D07 {i + 1}"),      // 3. Họ tên
                CellSpec.Str(i % 2 == 0 ? "Nam" : "Nữ"),         // 4. Gioi tinh
                CellSpec.Num(1980 + (i % 25)),                   // 5. Nam sinh
                CellSpec.Str("Kinh"),                            // 6. Dan toc
                CellSpec.Str($"079080{(100000 + i):000000}"),    // 7. Số giấy tờ
                CellSpec.Str($"DN401{(1000000000 + i):0000000000}"), // 8. Số thẻ BHYT
                CellSpec.Str(sc.IdXnsl),                         // 9. ID Tinh XNSL
                CellSpec.Str(sc.TinhXnsl),                       // 10. Tinh XNSL
                CellSpec.Str(sc.IdXnkd),                         // 11. ID Tinh XNKĐ
                CellSpec.Str(sc.TinhXnkd),                       // 12. Tinh XNKĐ
                CellSpec.Str(place.Prov),                        // 13. Tinh TT
                CellSpec.Str(place.ProvId),                      // 14. ID Tinh TT
                CellSpec.Str(place.Comm),                        // 15. Xa TT
                CellSpec.Str(place.CommId),                      // 16. ID Xa TT
                CellSpec.Str("Có mặt tại địa phương"),           // 17. Hiện trạng cư trú thường trú
                CellSpec.Str(place.Prov),                        // 18. Tinh TT 3c
                CellSpec.Str(place.ProvId),                      // 19. ID Tinh TT 3c
                CellSpec.Str("Quận 1"),                          // 20. Huyen TT 3c
                CellSpec.Str("001"),                             // 21. ID Huyen TT 3c
                CellSpec.Str(place.Comm),                        // 22. Xa TT 3c
                CellSpec.Str(place.CommId),                      // 23. ID Xa TT 3c
                CellSpec.Str(place.Prov),                        // 24. Tinh HT
                CellSpec.Str(place.ProvId),                      // 25. ID Tinh HT
                CellSpec.Str(place.Comm),                        // 26. Xa HT
                CellSpec.Str(place.CommId),                      // 27. ID Xa HT
                CellSpec.Str("Có mặt tại địa phương"),           // 28. Hiện trạng cư trú hiện tại
                CellSpec.Str(place.Prov),                        // 29. Tinh HT 3c
                CellSpec.Str(place.ProvId),                      // 30. ID Tinh HT 3c
                CellSpec.Str("Quận 1"),                          // 31. Huyen HT 3c
                CellSpec.Str("001"),                             // 32. ID Huyen HT 3c
                CellSpec.Str(place.Comm),                        // 33. Xa HT 3c
                CellSpec.Str(place.CommId),                      // 34. ID Xa HT 3c
                CellSpec.Str("MSM"),                             // 35. Doi tuong
                CellSpec.Str("Tình dục đồng giới"),              // 36. Duong lay
                DateOrEmpty(dxDate.AddDays(1)),                  // 37. Ngay nhap lieu
                DateOrEmpty(dxDate.AddDays(2)),                  // 38. Ngay chuyen ra soat
                DateOrEmpty(dxDate.AddDays(3)),                  // 39. Ngay chuyen quan ly
                DateOrEmpty(dxDate),                             // 40. Ngay XNKD
                CellSpec.Str(sc.NoiLayMau),                      // 41. Noi lay mau
                CellSpec.Str(sc.TinhNlm),                        // 42. Tỉnh NLM
                CellSpec.Str(sc.HuyenNlm),                       // 43. Huyện NLM
                CellSpec.Str("CDC tỉnh"),                        // 44. Noi XNKĐ
                CellSpec.Str(""),                                // 45. Ngay bao tu vong
                CellSpec.Str(""),                                // 46. Ngay tu vong
                CellSpec.Str("Không"),                           // 47. Đề nghị làm XNNM
                CellSpec.Str("Không"),                           // 48. Đồng ý làm XNNM
                CellSpec.Str(""),                                // 49. Ngay XNNM
                CellSpec.Str(""),                                // 50. Ket qua nhiem moi bang sinh pham nhanh
                CellSpec.Str(""),                                // 51. Ngay lam XN TLVR
                CellSpec.Str(""),                                // 52. Nong do virus
                CellSpec.Str(""),                                // 53. KQXN TLVR
                CellSpec.Str(""),                                // 54. RITA
                CellSpec.Str("Đang được điều trị"),              // 55. Trạng thái điều trị
                CellSpec.Str("OPC Trung tâm"),                   // 56. Cơ sở điều trị
                DateOrEmpty(dxDate.AddDays(7)),                  // 57. Ngày ARV đầu tiên
                DateOrEmpty(dxDate.AddDays(7)),                  // 58. Ngày đăng ký
                CellSpec.Str("Mới"),                             // 59. Loại đăng ký
                CellSpec.Str("TLD"),                             // 60. Phác đồ điều trị
                CellSpec.Str(""),                                // 61. Ngày kết thúc điều trị
                CellSpec.Str("Đã kết nối"),                      // 62. Trang Thai Ket noi DLDT
                CellSpec.Str("Còn sống"),                        // 63. Trang Thai NN
                CellSpec.Str("Đã xác minh"),                     // 64. Trạng thái xác minh
                CellSpec.Str(""),                                // 65. Ca phụ
                CellSpec.Num(dxDate.Year),                       // 66. Năm XNKĐ
                CellSpec.Num(dxDate.Year - 1990),                // 67. Tuổi theo ngày XNKĐ
                CellSpec.Str("25-49"),                           // 68. Nhóm tuổi theo ngày XNKĐ
                CellSpec.Num(2026 - 1990),                       // 69. Tuổi theo ngày hiện tại
                CellSpec.Str("25-49"),                           // 70. Nhóm tuổi theo ngày hiện tại
                CellSpec.Str("Đang quản lý"),                    // 71. Trạng thái quản lý
                CellSpec.Str(""),                                // 72. Nguyên nhân tử vong
                DateOrEmpty(dxDate.AddDays(10)),                 // 73. Ngày cập nhật
                CellSpec.Str(i % 4 == 0 ? "AIDS" : "Không"),     // 74. Tình trạng AIDS
                i % 4 == 0 ? DateOrEmpty(dxDate) : CellSpec.Str(""), // 75. Ngày chẩn đoán AIDS
                CellSpec.Str(i == 0 ? "Có" : ""),                // 76. Nghi trùng
            ];
            Assert.Equal(76, row.Length);
            rows.Add(row);
        }

        var xlsx = ImportDateFormatTests.BuildXlsx([], [0, 14], Query76Headers, rows);
        var table = SpreadsheetImport.Read(xlsx, "hivinfo-query-76.xlsx");
        Assert.Equal(76, table.Columns.Count);
        var intake = CaseIntake.Prepare(table, new IntakeOptions(new DateOnly(2026, 12, 18), 2026));

        var r0 = intake.RawRecords[0];
        Assert.Equal("BV Đa khoa A", r0.ScreeningFacility);
        Assert.Equal("Quận Hoàn Kiếm", r0.ScreeningDistrict);
        Assert.Equal(hn.Name, r0.ScreeningProvince);
        Assert.Equal(hcm.Name, r0.DiagnosisProvince);

        var r1 = intake.RawRecords[1];
        Assert.Equal("TTYT B", r1.ScreeningFacility);
        Assert.Equal("", r1.ScreeningDistrict);
        Assert.Equal(hcm.Name, r1.ScreeningProvince);
        Assert.Equal(hcm.Name, r1.DiagnosisProvince);

        var r2 = intake.RawRecords[2];
        Assert.Equal(HivClassifier.Unknown, r2.ScreeningFacility);
        Assert.Equal("", r2.ScreeningDistrict);
        Assert.Equal(hn.Name, r2.ScreeningProvince);
        Assert.Equal(hcm.Name, r2.DiagnosisProvince);

        var r3 = intake.RawRecords[3];
        Assert.Equal(HivClassifier.Unknown, r3.ScreeningFacility);
        Assert.Equal("Mã 99", r3.ScreeningProvince);
        Assert.Equal(RecordNormalizer.UnknownPlace, r3.DiagnosisProvince);

        var r4 = intake.RawRecords[4];
        Assert.Equal("Phòng khám C", r4.ScreeningFacility);
        Assert.Equal("Huyện 1", r4.ScreeningDistrict);
        Assert.Equal(RecordNormalizer.UnknownPlace, r4.ScreeningProvince);
        Assert.Equal(ct.Name, r4.DiagnosisProvince);

        // Bộ lọc nâng cao gồm đủ 9 khóa khi includeScreening = true và giữ 7 khóa cũ khi includeScreening = false.
        var adv = FilterOptions.Advanced(intake.DedupedRecords, intake.RawRecords, intake.Map);
        Assert.True(adv[FilterKeys.ScreeningFacility].Available);
        Assert.Contains("BV Đa khoa A", adv[FilterKeys.ScreeningFacility].Values);
        Assert.Contains(HivClassifier.Unknown, adv[FilterKeys.ScreeningFacility].Values);

        var scrProvs = adv[FilterKeys.ScreeningProvince].Values;
        Assert.True(adv[FilterKeys.ScreeningProvince].Available);
        Assert.Contains("Mã 99", scrProvs);
        Assert.Equal(RecordNormalizer.UnknownPlace, scrProvs[^1]);

        var legacyOnly = FilterOptions.Advanced(intake.DedupedRecords, intake.RawRecords, intake.Map, includeScreening: false);
        Assert.False(legacyOnly.ContainsKey(FilterKeys.ScreeningFacility));
        Assert.False(legacyOnly.ContainsKey(FilterKeys.ScreeningProvince));

        // Lọc bằng CaseFilter theo screeningFacility và screeningProvince.
        var filteredByFacility = new FilteredRecords(
            intake.DedupedRecords,
            intake.RawRecords,
            intake.SecondaryRecords,
            new CaseFilter(new Dictionary<string, IReadOnlySet<string>>(StringComparer.Ordinal)
            {
                [FilterKeys.ScreeningFacility] = new HashSet<string>([HivClassifier.Unknown], StringComparer.Ordinal),
            }),
            new ReportPeriod(),
            intake.DefaultCutoff);
        Assert.Equal(2, filteredByFacility.Analysis.Count);
        Assert.All(filteredByFacility.Analysis, rec => Assert.Equal(HivClassifier.Unknown, rec.ScreeningFacility));

        var filteredByProvince = new FilteredRecords(
            intake.DedupedRecords,
            intake.RawRecords,
            intake.SecondaryRecords,
            new CaseFilter(new Dictionary<string, IReadOnlySet<string>>(StringComparer.Ordinal)
            {
                [FilterKeys.ScreeningProvince] = new HashSet<string>(["Mã 99"], StringComparer.Ordinal),
            }),
            new ReportPeriod(),
            intake.DefaultCutoff);
        Assert.Single(filteredByProvince.Analysis);
        Assert.Equal("Mã 99", filteredByProvince.Analysis[0].ScreeningProvince);

        // FilterSummary.Rows xuất đúng nhãn "Nơi sàng lọc" và "Tỉnh sàng lọc".
        var summaryChoices = new Dictionary<string, IReadOnlyList<FilterChoice>>(StringComparer.Ordinal)
        {
            [FilterKeys.ScreeningFacility] = [.. adv[FilterKeys.ScreeningFacility].Values.Select(v => new FilterChoice(v, v))],
            [FilterKeys.ScreeningProvince] = [.. adv[FilterKeys.ScreeningProvince].Values.Select(v => new FilterChoice(v, v))],
        };
        var summarySelection = new Dictionary<string, IReadOnlySet<string>>(StringComparer.Ordinal)
        {
            [FilterKeys.ScreeningFacility] = new HashSet<string>(["BV Đa khoa A"], StringComparer.Ordinal),
            [FilterKeys.ScreeningProvince] = new HashSet<string>([hn.Name], StringComparer.Ordinal),
        };
        Assert.Equal(
            [("Nơi sàng lọc", "BV Đa khoa A"), ("Tỉnh sàng lọc", hn.Name)],
            FilterSummary.Rows(summaryChoices, summarySelection));
    }
}
