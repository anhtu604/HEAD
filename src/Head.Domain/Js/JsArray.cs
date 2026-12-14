using System.Globalization;

namespace Head.Domain.Js;

/// <summary>
/// <c>Array.prototype.sort</c> của V8 (TimSort, <c>third_party/v8/builtins/array-sort.tq</c>). Với hàm so sánh nhất quán,
/// mọi cách sắp ổn định cho cùng kết quả; V8 còn cho kết quả xác định cả khi hàm so sánh không nhất quán (ví dụ
/// <c>compareRankedRows</c> của HEAD 1.0 xét riêng ca chuyển đi, hay "Không rõ" luôn đứng sau kể cả khi so với chính "Không
/// rõ"), nên ở đây chép đủ các bước của V8: độ dài đoạn tối thiểu, tìm đoạn đơn điệu, chèn nhị phân, ngăn xếp đoạn và điều
/// kiện gộp, gộp có galloping (<c>GallopLeft</c>, <c>GallopRight</c>, <c>MergeLow</c>, <c>MergeHigh</c>, ngưỡng
/// <c>minGallop</c> thay đổi). <c>oracle/sort-probes.cjs</c> so với V8 trên mảng ngẫu nhiên và hàm so sánh không nhất quán.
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

        new TimSort<T>(items, compare).Run();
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
}

/// <summary>Trạng thái một lần sắp của V8 (<c>SortState</c>): mảng làm việc, ngăn xếp các đoạn chờ gộp, <c>minGallop</c>.</summary>
internal sealed class TimSort<T>(List<T> work, Comparison<T> compare)
{
    private const int MinGallopWins = 7;
    private readonly List<(int Base, int Length)> runs = [];
    private int minGallop = MinGallopWins;

    public void Run()
    {
        var remaining = work.Count;
        var low = 0;
        var minRunLength = ComputeMinRunLength(remaining);
        while (remaining != 0)
        {
            var currentRunLength = CountAndMakeRun(low, low + remaining);
            if (currentRunLength < minRunLength)
            {
                var forcedRunLength = Math.Min(minRunLength, remaining);
                BinaryInsertionSort(low, low + currentRunLength, low + forcedRunLength);
                currentRunLength = forcedRunLength;
            }

            runs.Add((low, currentRunLength));
            MergeCollapse();
            low += currentRunLength;
            remaining -= currentRunLength;
        }

        MergeForceCollapse();
    }

    private static int ComputeMinRunLength(int nArg)
    {
        var n = nArg;
        var r = 0;
        while (n >= 64)
        {
            r |= n & 1;
            n >>= 1;
        }

        return n + r;
    }

    private int CountAndMakeRun(int lowArg, int high)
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

    private void BinaryInsertionSort(int low, int startArg, int high)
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

    private bool RunInvariantEstablished(int n) =>
        n < 2 || runs[n - 2].Length > runs[n - 1].Length + runs[n].Length;

    private void MergeCollapse()
    {
        while (runs.Count > 1)
        {
            var n = runs.Count - 2;
            if (!RunInvariantEstablished(n + 1) || !RunInvariantEstablished(n))
            {
                if (runs[n - 1].Length < runs[n + 1].Length)
                {
                    --n;
                }

                MergeAt(n);
            }
            else if (runs[n].Length <= runs[n + 1].Length)
            {
                MergeAt(n);
            }
            else
            {
                break;
            }
        }
    }

    private void MergeForceCollapse()
    {
        while (runs.Count > 1)
        {
            var n = runs.Count - 2;
            if (n > 0 && runs[n - 1].Length < runs[n + 1].Length)
            {
                --n;
            }

            MergeAt(n);
        }
    }

    private void MergeAt(int i)
    {
        var stackSize = runs.Count;
        var (baseA, lengthA) = runs[i];
        var (baseB, lengthB) = runs[i + 1];
        runs[i] = (baseA, lengthA + lengthB);
        if (i == stackSize - 3)
        {
            runs[i + 1] = runs[i + 2];
        }

        runs.RemoveAt(stackSize - 1);

        var keyRight = work[baseB];
        var k = GallopRight(work, keyRight, baseA, lengthA, 0);
        baseA += k;
        lengthA -= k;
        if (lengthA == 0)
        {
            return;
        }

        var keyLeft = work[baseA + lengthA - 1];
        lengthB = GallopLeft(work, keyLeft, baseB, lengthB, lengthB - 1);
        if (lengthB == 0)
        {
            return;
        }

        if (lengthA <= lengthB)
        {
            MergeLow(baseA, lengthA, baseB, lengthB);
        }
        else
        {
            MergeHigh(baseA, lengthA, baseB, lengthB);
        }
    }

