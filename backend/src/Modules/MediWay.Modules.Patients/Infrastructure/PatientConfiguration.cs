using MediWay.Modules.Patients.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace MediWay.Modules.Patients.Infrastructure;

public sealed class PatientConfiguration : IEntityTypeConfiguration<Patient>
{
    public void Configure(EntityTypeBuilder<Patient> builder)
    {
        builder.ToTable("patients");
        builder.HasKey(p => p.Id);

        builder.Property(p => p.FirstName).HasMaxLength(120).IsRequired();
        builder.Property(p => p.LastName).HasMaxLength(120).IsRequired();
        builder.Property(p => p.Email).HasMaxLength(256);
        builder.Property(p => p.Phone).HasMaxLength(40);
        builder.Property(p => p.NationalId).HasMaxLength(60);
        builder.Property(p => p.Notes).HasMaxLength(4000);

        // Common access pattern: list/search patients within a tenant.
        builder.HasIndex(p => new { p.TenantId, p.LastName, p.FirstName });

        // Tenant isolation + soft-delete filters are applied globally by MediWayDbContext.
    }
}
