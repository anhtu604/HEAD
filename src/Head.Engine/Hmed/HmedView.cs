using System.Text;
using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Geo;
using static Head.Engine.Hmed.HmedText;

namespace Head.Engine.Hmed;

/// <summary>Một lựa chọn của bộ lọc: giá trị, nhãn, chú thích (tỉnh của xã).</summary>
public sealed record HmedOption(string Value, string Label, string Hint = "");

/// <summary>Lựa chọn của sáu bộ lọc nhiều mục trên tab Phân tích HMED (<c>initFilterControls</c>, <c>cascadeCommunes</c>).</summary>
public sealed class HmedFilterOptions
{
    public List<HmedOption> Facilities { get; set; } = [];
    public List<HmedOption> Provinces { get; set; } = [];
    public List<HmedOption> Communes { get; set; } = [];
    public List<HmedOption> Sexes { get; set; } = [];
    public List<HmedOption> Ages { get; set; } = [];
    public List<HmedOption> Risks { get; set; } = [];
}

/// <summary>Một tỉnh chọn được trên bản đồ: khóa tỉnh mới, tên, số BN đang quản lý, có phải tỉnh của cơ sở.</summary>
public sealed record HmedMapProvince(string Key, string Label, int Count, bool Local);

/// <summary>Một xã trong 10 xã nhiều bệnh nhân nhất.</summary>
public sealed record HmedMapTop(string Name, int Count);

/// <summary>
/// Bản đồ xã của tab Phân tích HMED (<c>renderMapSection</c>): số BN đang quản lý theo xã thường trú của một tỉnh, ghép tên xã
/// vào địa giới theo ba mức (tên đủ, bỏ tiền tố, bỏ dấu; tên trùng nhiều xã thì bỏ qua mức đó), thang 5 lớp.
/// </summary>
public sealed class HmedMapView
{
    /// <summary>Các tỉnh có BN đang quản lý (có tỉnh thường trú), theo thứ tự của báo cáo.</summary>
    public List<HmedMapProvince> Provinces { get; set; } = [];

    /// <summary>Khóa tỉnh đang vẽ (tỉnh đã chọn, không thì tỉnh của cơ sở, không thì tỉnh đầu).</summary>
    public string Province { get; set; } = "";

    /// <summary>Tên tỉnh trên địa giới, mã tỉnh (khóa của <c>analysis.mapShapes</c>); rỗng khi không có địa giới của tỉnh.</summary>
    public string ProvinceName { get; set; } = "";

    public string ShapeKey { get; set; } = "";

    /// <summary>Số BN theo mã xã của địa giới (chỉ xã có BN).</summary>
    public Dictionary<string, int> Counts { get; set; } = [];

    public int Matched { get; set; }
    public int Unmatched { get; set; }
    public int CommunesWithPatients { get; set; }
    public int TotalCommunes { get; set; }

    /// <summary>Bước của thang (<c>buildCountLegendScale</c>): lớp 1 đến 4 là 1–bước, …, lớp 5 trên 4 bước.</summary>
    public int Step { get; set; }

    public List<string> Legend { get; set; } = [];
    public List<HmedMapTop> Top { get; set; } = [];
}

/// <summary>Lựa chọn bộ lọc và bản đồ của tab Phân tích HMED, theo HEAD 1.0 (<c>legacy/src/modules/hmed/hmed.js</c>).</summary>
public static class HmedView
{
    private static readonly int[] NiceSteps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
    private static readonly Regex ToneAfter = new("([\u0300\u0301\u0303\u0309\u0323])([a-z\u0302\u0306\u031b]+)", RegexOptions.CultureInvariant);
    private static readonly Regex CommunePrefix = new(@"^(?:xã|phường|thị trấn|đặc khu|x\.|p\.|tt\.)\s+", RegexOptions.CultureInvariant);

