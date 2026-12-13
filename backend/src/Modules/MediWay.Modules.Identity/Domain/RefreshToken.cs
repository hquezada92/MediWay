namespace MediWay.Modules.Identity.Domain;

/// <summary>
/// Opaque refresh token, stored hashed, enabling rotation and revocation.
/// The raw value is returned to the client once and never persisted.
/// </summary>
public class RefreshToken
{
    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public Guid? TenantId { get; set; }

    /// <summary>SHA-256 hash of the opaque token value.</summary>
    public string TokenHash { get; set; } = default!;

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? RevokedAt { get; set; }

    /// <summary>Hash of the token that replaced this one during rotation (audit chain).</summary>
    public string? ReplacedByHash { get; set; }

    public bool IsRevoked => RevokedAt is not null;

    public bool IsExpired(DateTimeOffset now) => ExpiresAt <= now;
}
