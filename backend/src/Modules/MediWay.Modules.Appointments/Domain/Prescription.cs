using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Appointments.Domain;

/// <summary>
/// A prescription generated for an appointment. Acts as the appointment's clinical documentation.
/// </summary>
public class Prescription : TenantAggregateRoot
{
    public Guid AppointmentId { get; set; }

    public Appointment? Appointment { get; set; }

    public Guid PatientId { get; set; }

    public string Title { get; set; } = default!;

    public string? Instructions { get; set; }

    public ICollection<PrescriptionItem> Items { get; set; } = new List<PrescriptionItem>();
}

public class PrescriptionItem : BaseEntity, ITenantEntity
{
    public Guid PrescriptionId { get; set; }

    public Prescription? Prescription { get; set; }

    public Guid TenantId { get; set; }

    public string Medication { get; set; } = default!;

    public string? Dosage { get; set; }

    public string? Frequency { get; set; }

    public string? Duration { get; set; }
}
