using System.Collections;
using System.Globalization;

namespace Head.Domain.Js;

/// <summary>
/// Từ điển khóa chuỗi liệt kê khóa theo thứ tự của đối tượng JS: khóa dạng chỉ số mảng ("0", "2024"; không có số 0 đứng
/// đầu, nhỏ hơn 2^32 − 1) tăng dần trước, các khóa khác theo thứ tự thêm vào. Dùng cho kết quả tổng hợp mà HEAD 1.0 giữ
/// trong đối tượng JS (số theo năm, theo xã…), để thứ tự hiển thị giống hệt.
/// </summary>
public sealed class JsObject<T> : IEnumerable<KeyValuePair<string, T>>
{
    private readonly Dictionary<string, T> values = new(StringComparer.Ordinal);
    private readonly List<string> order = [];

    /// <summary>Số khóa.</summary>
    public int Count => values.Count;

    /// <summary>Khóa có dạng chỉ số mảng của JS.</summary>
    public static bool IsArrayIndex(string key)
    {
        if (key.Length is 0 or > 10 || (key.Length > 1 && key[0] == '0'))
        {
            return false;
        }

        foreach (var c in key)
        {
            if (c is < '0' or > '9')
            {
                return false;
            }
        }

        return ulong.Parse(key, CultureInfo.InvariantCulture) < uint.MaxValue;
    }

    /// <summary>Khóa theo thứ tự của JS.</summary>
    public IEnumerable<string> Keys =>
        order.Where(IsArrayIndex).OrderBy(k => ulong.Parse(k, CultureInfo.InvariantCulture)).Concat(order.Where(k => !IsArrayIndex(k)));

    /// <summary>Giá trị của khóa; khóa không có thì lỗi.</summary>
    public T this[string key]
    {
        get => values[key];
        set
        {
            if (!values.ContainsKey(key))
            {
                order.Add(key);
            }

            values[key] = value;
        }
    }

    public bool ContainsKey(string key) => values.ContainsKey(key);

    public bool TryGetValue(string key, out T value) => values.TryGetValue(key, out value!);

    /// <summary>Giá trị của khóa, chưa có thì tạo (<c>t[e] || (t[e] = …)</c>).</summary>
    public T GetOrAdd(string key, Func<T> create)
    {
        if (!values.TryGetValue(key, out var value))
        {
            value = create();
            this[key] = value;
        }

        return value;
    }

    public IEnumerator<KeyValuePair<string, T>> GetEnumerator() =>
        Keys.Select(k => new KeyValuePair<string, T>(k, values[k])).GetEnumerator();

    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
}

/// <summary>Đếm theo khóa của HEAD 1.0 (<c>mt</c>, <c>Tt</c>).</summary>
public static class JsCounts
{
    /// <summary><c>mt(t, e, n)</c>: cộng <paramref name="n"/> vào khóa.</summary>
    public static void Add(this JsObject<int> counts, string key, int n = 1) =>
        counts[key] = (counts.TryGetValue(key, out var v) ? v : 0) + n;

    /// <summary><c>Tt(t, e, n)</c>: cộng 1 vào khóa con <paramref name="inner"/> của khóa <paramref name="outer"/>.</summary>
    public static void Add(this JsObject<JsObject<int>> counts, string outer, string inner) =>
        counts.GetOrAdd(outer, () => new JsObject<int>()).Add(inner);

    /// <summary><c>_(t, e)</c>: giá trị của khóa, không có thì 0.</summary>
    public static int Get(this JsObject<int>? counts, string key) => counts is not null && counts.TryGetValue(key, out var v) ? v : 0;
}
