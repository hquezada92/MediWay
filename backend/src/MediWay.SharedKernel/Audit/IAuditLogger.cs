namespace MediWay.SharedKernel.Audit;

/// <summary>
/// Explicit security or clinical-access audit event (e.g. login succeeded/failed, document downloaded,
/// user created). Callers must never place plaintext patient PII or credentials in <see cref="Details"/>.
/// </summary>
public sealed record AuditEvent(
    string Action,
    string EntityType,
    string? EntityId = null,
    Guid? TenantId = null,
    string? ActorUserId = null,
    string? ActorEmail = null,
    string? Details = null);

/// <summary>Persists explicit audit events to the append-only per-tenant audit log.</summary>
public interface IAuditLogger
{
    Task LogAsync(AuditEvent auditEvent, CancellationToken cancellationToken = default);
}
