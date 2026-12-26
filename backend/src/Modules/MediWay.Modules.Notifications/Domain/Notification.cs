using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Notifications.Domain;

public enum NotificationKind
{
    Prescription = 0,
    AppointmentScheduled = 1,
    AppointmentComingSoon = 2,
    AppointmentCanceled = 3,
    AppointmentCompleted = 4,
    Payment = 5,
}

public enum NotificationStatus
{
    Pending = 0,
    Sent = 1,
    Failed = 2,
}

/// <summary>
/// A notification record. Acts as the durable outbox: created Pending by the event dispatcher or
/// the reminder worker, then delivered by the background worker (Email channel) and marked
/// Sent/Failed. Tenant-owned (RLS + EF filter).
/// </summary>
public class Notification : TenantAggregateRoot
{
    public NotificationKind Kind { get; set; }

    public Guid? AppointmentId { get; set; }

    public Guid? PatientId { get; set; }

    /// <summary>Optional link to a payment record (payment link, confirmation, or failure).</summary>
    public Guid? PaymentId { get; set; }

    /// <summary>Delivery target email (e.g. the patient's contact email).</summary>
    public string? RecipientEmail { get; set; }

    /// <summary>Optional in-app recipient (staff user).</summary>
    public Guid? RecipientUserId { get; set; }

    public string Title { get; set; } = default!;

    public string Body { get; set; } = default!;

    public string Channel { get; set; } = "Email";

    public NotificationStatus Status { get; set; } = NotificationStatus.Pending;

    public DateTimeOffset? SentAt { get; set; }

    public string? FailedReason { get; set; }

    public int RetryCount { get; set; }

    /// <summary>Idempotency key so reminders/auto-notifications are not duplicated.</summary>
    public string? DedupeKey { get; set; }
}

/// <summary>
/// Per-user read receipt for a notification so each clinical staff member (Doctor / Assistant)
/// tracks their own unread inbox independently. Tenant-owned (RLS + EF filter).
/// </summary>
public class NotificationRead : BaseEntity, ITenantEntity
{
    public Guid TenantId { get; set; }

    public Guid NotificationId { get; set; }

    public Guid UserId { get; set; }

    public DateTimeOffset ReadAt { get; set; }
}

/// <summary>
/// Global (cross-tenant) template controlling auto-generation per notification kind.
/// Placeholders: {tenant}, {patient}, {doctor}, {when}, {reason}.
/// </summary>
public class NotificationTemplate
{
    public Guid Id { get; set; }

    public NotificationKind Kind { get; set; }

    public string SubjectTemplate { get; set; } = default!;

    public string BodyTemplate { get; set; } = default!;

    /// <summary>When false, auto-generation for this kind is disabled.</summary>
    public bool IsActive { get; set; } = true;
}
