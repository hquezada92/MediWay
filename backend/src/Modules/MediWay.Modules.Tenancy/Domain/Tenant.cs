using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Tenancy.Domain;

/// <summary>
/// A tenant (medical practice/clinic). This is the multi-tenancy root: every other tenant-owned
/// entity references a tenant via <c>TenantId</c>. Managed only by application admins.
/// </summary>
public class Tenant : AuditableEntity, ISoftDeletable
{
    public string Name { get; set; } = default!;

    /// <summary>Unique, URL-safe identifier used for tenant resolution.</summary>
    public string Slug { get; set; } = default!;

    public TenantStatus Status { get; set; } = TenantStatus.Active;

    public bool IsDeleted { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}

public enum TenantStatus
{
    Active = 0,
    Suspended = 1,
    Archived = 2,
}
