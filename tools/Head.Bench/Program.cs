// Đo tốc độ P0 (thiết kế mục 17): Argon2id với tham số mặc định, ghi và đọc dòng gốc
// trong CSDL mã hóa so với không mã hóa. Dữ liệu hoàn toàn là dữ liệu giả.
// Chạy: dotnet run -c Release --project tools/Head.Bench -- [số dòng] [thư mục tạm]
// Đo nạp tệp HIV INFO giả: dotnet run -c Release --project tools/Head.Bench -- pipeline <tệp> [số lượt] (PipelineBench.cs)
// Đo ghép nối và bốn sổ đối soát: dotnet run -c Release --project tools/Head.Bench -- link [số bản sao] [số lượt] (LinkBench.cs)
// Đo đọc dữ liệu đã lưu ở luồng nền (D01): dotnet run -c Release --project tools/Head.Bench -- read [số ca] [số lượt] (ReadBench.cs)
// Đo ghép nối ở tuyến Trung ương (D02): dotnet run -c Release --project tools/Head.Bench -- linktw [số ca] [số bệnh nhân HMED] [số lượt] (LinkTwBench.cs)
// Đo giữ lại bản cũ khi cập nhật (QĐ-T93): dotnet run -c Release --project tools/Head.Bench -- archive [số ca] [cỡ tệp chạy, MB] (ArchiveBench.cs)
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using Head.Data;
using Head.Security;
using Microsoft.Data.Sqlite;

if (args is ["link", ..])
{
    Console.OutputEncoding = Encoding.UTF8;
    LinkBench.Run(args[1..]);
    return;
}

if (args is ["linktw", ..])
{
    Console.OutputEncoding = Encoding.UTF8;
    LinkTwBench.Run(args[1..]);
    return;
}

if (args is ["read", ..])
{
    Console.OutputEncoding = Encoding.UTF8;
    ReadBench.Run(args[1..]);
    return;
}

if (args is ["archive", ..])
{
    Console.OutputEncoding = Encoding.UTF8;
    ArchiveBench.Run(args[1..]);
    return;
}

if (args is ["pipeline", ..])
{
    Console.OutputEncoding = Encoding.UTF8;
    PipelineBench.Run(args[1..]);
    return;
}

var rowCount = args.Length > 0 ? int.Parse(args[0]) : 200_000;
var workDir = args.Length > 1 ? args[1] : Path.Combine(Path.GetTempPath(), "head-bench");
Directory.CreateDirectory(workDir);

Console.OutputEncoding = Encoding.UTF8;
Console.WriteLine($"HEAD bench · {rowCount:N0} dòng giả · .NET {Environment.Version} · {Environment.ProcessorCount} nhân · {System.Runtime.InteropServices.RuntimeInformation.OSDescription}");
Console.WriteLine();

// 1. Argon2id
var argon = new List<double>();
for (var i = 0; i < 5; i++)
{
    var sw = Stopwatch.StartNew();
    var (doc, dek) = KeyVault.Create("Bench", "mật khẩu đo tốc độ 2026", KdfParameters.Default, DateTimeOffset.UtcNow);
    var created = sw.Elapsed.TotalMilliseconds;
    dek.Dispose();
    sw.Restart();
    using var unlocked = KeyVault.TryUnlock(doc, "mật khẩu đo tốc độ 2026") ?? throw new InvalidOperationException();
    argon.Add(sw.Elapsed.TotalMilliseconds);
    if (i == 0)
    {
        Console.WriteLine($"Tạo keystore (Argon2id {KdfParameters.Default.MemoryKiB / 1024} MiB, {KdfParameters.Default.Iterations} vòng): {created:N0} ms");
    }
}

argon.Sort();
Console.WriteLine($"Mở khóa (Argon2id + mở phong bì), trung vị 5 lần: {argon[2]:N0} ms");
Console.WriteLine();

