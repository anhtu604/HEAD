using System.Text.RegularExpressions;
using Head.Engine.Text;

namespace Head.Engine.Records;

/// <summary>Tình trạng của hồ sơ tại một ngày chốt (<c>classifyLifeAtCutoff</c>).</summary>
public enum LifeState
{
    /// <summary>Chưa có Ngày XNKĐ hợp lệ hoặc XNKĐ sau ngày chốt.</summary>
    Out,

    /// <summary>Tử vong không rõ ngày.</summary>
    Unknown,

    /// <summary>Tử vong đến ngày chốt.</summary>
    Dead,

    /// <summary>Còn sống tại ngày chốt.</summary>
    Alive,
}

/// <summary>Điều trị ARV tại ngày chốt (<c>classifyArvAtCutoff</c>).</summary>
public enum ArvState
{
    /// <summary>Không đang điều trị.</summary>
    Inactive,

    /// <summary>Đang điều trị.</summary>
    Active,

    /// <summary>Chưa xác định: trạng thái hiện tại là ngừng, bỏ, chuyển đi… nhưng ngày tính sớm hơn ngày chốt dữ liệu.</summary>
    Unknown,
}

/// <summary>Còn sống, tử vong, điều trị ARV tại ngày chốt và sự kiện tử vong hợp lệ của HEAD 1.0.</summary>
public static partial class CaseLife
{
    [GeneratedRegex("^(?:da)?(botri|matdau|chuyendi|ngung|tamngung|dungdieutri|tuvong|dachet|dead|stopped|lost|transferredout)", RegexOptions.CultureInvariant)]
    private static partial Regex StoppedArt();

    /// <summary><c>validArvStart</c>: ngày bắt đầu ARV hợp lệ, không trước Ngày XNKĐ.</summary>
    public static bool ValidArvStart(CaseRecord r) => r.ArvDate is { } arv && r.DxDate is { } dx && arv >= dx;

    /// <summary>
    /// <c>classifyArvAtCutoff</c>: điều trị ARV tại <paramref name="cutoff"/> (ngày tính còn sống) với ngày chốt dữ liệu
    /// <paramref name="dataCutoff"/>.
    /// </summary>
    public static ArvState ArvAtCutoff(CaseRecord r, DateOnly cutoff, DateOnly? dataCutoff, LifeState life)
    {
        if (life != LifeState.Alive || (r.ArvDate is { } arv && arv > cutoff))
        {
            return ArvState.Inactive;
        }

        var started = ValidArvStart(r);
        if (r.ArvEndDate is { } end)
        {
            return started && end > cutoff ? ArvState.Active : ArvState.Inactive;
        }

        if (StoppedArt().IsMatch(TextNormalizer.AlnumKey(r.ArtStatus)))
        {
            return dataCutoff is { } data && cutoff < data ? ArvState.Unknown : ArvState.Inactive;
        }

        return started ? ArvState.Active : ArvState.Inactive;
    }

    /// <summary><c>classifyLifeAtCutoff</c>: ngoài kỳ, tử vong không rõ ngày, tử vong, còn sống.</summary>
    public static LifeState AtCutoff(CaseRecord r, DateOnly? cutoff)
    {
        if (cutoff is not { } c || r.DxDate is not { } dx || dx > c)
        {
            return LifeState.Out;
        }

        if (LogicFlags.UnknownDeathDate(r))
        {
            return LifeState.Unknown;
        }

        return r.DeathDate is { } death && death <= c ? LifeState.Dead : LifeState.Alive;
    }

    /// <summary><c>validDeathEvent</c>: có Ngày XNKĐ, ngày tử vong không trước XNKĐ và không sai định dạng.</summary>
    public static bool ValidDeathEvent(CaseRecord r) =>
        r.DxDate is { } dx && r.DeathDate is { } death && death >= dx && !r.DeathDateInvalid;
}
