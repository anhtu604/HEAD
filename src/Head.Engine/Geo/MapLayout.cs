using System.Globalization;
using System.Text;
using Head.Domain.Js;

namespace Head.Engine.Geo;

/// <summary>Một xã trên bản đồ: tỉnh, địa giới, đường SVG đã chiếu (<c>d</c> của <c>Xe</c>).</summary>
public sealed record MapUnit(ShapeProvince Province, ShapeCommune Commune, string Path)
{
    /// <summary>Côn Đảo vẽ trong khung riêng góc dưới bên phải.</summary>
    public bool IsIsland => Commune.Code == MapLayout.IslandCode;
}

/// <summary>
/// Bản đồ của một tập tỉnh (hàm <c>Xe</c> của HEAD 1.0): chiếu kinh độ, vĩ độ vào khung 730 × 610 tại (28, 70) của hình
/// 1040 × 720, hệ số cos vĩ độ giữa khung, lề 12; Côn Đảo (mã 26732) vẽ trong khung 160 × 140 tại (590, 535). Khung chiếu
/// lấy theo các xã không phải Côn Đảo.
/// </summary>
public sealed class MapLayout
{
    public const string IslandCode = "26732";

    private MapLayout(string key, IReadOnlyList<MapUnit> units, bool hasIsland)
    {
        Key = key;
        Units = units;
        HasIsland = hasIsland;
    }

    /// <summary>Mã các tỉnh nối bằng dấu phẩy, theo thứ tự trên bản đồ.</summary>
    public string Key { get; }

    /// <summary>Các xã theo thứ tự tỉnh rồi thứ tự trong tệp địa giới.</summary>
    public IReadOnlyList<MapUnit> Units { get; }

    /// <summary>Có Côn Đảo trong các xã (vẽ khung riêng).</summary>
    public bool HasIsland { get; }

    /// <summary>Khóa của tập tỉnh.</summary>
    public static string KeyOf(IEnumerable<ShapeProvince> provinces) => string.Join(",", provinces.Select(p => p.Code));

    /// <summary><c>Xe</c>: chiếu các xã của tập tỉnh.</summary>
    public static MapLayout Create(IReadOnlyList<ShapeProvince> provinces)
    {
        var all = provinces.SelectMany(p => p.Communes.Select(c => (p, c))).ToList();
        var main = all.Where(u => u.c.Code != IslandCode).ToList();
        var island = all.Where(u => u.c.Code == IslandCode).ToList();
        var (o, l, c, h) = Bounds(main.Count > 0 ? main : all);
        const double X = 28, Y = 70, W = 730, H = 610, Pad = 12;
        var g = Math.Cos((l + h) / 2 * Math.PI / 180);
        var p = Math.Min((W - (2 * Pad)) / Or1((c - o) * g), (H - (2 * Pad)) / Or1(h - l));
        var v = X + ((W - ((c - o) * g * p)) / 2);
        var top = Y + ((H - ((h - l) * p)) / 2);
        Func<double, double, (double, double)> project = (lon, lat) => (v + ((lon - o) * g * p), top + ((h - lat) * p));
        Func<double, double, (double, double)>? projectIsland = null;
        if (island.Count > 0)
        {
            var (f, m, x, k) = Bounds(island);
            var d = Math.Min(135 / Or1((x - f) * g), 110 / Or1(k - m));
            projectIsland = (lon, lat) => (600 + ((lon - f) * g * d), 660 - ((lat - m) * d));
        }

        var units = new List<MapUnit>(all.Count);
        var sb = new StringBuilder();
        foreach (var (province, commune) in all)
        {
            var proj = commune.Code == IslandCode && projectIsland is not null ? projectIsland : project;
            sb.Clear();
            foreach (var ring in commune.Rings)
            {
                for (var i = 0; i < ring.Length; i += 2)
                {
                    var (px, py) = proj(ring[i], ring[i + 1]);
                    sb.Append(i == 0 ? 'M' : 'L').Append(JsNumber.ToFixed(px, 1)).Append(',').Append(JsNumber.ToFixed(py, 1));
                }

                sb.Append('Z');
            }

            units.Add(new MapUnit(province, commune, sb.ToString()));
        }

        return new MapLayout(KeyOf(provinces), units, island.Count > 0);
    }

