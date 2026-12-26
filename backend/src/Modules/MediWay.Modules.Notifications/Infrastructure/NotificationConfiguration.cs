using MediWay.Modules.Notifications.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace MediWay.Modules.Notifications.Infrastructure;

public sealed class NotificationConfiguration : IEntityTypeConfiguration<Notification>
{
    public void Configure(EntityTypeBuilder<Notification> builder)
    {
        builder.ToTable("notifications");
        builder.HasKey(n => n.Id);

        builder.Property(n => n.Kind).HasConversion<string>().HasMaxLength(40);
        builder.Property(n => n.Status).HasConversion<string>().HasMaxLength(20);
        builder.Property(n => n.Channel).HasMaxLength(20);
        builder.Property(n => n.Title).HasMaxLength(300).IsRequired();
        builder.Property(n => n.RecipientEmail).HasMaxLength(256);
        builder.Property(n => n.FailedReason).HasMaxLength(2000);
        builder.Property(n => n.DedupeKey).HasMaxLength(200);

        builder.HasIndex(n => new { n.TenantId, n.AppointmentId });
        builder.HasIndex(n => new { n.TenantId, n.PaymentId });
        builder.HasIndex(n => new { n.TenantId, n.CreatedAt });
        builder.HasIndex(n => new { n.Status, n.CreatedAt });
        builder.HasIndex(n => n.DedupeKey).IsUnique();
    }
}

public sealed class NotificationReadConfiguration : IEntityTypeConfiguration<NotificationRead>
{
    public void Configure(EntityTypeBuilder<NotificationRead> builder)
    {
        builder.ToTable("notification_reads");
        builder.HasKey(r => r.Id);

        builder.HasIndex(r => new { r.TenantId, r.NotificationId, r.UserId }).IsUnique();
        builder.HasIndex(r => new { r.TenantId, r.UserId, r.ReadAt });

        builder.HasOne<Notification>()
            .WithMany()
            .HasForeignKey(r => r.NotificationId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class NotificationTemplateConfiguration : IEntityTypeConfiguration<NotificationTemplate>
{
    public void Configure(EntityTypeBuilder<NotificationTemplate> builder)
    {
        builder.ToTable("notification_templates");
        builder.HasKey(t => t.Id);

        builder.Property(t => t.Kind).HasConversion<string>().HasMaxLength(40);
        builder.Property(t => t.SubjectTemplate).HasMaxLength(300).IsRequired();
        builder.Property(t => t.BodyTemplate).HasMaxLength(4000).IsRequired();

        builder.HasIndex(t => t.Kind).IsUnique();
    }
}
