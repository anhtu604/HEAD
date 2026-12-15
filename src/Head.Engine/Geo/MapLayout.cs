using System.Globalization;
using System.Text;
using Head.Domain.Js;

namespace Head.Engine.Geo;

/// <summary>
/// Một xã trên bản đồ: tỉnh, địa giới, đường SVG đã chiếu (<c>d</c> của <c>Xe</c>); IsIsland: vẽ trong khung riêng góc dưới
/// bên phải (Côn Đảo ở bố cục HEAD 1.0; đảo xa ở bố cục của giao diện).
/// </summary>
public sealed record MapUnit(ShapeProvince Province, ShapeCommune Commune, string Path, bool IsIsland);

/// <summary>Khung riêng của một đảo xa (không theo tỷ lệ): tên, vị trí và cỡ trong hình 1040 × 720.</summary>
public sealed record MapInset(string Code, string Title, double X, double Y, double W, double H);

/// <summary>Tên trên bản đồ: quần đảo vẽ đúng chỗ (tên và dòng phụ là tỉnh, thành phố quản lý) hoặc vùng biển.</summary>
public sealed record MapLabel(string Kind, string Text, string? Sub, double X, double Y);

/// <summary>
/// Bản đồ của một tập tỉnh (hàm <c>Xe</c> của HEAD 1.0): chiếu kinh độ, vĩ độ vào khung 730 × 610 tại (28, 70) của hình
/// 1040 × 720, hệ số cos vĩ độ giữa khung, lề 12; Côn Đảo (mã 26732) vẽ trong khung 160 × 140 tại (590, 535). Khung chiếu
/// lấy theo các xã không phải Côn Đảo.
/// </summary>
public sealed class MapLayout
{
    public const string IslandCode = "26732";
    public const string HoangSaCode = "20333";
    public const string TruongSaCode = "22736";

    /// <summary>Đảo xa xét đưa vào khung riêng ở bố cục của giao diện, theo thứ tự xét: mã, tên trên bản đồ.</summary>
    private static readonly (string Code, string Title)[] FarIslands =
    [
        (TruongSaCode, "Quần đảo Trường Sa"),
        (HoangSaCode, "Quần đảo Hoàng Sa"),
        (IslandCode, "Côn Đảo"),
    ];

    private MapLayout(string key, IReadOnlyList<MapUnit> units, bool hasIsland, IReadOnlyList<MapInset>? insets = null, IReadOnlyList<MapLabel>? labels = null)
    {
        Key = key;
        Units = units;
        HasIsland = hasIsland;
        Insets = insets ?? [];
        Labels = labels ?? [];
    }

    /// <summary>Mã các tỉnh nối bằng dấu phẩy, theo thứ tự trên bản đồ.</summary>
    public string Key { get; }

    /// <summary>Các xã theo thứ tự tỉnh rồi thứ tự trong tệp địa giới.</summary>
    public IReadOnlyList<MapUnit> Units { get; }

    /// <summary>Có xã vẽ trong khung riêng (Côn Đảo ở bố cục HEAD 1.0).</summary>
    public bool HasIsland { get; }

    /// <summary>Khung riêng của các đảo xa (chỉ bố cục của giao diện).</summary>
    public IReadOnlyList<MapInset> Insets { get; }

    /// <summary>Tên quần đảo và vùng biển (chỉ bố cục của giao diện).</summary>
    public IReadOnlyList<MapLabel> Labels { get; }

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

