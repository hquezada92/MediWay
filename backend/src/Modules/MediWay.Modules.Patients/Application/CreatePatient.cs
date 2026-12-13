using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Patients.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;

namespace MediWay.Modules.Patients.Application;

public sealed record CreatePatientCommand(CreatePatientRequest Request) : IRequest<Result<PatientResponse>>;

public sealed class CreatePatientCommandValidator : AbstractValidator<CreatePatientCommand>
{
    public CreatePatientCommandValidator()
    {
        RuleFor(x => x.Request.FirstName).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Request.LastName).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Request.Email).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Request.Email));
        RuleFor(x => x.Request.Notes).MaximumLength(4000);
    }
}

public sealed class CreatePatientCommandHandler : IRequestHandler<CreatePatientCommand, Result<PatientResponse>>
{
    private readonly MediWayDbContext _db;

    public CreatePatientCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PatientResponse>> Handle(CreatePatientCommand request, CancellationToken cancellationToken)
    {
        var patient = request.Request.ToEntity();

        _db.Set<Patient>().Add(patient);
        await _db.SaveChangesAsync(cancellationToken); // TenantId auto-stamped; PII encrypted by converters

        return Result.Success(patient.ToResponse());
    }
}
