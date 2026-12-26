using FluentValidation;
using MediWay.Infrastructure.Identity;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.Modules.Billing.Domain;
using MediWay.Modules.Notifications.Domain;
using MediWay.Modules.Patients.Domain;
using MediWay.SharedKernel.Caching;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Security;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Notifications.Application;

public sealed record NotificationResponse(
    Guid Id,
    string Kind,
    Guid? AppointmentId,
    Guid? PatientId,
    string? PatientName,
    string? DoctorName,
    string? RecipientEmail,
    string Channel,
    string Title,
    string Body,
    string Status,
    DateTimeOffset? SentAt,
    string? FailedReason,
    DateTimeOffset? AppointmentScheduledAt,
    string? AppointmentStatus,
    string? AppointmentReason,
    Guid? PaymentId,
    string? PaymentReference,
    long? PaymentAmountCents,
    string? PaymentCurrency,
    string? PaymentStatus,
    string? PaymentDescription,
    bool IsRead,
    DateTimeOffset? ReadAt,
    DateTimeOffset CreatedAt);

public sealed record UnreadNotificationCountResponse(int UnreadCount);

public sealed record MarkNotificationReadResponse(Guid NotificationId, bool IsRead, DateTimeOffset ReadAt);

public sealed record MarkAllNotificationsReadResponse(int MarkedCount);

public sealed record TemplateResponse(
    Guid Id,
    string Kind,
    string SubjectTemplate,
    string BodyTemplate,
    bool IsActive);

public sealed record UpdateTemplateRequest(string SubjectTemplate, string BodyTemplate, bool IsActive);

public sealed record ListNotificationsQuery(Guid? AppointmentId, bool UnreadOnly = false)
    : PagedQuery, IRequest<Result<PagedResult<NotificationResponse>>>;

/// <summary>Per-appointment / per-tenant notification history with batched context enrichment (zero N+1).</summary>
public sealed class ListNotificationsQueryHandler : IRequestHandler<ListNotificationsQuery, Result<PagedResult<NotificationResponse>>>
{
    private readonly MediWayDbContext _db;
    private readonly ICurrentUser _currentUser;