            units.Add(new MapUnit(province, commune, sb.ToString(), commune.Code == IslandCode));
        }

        return new MapLayout(KeyOf(provinces), units, island.Count > 0);
    }

    /// <summary>
    /// Bố cục của giao diện (bản đồ trên màn và ảnh bản đồ khi xuất; khác HEAD 1.0, duyệt 15/12/2026, concept
    /// docs/concept/BanDoToanQuoc.html). Cùng khung chiếu và thứ tự xã như <see cref="Create"/>, nhưng một đảo xa (Trường Sa,
    /// Hoàng Sa, Côn Đảo) chỉ vào khung riêng khi giữ nó trong khung chiếu làm tỷ lệ còn dưới 3/4; bản đồ toàn quốc vì thế vẽ
    /// mọi đảo đúng chỗ. Hoàng Sa, Trường Sa vẽ đúng chỗ thì có tên (kèm tỉnh, thành phố quản lý); có cả hai thì thêm Biển Đông.
    /// Báo cáo HTML nhúng mã chạy của HEAD 1.0 nên vẫn dùng <see cref="Create"/>.
    /// </summary>
    public static MapLayout CreateView(IReadOnlyList<ShapeProvince> provinces)
    {
        var all = provinces.SelectMany(p => p.Communes.Select(c => (p, c))).ToList();
        var main = all;
        var far = new List<(string Code, string Title)>();
        foreach (var (code, title) in FarIslands)
        {
            var rest = main.Where(u => u.c.Code != code).ToList();
            if (rest.Count == main.Count || rest.Count == 0)
            {
                continue;
            }

            if (Scale(main) < 0.75 * Scale(rest))
            {
                far.Add((code, title));
                main = rest;
            }
        }

        // Khung riêng đặt ở góc trống của bản đồ: dưới phải (đúng chỗ khung Côn Đảo của HEAD 1.0), trên phải, dưới trái, trên
        // trái; góc trống là góc không có điểm nào của đất liền và không đè khung khác. Không đủ góc trống thì thu hẹp khung chiếu
        // của đất liền, chừa cột bên phải cho các khung.
        const double X = 28, Y = 70, W = 730, H = 610;
        var (project, insets) = PlaceInsets(main, far, X, Y, W, H);
        if (insets is null)
        {
            (project, insets) = PlaceInsets(main, far, X, Y, W - 175, H);
            insets ??= far.Select((f, i) => new MapInset(f.Code, f.Title, 590, 535 - (i * 150), 160, 140)).ToList();
        }

        var insetProjection = new Dictionary<string, Func<double, double, (double, double)>>(StringComparer.Ordinal);
        foreach (var inset in insets)
        {
            var (f, m, x, k) = Bounds(all.Where(u => u.c.Code == inset.Code));
            var gi = Math.Cos((m + k) / 2 * Math.PI / 180);
            const double IW = 140, IH = 104;
            var d = Math.Min(IW / Or1((x - f) * gi), IH / Or1(k - m));
            var left = inset.X + 10 + ((IW - ((x - f) * gi * d)) / 2);
            var upper = inset.Y + 28 + ((IH - ((k - m) * d)) / 2);
            insetProjection[inset.Code] = (lon, lat) => (left + ((lon - f) * gi * d), upper + ((k - lat) * d));
        }

        var units = new List<MapUnit>(all.Count);
        var sb = new StringBuilder();
        foreach (var (province, commune) in all)
        {
            var inInset = insetProjection.TryGetValue(commune.Code, out var proj);
            proj ??= project;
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

            units.Add(new MapUnit(province, commune, sb.ToString(), inInset));
        }

        return new MapLayout(KeyOf(provinces), units, insets.Count > 0, insets, PlaceLabels(units));
    }

    // Chiếu đất liền vào khung (X, Y, W, H), lề 12, rồi tìm góc trống cho từng khung riêng 160 × 140; null khi thiếu góc.
    private static (Func<double, double, (double, double)> Project, List<MapInset>? Insets) PlaceInsets(
        List<(ShapeProvince p, ShapeCommune c)> main, List<(string Code, string Title)> far, double X, double Y, double W, double H)
    {
        const double Pad = 12, BW = 160, BH = 140;
        var (o, l, c, h) = Bounds(main);
        var g = Math.Cos((l + h) / 2 * Math.PI / 180);
        var p = Math.Min((W - (2 * Pad)) / Or1((c - o) * g), (H - (2 * Pad)) / Or1(h - l));
        var v = X + ((W - ((c - o) * g * p)) / 2);
        var top = Y + ((H - ((h - l) * p)) / 2);
        Func<double, double, (double, double)> project = (lon, lat) => (v + ((lon - o) * g * p), top + ((h - lat) * p));
        if (far.Count == 0)
        {
            return (project, []);
        }

        var right = 590d;
        var corners = W < 730
            ? new[] { (right, 535d), (right, 385d), (right, 235d), (right, 85d) }
            : [(right, 535d), (right, 80d), (38d, 535d), (38d, 80d)];
        var points = new List<(double X, double Y)>();
        foreach (var (_, commune) in main)
        {
            foreach (var ring in commune.Rings)
            {
                for (var i = 0; i < ring.Length; i += 2)
                {
                    points.Add(project(ring[i], ring[i + 1]));
                }
            }
        }

        var placed = new List<MapInset>();
        foreach (var (code, title) in far)
        {
            MapInset? hit = null;
            foreach (var (bx, by) in corners)
            {
                var clash = placed.Any(b => bx < b.X + b.W && b.X < bx + BW && by < b.Y + b.H && b.Y < by + BH)
                    || points.Any(pt => pt.X > bx - 6 && pt.X < bx + BW + 6 && pt.Y > by - 6 && pt.Y < by + BH + 6);
                if (!clash)
                {
                    hit = new MapInset(code, title, bx, by, BW, BH);
                    break;
                }
            }

            if (hit is null)
            {
                return (project, null);
            }

            placed.Add(hit);
        }

        return (project, placed);
    }

    // Tên Hoàng Sa, Trường Sa vẽ đúng chỗ: trên khung bao, dòng phụ là tỉnh, thành phố quản lý; có cả hai thì Biển Đông ở giữa.
    private static List<MapLabel> PlaceLabels(List<MapUnit> units)
    {
        var labels = new List<MapLabel>();
        int[]? hs = null, ts = null;
        foreach (var u in units)
        {
            if (u.IsIsland || (u.Commune.Code != HoangSaCode && u.Commune.Code != TruongSaCode))
            {
                continue;
            }

            var box = PathBox(u.Path);
            var title = u.Commune.Code == HoangSaCode ? "Quần đảo Hoàng Sa" : "Quần đảo Trường Sa";
            labels.Add(new MapLabel("islands", title, $"({u.Province.Name})", (box[0] + box[2]) / 2.0, box[1] - 18));
            if (u.Commune.Code == HoangSaCode)
            {
                hs = box;
            }
            else
            {
                ts = box;
            }
        }

        if (hs is not null && ts is not null)
        {
            var x = ((hs[0] + hs[2] + ts[0] + ts[2]) / 4.0) + 30;
            var y = (hs[3] + (ts[1] - 32)) / 2.0;
            labels.Add(new MapLabel("sea", "Biển Đông", null, x, y));
        }

        return labels;
    }

    // Tỷ lệ chiếu của tập xã trong khung 730 × 610, lề 12 (như Create).
    private static double Scale(IEnumerable<(ShapeProvince, ShapeCommune c)> units)
    {
        var (o, l, c, h) = Bounds(units);
        var g = Math.Cos((l + h) / 2 * Math.PI / 180);
        return Math.Min(706 / Or1((c - o) * g), 586 / Or1(h - l));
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
