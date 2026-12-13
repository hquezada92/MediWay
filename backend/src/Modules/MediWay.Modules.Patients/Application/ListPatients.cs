using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Patients.Domain;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Patients.Application;

/// <summary>
/// Paged patient search within the caller's tenant. Tenant scoping is enforced automatically by the
/// EF global query filter (Patient is ITenantEntity) AND by PostgreSQL RLS. Search matches on
/// name only — encrypted PII (email/phone/national id) is not searchable by design.
/// </summary>
public sealed record ListPatientsQuery : PagedQuery, IRequest<Result<PagedResult<PatientResponse>>>
{
    public string? SearchTerm { get; init; }

    /// <summary>"name" (default) or "created".</summary>
    public string SortBy { get; init; } = "name";

    public bool Descending { get; init; }
}

public sealed class ListPatientsQueryHandler : IRequestHandler<ListPatientsQuery, Result<PagedResult<PatientResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListPatientsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PagedResult<PatientResponse>>> Handle(ListPatientsQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<Patient>().AsNoTracking().AsQueryable();

        if (!string.IsNullOrWhiteSpace(request.SearchTerm))
        {
            var term = request.SearchTerm.Trim();
            query = query.Where(p => p.FirstName.Contains(term) || p.LastName.Contains(term));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var ordered = request.SortBy.ToLowerInvariant() switch
        {
            "created" => request.Descending
                ? query.OrderByDescending(p => p.CreatedAt)
                : query.OrderBy(p => p.CreatedAt),
            _ => request.Descending
                ? query.OrderByDescending(p => p.LastName).ThenByDescending(p => p.FirstName)
                : query.OrderBy(p => p.LastName).ThenBy(p => p.FirstName),
        };

        var entities = await ordered
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = entities.Select(p => p.ToResponse()).ToList();

        return Result.Success(new PagedResult<PatientResponse>(items, request.Page, request.PageSize, totalCount));
    }
}
