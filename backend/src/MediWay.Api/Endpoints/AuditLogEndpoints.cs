using System.Text;
using MediWay.Infrastructure.Audit;
using MediWay.Infrastructure.Persistence;
using MediWay.SharedKernel.MultiTenancy;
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

    /// <summary>
    /// Backwards-compatible paged response extended with keyset <see cref="NextCursor"/>.
    /// When <c>includeTotal=false</c>, <see cref="TotalCount"/> is <c>-1</c> and <c>COUNT(*)</c> is skipped.
    /// </summary>
    public sealed record AuditLogPageResponse(
        IReadOnlyList<AuditLogResponse> Items,
        int Page,
        int PageSize,
        int TotalCount,
        int TotalPages,
        bool HasPrevious,
        bool HasNext,
        string? NextCursor);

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
            bool? platformOnly,
            DateTimeOffset? from,
            DateTimeOffset? to,
            string? cursor,
            bool? includeTotal,
            int? page,
            int? pageSize,
            MediWayDbContext db,
            ITenantContext tenantContext,
            CancellationToken ct) =>
        {
            var p = Math.Max(1, page ?? 1);
            var size = Math.Clamp(pageSize ?? 50, 1, 200);
            var wantTotal = includeTotal ?? string.IsNullOrWhiteSpace(cursor);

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

            if (platformOnly == true && tenantContext.IgnoreTenantFilter)
            {
                query = query.Where(a => a.TenantId == null);
            }
            else if (tenantId is { } tid)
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

            var totalCount = wantTotal ? await query.CountAsync(ct) : -1;

            // Keyset cursor seek avoids O(N) OFFSET scans on deep pages of high-growth audit logs.
            var useCursor = TryDecodeCursor(cursor, out var cursorAt, out var cursorId);
            if (useCursor)
            {
                query = query.Where(a =>
                    a.OccurredAt < cursorAt ||
                    (a.OccurredAt == cursorAt && a.Id.CompareTo(cursorId) < 0));
            }

            var ordered = query
                .OrderByDescending(a => a.OccurredAt)
                .ThenByDescending(a => a.Id);

            var pagedQuery = useCursor
                ? ordered.Take(size + 1)
                : ordered.Skip((p - 1) * size).Take(size + 1);

            var fetched = await pagedQuery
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

            var hasNext = fetched.Count > size;
            if (hasNext)
            {
                fetched.RemoveAt(fetched.Count - 1);
            }

            string? nextCursor = hasNext && fetched.Count > 0
                ? EncodeCursor(fetched[^1].OccurredAt, fetched[^1].Id)
                : null;

            var totalPages = totalCount >= 0
                ? (int)Math.Ceiling(totalCount / (double)size)
                : (hasNext ? p + 1 : p);

            var hasPrevious = useCursor || p > 1;

            return Results.Ok(new AuditLogPageResponse(
                fetched,
                p,
                size,
                totalCount,
                totalPages,
                hasPrevious,
                hasNext,
                nextCursor));
        })
        .WithName("ListAuditLogs")
        .WithSummary("Query tenant-scoped audit trail (keyset cursor or paged, filterable, read-only)");

        return app;
    }

    private static string EncodeCursor(DateTimeOffset occurredAt, Guid id)
    {
        var raw = $"{occurredAt.UtcTicks}|{id:N}";
        return Convert.ToBase64String(Encoding.UTF8.GetBytes(raw))
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');
    }

    private static bool TryDecodeCursor(string? cursor, out DateTimeOffset occurredAt, out Guid id)
    {
        occurredAt = default;
        id = default;
        if (string.IsNullOrWhiteSpace(cursor))
        {
            return false;
        }

        try
        {
            var padded = cursor.Replace('-', '+').Replace('_', '/');
            padded = (padded.Length % 4) switch
            {
                2 => padded + "==",
                3 => padded + "=",
                _ => padded,
            };
            var raw = Encoding.UTF8.GetString(Convert.FromBase64String(padded));
            var parts = raw.Split('|');
            if (parts.Length != 2)
            {
                return false;
            }

            if (!long.TryParse(parts[0], out var ticks) || !Guid.TryParse(parts[1], out id))
            {
                return false;
            }

            occurredAt = new DateTimeOffset(ticks, TimeSpan.Zero);
            return true;
        }
        catch
        {
            return false;
        }
    }
}
