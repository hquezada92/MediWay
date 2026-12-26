using MediWay.Modules.Appointments.Application;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Appointments.Endpoints;

/// <summary>Appointment scheduling, lifecycle, prescriptions. Tenant-scoped; clinical staff (prescriptions are Doctor only).</summary>
public static class AppointmentEndpoints
{
    public static IEndpointRouteBuilder MapAppointmentEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/appointments")
            .RequireAuthorization(MediWayPolicies.ClinicalStaff)
            .WithTags("Appointments");

        group.MapPost("/", async (CreateAppointmentRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new CreateAppointmentCommand(request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/appointments/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("CreateAppointment")
        .WithSummary("Schedule an appointment (optionally with required tests)");

        group.MapGet("/", async (
            Guid? patientId, Guid? doctorId, DateTimeOffset? from, DateTimeOffset? to,
            int? page, int? pageSize, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListAppointmentsQuery(patientId, doctorId, from, to)
            {
                Page = page ?? 1,
                PageSize = pageSize ?? 20,
            }, ct)).ToHttp())
        .WithName("ListAppointments")
        .WithSummary("List appointments (filter by patient/doctor/date range)");

        group.MapGet("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new GetAppointmentQuery(id), ct)).ToHttp())
        .WithName("GetAppointment")
        .WithSummary("Get an appointment with its required tests");

        group.MapPut("/{id:guid}/reschedule", async (Guid id, RescheduleAppointmentRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new RescheduleAppointmentCommand(id, request), ct)).ToHttp())
        .WithName("RescheduleAppointment")
        .WithSummary("Reschedule a scheduled appointment");

        group.MapPut("/{id:guid}/cancel", async (Guid id, CancelAppointmentRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new CancelAppointmentCommand(id, request), ct)).ToHttp())
        .WithName("CancelAppointment")
        .WithSummary("Cancel a scheduled appointment");

        group.MapPut("/{id:guid}/complete", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new CompleteAppointmentCommand(id), ct)).ToHttp())
        .WithName("CompleteAppointment")
        .WithSummary("Mark a scheduled appointment completed");

        group.MapPut("/{id:guid}/notes", async (Guid id, UpdateAppointmentNotesRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new UpdateAppointmentNotesCommand(id, request), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.DoctorOnly)
        .WithName("UpdateAppointmentNotes")
        .WithSummary("Create or update clinical visit notes for an appointment (Doctor only)");

        group.MapPost("/{id:guid}/tests", async (Guid id, AppointmentTestRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new AddAppointmentTestCommand(id, request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/appointments/{id}/tests/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("AddAppointmentTest")
        .WithSummary("Add a required test to an appointment");

        group.MapPut("/{id:guid}/tests/{testId:guid}", async (Guid id, Guid testId, UpdateAppointmentTestRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new UpdateAppointmentTestCommand(id, testId, request), ct)).ToHttp())
        .WithName("UpdateAppointmentTest")
        .WithSummary("Update a required test (name, notes, or completion status)");

        group.MapDelete("/{id:guid}/tests/{testId:guid}", async (Guid id, Guid testId, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new DeleteAppointmentTestCommand(id, testId), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.DoctorOnly)
        .WithName("DeleteAppointmentTest")
        .WithSummary("Remove a required test from an appointment (Doctor only)");

        group.MapPost("/{id:guid}/prescriptions", async (Guid id, AddPrescriptionRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new AddPrescriptionCommand(id, request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/appointments/{id}/prescriptions/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .RequireAuthorization(MediWayPolicies.DoctorOnly)
        .WithName("AddPrescription")
        .WithSummary("Generate a prescription attached to the appointment (Doctor only)");

        group.MapGet("/{id:guid}/prescriptions", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListPrescriptionsQuery(id), ct)).ToHttp())
        .WithName("ListPrescriptions")
        .WithSummary("List prescriptions for an appointment");

        group.MapPost("/{id:guid}/next", async (Guid id, ScheduleNextAppointmentRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new ScheduleNextAppointmentCommand(id, request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/appointments/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("ScheduleNextAppointment")
        .WithSummary("Schedule a follow-up appointment chained to this one");

        return app;
    }
}
