using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Patients.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Patients.Application;

public sealed record UpdatePatientCommand(Guid Id, UpdatePatientRequest Request) : IRequest<Result<PatientResponse>>;

public sealed class UpdatePatientCommandValidator : AbstractValidator<UpdatePatientCommand>
{
    public UpdatePatientCommandValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Request.FirstName).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Request.LastName).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Request.Email).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Request.Email));
        RuleFor(x => x.Request.Notes).MaximumLength(4000);
    }
}

public sealed class UpdatePatientCommandHandler : IRequestHandler<UpdatePatientCommand, Result<PatientResponse>>
{
    private readonly MediWayDbContext _db;

    public UpdatePatientCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PatientResponse>> Handle(UpdatePatientCommand request, CancellationToken cancellationToken)
    {
        var patient = await _db.Set<Patient>().FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);
        if (patient is null)
        {
            return Result.Failure<PatientResponse>("not_found", $"Patient '{request.Id}' was not found.");
        }

        request.Request.Apply(patient);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(patient.ToResponse());
    }
}
