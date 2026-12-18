using System.Buffers.Binary;
using System.IO.Compression;
using System.Runtime.InteropServices;

namespace Head.App;

/// <summary>
/// "Chép ảnh" bản đồ (D12, 2.0.3): ghi một ảnh PNG vào bộ nhớ tạm của hệ điều hành. Webview vẫn tắt quyền dùng bộ nhớ tạm
/// (<c>SetJavascriptClipboardAccessEnabled(false)</c>); giao diện gửi ảnh qua lệnh cầu nối <c>app.copyImage</c>.
/// </summary>
internal static partial class Clipboard
{
    /// <summary>Giới hạn cỡ ảnh PNG (byte): ảnh bản đồ rộng 1800 điểm thường dưới 2 MB.</summary>
    public const int MaxImageBytes = 16 * 1024 * 1024;

    /// <summary>Giới hạn số điểm ảnh khi giải PNG để dựng CF_DIB (Windows).</summary>
    public const long MaxImagePixels = 4096L * 4096L;

    private static readonly byte[] PngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>
    /// Máy này chép được ảnh không, và lý do nếu không. Windows, macOS luôn được. Linux cần <c>wl-copy</c> (Wayland) hoặc
    /// <c>xclip</c> (X11); <c>xsel</c> không ghi được ảnh. Giao diện ẩn nút "Chép ảnh" khi không được.
    /// </summary>
    public static (bool Supported, string? Reason) ImageSupport()
    {
        if (OperatingSystem.IsWindows() || OperatingSystem.IsMacOS())
        {
            return (true, null);
        }

        return LinuxImageTool() is not null
            ? (true, null)
            : (false, "Máy cần có wl-copy (Wayland) hoặc xclip (X11) để chép ảnh.");
    }

    /// <summary>Ghi ảnh <paramref name="png"/> (tệp PNG nguyên vẹn).</summary>
    public static void WriteImage(byte[] png, IntPtr owner)
    {
        if (png.Length > MaxImageBytes)
        {
            throw new BridgeException("invalid_params", "Ảnh quá lớn để chép.");
        }

        if (!IsPng(png))
        {
            throw new BridgeException("invalid_params", "Ảnh chép không phải PNG.");
        }

        bool ok;
        if (OperatingSystem.IsWindows())
        {
            ok = WriteWindowsImage(png, owner);
        }
        else if (OperatingSystem.IsMacOS())
        {
            ok = MacPasteboard.WritePng(png);
        }
        else
        {
            var tool = LinuxImageTool();
            if (tool is null)
            {
                throw new BridgeException("clipboard.unsupported", "Không chép được ảnh. Máy cần có wl-copy (Wayland) hoặc xclip (X11).");
            }

            ok = Pipe(tool.Value.Tool, tool.Value.Args, png);
        }

        if (!ok)
        {
            throw new BridgeException("clipboard.failed", "Không chép được ảnh. Thử lại sau giây lát.");
        }
    }

    public static bool IsPng(ReadOnlySpan<byte> bytes) => bytes.Length > 33 && bytes[..8].SequenceEqual(PngSignature);

    /// <summary>Công cụ ghi ảnh trên Linux: wl-copy khi đang chạy Wayland, không thì xclip khi có X11.</summary>
    private static (string Tool, string[] Args)? LinuxImageTool()
    {
        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("WAYLAND_DISPLAY")) && OnPath("wl-copy"))
        {
            return ("wl-copy", ["--type", "image/png"]);
        }

        if (!string.IsNullOrEmpty(Environment.GetEnvironmentVariable("DISPLAY")) && OnPath("xclip"))
        {
            return ("xclip", ["-selection", "clipboard", "-t", "image/png", "-i"]);
        }

        return null;
    }

    private static bool OnPath(string tool) =>
        (Environment.GetEnvironmentVariable("PATH") ?? "")
            .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries)
            .Any(dir => File.Exists(Path.Combine(dir, tool)));

    private const uint DibFormat = 8; // CF_DIB

    /// <summary>
    /// Windows: ghi định dạng "PNG" (Word, Excel, PowerPoint, trình duyệt, Zalo đọc được) và CF_DIB 24 bit (Paint và ứng dụng
    /// cũ). Không giải được PNG (kiểu điểm ảnh lạ) thì chỉ ghi "PNG".
    /// </summary>
    private static bool WriteWindowsImage(byte[] png, IntPtr owner)
    {
        var pngFormat = RegisterClipboardFormat("PNG");
        var dib = PngImage.TryDecode(png, out var image) ? PngImage.ToDib(image) : null;

        var opened = false;
        for (var i = 0; i < 10 && !(opened = OpenClipboard(owner)); i++)
        {
            Thread.Sleep(20);
        }

        if (!opened)
        {
            return false;
        }

        try
        {
            if (!EmptyClipboard())
            {
                return false;
            }

            var any = pngFormat != 0 && SetGlobal(pngFormat, png);
            if (dib is not null)
            {
                any |= SetGlobal(DibFormat, dib);
            }

            return any;
        }
        finally
        {
            CloseClipboard();
        }
    }

    private static bool SetGlobal(uint format, byte[] bytes)
    {
        var memory = GlobalAlloc(Moveable, (nuint)bytes.Length);
        if (memory == IntPtr.Zero)
        {
            return false;
        }

        var target = GlobalLock(memory);
        if (target == IntPtr.Zero)
        {
            GlobalFree(memory);
            return false;
        }

        try
        {
            Marshal.Copy(bytes, 0, target, bytes.Length);
        }
        finally
        {
            GlobalUnlock(memory);
        }

        if (SetClipboardData(format, memory) == IntPtr.Zero)
        {
            GlobalFree(memory);
            return false;
        }

        return true;
    }

