// Dữ liệu giả cho đo D01 và D02 (2.0.3): bảng HIV INFO theo mẫu query 71 cột và bệnh nhân HMED nhiều tỉnh, sinh hoàn toàn
// bằng mã với hạt giống cố định. Họ tên, số giấy tờ, mã ca đều hư cấu. Không chạy trên dữ liệu thật.
using System.Globalization;
using Head.Domain.Tables;
using Head.Engine.Hmed;

internal static class Synth71
{
    /// <summary>Đúng thứ tự và tên 71 cột của mẫu query HIV INFO (như tests/Head.Parity.Tests/Query71ColumnTests.cs).</summary>
    public static readonly string[] Headers =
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
    ];

    /// <summary>Tám tỉnh (tên và mã theo danh mục hành chính công khai) để có dữ liệu nhiều tỉnh ở tuyến Trung ương.</summary>
    public static readonly (string Name, string Code, string[] Communes)[] Provinces =
    [
        ("Thành phố Hà Nội", "01", ["Phường Ba Đình", "Phường Hoàn Kiếm", "Phường Đống Đa"]),
        ("Thành phố Hồ Chí Minh", "79", ["Phường Sài Gòn", "Phường Bến Thành", "Phường Tân Định"]),
        ("Thành phố Hải Phòng", "31", ["Phường Hồng Bàng", "Phường Lê Chân"]),
        ("Thành phố Cần Thơ", "92", ["Phường Ninh Kiều", "Phường Cái Khế"]),
        ("Tỉnh Đồng Nai", "75", ["Phường Trấn Biên", "Phường Biên Hòa"]),
        ("Tỉnh Nghệ An", "40", ["Phường Trường Vinh", "Phường Thành Vinh"]),
        ("Tỉnh An Giang", "91", ["Phường Long Xuyên", "Phường Châu Đốc"]),
        ("Tỉnh Điện Biên", "11", ["Phường Điện Biên Phủ", "Phường Mường Lay"]),
    ];

    private static readonly string[] Family = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương", "Lý"];
    private static readonly string[] Middle = ["Văn", "Thị", "Hữu", "Minh", "Thanh", "Ngọc", "Quốc", "Kim", "Đức", "Thu", "Hồng", "Gia"];
    private static readonly string[] Given = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Khánh", "Lâm", "Mai", "Nam", "Phúc", "Quân", "Sơn", "Tâm", "Uyên", "Việt", "Yến", "Hải", "Long", "Trang"];
    private static readonly string[] Risks = ["MSM", "NCMT", "Vợ/chồng/bạn tình người nhiễm HIV", "Phụ nữ mang thai", "Bệnh nhân lao", "Đối tượng khác"];
    private static readonly string[] Routes = ["Tình dục đồng giới", "Tình dục khác giới", "Đường máu", "Mẹ truyền sang con"];
    private static readonly string[] Residences = ["Đang điều trị tại địa phương", "Có mặt tại địa phương", "Chuyển đi tỉnh khác", "Không rõ"];
    private static readonly string[] ArtStatuses = ["Đang được điều trị", "Đang được điều trị", "Đang được điều trị", "Bỏ trị", "Chưa điều trị", "Bệnh nhân chuyển đi", "Mất dấu"];

    /// <summary>Một người giả: đủ trường để dựng dòng HIV INFO và bệnh nhân HMED cùng định danh.</summary>
    public sealed record Person(
        int Index, string Name, string Sex, int BirthYear, string Cccd, string Bhyt, int Province, int Commune, DateOnly Dx, DateOnly? Arv, bool Dead);

    public static List<Person> People(int count, int seed)
    {
        var rnd = new Random(seed);
        var list = new List<Person>(count);
        var baseDx = new DateOnly(2005, 1, 1);
        for (var i = 0; i < count; i++)
        {
            var sex = rnd.Next(10) < 7 ? "Nam" : "Nữ";
            var birth = rnd.Next(1955, 2008);
            var province = rnd.Next(Provinces.Length);
            var commune = rnd.Next(Provinces[province].Communes.Length);
            var dx = baseDx.AddDays(rnd.Next(0, 7600));
            var dead = rnd.Next(100) < 12;
            var arv = !dead || rnd.Next(2) == 0 ? dx.AddDays(rnd.Next(0, 120)) : (DateOnly?)null;
            var name = $"{Family[rnd.Next(Family.Length)]} {(sex == "Nữ" && rnd.Next(10) < 6 ? "Thị" : Middle[rnd.Next(Middle.Length)])} {Given[rnd.Next(Given.Length)]}";
            var cccd = rnd.Next(10) < 7 ? "0" + Provinces[province].Code + (sex == "Nam" ? "0" : "1") + (birth % 100).ToString("D2", CultureInfo.InvariantCulture) + rnd.Next(0, 1_000_000).ToString("D6", CultureInfo.InvariantCulture) : "";
            var bhyt = rnd.Next(10) < 5 ? "DN4" + Provinces[province].Code + rnd.Next(0, 1_000_000_000).ToString("D10", CultureInfo.InvariantCulture) : "";
            list.Add(new Person(i, name, sex, birth, cccd, bhyt, province, commune, dx, arv, dead));
        }

        return list;
    }

    private static string D(DateOnly? d) => d is { } v ? v.ToString("dd/MM/yyyy", CultureInfo.InvariantCulture) : "";

    /// <summary>Bảng HIV INFO 71 cột, một dòng một người (ô ngày dạng chữ dd/mm/yyyy, như ô đã đọc từ tệp).</summary>
    public static ImportedTable HivTable(IReadOnlyList<Person> people, int seed)
    {
        var rnd = new Random(seed + 1);
        var rows = new ImportedRow[people.Count];
        for (var i = 0; i < people.Count; i++)
        {
            var p = people[i];
            var (prov, code, communes) = Provinces[p.Province];
            var comm = communes[p.Commune];
            var commId = (10000 + (p.Province * 100) + p.Commune).ToString(CultureInfo.InvariantCulture);
            var perm = Provinces[(p.Province + (rnd.Next(10) == 0 ? 1 : 0)) % Provinces.Length];
            var status = p.Dead ? "Tử vong" : ArtStatuses[i % ArtStatuses.Length];
            var hasArv = p.Arv is not null && status != "Chưa điều trị";
            var death = p.Dead ? p.Dx.AddDays(rnd.Next(30, 2000)) : (DateOnly?)null;
            var vl = hasArv && i % 2 == 0 ? p.Arv!.Value.AddDays(180) : (DateOnly?)null;
            var xnnm = i % 5 == 0;
            string?[] v =
            [
                $"IDQL{i + 1:D7}", $"MPI{i + 1:D7}", p.Name, p.Sex, p.BirthYear.ToString(CultureInfo.InvariantCulture), i % 7 == 0 ? "Tày" : "Kinh",
                p.Cccd, p.Bhyt,
                code, prov, code, prov, perm.Name, perm.Code, perm.Communes[0], commId,
                Residences[(i + 1) % Residences.Length], perm.Name, perm.Code, "Huyện cũ", "001", perm.Communes[0], commId,
                prov, code, comm, commId, Residences[i % Residences.Length], prov, code, "Huyện cũ", "001", comm, commId,
                Risks[i % Risks.Length], Routes[i % Routes.Length],
                D(p.Dx.AddDays(3)), D(p.Dx.AddDays(5)), D(p.Dx.AddDays(20)), D(p.Dx),
                "BV Đa khoa tỉnh", prov, "Huyện cũ", "CDC tỉnh", D(death?.AddDays(5)), D(death),
                xnnm ? "Có" : "Không", xnnm ? "Có" : "Không", D(xnnm ? p.Dx.AddDays(2) : null), xnnm ? (i % 10 == 0 ? "Nhiễm mới" : "Nhiễm lâu") : "",
                D(vl), vl is null ? "" : "50", vl is null ? "" : "< 200 bản sao/ml", xnnm ? "Nhiễm lâu" : "",
                status, hasArv ? "OPC Trung tâm" : "", D(hasArv ? p.Arv : null), D(hasArv ? p.Arv!.Value.AddDays(2) : null), hasArv ? "Mới" : "",
                hasArv ? "TLD" : "", "", hasArv ? "Đã kết nối" : "Chưa kết nối", p.Dead ? "Tử vong" : "Còn sống", "Đã xác minh", "",
                p.Dx.Year.ToString(CultureInfo.InvariantCulture), (p.Dx.Year - p.BirthYear).ToString(CultureInfo.InvariantCulture), "25-49",
                (2026 - p.BirthYear).ToString(CultureInfo.InvariantCulture), "25-49", "Đang quản lý",
            ];
            rows[i] = new ImportedRow(v, null);
        }

        return new ImportedTable("DATA", Headers, rows);
    }

    /// <summary>
    /// Bệnh nhân HMED nhiều tỉnh: <paramref name="count"/> người, phần lớn lấy định danh từ <paramref name="people"/> (ghép được
    /// ở các tầng CCCD, ngày XNKĐ, BHYT, địa chỉ), phần còn lại là người chỉ có ở HMED. Chia theo tỉnh điều trị thành từng tệp.
    /// </summary>
    public static List<HmedParsedFile> HmedFiles(IReadOnlyList<Person> people, int count, int seed)
    {
        var rnd = new Random(seed + 2);
        var byProvince = new List<HmedPatient>[Provinces.Length];
        for (var k = 0; k < byProvince.Length; k++)
        {
            byProvince[k] = [];
        }

        var maxVisit = new DateOnly(2026, 11, 30);
        for (var i = 0; i < count; i++)
        {
            var linked = rnd.Next(100) < 85;
            var p = linked ? people[rnd.Next(people.Count)] : people[rnd.Next(people.Count)] with { Name = "Giả Riêng " + i.ToString(CultureInfo.InvariantCulture), Cccd = "", Bhyt = "" };
            var (prov, _, communes) = Provinces[p.Province];
            var facility = "OPC " + prov;
            var arv = p.Arv ?? p.Dx.AddDays(30);
            var last = maxVisit.AddDays(-rnd.Next(0, 200));
            var vlDate = last.AddDays(-rnd.Next(0, 300));
            // Tầng ghép đổi theo người: có CCCD, chỉ BHYT, chỉ ngày XNKĐ, chỉ địa chỉ.
            var tier = rnd.Next(4);
            var patient = new HmedPatient
            {
                CaseCode = $"HM{i + 1:D7}",
                Uuid = $"uuid-gia-{i + 1:D7}",
                Name = p.Name,
                Sex = p.Sex,
                BirthYear = p.BirthYear,
                Id = tier == 0 ? p.Cccd : "",
                Cccd = tier == 0 ? p.Cccd : "",
                Bhyt = tier <= 1 ? p.Bhyt : "",
                PermProvince = prov,
                PermCommune = communes[p.Commune],
                CurProvince = prov,
                CurCommune = communes[p.Commune],
                Facility = facility,
                Province = prov,
                DxDate = tier <= 2 ? p.Dx.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                PatientType = "Mới",
                FirstPatientType = "Mới",
                HasEpisode = true,
                FirstArvDate = arv.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                ArvDate = arv.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                LastVisitDate = last.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                NextVisitDate = last.AddDays(90).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                Regimen = "TDF/3TC/DTG",
                Vl = rnd.Next(10) < 9 ? "<200" : "1200",
                VlDate = vlDate.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                VisitDates = [last.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)],
            };
            patient.ViralLoads = [new HmedLab { Date = patient.VlDate, Result = patient.Vl }];
            patient.EpisodeHistory =
            [
                new HmedEpisode
                {
                    PatientType = "Mới", StartDate = patient.ArvDate, FirstArvDate = patient.FirstArvDate, LastVisitDate = patient.LastVisitDate,
                    NextVisitDate = patient.NextVisitDate, Facility = facility, Province = prov, Regimen = patient.Regimen, Vl = patient.Vl,
                    VlDate = patient.VlDate, DxDate = patient.DxDate,
                },
            ];
            patient.Visits = [new HmedVisit { Date = patient.LastVisitDate, StartDate = patient.ArvDate, NextDate = patient.NextVisitDate, Regimen = patient.Regimen }];
            byProvince[p.Province].Add(patient);
        }

        var files = new List<HmedParsedFile>();
        for (var k = 0; k < Provinces.Length; k++)
        {
            var list = byProvince[k];
            for (var j = 0; j < list.Count; j++)
            {
                list[j].Idx = j;
                list[j].SourceFile = [$"HMED_gia_{Provinces[k].Code}.xlsx"];
            }

            files.Add(new HmedParsedFile
            {
                Patients = list,
                Meta = new HmedFileMeta
                {
                    Facilities = ["OPC " + Provinces[k].Name],
                    Provinces = [Provinces[k].Name],
                    MaxVisitDate = maxVisit.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    SheetsFound = ["BENH_NHAN"],
                    FileName = $"HMED_gia_{Provinces[k].Code}.xlsx",
                },
            });
        }

        return files;
    }
}
