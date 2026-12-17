using System.Text;
using MediWay.Infrastructure.Security;
using MediWay.SharedKernel.Security;

namespace MediWay.Api.Security;

/// <summary>
/// Fail-closed startup validation for cryptographic configuration (<c>Jwt:Key</c> and
/// <c>Security:FieldEncryptionKey</c>). Prevents running outside Development with missing,
/// weak, or well-known development placeholder keys.
/// </summary>
public static class StartupSecurityValidator
{
    public const string KnownDevFieldEncryptionKey = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8=";
    private const int MinJwtKeyBytes = 32;

    public static void Validate(IConfiguration configuration, bool isDevelopment)
    {
        var jwt = configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
        var jwtBytes = Encoding.UTF8.GetByteCount(jwt.Key ?? string.Empty);

        if (jwtBytes < MinJwtKeyBytes)
        {
            throw new InvalidOperationException(
                $"Jwt:Key must be configured with at least {MinJwtKeyBytes} bytes.");
        }

        if (!isDevelopment && IsDevPlaceholderKey(jwt.Key!))
        {
            throw new InvalidOperationException(
                "Jwt:Key must not use a development or test placeholder value outside Development.");
        }

        var security = configuration.GetSection(SecurityOptions.SectionName).Get<SecurityOptions>() ?? new SecurityOptions();
        byte[] fieldKeyBytes;
        try
        {
            fieldKeyBytes = Convert.FromBase64String(security.FieldEncryptionKey ?? string.Empty);
        }
        catch (FormatException ex)
        {
            throw new InvalidOperationException("Security:FieldEncryptionKey must be valid base64.", ex);
        }

        if (fieldKeyBytes.Length != 32)
        {
            throw new InvalidOperationException(
                "Security:FieldEncryptionKey must decode to exactly 32 bytes (AES-256).");
        }

        if (!isDevelopment && string.Equals(security.FieldEncryptionKey, KnownDevFieldEncryptionKey, StringComparison.Ordinal))
        {
            throw new InvalidOperationException(
                "Security:FieldEncryptionKey must not use the development placeholder key outside Development.");
        }
    }

    private static bool IsDevPlaceholderKey(string key) =>
        key.Contains("DEV-ONLY", StringComparison.OrdinalIgnoreCase)
        || key.Contains("integration-test", StringComparison.OrdinalIgnoreCase);
}
