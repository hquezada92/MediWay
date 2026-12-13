using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Tenancy.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Tenancy.Application;

public sealed record UpdateTenantCommand(Guid Id, UpdateTenantRequest Request) : IRequest<Result<TenantResponse>>;

public sealed class UpdateTenantCommandValidator : AbstractValidator<UpdateTenantCommand>
{
    public UpdateTenantCommandValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
        RuleFor(x => x.Request.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Request.Slug)
            .MaximumLength(100)
            .Matches("^[a-z0-9-]+$").WithMessage("Slug must be lowercase letters, digits and dashes.")
            .When(x => !string.IsNullOrWhiteSpace(x.Request.Slug));
    }
}

public sealed class UpdateTenantCommandHandler : IRequestHandler<UpdateTenantCommand, Result<TenantResponse>>
{
    private readonly MediWayDbContext _db;

    public UpdateTenantCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<TenantResponse>> Handle(UpdateTenantCommand request, CancellationToken cancellationToken)
    {
        var tenant = await _db.Set<Tenant>().FirstOrDefaultAsync(t => t.Id == request.Id, cancellationToken);
        if (tenant is null)
        {
            return Result.Failure<TenantResponse>("not_found", $"Tenant '{request.Id}' was not found.");
        }

        request.Request.Apply(tenant);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(tenant.ToResponse());
    }
}
