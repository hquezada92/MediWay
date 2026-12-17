using System.Linq.Expressions;
using System.Reflection;
using MediWay.Infrastructure.Audit;
using MediWay.Infrastructure.Identity;
using MediWay.Infrastructure.Security;
using MediWay.SharedKernel.Audit;
using MediWay.SharedKernel.Common;
using MediWay.SharedKernel.Domain;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage.ValueConversion;

namespace MediWay.Infrastructure.Persistence;

/// <summary>
/// The single application <see cref="DbContext"/>. It hosts ASP.NET Core Identity plus every module's
/// entities (configured via each module's <c>IEntityTypeConfiguration</c>), and enforces tenant
/// isolation + soft-delete through dynamic global query filters.
/// </summary>
public class MediWayDbContext : IdentityDbContext<ApplicationUser, ApplicationRole, Guid>
{
    private readonly ITenantContext? _tenantContext;
    private readonly ICurrentUser? _currentUser;
    private readonly IModuleAssemblies? _moduleAssemblies;
    private readonly IEncryptionService? _encryption;
    private readonly IAuditRequestContext? _auditRequestContext;

    public MediWayDbContext(
        DbContextOptions<MediWayDbContext> options,
        ITenantContext tenantContext,
        ICurrentUser currentUser,
        IModuleAssemblies moduleAssemblies,
        IEncryptionService encryption,
        IAuditRequestContext? auditRequestContext = null)
        : base(options)
    {
        _tenantContext = tenantContext;
        _currentUser = currentUser;
        _moduleAssemblies = moduleAssemblies;
        _encryption = encryption;
        _auditRequestContext = auditRequestContext;
    }

    /// <summary>Exposed so EF query filters can reference it per-request (parameterized by EF).</summary>
    public Guid? CurrentTenantId => _tenantContext?.TenantId;

    /// <summary>When true (application admin), tenant filters are bypassed.</summary>
    public bool IgnoreTenantFilter => _tenantContext?.IgnoreTenantFilter ?? false;

    protected override void OnModelCreating(ModelBuilder builder)
    {
        base.OnModelCreating(builder);

        if (_moduleAssemblies is not null)
        {
            foreach (var assembly in _moduleAssemblies.Assemblies)
            {
                builder.ApplyConfigurationsFromAssembly(assembly);
            }
        }

        builder.ApplyConfigurationsFromAssembly(typeof(MediWayDbContext).Assembly);

        // Tenant-scoped user listing index (ApplicationUser is configured by IdentityDbContext).
        builder.Entity<ApplicationUser>()
            .HasIndex(u => new { u.TenantId, u.Email });

        ApplyEncryptionConverters(builder);
        ApplyGlobalQueryFilters(builder);
    }

    public override int SaveChanges()
    {
        ApplyStateChanges();
        return base.SaveChanges();
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        ApplyStateChanges();
        return base.SaveChangesAsync(cancellationToken);
    }

    private void ApplyStateChanges()
    {
        var now = DateTimeOffset.UtcNow;
        var currentUserId = _currentUser?.UserId;
        var currentUserName = _currentUser?.UserName;
        var fallbackTenantId = _tenantContext?.TenantId;
        var correlationId = _auditRequestContext?.CorrelationId;
        var ipAddress = _auditRequestContext?.IpAddress;

        List<AuditLog>? pendingAudits = null;

        foreach (var entry in ChangeTracker.Entries().ToList())
        {
            string? auditVerb = null;

            switch (entry.State)
            {
                case EntityState.Added:
                    if (entry.Entity is ITenantEntity tenantEntity
                        && tenantEntity.TenantId == Guid.Empty
                        && fallbackTenantId is { } tenantId)
                    {
                        tenantEntity.TenantId = tenantId;
                    }

                    if (entry.Entity is AuditableEntity added)
                    {
                        added.CreatedAt = now;
                        added.CreatedBy = currentUserId;
                    }

                    auditVerb = "Created";
                    break;

                case EntityState.Modified:
                    if (entry.Entity is AuditableEntity updated)
                    {
                        updated.UpdatedAt = now;
                        updated.UpdatedBy = currentUserId;
                    }

                    auditVerb = "Updated";
                    break;

                case EntityState.Deleted:
                    // Convert hard deletes into logical deletes for soft-deletable entities.
                    if (entry.Entity is ISoftDeletable softDeletable)
                    {
                        entry.State = EntityState.Modified;
                        softDeletable.IsDeleted = true;
                        softDeletable.DeletedAt = now;

                        if (softDeletable is AuditableEntity audited)
                        {
                            audited.UpdatedAt = now;
                            audited.UpdatedBy = currentUserId;
                        }
                    }

                    auditVerb = "Deleted";
                    break;
            }

            if (auditVerb is not null && AuditEntryFactory.ShouldAudit(entry.Metadata.ClrType))
            {
                pendingAudits ??= [];
                pendingAudits.Add(AuditEntryFactory.CreateFromEntry(
                    entry,
                    auditVerb,
                    now,
                    fallbackTenantId,
                    currentUserId,
                    currentUserName,
                    correlationId,
                    ipAddress));
            }
        }

        if (pendingAudits is { Count: > 0 })
        {
            Set<AuditLog>().AddRange(pendingAudits);
        }
    }