    // `a || 1`: số 0 (hoặc NaN) thành 1.
    private static double Or1(double a) => a == 0 || double.IsNaN(a) ? 1 : a;

    private static (double MinX, double MinY, double MaxX, double MaxY) Bounds(IEnumerable<(ShapeProvince, ShapeCommune c)> units)
    {
        double minX = double.PositiveInfinity, minY = double.PositiveInfinity, maxX = double.NegativeInfinity, maxY = double.NegativeInfinity;
        foreach (var (_, c) in units)
        {
            var b = c.Box;
            if (b[0] < minX)
            {
                minX = b[0];
            }

            if (b[1] < minY)
            {
                minY = b[1];
            }

            if (b[2] > maxX)
            {
                maxX = b[2];
            }

            if (b[3] > maxY)
            {
                maxY = b[3];
            }
        }

        return (minX, minY, maxX, maxY);
    }

    /// <summary>
    /// Đường rút gọn của <c>ea</c> (bản đồ trong trang HTML nhúng): điểm làm tròn tới số nguyên, điểm đầu vòng là "M x y",
    /// các điểm sau là độ chênh "l dx dy" (bỏ điểm trùng điểm trước), cuối vòng "z". Điểm trước nối liền qua các vòng.
    /// </summary>
    public static string Compact(string path)
    {
        var sb = new StringBuilder(path.Length / 2);
        long h = 0, d = 0;
        foreach (var ring in path.Split('Z'))
        {
            if (ring.Length == 0)
            {
                continue;
            }

            var points = ring[1..].Split('L');
            for (var i = 0; i < points.Length; i++)
            {
                var comma = points[i].IndexOf(',');
                var b = JsRound(ParseNumber(points[i][..comma]));
                var t = JsRound(ParseNumber(points[i][(comma + 1)..]));
                if (i == 0)
                {
                    sb.Append('M').Append(b.ToString(CultureInfo.InvariantCulture)).Append(' ').Append(t.ToString(CultureInfo.InvariantCulture));
                }
                else if (b != h || t != d)
                {
                    sb.Append('l').Append((b - h).ToString(CultureInfo.InvariantCulture)).Append(' ').Append((t - d).ToString(CultureInfo.InvariantCulture));
                }

                h = b;
                d = t;
            }

            sb.Append('z');
        }

        return sb.ToString();
    }

    /// <summary>Khung bao đã làm tròn [x nhỏ, y nhỏ, x lớn, y lớn] của đường đã chiếu (<c>b</c> của <c>ea</c>).</summary>
    public static int[] PathBox(string path)
    {
        double minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
        foreach (var ring in path.Split('Z'))
        {
            if (ring.Length == 0)
            {
                continue;
            }

            foreach (var point in ring[1..].Split('L'))
            {
                var comma = point.IndexOf(',');
                var x = ParseNumber(point[..comma]);
                var y = ParseNumber(point[(comma + 1)..]);
                minX = Math.Min(minX, x);
                maxX = Math.Max(maxX, x);
                minY = Math.Min(minY, y);
                maxY = Math.Max(maxY, y);
            }
        }

        return [(int)JsRound(minX), (int)JsRound(minY), (int)JsRound(maxX), (int)JsRound(maxY)];
    }

    private static double ParseNumber(string s) => double.Parse(s, NumberStyles.Float, CultureInfo.InvariantCulture);

    // Math.round của JS: làm tròn nửa lên (về phía dương vô cùng).
    private static long JsRound(double x) => (long)Math.Floor(x + 0.5);
}