// 2. Dữ liệu giả
var sw2 = Stopwatch.StartNew();
var rows = SyntheticRows.Generate(rowCount, seed: 20261211);
Console.WriteLine($"Sinh {rowCount:N0} dòng giả ({rows.Sum(r => (long)r.Length) / 1024 / 1024:N0} MB JSON): {sw2.Elapsed.TotalSeconds:N1} s");
Console.WriteLine();

var key = EncryptedDatabase.RandomKey();

// Các cách ghi khi nhập: WAL mặc định; WAL với bộ đệm trang lớn (ít tràn trang ra WAL giữa giao dịch, mỗi lần tràn là
// một lần mã hóa); nhật ký DELETE với bộ đệm lớn (trang ghi thẳng vào tệp CSDL một lần, không qua WAL rồi checkpoint).
var modes = new (string Name, string[] Pragmas)[]
{
    ("WAL", []),
    ("WAL, đệm 256 MB", ["PRAGMA cache_size = -262144;"]),
    ("DELETE, đệm 256 MB", ["PRAGMA journal_mode = DELETE;", "PRAGMA cache_size = -262144;"]),
};

var results = new List<(string Mode, bool Encrypted, double Write, double Read, long Size)>();
foreach (var mode in modes)
{
    foreach (var encrypted in new[] { false, true })
    {
        var path = Path.Combine(workDir, encrypted ? "bench-enc.db" : "bench-plain.db");
        foreach (var f in Directory.GetFiles(workDir, Path.GetFileName(path) + "*"))
        {
            File.Delete(f);
        }

        double write, read;
        using (var db = encrypted ? EncryptedDatabase.Open(path, key) : EncryptedDatabase.OpenUnencrypted(path))
        {
            Exec(db, "CREATE TABLE source_rows(dataset_id INTEGER NOT NULL, row_no INTEGER NOT NULL, cells TEXT NOT NULL, PRIMARY KEY(dataset_id, row_no)) WITHOUT ROWID;");
            foreach (var pragma in mode.Pragmas)
            {
                Exec(db, pragma);
            }

            var sw = Stopwatch.StartNew();
            using (var tx = db.BeginTransaction())
            using (var cmd = db.CreateCommand())
            {
                cmd.Transaction = tx;
                cmd.CommandText = "INSERT INTO source_rows(dataset_id, row_no, cells) VALUES (1, $n, $c);";
                var pn = cmd.Parameters.Add("$n", SqliteType.Integer);
                var pc = cmd.Parameters.Add("$c", SqliteType.Text);
                cmd.Prepare();
                for (var i = 0; i < rows.Count; i++)
                {
                    pn.Value = i + 2;
                    pc.Value = rows[i];
                    cmd.ExecuteNonQuery();
                }

                tx.Commit();
            }

            Exec(db, "PRAGMA wal_checkpoint(TRUNCATE);");
            write = sw.Elapsed.TotalSeconds;
            Exec(db, "PRAGMA journal_mode = WAL;");
        }

        SqliteConnection.ClearAllPools();
        using (var db = encrypted ? EncryptedDatabase.Open(path, key) : EncryptedDatabase.OpenUnencrypted(path))
        {
            var sw = Stopwatch.StartNew();
            long cells = 0;
            using var cmd = db.CreateCommand();
            cmd.CommandText = "SELECT cells FROM source_rows WHERE dataset_id = 1 ORDER BY row_no;";
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                using var json = JsonDocument.Parse(reader.GetString(0));
                cells += json.RootElement.GetArrayLength();
            }

            read = sw.Elapsed.TotalSeconds;
            if (cells == 0)
            {
                throw new InvalidOperationException();
            }
        }

        SqliteConnection.ClearAllPools();
        results.Add((mode.Name, encrypted, write, read, new FileInfo(path).Length));
    }
}