    public ListNotificationsQueryHandler(MediWayDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    public async Task<Result<PagedResult<NotificationResponse>>> Handle(ListNotificationsQuery request, CancellationToken cancellationToken)
    {
        var userId = NotificationEnrichment.ParseUserId(_currentUser);
        var query = _db.Set<Notification>().AsNoTracking().AsQueryable();

        if (request.AppointmentId is not null)
        {
            query = query.Where(n => n.AppointmentId == request.AppointmentId);
        }

        if (request.UnreadOnly && userId is { } uid)
        {
            query = query.Where(n => !_db.Set<NotificationRead>().Any(r => r.NotificationId == n.Id && r.UserId == uid));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderByDescending(n => n.CreatedAt)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = await NotificationEnrichment.EnrichAsync(_db, entities, userId, cancellationToken);

        return Result.Success(new PagedResult<NotificationResponse>(items, request.Page, request.PageSize, totalCount));
    }
}

public sealed record GetNotificationQuery(Guid Id) : IRequest<Result<NotificationResponse>>;

public sealed class GetNotificationQueryHandler : IRequestHandler<GetNotificationQuery, Result<NotificationResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly ICurrentUser _currentUser;

    public GetNotificationQueryHandler(MediWayDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    public async Task<Result<NotificationResponse>> Handle(GetNotificationQuery request, CancellationToken cancellationToken)
    {
        var entity = await _db.Set<Notification>().AsNoTracking()
            .FirstOrDefaultAsync(n => n.Id == request.Id, cancellationToken);

        if (entity is null)
        {
            return Result.Failure<NotificationResponse>("not_found", $"Notification '{request.Id}' was not found.");
        }

        var userId = NotificationEnrichment.ParseUserId(_currentUser);
        var enriched = await NotificationEnrichment.EnrichAsync(_db, [entity], userId, cancellationToken);
        return Result.Success(enriched[0]);
    }
}

public sealed record GetUnreadNotificationCountQuery : IRequest<Result<UnreadNotificationCountResponse>>;

public sealed class GetUnreadNotificationCountQueryHandler
    : IRequestHandler<GetUnreadNotificationCountQuery, Result<UnreadNotificationCountResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly ICurrentUser _currentUser;

    public GetUnreadNotificationCountQueryHandler(MediWayDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    public async Task<Result<UnreadNotificationCountResponse>> Handle(
        GetUnreadNotificationCountQuery request, CancellationToken cancellationToken)
    {
        var userId = NotificationEnrichment.ParseUserId(_currentUser);
        if (userId is not { } uid)
        {
            return Result.Success(new UnreadNotificationCountResponse(0));
        }

        var unreadCount = await _db.Set<Notification>().AsNoTracking()
            .Where(n => !_db.Set<NotificationRead>().Any(r => r.NotificationId == n.Id && r.UserId == uid))
            .CountAsync(cancellationToken);

        return Result.Success(new UnreadNotificationCountResponse(unreadCount));
    }
}

public sealed record MarkNotificationReadCommand(Guid NotificationId) : IRequest<Result<MarkNotificationReadResponse>>;

public sealed class MarkNotificationReadCommandHandler
    : IRequestHandler<MarkNotificationReadCommand, Result<MarkNotificationReadResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly ICurrentUser _currentUser;

    public MarkNotificationReadCommandHandler(MediWayDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    public async Task<Result<MarkNotificationReadResponse>> Handle(
        MarkNotificationReadCommand request, CancellationToken cancellationToken)
    {
        var userId = NotificationEnrichment.ParseUserId(_currentUser);
        if (userId is not { } uid)
        {
            return Result.Failure<MarkNotificationReadResponse>("unauthorized", "Authenticated user required.");
        }

        var notification = await _db.Set<Notification>().AsNoTracking()
            .Where(n => n.Id == request.NotificationId)
            .Select(n => new { n.Id, n.TenantId })
            .FirstOrDefaultAsync(cancellationToken);

        if (notification is null)
        {
            return Result.Failure<MarkNotificationReadResponse>("not_found", $"Notification '{request.NotificationId}' was not found.");
        }

        var existing = await _db.Set<NotificationRead>().AsNoTracking()
            .FirstOrDefaultAsync(r => r.NotificationId == notification.Id && r.UserId == uid, cancellationToken);

        if (existing is not null)
        {
            return Result.Success(new MarkNotificationReadResponse(notification.Id, true, existing.ReadAt));
        }

        var now = DateTimeOffset.UtcNow;
        _db.Set<NotificationRead>().Add(new NotificationRead
        {
            Id = Guid.NewGuid(),
            TenantId = notification.TenantId,
            NotificationId = notification.Id,
            UserId = uid,
            ReadAt = now,
        });

        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(new MarkNotificationReadResponse(notification.Id, true, now));
    }
}

public sealed record MarkAllNotificationsReadCommand : IRequest<Result<MarkAllNotificationsReadResponse>>;

public sealed class MarkAllNotificationsReadCommandHandler
    : IRequestHandler<MarkAllNotificationsReadCommand, Result<MarkAllNotificationsReadResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly ICurrentUser _currentUser;

    public MarkAllNotificationsReadCommandHandler(MediWayDbContext db, ICurrentUser currentUser)
    {
        _db = db;
        _currentUser = currentUser;
    }

    public async Task<Result<MarkAllNotificationsReadResponse>> Handle(
        MarkAllNotificationsReadCommand request, CancellationToken cancellationToken)
    {
        var userId = NotificationEnrichment.ParseUserId(_currentUser);
        if (userId is not { } uid)
        {
            return Result.Failure<MarkAllNotificationsReadResponse>("unauthorized", "Authenticated user required.");
        }

        var unread = await _db.Set<Notification>().AsNoTracking()
            .Where(n => !_db.Set<NotificationRead>().Any(r => r.NotificationId == n.Id && r.UserId == uid))
            .Select(n => new { n.Id, n.TenantId })
            .ToListAsync(cancellationToken);

        if (unread.Count == 0)
        {
            return Result.Success(new MarkAllNotificationsReadResponse(0));
        }

        var now = DateTimeOffset.UtcNow;
        foreach (var n in unread)
        {
            _db.Set<NotificationRead>().Add(new NotificationRead
            {
                Id = Guid.NewGuid(),
                TenantId = n.TenantId,
                NotificationId = n.Id,
                UserId = uid,
                ReadAt = now,
            });
        }

        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(new MarkAllNotificationsReadResponse(unread.Count));
    }
}

internal static class NotificationEnrichment
{
    public static Guid? ParseUserId(ICurrentUser currentUser) =>
        Guid.TryParse(currentUser.UserId, out var id) ? id : null;

