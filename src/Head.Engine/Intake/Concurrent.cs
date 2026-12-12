using System.Runtime.ExceptionServices;

namespace Head.Engine.Intake;

/// <summary>
/// Chạy song song các bước thuần (không ghi trạng thái chung) mà vẫn cho kết quả và lỗi như khi chạy tuần tự: kết quả
/// giữ thứ tự đầu vào; khi có lỗi, ném lại đúng lỗi mà bản tuần tự gặp trước tiên (lỗi gốc, không bọc AggregateException).
/// </summary>
internal static class Concurrent
{
    /// <summary>Ánh xạ từng phần tử, song song, kết quả theo thứ tự; lỗi của phần tử có chỉ số nhỏ nhất được ném lại.</summary>
    public static TOut[] Map<TIn, TOut>(IReadOnlyList<TIn> items, Func<TIn, int, TOut> map)
    {
        var result = new TOut[items.Count];
        if (items.Count < 256)
        {
            for (var i = 0; i < items.Count; i++)
            {
                result[i] = map(items[i], i);
            }

            return result;
        }

        var errors = new Exception?[items.Count];
        var failed = false;
        Parallel.For(0, items.Count, i =>
        {
            try
            {
                result[i] = map(items[i], i);
            }
            catch (Exception ex)
            {
                errors[i] = ex;
                Volatile.Write(ref failed, true);
            }
        });

        if (Volatile.Read(ref failed))
        {
            ExceptionDispatchInfo.Capture(errors.First(e => e is not null)!).Throw();
        }

        return result;
    }

    /// <summary>Kết quả của một tác vụ; lỗi gốc được ném lại (bỏ lớp AggregateException của Task và của t.Result).</summary>
    public static T Get<T>(Task<T> task)
    {
        try
        {
            return task.GetAwaiter().GetResult();
        }
        catch (AggregateException ex)
        {
            ExceptionDispatchInfo.Capture(ex.Flatten().InnerExceptions[0]).Throw();
            throw;
        }
    }
}
