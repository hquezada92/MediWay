using System.Linq.Expressions;
using MediWay.Modules.Identity.Domain;
using MediWay.SharedKernel.Common;
using MediWay.SharedKernel.Domain;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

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

    public MediWayDbContext(
        DbContextOptions<MediWayDbContext> options,
        ITenantContext tenantContext,
        ICurrentUser currentUser,
        IModuleAssemblies moduleAssemblies)
        : base(options)
    {
        _tenantContext = tenantContext;
        _currentUser = currentUser;
        _moduleAssemblies = moduleAssemblies;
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

        foreach (var entry in ChangeTracker.Entries())
        {
            switch (entry.State)
            {
                case EntityState.Added:
                    if (entry.Entity is ITenantEntity tenantEntity
                        && tenantEntity.TenantId == Guid.Empty
                        && _tenantContext?.TenantId is { } tenantId)
                    {
                        tenantEntity.TenantId = tenantId;
                    }

                    if (entry.Entity is AuditableEntity added)
                    {
                        added.CreatedAt = now;
                        added.CreatedBy = currentUserId;
                    }

                    break;

                case EntityState.Modified:
                    if (entry.Entity is AuditableEntity updated)
                    {
                        updated.UpdatedAt = now;
                        updated.UpdatedBy = currentUserId;
                    }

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

                    break;
            }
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
    }

    private static Expression Combine(Expression? left, Expression right) =>
        left is null ? right : Expression.AndAlso(left, right);
}
