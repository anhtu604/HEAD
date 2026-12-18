using System.Buffers.Binary;
using System.Diagnostics;
using System.IO.Compression;

namespace Head.App.Tests;

/// <summary>"Chép ảnh" bản đồ (D12): giải PNG, dựng CF_DIB cho Windows, ghi ảnh qua xclip trên Linux.</summary>
public sealed class ClipboardImageTests
{
    [Theory]
    [InlineData(2)]
    [InlineData(6)]
    public void Decodes_every_png_filter(byte colorType)
    {
        const int w = 7, h = 5;
        var channels = colorType == 6 ? 4 : 3;
        var pixels = new byte[w * h * channels];
        for (var i = 0; i < pixels.Length; i++)
        {
            pixels[i] = (byte)(i * 37 + 11);
        }

        // Mỗi dòng một bộ lọc 0–4 để phép thử đi qua cả năm cách giải.
        var png = Encode(w, h, colorType, pixels, y => (byte)(y % 5));
        Assert.True(PngImage.TryDecode(png, out var image));
        Assert.Equal((w, h), (image.Width, image.Height));
        for (var p = 0; p < w * h; p++)
        {
            for (var c = 0; c < 3; c++)
            {
                Assert.Equal(pixels[p * channels + c], image.Rgba[p * 4 + c]);
            }

            Assert.Equal(channels == 4 ? pixels[p * 4 + 3] : 255, image.Rgba[p * 4 + 3]);
        }
    }

    [Fact]
    public void Refuses_what_it_cannot_decode()
    {
        Assert.False(PngImage.TryDecode([1, 2, 3], out _));
        var grey = Encode(2, 2, 0, new byte[4], _ => 0); // kiểu màu xám: không dựng DIB, vẫn chép dạng PNG
        Assert.True(Clipboard.IsPng(grey));
        Assert.False(PngImage.TryDecode(grey, out _));
        var broken = Encode(3, 3, 2, new byte[27], _ => 0);
        broken[^20] ^= 0xFF; // hỏng dữ liệu nén
        Assert.False(PngImage.TryDecode(broken[..^12], out _));
    }

    [Fact]
    public void Dib_is_bottom_up_bgr_on_white()
    {
        // 2×2: đỏ, xanh lá / xanh dương, trong suốt hoàn toàn (thành trắng).
        var image = new PngImage.Image(2, 2, [255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 0, 0, 0, 0]);
        var dib = PngImage.ToDib(image);
        Assert.Equal(40, BinaryPrimitives.ReadInt32LittleEndian(dib));
        Assert.Equal(2, BinaryPrimitives.ReadInt32LittleEndian(dib.AsSpan(4)));
        Assert.Equal(2, BinaryPrimitives.ReadInt32LittleEndian(dib.AsSpan(8)));
        Assert.Equal(24, BinaryPrimitives.ReadInt16LittleEndian(dib.AsSpan(14)));
        Assert.Equal(40 + 8 * 2, dib.Length); // dòng 6 byte đệm thành 8
        // Dòng dưới (xanh dương, trắng) nằm trước.
        Assert.Equal(new byte[] { 255, 0, 0, 255, 255, 255 }, dib[40..46]);
        Assert.Equal(new byte[] { 0, 0, 255, 0, 255, 0 }, dib[48..54]);
    }

    [Fact]
    public void Refuses_non_png_and_oversized_images()
    {
        Assert.Equal("Ảnh chép không phải PNG.", Assert.Throws<BridgeException>(() => Clipboard.WriteImage(new byte[64], IntPtr.Zero)).Message);
        Assert.Equal("Ảnh quá lớn để chép.", Assert.Throws<BridgeException>(() => Clipboard.WriteImage(new byte[Clipboard.MaxImageBytes + 1], IntPtr.Zero)).Message);
    }

