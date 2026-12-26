using MediWay.Modules.Appointments.Application;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Appointments.Endpoints;

/// <summary>Per-clinic required-test catalog endpoints. Tenant-scoped; readable by clinic staff, managed by Doctor &amp; TenantAdmin.</summary>
public static class ClinicTestEndpoints
{
    public static IEndpointRouteBuilder MapClinicTestEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/clinic-tests")
            .WithTags("Clinic Tests");

        group.MapGet("/", async (bool? includeInactive, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListClinicTestsQuery(includeInactive ?? false), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.ClinicMember)
        .WithName("ListClinicTests")
        .WithSummary("List configured required tests for the current clinic");

        group.MapPost("/", async (CreateClinicTestRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new CreateClinicTestCommand(request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/clinic-tests/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .RequireAuthorization(MediWayPolicies.ClinicConfiguration)
        .WithName("CreateClinicTest")
        .WithSummary("Add a configured required test to the clinic catalog (Doctor or TenantAdmin)");

        group.MapPut("/{id:guid}", async (Guid id, UpdateClinicTestRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new UpdateClinicTestCommand(id, request), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.ClinicConfiguration)
        .WithName("UpdateClinicTest")
        .WithSummary("Update a configured required test in the clinic catalog (Doctor or TenantAdmin)");

        group.MapDelete("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new DeleteClinicTestCommand(id), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.ClinicConfiguration)
        .WithName("DeleteClinicTest")
        .WithSummary("Soft-delete a configured required test from the clinic catalog (Doctor or TenantAdmin)");

        return app;
    }
}
