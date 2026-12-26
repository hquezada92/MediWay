using MediWay.Modules.Appointments.Domain;

namespace MediWay.Modules.Appointments.Application;

public sealed record AppointmentTestResponse(Guid Id, string TestName, string? Notes, bool IsCompleted);

public sealed record AppointmentResponse(
    Guid Id,
    Guid PatientId,
    Guid DoctorId,
    DateTimeOffset ScheduledAt,
    int DurationMinutes,
    string Status,
    string? Reason,
    string? Notes,
    string? CancelReason,
    DateTimeOffset? PreviousScheduledAt,
    Guid? PreviousAppointmentId,
    IReadOnlyList<AppointmentTestResponse> Tests,
    DateTimeOffset CreatedAt);

public sealed record PrescriptionItemResponse(Guid Id, string Medication, string? Dosage, string? Frequency, string? Duration);

public sealed record PrescriptionResponse(
    Guid Id,
    Guid AppointmentId,
    Guid PatientId,
    string Title,
    string? Instructions,
    IReadOnlyList<PrescriptionItemResponse> Items,
    DateTimeOffset CreatedAt);

public sealed record AppointmentTestRequest(string TestName, string? Notes);

public sealed record CreateAppointmentRequest(
    Guid PatientId,
    Guid? DoctorId,
    DateTimeOffset ScheduledAt,
    int DurationMinutes,
    string? Reason,
    IReadOnlyList<AppointmentTestRequest>? Tests);

public sealed record RescheduleAppointmentRequest(DateTimeOffset NewScheduledAt, string? Reason);

public sealed record CancelAppointmentRequest(string? Reason);

public sealed record UpdateAppointmentNotesRequest(string? Notes);

public sealed record UpdateAppointmentTestRequest(string TestName, string? Notes, bool IsCompleted);

public sealed record PrescriptionItemRequest(string Medication, string? Dosage, string? Frequency, string? Duration);

public sealed record AddPrescriptionRequest(
    string Title,
    string? Instructions,
    IReadOnlyList<PrescriptionItemRequest> Items);

public sealed record ScheduleNextAppointmentRequest(
    DateTimeOffset ScheduledAt,
    int DurationMinutes,
    string? Reason);

internal static class AppointmentMappings
{
    public static AppointmentTestResponse ToResponse(this AppointmentTest t) =>
        new(t.Id, t.TestName, t.Notes, t.IsCompleted);

    public static AppointmentResponse ToResponse(this Appointment a) => new(
        a.Id, a.PatientId, a.DoctorId, a.ScheduledAt, a.DurationMinutes,
        a.Status.ToString(), a.Reason, a.Notes, a.CancelReason, a.PreviousScheduledAt, a.PreviousAppointmentId,
        a.Tests.Select(t => t.ToResponse()).ToList(), a.CreatedAt);

    public static PrescriptionItemResponse ToResponse(this PrescriptionItem i) =>
        new(i.Id, i.Medication, i.Dosage, i.Frequency, i.Duration);

    public static PrescriptionResponse ToResponse(this Prescription p) => new(
        p.Id, p.AppointmentId, p.PatientId, p.Title, p.Instructions,
        p.Items.Select(i => i.ToResponse()).ToList(), p.CreatedAt);
}
