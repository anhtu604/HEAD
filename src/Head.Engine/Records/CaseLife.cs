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

/// <summary>Còn sống, tử vong tại ngày chốt và sự kiện tử vong hợp lệ của HEAD 1.0.</summary>
public static class CaseLife
{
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
