using System.Globalization;
using System.Text.Json;

namespace Head.Engine.Tt05;

/// <summary>Mức của quy tắc: lỗi logic, cần rà soát, thông tin.</summary>
public enum Tt05Level
{
    L,
    R,
    T,
}

public enum Tt05Op
{
    /// <summary>Tổng vế trái = tổng vế phải.</summary>
    Eq,

    /// <summary>Tổng vế trái &lt;= tổng vế phải.</summary>
    Le,

    /// <summary>Mọi cột vế trái bằng 0.</summary>
    Zero,

    /// <summary>Tỷ lệ tổng vế trái / tổng vế phải vượt ngưỡng (<see cref="Tt05Comparison.Above"/>) hoặc dưới ngưỡng.</summary>
    Ratio,

    /// <summary>Biến động của cột vế trái so với chính cột đó <see cref="Tt05Comparison.Lag"/> quý trước vượt ngưỡng.</summary>
    Change,
    Relative,
}

/// <summary>
/// Một mục của vế: cột mẫu, dấu, biểu (null là biểu của phép so) và độ trễ (số quý lùi lại, 0 là kỳ đang xét). Mục ở biểu khác
/// hoặc kỳ khác lấy dòng cùng tên đơn vị; không có dòng đó thì phép so bị bỏ qua như ô trống.
/// </summary>
public readonly record struct Tt05Term(int Col, int Sign, string? Sheet = null, int Lag = 0)
{
    /// <summary>Mục nằm ở chính ô đang xét (cùng biểu, cùng kỳ).</summary>
    public bool Local => Sheet is null && Lag == 0;
}

/// <summary>
/// Một phép so đã khai triển vòng lặp, chạy trên từng dòng đơn vị của <see cref="Sheet"/>. <see cref="SameYear"/>: bỏ qua khi một
/// mục lùi sang năm trước. Với <see cref="Tt05Op.Ratio"/>: Lhs là tử số, Rhs là mẫu số, Above là "lớn hơn ngưỡng" (sai thì "nhỏ
/// hơn ngưỡng"). <see cref="Name"/>: tên riêng khi phép so này thành một phát hiện riêng. Với <see cref="Tt05Op.Change"/>: Lhs là một cột, Lag là số quý so lùi, Above false là chỉ xét giảm.
/// </summary>
public sealed record Tt05Comparison(
    Tt05Op Op, string Sheet, IReadOnlyList<Tt05Term> Lhs, IReadOnlyList<Tt05Term> Rhs, bool SameYear = false, bool Above = true, int Lag = 0,
    bool ReportRhs = false, string? Name = null)
{
    /// <summary>Tên ngắn, điều kiện đúng và câu nói mức lệch riêng của phép so; null thì dùng của quy tắc.</summary>
    public string? Short { get; init; }
    public string? Must { get; init; }
    public string? Say { get; init; }

    /// <summary>
    /// Cột ô báo lỗi trên dòng đang xét: mục đầu tiên nằm ở chính dòng này, xét vế trái trước (vế phải trước nếu
    /// <see cref="ReportRhs"/>, khai báo "report": "rhs").
    /// </summary>
    public int ReportCol =>
        (ReportRhs ? Rhs.Concat(Lhs) : Lhs.Concat(Rhs)).FirstOrDefault(t => t.Local, Lhs[0]).Col;
}

