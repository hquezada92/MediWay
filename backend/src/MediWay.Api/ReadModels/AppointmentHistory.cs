using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.Modules.PatientFiles.Domain;
using MediWay.SharedKernel.Common.Paging;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Api.ReadModels;

public sealed record HistoryTestPreview(Guid Id, string TestName, bool IsCompleted);

public sealed record HistoryDocumentPreview(Guid Id, string FileName, string ContentType, long SizeBytes);

public sealed record HistoryPrescriptionPreview(Guid Id, string Title, int ItemCount, DateTimeOffset CreatedAt);

public sealed record HistoryNotificationPreview(
    Guid Id, string Kind, string Title, string Status, DateTimeOffset? SentAt, DateTimeOffset CreatedAt);

public sealed record AppointmentHistoryItem(
    Guid AppointmentId,
    DateTimeOffset ScheduledAt,
    string Status,
    Guid DoctorId,
    string? Reason,
    IReadOnlyList<HistoryTestPreview> Tests,
    IReadOnlyList<HistoryDocumentPreview> Documents);

/// <summary>
/// Aggregate history view for a single appointment: the appointment + tests + linked documents +
/// prescriptions + (Phase 6) notifications, assembled in one place for the doctor to analyze.
/// </summary>
public sealed record AppointmentHistoryDetail(
    AppointmentHistoryItem Appointment,
    IReadOnlyList<HistoryPrescriptionPreview> Prescriptions,
    IReadOnlyList<HistoryNotificationPreview> Notifications);

/// <summary>
/// Cross-module read projections for appointment history. Lives in the composition host because it
/// spans Appointments + PatientFiles entities; uses batched/single queries to avoid N+1.
/// Tenant scoping is enforced by the EF global query filters on each entity.
/// </summary>
public sealed class AppointmentHistoryService
{
    private readonly MediWayDbContext _db;

    public AppointmentHistoryService(MediWayDbContext db) => _db = db;

    public async Task<PagedResult<AppointmentHistoryItem>> GetPatientHistoryAsync(
        Guid patientId, int page, int pageSize, CancellationToken cancellationToken)
    {
        var safePage = Math.Max(1, page);
        var safePageSize = Math.Clamp(pageSize, 1, 100);

        var query = _db.Set<Appointment>().AsNoTracking().Where(a => a.PatientId == patientId);

        var totalCount = await query.CountAsync(cancellationToken);

        var rows = await query
            .OrderByDescending(a => a.ScheduledAt)
            .Skip((safePage - 1) * safePageSize)
            .Take(safePageSize)
            .Select(a => new
            {
                a.Id,
                a.ScheduledAt,
                a.Status,
                a.DoctorId,
                a.Reason,
                Tests = a.Tests.Select(t => new { t.Id, t.TestName, t.IsCompleted }).ToList(),
            })
            .ToListAsync(cancellationToken);

        var ids = rows.Select(r => r.Id).ToList();

        var docsByAppointment = ids.Count == 0
            ? new Dictionary<Guid, IReadOnlyList<HistoryDocumentPreview>>()
            : (await _db.Set<Document>().AsNoTracking()
                .Where(d => d.AppointmentId != null && ids.Contains(d.AppointmentId.Value))
                .Select(d => new { d.Id, d.AppointmentId, d.FileName, d.ContentType, d.SizeBytes })
                .ToListAsync(cancellationToken))
                .GroupBy(d => d.AppointmentId!.Value)
                .ToDictionary(g => g.Key, g => (IReadOnlyList<HistoryDocumentPreview>)g
                    .Select(x => new HistoryDocumentPreview(x.Id, x.FileName, x.ContentType, x.SizeBytes)).ToList());

        var items = rows.Select(r => new AppointmentHistoryItem(
            r.Id, r.ScheduledAt, r.Status.ToString(), r.DoctorId, r.Reason,
            r.Tests.Select(t => new HistoryTestPreview(t.Id, t.TestName, t.IsCompleted)).ToList(),
            docsByAppointment.TryGetValue(r.Id, out var dl) ? dl : []))
            .ToList();

        return new PagedResult<AppointmentHistoryItem>(items, safePage, safePageSize, totalCount);
    }

    public async Task<AppointmentHistoryDetail?> GetDetailAsync(Guid appointmentId, CancellationToken cancellationToken)
    {
        var appt = await _db.Set<Appointment>().AsNoTracking()
            .Where(a => a.Id == appointmentId)
            .Select(a => new
            {
                a.Id,
                a.ScheduledAt,
                a.Status,
                a.DoctorId,
                a.Reason,
                Tests = a.Tests.Select(t => new { t.Id, t.TestName, t.IsCompleted }).ToList(),
            })
            .FirstOrDefaultAsync(cancellationToken);

        if (appt is null)
        {
            return null;
        }

        var docs = await _db.Set<Document>().AsNoTracking()
            .Where(d => d.AppointmentId == appointmentId)
            .Select(d => new { d.Id, d.FileName, d.ContentType, d.SizeBytes })
            .ToListAsync(cancellationToken);

        var prescriptions = await _db.Set<Prescription>().AsNoTracking()
            .Where(p => p.AppointmentId == appointmentId)
            .Select(p => new { p.Id, p.Title, ItemCount = p.Items.Count, p.CreatedAt })
            .ToListAsync(cancellationToken);

        var item = new AppointmentHistoryItem(
            appt.Id, appt.ScheduledAt, appt.Status.ToString(), appt.DoctorId, appt.Reason,
            appt.Tests.Select(t => new HistoryTestPreview(t.Id, t.TestName, t.IsCompleted)).ToList(),
            docs.Select(d => new HistoryDocumentPreview(d.Id, d.FileName, d.ContentType, d.SizeBytes)).ToList());

        var notifications = await _db.Set<MediWay.Modules.Notifications.Domain.Notification>().AsNoTracking()
            .Where(n => n.AppointmentId == appointmentId)
            .OrderByDescending(n => n.CreatedAt)
            .Select(n => new { n.Id, Kind = n.Kind.ToString(), n.Title, Status = n.Status.ToString(), n.SentAt, n.CreatedAt })
            .ToListAsync(cancellationToken);

        return new AppointmentHistoryDetail(
            item,
            prescriptions.Select(p => new HistoryPrescriptionPreview(p.Id, p.Title, p.ItemCount, p.CreatedAt)).ToList(),
            notifications.Select(n => new HistoryNotificationPreview(n.Id, n.Kind, n.Title, n.Status, n.SentAt, n.CreatedAt)).ToList());
    }
}
