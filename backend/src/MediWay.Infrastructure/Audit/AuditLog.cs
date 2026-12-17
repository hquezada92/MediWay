using MediWay.SharedKernel.Domain;

namespace MediWay.Infrastructure.Audit;

/// <summary>
/// Append-only audit log entry recording who performed what action on which entity, scoped to a
/// tenant (or <c>null</c> for platform-level / anonymous auth events). Never stores plaintext PII
/// field values — only entity identifiers and modified property names.
/// </summary>
public sealed class AuditLog : BaseEntity
{
    public Guid? TenantId { get; set; }

    public DateTimeOffset OccurredAt { get; set; }

    public string? ActorUserId { get; set; }

    public string? ActorEmail { get; set; }

    public string Action { get; set; } = string.Empty;

    public string EntityType { get; set; } = string.Empty;

    public string? EntityId { get; set; }

    /// <summary>Comma-separated names of changed properties (never values, so PII is never leaked).</summary>
    public string? ChangedFields { get; set; }

    public string? CorrelationId { get; set; }

    public string? IpAddress { get; set; }

    /// <summary>Short non-PII context (e.g. role assigned, failure reason code).</summary>
    public string? Details { get; set; }
}
