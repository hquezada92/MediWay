using MediWay.Modules.Patients.Domain;

namespace MediWay.Modules.Patients.Application;

public sealed record PatientResponse(
    Guid Id,
    string FirstName,
    string LastName,
    string? Email,
    string? Phone,
    DateOnly? DateOfBirth,
    string? NationalId,
    Guid TenantId);

public sealed record CreatePatientRequest(
    string FirstName,
    string LastName,
    string? Email,
    string? Phone,
    DateOnly? DateOfBirth,
    string? NationalId,
    string? Notes);

public sealed record UpdatePatientRequest(
    string FirstName,
    string LastName,
    string? Email,
    string? Phone,
    DateOnly? DateOfBirth,
    string? NationalId,
    string? Notes);

/// <summary>Hand-written mappings (no mapper library, per ADR-0004).</summary>
internal static class PatientMappings
{
    public static PatientResponse ToResponse(this Patient p) =>
        new(p.Id, p.FirstName, p.LastName, p.Email, p.Phone, p.DateOfBirth, p.NationalId, p.TenantId);

    public static Patient ToEntity(this CreatePatientRequest r) => new()
    {
        Id = Guid.NewGuid(),
        FirstName = r.FirstName,
        LastName = r.LastName,
        Email = r.Email,
        Phone = r.Phone,
        DateOfBirth = r.DateOfBirth,
        NationalId = r.NationalId,
        Notes = r.Notes,
    };

    public static void Apply(this UpdatePatientRequest r, Patient p)
    {
        p.FirstName = r.FirstName;
        p.LastName = r.LastName;
        p.Email = r.Email;
        p.Phone = r.Phone;
        p.DateOfBirth = r.DateOfBirth;
        p.NationalId = r.NationalId;
        p.Notes = r.Notes;
    }
}
