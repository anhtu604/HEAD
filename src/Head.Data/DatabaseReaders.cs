using System.Diagnostics;
using Microsoft.Data.Sqlite;

namespace Head.Data;

/// <summary>
/// Kết nối chỉ đọc riêng cho luồng nền (D01, thiết kế mục 10.4.1). Mở bằng cùng khóa với kết nối chính, cùng tệp ở chế độ
/// WAL, <c>PRAGMA query_only</c>; chỉ một luồng dùng, mở ngay trước lần đọc và đóng ngay sau đó (không giữ lâu: một kết nối
/// đang mở, dù rảnh, cũng chặn việc đổi chế độ nhật ký khi nạp tệp). <see cref="Revoked"/> bị hủy khi kết nối chính đóng
/// (khóa phiên) hoặc khi có lần ghi lớn: vòng đọc phải dừng, câu lệnh đang chạy bị ngắt (<c>sqlite3_interrupt</c>).
/// </summary>
public sealed class DatabaseReader : IDisposable
{
    private readonly DatabaseReaders owner;
    private readonly CancellationTokenSource revoked = new();
    private SqliteConnection? connection;

    internal DatabaseReader(DatabaseReaders owner, SqliteConnection connection)
    {
        this.owner = owner;
        this.connection = connection;
    }

    /// <summary>Bị hủy khi kết nối chính đóng hoặc khi có lần ghi lớn cần dùng riêng tệp.</summary>
    public CancellationToken Revoked => revoked.Token;

    /// <summary>Đã bị thu hồi (khóa phiên hoặc lần ghi lớn) trước khi đọc xong.</summary>
    public bool IsRevoked => revoked.IsCancellationRequested;

    /// <summary>Kho bộ dữ liệu trên kết nối đọc này (chỉ dùng các hàm đọc).</summary>
    public SettingsStore Settings => new(connection ?? throw new ObjectDisposedException(nameof(DatabaseReader)));

    public DatasetStore Datasets => new(connection ?? throw new ObjectDisposedException(nameof(DatabaseReader)));

    /// <summary>Gọi từ luồng khác: báo dừng và ngắt câu lệnh đang chạy. An toàn khi gọi nhiều lần, kể cả khi đã đóng.</summary>
    internal void Revoke()
    {
        lock (revoked)
        {
            if (revoked.IsCancellationRequested)
            {
                return;
            }

            revoked.Cancel();
            if (connection is { } c && c.Handle is { } handle)
            {
                // sqlite3_interrupt an toàn khi gọi từ luồng khác lúc kết nối đang chạy câu lệnh.
                SQLitePCL.raw.sqlite3_interrupt(handle);
            }
        }
    }

    public void Dispose()
    {
        SqliteConnection? c;
        lock (revoked)
        {
            c = connection;
            connection = null;
        }

        if (c is null)
        {
            return;
        }

        var start = Stopwatch.GetTimestamp();
        c.Close();
        c.Dispose();
        owner.Remove(this, Stopwatch.GetElapsedTime(start));
    }
}

/// <summary>
/// Số đo của một lần thu hồi các kết nối đọc (D01): <paramref name="Readers"/> kết nối đang mở; <paramref name="Wait"/> là cả
/// thời gian chờ chúng đóng, gồm <paramref name="Close"/> (tổng thời gian <c>Close</c> của các kết nối đọc). Phần còn lại
/// (<see cref="InterruptWait"/>) là lúc chờ lần đọc thấy cờ hủy hoặc câu lệnh bị <c>sqlite3_interrupt</c> trả về.
/// </summary>
public readonly record struct ReaderRevokeTimings(int Readers, TimeSpan Wait, TimeSpan Close)
{
    public TimeSpan InterruptWait => Wait > Close ? Wait - Close : TimeSpan.Zero;
}

