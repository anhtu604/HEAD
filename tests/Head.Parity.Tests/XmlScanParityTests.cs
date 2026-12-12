using System.Text;
using System.Text.RegularExpressions;
using Head.Import.Xlsx;

namespace Head.Parity.Tests;

/// <summary>
/// Bộ quét viết tay (<see cref="XmlScan"/>) phải cho đúng kết quả của regex mà nó thay, trên chuỗi ngẫu nhiên dựng từ các
/// ký tự có nghĩa trong mẫu (thẻ, dấu nháy, khoảng trắng của JS, tiền tố namespace) và trên đoạn XML có thật trong tệp.
/// </summary>
public sealed class XmlScanParityTests
{
    private static readonly string[] Pieces =
    [
        "<", ">", "/", "</", "<c", "<c ", "<c>", "<c/>", "c", "<x:c ", "<x:c>", "row>", "</row>", "</x:row>", "</a:b:row>",
        "<v>", "</v>", "<x:v>", "</x:v>", "v>", "<v xml:space=\"preserve\">", "<f>", "<f/>", "<f t=\"shared\" si=\"0\"/>", ":f", "<x:f>",
        "r=", "r=\"", "r='", "\"", "'", "=", " = ", " ", "\t", "\n", " ", "　", "﻿", "?", "_", ":", "x:", "xmlns:",
        "A1", "B12", "s", "t", "T", "R", "\"s\"", "'1'", "a", "Z", "9", "&amp;", "_x0041_", "&#65;", "<![CDATA[", "]]>", "é", "Ở",
    ];

    private static string RandomText(Random rnd)
    {
        var sb = new StringBuilder();
        var count = rnd.Next(0, 14);
        for (var i = 0; i < count; i++)
        {
            sb.Append(Pieces[rnd.Next(Pieces.Length)]);
        }

        return sb.ToString();
    }

    private static IEnumerable<string> Inputs()
    {
        yield return "";
        yield return "<c r=\"A2\" s=\"1\" t=\"s\"><v>12</v></c>";
        yield return "<row r=\"2\" spans=\"1:29\"><c r=\"A2\" t=\"s\"><v>3</v></c><c r=\"B2\" s=\"2\"><v>45123</v></c></row>";
        yield return "<x:row r=\"3\"><x:c r=\"A3\" t=\"inlineStr\"><x:is><x:t>a</x:t></x:is></x:c></x:row>";
        var rnd = new Random(20261212);
        for (var i = 0; i < 60_000; i++)
        {
            yield return RandomText(rnd);
        }
    }

    private static int MatchEnd(Regex regex, string s, int i)
    {
        var m = regex.Match(s, i);
        return m.Success && m.Index == i ? m.Index + m.Length : -1;
    }

    [Fact]
    public void SplitsMatchRegexSplit()
    {
        foreach (var s in Inputs())
        {
            Assert.Equal(XlsxReader.RowClose.Split(s), XmlScan.SplitAt(s, XmlScan.RowCloseAt));
            Assert.Equal(XlsxReader.CellOpen.Split(s), XmlScan.SplitAt(s, XmlScan.CellOpenAt));
        }
    }

    [Fact]
    public void RowSplitOnARangeMatchesRegexSplitOfTheSubstring()
    {
        var rnd = new Random(7);
        foreach (var s in Inputs())
        {
            var start = rnd.Next(s.Length + 1);
            var end = start + rnd.Next(s.Length - start + 1);
            Assert.Equal(XlsxReader.RowClose.Split(s[start..end]), XmlScan.SplitRows(s, start, end).ToArray());
        }
    }

    [Fact]
    public void AnchoredMatchesAgree()
    {
        foreach (var s in Inputs())
        {
            for (var i = 0; i < s.Length; i++)
            {
                if (s[i] != '<')
                {
                    continue;
                }

                // Regex.Match(s, i) có thể khớp ở vị trí sau i; chỉ so khi nó bắt đầu đúng tại i, và khi bộ quét báo khớp.
                var row = XmlScan.RowCloseAt(s, i);
                Assert.Equal(MatchEnd(XlsxReader.RowClose, s, i), row);
                Assert.Equal(MatchEnd(XlsxReader.CellOpen, s, i), XmlScan.CellOpenAt(s, i));
            }
        }
    }

    [Fact]
    public void RAttributeMatchesRegex()
    {
        foreach (var s in Inputs())
        {
            var m = XlsxReader.RAttr.Match(s);
            var found = XmlScan.FindRAttr(s, out var value);
            Assert.Equal(m.Success, found);
            Assert.Equal(m.Success ? m.Groups[1].Value : "", value);
        }
    }

    [Fact]
    public void ValueFastPathMatchesRegex()
    {
        foreach (var s in Inputs().Select(x => "<v>" + x))
        {
            if (XmlScan.TryPlainValue(s, out var value))
            {
                var m = XlsxReader.VElement.Match(s);
                Assert.True(m.Success, s);
                Assert.Equal(m.Groups[1].Value, value);
            }
        }
    }

    [Fact]
    public void FormulaShortcutNeverHidesAMatch()
    {
        foreach (var s in Inputs())
        {
            if (XmlScan.HasNoFormula(s))
            {
                Assert.False(XlsxReader.FElement.IsMatch(s), s);
                Assert.False(XlsxReader.FSelfClosing.IsMatch(s), s);
            }
        }
    }

    [Fact]
    public void AttributeScanMatchesRegex()
    {
        foreach (var s in Inputs())
        {
            var expected = XmlText.AttrRegex.Matches(s).Select(m => (m.Index, m.Index + m.Length)).ToList();
            var got = new List<(int, int)>();
            for (var from = 0; XmlScan.NextAttribute(s, from, out var start, out var end); from = end)
            {
                got.Add((start, end));
            }

            Assert.Equal(expected, got);
        }
    }

    /// <summary>
    /// Quét ô song song (sheet không có công thức) cho đúng sheet như quét tuần tự: mọi tệp .xlsx của oracle (các trường
    /// hợp biên và tệp HIV INFO giả), so từng ô.
    /// </summary>
    [Fact]
    public void ParallelScanBuildsTheSameSheet()
    {
        var files = new[] { "import", "pipeline", "data" }
            .Select(d => Path.Combine(Oracle.OutDirectory(), d))
            .Where(Directory.Exists)
            .SelectMany(d => Directory.EnumerateFiles(d, "*.xlsx"))
            .ToList();
        Assert.True(files.Count >= 20, $"Chỉ thấy {files.Count} tệp .xlsx của oracle");
        foreach (var file in files)
        {
            var data = File.ReadAllBytes(file);
            var (seq, seqName, seq1904) = Read(data, int.MaxValue);
            var (par, parName, par1904) = Read(data, 0);
            Assert.Equal(seqName, parName);
            Assert.Equal(seq1904, par1904);
            Assert.Equal(seq is null, par is null);
            if (seq is null || par is null)
            {
                continue;
            }

            Assert.Equal(seq.Ref, par.Ref);
            Assert.Equal(seq.Cells.Keys, par.Cells.Keys);
            foreach (var (key, cell) in seq.Cells)
            {
                var other = par.Cells[key];
                Assert.True(cell.T == other.T && Equals(cell.V, other.V) && cell.W == other.W, $"{Path.GetFileName(file)} {key}");
            }
        }
    }

    private static (XSheet? Sheet, string? Name, bool Date1904) Read(byte[] data, int parallelMinRows)
    {
        try
        {
            return XlsxReader.Read(data, parallelMinRows);
        }
        catch (SpreadsheetReadException)
        {
            return (null, "<lỗi>", false);
        }
    }
}