    // Vị trí chèn key vào array[base .. base+length) (bên trái các phần tử bằng key), bắt đầu dò từ hint.
    private int GallopLeft(IList<T> array, T key, int @base, int length, int hint)
    {
        var lastOfs = 0;
        var offset = 1;
        var order = compare(array[@base + hint], key);
        if (order < 0)
        {
            var maxOfs = length - hint;
            while (offset < maxOfs)
            {
                order = compare(array[@base + hint + offset], key);
                if (order >= 0)
                {
                    break;
                }

                lastOfs = offset;
                offset = (offset << 1) + 1;
                if (offset <= 0)
                {
                    offset = maxOfs;
                }
            }

            if (offset > maxOfs)
            {
                offset = maxOfs;
            }

            lastOfs += hint;
            offset += hint;
        }
        else
        {
            var maxOfs = hint + 1;
            while (offset < maxOfs)
            {
                order = compare(array[@base + hint - offset], key);
                if (order < 0)
                {
                    break;
                }

                lastOfs = offset;
                offset = (offset << 1) + 1;
                if (offset <= 0)
                {
                    offset = maxOfs;
                }
            }

            if (offset > maxOfs)
            {
                offset = maxOfs;
            }

            var tmp = lastOfs;
            lastOfs = hint - offset;
            offset = hint - tmp;
        }

        lastOfs++;
        while (lastOfs < offset)
        {
            var m = lastOfs + ((offset - lastOfs) >> 1);
            order = compare(array[@base + m], key);
            if (order < 0)
            {
                lastOfs = m + 1;
            }
            else
            {
                offset = m;
            }
        }

        return offset;
    }

    // Vị trí chèn key vào array[base .. base+length) (bên phải các phần tử bằng key), bắt đầu dò từ hint.
    private int GallopRight(IList<T> array, T key, int @base, int length, int hint)
    {
        var lastOfs = 0;
        var offset = 1;
        var order = compare(key, array[@base + hint]);
        if (order < 0)
        {
            var maxOfs = hint + 1;
            while (offset < maxOfs)
            {
                order = compare(key, array[@base + hint - offset]);
                if (order >= 0)
                {
                    break;
                }

                lastOfs = offset;
                offset = (offset << 1) + 1;
                if (offset <= 0)
                {
                    offset = maxOfs;
                }
            }

            if (offset > maxOfs)
            {
                offset = maxOfs;
            }

            var tmp = lastOfs;
            lastOfs = hint - offset;
            offset = hint - tmp;
        }
        else
        {
            var maxOfs = length - hint;
            while (offset < maxOfs)
            {
                order = compare(key, array[@base + hint + offset]);
                if (order < 0)
                {
                    break;
                }

                lastOfs = offset;
                offset = (offset << 1) + 1;
                if (offset <= 0)
                {
                    offset = maxOfs;
                }
            }

            if (offset > maxOfs)
            {
                offset = maxOfs;
            }

            lastOfs += hint;
            offset += hint;
        }

        lastOfs++;
        while (lastOfs < offset)
        {
            var m = lastOfs + ((offset - lastOfs) >> 1);
            order = compare(key, array[@base + m]);
            if (order < 0)
            {
                offset = m;
            }
            else
            {
                lastOfs = m + 1;
            }
        }

        return offset;
    }

    private static void Copy(IList<T> source, int srcPos, IList<T> target, int dstPos, int length)
    {
        // Như Copy của V8: chép xuôi khi đích ở trước nguồn, chép ngược khi đích ở sau (vùng chồng nhau).
        if (srcPos < dstPos)
        {
            for (var i = length - 1; i >= 0; i--)
            {
                target[dstPos + i] = source[srcPos + i];
            }
        }
        else
        {
            for (var i = 0; i < length; i++)
            {
                target[dstPos + i] = source[srcPos + i];
            }
        }
    }

