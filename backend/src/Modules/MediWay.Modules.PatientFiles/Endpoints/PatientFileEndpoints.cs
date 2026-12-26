using MediWay.Modules.PatientFiles.Application;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.PatientFiles.Endpoints;

/// <summary>Patient file + document endpoints. Tenant-scoped; clinical staff (Doctor &amp; Assistant); delete is Doctor only.</summary>
public static class PatientFileEndpoints
{
    public static IEndpointRouteBuilder MapPatientFileEndpoints(this IEndpointRouteBuilder app)
    {
        var files = app.MapGroup("/api/v1/patient-files")
            .RequireAuthorization(MediWayPolicies.ClinicalStaff)
            .WithTags("Patient Files");

        files.MapPost("/", async (CreatePatientFileRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new CreatePatientFileCommand(request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/patient-files/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("CreatePatientFile")
        .WithSummary("Create a patient file tied to a patient");

        files.MapGet("/", async (Guid? patientId, int? page, int? pageSize, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListPatientFilesQuery(patientId) { Page = page ?? 1, PageSize = pageSize ?? 20 }, ct)).ToHttp())
        .WithName("ListPatientFiles")
        .WithSummary("List patient files (optionally by patient)");

        files.MapGet("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new GetPatientFileQuery(id), ct)).ToHttp())
        .WithName("GetPatientFile")
        .WithSummary("Get a patient file");

        files.MapPut("/{id:guid}", async (Guid id, UpdatePatientFileRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new UpdatePatientFileCommand(id, request), ct)).ToHttp())
        .WithName("UpdatePatientFile")
        .WithSummary("Update a patient file");

        files.MapDelete("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new DeletePatientFileCommand(id), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.DoctorOnly)
        .WithName("DeletePatientFile")
        .WithSummary("Logically delete a patient file (Doctor only)");

        // Documents
        files.MapPost("/{id:guid}/documents", async (
            Guid id, IFormFile file, Guid? appointmentId, Guid? appointmentTestId, ISender sender, CancellationToken ct) =>
        {
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms, ct);

            var command = new UploadDocumentCommand(id, file.FileName, file.ContentType, ms.ToArray(), appointmentId, appointmentTestId);
            var result = await sender.SendAsync(command, ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/documents/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("UploadDocument")
        .WithSummary("Upload a document (pdf/doc/docx/png/jpg) — encrypted at rest; optionally tie to an appointment and/or required test")
        .DisableAntiforgery();

        files.MapGet("/{id:guid}/documents", async (Guid id, int? page, int? pageSize, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListDocumentsQuery(id) { Page = page ?? 1, PageSize = pageSize ?? 20 }, ct)).ToHttp())
        .WithName("ListDocuments")
        .WithSummary("List documents in a patient file");

        var documents = app.MapGroup("/api/v1/documents")
            .RequireAuthorization(MediWayPolicies.ClinicalStaff)
            .WithTags("Documents");

        documents.MapGet("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new GetDocumentQuery(id), ct)).ToHttp())
        .WithName("GetDocument")
        .WithSummary("Get document metadata");

        documents.MapGet("/by-appointment/{appointmentId:guid}", async (Guid appointmentId, int? page, int? pageSize, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListDocumentsByAppointmentQuery(appointmentId) { Page = page ?? 1, PageSize = pageSize ?? 20 }, ct)).ToHttp())
        .WithName("ListDocumentsByAppointment")
        .WithSummary("List documents tied to an appointment");

        documents.MapGet("/{id:guid}/content", async (Guid id, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new DownloadDocumentQuery(id), ct);
            if (!result.IsSuccess)
            {
                return result.ToHttp();
            }

            var content = result.Value!;
            return Results.File(content.Bytes, content.ContentType, content.FileName);
        })
        .WithName("DownloadDocument")
        .WithSummary("Download a document (decrypted server-side for authorized callers)");

        documents.MapDelete("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new DeleteDocumentCommand(id), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.DoctorOnly)
        .WithName("DeleteDocument")
        .WithSummary("Logically delete a document and remove its blob (Doctor only)");

        return app;
    }
}
