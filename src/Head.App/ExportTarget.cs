namespace Head.App;

/// <summary>
/// Nơi ghi tệp xuất: chỉ thư mục trên ổ của máy này (từ chối đường dẫn mạng UNC như HEAD 1.0, và cả ổ mạng đã gán chữ),
/// tên tệp mặc định như HEAD 1.0, trùng tên thì thêm " (2)", " (3)"… để không ghi đè tệp có sẵn.
/// </summary>
internal static class ExportTarget
{
    public const string NetworkMessage = "Chỉ lưu được vào ổ trên máy này, không lưu vào thư mục mạng.";

    /// <summary>Thư mục là đường dẫn mạng (\\máy\thư mục, //máy/thư mục) hoặc nằm trên ổ mạng.</summary>
    public static bool IsNetwork(string folder)
    {
        if (folder.StartsWith(@"\\", StringComparison.Ordinal) || folder.StartsWith("//", StringComparison.Ordinal))
        {
            return true;
        }

        if (!OperatingSystem.IsWindows())
        {
            return false;
        }

        try
        {
            var root = Path.GetPathRoot(Path.GetFullPath(folder));
            return !string.IsNullOrEmpty(root) && new DriveInfo(root).DriveType == DriveType.Network;
        }
        catch (Exception ex) when (ex is ArgumentException or IOException or NotSupportedException or UnauthorizedAccessException)
        {
            return true;
        }
    }

    /// <summary>Ghi tệp mới trong <paramref name="folder"/>, không ghi đè; trả về tên tệp đã ghi.</summary>
    public static string Write(string folder, string fileName, byte[] bytes)
    {
        if (IsNetwork(folder))
        {
            throw new BridgeException("export.network", NetworkMessage);
        }

        var stem = Path.GetFileNameWithoutExtension(fileName);
        var ext = Path.GetExtension(fileName);
        for (var n = 1; n < 1000; n++)
        {
            var name = n == 1 ? fileName : $"{stem} ({n}){ext}";
            try
            {
                using var stream = new FileStream(Path.Combine(folder, name), FileMode.CreateNew, FileAccess.Write, FileShare.None);
                stream.Write(bytes);
                return name;
            }
            catch (IOException) when (File.Exists(Path.Combine(folder, name)))
            {
                // Đã có tệp cùng tên: thử tên kế tiếp.
            }
        }

        throw new BridgeException("export.failed", "Thư mục đã có quá nhiều tệp cùng tên.");
    }
}
