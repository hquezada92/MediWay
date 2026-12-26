using System.Globalization;
using MediWay.Infrastructure.Identity;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.Modules.Billing.Domain;
using MediWay.Modules.Notifications.Domain;
using MediWay.Modules.Patients.Domain;
using MediWay.SharedKernel.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace MediWay.Modules.Notifications.Application;

/// <summary>
/// Real <see cref="IDomainEventPublisher"/>: turns appointment/prescription/payment lifecycle events into
/// Pending <see cref="Notification"/> outbox rows (rendered from active templates, deduped, enriched with
/// patient, appointment, and payment references). The background worker delivers them.
/// </summary>
public sealed class NotificationEventDispatcher : IDomainEventPublisher
{
    private readonly MediWayDbContext _db;
    private readonly ILogger<NotificationEventDispatcher> _logger;

    public NotificationEventDispatcher(MediWayDbContext db, ILogger<NotificationEventDispatcher> logger)
    {
        _db = db;
        _logger = logger;
    }

    public async Task PublishAsync<TEvent>(TEvent domainEvent, CancellationToken cancellationToken = default)
        where TEvent : IDomainEvent
    {
        _logger.LogInformation("Domain event {EventType}: {@DomainEvent}", typeof(TEvent).Name, domainEvent);

        switch (domainEvent)
        {
            case AppointmentScheduled e:
                await EnqueueAsync(NotificationKind.AppointmentScheduled, e.TenantId, e.AppointmentId, e.PatientId,
                    paymentId: null, $"sched:{e.AppointmentId}", e.ScheduledAt, reason: null, cancellationToken);
                break;

            case AppointmentRescheduled e:
                await EnqueueAsync(NotificationKind.AppointmentScheduled, e.TenantId, e.AppointmentId, e.PatientId,
                    paymentId: null, $"resched:{e.AppointmentId}:{e.NewScheduledAt:O}", e.NewScheduledAt,
                    reason: $"Rescheduled from {e.PreviousScheduledAt:yyyy-MM-dd HH:mm}.", cancellationToken);
                break;

            case AppointmentCanceled e:
                await EnqueueAsync(NotificationKind.AppointmentCanceled, e.TenantId, e.AppointmentId, e.PatientId,
                    paymentId: null, $"cancel:{e.AppointmentId}", e.ScheduledAt, reason: e.CancelReason, cancellationToken);
                break;

            case AppointmentCompleted e:
                await EnqueueAsync(NotificationKind.AppointmentCompleted, e.TenantId, e.AppointmentId, e.PatientId,
                    paymentId: null, $"complete:{e.AppointmentId}", e.ScheduledAt, reason: null, cancellationToken);
                break;

            case PrescriptionCreated e:
            {
                var rxInfo = await _db.Set<Prescription>().IgnoreQueryFilters().AsNoTracking()
                    .Where(p => p.Id == e.PrescriptionId)
                    .Select(p => new { p.Title })
                    .FirstOrDefaultAsync(cancellationToken);

                var apptWhen = await _db.Set<Appointment>().IgnoreQueryFilters().AsNoTracking()
                    .Where(a => a.Id == e.AppointmentId)
                    .Select(a => (DateTimeOffset?)a.ScheduledAt)
                    .FirstOrDefaultAsync(cancellationToken);

                await EnqueueAsync(NotificationKind.Prescription, e.TenantId, e.AppointmentId, e.PatientId,
                    paymentId: null, $"rx:{e.PrescriptionId}", apptWhen, reason: rxInfo?.Title, cancellationToken);
                break;
            }

            case PaymentLinkSent e:
                await EnqueuePaymentAsync(e.TenantId, e.PaymentId, e.PatientId, e.AmountCents, e.Currency,
                    $"paylink:{e.PaymentId}", "Payment link sent", extraDetail: null, cancellationToken);
                break;

            case PaymentPaid e:
                await EnqueuePaymentAsync(e.TenantId, e.PaymentId, e.PatientId, e.AmountCents, e.Currency,
                    $"paypaid:{e.PaymentId}", "Payment received", extraDetail: null, cancellationToken);
                break;

            case PaymentFailed e:
                await EnqueuePaymentAsync(e.TenantId, e.PaymentId, e.PatientId, e.AmountCents, e.Currency,
                    $"payfailed:{e.PaymentId}", "Payment failed", extraDetail: e.Reason, cancellationToken);
                break;
        }
    }

