using Head.Security;

namespace Head.Security.Tests;

public sealed class PolicyTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 11, 8, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData("ngắn", PasswordProblem.TooShort)]
    [InlineData("1234567890", PasswordProblem.TooCommon)]
    [InlineData("nguyenvana-2026-ok", PasswordProblem.ContainsUserName)]
    [InlineData("đồng hồ cát 2026", PasswordProblem.None)]
    public void Password_policy(string password, PasswordProblem expected) =>
        Assert.Equal(expected, PasswordPolicy.Check(password, "nguyenvana"));

    [Fact]
    public void Password_length_counts_characters_not_bytes()
    {
        // 10 ký tự tiếng Việt có dấu, dạng tổ hợp NFD dài hơn 10 đơn vị UTF-16.
        Assert.Equal(PasswordProblem.None, PasswordPolicy.Check("ầầầầầầầầầầ".Normalize(System.Text.NormalizationForm.FormD)));
    }

    [Fact]
    public void Lockout_starts_after_five_failures_and_doubles()
    {
        var state = LockoutState.None;
        for (var i = 0; i < 4; i++)
        {
            state = LockoutPolicy.RegisterFailure(state, Now);
            Assert.False(LockoutPolicy.IsLocked(state, Now));
        }

        state = LockoutPolicy.RegisterFailure(state, Now);
        Assert.Equal(TimeSpan.FromSeconds(30), LockoutPolicy.RemainingDelay(state, Now));

        for (var i = 0; i < 5; i++)
        {
            state = LockoutPolicy.RegisterFailure(state, Now);
        }

        Assert.Equal(TimeSpan.FromSeconds(60), LockoutPolicy.RemainingDelay(state, Now));
        Assert.Equal(LockoutState.None, LockoutPolicy.RegisterSuccess());
    }

    [Fact]
    public void Lockout_delay_is_capped_at_fifteen_minutes()
    {
        var state = LockoutState.None;
        for (var i = 0; i < 200; i++)
        {
            state = LockoutPolicy.RegisterFailure(state, Now);
        }

        Assert.True(LockoutPolicy.RemainingDelay(state, Now) <= TimeSpan.FromMinutes(15));
    }

    [Fact]
    public void Recovery_code_has_expected_shape()
    {
        var code = RecoveryCode.Generate();
        Assert.Equal(29, code.Length); // 24 ký tự + 5 dấu gạch
        Assert.True(RecoveryCode.IsWellFormed(code));
        Assert.False(RecoveryCode.IsWellFormed("ABCD-EFGH"));
    }
}
