using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Patients.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Patients.Application;

public sealed record DeletePatientCommand(Guid Id) : IRequest<Result>;

public sealed class DeletePatientCommandValidator : AbstractValidator<DeletePatientCommand>
{
    public DeletePatientCommandValidator() => RuleFor(x => x.Id).NotEmpty();
}

/// <summary>Logical (soft) delete; the DbContext converts Remove into IsDeleted on save.</summary>
public sealed class DeletePatientCommandHandler : IRequestHandler<DeletePatientCommand, Result>
{
    private readonly MediWayDbContext _db;

    public DeletePatientCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result> Handle(DeletePatientCommand request, CancellationToken cancellationToken)
    {
        var patient = await _db.Set<Patient>().FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);
        if (patient is null)
        {
            return Result.Failure("not_found", $"Patient '{request.Id}' was not found.");
        }

        _db.Set<Patient>().Remove(patient);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success();
    }
}

public sealed record GetPatientQuery(Guid Id) : IRequest<Result<PatientResponse>>;

public sealed class GetPatientQueryValidator : AbstractValidator<GetPatientQuery>
{
    public GetPatientQueryValidator() => RuleFor(x => x.Id).NotEmpty();
}

public sealed class GetPatientQueryHandler : IRequestHandler<GetPatientQuery, Result<PatientResponse>>
{
    private readonly MediWayDbContext _db;

    public GetPatientQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PatientResponse>> Handle(GetPatientQuery request, CancellationToken cancellationToken)
    {
        var patient = await _db.Set<Patient>().AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        return patient is null
            ? Result.Failure<PatientResponse>("not_found", $"Patient '{request.Id}' was not found.")
            : Result.Success(patient.ToResponse());
    }
}
