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
        // Encrypted PII columns are unbounded: ciphertext (base64 nonce+ct+tag) exceeds plaintext.
        builder.Property(p => p.Notes).HasMaxLength(4000);

        // Common access patterns: list/search patients by name or newest-first within a tenant.
        builder.HasIndex(p => new { p.TenantId, p.LastName, p.FirstName });
        builder.HasIndex(p => new { p.TenantId, p.CreatedAt });

        // Tenant isolation + soft-delete filters are applied globally by MediWayDbContext.
    }
}
