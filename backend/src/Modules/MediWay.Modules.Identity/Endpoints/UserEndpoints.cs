using MediWay.Modules.Identity.Application.Users;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Identity.Endpoints;

/// <summary>User management endpoints (role-hierarchy enforced: AppAdmin, TenantAdmin, Doctor).</summary>
public static class UserEndpoints
{
    public static IEndpointRouteBuilder MapUserEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/users")
            .RequireAuthorization(MediWayPolicies.UserManagement)
            .WithTags("Users");

        group.MapPost("/", async (CreateUserRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new CreateUserCommand(request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/users/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("CreateUser")
        .WithSummary("Create a doctor/assistant/tenant-admin account (admin)");

        group.MapGet("/", async (int? page, int? pageSize, ISender sender, CancellationToken ct) =>
        {
            var query = new ListUsersQuery { Page = page ?? 1, PageSize = pageSize ?? 20 };
            return (await sender.SendAsync(query, ct)).ToHttp();
        })
        .WithName("ListUsers")
        .WithSummary("List users in scope (admin)");

        return app;
    }
}
