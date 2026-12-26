using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.Modules.PatientFiles.Domain;
using MediWay.SharedKernel.Common.Paging;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Api.ReadModels;

public sealed record HistoryTestPreview(Guid Id, string TestName, string? Notes, bool IsCompleted);

public sealed record HistoryDocumentPreview(
    Guid Id,
    Guid PatientFileId,
    string FileName,
    string ContentType,
    long SizeBytes,
    Guid? AppointmentId,
    Guid? AppointmentTestId,
    DateTimeOffset CreatedAt);

public sealed record HistoryPatientFileItem(
    Guid Id,
    string Title,
    string? Description,
    DateTimeOffset CreatedAt,
    IReadOnlyList<HistoryDocumentPreview> Documents);

public sealed record HistoryPrescriptionPreview(Guid Id, string Title, int ItemCount, DateTimeOffset CreatedAt);

public sealed record HistoryNotificationPreview(
    Guid Id, string Kind, string Title, string Status, DateTimeOffset? SentAt, DateTimeOffset CreatedAt);

public sealed record AppointmentHistoryItem(
    Guid AppointmentId,
    DateTimeOffset ScheduledAt,
    string Status,
    Guid DoctorId,
    string? Reason,
    string? Notes,
    IReadOnlyList<HistoryTestPreview> Tests,
    IReadOnlyList<HistoryDocumentPreview> Documents);

/// <summary>
/// Aggregate history view for a single appointment: the appointment + tests + linked documents +
/// prescriptions + notifications, assembled in one place for the doctor to analyze.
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
                a.Notes,
                Tests = a.Tests.Select(t => new { t.Id, t.TestName, t.Notes, t.IsCompleted }).ToList(),
            })
            .ToListAsync(cancellationToken);

        var ids = rows.Select(r => r.Id).ToList();

        var docsByAppointment = ids.Count == 0
            ? new Dictionary<Guid, IReadOnlyList<HistoryDocumentPreview>>()
            : (await _db.Set<Document>().AsNoTracking()
                .Where(d => d.AppointmentId != null && ids.Contains(d.AppointmentId.Value))
                .OrderByDescending(d => d.CreatedAt)
                .Select(d => new { d.Id, d.PatientFileId, d.AppointmentId, d.AppointmentTestId, d.FileName, d.ContentType, d.SizeBytes, d.CreatedAt })
                .ToListAsync(cancellationToken))
                .GroupBy(d => d.AppointmentId!.Value)
                .ToDictionary(g => g.Key, g => (IReadOnlyList<HistoryDocumentPreview>)g
                    .Select(x => new HistoryDocumentPreview(
                        x.Id, x.PatientFileId, x.FileName, x.ContentType, x.SizeBytes, x.AppointmentId, x.AppointmentTestId, x.CreatedAt))
                    .ToList());

        var items = rows.Select(r => new AppointmentHistoryItem(
            r.Id, r.ScheduledAt, r.Status.ToString(), r.DoctorId, r.Reason, r.Notes,
            r.Tests.Select(t => new HistoryTestPreview(t.Id, t.TestName, t.Notes, t.IsCompleted)).ToList(),
            docsByAppointment.TryGetValue(r.Id, out var dl) ? dl : []))
            .ToList();

        return new PagedResult<AppointmentHistoryItem>(items, safePage, safePageSize, totalCount);
    }

    public async Task<IReadOnlyList<HistoryPatientFileItem>> GetPatientFilesAsync(
        Guid patientId, CancellationToken cancellationToken)
    {
        var files = await _db.Set<PatientFile>().AsNoTracking()
            .Where(f => f.PatientId == patientId)
            .OrderByDescending(f => f.CreatedAt)
            .Select(f => new { f.Id, f.Title, f.Description, f.CreatedAt })
            .ToListAsync(cancellationToken);

        if (files.Count == 0)
        {
            return [];
        }

        var fileIds = files.Select(f => f.Id).ToList();

        var docsByFile = (await _db.Set<Document>().AsNoTracking()
            .Where(d => fileIds.Contains(d.PatientFileId))
            .OrderByDescending(d => d.CreatedAt)
            .Select(d => new { d.Id, d.PatientFileId, d.FileName, d.ContentType, d.SizeBytes, d.AppointmentId, d.AppointmentTestId, d.CreatedAt })
            .ToListAsync(cancellationToken))
            .GroupBy(d => d.PatientFileId)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<HistoryDocumentPreview>)g
                .Select(x => new HistoryDocumentPreview(
                    x.Id, x.PatientFileId, x.FileName, x.ContentType, x.SizeBytes, x.AppointmentId, x.AppointmentTestId, x.CreatedAt))
                .ToList());

        return files.Select(f => new HistoryPatientFileItem(
            f.Id,
            f.Title,
            f.Description,
            f.CreatedAt,
            docsByFile.TryGetValue(f.Id, out var docs) ? docs : []))
            .ToList();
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
                a.Notes,
                Tests = a.Tests.Select(t => new { t.Id, t.TestName, t.Notes, t.IsCompleted }).ToList(),
            })
            .FirstOrDefaultAsync(cancellationToken);

        if (appt is null)
        {
            return null;
        }

        var docs = await _db.Set<Document>().AsNoTracking()
            .Where(d => d.AppointmentId == appointmentId)
            .OrderByDescending(d => d.CreatedAt)
            .Select(d => new { d.Id, d.PatientFileId, d.FileName, d.ContentType, d.SizeBytes, d.AppointmentId, d.AppointmentTestId, d.CreatedAt })
            .ToListAsync(cancellationToken);

        var prescriptions = await _db.Set<Prescription>().AsNoTracking()
            .Where(p => p.AppointmentId == appointmentId)
            .Select(p => new { p.Id, p.Title, ItemCount = p.Items.Count, p.CreatedAt })
            .ToListAsync(cancellationToken);

        var item = new AppointmentHistoryItem(
            appt.Id, appt.ScheduledAt, appt.Status.ToString(), appt.DoctorId, appt.Reason, appt.Notes,
            appt.Tests.Select(t => new HistoryTestPreview(t.Id, t.TestName, t.Notes, t.IsCompleted)).ToList(),
            docs.Select(d => new HistoryDocumentPreview(
                d.Id, d.PatientFileId, d.FileName, d.ContentType, d.SizeBytes, d.AppointmentId, d.AppointmentTestId, d.CreatedAt)).ToList());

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