#pragma warning disable SYSLIB1054
    [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode, EntryPoint = "RegisterClipboardFormatW")]
    private static extern uint RegisterClipboardFormat(string name);
#pragma warning restore SYSLIB1054

    /// <summary>macOS: NSPasteboard.generalPasteboard, kiểu public.png, gọi qua objc_msgSend (AppKit đã nạp cùng Photino).</summary>
    private static class MacPasteboard
    {
        private const string ObjC = "/usr/lib/libobjc.A.dylib";

        public static bool WritePng(byte[] png)
        {
            try
            {
                var pasteboard = Send(Class("NSPasteboard"), Selector("generalPasteboard"));
                if (pasteboard == IntPtr.Zero)
                {
                    return false;
                }

                Send(pasteboard, Selector("clearContents"));
                var handle = GCHandle.Alloc(png, GCHandleType.Pinned);
                try
                {
                    var data = SendData(Class("NSData"), Selector("dataWithBytes:length:"), handle.AddrOfPinnedObject(), (nuint)png.Length);
                    var type = SendString(Class("NSString"), Selector("stringWithUTF8String:"), "public.png");
                    return data != IntPtr.Zero && type != IntPtr.Zero && SendSet(pasteboard, Selector("setData:forType:"), data, type);
                }
                finally
                {
                    handle.Free();
                }
            }
            catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException)
            {
                return false;
            }
        }

        private static IntPtr Class(string name) => objc_getClass(name);

        private static IntPtr Selector(string name) => sel_registerName(name);

#pragma warning disable SYSLIB1054
        [DllImport(ObjC, CharSet = CharSet.Ansi)]
        private static extern IntPtr objc_getClass(string name);

        [DllImport(ObjC, CharSet = CharSet.Ansi)]
        private static extern IntPtr sel_registerName(string name);

        [DllImport(ObjC, EntryPoint = "objc_msgSend")]
        private static extern IntPtr Send(IntPtr receiver, IntPtr selector);

        [DllImport(ObjC, EntryPoint = "objc_msgSend")]
        private static extern IntPtr SendData(IntPtr receiver, IntPtr selector, IntPtr bytes, nuint length);

        [DllImport(ObjC, EntryPoint = "objc_msgSend", CharSet = CharSet.Ansi)]
        private static extern IntPtr SendString(IntPtr receiver, IntPtr selector, [MarshalAs(UnmanagedType.LPUTF8Str)] string text);

        [DllImport(ObjC, EntryPoint = "objc_msgSend")]
        [return: MarshalAs(UnmanagedType.I1)]
        private static extern bool SendSet(IntPtr receiver, IntPtr selector, IntPtr data, IntPtr type);
#pragma warning restore SYSLIB1054
    }
}

/// <summary>
/// Giải PNG tối thiểu để dựng CF_DIB trên Windows: 8 bit mỗi kênh, kiểu màu RGB (2) hoặc RGBA (6), không xen dòng — đúng
/// kiểu ảnh canvas.toDataURL của webview tạo ra. Kiểu khác thì từ chối (chỉ ghi định dạng "PNG").
/// </summary>
internal static class PngImage
{
    public sealed record Image(int Width, int Height, byte[] Rgba);

    public static bool TryDecode(byte[] png, out Image image)
    {
        image = new Image(0, 0, []);
        try
        {
            if (Decode(png) is not { } decoded)
            {
                return false;
            }

            image = decoded;
            return true;
        }
        catch (Exception ex) when (ex is InvalidDataException or IOException or ArgumentException or OverflowException or IndexOutOfRangeException)
        {
            return false;
        }
    }

