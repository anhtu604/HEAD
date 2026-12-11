using System.Text.Json;

namespace Head.Security;

/// <summary>Đọc, ghi keystore.json. Ghi theo kiểu tệp tạm rồi đổi tên để không hỏng tệp khi mất điện.</summary>
public static class KeystoreFile
{
    public const string FileName = "keystore.json";

    public static KeystoreDocument? TryLoad(string path)
    {
        if (!File.Exists(path))
        {
            return null;
        }

        var json = File.ReadAllBytes(path);
        var document = JsonSerializer.Deserialize(json, KeystoreJsonContext.Default.KeystoreDocument)
            ?? throw new KeystoreFormatException("Tệp keystore rỗng.");
        if (document.Version != KeystoreDocument.CurrentVersion)
        {
            throw new KeystoreFormatException($"Phiên bản keystore không được hỗ trợ: {document.Version}.");
        }

        return document;
    }

    public static void Save(string path, KeystoreDocument document)
    {
        var directory = Path.GetDirectoryName(Path.GetFullPath(path))!;
        Directory.CreateDirectory(directory);
        var temp = Path.Combine(directory, $".{FileName}.{Guid.NewGuid():N}.tmp");
        try
        {
            using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None, 4096, FileOptions.WriteThrough))
            {
                JsonSerializer.Serialize(stream, document, KeystoreJsonContext.Default.KeystoreDocument);
                stream.Flush(flushToDisk: true);
            }

            File.Move(temp, path, overwrite: true);
        }
        finally
        {
            if (File.Exists(temp))
            {
                File.Delete(temp);
            }
        }
    }
}
