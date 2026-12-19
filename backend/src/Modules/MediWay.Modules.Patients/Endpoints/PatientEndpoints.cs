using MediWay.Modules.Patients.Application;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Patients.Endpoints;

/// <summary>Patient CRUD + search. Tenant-scoped; clinical staff (Doctor &amp; Assistant); delete is Doctor only.</summary>
public static class PatientEndpoints
{
    public static IEndpointRouteBuilder MapPatientEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/patients")
            .RequireAuthorization(MediWayPolicies.ClinicalStaff)
            .WithTags("Patients");

        group.MapPost("/", async (CreatePatientRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new CreatePatientCommand(request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/patients/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("CreatePatient")
        .WithSummary("Create a patient in the caller's tenant");

        group.MapGet("/", async (
            int? page, int? pageSize, string? search, string? sortBy, bool? desc,
            ISender sender, CancellationToken ct) =>
        {
            var query = new ListPatientsQuery
            {
                Page = page ?? 1,
                PageSize = pageSize ?? 20,
                SearchTerm = search,
                SortBy = sortBy ?? "name",
                Descending = desc ?? false,
            };
            return (await sender.SendAsync(query, ct)).ToHttp();
        })
        .WithName("ListPatients")
        .WithSummary("Search/list patients in the caller's tenant (paged, name search, sortable)");

        group.MapGet("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new GetPatientQuery(id), ct)).ToHttp())
        .WithName("GetPatient")
        .WithSummary("Get a patient by id");

        group.MapPut("/{id:guid}", async (Guid id, UpdatePatientRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new UpdatePatientCommand(id, request), ct)).ToHttp())
        .WithName("UpdatePatient")
        .WithSummary("Update a patient");

        group.MapDelete("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new DeletePatientCommand(id), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.DoctorOnly)
        .WithName("DeletePatient")
        .WithSummary("Logically delete a patient (Doctor only)");

        return app;
    }
}
