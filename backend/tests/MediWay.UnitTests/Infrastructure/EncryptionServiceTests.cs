using MediWay.Infrastructure.Security;
using Microsoft.Extensions.Options;
using Shouldly;

namespace MediWay.UnitTests.Infrastructure;

public class EncryptionServiceTests
{
    private static EncryptionService Create() =>
        new(Options.Create(new SecurityOptions
        {
            // base64 of bytes 0..31 (32 bytes) — test-only key.
            FieldEncryptionKey = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=",
        }));

    [Fact]
    public void RoundTrip_Returns_Original_Plaintext()
    {
        var svc = Create();
        const string pii = "patient@example.com";

        var cipher = svc.Encrypt(pii);
        var plain = svc.Decrypt(cipher);

        plain.ShouldBe(pii);
        cipher.ShouldNotBe(pii);
    }

    [Fact]
    public void Encrypt_Produces_Different_Ciphertext_Each_Time_NondeterministicNonce()
    {
        var svc = Create();
        const string pii = "555-1234";

        svc.Encrypt(pii).ShouldNotBe(svc.Encrypt(pii));
    }

    [Fact]
    public void Decrypt_Detects_Tampering_AuthenticatedEncryption()
    {
        var svc = Create();
        var cipher = svc.Encrypt("secret");

        var bytes = Convert.FromBase64String(cipher);
        bytes[^1] ^= 0xFF; // flip a bit in the auth tag
        var tampered = Convert.ToBase64String(bytes);

        Should.Throw<System.Security.Cryptography.AuthenticationTagMismatchException>(
            () => svc.Decrypt(tampered));
    }
}
