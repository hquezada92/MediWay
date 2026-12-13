using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Patients.Domain;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Patients.Application;

public sealed record PatientResponse(
    Guid Id,
    string FirstName,
    string LastName,
    string? Email,
    string? Phone,
    DateOnly? DateOfBirth,
    Guid TenantId);

internal static class PatientMappings
{
    public static PatientResponse ToResponse(this Patient p) => new(
        p.Id, p.FirstName, p.LastName, p.Email, p.Phone, p.DateOfBirth, p.TenantId);
}

/// <summary>
/// Lists patients. Tenant scoping is enforced automatically by the EF global query filter
/// (Patient is ITenantEntity) AND by PostgreSQL RLS — the handler never sees other tenants' rows.
/// </summary>
public sealed record ListPatientsQuery : PagedQuery, IRequest<Result<PagedResult<PatientResponse>>>;

public sealed class ListPatientsQueryHandler : IRequestHandler<ListPatientsQuery, Result<PagedResult<PatientResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListPatientsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PagedResult<PatientResponse>>> Handle(ListPatientsQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<Patient>().AsNoTracking();

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderBy(p => p.LastName).ThenBy(p => p.FirstName)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = entities.Select(p => p.ToResponse()).ToList();

        return Result.Success(new PagedResult<PatientResponse>(items, request.Page, request.PageSize, totalCount));
    }
}