/// <summary>
/// Sổ theo dõi các kết nối đọc của một <see cref="HeadDatabase"/>. Hai quy tắc:
/// <list type="bullet">
/// <item>Lần ghi lớn (<see cref="Exclusive"/>, dùng khi nạp tệp: đổi WAL sang DELETE cần dùng riêng tệp) thu hồi mọi kết nối
/// đọc đang mở, chờ chúng đóng, và không cho mở kết nối mới cho đến khi ghi xong.</item>
/// <item>Đóng CSDL (<see cref="Close"/>, khi khóa phiên) thu hồi và chờ các kết nối đọc đóng trước, để kết nối chính là kết
/// nối cuối cùng (SQLite checkpoint và xóa tệp WAL) và tệp không còn bị giữ khi đặt lại ứng dụng.</item>
/// </list>
/// Không giữ khóa nào trong lúc chờ, ngoài khóa nội bộ của sổ (Monitor.Wait nhả khóa đó).
/// </summary>
public sealed class DatabaseReaders
{
    /// <summary>Thời gian chờ tối đa để kết nối đọc bị thu hồi tự đóng (thường dưới 1 ms: câu lệnh bị ngắt ngay).</summary>
    internal static readonly TimeSpan RevokeWait = TimeSpan.FromSeconds(5);

    private readonly string path;
    private readonly HashSet<DatabaseReader> active = [];
    // Monitor (không phải System.Threading.Lock): cần Wait/PulseAll.
    private readonly object sync = new();
    private int writers;
    private bool closed;
    private TimeSpan closing;

    internal DatabaseReaders(string path) => this.path = path;

    /// <summary>Số kết nối đọc đang mở (kiểm thử).</summary>
    public int ActiveCount
    {
        get
        {
            lock (sync)
            {
                return active.Count;
            }
        }
    }

    /// <summary>
    /// Mở một kết nối đọc bằng <paramref name="key"/>; đang có lần ghi lớn thì trả về null (gọi <see cref="WaitForWriters"/>
    /// rồi thử lại, ngoài mọi khóa khác). CSDL đã đóng thì ném <see cref="ObjectDisposedException"/>.
    /// </summary>
    public DatabaseReader? TryOpen(ReadOnlySpan<byte> key)
    {
        lock (sync)
        {
            ObjectDisposedException.ThrowIf(closed, this);
            if (writers > 0)
            {
                return null;
            }

            var reader = new DatabaseReader(this, EncryptedDatabase.OpenReader(path, key));
            active.Add(reader);
            return reader;
        }
    }

    /// <summary>Chờ lần ghi lớn đang chạy xong (hoặc CSDL đóng), tối đa <paramref name="timeout"/>.</summary>
    public void WaitForWriters(TimeSpan timeout)
    {
        var until = DateTime.UtcNow + timeout;
        lock (sync)
        {
            while (writers > 0 && !closed)
            {
                var left = until - DateTime.UtcNow;
                if (left <= TimeSpan.Zero || !Monitor.Wait(sync, left))
                {
                    return;
                }
            }
        }
    }

    /// <summary>Lần ghi lớn: thu hồi và chờ mọi kết nối đọc đóng; trong phạm vi trả về, không mở được kết nối đọc mới.</summary>
    public IDisposable Exclusive()
    {
        lock (sync)
        {
            writers++;
            RevokeAndWaitLocked();
        }

        return new WriterScope(this);
    }

    /// <summary>Khi đóng CSDL: thu hồi và chờ mọi kết nối đọc đóng; sau đó không mở được kết nối đọc nào nữa.</summary>
    internal ReaderRevokeTimings Close()
    {
        lock (sync)
        {
            closed = true;
            var timings = RevokeAndWaitLocked();
            Monitor.PulseAll(sync);
            return timings;
        }
    }

    internal void Remove(DatabaseReader reader, TimeSpan closeTime)
    {
        lock (sync)
        {
            active.Remove(reader);
            closing += closeTime;
            Monitor.PulseAll(sync);
        }
    }

    private ReaderRevokeTimings RevokeAndWaitLocked()
    {
        var start = Stopwatch.GetTimestamp();
        var count = active.Count;
        closing = TimeSpan.Zero;
        foreach (var r in active)
        {
            r.Revoke();
        }

        var until = DateTime.UtcNow + RevokeWait;
        while (active.Count > 0)
        {
            var left = until - DateTime.UtcNow;
            if (left <= TimeSpan.Zero || !Monitor.Wait(sync, left))
            {
                break;
            }
        }

        return new ReaderRevokeTimings(count, Stopwatch.GetElapsedTime(start), closing);
    }

    private sealed class WriterScope(DatabaseReaders owner) : IDisposable
    {
        private int disposed;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref disposed, 1) != 0)
            {
                return;
            }

            lock (owner.sync)
            {
                owner.writers--;
                Monitor.PulseAll(owner.sync);
            }
        }
    }
}
