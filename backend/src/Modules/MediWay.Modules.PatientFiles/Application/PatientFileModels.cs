using MediWay.Modules.PatientFiles.Domain;

namespace MediWay.Modules.PatientFiles.Application;

public sealed record PatientFileResponse(
    Guid Id,
    Guid PatientId,
    string Title,
    string? Description,
    DateTimeOffset CreatedAt);

public sealed record CreatePatientFileRequest(Guid PatientId, string Title, string? Description);

public sealed record UpdatePatientFileRequest(string Title, string? Description);

public sealed record DocumentResponse(
    Guid Id,
    Guid PatientFileId,
    string FileName,
    string ContentType,
    long SizeBytes,
    string Sha256Hash,
    Guid? AppointmentId,
    Guid? AppointmentTestId,
    DateTimeOffset CreatedAt);

/// <summary>Decrypted document payload returned to authorized callers.</summary>
public sealed record DocumentContent(byte[] Bytes, string ContentType, string FileName);

internal static class PatientFileMappings
{
    public static PatientFileResponse ToResponse(this PatientFile f) =>
        new(f.Id, f.PatientId, f.Title, f.Description, f.CreatedAt);

    public static PatientFile ToEntity(this CreatePatientFileRequest r) => new()
    {
        Id = Guid.NewGuid(),
        PatientId = r.PatientId,
        Title = r.Title,
        Description = r.Description,
    };

    public static void Apply(this UpdatePatientFileRequest r, PatientFile f)
    {
        f.Title = r.Title;
        f.Description = r.Description;
    }

    public static DocumentResponse ToResponse(this Document d) =>
        new(d.Id, d.PatientFileId, d.FileName, d.ContentType, d.SizeBytes, d.Sha256Hash, d.AppointmentId, d.AppointmentTestId, d.CreatedAt);
}
