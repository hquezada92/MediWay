using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Tenancy.Domain;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Tenancy.Application;

public sealed record GetTenantQuery(Guid Id) : IRequest<Result<TenantResponse>>;

public sealed class GetTenantQueryValidator : AbstractValidator<GetTenantQuery>
{
    public GetTenantQueryValidator() => RuleFor(x => x.Id).NotEmpty();
}

public sealed class GetTenantQueryHandler : IRequestHandler<GetTenantQuery, Result<TenantResponse>>
{
    private readonly MediWayDbContext _db;

    public GetTenantQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<TenantResponse>> Handle(GetTenantQuery request, CancellationToken cancellationToken)
    {
        var tenant = await _db.Set<Tenant>().AsNoTracking()
            .FirstOrDefaultAsync(t => t.Id == request.Id, cancellationToken);

        return tenant is null
            ? Result.Failure<TenantResponse>("not_found", $"Tenant '{request.Id}' was not found.")
            : Result.Success(tenant.ToResponse());
    }
}

public sealed record ListTenantsQuery : PagedQuery, IRequest<Result<PagedResult<TenantResponse>>>;

public sealed class ListTenantsQueryHandler : IRequestHandler<ListTenantsQuery, Result<PagedResult<TenantResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListTenantsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PagedResult<TenantResponse>>> Handle(ListTenantsQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<Tenant>().AsNoTracking();

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderBy(t => t.Name)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = entities.Select(t => t.ToResponse()).ToList();

        return Result.Success(new PagedResult<TenantResponse>(items, request.Page, request.PageSize, totalCount));
    }
}
