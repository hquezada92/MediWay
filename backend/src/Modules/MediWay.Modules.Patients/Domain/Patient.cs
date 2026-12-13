using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Patients.Domain;

/// <summary>
/// A patient record (reference pattern for a tenant-owned, audited, soft-deletable aggregate).
/// Basic fields only — more will be added later per the guide.
/// </summary>
public class Patient : TenantAggregateRoot
{
    public string FirstName { get; set; } = default!;

    public string LastName { get; set; } = default!;

    /// <summary>Sensitive PII — candidate for field-level encryption in Phase 2.</summary>
    public string? Email { get; set; }

    /// <summary>Sensitive PII — candidate for field-level encryption in Phase 2.</summary>
    public string? Phone { get; set; }

    public DateOnly? DateOfBirth { get; set; }

    /// <summary>National identifier (e.g. DUI in El Salvador) — encrypt at rest in Phase 2.</summary>
    public string? NationalId { get; set; }

    public string? Notes { get; set; }
}
