using System.Text;
using Head.Security;

namespace Head.Security.Tests;

public sealed class KeyVaultTests
{
    // Tham số nhẹ để kiểm thử chạy nhanh; tham số thật được đo trong tools/Head.Bench.
    private static readonly KdfParameters Fast = new(8 * 1024, 1);
    private static readonly DateTimeOffset Now = new(2026, 12, 11, 8, 0, 0, TimeSpan.Zero);

    [Fact]
    public void Unlock_with_correct_password_returns_the_same_data_key()
    {
        var (doc, dek) = KeyVault.Create("Nguyễn Văn A", "mật khẩu đủ dài 2026", Fast, Now);
        using (dek)
        using (var unlocked = KeyVault.TryUnlock(doc, "mật khẩu đủ dài 2026"))
        {
            Assert.NotNull(unlocked);
            Assert.True(unlocked.Span.SequenceEqual(dek.Span));
        }
    }

    [Fact]
    public void Unlock_with_wrong_password_returns_null()
    {
        var (doc, dek) = KeyVault.Create("A", "mật khẩu đủ dài 2026", Fast, Now);
        dek.Dispose();
        Assert.Null(KeyVault.TryUnlock(doc, "mật khẩu đủ dài 2027"));
    }

    [Fact]
    public void Password_typed_as_NFD_unlocks_envelope_sealed_with_NFC()
    {
        const string password = "Hà Nội mùa thu 2026";
        var (doc, dek) = KeyVault.Create("A", password.Normalize(NormalizationForm.FormC), Fast, Now);
        dek.Dispose();
        using var unlocked = KeyVault.TryUnlock(doc, password.Normalize(NormalizationForm.FormD));
        Assert.NotNull(unlocked);
    }

    [Fact]
    public void Change_password_keeps_data_key_and_invalidates_old_password()
    {
        var (doc, dek) = KeyVault.Create("A", "mật khẩu cũ 123456", Fast, Now);
        using (dek)
        {
            var changed = KeyVault.ChangePassword(doc, dek, "mật khẩu mới 654321", Fast);
            Assert.Null(KeyVault.TryUnlock(changed, "mật khẩu cũ 123456"));
            using var unlocked = KeyVault.TryUnlock(changed, "mật khẩu mới 654321");
            Assert.NotNull(unlocked);
            Assert.True(unlocked.Span.SequenceEqual(dek.Span));
            Assert.Single(changed.Envelopes);
        }
    }

    [Fact]
    public void Recovery_code_unlocks_with_lowercase_and_confusable_characters()
    {
        var code = RecoveryCode.Generate();
        var (doc, dek) = KeyVault.Create("A", "mật khẩu đủ dài 2026", Fast, Now);
        using (dek)
        {
            doc = KeyVault.SetRecovery(doc, dek, code, Fast);
            var typed = code.ToLowerInvariant().Replace('0', 'o').Replace('1', 'l').Replace("-", " ");
            using var unlocked = KeyVault.TryUnlock(doc, typed, EnvelopeKinds.Recovery);
            Assert.NotNull(unlocked);
            Assert.True(unlocked.Span.SequenceEqual(dek.Span));
        }
    }

    [Fact]
    public void Replacing_recovery_code_invalidates_the_old_code()
    {
        var oldCode = RecoveryCode.Generate();
        var newCode = RecoveryCode.Generate();
        var (doc, dek) = KeyVault.Create("A", "mật khẩu đủ dài 2026", Fast, Now);
        using (dek)
        {
            doc = KeyVault.SetRecovery(doc, dek, oldCode, Fast);
            doc = KeyVault.SetRecovery(doc, dek, newCode, Fast);
            Assert.Null(KeyVault.TryUnlock(doc, oldCode, EnvelopeKinds.Recovery));
            Assert.Equal(2, doc.Envelopes.Count);
        }
    }

    [Fact]
    public void Tampered_envelope_does_not_unlock()
    {
        var (doc, dek) = KeyVault.Create("A", "mật khẩu đủ dài 2026", Fast, Now);
        dek.Dispose();
        var envelope = doc.Envelopes[0];
        var wrapped = Convert.FromBase64String(envelope.WrappedKey);
        wrapped[0] ^= 0x01;
        var tampered = doc with { Envelopes = [envelope with { WrappedKey = Convert.ToBase64String(wrapped) }] };
        Assert.Null(KeyVault.TryUnlock(tampered, "mật khẩu đủ dài 2026"));
    }

    [Fact]
    public void Password_envelope_cannot_be_reused_as_recovery_envelope()
    {
        var (doc, dek) = KeyVault.Create("A", "MATKHAUDUDAI0123456789AB", Fast, Now);
        dek.Dispose();
        var swapped = doc with { Envelopes = [doc.Envelopes[0] with { Kind = EnvelopeKinds.Recovery }] };
        Assert.Null(KeyVault.TryUnlock(swapped, "MATKHAUDUDAI0123456789AB", EnvelopeKinds.Recovery));
    }

    [Fact]
    public void Keystore_file_round_trips()
    {
        var dir = Directory.CreateTempSubdirectory("head-ks-");
        try
        {
            var path = Path.Combine(dir.FullName, KeystoreFile.FileName);
            var (doc, dek) = KeyVault.Create("Trần Thị B", "mật khẩu đủ dài 2026", Fast, Now);
            dek.Dispose();
            KeystoreFile.Save(path, doc);
            var loaded = KeystoreFile.TryLoad(path);
            Assert.NotNull(loaded);
            Assert.Equal("Trần Thị B", loaded.User.Name);
            using var unlocked = KeyVault.TryUnlock(loaded, "mật khẩu đủ dài 2026");
            Assert.NotNull(unlocked);
            Assert.Single(Directory.GetFiles(dir.FullName));
        }
        finally
        {
            dir.Delete(recursive: true);
        }
    }

    [Fact]
    public void Disposed_secret_key_is_zeroed_and_unusable()
    {
        var key = SecretKey.Generate();
        key.Dispose();
        Assert.True(key.IsDisposed);
        Assert.Throws<ObjectDisposedException>(() => key.Span.Length);
    }
}