    /// <summary>
    /// Lựa chọn của các bộ lọc từ bản ghi đã chuẩn bị: cơ sở (theo tên), tỉnh thường trú ("Không rõ" cuối), giới, nhóm tuổi,
    /// nhóm đối tượng (theo danh mục), xã thường trú của các tỉnh đang chọn (kèm tên tỉnh khi không lọc đúng một tỉnh).
    /// </summary>
    public static HmedFilterOptions Options(HmedPrepared prepared, IReadOnlySet<string>? provinces)
    {
        var items = prepared.Items;
        var facilities = items.Select(r => r.Facility).Distinct(StringComparer.Ordinal).ToList();
        JsArray.Sort(facilities, HmedReporter.CompareVi);
        var provinceList = items.Select(r => r.PermProvDisplay).Distinct(StringComparer.Ordinal).ToList();
        JsArray.Sort(provinceList, (a, b) => a == Unknown ? 1 : b == Unknown ? -1 : HmedReporter.CompareVi(a, b));
        var risks = new HashSet<string>(items.SelectMany(r => r.Risks), StringComparer.Ordinal);

        var communes = new Dictionary<string, HmedOption>(StringComparer.Ordinal);
        var communeOrder = new List<HmedOption>();
        foreach (var r in items)
        {
            if ((provinces is not null && !provinces.Contains(r.PermProvDisplay)) || communes.ContainsKey(r.CommuneKey))
            {
                continue;
            }

            var option = new HmedOption(r.CommuneKey, r.PermCommDisplay, provinces is { Count: 1 } ? "" : HmedReporter.StripProvincePrefix(r.PermProvDisplay));
            communes[r.CommuneKey] = option;
            communeOrder.Add(option);
        }

        JsArray.Sort(communeOrder, (a, b) =>
        {
            if (a.Label == Unknown)
            {
                return 1;
            }

            if (b.Label == Unknown)
            {
                return -1;
            }

            var c = HmedReporter.CompareVi(a.Label, b.Label);
            return c != 0 ? c : HmedReporter.CompareVi(a.Hint, b.Hint);
        });

        static List<HmedOption> Plain(IEnumerable<string> values) => values.Select(v => new HmedOption(v, v)).ToList();
        return new HmedFilterOptions
        {
            Facilities = Plain(facilities),
            Provinces = Plain(provinceList),
            Communes = communeOrder,
            Sexes = Plain(new[] { "Nam", "Nữ", Unknown }.Where(s => items.Any(r => r.Sex == s))),
            Ages = Plain(HmedStatus.AgeBands.Append(Unknown).Where(a => items.Any(r => r.AgeBand == a))),
            Risks = Plain(HmedStatus.RiskAliases.Select(r => r.Label).Where(risks.Contains)),
        };
    }

