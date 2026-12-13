using MediWay.Modules.Patients.Application;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Patients.Endpoints;

/// <summary>Patient endpoints (doctor and above). Full CRUD lands in Phase 2; this read slice
/// establishes the tenant-scoped pattern.</summary>
public static class PatientEndpoints
{
    public static IEndpointRouteBuilder MapPatientEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/patients")
            .RequireAuthorization(MediWayPolicies.DoctorOrAbove)
            .WithTags("Patients");

        group.MapGet("/", async (int? page, int? pageSize, ISender sender, CancellationToken ct) =>
        {
            var query = new ListPatientsQuery { Page = page ?? 1, PageSize = pageSize ?? 20 };
            return (await sender.SendAsync(query, ct)).ToHttp();
        })
        .WithName("ListPatients")
        .WithSummary("List patients in the caller's tenant (doctor+)");

        return app;
    }
}
