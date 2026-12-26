using MediWay.Api.ReadModels;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Api.Endpoints;

/// <summary>Appointment history read-model endpoints (clinical staff: Doctor &amp; Assistant).</summary>
public static class HistoryEndpoints
{
    public static IEndpointRouteBuilder MapHistoryEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1")
            .RequireAuthorization(MediWayPolicies.ClinicalStaff)
            .WithTags("History");

        group.MapGet("/patients/{patientId:guid}/history",
            async (Guid patientId, int? page, int? pageSize, AppointmentHistoryService svc, CancellationToken ct) =>
                Results.Ok(await svc.GetPatientHistoryAsync(patientId, page ?? 1, pageSize ?? 20, ct)))
        .WithName("GetPatientAppointmentHistory")
        .WithSummary("Navigate a patient's appointment history (paged, with tests + document previews)");

        group.MapGet("/patients/{patientId:guid}/history/files",
            async (Guid patientId, AppointmentHistoryService svc, CancellationToken ct) =>
                Results.Ok(await svc.GetPatientFilesAsync(patientId, ct)))
        .WithName("GetPatientHistoryFiles")
        .WithSummary("Get all patient files and their documents for the patient history view");

        group.MapGet("/appointments/{id:guid}/history-detail",
            async (Guid id, AppointmentHistoryService svc, CancellationToken ct) =>
            {
                var detail = await svc.GetDetailAsync(id, ct);
                return detail is null ? Results.NotFound() : Results.Ok(detail);
            })
        .WithName("GetAppointmentHistoryDetail")
        .WithSummary("Full appointment detail: tests, linked documents, prescriptions (+ notifications in Phase 6)");

        return app;
    }
}
