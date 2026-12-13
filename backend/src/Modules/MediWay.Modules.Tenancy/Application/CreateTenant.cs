using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Tenancy.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Tenancy.Application;

public sealed record CreateTenantCommand(CreateTenantRequest Request) : IRequest<Result<TenantResponse>>;

public sealed class CreateTenantCommandValidator : AbstractValidator<CreateTenantCommand>
{
    public CreateTenantCommandValidator()
    {
        RuleFor(x => x.Request.Name).NotEmpty().MaximumLength(200);
        RuleFor(x => x.Request.Slug)
            .MaximumLength(100)
            .Matches("^[a-z0-9-]+$").WithMessage("Slug must be lowercase letters, digits and dashes.")
            .When(x => !string.IsNullOrWhiteSpace(x.Request.Slug));
    }
}

public sealed class CreateTenantCommandHandler : IRequestHandler<CreateTenantCommand, Result<TenantResponse>>
{
    private readonly MediWayDbContext _db;

    public CreateTenantCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<TenantResponse>> Handle(CreateTenantCommand request, CancellationToken cancellationToken)
    {
        var tenant = request.Request.ToEntity();

        var slugTaken = await _db.Set<Tenant>().AnyAsync(t => t.Slug == tenant.Slug, cancellationToken);
        if (slugTaken)
        {
            return Result.Failure<TenantResponse>("conflict", $"Tenant slug '{tenant.Slug}' already exists.");
        }

        _db.Set<Tenant>().Add(tenant);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(tenant.ToResponse());
    }
}
