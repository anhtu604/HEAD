using System.Text.Json;
using Head.Engine.Text;

namespace Head.Engine.Geo;

/// <summary>Địa giới một xã: các vòng (x, y xen kẽ, kinh độ và vĩ độ) và khung bao [x nhỏ, y nhỏ, x lớn, y lớn].</summary>
public sealed record ShapeCommune(string Code, string Name, string Short, IReadOnlyList<double[]> Rings, double[] Box);

/// <summary>Một tỉnh của tệp địa giới và các xã theo thứ tự trong tệp.</summary>
public sealed record ShapeProvince(string Code, string Name, IReadOnlyList<ShapeCommune> Communes);

/// <summary>
/// Địa giới xã của HEAD 1.0 (legacy/src/data/geo.json, hàm <c>Be</c>): dòng đầu là JSON <c>{q, p}</c> với p là danh sách
/// [mã tỉnh, tên tỉnh, [[mã xã, tên xã, tên ngắn, [[số điểm của từng vòng]…]]…]]; sau dấu xuống dòng là tọa độ của mọi
/// vòng theo cùng thứ tự, mỗi số là varint zigzag của độ chênh so với điểm trước (đầu vòng tính từ 0), chia cho q.
/// </summary>
public sealed class CommuneShapes
{
    private static readonly Lazy<CommuneShapes> DefaultShapes = new(LoadDefault);

    private CommuneShapes(IReadOnlyList<ShapeProvince> provinces)
    {
        Provinces = provinces;
        foreach (var p in provinces)
        {
            ByCode[p.Code.PadLeft(2, '0')] = p;
            ByName[TextNormalizer.ProvinceKey(p.Name)] = p;
        }
    }

    /// <summary>Địa giới nhúng trong Head.Engine. Không phải dữ liệu hồ sơ, nên giữ suốt đời tiến trình.</summary>
    public static CommuneShapes Default => DefaultShapes.Value;

    /// <summary>Các tỉnh theo thứ tự trong tệp.</summary>
    public IReadOnlyList<ShapeProvince> Provinces { get; }

    /// <summary>Tỉnh theo mã đệm hai chữ số (<c>byCode</c>).</summary>
    public Dictionary<string, ShapeProvince> ByCode { get; } = new(StringComparer.Ordinal);

    /// <summary>Tỉnh theo khóa tên (<c>G</c>, <c>byName</c>); tên trùng khóa thì tỉnh sau đè tỉnh trước như Map của JS.</summary>
    public Dictionary<string, ShapeProvince> ByName { get; } = new(StringComparer.Ordinal);

    private static CommuneShapes LoadDefault()
    {
        using var stream = typeof(CommuneShapes).Assembly.GetManifestResourceStream("Head.Engine.Data.geo.json")
            ?? throw new InvalidOperationException("Thiếu địa giới nhúng Head.Engine.Data.geo.json");
        using var ms = new MemoryStream();
        stream.CopyTo(ms);
        return Load(ms.ToArray());
    }

    /// <summary>Giải mã tệp địa giới.</summary>
    public static CommuneShapes Load(ReadOnlySpan<byte> data)
    {
        var newline = data.IndexOf((byte)10);
        if (newline < 0)
        {
            throw new InvalidDataException("Tệp địa giới thiếu phần tọa độ.");
        }

        using var doc = JsonDocument.Parse(data[..newline].ToArray());
        var q = doc.RootElement.GetProperty("q").GetDouble();
        var pos = newline + 1;

        var provinces = new List<ShapeProvince>();
        foreach (var p in doc.RootElement.GetProperty("p").EnumerateArray())
        {
            var communes = new List<ShapeCommune>();
            foreach (var c in p[2].EnumerateArray())
            {
                var rings = new List<double[]>();
                double minX = double.PositiveInfinity, minY = double.PositiveInfinity;
                double maxX = double.NegativeInfinity, maxY = double.NegativeInfinity;
                foreach (var polygon in c[3].EnumerateArray())
                {
                    foreach (var count in polygon.EnumerateArray())
                    {
                        var n = count.GetInt32();
                        var ring = new double[n * 2];
                        double x = 0, y = 0;
                        for (var i = 0; i < n; i++)
                        {
                            x += Next(data, ref pos);
                            y += Next(data, ref pos);
                            var lon = x / q;
                            var lat = y / q;
                            ring[2 * i] = lon;
                            ring[(2 * i) + 1] = lat;
                            minX = Math.Min(minX, lon);
                            maxX = Math.Max(maxX, lon);
                            minY = Math.Min(minY, lat);
                            maxY = Math.Max(maxY, lat);
                        }

                        rings.Add(ring);
                    }
                }

                communes.Add(new ShapeCommune(Text(c[0]), Text(c[1]), Text(c[2]), rings, [minX, minY, maxX, maxY]));
            }

            provinces.Add(new ShapeProvince(Text(p[0]), Text(p[1]), communes));
        }

        return new CommuneShapes(provinces);
    }

    // Varint 7 bit mỗi byte, rồi zigzag: số lẻ là số âm.
    private static double Next(ReadOnlySpan<byte> bytes, ref int pos)
    {
        double c = 0;
        double h = 1;
        byte d;
        do
        {
            d = bytes[pos++];
            c += (d & 127) * h;
            h *= 128;
        }
        while ((d & 128) != 0);

        return c % 2 != 0 ? -(c + 1) / 2 : c / 2;
    }

    private static string Text(JsonElement e) => e.ValueKind == JsonValueKind.String ? e.GetString()! : e.GetRawText();
}
