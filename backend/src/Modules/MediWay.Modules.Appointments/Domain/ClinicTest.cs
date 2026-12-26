using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Appointments.Domain;

/// <summary>
/// A clinic-configured required test / diagnostic study catalog entry (e.g. CBC, Lipid Panel, Chest X-Ray).
/// Tenant-owned, audited, soft-deletable. Selected from when scheduling or updating appointments.
/// </summary>
public class ClinicTest : TenantAggregateRoot
{
    public string Name { get; set; } = default!;

    public string? Category { get; set; }

    public string? DefaultNotes { get; set; }

    public bool IsActive { get; set; } = true;
}
