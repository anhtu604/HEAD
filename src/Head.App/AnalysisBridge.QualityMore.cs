using System.Text.Json.Nodes;
using Head.Engine.Columns;
using Head.Engine.Epi;
using Head.Engine.Filters;
using Head.Engine.Intake;
using Head.Engine.Quality;
using Head.Engine.Records;
using Head.Engine.Reports;
using Head.Engine.Text;

namespace Head.App;

/// <summary>
/// Các mục của tab Chất lượng HEAD 1.0 mà màn hiện thêm từ 15/12/2026 (<c>docs/concept/ChatLuongDot1.html</c>): cảnh báo cột ngày,
/// nghi trùng theo cờ HIV INFO, B1 và B4 của xét nghiệm nhiễm mới, nơi lấy máu (B3), thời gian chuyển GSCB (D), 10 xã nhiều
/// vấn đề nhất (C1), và đối chiếu tỉnh sàng lọc với tỉnh XNKĐ (LECH-39). Mục cần cột mà tệp không có thì gửi null.
/// </summary>
internal sealed partial class AnalysisBridge
{
    private static void AddQualityExtras(JsonObject json, IntakeResult intake, FilteredRecords records, AnalysisSummary summary)
    {
        var map = intake.Map;
        var q = summary.Quality;
        var xn = summary.Epi.RecentTesting;
        bool Has(string col) => col.Length > 0;

        json["dateWarnings"] = Array(WorkBridge.DateWarnings(intake.DateFormatWarnings).Select(s => (JsonNode?)s));
        json["suspectFlag"] = Has(map.SuspectedDuplicate) ? q.SuspectFlag : null;

        // xn: [được làm XNNM, trong đó BN lao/nghi ngờ AIDS, RTRI (+), trong đó trống kết luận nhiễm mới] trên dữ liệu đã gộp trùng.
        json["recent"] = Has(map.RapidRecent)
            ? new JsonObject
            {
                ["tested"] = xn[0],
                ["tbAids"] = Has(map.Risk) ? xn[1] : null,
                ["rtri"] = xn[2],
                ["rtriNoConclusion"] = Has(map.Recent) ? xn[3] : null,
            }
            : null;

        // Nơi lấy máu: hồ sơ còn sống, XNKĐ từ 2017, BN lao hoặc nghi ngờ AIDS, đồng ý làm XNNM (bảng 16, B3).
        json["sites"] = Has(map.BloodSite) && Has(map.ConsentRecent)
            ? Array(q.Sites.Select(s => (JsonNode?)new JsonObject { ["site"] = s.Site, ["year"] = s.Year, ["count"] = s.Count }))
            : null;

        json["transfer"] = Has(map.TransferSurveillanceDate) && Has(map.Dx)
            ? new JsonObject
            {
                ["base"] = q.TransferBase,
                ["labels"] = Array(QualityAggregator.TransferLabels.Select(l => (JsonNode?)l)),
                ["counts"] = Array(q.TransferDelay.Select(c => (JsonNode?)c)),
            }
            : null;

        // LECH-39 (D07): đối chiếu tỉnh sàng lọc với tỉnh XN khẳng định; đặt trước đoạn trả sớm khi thiếu Xã hiện tại.
        json["screeningVsDx"] = BuildScreeningVsDx(map, records, summary.Context.LifeCutoff);

        if (!Has(map.CommuneCurrent))
        {
            json["communes"] = null;
            return;
        }

        var top = ReportTables.TopCommunes(q);
        var regions = RegionsOf(intake.RawRecords, top.Select(c => c.CommuneKey));
        json["communes"] = Array(top.Select(c => (JsonNode?)new JsonObject
        {
            ["key"] = c.CommuneKey,
            ["name"] = c.CommuneKey.IndexOf('|') is var i and >= 0 ? c.CommuneKey[(i + 1)..] : c.CommuneKey,
            ["region"] = regions.GetValueOrDefault(c.CommuneKey) is { Length: > 0 } r ? r : "Chưa mapping",
            ["alive"] = c.Alive,
            ["noId"] = c.NoIdNumber,
            ["route"] = c.RouteIssue,
            ["residence"] = c.ResidenceUnknown,
            ["flagged"] = c.AnyIssue,
        }));
    }

