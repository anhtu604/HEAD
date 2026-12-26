using System.Text.Json;
using Head.Engine.Tt05;
using Head.Import;

namespace Head.Parity.Tests;

/// <summary>
/// Tệp TT05 giả của <c>oracle/make-synth-tt05.cjs</c> (không đối chiếu HEAD 1.0, QĐ-11): <c>manifest.json</c> (tệp, phát hiện
/// mong đợi), <c>parsed.json</c> (kết quả đọc của bộ kiểm tra tham chiếu JS). Thiếu tệp là lỗi, như mọi kiểm thử oracle.
/// </summary>
internal static class Tt05Fixture
{
    private static readonly Dictionary<string, Tt05Workbook> Cache = [];

    public static string Directory => Path.Combine(Oracle.OutDirectory(), "tt05");

    public static JsonElement Manifest => Load("manifest.json");

    public static JsonElement Parsed => Load("parsed.json");

    public static IEnumerable<JsonElement> Files => Manifest.GetProperty("files").EnumerateArray();

    public static byte[] Bytes(string file)
    {
        var path = Path.Combine(Directory, file);
        if (!File.Exists(path))
        {
            throw new InvalidOperationException($"Thiếu {path}. Chạy 'node oracle/make-synth-tt05.cjs' ở thư mục gốc repo trước.");
        }

        return File.ReadAllBytes(path);
    }

    public static Tt05Workbook Read(string file)
    {
        lock (Cache)
        {
            if (!Cache.TryGetValue(file, out var wb))
            {
                wb = Tt05Parser.Parse(SpreadsheetImport.ReadWorkbook(Bytes(file)), Path.GetFileName(file));
                Cache[file] = wb;
            }

            return wb;
        }
    }

    private static JsonElement Load(string name) => JsonDocument.Parse(Bytes(name)).RootElement;
}