    public static async Task<IReadOnlyList<NotificationResponse>> EnrichAsync(
        MediWayDbContext db,
        IReadOnlyList<Notification> entities,
        Guid? userId,
        CancellationToken cancellationToken)
    {
        if (entities.Count == 0)
        {
            return [];
        }

        var notifIds = entities.Select(n => n.Id).ToList();

        // 1. Per-user read receipts
        var readsByNotifId = userId is { } uid
            ? await db.Set<NotificationRead>().AsNoTracking()
                .Where(r => r.UserId == uid && notifIds.Contains(r.NotificationId))
                .ToDictionaryAsync(r => r.NotificationId, r => r.ReadAt, cancellationToken)
            : new Dictionary<Guid, DateTimeOffset>();

        // 2. Payment IDs (explicit column + fallback from legacy DedupeKey paylink:/paypaid:/payfailed:)
        var resolvedPaymentIds = entities.ToDictionary(
            n => n.Id,
            n => n.PaymentId ?? TryParsePaymentIdFromDedupeKey(n.DedupeKey));

        var paymentIds = resolvedPaymentIds.Values.Where(id => id.HasValue).Select(id => id!.Value).Distinct().ToList();
        var paymentsById = paymentIds.Count == 0
            ? new Dictionary<Guid, PaymentSummary>()
            : await db.Set<Payment>().AsNoTracking()
                .Where(p => paymentIds.Contains(p.Id))
                .Select(p => new PaymentSummary(
                    p.Id, p.AppointmentId, p.Reference, p.AmountCents, p.Currency, p.Status.ToString(), p.Description))
                .ToDictionaryAsync(p => p.Id, cancellationToken);

        // 3. Appointment IDs (explicit on notification OR inherited via Payment.AppointmentId)
        var resolvedAppointmentIds = entities.ToDictionary(
            n => n.Id,
            n => n.AppointmentId
                ?? (resolvedPaymentIds[n.Id] is { } pid && paymentsById.TryGetValue(pid, out var pay)
                    ? pay.AppointmentId
                    : null));

        var appointmentIds = resolvedAppointmentIds.Values.Where(id => id.HasValue).Select(id => id!.Value).Distinct().ToList();
        var appointmentsById = appointmentIds.Count == 0
            ? new Dictionary<Guid, AppointmentSummary>()
            : await db.Set<Appointment>().AsNoTracking()
                .Where(a => appointmentIds.Contains(a.Id))
                .Select(a => new AppointmentSummary(a.Id, a.DoctorId, a.ScheduledAt, a.Status.ToString(), a.Reason))
                .ToDictionaryAsync(a => a.Id, cancellationToken);

        // 4. Doctor names for linked appointments
        var doctorIds = appointmentsById.Values.Select(a => a.DoctorId).Distinct().ToList();
        var doctorsById = doctorIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await db.Set<ApplicationUser>().AsNoTracking()
                .Where(u => doctorIds.Contains(u.Id))
                .Select(u => new { u.Id, Name = u.DisplayName ?? u.UserName ?? "" })
                .ToDictionaryAsync(u => u.Id, u => u.Name, cancellationToken);

        // 5. Patient names
        var patientIds = entities.Where(n => n.PatientId.HasValue).Select(n => n.PatientId!.Value).Distinct().ToList();
        var patientsById = patientIds.Count == 0
            ? new Dictionary<Guid, string>()
            : await db.Set<Patient>().AsNoTracking()
                .Where(p => patientIds.Contains(p.Id))
                .Select(p => new { p.Id, p.FirstName, p.LastName })
                .ToDictionaryAsync(p => p.Id, p => $"{p.FirstName} {p.LastName}".Trim(), cancellationToken);

        return entities.Select(n =>
        {
            var apptId = resolvedAppointmentIds[n.Id];
            var payId = resolvedPaymentIds[n.Id];

            AppointmentSummary? appt = null;
            if (apptId is { } aid)
            {
                appointmentsById.TryGetValue(aid, out appt);
            }

            PaymentSummary? pay = null;
            if (payId is { } pid)
            {
                paymentsById.TryGetValue(pid, out pay);
            }

            string? patientName = null;
            if (n.PatientId is { } patId && patientsById.TryGetValue(patId, out var pName))
            {
                patientName = pName;
            }

            string? doctorName = null;
            if (appt is not null && doctorsById.TryGetValue(appt.DoctorId, out var dName) && !string.IsNullOrWhiteSpace(dName))
            {
                doctorName = dName;
            }

            var hasRead = readsByNotifId.TryGetValue(n.Id, out var readAt);

            return new NotificationResponse(
                Id: n.Id,
                Kind: n.Kind.ToString(),
                AppointmentId: apptId,
                PatientId: n.PatientId,
                PatientName: patientName,
                DoctorName: doctorName,
                RecipientEmail: n.RecipientEmail,
                Channel: n.Channel,
                Title: n.Title,
                Body: n.Body,
                Status: n.Status.ToString(),
                SentAt: n.SentAt,
                FailedReason: n.FailedReason,
                AppointmentScheduledAt: appt?.ScheduledAt,
                AppointmentStatus: appt?.Status,
                AppointmentReason: appt?.Reason,
                PaymentId: payId,
                PaymentReference: pay?.Reference,
                PaymentAmountCents: pay?.AmountCents,
                PaymentCurrency: pay?.Currency,
                PaymentStatus: pay?.Status,
                PaymentDescription: pay?.Description,
                IsRead: hasRead,
                ReadAt: hasRead ? readAt : null,
                CreatedAt: n.CreatedAt);
        }).ToList();
    }

