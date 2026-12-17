using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Notifications.Domain;
using MediWay.SharedKernel.Caching;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Notifications.Application;

public sealed record NotificationResponse(
    Guid Id,
    string Kind,
    Guid? AppointmentId,
    Guid? PatientId,
    string Title,
    string Body,
    string Status,
    DateTimeOffset? SentAt,
    DateTimeOffset CreatedAt);

public sealed record TemplateResponse(
    Guid Id,
    string Kind,
    string SubjectTemplate,
    string BodyTemplate,
    bool IsActive);

public sealed record UpdateTemplateRequest(string SubjectTemplate, string BodyTemplate, bool IsActive);

public sealed record ListNotificationsQuery(Guid? AppointmentId)
    : PagedQuery, IRequest<Result<PagedResult<NotificationResponse>>>;

/// <summary>Per-appointment / per-tenant notification history (tenant-scoped by EF filter).</summary>
public sealed class ListNotificationsQueryHandler : IRequestHandler<ListNotificationsQuery, Result<PagedResult<NotificationResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListNotificationsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PagedResult<NotificationResponse>>> Handle(ListNotificationsQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<Notification>().AsNoTracking().AsQueryable();

        if (request.AppointmentId is not null)
        {
            query = query.Where(n => n.AppointmentId == request.AppointmentId);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderByDescending(n => n.CreatedAt)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = entities.Select(n => new NotificationResponse(
            n.Id, n.Kind.ToString(), n.AppointmentId, n.PatientId, n.Title, n.Body,
            n.Status.ToString(), n.SentAt, n.CreatedAt)).ToList();

        return Result.Success(new PagedResult<NotificationResponse>(items, request.Page, request.PageSize, totalCount));
    }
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
