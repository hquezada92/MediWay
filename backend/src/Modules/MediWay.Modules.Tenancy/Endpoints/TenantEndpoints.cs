using MediWay.Modules.Tenancy.Application;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Tenancy.Endpoints;

/// <summary>Tenant management endpoints — application-admin only.</summary>
public static class TenantEndpoints
{
    public static IEndpointRouteBuilder MapTenantEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/tenants")
            .RequireAuthorization(MediWayPolicies.AppAdminOnly)
            .WithTags("Tenants");

        group.MapPost("/", async (CreateTenantRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new CreateTenantCommand(request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/tenants/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("CreateTenant")
        .WithSummary("Create a tenant (app admin)");

        group.MapGet("/", async (int? page, int? pageSize, ISender sender, CancellationToken ct) =>
        {
            var query = new ListTenantsQuery { Page = page ?? 1, PageSize = pageSize ?? 20 };
            return (await sender.SendAsync(query, ct)).ToHttp();
        })
        .WithName("ListTenants")
        .WithSummary("List tenants (paged, app admin)");

        group.MapGet("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new GetTenantQuery(id), ct)).ToHttp())
        .WithName("GetTenant")
        .WithSummary("Get a tenant by id (app admin)");

        group.MapPut("/{id:guid}", async (Guid id, UpdateTenantRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new UpdateTenantCommand(id, request), ct)).ToHttp())
        .WithName("UpdateTenant")
        .WithSummary("Update a tenant (app admin)");

        group.MapDelete("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new DeleteTenantCommand(id), ct)).ToHttp())
        .WithName("DeleteTenant")
        .WithSummary("Logically delete a tenant (app admin)");

        return app;
    }
}
