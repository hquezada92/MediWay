using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Appointments.Domain;

public enum AppointmentStatus
{
    Scheduled = 0,
    Completed = 1,
    Canceled = 2,
    NoShow = 3,
}

/// <summary>
/// A scheduled consultation between a patient and a doctor. Tenant-owned, audited, soft-deletable.
/// Status transitions are guarded (see AppointmentStateGuard): Scheduled is the only non-terminal state.
/// </summary>
public class Appointment : TenantAggregateRoot
{
    public Guid PatientId { get; set; }

    public Guid DoctorId { get; set; }

    public DateTimeOffset ScheduledAt { get; set; }

    public int DurationMinutes { get; set; } = 30;

    public AppointmentStatus Status { get; set; } = AppointmentStatus.Scheduled;

    public string? Reason { get; set; }

    /// <summary>Clinical notes recorded by the doctor for this appointment — encrypted at rest.</summary>
    [Encrypted]
    public string? Notes { get; set; }

    public string? CancelReason { get; set; }

    public DateTimeOffset? CancelledAt { get; set; }

    /// <summary>When the appointment was last rescheduled.</summary>
    public DateTimeOffset? RescheduledAt { get; set; }

    /// <summary>The time before the most recent reschedule (audit).</summary>
    public DateTimeOffset? PreviousScheduledAt { get; set; }

    /// <summary>Links a "next appointment" to the one it follows.</summary>
    public Guid? PreviousAppointmentId { get; set; }

    public ICollection<AppointmentTest> Tests { get; set; } = new List<AppointmentTest>();
}

/// <summary>Optional required-test detail registered against an appointment.</summary>
public class AppointmentTest : BaseEntity, ITenantEntity
{
    public Guid AppointmentId { get; set; }

    public Appointment? Appointment { get; set; }

    public Guid TenantId { get; set; }

    public string TestName { get; set; } = default!;

    public string? Notes { get; set; }

    public bool IsCompleted { get; set; }
}

/// <summary>Guards appointment status transitions (state machine).</summary>
public static class AppointmentStateGuard
{
    public static bool CanReschedule(Appointment a) => a.Status == AppointmentStatus.Scheduled;

    public static bool CanCancel(Appointment a) => a.Status == AppointmentStatus.Scheduled;

    public static bool CanComplete(Appointment a) => a.Status == AppointmentStatus.Scheduled;

    public static bool CanMarkNoShow(Appointment a) => a.Status == AppointmentStatus.Scheduled;
}
