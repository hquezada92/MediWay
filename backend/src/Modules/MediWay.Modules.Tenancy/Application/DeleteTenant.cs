using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Tenancy.Domain;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Tenancy.Application;

public sealed record DeleteTenantCommand(Guid Id) : IRequest<Result>;

public sealed class DeleteTenantCommandValidator : AbstractValidator<DeleteTenantCommand>
{
    public DeleteTenantCommandValidator() => RuleFor(x => x.Id).NotEmpty();
}

/// <summary>Logical delete (soft). The DbContext converts Remove into IsDeleted on save.</summary>
public sealed class DeleteTenantCommandHandler : IRequestHandler<DeleteTenantCommand, Result>
{
    private readonly MediWayDbContext _db;

    public DeleteTenantCommandHandler(MediWayDbContext db) => _db = db;

    public async Task<Result> Handle(DeleteTenantCommand request, CancellationToken cancellationToken)
    {
        var tenant = await _db.Set<Tenant>().FirstOrDefaultAsync(t => t.Id == request.Id, cancellationToken);
        if (tenant is null)
        {
            return Result.Failure("not_found", $"Tenant '{request.Id}' was not found.");
        }

        _db.Set<Tenant>().Remove(tenant);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success();
    }
}