    private static Image? Decode(byte[] png)
    {
        if (!Clipboard.IsPng(png))
        {
            return null;
        }

        int width = 0, height = 0, channels = 0;
        using var idat = new MemoryStream();
        var at = 8;
        while (at + 8 <= png.Length)
        {
            var length = BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(at));
            var type = System.Text.Encoding.ASCII.GetString(png, at + 4, 4);
            if (length < 0 || at + 12 + (long)length > png.Length)
            {
                return null;
            }

            var data = png.AsSpan(at + 8, length);
            if (type == "IHDR")
            {
                width = BinaryPrimitives.ReadInt32BigEndian(data);
                height = BinaryPrimitives.ReadInt32BigEndian(data[4..]);
                var (depth, color, interlace) = (data[8], data[9], data[12]);
                channels = color switch { 2 => 3, 6 => 4, _ => 0 };
                if (depth != 8 || channels == 0 || interlace != 0 || width <= 0 || height <= 0
                    || (long)width * height > Clipboard.MaxImagePixels)
                {
                    return null;
                }
            }
            else if (type == "IDAT")
            {
                idat.Write(data);
            }
            else if (type == "IEND")
            {
                break;
            }

            at += 12 + length;
        }

        if (channels == 0)
        {
            return null;
        }

        var stride = width * channels;
        var raw = new byte[(long)(stride + 1) * height];
        idat.Position = 0;
        using (var z = new ZLibStream(idat, CompressionMode.Decompress))
        {
            z.ReadExactly(raw);
        }

        var rgba = new byte[(long)width * height * 4];
        var previous = new byte[stride];
        var line = new byte[stride];
        for (var y = 0; y < height; y++)
        {
            var row = raw.AsSpan(y * (stride + 1), stride + 1);
            Unfilter(row[0], row[1..], line, previous, channels);
            for (var x = 0; x < width; x++)
            {
                var o = (y * width + x) * 4;
                rgba[o] = line[x * channels];
                rgba[o + 1] = line[x * channels + 1];
                rgba[o + 2] = line[x * channels + 2];
                rgba[o + 3] = channels == 4 ? line[x * channels + 3] : (byte)255;
            }

            (previous, line) = (line, previous);
        }

        return new Image(width, height, rgba);
    }

    private static void Unfilter(byte filter, ReadOnlySpan<byte> source, byte[] line, byte[] previous, int bpp)
    {
        for (var i = 0; i < source.Length; i++)
        {
            int left = i >= bpp ? line[i - bpp] : 0, up = previous[i], upLeft = i >= bpp ? previous[i - bpp] : 0;
            var predictor = filter switch
            {
                0 => 0,
                1 => left,
                2 => up,
                3 => (left + up) / 2,
                4 => Paeth(left, up, upLeft),
                _ => throw new InvalidDataException("Bộ lọc PNG không hợp lệ."),
            };
            line[i] = (byte)(source[i] + predictor);
        }
    }

    private static int Paeth(int a, int b, int c)
    {
        var p = a + b - c;
        int pa = Math.Abs(p - a), pb = Math.Abs(p - b), pc = Math.Abs(p - c);
        return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
    }

    /// <summary>
    /// CF_DIB: BITMAPINFOHEADER 40 byte rồi điểm ảnh 24 bit BGR từ dòng dưới lên, mỗi dòng đệm tới bội số 4. Điểm trong suốt
    /// được trộn trên nền trắng (ảnh bản đồ vốn đã có nền trắng).
    /// </summary>
    public static byte[] ToDib(Image image)
    {
        var stride = (image.Width * 3 + 3) & ~3;
        var dib = new byte[40 + (long)stride * image.Height];
        var header = dib.AsSpan();
        BinaryPrimitives.WriteInt32LittleEndian(header, 40);
        BinaryPrimitives.WriteInt32LittleEndian(header[4..], image.Width);
        BinaryPrimitives.WriteInt32LittleEndian(header[8..], image.Height);
        BinaryPrimitives.WriteInt16LittleEndian(header[12..], 1);
        BinaryPrimitives.WriteInt16LittleEndian(header[14..], 24);
        BinaryPrimitives.WriteInt32LittleEndian(header[20..], stride * image.Height);
        BinaryPrimitives.WriteInt32LittleEndian(header[24..], 2835); // 72 dpi
        BinaryPrimitives.WriteInt32LittleEndian(header[28..], 2835);
        for (var y = 0; y < image.Height; y++)
        {
            var row = 40 + (image.Height - 1 - y) * stride;
            for (var x = 0; x < image.Width; x++)
            {
                var s = (y * image.Width + x) * 4;
                var a = image.Rgba[s + 3];
                for (var c = 0; c < 3; c++)
                {
                    dib[row + x * 3 + 2 - c] = (byte)((image.Rgba[s + c] * a + 255 * (255 - a) + 127) / 255);
                }
            }
        }

        return dib;
    }
}
