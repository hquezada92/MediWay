using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Npgsql;
using Shouldly;

namespace MediWay.IntegrationTests;

/// <summary>
/// Performance & indexing verification against real PostgreSQL:
/// - All expected performance indexes from AddPerformanceIndexes exist in pg_indexes
/// - Appointment history endpoint safely clamps extreme/negative pagination parameters
/// - Split-query appointment listing returns nested tests cleanly
/// - Notification templates cache invalidates immediately upon update
/// </summary>
public class PerformanceTests : IClassFixture<MediWayFactory>
{
    private static readonly string[] ExpectedIndexes =
    [
        "IX_patients_TenantId_CreatedAt",
        "IX_appointments_TenantId_ScheduledAt",
        "IX_appointments_Status_ScheduledAt",
        "IX_notifications_TenantId_CreatedAt",
        "IX_payments_TenantId_CreatedAt",
        "IX_payments_TenantId_AppointmentId",
        "IX_AspNetUsers_TenantId_Email",
        "IX_refresh_tokens_ExpiresAt",
    ];

    private readonly MediWayFactory _factory;
    private readonly HttpClient _client;

    public PerformanceTests(MediWayFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private record LoginPayload(string AccessToken, string RefreshToken);

    private record Paged<T>(List<T> Items, int Page, int PageSize, int TotalCount);

    private record PatientDto(Guid Id, string FirstName, string LastName);

    private record AppointmentDto(Guid Id, List<AppointmentTestDto> Tests);

    private record AppointmentTestDto(Guid Id, string TestName);

    private record TemplateDto(Guid Id, string Kind, string SubjectTemplate, string BodyTemplate, bool IsActive);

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

    [Fact]
    public async Task All_Performance_Indexes_Exist_In_Postgres()
    {
        await using var conn = new NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();

        await using var cmd = new NpgsqlCommand(
            "SELECT indexname FROM pg_indexes WHERE schemaname = 'public';",
            conn);
        var actual = new HashSet<string>(StringComparer.Ordinal);
        await using var reader = await cmd.ExecuteReaderAsync();
        while (await reader.ReadAsync())
        {
            actual.Add(reader.GetString(0));
        }

        foreach (var expected in ExpectedIndexes)
        {
            actual.ShouldContain(expected, $"Missing performance index '{expected}'.");
        }
    }

    [Fact]
    public async Task History_Endpoint_Clamps_Extreme_Pagination_Safely()
    {
        var doctorToken = await LoginAsync("doctor@democlinic.local");
        using var doctor = Authed(doctorToken);

        var patients = await doctor.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");
        var patientId = patients!.Items[0].Id;

        var resp = await doctor.GetAsync($"/api/v1/patients/{patientId}/history?page=-5&pageSize=99999");
        resp.StatusCode.ShouldBe(HttpStatusCode.OK);

        var history = await resp.Content.ReadFromJsonAsync<Paged<object>>();
        history.ShouldNotBeNull();
        history.Page.ShouldBe(1);
        history.PageSize.ShouldBe(100);
    }

    [Fact]
    public async Task ListAppointments_SplitQuery_Returns_Tests_Without_Duplication()
    {
        var doctorToken = await LoginAsync("doctor@democlinic.local");
        using var doctor = Authed(doctorToken);

        var patients = await doctor.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");
        var patientId = patients!.Items[0].Id;

        var create = await doctor.PostAsJsonAsync("/api/v1/appointments", new
        {
            patientId,
            scheduledAt = DateTimeOffset.UtcNow.AddDays(5),
            durationMinutes = 45,
            reason = "split query test",
            tests = new[]
            {
                new { testName = "CBC", notes = "fasting" },
                new { testName = "Lipid Panel", notes = "fasting" },
            },
        });
        create.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = (await create.Content.ReadFromJsonAsync<AppointmentDto>())!;

        var listed = await doctor.GetFromJsonAsync<Paged<AppointmentDto>>(
            $"/api/v1/appointments?patientId={patientId}&pageSize=50");
        var match = listed!.Items.Where(a => a.Id == created.Id).ToList();
        match.Count.ShouldBe(1);
        match[0].Tests.Count.ShouldBe(2);
    }

    [Fact]
    public async Task Notification_Templates_Cache_Invalidates_On_Update()
    {
        var adminToken = await LoginAsync("admin@mediway.local");
        using var admin = Authed(adminToken);

        // Warm the cache
        var initial = await admin.GetFromJsonAsync<List<TemplateDto>>("/api/v1/notification-templates");
        var target = initial!.First(t => t.Kind == "Payment");
        var updatedSubject = $"Updated payment notice {Guid.NewGuid():N}";

        // Update should invalidate the cached template list immediately
        var updateResp = await admin.PutAsJsonAsync("/api/v1/notification-templates/Payment", new
        {
            subjectTemplate = updatedSubject,
            bodyTemplate = target.BodyTemplate,
            isActive = target.IsActive,
        });
        updateResp.StatusCode.ShouldBe(HttpStatusCode.OK);

        var afterUpdate = await admin.GetFromJsonAsync<List<TemplateDto>>("/api/v1/notification-templates");
        afterUpdate!.First(t => t.Kind == "Payment").SubjectTemplate.ShouldBe(updatedSubject);
    }
}
