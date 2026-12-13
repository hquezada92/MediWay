namespace MediWay.Modules.Notifications;

/// <summary>
/// Notifications module (Phase 6): notification types (Prescription, Scheduled appointment,
/// Appointment soon, Appointment canceled, Payment), rule-based auto-generation, email delivery
/// via an <c>IEmailSender</c> abstraction, a durable job/outbox scheduler for reminders, and a
/// per-appointment notification history.
/// </summary>
public static class NotificationsModule
{
    public const string Name = "Notifications";
}
