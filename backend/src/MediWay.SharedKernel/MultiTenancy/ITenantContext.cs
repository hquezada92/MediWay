namespace MediWay.SharedKernel.MultiTenancy;

/// <summary>
/// Ambient tenant for the current request. Resolved from the authenticated user's <c>tenant_id</c>
/// claim (see API). <see cref="IgnoreTenantFilter"/> lets an application admin query across tenants.
/// </summary>
public interface ITenantContext
{
    Guid? TenantId { get; }

    bool IgnoreTenantFilter { get; }
}
