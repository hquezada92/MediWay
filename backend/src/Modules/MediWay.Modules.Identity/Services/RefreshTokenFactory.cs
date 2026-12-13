using System.Security.Cryptography;
using System.Text;

namespace MediWay.Modules.Identity.Services;

/// <summary>Creates opaque refresh tokens and their stored hashes (raw value never persisted).</summary>
public static class RefreshTokenFactory
{
    public static string CreateOpaque() =>
        Convert.ToBase64String(RandomNumberGenerator.GetBytes(48))
            .Replace('+', '-').Replace('/', '_').TrimEnd('=');

    public static string Hash(string opaque) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(opaque))).ToLowerInvariant();
}
