using Microsoft.AspNetCore.Identity;

namespace MediWay.Modules.Identity.Domain;

/// <summary>
/// Application user (ASP.NET Core Identity). Users belong to a tenant; application-level admins
/// may have a null <see cref="TenantId"/>.
/// </summary>
public class ApplicationUser : IdentityUser<Guid>
{
    public string? DisplayName { get; set; }

    /// <summary>Owning tenant. Null for application-level (cross-tenant) admins.</summary>
    /// <remarks>
    /// TODO(Phase 1): decide whether to enforce an automatic tenant query filter on users.
    /// Login flows run before a tenant is resolved, so authentication must either resolve the
    /// tenant first (e.g. by slug/subdomain) or bypass the filter explicitly.
    /// </remarks>
    public Guid? TenantId { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; }
}
