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
}

/// <summary>Một phép so đã khai triển vòng lặp: các cột (cột mẫu, dấu) của hai vế.</summary>
public sealed record Tt05Comparison(Tt05Op Op, IReadOnlyList<(int Col, int Sign)> Lhs, IReadOnlyList<(int Col, int Sign)> Rhs);

/// <summary>
/// Một quy tắc kiểm tra. <see cref="Kind"/> "cells": các phép so trên từng dòng đơn vị của <see cref="Sheet"/>; "builtin": do
/// <see cref="Tt05Checker"/> kiểm (cấu trúc tệp, so giữa đơn vị, giữa tệp).
/// </summary>
public sealed record Tt05Rule(
    string Code, Tt05Level Level, string Kind, string? Sheet, string Title, bool Enabled, IReadOnlyList<Tt05Comparison> Comparisons);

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

    public string Version { get; }

    public IReadOnlyList<Tt05Rule> Rules { get; }

    public Tt05Rule? Rule(string code) => Rules.FirstOrDefault(r => r.Code == code);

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
            var comparisons = new List<Tt05Comparison>();
            if (r.TryGetProperty("checks", out var checks))
            {
                foreach (var check in checks.EnumerateArray())
                {
                    comparisons.AddRange(Expand(code, check));
                }
            }

            if (kind == "cells" && (sheet is null || comparisons.Count == 0))
            {
                throw new FormatException($"Quy tắc {code}: thiếu biểu hoặc phép so.");
            }

            rules.Add(new Tt05Rule(code, level, kind, sheet, r.GetProperty("title").GetString()!, enabled, comparisons));
        }

        return new Tt05RuleSet(root.GetProperty("version").GetString()!, rules);
    }

    private static IEnumerable<Tt05Comparison> Expand(string code, JsonElement check)
    {
        var op = check.GetProperty("op").GetString() switch
        {
            "eq" => Tt05Op.Eq,
            "le" => Tt05Op.Le,
            "zero" => Tt05Op.Zero,
            var other => throw new FormatException($"Quy tắc {code}: phép so lạ \"{other}\"."),
        };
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
                lhs.Select(x => Term(code, x, env)).ToList(),
                rhs.Select(x => Term(code, x, env)).ToList());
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

    /// <summary>Một mục của vế: dấu (tiền tố "-") và cột tính từ biểu thức.</summary>
    private static (int Col, int Sign) Term(string code, string text, IReadOnlyDictionary<string, int> env)
    {
        var t = text.Replace(" ", "", StringComparison.Ordinal);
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

        return (col, sign);
    }

    private static Tt05RuleSet LoadDefault()
    {
        using var stream = typeof(Tt05RuleSet).Assembly.GetManifestResourceStream("Head.Engine.Data.tt05-rules.json")
            ?? throw new InvalidOperationException("Thiếu bộ quy tắc nhúng Head.Engine.Data.tt05-rules.json");
        return Load(stream);
    }
}