    private async Task EnqueuePaymentAsync(
        Guid tenantId,
        Guid paymentId,
        Guid patientId,
        long amountCents,
        string currency,
        string dedupeKey,
        string summaryPrefix,
        string? extraDetail,
        CancellationToken cancellationToken)
    {
        var payment = await _db.Set<Payment>().IgnoreQueryFilters().AsNoTracking()
            .Where(p => p.Id == paymentId)
            .Select(p => new { p.AppointmentId, p.Reference, p.Description })
            .FirstOrDefaultAsync(cancellationToken);

        DateTimeOffset? apptWhen = null;
        if (payment?.AppointmentId is { } apptId)
        {
            apptWhen = await _db.Set<Appointment>().IgnoreQueryFilters().AsNoTracking()
                .Where(a => a.Id == apptId)
                .Select(a => (DateTimeOffset?)a.ScheduledAt)
                .FirstOrDefaultAsync(cancellationToken);
        }

        var formattedAmount = (amountCents / 100m).ToString("0.00", CultureInfo.InvariantCulture);
        var parts = new List<string> { $"{summaryPrefix}: ${formattedAmount} {currency}" };
        if (!string.IsNullOrWhiteSpace(payment?.Reference))
        {
            parts.Add($"Ref {payment.Reference}");
        }
        if (!string.IsNullOrWhiteSpace(payment?.Description))
        {
            parts.Add(payment.Description);
        }
        if (!string.IsNullOrWhiteSpace(extraDetail))
        {
            parts.Add(extraDetail);
        }

        await EnqueueAsync(
            NotificationKind.Payment,
            tenantId,
            payment?.AppointmentId,
            patientId,
            paymentId,
            dedupeKey,
            apptWhen,
            string.Join(" — ", parts),
            cancellationToken);
    }

    private async Task EnqueueAsync(
        NotificationKind kind,
        Guid tenantId,
        Guid? appointmentId,
        Guid? patientId,
        Guid? paymentId,
        string dedupeKey,
        DateTimeOffset? when,
        string? reason,
        CancellationToken cancellationToken)
    {
        // Idempotency: skip if this exact notification already exists.
        var exists = await _db.Set<Notification>().IgnoreQueryFilters()
            .AnyAsync(n => n.DedupeKey == dedupeKey, cancellationToken);
        if (exists)
        {
            return;
        }

        var template = await _db.Set<NotificationTemplate>()
            .FirstOrDefaultAsync(t => t.Kind == kind, cancellationToken);
        if (template is null || !template.IsActive)
        {
            return; // auto-generation disabled for this kind
        }

        var patient = patientId is null
            ? null
            : await _db.Set<Patient>().IgnoreQueryFilters()
                .FirstOrDefaultAsync(p => p.Id == patientId, cancellationToken);

        var tenantName = await _db.Set<MediWay.Modules.Tenancy.Domain.Tenant>().IgnoreQueryFilters()
            .Where(t => t.Id == tenantId).Select(t => t.Name).FirstOrDefaultAsync(cancellationToken) ?? "MediWay";

        var doctorName = "";
        string? apptReason = null;
        if (appointmentId is not null)
        {
            var apptInfo = await _db.Set<Appointment>().IgnoreQueryFilters()
                .Where(a => a.Id == appointmentId)
                .Select(a => new { a.DoctorId, a.Reason })
                .FirstOrDefaultAsync(cancellationToken);

            if (apptInfo is not null)
            {
                apptReason = apptInfo.Reason;
                doctorName = await _db.Set<ApplicationUser>().IgnoreQueryFilters()
                    .Where(u => u.Id == apptInfo.DoctorId)
                    .Select(u => u.DisplayName ?? u.UserName ?? "")
                    .FirstOrDefaultAsync(cancellationToken) ?? "";
            }
        }

        var effectiveReason = !string.IsNullOrWhiteSpace(reason) ? reason : apptReason;
        var patientFullName = patient is null ? "" : $"{patient.FirstName} {patient.LastName}".Trim();

        var subject = TemplateRenderer.Render(template.SubjectTemplate, tenantName,
            patientFullName, doctorName, when, effectiveReason);
        var body = TemplateRenderer.Render(template.BodyTemplate, tenantName,
            patientFullName, doctorName, when, effectiveReason);

        _db.Set<Notification>().Add(new Notification
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Kind = kind,
            AppointmentId = appointmentId,
            PatientId = patientId,
            PaymentId = paymentId,
            RecipientEmail = patient?.Email,
            Title = subject,
            Body = body,
            Status = NotificationStatus.Pending,
            DedupeKey = dedupeKey,
        });

        await _db.SaveChangesAsync(cancellationToken);
    }
}

/// <summary>Replaces {tenant},{patient},{doctor},{when},{reason} placeholders.</summary>
public static class TemplateRenderer
{
    public static string Render(string template, string tenant, string patient, string doctor,
        DateTimeOffset? when, string? reason) =>
        template
            .Replace("{tenant}", tenant)
            .Replace("{patient}", patient)
            .Replace("{doctor}", doctor)
            .Replace("{when}", when?.ToString("yyyy-MM-dd HH:mm") ?? "n/a")
            .Replace("{reason}", reason ?? "");
}
