using MediWay.SharedKernel.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;

namespace MediWay.Infrastructure.Audit;

/// <summary>
/// Builds PII-safe <see cref="AuditLog"/> records from EF Core change-tracker entries.
/// Only entity types, primary keys, and modified property <em>names</em> are recorded — never
/// property values (encrypted or otherwise).
/// </summary>
public static class AuditEntryFactory
{
    private static readonly HashSet<string> ExcludedEntityTypes = new(StringComparer.Ordinal)
    {
        nameof(AuditLog),
        "RefreshToken",
        "Notification",
        "NotificationRead",
    };

    private static readonly HashSet<string> IgnoredChangedProperties = new(StringComparer.Ordinal)
    {
        nameof(AuditableEntity.CreatedAt),
        nameof(AuditableEntity.CreatedBy),
        nameof(AuditableEntity.UpdatedAt),
        nameof(AuditableEntity.UpdatedBy),
        nameof(ISoftDeletable.IsDeleted),
        nameof(ISoftDeletable.DeletedAt),
        "ConcurrencyStamp",
        "SecurityStamp",
    };

    private const int MaxChangedFieldsLength = 2000;

    /// <summary>Returns whether this CLR type should be automatically audited on SaveChanges.</summary>
    public static bool ShouldAudit(Type clrType) =>
        typeof(BaseEntity).IsAssignableFrom(clrType)
        && !ExcludedEntityTypes.Contains(clrType.Name);

    /// <summary>
    /// Formats modified property names into a deterministic, comma-separated, length-capped list,
    /// filtering out boilerplate audit/concurrency columns. Returns <c>null</c> if none remain.
    /// </summary>
    public static string? FormatChangedFields(IEnumerable<string> modifiedPropertyNames)
    {
        var names = modifiedPropertyNames
            .Where(name => !string.IsNullOrWhiteSpace(name) && !IgnoredChangedProperties.Contains(name))
            .Distinct(StringComparer.Ordinal)
            .OrderBy(name => name, StringComparer.Ordinal)
            .ToArray();

        if (names.Length == 0)
        {
            return null;
        }

        var joined = string.Join(", ", names);
        return joined.Length <= MaxChangedFieldsLength
            ? joined
            : joined[..(MaxChangedFieldsLength - 3)] + "...";
    }

    public static AuditLog CreateFromEntry(
        EntityEntry entry,
        string verb,
        DateTimeOffset occurredAt,
        Guid? fallbackTenantId,
        string? actorUserId,
        string? actorEmail,
        string? correlationId,
        string? ipAddress)
    {
        var entityType = entry.Metadata.ClrType.Name;
        var entityId = entry.Entity is BaseEntity baseEntity && baseEntity.Id != Guid.Empty
            ? baseEntity.Id.ToString()
            : null;

        Guid? tenantId = entry.Entity is ITenantEntity tenantEntity && tenantEntity.TenantId != Guid.Empty
            ? tenantEntity.TenantId
            : fallbackTenantId;

        string? changedFields = null;
        if (verb == "Updated")
        {
            var modified = entry.Properties
                .Where(p => p.IsModified)
                .Select(p => p.Metadata.Name);
            changedFields = FormatChangedFields(modified);
        }

        return new AuditLog
        {
            Id = Guid.NewGuid(),
            TenantId = tenantId,
            OccurredAt = occurredAt,
            ActorUserId = actorUserId,
            ActorEmail = actorEmail,
            Action = $"{entityType}.{verb}",
            EntityType = entityType,
            EntityId = entityId,
            ChangedFields = changedFields,
            CorrelationId = Truncate(correlationId, 128),
            IpAddress = Truncate(ipAddress, 64),
        };
    }

    internal static string? Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        return value.Length <= maxLength ? value : value[..maxLength];
    }
}
