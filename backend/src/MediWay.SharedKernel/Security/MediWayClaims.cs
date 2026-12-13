namespace MediWay.SharedKernel.Security;

/// <summary>Custom JWT/claim type names used across the app.</summary>
public static class MediWayClaims
{
    /// <summary>Carries the authenticated user's tenant id.</summary>
    public const string TenantId = "tenant_id";
}

/// <summary>Well-known role names. Feature-level authorization builds on these + claims.</summary>
public static class MediWayRoles
{
    /// <summary>Application-level admin (cross-tenant). Can manage tenants.</summary>
    public const string AppAdmin = "AppAdmin";

    /// <summary>Administers a single tenant (manages doctors/staff/patients).</summary>
    public const string TenantAdmin = "TenantAdmin";

    /// <summary>Doctor within a tenant.</summary>
    public const string Doctor = "Doctor";

    /// <summary>Assistant/medic/helper sub-account within a tenant.</summary>
    public const string Assistant = "Assistant";
}
