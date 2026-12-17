using MediWay.Infrastructure.Persistence;
using MediWay.SharedKernel.Audit;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Infrastructure.Audit;

/// <summary>
/// Persists explicit security/clinical audit events to <c>audit_logs</c>. Handles unauthenticated
/// or cross-tenant security events (e.g., login succeeded/failed before a JWT exists) by scoping
/// a temporary PostgreSQL RLS bypass strictly around the single insert.
/// </summary>
public sealed class AuditLogger : IAuditLogger
{
    private readonly MediWayDbContext _db;
    private readonly ITenantContext _tenantContext;
    private readonly ICurrentUser _currentUser;
    private readonly IAuditRequestContext? _requestContext;

    public AuditLogger(
        MediWayDbContext db,
        ITenantContext tenantContext,
        ICurrentUser currentUser,
        IAuditRequestContext? requestContext = null)
    {
        _db = db;
        _tenantContext = tenantContext;
        _currentUser = currentUser;
        _requestContext = requestContext;
    }

    public async Task LogAsync(AuditEvent auditEvent, CancellationToken cancellationToken = default)
    {
        var tenantId = auditEvent.TenantId ?? _tenantContext.TenantId;
        var entry = new AuditLog
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            OccurredAt = DateTimeOffset.UtcNow,
            ActorUserId = AuditEntryFactory.Truncate(auditEvent.ActorUserId ?? _currentUser.UserId, 100),
            ActorEmail = AuditEntryFactory.Truncate(auditEvent.ActorEmail ?? _currentUser.UserName, 256),
            Action = AuditEntryFactory.Truncate(auditEvent.Action, 100) ?? "Unknown",
            EntityType = AuditEntryFactory.Truncate(auditEvent.EntityType, 100) ?? "Unknown",
            EntityId = AuditEntryFactory.Truncate(auditEvent.EntityId, 100),
            CorrelationId = AuditEntryFactory.Truncate(_requestContext?.CorrelationId, 128),
            IpAddress = AuditEntryFactory.Truncate(_requestContext?.IpAddress, 64),
            Details = AuditEntryFactory.Truncate(auditEvent.Details, 1000),
        };

        _db.Set<AuditLog>().Add(entry);

        // If the ambient request has no tenant (e.g., anonymous login) or targets a different tenant
        // (e.g., login before JWT is issued), PostgreSQL RLS WITH CHECK would block the insert
        // unless bypass_rls is temporarily enabled for this write.
        var needsBypass = !_tenantContext.IgnoreTenantFilter
            && (_tenantContext.TenantId is null || tenantId != _tenantContext.TenantId);

        if (!needsBypass)
        {
            await _db.SaveChangesAsync(cancellationToken);
            return;
        }

        await _db.Database.OpenConnectionAsync(cancellationToken);
        await _db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'on', false);", cancellationToken);
        try
        {
            await _db.SaveChangesAsync(cancellationToken);
        }
        finally
        {
            await _db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'off', false);", cancellationToken);
        }
    }
}
