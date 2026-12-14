using MediWay.Infrastructure.Identity;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Notifications.Domain;
using MediWay.Modules.Patients.Domain;
using MediWay.Modules.Appointments.Domain;
using MediWay.Modules.Billing.Domain;
using MediWay.SharedKernel.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace MediWay.Modules.Notifications.Application;

/// <summary>
/// Real <see cref="IDomainEventPublisher"/>: turns appointment/prescription lifecycle events into
/// Pending <see cref="Notification"/> outbox rows (rendered from active templates, deduped).
/// The background worker delivers them. Replaces the Phase-4 logging publisher.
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
                    $"sched:{e.AppointmentId}", e.ScheduledAt, cancellationToken);
                break;
            case AppointmentRescheduled e:
                await EnqueueAsync(NotificationKind.AppointmentScheduled, e.TenantId, e.AppointmentId, e.PatientId,
                    $"resched:{e.AppointmentId}:{e.NewScheduledAt:O}", e.NewScheduledAt, cancellationToken);
                break;
            case AppointmentCanceled e:
                await EnqueueAsync(NotificationKind.AppointmentCanceled, e.TenantId, e.AppointmentId, e.PatientId,
                    $"cancel:{e.AppointmentId}", e.ScheduledAt, cancellationToken);
                break;
            case AppointmentCompleted e:
                await EnqueueAsync(NotificationKind.AppointmentCompleted, e.TenantId, e.AppointmentId, e.PatientId,
                    $"complete:{e.AppointmentId}", e.ScheduledAt, cancellationToken);
                break;
            case PrescriptionCreated e:
                await EnqueueAsync(NotificationKind.Prescription, e.TenantId, e.AppointmentId, e.PatientId,
                    $"rx:{e.PrescriptionId}", null, cancellationToken);
                break;
            case PaymentLinkSent e:
                await EnqueueAsync(NotificationKind.Payment, e.TenantId, null, e.PatientId,
                    $"paylink:{e.PaymentId}", null, cancellationToken);
                break;
            case PaymentPaid e:
                await EnqueueAsync(NotificationKind.Payment, e.TenantId, null, e.PatientId,
                    $"paypaid:{e.PaymentId}", null, cancellationToken);
                break;
            case PaymentFailed e:
                await EnqueueAsync(NotificationKind.Payment, e.TenantId, null, e.PatientId,
                    $"payfailed:{e.PaymentId}", null, cancellationToken);
                break;
        }
    }

    private async Task EnqueueAsync(
        NotificationKind kind, Guid tenantId, Guid? appointmentId, Guid? patientId,
        string dedupeKey, DateTimeOffset? when, CancellationToken cancellationToken)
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

        string doctorName = "";
        if (appointmentId is not null)
        {
            var doctorId = await _db.Set<Appointment>().IgnoreQueryFilters()
                .Where(a => a.Id == appointmentId)
                .Select(a => (Guid?)a.DoctorId)
                .FirstOrDefaultAsync(cancellationToken);

            if (doctorId is not null)
            {
                doctorName = await _db.Set<ApplicationUser>().IgnoreQueryFilters()
                    .Where(u => u.Id == doctorId)
                    .Select(u => u.DisplayName ?? u.UserName ?? "")
                    .FirstOrDefaultAsync(cancellationToken) ?? "";
            }
        }

        var subject = TemplateRenderer.Render(template.SubjectTemplate, tenantName,
            patient is null ? "" : $"{patient.FirstName} {patient.LastName}", doctorName, when, null);
        var body = TemplateRenderer.Render(template.BodyTemplate, tenantName,
            patient is null ? "" : $"{patient.FirstName} {patient.LastName}", doctorName, when, null);

        _db.Set<Notification>().Add(new Notification
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            Kind = kind,
            AppointmentId = appointmentId,
            PatientId = patientId,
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
