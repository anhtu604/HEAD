using System.Diagnostics;
using System.IO.Pipes;
using System.Net.Sockets;

namespace Head.App.Tests;

public sealed class SingleInstanceTests : IDisposable
{
    private readonly DirectoryInfo dir = Directory.CreateTempSubdirectory("head-instance-");

    public void Dispose() => dir.Delete(recursive: true);

    [Fact]
    public void Second_instance_on_the_same_data_folder_is_refused()
    {
        var data = Path.Combine(dir.FullName, "data");
        using (var first = SingleInstance.TryAcquire(data, TimeSpan.Zero))
        {
            Assert.NotNull(first);
            Assert.Null(SingleInstance.TryAcquire(data, TimeSpan.Zero));
            Assert.Null(SingleInstance.TryAcquire(data + Path.DirectorySeparatorChar, TimeSpan.Zero));

            // Thư mục dữ liệu khác (--data-dir) chạy song song được.
            using var other = SingleInstance.TryAcquire(Path.Combine(dir.FullName, "other"), TimeSpan.Zero);
            Assert.NotNull(other);
        }

        using var again = SingleInstance.TryAcquire(data, TimeSpan.Zero);
        Assert.NotNull(again);
    }

    [Fact]
    public async Task Restarted_instance_waits_for_the_old_one_to_release()
    {
        var data = Path.Combine(dir.FullName, "data");
        var old = SingleInstance.TryAcquire(data, TimeSpan.Zero)!;
        var waiting = Task.Run(() => SingleInstance.TryAcquire(data, TimeSpan.FromSeconds(10)));
        await Task.Delay(500, TestContext.Current.CancellationToken);
        Assert.False(waiting.IsCompleted);

        old.Release();
        old.Release();
        using var next = await waiting.WaitAsync(TimeSpan.FromSeconds(10), TestContext.Current.CancellationToken);
        Assert.NotNull(next);
        old.Dispose();
    }

    [Fact]
    public async Task Second_launch_asks_the_running_one_to_show_its_window()
    {
        var data = Path.Combine(dir.FullName, "data");
        using var first = SingleInstance.TryAcquire(data, TimeSpan.Zero)!;
        var shown = 0;
        var signal = new SemaphoreSlim(0);
        first.Listen(() =>
        {
            Interlocked.Increment(ref shown);
            signal.Release();
        });

        Assert.True(SingleInstance.SignalRunning(data, TimeSpan.FromSeconds(5)));
        Assert.True(await signal.WaitAsync(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken));

        // Nghe tiếp sau lần đầu.
        Assert.True(SingleInstance.SignalRunning(data, TimeSpan.FromSeconds(5)));
        Assert.True(await signal.WaitAsync(TimeSpan.FromSeconds(5), TestContext.Current.CancellationToken));
        Assert.Equal(2, shown);

        // Đã nhả khóa (khởi động lại để cập nhật) thì thôi nghe.
        first.Release();
        await Task.Delay(300, TestContext.Current.CancellationToken);
        Assert.False(SingleInstance.SignalRunning(data, TimeSpan.FromMilliseconds(500)));
    }

    /// <summary>200 lượt, mỗi lượt một thư mục và hai tín hiệu liên tiếp: bên gửi báo đã gửi thì bên nhận phải thấy.</summary>
    [Fact]
    public async Task Two_signals_in_a_row_are_never_lost()
    {
        const int rounds = 200;
        var watch = Stopwatch.StartNew();
        int refused = 0, lost = 0;
        for (var i = 0; i < rounds; i++)
        {
            var data = Path.Combine(dir.FullName, $"lap-{i}");
            using var first = SingleInstance.TryAcquire(data, TimeSpan.Zero)!;
            var signal = new SemaphoreSlim(0);
            first.Listen(() => signal.Release());
            for (var n = 0; n < 2; n++)
            {
                if (!SingleInstance.SignalRunning(data, Wait)) refused++;
                else if (!await signal.WaitAsync(Wait, TestContext.Current.CancellationToken)) lost++;
            }
        }

        TestContext.Current.SendDiagnosticMessage($"Tín hiệu cửa sổ: {rounds} lượt, mất {lost}, không kết nối được {refused}, {watch.ElapsedMilliseconds} ms, {Environment.OSVersion}");
        Assert.Equal((0, 0), (lost, refused));
    }

