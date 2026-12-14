using System.Text.Json;
using Head.Domain.Js;

namespace Head.Parity.Tests;

/// <summary>
/// <see cref="JsArray.Sort{T}"/> cho cùng thứ tự với <c>Array.prototype.sort</c> của V8 (<c>oracle/sort-probes.cjs</c>): mảng
/// 2 đến 2.000 phần tử, bốn dạng dữ liệu, một hàm so sánh nhất quán và ba hàm không nhất quán (chép đúng từ probe).
/// </summary>
public sealed class JsArrayParityTests
{
    private const int Unknown = -1;

    private static readonly Dictionary<string, Comparison<(int Id, int K)>> Comparators = new(StringComparer.Ordinal)
    {
        ["key"] = (a, b) => a.K - b.K,
        ["unknownLast"] = (a, b) => a.K == Unknown ? 1 : b.K == Unknown ? -1 : a.K - b.K,
        ["leftOnly"] = (a, b) => (a.K % 3) - 1,
        ["pair"] = (a, b) => ((a.Id * 7919 + b.Id * 104729) % 3) - 1,
    };

    [Fact]
    public void Sort_matches_v8_for_consistent_and_inconsistent_comparators()
    {
        var root = Oracle.Load("sort.oracle.json");
        var failures = new List<string>();
        var count = 0;
        foreach (var c in root.GetProperty("cases").EnumerateArray())
        {
            var name = c.GetProperty("comparator").GetString()!;
            var keys = c.GetProperty("keys").EnumerateArray().Select(k => k.GetInt32()).ToList();
            var items = keys.Select((k, id) => (Id: id, K: k)).ToList();
            JsArray.Sort(items, Comparators[name]);
            var expected = c.GetProperty("order").EnumerateArray().Select(x => x.GetInt32()).ToList();
            if (!expected.SequenceEqual(items.Select(x => x.Id)))
            {
                failures.Add($"{name}, {c.GetProperty("shape").GetString()}, {keys.Count} phần tử");
            }

            count++;
        }

        Assert.True(count > 300);
        Assert.True(failures.Count == 0, $"Lệch {failures.Count}/{count} lượt: {string.Join("; ", failures.Take(10))}");
    }
}
