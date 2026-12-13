using System.Security.Cryptography;
using System.Text;

namespace MediWay.Infrastructure.Security;

/// <summary>Security configuration (bound from the <c>Security</c> section).</summary>
public sealed class SecurityOptions
{
    public const string SectionName = "Security";

    /// <summary>Base64-encoded 32-byte key for field-level (PII) encryption. Dev-only in appsettings; prod via secrets/KMS.</summary>
    public string FieldEncryptionKey { get; set; } = string.Empty;

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(FieldEncryptionKey)
        && Convert.FromBase64String(FieldEncryptionKey).Length == 32;
}

/// <summary>Encrypts/decrypts sensitive data at rest (AES-256-GCM).</summary>
public interface IEncryptionService
{
    string Encrypt(string plaintext);

    string Decrypt(string ciphertext);

    byte[] EncryptBytes(byte[] plaintext);

    byte[] DecryptBytes(byte[] payload);
}

/// <summary>
/// AES-256-GCM encryption. Byte payload layout: nonce(12) || ciphertext || tag(16).
/// String form is the base64 of that payload. Authenticated: tampering fails decryption.
/// </summary>
public sealed class EncryptionService : IEncryptionService
{
    private const int NonceSize = 12;
    private const int TagSize = 16;

    private readonly byte[] _key;

    public EncryptionService(Microsoft.Extensions.Options.IOptions<SecurityOptions> options)
    {
        var keyBytes = Convert.FromBase64String(options.Value.FieldEncryptionKey);
        if (keyBytes.Length != 32)
        {
            throw new InvalidOperationException("Security:FieldEncryptionKey must be a base64-encoded 32-byte key.");
        }

        _key = keyBytes;
    }

    public string Encrypt(string plaintext) => Convert.ToBase64String(EncryptBytes(Encoding.UTF8.GetBytes(plaintext)));

    public string Decrypt(string ciphertext) => Encoding.UTF8.GetString(DecryptBytes(Convert.FromBase64String(ciphertext)));

    public byte[] EncryptBytes(byte[] plaintext)
    {
        var nonce = new byte[NonceSize];
        RandomNumberGenerator.Fill(nonce);

        var ct = new byte[plaintext.Length];
        var tag = new byte[TagSize];
        using var aes = new AesGcm(_key, TagSize);
        aes.Encrypt(nonce, plaintext, ct, tag);

        var payload = new byte[NonceSize + ct.Length + TagSize];
        nonce.CopyTo(payload, 0);
        ct.CopyTo(payload, NonceSize);
        tag.CopyTo(payload, NonceSize + ct.Length);

        return payload;
    }

    public byte[] DecryptBytes(byte[] payload)
    {
        var nonce = payload[..NonceSize];
        var tag = payload[^TagSize..];
        var ct = payload[NonceSize..^TagSize];

        var pt = new byte[ct.Length];
        using var aes = new AesGcm(_key, TagSize);
        aes.Decrypt(nonce, ct, tag, pt);

        return pt;
    }
}