/// <summary>
/// Một quy tắc kiểm tra. <see cref="Kind"/> "cells": các phép so trên từng dòng đơn vị của <see cref="Sheet"/>; "builtin": do
/// <see cref="Tt05Checker"/> kiểm (cấu trúc tệp, so giữa đơn vị, giữa tệp).
/// </summary>
/// <remarks>
/// <see cref="Threshold"/> và <see cref="MinDenominator"/> dùng cho phép so tỷ lệ, biến động (và quy tắc builtin B4-10): ngưỡng là
/// phân số (0,1 là 10%), mẫu số (hoặc số kỳ trước) nhỏ hơn MinDenominator thì không xét. Chỉnh được theo máy (QĐ-T55).
/// </remarks>
public sealed record Tt05Rule(
    string Code, Tt05Level Level, string Kind, string? Sheet, string Title, bool Enabled, IReadOnlyList<Tt05Comparison> Comparisons,
    double? Threshold = null, double MinDenominator = 0, string ConditionTemplate = "", string AdviceTemplate = "")
{
    internal Tt05Explanation Template { get; init; } = new("review", Title, "", "", "", "");
    public Tt05Explanation Explanation => Template.Format(Threshold, MinDenominator);
    public string Condition => Format(ConditionTemplate);
    public string Advice => Format(AdviceTemplate);
    public string Limit => Percent(Threshold);
    public string DefaultLimit => Percent(DefaultThreshold);
    internal static string Percent(double? value) => (value * 100)?.ToString("0.####", Vietnamese) + "%";
    private static readonly CultureInfo Vietnamese = new("vi-VN");
    public string Format(string text) => text.Replace("{threshold}", Limit, StringComparison.Ordinal)
        .Replace("{minimum}", MinDenominator.ToString(CultureInfo.InvariantCulture), StringComparison.Ordinal);

    /// <summary>Ngưỡng mặc định trong bộ quy tắc, để so khi người dùng đã chỉnh.</summary>
    public double? DefaultThreshold { get; init; } = Threshold;

    public double DefaultMinDenominator { get; init; } = MinDenominator;

    /// <summary>Ngưỡng hoặc mẫu số tối thiểu đang khác bộ quy tắc gốc.</summary>
    public bool ThresholdChanged => Threshold != DefaultThreshold || MinDenominator != DefaultMinDenominator;
}

/// <summary>
/// Bộ quy tắc TT05 lấy từ dữ liệu (<c>Data/tt05-rules.json</c>), không viết cứng trong mã: đổi mức, bật tắt hay sửa công thức chỉ
/// cần sửa tệp dữ liệu. Công thức cột là biểu thức cộng trừ của số nguyên, biến vòng lặp và tích số nguyên với biến
/// ("b+6+k", "3+3*k"); tiền tố "-" ở một mục là trừ mục đó.
/// </summary>
public sealed class Tt05RuleSet
{
    private static readonly Lazy<Tt05RuleSet> Embedded = new(LoadDefault);

    private Tt05RuleSet(string version, IReadOnlyList<Tt05Rule> rules)
    {
        Version = version;
        Rules = rules;
    }

    public static Tt05RuleSet Default => Embedded.Value;

    /// <summary>
    /// Bộ quy tắc cho một tệp. Tệp xã dùng thêm hai quy tắc XA, bỏ phép kiểm chỉ hợp với tệp tỉnh trở lên, và bỏ phép kiểm dựa vào
    /// Bảng 7 khi tệp không có bảng này. Tệp tuyến khác giữ nguyên bộ quy tắc.
    /// </summary>
    public Tt05RuleSet For(Tt05Workbook workbook) => workbook.Commune is null ? this
        : ForCommune(workbook.Sheet(Tt05Communes.EarlyDiagnosis) is { Status: Tt05SheetStatus.Ok });

    public Tt05RuleSet ForCommune(bool earlyDiagnosis = false)
    {
        static bool Uses(Tt05Comparison c) => c.Sheet == Tt05Communes.EarlyDiagnosis || c.Lhs.Concat(c.Rhs).Any(t => t.Sheet == Tt05Communes.EarlyDiagnosis);
        var own = CommuneRules.Value;
        return new(Version, [.. Rules
            .Where(r => r.Code is not ("S-04" or "S-08" or "B4-10" or "B4-06b" or "B7-05" or "B9-02") && (earlyDiagnosis || !r.Comparisons.Any(Uses)))
            .Select(r => own.Rule(r.Code) is { } text ? r with { Title = text.Title, ConditionTemplate = text.ConditionTemplate, AdviceTemplate = text.AdviceTemplate, Template = text.Template } : r),
            .. own.Rules.Where(r => r.Code.StartsWith("XA-", StringComparison.Ordinal))]);
    }

    private static readonly Lazy<Tt05RuleSet> CommuneRules = new(() =>
    {
        using var stream = Tt05Catalog.Resource("tt05-rules-xa.json");
        return Load(stream);
    });

    public string Version { get; }

    public IReadOnlyList<Tt05Rule> Rules { get; }

    public Tt05Rule? Rule(string code) => Rules.FirstOrDefault(r => r.Code == code);

