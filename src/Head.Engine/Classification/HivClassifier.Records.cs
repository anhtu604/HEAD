using System.Text.RegularExpressions;
using Head.Domain.Js;
using Head.Engine.Text;

namespace Head.Engine.Classification;

/// <summary>Phân loại dùng khi chuẩn hóa bản ghi (legacy/src/app.js: <c>lt</c>, <c>Je</c>, <c>aidsFilterValue</c>).</summary>
public static partial class HivClassifier
{
    /// <summary>Bảng mã nguyên nhân tử vong (<c>yn</c>), khóa là mã số trong tệp.</summary>
    private static readonly Dictionary<int, string> DeathCodes = new()
    {
        [0] = "Mã 7 - Không rõ",
        [1] = "Mã 1 - Giai đoạn cuối của AIDS",
        [2] = "Hay sốt về buổi chiều tối",
        [3] = "Mã 3 - Sốc do sử dụng ma túy quá liều",
        [4] = "Tiêu chảy kéo dài",
        [5] = "Ho kéo dài > 1 tháng",
        [6] = "Viêm phổi",
        [7] = "Lao",
        [8] = "Mã 6 - Khác (Ghi rõ)",
        [9] = "Zona",
        [10] = "Hạch toàn thân",
        [11] = "Sút cân > 10%",
        [12] = "Mã 2 - Do mắc bệnh khác",
        [13] = "Mã 4 - Tự tử",
        [14] = "Mã 5 - Tai nạn",
    };

    /// <summary><c>We</c>: tên nguyên nhân theo khóa tên tỉnh (<see cref="TextNormalizer.ProvinceKey"/>); trùng khóa thì tên sau thắng.</summary>
    private static readonly Dictionary<string, string> DeathNames = BuildDeathNames();

    /// <summary><c>zzDC</c>: tên hiển thị của các nguyên nhân có mã 1–7.</summary>
    private static readonly Dictionary<string, string> DeathDisplay = new(StringComparer.Ordinal)
    {
        ["Mã 7 - Không rõ"] = "Không rõ",
        ["Mã 1 - Giai đoạn cuối của AIDS"] = "AIDS",
        ["Mã 3 - Sốc do sử dụng ma túy quá liều"] = "Sốc do sử dụng ma túy quá liều",
        ["Mã 6 - Khác (Ghi rõ)"] = "Khác (Ghi rõ)",
        ["Mã 2 - Do mắc bệnh khác"] = "Bệnh khác",
        ["Mã 4 - Tự tử"] = "Tự tử",
        ["Mã 5 - Tai nạn"] = "Tai nạn",
    };

    /// <summary>Nhãn nguyên nhân tử vong chuẩn (tên hiển thị của bảng mã, cùng "Nguyên nhân khác"), như <c>chartExcelFromSpec</c>.</summary>
    private static readonly HashSet<string> StandardDeathLabels =
        new(["Nguyên nhân khác", .. DeathCodes.Values.Select(v => DeathDisplay.GetValueOrDefault(v, v))], StringComparer.Ordinal);

    /// <summary>Nhãn là nguyên nhân tử vong chuẩn; nguyên nhân ghi tự do thì không.</summary>
    public static bool IsStandardDeathCauseLabel(string label) => StandardDeathLabels.Contains(label);

    private static readonly HashSet<string> UnknownWords =
        new(["không rõ", "chưa rõ", "không xác định", "chưa xác định", "không có thông tin", "na", "n/a"], StringComparer.Ordinal);

    private static readonly Regex DeathSeparator = JsRegex.Create("\\s*[;,|]\\s*");

    [GeneratedRegex("^[0-9]+(?:\\.0+)?\\z", RegexOptions.CultureInvariant)]
    private static partial Regex DeathCodeNumber();

    [GeneratedRegex("^(khong|chua|no|false|0)", RegexOptions.CultureInvariant)]
    private static partial Regex AidsNo();

    [GeneratedRegex("^(co|yes|true|1|aids|giaidoanaids)\\z", RegexOptions.CultureInvariant)]
    private static partial Regex AidsYes();

    private static Dictionary<string, string> BuildDeathNames()
    {
        var map = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var name in DeathCodes.OrderBy(e => e.Key).Select(e => e.Value))
        {
            map[TextNormalizer.ProvinceKey(name)] = name;
        }

        return map;
    }

    /// <summary><c>lt</c>: ô trống hoặc mang nghĩa "không rõ".</summary>
    public static bool IsUnknownValue(string? value) =>
        JsString.ToLower(TextNormalizer.Clean(value)) is var e && (e.Length == 0 || UnknownWords.Contains(e));

    /// <summary>
    /// <c>Je</c>: nguyên nhân tử vong. Ô có thể ghi nhiều mã cách nhau bởi ; , |; mỗi phần là mã số (tra bảng mã) hoặc tên.
    /// Ưu tiên phần đầu tiên có dạng "Mã 1"–"Mã 7", không có thì phần đầu; ô trống là "Mã 7 - Không rõ". Cuối cùng đổi sang
    /// tên hiển thị ngắn nếu có.
    /// </summary>
    public static string DeathCause(string? value)
    {
        var parts = new List<string>();
        foreach (var n in DeathSeparator.Split(TextNormalizer.Clean(value)))
        {
            if (n.Length == 0)
            {
                continue;
            }

            if (DeathCodeNumber().IsMatch(n))
            {
                var code = JsNumber.ParseInt(n);
                parts.Add(code is >= 0 and <= 14 && DeathCodes.TryGetValue((int)code, out var name) ? name : "Mã khác: " + n);
            }
            else
            {
                parts.Add(DeathNames.GetValueOrDefault(TextNormalizer.ProvinceKey(n)) ?? n);
            }
        }

        var r = parts.Count > 0 ? parts.Find(IsCodedCause) ?? parts[0] : DeathCodes[0];
        return DeathDisplay.GetValueOrDefault(r) ?? r;
    }

    /// <summary><c>/^Mã [1-7]\b/</c>: sau chữ số không phải ký tự từ ASCII [A-Za-z0-9_].</summary>
    private static bool IsCodedCause(string s)
    {
        if (s.Length < 4 || !s.StartsWith("Mã ", StringComparison.Ordinal) || s[3] is < '1' or > '7')
        {
            return false;
        }

        return s.Length == 4 || s[4] is not ((>= 'a' and <= 'z') or (>= 'A' and <= 'Z') or (>= '0' and <= '9') or '_');
    }

    /// <summary><c>aidsFilterValue</c>: "Có AIDS" hoặc "Không ghi nhận AIDS" từ tình trạng và ngày chẩn đoán AIDS.</summary>
    public static string AidsFilterValue(string? aidsStatus, DateOnly? aidsDate)
    {
        var status = TextNormalizer.AlnumKey(aidsStatus);
        if (AidsNo().IsMatch(status))
        {
            return "Không ghi nhận AIDS";
        }

        return aidsDate is not null || AidsYes().IsMatch(status) || status.Contains("aids", StringComparison.Ordinal)
            ? "Có AIDS"
            : "Không ghi nhận AIDS";
    }
}
