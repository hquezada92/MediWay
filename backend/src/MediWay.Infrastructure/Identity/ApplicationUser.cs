using Microsoft.AspNetCore.Identity;

namespace MediWay.Infrastructure.Identity;

/// <summary>
/// Application user (ASP.NET Core Identity). Lives in Infrastructure because the shared
/// <c>MediWayDbContext</c> derives from <c>IdentityDbContext</c> and must know these types;
/// feature modules reference Infrastructure for data access.
/// </summary>
/// <remarks>
/// Deliberately does NOT implement <c>ITenantEntity</c>: the automatic EF tenant query filter
/// would block login lookups (which run before a tenant is resolved). Tenant membership is
/// carried in <see cref="TenantId"/> and enforced via claims/authorization + explicit filters,
/// not the global query filter.
/// </remarks>
public class ApplicationUser : IdentityUser<Guid>
{
    public string? DisplayName { get; set; }

    /// <summary>Owning tenant. Null for application-level (cross-tenant) admins.</summary>
    public Guid? TenantId { get; set; }

    public bool IsActive { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; }
}
