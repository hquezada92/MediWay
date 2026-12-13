using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;

namespace MediWay.Api.MultiTenancy;

/// <summary>
/// Resolves the ambient tenant from the authenticated user's <c>tenant_id</c> claim.
/// Application admins (role <see cref="MediWayRoles.AppAdmin"/>) bypass tenant filtering.
/// </summary>
public sealed class HttpContextTenantContext : ITenantContext
{
    private readonly IHttpContextAccessor _accessor;

    public HttpContextTenantContext(IHttpContextAccessor accessor) => _accessor = accessor;

    public Guid? TenantId
    {
        get
        {
            var raw = _accessor.HttpContext?.User?.FindFirst(MediWayClaims.TenantId)?.Value;
            return Guid.TryParse(raw, out var tenantId) ? tenantId : null;
        }
    }

    public bool IgnoreTenantFilter =>
        _accessor.HttpContext?.User?.IsInRole(MediWayRoles.AppAdmin) ?? false;
}