    private static Guid? TryParsePaymentIdFromDedupeKey(string? dedupeKey)
    {
        if (string.IsNullOrWhiteSpace(dedupeKey))
        {
            return null;
        }

        ReadOnlySpan<string> prefixes = ["paylink:", "paypaid:", "payfailed:"];
        foreach (var prefix in prefixes)
        {
            if (dedupeKey.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
                && Guid.TryParse(dedupeKey[prefix.Length..], out var id))
            {
                return id;
            }
        }

        return null;
    }

    private sealed record PaymentSummary(
        Guid Id, Guid? AppointmentId, string Reference, long AmountCents, string Currency, string Status, string? Description);

    private sealed record AppointmentSummary(
        Guid Id, Guid DoctorId, DateTimeOffset ScheduledAt, string Status, string? Reason);
}

public sealed record ListTemplatesQuery : IRequest<Result<IReadOnlyList<TemplateResponse>>>;

public sealed class ListTemplatesQueryHandler : IRequestHandler<ListTemplatesQuery, Result<IReadOnlyList<TemplateResponse>>>
{
    public const string CacheKey = "notification-templates";

    private readonly MediWayDbContext _db;
    private readonly ITenantCache _cache;

    public ListTemplatesQueryHandler(MediWayDbContext db, ITenantCache cache)
    {
        _db = db;
        _cache = cache;
    }

    public async Task<Result<IReadOnlyList<TemplateResponse>>> Handle(ListTemplatesQuery request, CancellationToken cancellationToken)
    {
        var items = await _cache.GetOrCreateGlobalAsync<IReadOnlyList<TemplateResponse>>(
            CacheKey,
            async ct => await _db.Set<NotificationTemplate>().AsNoTracking()
                .OrderBy(t => t.Kind)
                .Select(t => new TemplateResponse(t.Id, t.Kind.ToString(), t.SubjectTemplate, t.BodyTemplate, t.IsActive))
                .ToListAsync(ct),
            TimeSpan.FromMinutes(5),
            cancellationToken);

        return Result.Success(items);
    }
}

public sealed record UpdateTemplateCommand(NotificationKind Kind, UpdateTemplateRequest Request) : IRequest<Result<TemplateResponse>>;

public sealed class UpdateTemplateCommandValidator : AbstractValidator<UpdateTemplateCommand>
{
    public UpdateTemplateCommandValidator()
    {
        RuleFor(x => x.Request.SubjectTemplate).NotEmpty().MaximumLength(300);
        RuleFor(x => x.Request.BodyTemplate).NotEmpty().MaximumLength(4000);
    }
}

public sealed class UpdateTemplateCommandHandler : IRequestHandler<UpdateTemplateCommand, Result<TemplateResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly ITenantCache _cache;

    public UpdateTemplateCommandHandler(MediWayDbContext db, ITenantCache cache)
    {
        _db = db;
        _cache = cache;
    }

    public async Task<Result<TemplateResponse>> Handle(UpdateTemplateCommand request, CancellationToken cancellationToken)
    {
        var template = await _db.Set<NotificationTemplate>()
            .FirstOrDefaultAsync(t => t.Kind == request.Kind, cancellationToken);
        if (template is null)
        {
            return Result.Failure<TemplateResponse>("not_found", $"Template for kind '{request.Kind}' was not found.");
        }

        template.SubjectTemplate = request.Request.SubjectTemplate;
        template.BodyTemplate = request.Request.BodyTemplate;
        template.IsActive = request.Request.IsActive;

        await _db.SaveChangesAsync(cancellationToken);
        _cache.RemoveGlobal(ListTemplatesQueryHandler.CacheKey);

        return Result.Success(new TemplateResponse(template.Id, template.Kind.ToString(),
            template.SubjectTemplate, template.BodyTemplate, template.IsActive));
    }
}
