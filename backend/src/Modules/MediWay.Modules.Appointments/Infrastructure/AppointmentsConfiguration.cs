using MediWay.Modules.Appointments.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace MediWay.Modules.Appointments.Infrastructure;

public sealed class AppointmentConfiguration : IEntityTypeConfiguration<Appointment>
{
    public void Configure(EntityTypeBuilder<Appointment> builder)
    {
        builder.ToTable("appointments");
        builder.HasKey(a => a.Id);

        builder.Property(a => a.Status).HasConversion<string>().HasMaxLength(30);
        builder.Property(a => a.Reason).HasMaxLength(2000);
        // Notes is [Encrypted] so the column stays unbounded (ciphertext expands beyond plaintext).
        builder.Property(a => a.CancelReason).HasMaxLength(2000);

        builder.HasIndex(a => new { a.TenantId, a.DoctorId, a.ScheduledAt });
        builder.HasIndex(a => new { a.TenantId, a.PatientId, a.ScheduledAt });
        builder.HasIndex(a => new { a.TenantId, a.ScheduledAt });
        builder.HasIndex(a => new { a.Status, a.ScheduledAt });

        builder.HasMany(a => a.Tests)
            .WithOne(t => t.Appointment)
            .HasForeignKey(t => t.AppointmentId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class AppointmentTestConfiguration : IEntityTypeConfiguration<AppointmentTest>
{
    public void Configure(EntityTypeBuilder<AppointmentTest> builder)
    {
        builder.ToTable("appointment_tests");
        builder.HasKey(t => t.Id);
        builder.Property(t => t.TestName).HasMaxLength(200).IsRequired();
        builder.Property(t => t.Notes).HasMaxLength(2000);
        builder.HasIndex(t => new { t.TenantId, t.AppointmentId });
    }
}

public sealed class PrescriptionConfiguration : IEntityTypeConfiguration<Prescription>
{
    public void Configure(EntityTypeBuilder<Prescription> builder)
    {
        builder.ToTable("prescriptions");
        builder.HasKey(p => p.Id);
        builder.Property(p => p.Title).HasMaxLength(200).IsRequired();
        builder.Property(p => p.Instructions).HasMaxLength(4000);
        builder.HasIndex(p => new { p.TenantId, p.AppointmentId });

        builder.HasMany(p => p.Items)
            .WithOne(i => i.Prescription)
            .HasForeignKey(i => i.PrescriptionId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class PrescriptionItemConfiguration : IEntityTypeConfiguration<PrescriptionItem>
{
    public void Configure(EntityTypeBuilder<PrescriptionItem> builder)
    {
        builder.ToTable("prescription_items");
        builder.HasKey(i => i.Id);
        builder.Property(i => i.Medication).HasMaxLength(200).IsRequired();
        builder.Property(i => i.Dosage).HasMaxLength(100);
        builder.Property(i => i.Frequency).HasMaxLength(100);
        builder.Property(i => i.Duration).HasMaxLength(100);
        builder.HasIndex(i => new { i.TenantId, i.PrescriptionId });
    }
}

public sealed class ClinicTestConfiguration : IEntityTypeConfiguration<ClinicTest>
{
    public void Configure(EntityTypeBuilder<ClinicTest> builder)
    {
        builder.ToTable("clinic_tests");
        builder.HasKey(t => t.Id);

        builder.Property(t => t.Name).HasMaxLength(200).IsRequired();
        builder.Property(t => t.Category).HasMaxLength(100);
        builder.Property(t => t.DefaultNotes).HasMaxLength(2000);

        builder.HasIndex(t => new { t.TenantId, t.Name });
        builder.HasIndex(t => new { t.TenantId, t.IsActive, t.Name });
    }
}
