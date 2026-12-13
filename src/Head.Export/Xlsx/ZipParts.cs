using System.Text;

namespace Head.Export.Xlsx;

/// <summary>
/// Các phần của một tệp zip như JSZip giữ sau <c>loadAsync</c>: <c>zip.file(path, data)</c> thay phần có sẵn tại chỗ, phần mới
/// thêm vào cuối, trước nó là các mục thư mục cha còn thiếu (createFolders mặc định, thư mục ngoài trước).
/// </summary>
internal sealed class ZipParts(IEnumerable<(string Path, byte[] Data)> initial)
{
    private readonly List<(string Path, byte[] Data)> parts = [.. initial];

    public IReadOnlyList<(string Path, byte[] Data)> All => parts;

    public string Text(string path) => Encoding.UTF8.GetString(parts[parts.FindIndex(p => p.Path == path)].Data);

    public void Set(string path, string content) => Set(path, Encoding.UTF8.GetBytes(content));

    public void Set(string path, byte[] data)
    {
        Folder(Parent(path));
        var i = parts.FindIndex(p => p.Path == path);
        if (i >= 0)
        {
            parts[i] = (path, data);
        }
        else
        {
            parts.Add((path, data));
        }
    }

    private void Folder(string folder)
    {
        if (folder.Length == 0 || parts.Exists(p => p.Path == folder))
        {
            return;
        }

        Folder(Parent(folder));
        parts.Add((folder, []));
    }

    private static string Parent(string path)
    {
        var p = path.EndsWith('/') ? path[..^1] : path;
        var slash = p.LastIndexOf('/');
        return slash > 0 ? p[..(slash + 1)] : "";
    }
}
