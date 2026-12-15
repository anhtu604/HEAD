using System.Buffers.Binary;

namespace Head.App.Tests;

/// <summary>Icon của HEAD (tools/icon/make_icons.py): đủ cỡ cho Windows, được chép kèm tệp chạy và cửa sổ tìm thấy.</summary>
public sealed class AppIconTests
{
    private static string Asset(string name) => Path.Combine(AppContext.BaseDirectory, "Assets", name);

    [Fact]
    public void Ico_has_every_windows_size()
    {
        var bytes = File.ReadAllBytes(Asset("head.ico"));
        Assert.Equal(0, BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(0)));
        Assert.Equal(1, BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(2)));
        var count = BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(4));
        var sizes = new List<int>();
        for (var i = 0; i < count; i++)
        {
            var entry = bytes.AsSpan(6 + i * 16);
            sizes.Add(entry[0] == 0 ? 256 : entry[0]);
            var length = BinaryPrimitives.ReadInt32LittleEndian(entry[8..]);
            var offset = BinaryPrimitives.ReadInt32LittleEndian(entry[12..]);
            Assert.True(offset + length <= bytes.Length, $"cỡ {sizes[^1]} vượt cuối tệp");
        }

        Assert.Equal([16, 20, 24, 32, 40, 48, 64, 128, 256], sizes.Order());
    }

    [Fact]
    public void Png_is_256_square()
    {
        var bytes = File.ReadAllBytes(Asset("head.png"));
        Assert.Equal("\u0089PNG", string.Concat(bytes.Take(4).Select(b => (char)b)));
        Assert.Equal(256, BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(16)));
        Assert.Equal(256, BinaryPrimitives.ReadInt32BigEndian(bytes.AsSpan(20)));
    }

    [Fact]
    public void Window_finds_the_icon()
    {
        var icon = Program.AppIcon(AppContext.BaseDirectory);
        if (OperatingSystem.IsWindows())
        {
            Assert.Equal(Asset("head.ico"), icon);
        }
        else if (OperatingSystem.IsLinux())
        {
            Assert.Equal(Asset("head.png"), icon);
        }
        else
        {
            Assert.Null(icon);
        }
    }

    /// <summary>Bản một tệp không có thư mục Assets: icon nhúng được ghi ra thư mục tạm, cùng nội dung với tệp gốc.</summary>
    [Fact]
    public void Single_file_build_writes_the_embedded_icon()
    {
        var empty = Directory.CreateTempSubdirectory("head-icon-");
        try
        {
            var extract = Path.Combine(empty.FullName, "tmp");
            var icon = Program.AppIcon(empty.FullName, extract);
            if (OperatingSystem.IsMacOS())
            {
                Assert.Null(icon);
                return;
            }

            var name = OperatingSystem.IsWindows() ? "head.ico" : "head.png";
            Assert.Equal(Path.Combine(extract, name), icon);
            Assert.Equal(File.ReadAllBytes(Asset(name)), File.ReadAllBytes(icon!));
            Assert.Null(Program.AppIcon(empty.FullName));
        }
        finally
        {
            empty.Delete(recursive: true);
        }
    }
}
