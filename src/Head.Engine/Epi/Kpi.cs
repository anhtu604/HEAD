using System.Globalization;
using Head.Domain.Js;
using Head.Engine.Filters;
using Head.Engine.Quality;
using Head.Engine.Records;

namespace Head.Engine.Epi;

/// <summary>Số gộp trùng theo bước (<c>kn().dup</c>).</summary>
public sealed record DedupCounts(int Total, int Cccd, int Cmnd, int Xnkd);

/// <summary>Các chỉ số KPI của HEAD 1.0 (hàm <c>kn</c>), đã định dạng như hiển thị.</summary>
/// <param name="Total">Số hồ sơ.</param>
/// <param name="Alive">Còn sống.</param>
/// <param name="Dead">Tử vong.</param>
/// <param name="UnknownDeath">Tử vong không rõ ngày.</param>
/// <param name="MissingDx">Thiếu hoặc sai Ngày XNKĐ.</param>
/// <param name="ArtUnknown">Chưa xác định ARV tại mốc báo cáo.</param>
/// <param name="Ratio">Tỷ số còn sống/tử vong ("6,43"; "–" khi không có tử vong).</param>
/// <param name="Communes">Số xã đã xác định có hồ sơ.</param>
/// <param name="Unmapped">Chưa xác định xã hoặc khu vực.</param>
/// <param name="Dedup">Số dòng gộp trùng theo bước.</param>
/// <param name="Raw">Số hồ sơ thô.</param>
/// <param name="OnArt">Còn sống đang điều trị ARV.</param>
/// <param name="Connected">Còn sống đã kết nối điều trị.</param>
/// <param name="MissingArvStart">Thiếu ngày bắt đầu ARV.</param>
/// <param name="ArtPercent">Tỷ lệ điều trị ARV trên người còn sống ("49,5%"; "—" khi không có người còn sống).</param>
public sealed record Kpi(
    int Total,
    int Alive,
    int Dead,
    int UnknownDeath,
    int MissingDx,
    int ArtUnknown,
    string Ratio,
    int Communes,
    int Unmapped,
    DedupCounts Dedup,
    int Raw,
    int OnArt,
    int Connected,
    int MissingArvStart,
    string ArtPercent)
{
    /// <summary><c>w</c>: số nguyên theo vi-VN, nhóm ba chữ số bằng dấu chấm.</summary>
    public static string Number(long n) => n.ToString("#,0", ViNumber);

    private static readonly NumberFormatInfo ViNumber = new() { NumberGroupSeparator = ".", NumberGroupSizes = [3], NegativeSign = "-" };

    /// <summary><c>ut</c>: phần trăm một chữ số thập phân, dấu phẩy ("49,5%"); mẫu số 0 là "—".</summary>
    public static string Percent(int part, int whole) =>
        whole != 0 ? JsNumber.ToFixed(100.0 * part / whole, 1).Replace('.', ',') + "%" : "—";

    /// <summary><c>kn</c>: KPI từ kết quả tổng hợp của dữ liệu phân tích (đã ghép số gộp trùng).</summary>
    public static Kpi From(EpiAggregate t)
    {
        var dup = t.Dedup ?? [0, 0, 0];
        return new Kpi(
            t.Total,
            t.Alive,
            t.Dead,
            t.UnknownDeath,
            t.MissingDx,
            t.ArtUnknown,
            t.Dead != 0 ? JsNumber.ToFixed((double)t.Alive / t.Dead, 2).Replace('.', ',') : "–",
            t.Communes.Count(c => CommuneName(c.Key) != RecordNormalizer.UnknownPlace && c.Value[0] > 0),
            t.Unmapped,
            new DedupCounts(dup.Sum(), dup[0], dup[1], dup[2]),
            t.Raw ?? 0,
            t.OnArt,
            t.Connected,
            t.MissingArvStart,
            t.Alive != 0 ? Percent(t.OnArt, t.Alive) : "—");
    }

    /// <summary><c>pt</c>: phần sau dấu "|" đầu tiên của khóa "Tỉnh|Xã".</summary>
    private static string CommuneName(string key) => key.IndexOf('|') is var i and >= 0 ? key[(i + 1)..] : key;

    /// <summary><c>reportKpiNotes</c>: dòng ghi chú dưới KPI.</summary>
    public string Notes()
    {
        var notes = new List<string>();
        if (UnknownDeath != 0)
        {
            notes.Add(Number(UnknownDeath) + " ca tử vong không rõ ngày – chưa tính vào còn sống/tử vong");
        }

        if (MissingDx != 0)
        {
            notes.Add(Number(MissingDx) + " hồ sơ thiếu/sai ngày XNKĐ");
        }

        if (MissingArvStart != 0)
        {
            notes.Add(Number(MissingArvStart) + " ca có ghi nhận điều trị nhưng thiếu/sai ngày bắt đầu ARV");
        }

        if (ArtUnknown != 0)
        {
            notes.Add(Number(ArtUnknown) + " ca chưa xác định ARV tại mốc báo cáo");
        }

        return string.Join(" · ", notes);
    }
}

/// <summary>
/// Kết quả phân tích của một lần áp bộ lọc (hàm <c>mn</c>): tổng hợp dịch tễ trên dữ liệu phân tích (<c>A</c>), tổng hợp
/// chất lượng trên dữ liệu thô (<c>Q</c>), ngữ cảnh ngày chốt (<c>actx</c>) và tổng hợp dữ liệu so sánh (<c>bench</c>, bản
/// VIỆN hoặc tuyến xã).
/// </summary>
public sealed record AnalysisSummary(EpiAggregate Epi, QualitySummary Quality, QualityContext Context, EpiAggregate? Bench)
{
    /// <summary>KPI của dữ liệu phân tích.</summary>
    public Kpi Kpi => Kpi.From(Epi);

    /// <param name="records">Các tập bản ghi sau lọc.</param>
    /// <param name="epi">Bộ tổng hợp dịch tễ.</param>
    /// <param name="quality">Bộ tổng hợp chất lượng.</param>
    /// <param name="duplicates">Trạng thái trùng lặp.</param>
    /// <param name="secondaryTotal">Tổng số ca phụ đã loại.</param>
    /// <param name="today">Ngày hiện tại (khi không có ngày chốt).</param>
    /// <param name="withBench">Tính dữ liệu so sánh (bản VIỆN hoặc tuyến xã).</param>
    public static AnalysisSummary Compute(
        FilteredRecords records,
        EpiAggregator epi,
        QualityAggregator quality,
        DuplicateState duplicates,
        int secondaryTotal,
        DateOnly today,
        bool withBench)
    {
        var context = QualityContext.Create(records.Cutoff, records.Period, today);
        var a = epi.Compute(records.Analysis, context);
        var q = quality.Compute(records.Raw, context, duplicates);
        var sec = records.Secondary.Count;
        a.Dedup = q.Dedup;
        a.Raw = q.Records;
        a.Secondary = sec;
        a.SecondaryTotal = secondaryTotal;
        return new AnalysisSummary(a, q, context, withBench ? epi.Compute(records.Bench, context) : null);
    }
}
