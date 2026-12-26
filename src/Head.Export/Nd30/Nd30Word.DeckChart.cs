using System.Globalization;
using System.Text.RegularExpressions;
using Head.Export.Xlsx;

namespace Head.Export.Nd30;

public static partial class Nd30Word
{
    /// <summary>
    /// Biểu đồ của Word dùng lại cho PowerPoint: cùng số, cùng cách vẽ, cùng sổ Excel nhúng. Chỉ đổi phông chữ và phóng cỡ chữ để đọc được
    /// khi chiếu. <c>Marks</c> là phần vẽ các vạch, không có vạch thì null.
    /// </summary>
    internal static (string Chart, string? Marks, byte[] Workbook) DeckChart(ChartSpec spec, string font, double scale)
    {
        string Fit(string xml) => FontSize().Replace(xml, m => $" sz=\"{Math.Round(int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) * scale / 50) * 50:0}\"")
            .Replace($"typeface=\"{FontName}\"", $"typeface=\"{font}\"", StringComparison.Ordinal);
        return (Fit(ChartXml(spec, forWord: true)), HasMarks(spec) ? Fit(BarMarks(spec)) : null, XlsxWriter.Write(EmbeddedSheets(spec)));
    }

    [GeneratedRegex(" sz=\"(\\d+)\"")]
    private static partial Regex FontSize();
}