    /// <summary>Bản sao với ngưỡng và mẫu số tối thiểu của một số quy tắc đổi (Cài đặt của từng máy, QĐ-T55).</summary>
    public Tt05RuleSet WithThresholds(IReadOnlyDictionary<string, (double? Threshold, double? MinDenominator)> changes) =>
        new(Version, Rules.Select(r => changes.TryGetValue(r.Code, out var c) && r.Threshold is not null
            ? r with { Threshold = c.Threshold ?? r.Threshold, MinDenominator = c.MinDenominator ?? r.MinDenominator }
            : r).ToList());

    /// <summary>Các quy tắc đang dùng ngưỡng khác bộ quy tắc gốc.</summary>
    public IEnumerable<Tt05Rule> ChangedThresholds => Rules.Where(r => r.ThresholdChanged);

    /// <summary>Bản sao với mức, bật tắt của một số quy tắc đổi (ví dụ theo ý kiến người phụ trách chuyên môn).</summary>
    public Tt05RuleSet With(IReadOnlyDictionary<string, (Tt05Level? Level, bool? Enabled)> changes) =>
        new(Version, Rules.Select(r => changes.TryGetValue(r.Code, out var c)
            ? r with { Level = c.Level ?? r.Level, Enabled = c.Enabled ?? r.Enabled }
            : r).ToList());

    public static Tt05RuleSet Load(Stream json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;
        var rules = new List<Tt05Rule>();
        var codes = new HashSet<string>(StringComparer.Ordinal);
        foreach (var r in root.GetProperty("rules").EnumerateArray())
        {
            var code = r.GetProperty("code").GetString()!;
            if (!codes.Add(code))
            {
                throw new FormatException("Trùng mã quy tắc " + code);
            }

            var level = Enum.Parse<Tt05Level>(r.GetProperty("level").GetString()!);
            var kind = r.GetProperty("kind").GetString()!;
            var sheet = r.TryGetProperty("sheet", out var s) ? s.GetString() : null;
            var enabled = !r.TryGetProperty("enabled", out var e) || e.GetBoolean();
            double? threshold = r.TryGetProperty("threshold", out var th) ? th.GetDouble() : null;
            var minDen = r.TryGetProperty("minDen", out var md) ? md.GetDouble() : 0;
            var comparisons = new List<Tt05Comparison>();
            if (r.TryGetProperty("checks", out var checks))
            {
                foreach (var check in checks.EnumerateArray())
                {
                    var checkSheet = check.TryGetProperty("sheet", out var cs) ? cs.GetString() : sheet;
                    if (checkSheet is null)
                    {
                        throw new FormatException($"Quy tắc {code}: phép so không có biểu.");
                    }

                    comparisons.AddRange(Expand(code, checkSheet, check));
                }
            }

            if (kind == "cells" && comparisons.Count == 0)
            {
                throw new FormatException($"Quy tắc {code}: thiếu phép so.");
            }

            if (comparisons.Any(c => c.Op is Tt05Op.Ratio or Tt05Op.Change or Tt05Op.Relative) && threshold is null)
            {
                throw new FormatException($"Quy tắc {code}: phép so tỷ lệ cần ngưỡng.");
            }

            rules.Add(new Tt05Rule(code, level, kind, sheet, r.GetProperty("title").GetString()!, enabled, comparisons, threshold, minDen,
                r.TryGetProperty("condition", out var condition) ? condition.GetString()! : "",
                r.TryGetProperty("advice", out var advice) ? advice.GetString()! : "") { Template = Tt05Explanation.Read(r) });
        }

        return new Tt05RuleSet(root.GetProperty("version").GetString()!, rules);
    }

