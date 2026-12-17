using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Domain;
using MediWay.SharedKernel.Security;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Appointments.Application;

public sealed record CreateAppointmentCommand(CreateAppointmentRequest Request) : IRequest<Result<AppointmentResponse>>;

public sealed class CreateAppointmentCommandValidator : AbstractValidator<CreateAppointmentCommand>
{
    public CreateAppointmentCommandValidator()
    {
        RuleFor(x => x.Request.PatientId).NotEmpty();
        RuleFor(x => x.Request.ScheduledAt).NotEqual(default(DateTimeOffset));
        RuleFor(x => x.Request.DurationMinutes).InclusiveBetween(5, 480);
        RuleFor(x => x.Request.Tests)
            .Must(list => list == null || list.All(t => !string.IsNullOrWhiteSpace(t.TestName)))
            .WithMessage("Each required test needs a name.");
    }
}

public sealed class CreateAppointmentCommandHandler : IRequestHandler<CreateAppointmentCommand, Result<AppointmentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IDomainEventPublisher _events;

    public CreateAppointmentCommandHandler(MediWayDbContext db, ICurrentUser currentUser, IDomainEventPublisher events)
    {
        _db = db;
        _currentUser = currentUser;
        _events = events;
    }

    public async Task<Result<AppointmentResponse>> Handle(CreateAppointmentCommand request, CancellationToken cancellationToken)
    {
        var doctorId = request.Request.DoctorId
            ?? (Guid.TryParse(_currentUser.UserId, out var uid) ? uid : Guid.Empty);
        if (doctorId == Guid.Empty)
        {
            return Result.Failure<AppointmentResponse>("invalid_doctor", "A doctor must be specified or the caller must be a doctor.");
        }

        var appointment = new Appointment
        {
            Id = Guid.NewGuid(),
            PatientId = request.Request.PatientId,
            DoctorId = doctorId,
            ScheduledAt = request.Request.ScheduledAt,
            DurationMinutes = request.Request.DurationMinutes is < 5 or > 480 ? 30 : request.Request.DurationMinutes,
            Reason = request.Request.Reason,
            Status = AppointmentStatus.Scheduled,
        };

        foreach (var t in request.Request.Tests ?? [])
        {
            appointment.Tests.Add(new AppointmentTest
            {
                Id = Guid.NewGuid(),
                AppointmentId = appointment.Id,
                TestName = t.TestName,
                Notes = t.Notes,
            });
        }

        _db.Set<Appointment>().Add(appointment);
        await _db.SaveChangesAsync(cancellationToken);

        await _events.PublishAsync(new AppointmentScheduled(
            appointment.Id, appointment.TenantId, appointment.PatientId, appointment.DoctorId,
            appointment.ScheduledAt, DateTimeOffset.UtcNow), cancellationToken);

        return Result.Success(appointment.ToResponse());
    }
}

public sealed record GetAppointmentQuery(Guid Id) : IRequest<Result<AppointmentResponse>>;

public sealed class GetAppointmentQueryHandler : IRequestHandler<GetAppointmentQuery, Result<AppointmentResponse>>
{
    private readonly MediWayDbContext _db;

    public GetAppointmentQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<AppointmentResponse>> Handle(GetAppointmentQuery request, CancellationToken cancellationToken)
    {
        var appointment = await _db.Set<Appointment>().AsNoTracking()
            .Include(a => a.Tests)
            .FirstOrDefaultAsync(a => a.Id == request.Id, cancellationToken);

        return appointment is null
            ? Result.Failure<AppointmentResponse>("not_found", $"Appointment '{request.Id}' was not found.")
            : Result.Success(appointment.ToResponse());
    }
}

public sealed record ListAppointmentsQuery(
    Guid? PatientId,
    Guid? DoctorId,
    DateTimeOffset? From,
    DateTimeOffset? To) : SharedKernel.Common.Paging.PagedQuery,
    IRequest<Result<SharedKernel.Common.Paging.PagedResult<AppointmentResponse>>>;

public sealed class ListAppointmentsQueryHandler
    : IRequestHandler<ListAppointmentsQuery, Result<SharedKernel.Common.Paging.PagedResult<AppointmentResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListAppointmentsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<SharedKernel.Common.Paging.PagedResult<AppointmentResponse>>> Handle(
        ListAppointmentsQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<Appointment>().AsNoTracking().AsQueryable();

        if (request.PatientId is not null) query = query.Where(a => a.PatientId == request.PatientId);
        if (request.DoctorId is not null) query = query.Where(a => a.DoctorId == request.DoctorId);
        if (request.From is not null) query = query.Where(a => a.ScheduledAt >= request.From);
        if (request.To is not null) query = query.Where(a => a.ScheduledAt <= request.To);

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderBy(a => a.ScheduledAt)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .Include(a => a.Tests)
            .AsSplitQuery()
            .ToListAsync(cancellationToken);

        var items = entities.Select(a => a.ToResponse()).ToList();

        return Result.Success(new SharedKernel.Common.Paging.PagedResult<AppointmentResponse>(
            items, request.Page, request.PageSize, totalCount));
    }
}
