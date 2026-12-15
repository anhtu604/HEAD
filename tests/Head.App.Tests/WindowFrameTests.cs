namespace Head.App.Tests;

/// <summary>Khung cửa sổ tự vẽ (thanh tiêu đề, phương án A): lệnh cầu nối và nền tảng dùng thanh tiêu đề riêng.</summary>
public sealed class WindowFrameTests
{
    [Theory]
    [InlineData("window.state")]
    [InlineData("window.minimize")]
    [InlineData("window.toggleMaximize")]
    [InlineData("window.close")]
    [InlineData("window.drag")]
    [InlineData("window.resize")]
    public void Handles_window_methods(string method) => Assert.True(WindowFrame.Handles(method));

    [Theory]
    [InlineData("window.move")]
    [InlineData("host.info")]
    [InlineData("")]
    public void Ignores_other_methods(string method) => Assert.False(WindowFrame.Handles(method));

    [Fact]
    public void Custom_frame_only_on_Windows() => Assert.Equal(OperatingSystem.IsWindows(), WindowFrame.Custom);
}
