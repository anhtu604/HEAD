using System.Globalization;

namespace Head.Domain.Js;

/// <summary>
/// <c>Array.prototype.sort</c> của V8 (TimSort). Với hàm so sánh nhất quán, mọi cách sắp ổn định cho cùng kết quả; V8 còn
/// cho kết quả xác định cả khi hàm so sánh không nhất quán (ví dụ <c>compareRankedRows</c> của HEAD 1.0 xét riêng ca chuyển
/// đi), nên mảng ngắn hơn 64 phần tử chạy đúng nhánh của V8: tìm đoạn đơn điệu đầu mảng rồi chèn nhị phân.
/// </summary>
public static class JsArray
{
    /// <summary>Sắp tại chỗ như <c>array.sort(compare)</c>.</summary>
    public static void Sort<T>(List<T> items, Comparison<T> compare)
    {
        var n = items.Count;
        if (n < 2)
        {
            return;
        }

        if (n >= 64)
        {
            // Mảng dài: TimSort của V8 gộp các đoạn; với hàm so sánh nhất quán, kết quả là thứ tự ổn định.
            var sorted = items.Select((item, index) => (item, index)).ToList();
            sorted.Sort((a, b) =>
            {
                var c = compare(a.item, b.item);
                return c != 0 ? c : a.index.CompareTo(b.index);
            });
            for (var i = 0; i < n; i++)
            {
                items[i] = sorted[i].item;
            }

            return;
        }

        // ComputeMinRunLength(n) = n khi n < 64: một đoạn duy nhất.
        var run = CountAndMakeRun(items, 0, n, compare);
        if (run < n)
        {
            BinaryInsertionSort(items, 0, run, n, compare);
        }
    }

    /// <summary>Bản sao đã sắp (<c>array.slice().sort(compare)</c>).</summary>
    public static List<T> Sorted<T>(IEnumerable<T> items, Comparison<T> compare)
    {
        var list = items.ToList();
        Sort(list, compare);
        return list;
    }

    /// <summary><c>array.sort()</c> không đối số với mảng chuỗi: so theo đơn vị UTF-16.</summary>
    public static List<string> SortedStrings(IEnumerable<string> items) => Sorted(items, string.CompareOrdinal);

    private static int CountAndMakeRun<T>(List<T> work, int lowArg, int high, Comparison<T> compare)
    {
        var low = lowArg + 1;
        if (low == high)
        {
            return 1;
        }

        var runLength = 2;
        var elementLow = work[low];
        var order = compare(elementLow, work[low - 1]);
        var isDescending = order < 0;
        var previous = elementLow;
        for (var idx = low + 1; idx < high; ++idx)
        {
            var current = work[idx];
            order = compare(current, previous);
            if (isDescending ? order >= 0 : order < 0)
            {
                break;
            }

            previous = current;
            ++runLength;
        }

        if (isDescending)
        {
            work.Reverse(lowArg, runLength);
        }

        return runLength;
    }

    private static void BinaryInsertionSort<T>(List<T> work, int low, int startArg, int high, Comparison<T> compare)
    {
        var start = low == startArg ? startArg + 1 : startArg;
        for (; start < high; ++start)
        {
            var left = low;
            var right = start;
            var pivot = work[start];
            while (left < right)
            {
                var mid = left + ((right - left) >> 1);
                if (compare(pivot, work[mid]) < 0)
                {
                    right = mid;
                }
                else
                {
                    left = mid + 1;
                }
            }

            for (var p = start; p > left; --p)
            {
                work[p] = work[p - 1];
            }

            work[left] = pivot;
        }
    }
}

/// <summary>
/// <c>a.localeCompare(b)</c> không chỉ định ngôn ngữ: bộ so sánh ICU gốc (en-US của HEAD 1.0 trùng gốc ở các ký tự này),
/// dấu câu và ký hiệu đứng trước chữ số (khác thứ tự mã ký tự: "|" trước "2").
/// </summary>
public static class JsCollator
{
    private static readonly CompareInfo Root = CultureInfo.InvariantCulture.CompareInfo;

    public static int Compare(string? a, string? b) => Math.Sign(Root.Compare(a ?? "", b ?? "", CompareOptions.None));
}
