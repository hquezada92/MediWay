using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.PatientFiles.Domain;

/// <summary>
/// A patient's file / chart container, tied to a Patient. Holds <see cref="Document"/>s
/// (tests, prescriptions, scans). Tenant-owned, audited, soft-deletable.
/// </summary>
public class PatientFile : TenantAggregateRoot
{
    public Guid PatientId { get; set; }

    public string Title { get; set; } = default!;

    public string? Description { get; set; }

    public ICollection<Document> Documents { get; set; } = new List<Document>();
}

/// <summary>
/// An uploaded document (pdf/word/png/jpg/jpeg). The binary is stored ENCRYPTED in object
/// storage; only metadata (name, type, size, storage key, hash) lives in PostgreSQL.
/// </summary>
public class Document : TenantAggregateRoot
{
    public Guid PatientFileId { get; set; }

    public PatientFile? PatientFile { get; set; }

    /// <summary>Original client-side file name.</summary>
    public string FileName { get; set; } = default!;

    public string ContentType { get; set; } = default!;

    public long SizeBytes { get; set; }

    /// <summary>Object-storage key of the ciphertext blob.</summary>
    public string StorageKey { get; set; } = default!;

    public string StorageBucket { get; set; } = default!;

    /// <summary>SHA-256 of the plaintext bytes (integrity reference).</summary>
    public string Sha256Hash { get; set; } = default!;

    /// <summary>Optional link to an appointment (Phase 4); null when only tied to the patient file.</summary>
    public Guid? AppointmentId { get; set; }

    /// <summary>Optional link to a specific required test on an appointment; null for general files.</summary>
    public Guid? AppointmentTestId { get; set; }
}