    /// <summary>Tín hiệu thứ hai đến khi cửa sổ còn đang được đưa lên: kênh của tín hiệu đầu đóng sau đó không được kéo theo nó.</summary>
    [Fact]
    public async Task Signal_sent_while_the_window_is_still_being_shown_is_kept()
    {
        var data = Path.Combine(dir.FullName, "data");
        using var first = SingleInstance.TryAcquire(data, TimeSpan.Zero)!;
        var entered = new SemaphoreSlim(0);
        using var finish = new ManualResetEventSlim();
        first.Listen(() =>
        {
            entered.Release();
            finish.Wait(TimeSpan.FromSeconds(30));
        });

        Assert.True(SingleInstance.SignalRunning(data, Wait));
        Assert.True(await entered.WaitAsync(Wait, TestContext.Current.CancellationToken));
        var sent = SingleInstance.SignalRunning(data, Wait);
        finish.Set();
        Assert.True(sent);
        Assert.True(await entered.WaitAsync(Wait, TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Broken_senders_and_a_failing_window_do_not_stop_the_listener()
    {
        var data = Path.Combine(dir.FullName, "data");
        using var first = SingleInstance.TryAcquire(data, TimeSpan.Zero)!;
        var signal = new SemaphoreSlim(0);
        first.Listen(() =>
        {
            signal.Release();
            throw new InvalidOperationException("cửa sổ lỗi");
        });

        foreach (var bytes in new[] { "", "sh", "hide\n", "show me" })
        {
            using (var client = new NamedPipeClientStream(".", SingleInstance.PipeName(data), PipeDirection.Out, PipeOptions.CurrentUserOnly))
            {
                await client.ConnectAsync(Wait, TestContext.Current.CancellationToken);
                try
                {
                    client.Write(System.Text.Encoding.ASCII.GetBytes(bytes));
                }
                catch (IOException)
                {
                    // Windows: bên nhận đã đọc đủ và đóng kênh trước khi gửi hết.
                }
            }

            Assert.True(SingleInstance.SignalRunning(data, Wait));
            Assert.True(await signal.WaitAsync(Wait, TestContext.Current.CancellationToken));
            Assert.Equal(0, signal.CurrentCount);
        }
    }

    /// <summary>Khởi động lại để cập nhật: bản cũ thôi nghe hẳn trước khi nhả khóa, bản mới nghe được ngay trên cùng thư mục.</summary>
    [Fact]
    public async Task Restarted_instance_hears_signals_and_the_old_one_does_not()
    {
        var data = Path.Combine(dir.FullName, "data");
        var old = SingleInstance.TryAcquire(data, TimeSpan.Zero)!;
        for (var i = 0; i < 50; i++)
        {
            int oldShown = 0;
            var ready = new SemaphoreSlim(0);
            old.Listen(() => { Interlocked.Increment(ref oldShown); ready.Release(); });
            Assert.True(SingleInstance.SignalRunning(data, Wait));
            Assert.True(await ready.WaitAsync(Wait, TestContext.Current.CancellationToken));
            old.Release();
            Assert.False(SingleInstance.SignalRunning(data, TimeSpan.Zero));

            var next = SingleInstance.TryAcquire(data, TimeSpan.Zero);
            Assert.NotNull(next);
            Assert.Equal(1, oldShown);
            old = next;
        }

        old.Dispose();
    }

    /// <summary>Bản trước tắt ngang trên Linux, macOS để lại tệp socket không ai nghe.</summary>
    [Fact]
    public async Task Socket_left_by_a_killed_instance_is_cleaned_up()
    {
        if (OperatingSystem.IsWindows()) Assert.Skip("Windows không có tệp socket");
        var data = Path.Combine(dir.FullName, "data");
        var socket = Path.Combine(Path.GetTempPath(), "CoreFxPipe_" + SingleInstance.PipeName(data));
        using (var dead = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified))
        {
            // Đổi tên tệp để việc đóng socket ở đây không xóa nó, như khi tiến trình bị tắt ngang.
            dead.Bind(new UnixDomainSocketEndPoint(socket + "x"));
            File.Move(socket + "x", socket);
        }

        Assert.True(File.Exists(socket));
        using var first = SingleInstance.TryAcquire(data, TimeSpan.Zero)!;
        var signal = new SemaphoreSlim(0);
        first.Listen(() => signal.Release());
        Assert.True(await Heard(data, signal));
        Assert.True(await Heard(data, signal));
        first.Release();
        Assert.False(File.Exists(socket));
    }

    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(5);

    private static async Task<bool> Heard(string data, SemaphoreSlim signal) =>
        SingleInstance.SignalRunning(data, Wait) && await signal.WaitAsync(Wait, TestContext.Current.CancellationToken);

    [Fact]
    public void Nothing_running_means_no_signal()
    {
        Assert.False(SingleInstance.SignalRunning(Path.Combine(dir.FullName, "none"), TimeSpan.FromMilliseconds(300)));
    }

    [Fact]
    public void Pipe_name_hides_the_path_and_follows_the_folder()
    {
        var a = SingleInstance.PipeName(Path.Combine(dir.FullName, "a"));
        Assert.Equal(a, SingleInstance.PipeName(Path.Combine(dir.FullName, "a") + Path.DirectorySeparatorChar));
        Assert.NotEqual(a, SingleInstance.PipeName(Path.Combine(dir.FullName, "b")));
        Assert.Matches("^HEAD-[0-9a-f]{24}$", a);
    }

    [Fact]
    public void Restart_arguments_carry_the_flag_once()
    {
        Assert.Equal(["--data-dir", "x", "--restarted"], SingleInstance.RestartArguments(["--data-dir", "x"]));
        Assert.Equal(["--data-dir", "x", "--restarted"], SingleInstance.RestartArguments(["--restarted", "--data-dir", "x"]));
        Assert.True(Options.Parse(["--restarted"]).Restarted);
        Assert.False(Options.Parse([]).Restarted);
    }
}
