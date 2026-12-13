using Head.Domain.Js;

namespace Head.Engine.Hmed;

/// <summary>Nhận định của tab Phân tích HMED (<c>buildInsights(report)</c> của HEAD 1.0), câu chữ giữ nguyên.</summary>
public static class HmedInsights
{
    /// <summary><c>fmtInt</c>: số nguyên theo vi-VN; null thì "–".</summary>
    internal static string Int(double? v) => v is { } x && double.IsFinite(x) ? ViLocale.Number(JsNumber.Round(x)) : "–";

    /// <summary><c>fmtPct(num, den)</c>: "12,3%"; mẫu số 0 thì "–".</summary>
    internal static string Pct(double num, double den) =>
        den == 0 || !double.IsFinite(num) || !double.IsFinite(den) ? "–" : Fixed(num / den * 100) + "%";

    /// <summary><c>fmtRate(rate)</c>.</summary>
    internal static string Rate(double? rate) => rate is { } r && double.IsFinite(r) ? Fixed(r * 100) + "%" : "–";

    private static string Fixed(double x)
    {
        var s = JsNumber.ToFixed(x, 1);
        var dot = s.IndexOf('.', StringComparison.Ordinal);
        return dot < 0 ? s : s[..dot] + "," + s[(dot + 1)..];
    }

