using MediWay.Modules.Billing.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace MediWay.Modules.Billing.Infrastructure;

public sealed class PaymentConfiguration : IEntityTypeConfiguration<Payment>
{
    public void Configure(EntityTypeBuilder<Payment> builder)
    {
        builder.ToTable("payments");
        builder.HasKey(p => p.Id);

        builder.Property(p => p.Reference).HasMaxLength(40).IsRequired();
        builder.Property(p => p.Currency).HasMaxLength(3).IsRequired();
        builder.Property(p => p.Status).HasConversion<string>().HasMaxLength(20);
        builder.Property(p => p.Provider).HasMaxLength(40).IsRequired();
        builder.Property(p => p.ProviderPaymentId).HasMaxLength(200);
        builder.Property(p => p.PaymentUrl).HasMaxLength(2000);
        builder.Property(p => p.Description).HasMaxLength(2000);
        builder.Property(p => p.FailureReason).HasMaxLength(2000);

        builder.HasIndex(p => p.ProviderPaymentId).IsUnique();
        builder.HasIndex(p => new { p.TenantId, p.PatientId });
        builder.HasIndex(p => new { p.TenantId, p.Status });
        builder.HasIndex(p => new { p.TenantId, p.CreatedAt });
        builder.HasIndex(p => new { p.TenantId, p.AppointmentId });
    }
}