var plainWal = results.First(r => r.Mode == modes[0].Name && !r.Encrypted);
Console.WriteLine($"{"Cách ghi",-20} {"CSDL",-12} {"Ghi (s)",8} {"Đọc + parse (s)",16} {"MB",7} {"Ghi so với WAL thường",22}");
foreach (var r in results)
{
    Console.WriteLine($"{r.Mode,-20} {(r.Encrypted ? "mã hóa" : "thường"),-12} {r.Write,8:N2} {r.Read,16:N2} {r.Size / 1024.0 / 1024.0,7:N1} {(r.Write / plainWal.Write - 1) * 100,21:+0;-0}%");
}

foreach (var f in Directory.GetFiles(workDir, "bench-*.db*"))
{
    File.Delete(f);
}

static void Exec(SqliteConnection db, string sql)
{
    using var cmd = db.CreateCommand();
    cmd.CommandText = sql;
    cmd.ExecuteNonQuery();
}

/// <summary>Dòng giả có cấu trúc gần với một dòng HIV INFO: khoảng 45 ô, tên, ngày, địa bàn, mã giấy tờ.</summary>
internal static class SyntheticRows
{
    private static readonly string[] Ho = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ"];
    private static readonly string[] Dem = ["Văn", "Thị", "Hữu", "Minh", "Ngọc", "Thanh", "Đức", "Thu", "Quốc", "Kim"];
    private static readonly string[] Ten = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Hùng", "Lan", "Long", "Mai", "Nam", "Phúc", "Quân", "Sơn", "Trang", "Tuấn", "Yến"];
    private static readonly string[] Tinh = ["TP. Hồ Chí Minh", "Hà Nội", "Đồng Nai", "Cần Thơ", "An Giang", "Tây Ninh", "Khánh Hòa", "Gia Lai", "Nghệ An", "Thanh Hóa"];
    private static readonly string[] DoiTuong = ["Người nghiện chích ma túy", "Người có quan hệ tình dục đồng giới", "Phụ nữ bán dâm", "Bạn tình của người nhiễm HIV", "Không rõ", "Khác"];
    private static readonly string[] TrangThai = ["Còn sống", "Còn sống", "Còn sống", "Tử vong"];

    public static List<string> Generate(int count, int seed)
    {
        var rnd = new Random(seed);
        var list = new List<string>(count);
        var cells = new string?[45];
        for (var i = 0; i < count; i++)
        {
            var year = rnd.Next(1950, 2008);
            var dx = new DateOnly(rnd.Next(1995, 2027), rnd.Next(1, 13), rnd.Next(1, 29));
            cells[0] = $"BN{i:D8}";
            cells[1] = $"{Ho[rnd.Next(Ho.Length)]} {Dem[rnd.Next(Dem.Length)]} {Ten[rnd.Next(Ten.Length)]}";
            cells[2] = rnd.Next(2) == 0 ? "Nam" : "Nữ";
            cells[3] = year.ToString();
            cells[4] = rnd.Next(10) < 7 ? $"0{rnd.Next(1, 96):D2}{rnd.Next(0, 4)}{year % 100:D2}{rnd.Next(0, 1_000_000):D6}" : null;
            cells[5] = rnd.Next(10) < 3 ? $"{rnd.Next(100_000_000, 999_999_999)}" : null;
            cells[6] = dx.ToString("dd/MM/yyyy");
            cells[7] = Tinh[rnd.Next(Tinh.Length)];
            cells[8] = $"Phường {rnd.Next(1, 40)}";
            cells[9] = DoiTuong[rnd.Next(DoiTuong.Length)];
            cells[10] = TrangThai[rnd.Next(TrangThai.Length)];
            for (var c = 11; c < cells.Length; c++)
            {
                cells[c] = rnd.Next(4) switch
                {
                    0 => null,
                    1 => dx.AddDays(rnd.Next(0, 3000)).ToString("dd/MM/yyyy"),
                    2 => $"Giá trị {rnd.Next(1000)}",
                    _ => "Không rõ",
                };
            }

            list.Add(JsonSerializer.Serialize(cells));
        }

        return list;
    }
}