    private void MergeLow(int baseA, int lengthAArg, int baseB, int lengthBArg)
    {
        var lengthA = lengthAArg;
        var lengthB = lengthBArg;
        var temp = new T[lengthA];
        Copy(work, baseA, temp, 0, lengthA);
        var dest = baseA;
        var cursorTemp = 0;
        var cursorB = baseB;
        work[dest++] = work[cursorB++];

        if (--lengthB == 0)
        {
            goto Succeed;
        }

        if (lengthA == 1)
        {
            goto CopyB;
        }

        var gallop = minGallop;
        while (true)
        {
            var winsA = 0;
            var winsB = 0;
            while (true)
            {
                var order = compare(work[cursorB], temp[cursorTemp]);
                if (order < 0)
                {
                    work[dest++] = work[cursorB++];
                    ++winsB;
                    --lengthB;
                    winsA = 0;
                    if (lengthB == 0)
                    {
                        goto Succeed;
                    }

                    if (winsB >= gallop)
                    {
                        break;
                    }
                }
                else
                {
                    work[dest++] = temp[cursorTemp++];
                    ++winsA;
                    --lengthA;
                    winsB = 0;
                    if (lengthA == 1)
                    {
                        goto CopyB;
                    }

                    if (winsA >= gallop)
                    {
                        break;
                    }
                }
            }

            ++gallop;
            var firstIteration = true;
            while (winsA >= MinGallopWins || winsB >= MinGallopWins || firstIteration)
            {
                firstIteration = false;
                gallop = Math.Max(1, gallop - 1);
                minGallop = gallop;

                winsA = GallopRight(temp, work[cursorB], cursorTemp, lengthA, 0);
                if (winsA > 0)
                {
                    Copy(temp, cursorTemp, work, dest, winsA);
                    dest += winsA;
                    cursorTemp += winsA;
                    lengthA -= winsA;
                    if (lengthA == 1)
                    {
                        goto CopyB;
                    }

                    // Không thể bằng 0 nếu hàm so sánh nhất quán, nhưng không giả định được điều đó.
                    if (lengthA == 0)
                    {
                        goto Succeed;
                    }
                }

                work[dest++] = work[cursorB++];
                if (--lengthB == 0)
                {
                    goto Succeed;
                }

                winsB = GallopLeft(work, temp[cursorTemp], cursorB, lengthB, 0);
                if (winsB > 0)
                {
                    Copy(work, cursorB, work, dest, winsB);
                    dest += winsB;
                    cursorB += winsB;
                    lengthB -= winsB;
                    if (lengthB == 0)
                    {
                        goto Succeed;
                    }
                }

                work[dest++] = temp[cursorTemp++];
                if (--lengthA == 1)
                {
                    goto CopyB;
                }
            }

            ++gallop;
            minGallop = gallop;
        }

    Succeed:
        if (lengthA > 0)
        {
            Copy(temp, cursorTemp, work, dest, lengthA);
        }

        return;

    CopyB:
        // Phần tử cuối của đoạn A đứng cuối phần gộp.
        Copy(work, cursorB, work, dest, lengthB);
        work[dest + lengthB] = temp[cursorTemp];
    }

    private void MergeHigh(int baseA, int lengthAArg, int baseB, int lengthBArg)
    {
        var lengthA = lengthAArg;
        var lengthB = lengthBArg;
        var temp = new T[lengthB];
        Copy(work, baseB, temp, 0, lengthB);
        var dest = baseB + lengthB - 1;
        var cursorTemp = lengthB - 1;
        var cursorA = baseA + lengthA - 1;
        work[dest--] = work[cursorA--];

        if (--lengthA == 0)
        {
            goto Succeed;
        }

        if (lengthB == 1)
        {
            goto CopyA;
        }

        var gallop = minGallop;
        while (true)
        {
            var winsA = 0;
            var winsB = 0;
            while (true)
            {
                var order = compare(temp[cursorTemp], work[cursorA]);
                if (order < 0)
                {
                    work[dest--] = work[cursorA--];
                    ++winsA;
                    --lengthA;
                    winsB = 0;
                    if (lengthA == 0)
                    {
                        goto Succeed;
                    }

                    if (winsA >= gallop)
                    {
                        break;
                    }
                }
                else
                {
                    work[dest--] = temp[cursorTemp--];
                    ++winsB;
                    --lengthB;
                    winsA = 0;
                    if (lengthB == 1)
                    {
                        goto CopyA;
                    }

                    if (winsB >= gallop)
                    {
                        break;
                    }
                }
            }

            ++gallop;
            var firstIteration = true;
            while (winsA >= MinGallopWins || winsB >= MinGallopWins || firstIteration)
            {
                firstIteration = false;
                gallop = Math.Max(1, gallop - 1);
                minGallop = gallop;

                var k = GallopRight(work, temp[cursorTemp], baseA, lengthA, lengthA - 1);
                winsA = lengthA - k;
                if (winsA > 0)
                {
                    dest -= winsA;
                    cursorA -= winsA;
                    Copy(work, cursorA + 1, work, dest + 1, winsA);
                    lengthA -= winsA;
                    if (lengthA == 0)
                    {
                        goto Succeed;
                    }
                }

                work[dest--] = temp[cursorTemp--];
                if (--lengthB == 1)
                {
                    goto CopyA;
                }

                k = GallopLeft(temp, work[cursorA], 0, lengthB, lengthB - 1);
                winsB = lengthB - k;
                if (winsB > 0)
                {
                    dest -= winsB;
                    cursorTemp -= winsB;
                    Copy(temp, cursorTemp + 1, work, dest + 1, winsB);
                    lengthB -= winsB;
                    if (lengthB == 1)
                    {
                        goto CopyA;
                    }

                    // Không thể bằng 0 nếu hàm so sánh nhất quán, nhưng không giả định được điều đó.
                    if (lengthB == 0)
                    {
                        goto Succeed;
                    }
                }

                work[dest--] = work[cursorA--];
                if (--lengthA == 0)
                {
                    goto Succeed;
                }
            }

            ++gallop;
            minGallop = gallop;
        }

    Succeed:
        if (lengthB > 0)
        {
            Copy(temp, 0, work, dest - (lengthB - 1), lengthB);
        }

        return;

    CopyA:
        // Phần tử đầu của đoạn B đứng đầu phần gộp.
        dest -= lengthA;
        cursorA -= lengthA;
        Copy(work, cursorA + 1, work, dest + 1, lengthA);
        work[dest] = temp[cursorTemp];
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
