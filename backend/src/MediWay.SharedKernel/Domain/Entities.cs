namespace MediWay.SharedKernel.Domain;

/// <summary>Base for entities with a <see cref="Guid"/> identity.</summary>
public abstract class BaseEntity
{
    public Guid Id { get; set; }
}

/// <summary>Entity that supports logical (soft) deletion.</summary>
public interface ISoftDeletable
{
    bool IsDeleted { get; set; }

    DateTimeOffset? DeletedAt { get; set; }
}

/// <summary>Entity owned by a tenant. Enforced by EF global query filters + PostgreSQL RLS.</summary>
public interface ITenantEntity
{
    Guid TenantId { get; set; }
}

/// <summary>Base with audit fields (who/when created & updated).</summary>
public abstract class AuditableEntity : BaseEntity
{
    public DateTimeOffset CreatedAt { get; set; }

    public string? CreatedBy { get; set; }

    public DateTimeOffset? UpdatedAt { get; set; }

    public string? UpdatedBy { get; set; }
}

/// <summary>Convenient base for tenant-owned, audited, soft-deletable aggregates.</summary>
public abstract class TenantAggregateRoot : AuditableEntity, ITenantEntity, ISoftDeletable
{
    public Guid TenantId { get; set; }

    public bool IsDeleted { get; set; }

    public DateTimeOffset? DeletedAt { get; set; }
}
