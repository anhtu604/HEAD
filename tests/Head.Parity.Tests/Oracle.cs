using System.Globalization;
using System.Text;
using System.Text.Json;

namespace Head.Parity.Tests;

/// <summary>
/// Đọc kết quả chuẩn do oracle/ sinh từ HEAD 1.0. Thư mục lấy từ biến môi trường HEAD_ORACLE_DIR, không có thì tìm
/// oracle/out từ thư mục chạy đi lên. Thiếu tệp là lỗi: kiểm thử so khớp không được âm thầm bỏ qua.
/// </summary>
internal static class Oracle
{
    private static readonly Dictionary<string, JsonDocument> Cache = [];

    public static JsonElement Load(string fileName)
    {
        lock (Cache)
        {
            if (!Cache.TryGetValue(fileName, out var doc))
            {
                var path = Path.Combine(Directory(), fileName);
                if (!File.Exists(path))
                {
                    throw new InvalidOperationException(
                        $"Thiếu {path}. Chạy 'node oracle/probes.cjs' ở thư mục gốc repo trước khi chạy kiểm thử so khớp.");
                }

                doc = JsonDocument.Parse(File.ReadAllBytes(path));
                Cache[fileName] = doc;
            }

            return doc.RootElement;
        }
    }

    public static string OutDirectory() => Directory();

    /// <summary>Thư mục gốc repo (chứa Head.slnx).</summary>
    public static string RepoRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Head.slnx")))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException("Không tìm thấy thư mục gốc repo (Head.slnx).");
    }

    private static string Directory()
    {
        var fromEnv = Environment.GetEnvironmentVariable("HEAD_ORACLE_DIR");
        if (!string.IsNullOrEmpty(fromEnv))
        {
            return fromEnv;
        }

        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Head.slnx")))
            {
                return Path.Combine(dir.FullName, "oracle", "out");
            }
        }

        throw new InvalidOperationException("Không tìm thấy thư mục gốc repo (Head.slnx).");
    }

    /// <summary>Các cặp [đầu vào, kết quả] của một hàm.</summary>
    public static IEnumerable<(JsonElement Input, JsonElement Expected)> Pairs(JsonElement root, string name)
    {
        foreach (var pair in root.GetProperty(name).EnumerateArray())
        {
            yield return (pair[0], pair[1]);
        }
    }

    /// <summary>Ngày theo quy ước của oracle: {"$date": "yyyy-mm-ddT00:00:00.000"} hoặc null.</summary>
    public static DateOnly? Date(JsonElement e) =>
        e.ValueKind == JsonValueKind.Null
            ? null
            : DateOnly.ParseExact(e.GetProperty("$date").GetString()![..10], "yyyy-MM-dd", CultureInfo.InvariantCulture);

    /// <summary>Số theo quy ước của oracle: số JSON hoặc {"$number": "NaN" | "Infinity" | "-Infinity" | "-0"}.</summary>
    public static double Number(JsonElement e) =>
        e.ValueKind == JsonValueKind.Number
            ? e.GetDouble()
            : e.GetProperty("$number").GetString() switch
            {
                "NaN" => double.NaN,
                "Infinity" => double.PositiveInfinity,
                "-0" => -0.0,
                _ => double.NegativeInfinity,
            };

    public static string Show(string? s)
    {
        if (s is null)
        {
            return "null";
        }

        var sb = new StringBuilder("\"");
        foreach (var c in s)
        {
            sb.Append(c is < ' ' or > '~' ? $"\\u{(int)c:x4}" : c.ToString());
        }

        return sb.Append('"').ToString();
    }
}

/// <summary>Gom các chỗ lệch để báo một lần, kèm số lượng và tối đa 25 ví dụ.</summary>
internal sealed class Mismatches(string function)
{
    private readonly List<string> items = [];
    private int checkedCount;

    public void Check(bool equal, Func<string> describe)
    {
        checkedCount++;
        if (!equal)
        {
            items.Add(describe());
        }
    }

    public void AssertNone()
    {
        Assert.True(checkedCount > 0, $"{function}: oracle không có cặp nào");
        Assert.True(
            items.Count == 0,
            $"{function}: lệch {items.Count}/{checkedCount} cặp với HEAD 1.0\n" + string.Join('\n', items.Take(25)));
    }
}