    /// <summary>
    /// Bản đồ xã của tỉnh <paramref name="province"/> (khóa tỉnh mới); không có hoặc không hợp lệ thì tỉnh của cơ sở, không thì
    /// tỉnh có nhiều BN nhất. Null khi không có BN đang quản lý nào có tỉnh thường trú.
    /// </summary>
    public static HmedMapView? Map(HmedReport report, string? province, CommuneShapes shapes)
    {
        var counts = report.Jurisdiction.ByProvince.Where(p => p.NormKey.Length > 0 && p.Count > 0).ToList();
        if (counts.Count == 0)
        {
            return null;
        }

        var view = new HmedMapView { Provinces = counts.Select(p => new HmedMapProvince(p.NormKey, p.Province, p.Count, p.IsLocal)).ToList() };
        view.Province = counts.Any(p => p.NormKey == province) ? province! : (counts.FirstOrDefault(p => p.IsLocal) ?? counts[0]).NormKey;

        // geo.byNormName: khóa tỉnh mới của tên tỉnh trên địa giới, tỉnh sau đè tỉnh trước.
        ShapeProvince? geo = null;
        foreach (var p in shapes.Provinces)
        {
            if (HmedReporter.ToNewProvinceKey(p.Name) == view.Province)
            {
                geo = p;
            }
        }

        if (geo is null)
        {
            return view;
        }

        view.ProvinceName = geo.Name;
        view.ShapeKey = geo.Code;
        view.TotalCommunes = geo.Communes.Count;

        var exact = new Dictionary<string, int>(StringComparer.Ordinal);
        var noPrefix = new Dictionary<string, int>(StringComparer.Ordinal);
        var ascii = new Dictionary<string, int>(StringComparer.Ordinal);
        const int Ambiguous = -1;
        static void Put(Dictionary<string, int> map, string key, int unit)
        {
            if (key.Length == 0)
            {
                return;
            }

            map[key] = map.TryGetValue(key, out var seen) && seen != unit ? Ambiguous : unit;
        }

        for (var i = 0; i < geo.Communes.Count; i++)
        {
            var (k0, k1, k2) = LookupKeys(geo.Communes[i].Name);
            Put(exact, k0, i);
            Put(noPrefix, k1, i);
            Put(ascii, k2, i);
        }

        int? Lookup(string label)
        {
            var (k0, k1, k2) = LookupKeys(label);
            if (exact.TryGetValue(k0, out var a) && a != Ambiguous)
            {
                return a;
            }

            if (noPrefix.TryGetValue(k1, out var b) && b != Ambiguous)
            {
                return b;
            }

            return ascii.TryGetValue(k2, out var c) && c != Ambiguous ? c : null;
        }

        var unitCounts = new int[geo.Communes.Count];
        foreach (var item in report.Jurisdiction.ByCommune)
        {
            if (item.ProvinceNew != view.Province)
            {
                continue;
            }

            if (Lookup(item.CommuneLabel) is { } u)
            {
                unitCounts[u] += item.Count;
                view.Matched += item.Count;
            }
            else
            {
                view.Unmatched += item.Count;
            }
        }

        var max = 0;
        var top = new List<int>();
        for (var i = 0; i < unitCounts.Length; i++)
        {
            if (unitCounts[i] > 0)
            {
                view.Counts[geo.Communes[i].Code] = unitCounts[i];
                view.CommunesWithPatients++;
                top.Add(i);
                max = Math.Max(max, unitCounts[i]);
            }
        }

        JsArray.Sort(top, (a, b) => unitCounts[a] != unitCounts[b] ? unitCounts[b] - unitCounts[a] : HmedReporter.CompareVi(geo.Communes[a].Name, geo.Communes[b].Name));
        view.Top = top.Take(10).Select(i => new HmedMapTop(geo.Communes[i].Short.Length > 0 ? geo.Communes[i].Short : geo.Communes[i].Name, unitCounts[i])).ToList();

        var rawStep = Math.Max(1, max) / 5.0;
        var step = NiceSteps.FirstOrDefault(n => n >= rawStep);
        view.Step = step > 0 ? step : (int)(Math.Ceiling(rawStep / 1000) * 1000);
        string N(int v) => ViLocale.Number(v);
        view.Legend =
        [
            $"1 – {N(view.Step)}",
            $"{N(view.Step + 1)} – {N(view.Step * 2)}",
            $"{N((view.Step * 2) + 1)} – {N(view.Step * 3)}",
            $"{N((view.Step * 3) + 1)} – {N(view.Step * 4)}",
            $"> {N(view.Step * 4)}",
        ];
        return view;
    }

    /// <summary><c>communeLookupKeys</c>: tên đủ (dấu thanh đặt sau nguyên âm), bỏ tiền tố xã/phường, bỏ dấu.</summary>
    internal static (string Exact, string NoPrefix, string Ascii) LookupKeys(string name)
    {
        var t = NormalizeToneOrder(name);
        var noPrefix = JsString.Trim(CommunePrefix.Replace(t, "", 1));
        return (t, noPrefix, HmedReporter.NormAdmin(name));
    }

    /// <summary><c>normalizeToneOrder</c>: chữ thường, dấu thanh đứng sau các dấu phụ của nguyên âm.</summary>
    internal static string NormalizeToneOrder(string value) =>
        ToneAfter.Replace(JsString.ToLower(Clean(value)).Normalize(NormalizationForm.FormD), "$2$1").Normalize(NormalizationForm.FormC);
}
