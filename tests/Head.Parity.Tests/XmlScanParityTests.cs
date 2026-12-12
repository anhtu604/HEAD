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

    [Fact]
    public void CellAttributeShortcutMatchesAttributes()
    {
        var tags = Inputs().Concat(
        [
            "c r=\"A1\" s=\"3\" t=\"s\"", "c r=\"A1\" r=\"B1\"", "c R=\"A1\"", "c x:r=\"A1\"", "c r_x=\"A1\"", "c r = \"A1\"",
            "c r='A1'", "c r=A1", "c\tr=\"A1\"", "c\nr=\"A1\" t=\"n\"", "c rr=\"A1\" r=\"\"", "c t=\"\" s=\"\"", "c",
        ]);
        var shortcuts = 0;
        foreach (var tag in tags)
        {
            if (!XmlText.TryCellAttributes(tag, out var r, out var t, out var s))
            {
                continue;
            }

            shortcuts++;
            var e = XmlText.Attributes(tag, skipTag: true);
            Assert.True(
                r == e.GetValueOrDefault("r") && t == e.GetValueOrDefault("t") && s == e.GetValueOrDefault("s"),
                $"[{tag}]: {r}|{t}|{s} khác {e.GetValueOrDefault("r")}|{e.GetValueOrDefault("t")}|{e.GetValueOrDefault("s")}");
        }

        Assert.True(shortcuts > 1000);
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
            Assert.Equal(seq.Entries().ToList(), par.Entries().ToList());
        }
    }

    [Fact]
    public void CompactSheetKeepsAddressesApartLikeAnObject()
    {
        // Lưới chỉ nhận địa chỉ chuẩn; mọi chuỗi khác là khóa riêng như thuộc tính đối tượng JS.
        string[] addresses =
        [
            "A1", "a1", "A01", "$A$1", "A0", "A", "1", "", "Z9", "AA10", "XFD1048576", "XFD2097152", "XFE1", "AAAA1",
            "A2097152", "A2097153", "A12345678", "B2 ", " B2", "B+2", "ZZZ1", "XFC7",
        ];
        var sheet = new XSheet();
        for (var i = 0; i < addresses.Length; i++)
        {
            sheet.Set(addresses[i], new XCell { T = "s", V = "v" + i, W = "w" + i });
        }

        for (var i = 0; i < addresses.Length; i++)
        {
            Assert.Equal("w" + i, sheet.Get(addresses[i])?.Text);
        }

        Assert.Null(sheet.Get("B1"));
        Assert.Null(sheet.Get("A001"));
        Assert.Equal(addresses.Order(StringComparer.Ordinal), sheet.Entries().Select(e => e.Address).Order(StringComparer.Ordinal));

        // Đường nhanh theo (dòng, cột) cho đúng ô của địa chỉ chuẩn.
        var random = new Random(20261212);
        for (var i = 0; i < 20_000; i++)
        {
            var r = random.Next(0, 3000);
            var c = random.Next(0, 800);
            var address = Address.EncodeCell(r, c);
            sheet.Set(address, new XCell { T = "n", V = (double)i, W = address });
            Assert.True(sheet.TryGet(r, c, out var hit));
            Assert.Equal(address, hit?.Text);
            Assert.Equal(address, sheet.Get(address)?.Text);
        }

        Assert.False(sheet.TryGet(-1, 0, out _));
        Assert.False(sheet.TryGet(0, 16384, out _));
        Assert.False(sheet.TryGet(double.NaN, 0, out _));
        Assert.False(sheet.TryGet(0.5, 0, out _));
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