    public static List<HmedInsight> Build(HmedReport report)
    {
        var output = new List<HmedInsight>();
        var kpi = report.Kpi;
        var overdue = report.Overdue;
        var tb = report.Tb;
        var quality = report.Quality;
        var jurisdiction = report.Jurisdiction;
        var cutoff = HmedReporter.FormatIsoVi(report.CutoffDate);
        if (kpi.Total == 0)
        {
            output.Add(new HmedInsight
            {
                Level = "info",
                Title = "Không có hồ sơ trong bộ lọc hiện tại",
                Fact = "Số lượng bệnh nhân sau bộ lọc bằng 0.",
                Question = "Bộ lọc cơ sở, địa bàn hoặc khoảng thời gian bắt đầu ARV có đang thu hẹp quá mức không?",
            });
            return output;
        }

        // 1. Cơ cấu quản lý điều trị, bỏ trị / mất dấu.
        output.Add(new HmedInsight
        {
            Level = (double)kpi.Lost / kpi.Total >= 0.15 ? "warn" : "info",
            Title = "Cơ cấu quản lý điều trị và bỏ trị / mất dấu",
            Fact = $"Trong {Int(kpi.Total)} bệnh nhân (ngày chốt {cutoff}), có {Int(kpi.Managed)} BN đang quản lý ({Pct(kpi.Managed, kpi.Total)}: " +
                $"{Int(kpi.Active)} đang điều trị tại chỗ, {Int(kpi.TransferredIn)} chuyển đến), {Int(kpi.Lost)} BN bỏ trị/mất dấu " +
                $"({Pct(kpi.Lost, kpi.Total)}, gồm {Int(kpi.LostByReason)} có lý do kết thúc và {Int(kpi.LostByOverdue)} quá hẹn >90 ngày)" +
                (kpi.MissingVisit != 0 ? $", {Int(kpi.MissingVisit)} hồ sơ thiếu ngày khám" : "") +
                $" và {Int(kpi.NoEpisode)} hồ sơ chưa có đợt điều trị.",
            Question = kpi.LostByOverdue > 0
                ? $"Trong {Int(kpi.LostByOverdue)} hồ sơ quá hẹn >90 ngày chưa ghi lý do kết thúc, bao nhiêu trường hợp đã chuyển cơ sở, tử vong cộng đồng hoặc chỉ chậm nhập lịch khám lên HMED?"
                : $"Các hồ sơ chưa có đợt điều trị ({Int(kpi.NoEpisode)}) đã được rà soát kết nối ARV hay đóng hồ sơ trùng chưa?",
        });

        // 2. Quá hạn tái khám.
        if (overdue.TotalOverdue > 0)
        {
            output.Add(new HmedInsight
            {
                Level = overdue.D31To90 >= 50 || overdue.Gt90 >= 100 ? "high" : "warn",
                Title = "Quá hạn tái khám theo mốc ngày",
                Fact = $"Ghi nhận {Int(overdue.TotalOverdue)} bệnh nhân quá hạn lịch hẹn tái khám đến ngày {cutoff}: ≤30 ngày có {Int(overdue.Le30)} BN, " +
                    $"31–90 ngày có {Int(overdue.D31To90)} BN, và >90 ngày có {Int(overdue.Gt90)} BN.",
                Question = $"Nhóm quá hẹn 31–90 ngày ({Int(overdue.D31To90)} BN) đã được phân công liên hệ nhắc tái khám trước khi vượt mốc 90 ngày chưa?",
            });
        }

        // 3. Tải lượng virus.
        if (kpi.Managed > 0)
        {
            var cov12 = kpi.Vl12mPct;
            output.Add(new HmedInsight
            {
                Level = cov12 is { } c && c < 0.5 ? "warn" : "info",
                Title = "Bao phủ và ức chế tải lượng vi rút (TLVR)",
                Fact = $"Trong {Int(kpi.Managed)} BN đang quản lý, có {Int(kpi.Vl12mCount)} BN ({Rate(cov12)}) có kết quả XN TLVR ghi ngày trong 12 tháng gần nhất" +
                    (kpi.VlUndatedManagedCount != 0 ? $" (ngoài ra còn {Int(kpi.VlUndatedManagedCount)} BN có ô TLVR gần nhất không ghi ngày)" : "") +
                    $". Trong {Int(kpi.VlInterpretableCount)} BN đang quản lý có kết quả TLVR đọc được, tỷ lệ ức chế <1.000 bản sao/mL đạt " +
                    $"{Rate(kpi.VlSuppressedPct)} ({Int(kpi.VlSuppressedCount)} BN, trong đó không phát hiện: {Int(kpi.VlUndetectedCount)}).",
                Question = cov12 is { } c8 && c8 < 0.8
                    ? $"Tỷ lệ có XN TLVR có ngày trong 12 tháng đang ở mức {Rate(cov12)} — dữ liệu sheet XET_NGHIEM_ đã được trích xuất và nhập đầy đủ từ phòng xét nghiệm chưa?"
                    : $"Các trường hợp TLVR ≥ 1.000 bản sao/mL ({Int(kpi.VlInterpretableCount - kpi.VlSuppressedCount)} BN) đã được tư vấn tăng cường tuân thủ và hẹn xét nghiệm lặp lại chưa?",
            });
        }

        // 4. Giữ chân theo đoàn hệ.
        var r6 = report.Retention.Overall.M6;
        var r12 = report.Retention.Overall.M12;
        var r24 = report.Retention.Overall.M24;
        if (r6.Eligible > 0 || r12.Eligible > 0 || r24.Eligible > 0)
        {
            output.Add(new HmedInsight
            {
                Level = (r12.Rate is { } rate && rate < 0.85) || r12.Unknown > r12.Eligible * 0.2 ? "warn" : "info",
                Title = "Giữ chân điều trị 6 / 12 / 24 tháng",
                Fact = $"Trên nhóm Bệnh nhân mới đủ thời gian quan sát: tỷ lệ giữ chân 6 tháng đạt {Rate(r6.Rate)} ({Int(r6.Retained)}/{Int(r6.Retained + r6.Discontinued)}, chưa xác định {Int(r6.Unknown)}), " +
                    $"12 tháng đạt {Rate(r12.Rate)} ({Int(r12.Retained)}/{Int(r12.Retained + r12.Discontinued)}, chưa xác định {Int(r12.Unknown)}), " +
                    $"24 tháng đạt {Rate(r24.Rate)} ({Int(r24.Retained)}/{Int(r24.Retained + r24.Discontinued)}, chưa xác định {Int(r24.Unknown)}).",
                Question = $"Nhóm “chưa xác định kết cục” ở mốc 12 tháng ({Int(r12.Unknown)} hồ sơ) có phải do thiếu lịch sử khám trong file trích xuất hay bệnh nhân đã gián đoạn chưa cập nhật ngày kết thúc?",
            });
        }

        // 5. Lao.
        if (tb.WithEpisode > 0)
        {
            output.Add(new HmedInsight
            {
                Level = tb.ScreenedPct is { } sp && sp < 0.8 ? "warn" : "info",
                Title = "Sàng lọc và điều trị lao",
                Fact = $"Có {Int(tb.Screened)} BN có bằng chứng sàng lọc lao ({Rate(tb.ScreenedPct)} trên {Int(tb.WithEpisode)} BN có đợt ĐT) và {Int(tb.Treated)} BN có ghi nhận điều trị lao.",
                Question = "Quy trình ghi nhận kết quả sàng lọc lao tại mỗi lượt khám (sheet LICH_SU_KHAM_ và DIEU_TRI_LAO_) và quản lý lao tiềm ẩn (TPT) đã được cập nhật đồng bộ chưa?",
            });
        }

        // 6. Chất lượng dữ liệu, thường trú ngoại tỉnh.
        var issues = new List<string>();
        if (quality.MissingRisk > 0)
        {
            issues.Add($"thiếu nhóm đối tượng: {Int(quality.MissingRisk)} ({Pct(quality.MissingRisk, quality.Total)})");
        }

        if (quality.AppointmentBeforeVisit > 0)
        {
            issues.Add($"ngày hẹn < ngày khám: {Int(quality.AppointmentBeforeVisit)}");
        }

        if (quality.EndDateNoReason > 0)
        {
            issues.Add($"có ngày kết thúc nhưng thiếu lý do: {Int(quality.EndDateNoReason)}");
        }

        if (quality.Cmnd9 > 0)
        {
            issues.Add($"CMND 9 số cần đổi CCCD: {Int(quality.Cmnd9)}");
        }

        if (quality.CccdInvalidTotal > 0)
        {
            issues.Add($"CCCD/giấy tờ sai cấu trúc: {Int(quality.CccdInvalidTotal)}");
        }

        if (quality.MissingCurrentAddress > 0)
        {
            issues.Add($"thiếu địa chỉ tạm trú: {Int(quality.MissingCurrentAddress)}");
        }

        if (issues.Count > 0)
        {
            output.Add(new HmedInsight
            {
                Level = quality.AppointmentBeforeVisit > 0 || quality.EndDateNoReason > 0 || quality.CccdInvalidTotal > 0 ? "warn" : "info",
                Title = "Tín hiệu chất lượng dữ liệu HMED",
                Fact = $"Các mục cần lưu ý trên {Int(quality.Total)} hồ sơ: {string.Join("; ", issues)}.",
                Question = "Cơ sở điều trị có thể ưu tiên rà soát, bổ sung trường nhóm đối tượng, chuẩn hóa ngày hẹn/lý do kết thúc và cập nhật CCCD 12 số trong đợt tái khám tới không?",
            });
        }

        if (jurisdiction.OutProvince > 0 && kpi.Managed > 0)
        {
            output.Add(new HmedInsight
            {
                Level = "info",
                Title = "Bệnh nhân đang điều trị có thường trú ngoại tỉnh",
                Fact = $"Trong {Int(kpi.Managed)} BN đang quản lý, có {Int(jurisdiction.InProvince)} BN thường trú trong tỉnh ({Pct(jurisdiction.InProvince, kpi.Managed)}) " +
                    $"và {Int(jurisdiction.OutProvince)} BN thường trú ngoại tỉnh ({Pct(jurisdiction.OutProvince, kpi.Managed)}).",
                Question = "Thông tin địa chỉ tạm trú/nơi ở hiện tại của nhóm thường trú ngoại tỉnh đã đầy đủ để phục vụ phối hợp quản lý và đối soát với HIV INFO chưa?",
            });
        }

        return output;
    }
}
