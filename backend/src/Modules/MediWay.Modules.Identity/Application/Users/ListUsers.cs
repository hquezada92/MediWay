using MediWay.Infrastructure.Identity;
using MediWay.Infrastructure.Persistence;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.MultiTenancy;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Identity.Application.Users;

public sealed record ListUsersQuery : PagedQuery, IRequest<Result<PagedResult<UserResponse>>>;

/// <summary>
/// Lists users. Tenant admins see only their own tenant's users; app admins see all
/// (users are not covered by the automatic tenant query filter — filtered explicitly here).
/// </summary>
public sealed class ListUsersQueryHandler : IRequestHandler<ListUsersQuery, Result<PagedResult<UserResponse>>>
{
    private readonly MediWayDbContext _db;
    private readonly ITenantContext _tenantContext;

    public ListUsersQueryHandler(MediWayDbContext db, ITenantContext tenantContext)
    {
        _db = db;
        _tenantContext = tenantContext;
    }

    public async Task<Result<PagedResult<UserResponse>>> Handle(ListUsersQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<ApplicationUser>().AsNoTracking().AsQueryable();

        if (!_tenantContext.IgnoreTenantFilter)
        {
            var tenantId = _tenantContext.TenantId;
            query = query.Where(u => u.TenantId == tenantId);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var users = await query
            .OrderBy(u => u.Email)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var userIds = users.Select(u => u.Id).ToList();

        var rolesByUser = userIds.Count == 0
            ? new Dictionary<Guid, List<string>>()
            : (await (
                from ur in _db.Set<IdentityUserRole<Guid>>()
                join r in _db.Set<ApplicationRole>() on ur.RoleId equals r.Id
                where userIds.Contains(ur.UserId)
                select new { ur.UserId, Role = r.Name! })
                .ToListAsync(cancellationToken))
                .GroupBy(x => x.UserId)
                .ToDictionary(g => g.Key, g => g.Select(x => x.Role).ToList());

        var items = users.Select(u => new UserResponse(
            u.Id,
            u.Email!,
            u.DisplayName,
            u.TenantId,
            rolesByUser.TryGetValue(u.Id, out var roles) ? roles : [],
            u.IsActive)).ToList();

        return Result.Success(new PagedResult<UserResponse>(items, request.Page, request.PageSize, totalCount));
    }
}
