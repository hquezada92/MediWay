using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using Npgsql;
using Shouldly;

namespace MediWay.IntegrationTests;

/// <summary>
/// End-to-end verification of doctor clinical workflows on an appointment and patient history:
/// - Clinical visit notes (Doctor-only write, encrypted at rest, returned in detail + history)
/// - Adding, completing, and deleting required tests on an existing appointment
/// - Uploading appointment-linked documents and inspecting all patient files in history
/// - Cross-tenant isolation on patient history files
/// </summary>
public class AppointmentClinicalWorkflowTests : IClassFixture<MediWayFactory>
{
    private readonly MediWayFactory _factory;
    private readonly HttpClient _client;

    public AppointmentClinicalWorkflowTests(MediWayFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private record LoginPayload(string AccessToken, string RefreshToken);

    private record Paged<T>(List<T> Items, int Page, int PageSize, int TotalCount);

    private record PatientDto(Guid Id, string FirstName, string LastName);

    private record AppointmentTestDto(Guid Id, string TestName, string? Notes, bool IsCompleted);

    private record AppointmentDto(Guid Id, Guid PatientId, string? Notes, List<AppointmentTestDto> Tests);

    private record PatientFileDto(Guid Id, Guid PatientId, string Title);

    private record DocumentDto(Guid Id, Guid PatientFileId, string FileName, Guid? AppointmentId, Guid? AppointmentTestId);

    private record ClinicTestDto(Guid Id, string Name, string? Category, string? DefaultNotes, bool IsActive);

    private record HistoryTestDto(Guid Id, string TestName, string? Notes, bool IsCompleted);

    private record HistoryDocDto(Guid Id, Guid PatientFileId, string FileName, Guid? AppointmentId, Guid? AppointmentTestId);

    private record HistoryItemDto(Guid AppointmentId, string? Notes, List<HistoryTestDto> Tests, List<HistoryDocDto> Documents);

    private record HistoryDetailDto(HistoryItemDto Appointment);

    private record HistoryPatientFileDto(Guid Id, string Title, List<HistoryDocDto> Documents);

    private async Task<string> LoginAsync(string email)
    {
        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new { email, password = "MediWay#Dev1" });
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var payload = (await response.Content.ReadFromJsonAsync<LoginPayload>())!;
        return payload.AccessToken;
    }

    private HttpClient Authed(string token)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static MultipartFormDataContent MakePdfForm(string fileName)
    {
        var pdfBytes = Encoding.ASCII.GetBytes("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");
        var form = new MultipartFormDataContent();
        var content = new ByteArrayContent(pdfBytes);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(content, "file", fileName);
        return form;
    }

