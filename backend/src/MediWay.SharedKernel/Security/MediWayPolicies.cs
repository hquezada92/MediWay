namespace MediWay.SharedKernel.Security;

/// <summary>
/// Named authorization policies. Registered once in the API host; referenced by module endpoints
/// so authorization intent is declared at the edge and enforced centrally.
/// </summary>
public static class MediWayPolicies
{
    /// <summary>Application-level admin only (cross-tenant; manages tenants).</summary>
    public const string AppAdminOnly = "app-admin-only";

    /// <summary>App admin OR tenant admin (manages users/patients within a tenant).</summary>
    public const string TenantAdminOrAbove = "tenant-admin-or-above";

    /// <summary>App admin, tenant admin, OR doctor (clinical features).</summary>
    public const string DoctorOrAbove = "doctor-or-above";

    /// <summary>Any authenticated user.</summary>
    public const string AnyAuthenticated = "any-authenticated";
}
