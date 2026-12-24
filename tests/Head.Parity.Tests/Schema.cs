using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Validation;

namespace Head.Parity.Tests;

/// <summary>Kiểm tệp theo lược đồ Office 2019 bằng bộ kiểm của Microsoft, kể cả sổ nhúng sau biểu đồ. Không thay cho việc mở bằng Office thật.</summary>
internal static class Schema
{
    public static IReadOnlyList<string> Errors(byte[] bytes)
    {
        using var file = Open(new MemoryStream(bytes));
        var errors = new OpenXmlValidator(FileFormatVersions.Office2019).Validate(file).Select(e => $"{e.Part?.Uri} {e.Path?.XPath}: {e.Description}").ToList();
        foreach (var part in file.GetAllParts().OfType<EmbeddedPackagePart>())
        {
            using var copy = new MemoryStream();
            using (var stream = part.GetStream()) stream.CopyTo(copy);
            errors.AddRange(Errors(copy.ToArray()).Select(e => $"{part.Uri} {e}"));
        }

        return errors;
    }

    private static OpenXmlPackage Open(MemoryStream stream)
    {
        using var zip = new System.IO.Compression.ZipArchive(stream, System.IO.Compression.ZipArchiveMode.Read, true);
        var names = zip.Entries.Select(e => e.FullName).ToHashSet();
        return names.Contains("xl/workbook.xml") ? SpreadsheetDocument.Open(stream, false) : names.Contains("ppt/presentation.xml") ? PresentationDocument.Open(stream, false) : WordprocessingDocument.Open(stream, false);
    }
}
