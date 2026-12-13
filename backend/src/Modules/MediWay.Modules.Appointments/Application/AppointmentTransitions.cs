using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Appointments.Application;

public sealed record RescheduleAppointmentCommand(Guid Id, RescheduleAppointmentRequest Request)
    : IRequest<Result<AppointmentResponse>>;

public sealed class RescheduleAppointmentCommandValidator : AbstractValidator<RescheduleAppointmentCommand>
{
    public RescheduleAppointmentCommandValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Request.NewScheduledAt).NotEqual(default(DateTimeOffset));
    }
}

public sealed class RescheduleAppointmentCommandHandler : IRequestHandler<RescheduleAppointmentCommand, Result<AppointmentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IDomainEventPublisher _events;

    public RescheduleAppointmentCommandHandler(MediWayDbContext db, IDomainEventPublisher events)
    {
        _db = db;
        _events = events;
    }

    public async Task<Result<AppointmentResponse>> Handle(RescheduleAppointmentCommand request, CancellationToken cancellationToken)
    {
        var appointment = await _db.Set<Appointment>().Include(a => a.Tests)
            .FirstOrDefaultAsync(a => a.Id == request.Id, cancellationToken);
        if (appointment is null)
        {
            return Result.Failure<AppointmentResponse>("not_found", $"Appointment '{request.Id}' was not found.");
        }

        if (!AppointmentStateGuard.CanReschedule(appointment))
        {
            return Result.Failure<AppointmentResponse>("invalid_state",
                $"Cannot reschedule an appointment in status '{appointment.Status}'.");
        }

        var previous = appointment.ScheduledAt;
        appointment.PreviousScheduledAt = previous;
        appointment.ScheduledAt = request.Request.NewScheduledAt;
        appointment.RescheduledAt = DateTimeOffset.UtcNow;
        if (!string.IsNullOrWhiteSpace(request.Request.Reason))
        {
            appointment.Reason = request.Request.Reason;
        }

        await _db.SaveChangesAsync(cancellationToken);

        await _events.PublishAsync(new AppointmentRescheduled(
            appointment.Id, appointment.TenantId, appointment.PatientId, appointment.DoctorId,
            previous, appointment.ScheduledAt, DateTimeOffset.UtcNow), cancellationToken);

        return Result.Success(appointment.ToResponse());
    }
}

public sealed record CancelAppointmentCommand(Guid Id, CancelAppointmentRequest Request) : IRequest<Result<AppointmentResponse>>;

public sealed class CancelAppointmentCommandHandler : IRequestHandler<CancelAppointmentCommand, Result<AppointmentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IDomainEventPublisher _events;

    public CancelAppointmentCommandHandler(MediWayDbContext db, IDomainEventPublisher events)
    {
        _db = db;
        _events = events;
    }

    public async Task<Result<AppointmentResponse>> Handle(CancelAppointmentCommand request, CancellationToken cancellationToken)
    {
        var appointment = await _db.Set<Appointment>().Include(a => a.Tests)
            .FirstOrDefaultAsync(a => a.Id == request.Id, cancellationToken);
        if (appointment is null)
        {
            return Result.Failure<AppointmentResponse>("not_found", $"Appointment '{request.Id}' was not found.");
        }

        if (!AppointmentStateGuard.CanCancel(appointment))
        {
            return Result.Failure<AppointmentResponse>("invalid_state",
                $"Cannot cancel an appointment in status '{appointment.Status}'.");
        }

        appointment.Status = AppointmentStatus.Canceled;
        appointment.CancelReason = request.Request.Reason;
        appointment.CancelledAt = DateTimeOffset.UtcNow;

        await _db.SaveChangesAsync(cancellationToken);

        await _events.PublishAsync(new AppointmentCanceled(
            appointment.Id, appointment.TenantId, appointment.PatientId, appointment.DoctorId,
            appointment.ScheduledAt, request.Request.Reason, DateTimeOffset.UtcNow), cancellationToken);

        return Result.Success(appointment.ToResponse());
    }
}

public sealed record CompleteAppointmentCommand(Guid Id) : IRequest<Result<AppointmentResponse>>;

public sealed class CompleteAppointmentCommandHandler : IRequestHandler<CompleteAppointmentCommand, Result<AppointmentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IDomainEventPublisher _events;

    public CompleteAppointmentCommandHandler(MediWayDbContext db, IDomainEventPublisher events)
    {
        _db = db;
        _events = events;
    }

    public async Task<Result<AppointmentResponse>> Handle(CompleteAppointmentCommand request, CancellationToken cancellationToken)
    {
        var appointment = await _db.Set<Appointment>().Include(a => a.Tests)
            .FirstOrDefaultAsync(a => a.Id == request.Id, cancellationToken);
        if (appointment is null)
        {
            return Result.Failure<AppointmentResponse>("not_found", $"Appointment '{request.Id}' was not found.");
        }

        if (!AppointmentStateGuard.CanComplete(appointment))
        {
            return Result.Failure<AppointmentResponse>("invalid_state",
                $"Cannot complete an appointment in status '{appointment.Status}'.");
        }

        appointment.Status = AppointmentStatus.Completed;
        await _db.SaveChangesAsync(cancellationToken);

        await _events.PublishAsync(new AppointmentCompleted(
            appointment.Id, appointment.TenantId, appointment.PatientId, appointment.DoctorId,
            appointment.ScheduledAt, DateTimeOffset.UtcNow), cancellationToken);

        return Result.Success(appointment.ToResponse());
    }
}
