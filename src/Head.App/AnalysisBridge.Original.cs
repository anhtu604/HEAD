using System.IO.Compression;
using System.Xml.Linq;

namespace Head.App;

internal sealed partial class AnalysisBridge
{
    private const string TwDedupKey = "analysis.dedup.tw";
    internal const string RawStamp = "tw:original";
    internal const string RawNote = "Gộp trùng: tắt (dữ liệu nguyên bản)";

    // LECH-41. Ghi ở cuối trang đầu để giữ nguyên địa chỉ ô, công thức và vị trí biểu đồ.
    internal static ExportFile MarkOriginal(ExportFile file)
    {
        var word = file.FileName.EndsWith(".docx", StringComparison.OrdinalIgnoreCase);
        if (!word && !file.FileName.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase)) return file;
        using var buffer = new MemoryStream();
        buffer.Write(file.Bytes);
        using (var zip = new ZipArchive(buffer, ZipArchiveMode.Update, leaveOpen: true))
        {
            var part = zip.GetEntry(word ? "word/document.xml" : "xl/worksheets/sheet1.xml")!;
            using var stream = part.Open();
            var doc = XDocument.Load(stream, LoadOptions.PreserveWhitespace);
            var ns = doc.Root!.Name.Namespace;
            if (word)
            {
                doc.Root.Element(ns + "body")!.AddFirst(new XElement(ns + "p",
                    new XElement(ns + "r", new XElement(ns + "t", RawNote))));
            }
            else
            {
                var rows = doc.Root.Element(ns + "sheetData")!;
                var number = ((int?)rows.Elements(ns + "row").LastOrDefault()?.Attribute("r") ?? 0) + 1;
                rows.Add(new XElement(ns + "row", new XAttribute("r", number),
                    new XElement(ns + "c", new XAttribute("r", $"A{number}"), new XAttribute("t", "inlineStr"),
                        new XElement(ns + "is", new XElement(ns + "t", RawNote)))));
                doc.Root.Element(ns + "dimension")?.Remove();
            }
            stream.SetLength(0);
            stream.Position = 0;
            doc.Save(stream, SaveOptions.DisableFormatting);
        }
        return file with { Bytes = buffer.ToArray() };
    }
}
