using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Appointments.Application;

public sealed record AddPrescriptionCommand(Guid AppointmentId, AddPrescriptionRequest Request)
    : IRequest<Result<PrescriptionResponse>>;

public sealed class AddPrescriptionCommandValidator : AbstractValidator<AddPrescriptionCommand>
{
    public AddPrescriptionCommandValidator()
    {
        RuleFor(x => x.AppointmentId).NotEmpty();
        RuleFor(x => x.Request.Title).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Request.Items).NotEmpty().WithMessage("A prescription needs at least one item.");
        RuleForEach(x => x.Request.Items).Must(i => !string.IsNullOrWhiteSpace(i.Medication))
            .WithMessage("Each prescription item needs a medication.");
    }
}

/// <summary>Generates a prescription and associates it to the appointment as clinical documentation.</summary>
public sealed class AddPrescriptionCommandHandler : IRequestHandler<AddPrescriptionCommand, Result<PrescriptionResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IDomainEventPublisher _events;

    public AddPrescriptionCommandHandler(MediWayDbContext db, IDomainEventPublisher events)
    {
        _db = db;
        _events = events;
    }

    public async Task<Result<PrescriptionResponse>> Handle(AddPrescriptionCommand request, CancellationToken cancellationToken)
    {
        var appointment = await _db.Set<Appointment>().AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == request.AppointmentId, cancellationToken);
        if (appointment is null)
        {
            return Result.Failure<PrescriptionResponse>("not_found", $"Appointment '{request.AppointmentId}' was not found.");
        }

        var prescription = new Prescription
        {
            Id = Guid.NewGuid(),
            AppointmentId = appointment.Id,
            PatientId = appointment.PatientId,
            Title = request.Request.Title,
            Instructions = request.Request.Instructions,
        };

        foreach (var item in request.Request.Items)
        {
            prescription.Items.Add(new PrescriptionItem
            {
                Id = Guid.NewGuid(),
                PrescriptionId = prescription.Id,
                Medication = item.Medication,
                Dosage = item.Dosage,
                Frequency = item.Frequency,
                Duration = item.Duration,
            });
        }

        _db.Set<Prescription>().Add(prescription);
        await _db.SaveChangesAsync(cancellationToken);

        await _events.PublishAsync(new PrescriptionCreated(
            prescription.Id, prescription.AppointmentId, prescription.TenantId, prescription.PatientId,
            DateTimeOffset.UtcNow), cancellationToken);

        return Result.Success(prescription.ToResponse());
    }
}

public sealed record ListPrescriptionsQuery(Guid AppointmentId)
    : IRequest<Result<IReadOnlyList<PrescriptionResponse>>>;

public sealed class ListPrescriptionsQueryHandler : IRequestHandler<ListPrescriptionsQuery, Result<IReadOnlyList<PrescriptionResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListPrescriptionsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<IReadOnlyList<PrescriptionResponse>>> Handle(ListPrescriptionsQuery request, CancellationToken cancellationToken)
    {
        var items = await _db.Set<Prescription>().AsNoTracking()
            .Include(p => p.Items)
            .AsSplitQuery()
            .Where(p => p.AppointmentId == request.AppointmentId)
            .OrderByDescending(p => p.CreatedAt)
            .ToListAsync(cancellationToken);

        return Result.Success<IReadOnlyList<PrescriptionResponse>>(items.Select(p => p.ToResponse()).ToList());
    }
}

public sealed record ScheduleNextAppointmentCommand(Guid AppointmentId, ScheduleNextAppointmentRequest Request)
    : IRequest<Result<AppointmentResponse>>;

public sealed class ScheduleNextAppointmentCommandValidator : AbstractValidator<ScheduleNextAppointmentCommand>
{
    public ScheduleNextAppointmentCommandValidator()
    {
        RuleFor(x => x.AppointmentId).NotEmpty();
        RuleFor(x => x.Request.ScheduledAt).NotEqual(default(DateTimeOffset));
        RuleFor(x => x.Request.DurationMinutes).InclusiveBetween(5, 480);
    }
}

/// <summary>Schedules a follow-up appointment chained to the current one.</summary>
public sealed class ScheduleNextAppointmentCommandHandler : IRequestHandler<ScheduleNextAppointmentCommand, Result<AppointmentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IDomainEventPublisher _events;

    public ScheduleNextAppointmentCommandHandler(MediWayDbContext db, IDomainEventPublisher events)
    {
        _db = db;
        _events = events;
    }

    public async Task<Result<AppointmentResponse>> Handle(ScheduleNextAppointmentCommand request, CancellationToken cancellationToken)
    {
        var current = await _db.Set<Appointment>().AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == request.AppointmentId, cancellationToken);
        if (current is null)
        {
            return Result.Failure<AppointmentResponse>("not_found", $"Appointment '{request.AppointmentId}' was not found.");
        }

        var next = new Appointment
        {
            Id = Guid.NewGuid(),
            PatientId = current.PatientId,
            DoctorId = current.DoctorId,
            ScheduledAt = request.Request.ScheduledAt,
            DurationMinutes = request.Request.DurationMinutes,
            Reason = request.Request.Reason ?? current.Reason,
            Status = AppointmentStatus.Scheduled,
            PreviousAppointmentId = current.Id,
        };

        _db.Set<Appointment>().Add(next);
        await _db.SaveChangesAsync(cancellationToken);

        await _events.PublishAsync(new AppointmentScheduled(
            next.Id, next.TenantId, next.PatientId, next.DoctorId,
            next.ScheduledAt, DateTimeOffset.UtcNow), cancellationToken);

        return Result.Success(next.ToResponse());
    }
}