    /// <summary>Khu vực (tỉnh cũ) của các xã cần, lấy ở hồ sơ thô đầu tiên của xã như <c>RegionsByCommune</c> của sổ báo cáo; dừng khi đủ.</summary>
    private static Dictionary<string, string> RegionsOf(IEnumerable<Head.Engine.Records.CaseRecord> raw, IEnumerable<string> keys)
    {
        var wanted = keys.ToHashSet(StringComparer.Ordinal);
        var found = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var r in raw)
        {
            if (found.Count == wanted.Count)
            {
                break;
            }

            if (wanted.Contains(r.CommuneKey))
            {
                found.TryAdd(r.CommuneKey, r.Region);
            }
        }

        return found;
    }

    /// <summary>
    /// LECH-39 (D07): đối chiếu tỉnh sàng lọc với tỉnh XN khẳng định trên hồ sơ đã gộp trùng còn hiệu lực tại ngày tính.
    /// Trả về null khi tệp thiếu cột tỉnh sàng lọc hoặc thiếu cột tỉnh XN khẳng định.
    /// </summary>
    private static JsonObject? BuildScreeningVsDx(ColumnMap map, FilteredRecords records, DateOnly lifeCutoff)
    {
        if (!map.HasScreeningProvince || !map.HasDiagnosisProvince)
        {
            return null;
        }

        var total = 0;
        var same = 0;
        var different = 0;
        var unknown = 0;
        var pairCounts = new Dictionary<(string Screening, string Dx), (int Count, bool Different)>();

        foreach (var r in records.Analysis)
        {
            if (CaseLife.AtCutoff(r, lifeCutoff) == LifeState.Out)
            {
                continue;
            }

            var s = r.ScreeningProvince;
            var d = r.DiagnosisProvince;
            var bothKnown = s != RecordNormalizer.UnknownPlace && d != RecordNormalizer.UnknownPlace;
            var diff = bothKnown && TextNormalizer.ProvinceKey(s) != TextNormalizer.ProvinceKey(d);
            total++;
            if (!bothKnown)
            {
                unknown++;
            }
            else if (diff)
            {
                different++;
            }
            else
            {
                same++;
            }

            var key = (s, d);
            pairCounts[key] = pairCounts.TryGetValue(key, out var cur) ? (cur.Count + 1, cur.Different) : (1, diff);
        }

        var pairs = pairCounts
            .Select(kv => (Screening: kv.Key.Screening, Dx: kv.Key.Dx, kv.Value.Count, kv.Value.Different))
            .OrderByDescending(p => p.Count)
            .ThenByDescending(p => p.Different)
            .ThenBy(p => p.Screening == RecordNormalizer.UnknownPlace || p.Dx == RecordNormalizer.UnknownPlace ? 1 : 0)
            .ThenBy(p => p.Screening == RecordNormalizer.UnknownPlace ? 1 : 0)
            .ThenBy(p => p.Dx == RecordNormalizer.UnknownPlace ? 1 : 0)
            .ThenBy(p => p.Screening, ViCollation.Instance)
            .ThenBy(p => p.Dx, ViCollation.Instance)
            .Select(p => (JsonNode?)new JsonObject
            {
                ["screening"] = p.Screening,
                ["dx"] = p.Dx,
                ["count"] = p.Count,
                ["different"] = p.Different,
            });

        return new JsonObject
        {
            ["total"] = total,
            ["same"] = same,
            ["different"] = different,
            ["unknown"] = unknown,
            ["pairs"] = Array(pairs),
        };
    }
}
