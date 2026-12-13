namespace MediWay.SharedKernel.Security;

/// <summary>JWT configuration bound from the <c>Jwt</c> configuration section.</summary>
public sealed class JwtOptions
{
    public const string SectionName = "Jwt";

    public string Issuer { get; set; } = "MediWay";

    public string Audience { get; set; } = "MediWay";

    /// <summary>Symmetric signing key. Dev-only in appsettings; production must supply via secrets.</summary>
    public string Key { get; set; } = string.Empty;

    public int AccessTokenMinutes { get; set; } = 15;

    public int RefreshTokenDays { get; set; } = 7;

    public bool IsConfigured => !string.IsNullOrWhiteSpace(Key) && Key.Length >= 32;
}
