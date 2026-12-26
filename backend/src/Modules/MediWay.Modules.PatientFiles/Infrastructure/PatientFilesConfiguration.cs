using MediWay.Modules.PatientFiles.Domain;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace MediWay.Modules.PatientFiles.Infrastructure;

public sealed class PatientFileConfiguration : IEntityTypeConfiguration<PatientFile>
{
    public void Configure(EntityTypeBuilder<PatientFile> builder)
    {
        builder.ToTable("patient_files");
        builder.HasKey(f => f.Id);

        builder.Property(f => f.Title).HasMaxLength(200).IsRequired();
        builder.Property(f => f.Description).HasMaxLength(2000);

        builder.HasIndex(f => new { f.TenantId, f.PatientId });

        builder.HasMany(f => f.Documents)
            .WithOne(d => d.PatientFile)
            .HasForeignKey(d => d.PatientFileId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class DocumentConfiguration : IEntityTypeConfiguration<Document>
{
    public void Configure(EntityTypeBuilder<Document> builder)
    {
        builder.ToTable("documents");
        builder.HasKey(d => d.Id);

        builder.Property(d => d.FileName).HasMaxLength(260).IsRequired();
        builder.Property(d => d.ContentType).HasMaxLength(100).IsRequired();
        builder.Property(d => d.StorageKey).HasMaxLength(500).IsRequired();
        builder.Property(d => d.StorageBucket).HasMaxLength(100).IsRequired();
        builder.Property(d => d.Sha256Hash).HasMaxLength(64).IsRequired();

        builder.HasIndex(d => new { d.TenantId, d.PatientFileId });
        builder.HasIndex(d => new { d.TenantId, d.AppointmentId });
        builder.HasIndex(d => new { d.TenantId, d.AppointmentTestId });
    }
}
