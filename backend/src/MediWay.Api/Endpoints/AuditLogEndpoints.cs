using MediWay.Infrastructure.Audit;
using MediWay.Infrastructure.Persistence;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Security;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Api.Endpoints;

/// <summary>Read-only, tenant-scoped audit log query endpoints (TenantAdmin and AppAdmin only).</summary>
public static class AuditLogEndpoints
{
    public sealed record AuditLogResponse(
        Guid Id,
        Guid? TenantId,
        DateTimeOffset OccurredAt,
        string? ActorUserId,
        string? ActorEmail,
        string Action,
        string EntityType,
        string? EntityId,
        string? ChangedFields,
        string? CorrelationId,
        string? IpAddress,
        string? Details);

    public static IEndpointRouteBuilder MapAuditLogEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/audit-logs")
            .RequireAuthorization(MediWayPolicies.TenantAdminOrAbove)
            .WithTags("AuditLogs");

        group.MapGet("/", async (
            string? entityType,
            string? entityId,
            string? action,
            string? actorUserId,
            Guid? tenantId,
            DateTimeOffset? from,
            DateTimeOffset? to,
            int? page,
            int? pageSize,
            MediWayDbContext db,
            CancellationToken ct) =>
        {
            var p = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 50, 1, 200);

            var query = db.Set<AuditLog>().AsNoTracking();

            if (!string.IsNullOrWhiteSpace(entityType))
            {
                query = query.Where(a => a.EntityType == entityType);
            }

            if (!string.IsNullOrWhiteSpace(entityId))
            {
                query = query.Where(a => a.EntityId == entityId);
            }

            if (!string.IsNullOrWhiteSpace(action))
            {
                query = query.Where(a => a.Action == action);
            }

            if (!string.IsNullOrWhiteSpace(actorUserId))
            {
                query = query.Where(a => a.ActorUserId == actorUserId);
            }

            if (tenantId is { } tid)
            {
                query = query.Where(a => a.TenantId == tid);
            }

            if (from is { } f)
            {
                query = query.Where(a => a.OccurredAt >= f);
            }

            if (to is { } t)
            {
                query = query.Where(a => a.OccurredAt <= t);
            }

            var totalCount = await query.CountAsync(ct);

            var items = await query
                .OrderByDescending(a => a.OccurredAt)
                .ThenByDescending(a => a.Id)
                .Skip((p - 1) * size)
                .Take(size)
                .Select(a => new AuditLogResponse(
                    a.Id,
                    a.TenantId,
                    a.OccurredAt,
                    a.ActorUserId,
                    a.ActorEmail,
                    a.Action,
                    a.EntityType,
                    a.EntityId,
                    a.ChangedFields,
                    a.CorrelationId,
                    a.IpAddress,
                    a.Details))
                .ToListAsync(ct);

            return Results.Ok(new PagedResult<AuditLogResponse>(items, p, size, totalCount));
        })
        .WithName("ListAuditLogs")
        .WithSummary("Query tenant-scoped audit trail (paged & filterable, read-only)");

        return app;
    }
}
