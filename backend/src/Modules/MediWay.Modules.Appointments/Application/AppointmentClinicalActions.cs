using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Appointments.Application;

public sealed record UpdateAppointmentNotesCommand(Guid AppointmentId, UpdateAppointmentNotesRequest Request)
    : IRequest<Result<AppointmentResponse>>;

public sealed class UpdateAppointmentNotesCommandValidator : AbstractValidator<UpdateAppointmentNotesCommand>
{
    public UpdateAppointmentNotesCommandValidator()
    {
        RuleFor(x => x.AppointmentId).NotEmpty();
        RuleFor(x => x.Request.Notes).MaximumLength(8000);
    }
}

public sealed class UpdateAppointmentNotesCommandHandler
    : IRequestHandler<UpdateAppointmentNotesCommand, Result<AppointmentResponse>>
{
    private readonly MediWayDbContext _db;

    public UpdateAppointmentNotesCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<AppointmentResponse>> Handle(
        UpdateAppointmentNotesCommand request, CancellationToken cancellationToken)
    {
        var appointment = await _db.Set<Appointment>()
            .Include(a => a.Tests)
            .FirstOrDefaultAsync(a => a.Id == request.AppointmentId, cancellationToken);

        if (appointment is null)
        {
            return Result.Failure<AppointmentResponse>("not_found", $"Appointment '{request.AppointmentId}' was not found.");
        }

        var normalized = string.IsNullOrWhiteSpace(request.Request.Notes)
            ? null
            : request.Request.Notes.Trim();

        appointment.Notes = normalized;
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(appointment.ToResponse());
    }
}

public sealed record AddAppointmentTestCommand(Guid AppointmentId, AppointmentTestRequest Request)
    : IRequest<Result<AppointmentTestResponse>>;

public sealed class AddAppointmentTestCommandValidator : AbstractValidator<AddAppointmentTestCommand>
{
    public AddAppointmentTestCommandValidator()
    {
        RuleFor(x => x.AppointmentId).NotEmpty();
        RuleFor(x => x.Request.TestName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Request.Notes).MaximumLength(2000);
    }
}

public sealed class AddAppointmentTestCommandHandler
    : IRequestHandler<AddAppointmentTestCommand, Result<AppointmentTestResponse>>
{
    private readonly MediWayDbContext _db;

    public AddAppointmentTestCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<AppointmentTestResponse>> Handle(
        AddAppointmentTestCommand request, CancellationToken cancellationToken)
    {
        var appointment = await _db.Set<Appointment>()
            .AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == request.AppointmentId, cancellationToken);

        if (appointment is null)
        {
            return Result.Failure<AppointmentTestResponse>("not_found", $"Appointment '{request.AppointmentId}' was not found.");
        }

        var test = new AppointmentTest
        {
            Id = Guid.NewGuid(),
            AppointmentId = appointment.Id,
            TenantId = appointment.TenantId,
            TestName = request.Request.TestName.Trim(),
            Notes = string.IsNullOrWhiteSpace(request.Request.Notes) ? null : request.Request.Notes.Trim(),
            IsCompleted = false,
        };

        _db.Set<AppointmentTest>().Add(test);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(test.ToResponse());
    }
}

public sealed record UpdateAppointmentTestCommand(Guid AppointmentId, Guid TestId, UpdateAppointmentTestRequest Request)
    : IRequest<Result<AppointmentTestResponse>>;

public sealed class UpdateAppointmentTestCommandValidator : AbstractValidator<UpdateAppointmentTestCommand>
{
    public UpdateAppointmentTestCommandValidator()
    {
        RuleFor(x => x.AppointmentId).NotEmpty();
        RuleFor(x => x.TestId).NotEmpty();
        RuleFor(x => x.Request.TestName).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Request.Notes).MaximumLength(2000);
    }
}

public sealed class UpdateAppointmentTestCommandHandler
    : IRequestHandler<UpdateAppointmentTestCommand, Result<AppointmentTestResponse>>
{
    private readonly MediWayDbContext _db;

    public UpdateAppointmentTestCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<AppointmentTestResponse>> Handle(
        UpdateAppointmentTestCommand request, CancellationToken cancellationToken)
    {
        var test = await _db.Set<AppointmentTest>()
            .FirstOrDefaultAsync(t => t.Id == request.TestId && t.AppointmentId == request.AppointmentId, cancellationToken);

        if (test is null)
        {
            return Result.Failure<AppointmentTestResponse>("not_found", $"Appointment test '{request.TestId}' was not found.");
        }

        test.TestName = request.Request.TestName.Trim();
        test.Notes = string.IsNullOrWhiteSpace(request.Request.Notes) ? null : request.Request.Notes.Trim();
        test.IsCompleted = request.Request.IsCompleted;

        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(test.ToResponse());
    }
}

public sealed record DeleteAppointmentTestCommand(Guid AppointmentId, Guid TestId) : IRequest<Result>;

public sealed class DeleteAppointmentTestCommandHandler
    : IRequestHandler<DeleteAppointmentTestCommand, Result>
{
    private readonly MediWayDbContext _db;

    public DeleteAppointmentTestCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result> Handle(DeleteAppointmentTestCommand request, CancellationToken cancellationToken)
    {
        var test = await _db.Set<AppointmentTest>()
            .FirstOrDefaultAsync(t => t.Id == request.TestId && t.AppointmentId == request.AppointmentId, cancellationToken);

        if (test is null)
        {
            return Result.Failure("not_found", $"Appointment test '{request.TestId}' was not found.");
        }

        _db.Set<AppointmentTest>().Remove(test);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success();
    }
}
