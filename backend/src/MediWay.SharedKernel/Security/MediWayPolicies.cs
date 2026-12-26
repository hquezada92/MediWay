namespace MediWay.SharedKernel.Security;

/// <summary>
/// Named authorization policies. Registered once in the API host; referenced by module endpoints
/// so authorization intent is declared at the edge and enforced centrally.
/// </summary>
public static class MediWayPolicies
{
    /// <summary>Application-level admin only (cross-tenant; manages tenants &amp; global templates).</summary>
    public const string AppAdminOnly = "app-admin-only";

    /// <summary>App admin OR tenant admin (tenant setup, audit logs, template viewing).</summary>
    public const string TenantAdminOrAbove = "tenant-admin-or-above";

    /// <summary>Roles permitted to provision lower-tier accounts (AppAdmin, TenantAdmin, Doctor).</summary>
    public const string UserManagement = "user-management";

    /// <summary>Clinic care staff only (Doctor, Assistant) — excludes platform/tenant admins from PHI.</summary>
    public const string ClinicalStaff = "clinical-staff";

    /// <summary>Clinic-scoped members (TenantAdmin, Doctor, Assistant) for reading non-PHI clinic configuration.</summary>
    public const string ClinicMember = "clinic-member";

    /// <summary>Clinic configuration managers (TenantAdmin, Doctor) for managing non-PHI clinic catalogs.</summary>
    public const string ClinicConfiguration = "clinic-configuration";

    /// <summary>Doctor only (prescriptions and destructive clinical record actions).</summary>
    public const string DoctorOnly = "doctor-only";

    /// <summary>Any authenticated user.</summary>
    public const string AnyAuthenticated = "any-authenticated";
}
