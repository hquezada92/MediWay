using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace MediWay.Infrastructure.Audit;

public sealed class AuditLogConfiguration : IEntityTypeConfiguration<AuditLog>
{
    public void Configure(EntityTypeBuilder<AuditLog> builder)
    {
        builder.ToTable("audit_logs");
        builder.HasKey(x => x.Id);

        builder.Property(x => x.ActorUserId).HasMaxLength(100);
        builder.Property(x => x.ActorEmail).HasMaxLength(256);
        builder.Property(x => x.Action).IsRequired().HasMaxLength(100);
        builder.Property(x => x.EntityType).IsRequired().HasMaxLength(100);
        builder.Property(x => x.EntityId).HasMaxLength(100);
        builder.Property(x => x.ChangedFields).HasMaxLength(2000);
        builder.Property(x => x.CorrelationId).HasMaxLength(128);
        builder.Property(x => x.IpAddress).HasMaxLength(64);
        builder.Property(x => x.Details).HasMaxLength(1000);

        // Keyset-aligned descending indexes for fast recent/paged queries at high row volume.
        builder.HasIndex(x => new { x.TenantId, x.OccurredAt, x.Id })
            .IsDescending(false, true, true);
        builder.HasIndex(x => new { x.OccurredAt, x.Id })
            .IsDescending(true, true);
        builder.HasIndex(x => new { x.TenantId, x.Action, x.OccurredAt })
            .IsDescending(false, false, true);
        builder.HasIndex(x => new { x.TenantId, x.EntityType, x.EntityId });
    }
}
