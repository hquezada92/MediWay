using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Appointments.Domain;

/// <summary>Raised when an appointment is first scheduled.</summary>
public sealed record AppointmentScheduled(
    Guid AppointmentId, Guid TenantId, Guid PatientId, Guid DoctorId,
    DateTimeOffset ScheduledAt, DateTimeOffset OccurredAt) : IDomainEvent;

/// <summary>Raised when a scheduled appointment is moved to a new time.</summary>
public sealed record AppointmentRescheduled(
    Guid AppointmentId, Guid TenantId, Guid PatientId, Guid DoctorId,
    DateTimeOffset PreviousScheduledAt, DateTimeOffset NewScheduledAt, DateTimeOffset OccurredAt) : IDomainEvent;

/// <summary>Raised when a scheduled appointment is canceled.</summary>
public sealed record AppointmentCanceled(
    Guid AppointmentId, Guid TenantId, Guid PatientId, Guid DoctorId,
    DateTimeOffset ScheduledAt, string? CancelReason, DateTimeOffset OccurredAt) : IDomainEvent;

/// <summary>Raised when an appointment is marked completed.</summary>
public sealed record AppointmentCompleted(
    Guid AppointmentId, Guid TenantId, Guid PatientId, Guid DoctorId,
    DateTimeOffset ScheduledAt, DateTimeOffset OccurredAt) : IDomainEvent;

/// <summary>Raised when a prescription is generated for an appointment.</summary>
public sealed record PrescriptionCreated(
    Guid PrescriptionId, Guid AppointmentId, Guid TenantId, Guid PatientId,
    DateTimeOffset OccurredAt) : IDomainEvent;
