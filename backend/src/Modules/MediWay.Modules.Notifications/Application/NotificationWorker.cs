using MediWay.Infrastructure.Mail;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.Modules.Notifications.Domain;
using MediWay.Modules.Patients.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MediWay.Modules.Notifications.Application;

/// <summary>
/// Durable notification worker: (a) creates "coming soon" reminders for appointments inside the
/// look-ahead window (deduped), and (b) delivers Pending notifications via <see cref="IEmailSender"/>
/// with bounded retries. Operates cross-tenant, so it bypasses RLS/EF filters for its session.
/// </summary>
public sealed class NotificationWorker : BackgroundService
{
    private static readonly TimeSpan Period = TimeSpan.FromSeconds(20);
    private static readonly TimeSpan ComingSoonWindow = TimeSpan.FromHours(48);
    private const int BatchSize = 50;
    private const int MaxRetries = 3;

    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<NotificationWorker> _logger;

    public NotificationWorker(IServiceScopeFactory scopes, ILogger<NotificationWorker> logger)
    {
        _scopes = scopes;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await RunOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Notification worker iteration failed.");
            }

            try
            {
                await Task.Delay(Period, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    private async Task RunOnceAsync(CancellationToken ct)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<MediWayDbContext>();
        var email = scope.ServiceProvider.GetRequiredService<IEmailSender>();

        await db.Database.OpenConnectionAsync(ct);
        await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls','on',false);", ct);
        try
        {
            await CreateComingSoonAsync(db, ct);
            await DeliverPendingAsync(db, email, ct);
        }
        finally
        {
            await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls','off',false);", ct);
        }
    }

    private async Task CreateComingSoonAsync(MediWayDbContext db, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var cutoff = now + ComingSoonWindow;

        var upcoming = await db.Set<Appointment>().IgnoreQueryFilters()
            .Where(a => a.Status == AppointmentStatus.Scheduled && a.ScheduledAt > now && a.ScheduledAt <= cutoff)
            .Select(a => new { a.Id, a.TenantId, a.PatientId, a.ScheduledAt })
            .ToListAsync(ct);

        foreach (var a in upcoming)
        {
            var key = $"soon:{a.Id}:{a.ScheduledAt:yyyyMMddHH}";
            if (await db.Set<Notification>().IgnoreQueryFilters().AnyAsync(n => n.DedupeKey == key, ct))
            {
                continue;
            }

            var template = await db.Set<NotificationTemplate>()
                .FirstOrDefaultAsync(t => t.Kind == NotificationKind.AppointmentComingSoon, ct);
            if (template is null || !template.IsActive)
            {
                continue;
            }

            var patient = await db.Set<Patient>().IgnoreQueryFilters()
                .FirstOrDefaultAsync(p => p.Id == a.PatientId, ct);
            var patientName = patient is null ? "" : $"{patient.FirstName} {patient.LastName}";

            db.Set<Notification>().Add(new Notification
            {
                Id = Guid.NewGuid(),
                TenantId = a.TenantId,
                Kind = NotificationKind.AppointmentComingSoon,
                AppointmentId = a.Id,
                PatientId = a.PatientId,
                RecipientEmail = patient?.Email,
                Title = TemplateRenderer.Render(template.SubjectTemplate, "MediWay", patientName, "", a.ScheduledAt, null),
                Body = TemplateRenderer.Render(template.BodyTemplate, "MediWay", patientName, "", a.ScheduledAt, null),
                Status = NotificationStatus.Pending,
                DedupeKey = key,
            });
        }

        await db.SaveChangesAsync(ct);
    }

    private async Task DeliverPendingAsync(MediWayDbContext db, IEmailSender email, CancellationToken ct)
    {
        var pending = await db.Set<Notification>().IgnoreQueryFilters()
            .Where(n => n.Status == NotificationStatus.Pending)
            .OrderBy(n => n.CreatedAt)
            .Take(BatchSize)
            .ToListAsync(ct);

        foreach (var n in pending)
        {
            if (string.IsNullOrWhiteSpace(n.RecipientEmail))
            {
                n.Status = NotificationStatus.Failed;
                n.FailedReason = "No recipient email address.";
                continue;
            }

            try
            {
                await email.SendAsync(n.RecipientEmail, n.Title, n.Body, ct);
                n.Status = NotificationStatus.Sent;
                n.SentAt = DateTimeOffset.UtcNow;
            }
            catch (Exception ex)
            {
                n.RetryCount++;
                if (n.RetryCount >= MaxRetries)
                {
                    n.Status = NotificationStatus.Failed;
                    n.FailedReason = ex.Message;
                }
            }
        }

        await db.SaveChangesAsync(ct);
    }
}