    private static IEnumerable<Tt05Comparison> Expand(string code, string sheet, JsonElement check)
    {
        var op = check.GetProperty("op").GetString() switch
        {
            "eq" => Tt05Op.Eq,
            "le" => Tt05Op.Le,
            "zero" => Tt05Op.Zero,
            "ratio" => Tt05Op.Ratio,
            "relative" => Tt05Op.Relative,
            "change" => Tt05Op.Change,
            var other => throw new FormatException($"Quy tắc {code}: phép so lạ \"{other}\"."),
        };
        var sameYear = check.TryGetProperty("sameYear", out var sy) && sy.GetBoolean();
        var above = !check.TryGetProperty("cmp", out var cmp) || cmp.GetString() switch
        {
            "gt" => true,
            "lt" => false,
            "down" => false,
            var other => throw new FormatException($"Quy tắc {code}: so sánh lạ \"{other}\"."),
        };
        var lag = check.TryGetProperty("lag", out var lg) ? lg.GetInt32() : 0;
        var reportRhs = check.TryGetProperty("report", out var rep) && rep.GetString() == "rhs";
        if (op == Tt05Op.Change && lag < 1)
        {
            throw new FormatException($"Quy tắc {code}: phép so biến động cần lag từ 1.");
        }
        var lhs = check.GetProperty("lhs").EnumerateArray().Select(x => x.GetString()!).ToList();
        var rhs = check.TryGetProperty("rhs", out var rr) ? rr.EnumerateArray().Select(x => x.GetString()!).ToList() : [];
        var loops = new List<(string Name, int[] Values)>();
        if (check.TryGetProperty("for", out var f))
        {
            foreach (var p in f.EnumerateObject())
            {
                loops.Add((p.Name, p.Value.EnumerateArray().Select(v => v.GetInt32()).ToArray()));
            }
        }

        foreach (var env in Combinations(loops, 0, new Dictionary<string, int>(StringComparer.Ordinal)))
        {
            yield return new Tt05Comparison(
                op,
                sheet,
                lhs.Select(x => Term(code, x, env)).ToList(),
                rhs.Select(x => Term(code, x, env)).ToList(),
                sameYear,
                above,
                lag,
                reportRhs,
                check.TryGetProperty("name", out var own) ? own.GetString() : null)
            {
                Short = check.TryGetProperty("short", out var brief) ? brief.GetString() : null,
                Must = check.TryGetProperty("must", out var must) ? must.GetString() : null,
                Say = check.TryGetProperty("say", out var say) ? say.GetString() : null,
            };
        }
    }

    private static IEnumerable<Dictionary<string, int>> Combinations(List<(string Name, int[] Values)> loops, int i, Dictionary<string, int> env)
    {
        if (i == loops.Count)
        {
            yield return new Dictionary<string, int>(env, StringComparer.Ordinal);
            yield break;
        }

        foreach (var v in loops[i].Values)
        {
            env[loops[i].Name] = v;
            foreach (var e in Combinations(loops, i + 1, env))
            {
                yield return e;
            }
        }
    }

    /// <summary>
    /// Một mục của vế: dấu (tiền tố "-"), biểu (tiền tố "Bảng n!"), cột tính từ biểu thức và độ trễ (hậu tố "@-k": k quý trước).
    /// </summary>
    private static Tt05Term Term(string code, string text, IReadOnlyDictionary<string, int> env)
    {
        var t = text.Trim();
        string? sheet = null;
        var bang = t.IndexOf('!', StringComparison.Ordinal);
        var neg0 = t.StartsWith('-');
        if (bang >= 0)
        {
            sheet = t[(neg0 ? 1 : 0)..bang].Trim();
            t = (neg0 ? "-" : "") + t[(bang + 1)..];
        }

        var lag = 0;
        var at = t.IndexOf('@', StringComparison.Ordinal);
        if (at >= 0)
        {
            lag = -int.Parse(t[(at + 1)..], NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture);
            t = t[..at];
            if (lag < 1)
            {
                throw new FormatException($"Quy tắc {code}: độ trễ phải là \"@-k\" với k từ 1 (\"{text}\").");
            }
        }

        t = t.Replace(" ", "", StringComparison.Ordinal);
        var sign = 1;
        if (t.StartsWith('-'))
        {
            sign = -1;
            t = t[1..];
        }

        var col = 0;
        foreach (var part in t.Replace("-", "+-", StringComparison.Ordinal).Split('+', StringSplitOptions.RemoveEmptyEntries))
        {
            var neg = part.StartsWith('-');
            var body = neg ? part[1..] : part;
            var value = 1;
            foreach (var factor in body.Split('*'))
            {
                value *= int.TryParse(factor, NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n
                    : env.TryGetValue(factor, out var v) ? v
                    : throw new FormatException($"Quy tắc {code}: không hiểu \"{text}\".");
            }

            col += neg ? -value : value;
        }

        return new Tt05Term(col, sign, sheet, lag);
    }

    private static Tt05RuleSet LoadDefault()
    {
        using var stream = typeof(Tt05RuleSet).Assembly.GetManifestResourceStream("Head.Engine.Data.tt05-rules.json")
            ?? throw new InvalidOperationException("Thiếu bộ quy tắc nhúng Head.Engine.Data.tt05-rules.json");
        return Load(stream);
    }
}