    /// <summary>
    /// Builds and applies a global query filter per entity type:
    /// <c>!IsDeleted</c> for <see cref="ISoftDeletable"/> and
    /// <c>IgnoreTenantFilter || TenantId == CurrentTenantId</c> for <see cref="ITenantEntity"/>.
    /// </summary>
    private void ApplyGlobalQueryFilters(ModelBuilder builder)
    {
        foreach (var entityType in builder.Model.GetEntityTypes())
        {
            // Query filters can only be set on root entity types and not on owned types.
            if (entityType.BaseType is not null || entityType.IsOwned())
            {
                continue;
            }

            var clrType = entityType.ClrType;
            var isSoftDeletable = typeof(ISoftDeletable).IsAssignableFrom(clrType);
            var isTenantEntity = typeof(ITenantEntity).IsAssignableFrom(clrType);

            if (!isSoftDeletable && !isTenantEntity)
            {
                continue;
            }

            var parameter = Expression.Parameter(clrType, "e");
            Expression? body = null;

            if (isSoftDeletable)
            {
                var isDeleted = Expression.Property(parameter, nameof(ISoftDeletable.IsDeleted));
                body = Combine(body, Expression.Not(isDeleted));
            }

            if (isTenantEntity)
            {
                var tenantId = Expression.Property(parameter, nameof(ITenantEntity.TenantId));
                var currentTenant = Expression.Property(Expression.Constant(this), nameof(CurrentTenantId));
                var tenantMatches = Expression.Equal(Expression.Convert(tenantId, typeof(Guid?)), currentTenant);
                var ignoreFilter = Expression.Property(Expression.Constant(this), nameof(IgnoreTenantFilter));
                body = Combine(body, Expression.OrElse(ignoreFilter, tenantMatches));
            }

            if (body is not null)
            {
                var lambda = Expression.Lambda(body, parameter);
                builder.Entity(clrType).HasQueryFilter(lambda);
            }
        }

        // AuditLog has a nullable TenantId (null for platform/anonymous events), so it does not
        // implement ITenantEntity; apply an explicit tenant filter that never leaks null rows to
        // tenant-scoped callers.
        builder.Entity<AuditLog>().HasQueryFilter(e =>
            IgnoreTenantFilter || (CurrentTenantId != null && e.TenantId == CurrentTenantId));
    }

    /// <summary>
    /// Applies an AES-GCM value converter to every string property marked with
    /// <see cref="EncryptedAttribute"/>, so PII is encrypted at rest without coupling the
    /// DbContext to any specific module's entities.
    /// </summary>
    private void ApplyEncryptionConverters(ModelBuilder builder)
    {
        if (_encryption is null)
        {
            return;
        }

        var converter = new ValueConverter<string?, string?>(
            v => v == null ? null : _encryption.Encrypt(v),
            v => v == null ? null : _encryption.Decrypt(v));

        foreach (var entityType in builder.Model.GetEntityTypes())
        {
            foreach (var property in entityType.GetProperties())
            {
                if (property.PropertyInfo?.GetCustomAttribute<EncryptedAttribute>() is not null
                    && property.ClrType == typeof(string))
                {
                    property.SetValueConverter(converter);
                }
            }
        }
    }

    private static Expression Combine(Expression? left, Expression right) =>
        left is null ? right : Expression.AndAlso(left, right);
}