    [Fact]
    public async Task Doctor_Workflow_Notes_Tests_AppointmentDocuments_And_HistoryFiles()
    {
        var doctorToken = await LoginAsync("doctor@democlinic.local");
        var assistantToken = await LoginAsync("assistant@democlinic.local");
        var secondDoctorToken = await LoginAsync("doctor@secondclinic.local");

        using var doctor = Authed(doctorToken);
        using var assistant = Authed(assistantToken);
        using var secondDoctor = Authed(secondDoctorToken);

        var patients = await doctor.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");
        var patientId = patients!.Items[0].Id;

        // 1. Create appointment
        var createResp = await doctor.PostAsJsonAsync("/api/v1/appointments", new
        {
            patientId,
            scheduledAt = DateTimeOffset.UtcNow.AddDays(4),
            durationMinutes = 30,
            reason = "Clinical follow-up",
        });
        createResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var appt = (await createResp.Content.ReadFromJsonAsync<AppointmentDto>())!;

        // 2. Assistant cannot write clinical notes; Doctor can.
        var blockedNotes = await assistant.PutAsJsonAsync($"/api/v1/appointments/{appt.Id}/notes", new
        {
            notes = "Should be forbidden",
        });
        blockedNotes.StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        const string clinicalNote = "BP 120/80. Continue current regimen; review CBC next visit.";
        var notesResp = await doctor.PutAsJsonAsync($"/api/v1/appointments/{appt.Id}/notes", new
        {
            notes = clinicalNote,
        });
        notesResp.StatusCode.ShouldBe(HttpStatusCode.OK);
        var updatedAppt = (await notesResp.Content.ReadFromJsonAsync<AppointmentDto>())!;
        updatedAppt.Notes.ShouldBe(clinicalNote);

        // Verify clinical notes are encrypted at rest in PostgreSQL (not stored as plaintext).
        await using (var conn = new NpgsqlConnection(_factory.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand(@"SELECT ""Notes"" FROM appointments WHERE ""Id"" = @id;", conn);
            cmd.Parameters.AddWithValue("id", appt.Id);
            var rawStored = (string?)await cmd.ExecuteScalarAsync();
            rawStored.ShouldNotBeNullOrWhiteSpace();
            rawStored.ShouldNotContain("BP 120/80");
        }

        // 3. Add tests, complete one as assistant, verify delete is Doctor-only
        var addTest1 = await doctor.PostAsJsonAsync($"/api/v1/appointments/{appt.Id}/tests", new
        {
            testName = "Complete Blood Count",
            notes = "Fasting 8h",
        });
        addTest1.StatusCode.ShouldBe(HttpStatusCode.Created);
        var test1 = (await addTest1.Content.ReadFromJsonAsync<AppointmentTestDto>())!;
        test1.IsCompleted.ShouldBeFalse();

        var addTest2 = await doctor.PostAsJsonAsync($"/api/v1/appointments/{appt.Id}/tests", new
        {
            testName = "Temp Test To Remove",
            notes = (string?)null,
        });
        addTest2.StatusCode.ShouldBe(HttpStatusCode.Created);
        var test2 = (await addTest2.Content.ReadFromJsonAsync<AppointmentTestDto>())!;

        var completeTest = await assistant.PutAsJsonAsync($"/api/v1/appointments/{appt.Id}/tests/{test1.Id}", new
        {
            testName = test1.TestName,
            notes = test1.Notes,
            isCompleted = true,
        });
        completeTest.StatusCode.ShouldBe(HttpStatusCode.OK);
        var completedTest = (await completeTest.Content.ReadFromJsonAsync<AppointmentTestDto>())!;
        completedTest.IsCompleted.ShouldBeTrue();

        (await assistant.DeleteAsync($"/api/v1/appointments/{appt.Id}/tests/{test2.Id}"))
            .StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        (await doctor.DeleteAsync($"/api/v1/appointments/{appt.Id}/tests/{test2.Id}"))
            .StatusCode.ShouldBe(HttpStatusCode.OK);

        // 4. Create a patient file and upload both a general document and an appointment-linked document
        var fileResp = await doctor.PostAsJsonAsync("/api/v1/patient-files", new
        {
            patientId,
            title = "Lab Results 2026",
            description = "Annual lab panel",
        });
        fileResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var patientFile = (await fileResp.Content.ReadFromJsonAsync<PatientFileDto>())!;

        using var generalForm = MakePdfForm("baseline-intake.pdf");
        var generalUpload = await doctor.PostAsync($"/api/v1/patient-files/{patientFile.Id}/documents", generalForm);
        generalUpload.StatusCode.ShouldBe(HttpStatusCode.Created);
        var generalDoc = (await generalUpload.Content.ReadFromJsonAsync<DocumentDto>())!;
        generalDoc.AppointmentId.ShouldBeNull();

        using var apptForm = MakePdfForm("cbc-result.pdf");
        var apptUpload = await doctor.PostAsync(
            $"/api/v1/patient-files/{patientFile.Id}/documents?appointmentId={appt.Id}&appointmentTestId={test1.Id}",
            apptForm);
        apptUpload.StatusCode.ShouldBe(HttpStatusCode.Created);
        var apptDoc = (await apptUpload.Content.ReadFromJsonAsync<DocumentDto>())!;
        apptDoc.AppointmentId.ShouldBe(appt.Id);
        apptDoc.AppointmentTestId.ShouldBe(test1.Id);

        // 5. Verify appointment documents endpoint
        var byAppt = await doctor.GetFromJsonAsync<Paged<DocumentDto>>($"/api/v1/documents/by-appointment/{appt.Id}");
        byAppt!.Items.ShouldContain(d => d.Id == apptDoc.Id && d.AppointmentTestId == test1.Id);
        byAppt.Items.ShouldNotContain(d => d.Id == generalDoc.Id);

        // 6. Verify appointment history and history detail include clinical notes, tests, and linked doc
        var history = await doctor.GetFromJsonAsync<Paged<HistoryItemDto>>($"/api/v1/patients/{patientId}/history");
        var historyMatch = history!.Items.FirstOrDefault(h => h.AppointmentId == appt.Id);
        historyMatch.ShouldNotBeNull();
        historyMatch.Notes.ShouldBe(clinicalNote);
        historyMatch.Tests.Count.ShouldBe(1);
        historyMatch.Tests[0].IsCompleted.ShouldBeTrue();
        historyMatch.Tests[0].Notes.ShouldBe("Fasting 8h");
        historyMatch.Documents.ShouldContain(d => d.Id == apptDoc.Id && d.AppointmentTestId == test1.Id);

        var detail = await doctor.GetFromJsonAsync<HistoryDetailDto>($"/api/v1/appointments/{appt.Id}/history-detail");
        detail!.Appointment.Notes.ShouldBe(clinicalNote);
        detail.Appointment.Documents.ShouldContain(d => d.Id == apptDoc.Id && d.AppointmentTestId == test1.Id);

        // 7. Verify patient history files endpoint returns all patient files & both documents
        var historyFiles = await doctor.GetFromJsonAsync<List<HistoryPatientFileDto>>(
            $"/api/v1/patients/{patientId}/history/files");
        historyFiles.ShouldNotBeNull();
        var matchingFile = historyFiles.FirstOrDefault(f => f.Id == patientFile.Id);
        matchingFile.ShouldNotBeNull();
        matchingFile.Documents.ShouldContain(d => d.Id == generalDoc.Id && d.AppointmentId == null);
        matchingFile.Documents.ShouldContain(d => d.Id == apptDoc.Id && d.AppointmentId == appt.Id && d.AppointmentTestId == test1.Id);

        // 8. Cross-tenant isolation: Second Clinic doctor sees zero files for Demo Clinic's patient
        var crossTenantFiles = await secondDoctor.GetFromJsonAsync<List<HistoryPatientFileDto>>(
            $"/api/v1/patients/{patientId}/history/files");
        crossTenantFiles.ShouldNotBeNull();
        crossTenantFiles.ShouldBeEmpty();
    }

    [Fact]
    public async Task ClinicTests_Catalog_Is_TenantScoped_And_RoleEnforced()
    {
        using var doctor = Authed(await LoginAsync("doctor@democlinic.local"));
        using var assistant = Authed(await LoginAsync("assistant@democlinic.local"));
        using var tenantAdmin = Authed(await LoginAsync("admin@democlinic.local"));
        using var secondDoctor = Authed(await LoginAsync("doctor@secondclinic.local"));

        // Seeded tests are visible to clinic staff
        var seeded = await assistant.GetFromJsonAsync<List<ClinicTestDto>>("/api/v1/clinic-tests");
        seeded.ShouldNotBeNull();
        seeded.ShouldNotBeEmpty();

        // Assistant cannot create a clinic test
        (await assistant.PostAsJsonAsync("/api/v1/clinic-tests", new
        {
            name = "Blocked Test",
            category = "Laboratory",
            defaultNotes = (string?)null,
        })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        // Doctor creates a clinic-specific test
        var uniqueName = $"Thyroid Panel {Guid.NewGuid():N}";
        var createdResp = await doctor.PostAsJsonAsync("/api/v1/clinic-tests", new
        {
            name = uniqueName,
            category = "Endocrinology",
            defaultNotes = "Morning draw",
        });
        createdResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = (await createdResp.Content.ReadFromJsonAsync<ClinicTestDto>())!;
        created.Name.ShouldBe(uniqueName);
        created.IsActive.ShouldBeTrue();

        // Duplicate name in same tenant returns 409 Conflict
        (await doctor.PostAsJsonAsync("/api/v1/clinic-tests", new
        {
            name = uniqueName.ToUpperInvariant(),
            category = "Endocrinology",
            defaultNotes = (string?)null,
        })).StatusCode.ShouldBe(HttpStatusCode.Conflict);

        // TenantAdmin can update/deactivate the test
        var updateResp = await tenantAdmin.PutAsJsonAsync($"/api/v1/clinic-tests/{created.Id}", new
        {
            name = uniqueName,
            category = "Endocrinology",
            defaultNotes = "Fasting preferred",
            isActive = false,
        });
        updateResp.StatusCode.ShouldBe(HttpStatusCode.OK);

        // Inactive test hidden by default, shown when includeInactive=true
        var activeOnly = await assistant.GetFromJsonAsync<List<ClinicTestDto>>("/api/v1/clinic-tests");
        activeOnly!.ShouldNotContain(t => t.Id == created.Id);

        var withInactive = await tenantAdmin.GetFromJsonAsync<List<ClinicTestDto>>("/api/v1/clinic-tests?includeInactive=true");
        withInactive!.ShouldContain(t => t.Id == created.Id && !t.IsActive);

        // Cross-tenant isolation: Second Clinic never sees Demo Clinic's custom test
        var secondList = await secondDoctor.GetFromJsonAsync<List<ClinicTestDto>>("/api/v1/clinic-tests?includeInactive=true");
        secondList!.ShouldNotContain(t => t.Id == created.Id);

        // Doctor can soft-delete
        (await doctor.DeleteAsync($"/api/v1/clinic-tests/{created.Id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
        var afterDelete = await doctor.GetFromJsonAsync<List<ClinicTestDto>>("/api/v1/clinic-tests?includeInactive=true");
        afterDelete!.ShouldNotContain(t => t.Id == created.Id);
    }
}