    [Fact]
    public void Writes_png_to_the_x11_clipboard_when_xclip_is_there()
    {
        if (!OperatingSystem.IsLinux() || string.IsNullOrEmpty(Environment.GetEnvironmentVariable("DISPLAY")))
        {
            Assert.Equal(OperatingSystem.IsWindows() || OperatingSystem.IsMacOS(), Clipboard.ImageSupport().Supported);
            return;
        }

        var (supported, reason) = Clipboard.ImageSupport();
        if (!supported)
        {
            Assert.Equal("Máy cần có wl-copy (Wayland) hoặc xclip (X11) để chép ảnh.", reason);
            return;
        }

        var png = Encode(3, 2, 6, Enumerable.Range(0, 24).Select(i => (byte)(i * 9)).ToArray(), _ => 1);
        Clipboard.WriteImage(png, IntPtr.Zero);
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WAYLAND_DISPLAY")))
        {
            return;
        }

        var read = Process.Start(new ProcessStartInfo("xclip", ["-selection", "clipboard", "-t", "TARGETS", "-o"])
        {
            RedirectStandardOutput = true,
            UseShellExecute = false,
        })!;
        var targets = read.StandardOutput.ReadToEnd();
        read.WaitForExit();
        Assert.Contains("image/png", targets);
        using var back = Process.Start(new ProcessStartInfo("xclip", ["-selection", "clipboard", "-t", "image/png", "-o"])
        {
            RedirectStandardOutput = true,
            UseShellExecute = false,
        })!;
        using var bytes = new MemoryStream();
        back.StandardOutput.BaseStream.CopyTo(bytes);
        back.WaitForExit();
        Assert.Equal(png, bytes.ToArray());
    }

    /// <summary>Mã hóa PNG 8 bit với bộ lọc chọn theo dòng (CRC để 0: bộ giải không kiểm CRC).</summary>
    private static byte[] Encode(int w, int h, byte colorType, byte[] pixels, Func<int, byte> filterOf)
    {
        var bpp = colorType switch { 6 => 4, 2 => 3, _ => 1 };
        var stride = w * bpp;
        using var raw = new MemoryStream();
        var previous = new byte[stride];
        for (var y = 0; y < h; y++)
        {
            var line = pixels.AsSpan(y * stride, stride).ToArray();
            var filter = filterOf(y);
            raw.WriteByte(filter);
            for (var i = 0; i < stride; i++)
            {
                int a = i >= bpp ? line[i - bpp] : 0, b = previous[i], c = i >= bpp ? previous[i - bpp] : 0;
                var p = a + b - c;
                int pa = Math.Abs(p - a), pb = Math.Abs(p - b), pc = Math.Abs(p - c);
                var predictor = filter switch
                {
                    1 => a,
                    2 => b,
                    3 => (a + b) / 2,
                    4 => pa <= pb && pa <= pc ? a : pb <= pc ? b : c,
                    _ => 0,
                };
                raw.WriteByte((byte)(line[i] - predictor));
            }

            previous = line;
        }

        using var compressed = new MemoryStream();
        using (var z = new ZLibStream(compressed, CompressionLevel.Optimal, leaveOpen: true))
        {
            raw.Position = 0;
            raw.CopyTo(z);
        }

        using var png = new MemoryStream();
        png.Write([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        var ihdr = new byte[13];
        BinaryPrimitives.WriteInt32BigEndian(ihdr, w);
        BinaryPrimitives.WriteInt32BigEndian(ihdr.AsSpan(4), h);
        ihdr[8] = 8;
        ihdr[9] = colorType;
        Chunk(png, "IHDR", ihdr);
        Chunk(png, "IDAT", compressed.ToArray());
        Chunk(png, "IEND", []);
        return png.ToArray();
    }

    private static void Chunk(Stream s, string type, byte[] data)
    {
        var len = new byte[4];
        BinaryPrimitives.WriteInt32BigEndian(len, data.Length);
        s.Write(len);
        s.Write(System.Text.Encoding.ASCII.GetBytes(type));
        s.Write(data);
        s.Write(new byte[4]);
    }
}
