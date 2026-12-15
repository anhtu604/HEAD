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
