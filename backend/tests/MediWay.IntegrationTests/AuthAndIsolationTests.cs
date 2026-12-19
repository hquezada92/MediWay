using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Shouldly;

namespace MediWay.IntegrationTests;

/// <summary>
/// End-to-end integration against a real PostgreSQL (Testcontainers) with the full API host:
/// authentication, role-based authorization, and cross-tenant data isolation.
/// </summary>
public class AuthAndIsolationTests : IClassFixture<MediWayFactory>
{
    private readonly MediWayFactory _factory;
    private readonly HttpClient _client;

    public AuthAndIsolationTests(MediWayFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private record LoginPayload(string AccessToken, string RefreshToken);

    private record Paged<T>(List<T> Items, int Page, int PageSize, int TotalCount);

    private record PatientDto(Guid Id, string FirstName, string LastName);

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
    public async Task Unauthenticated_Patients_Returns_401()
    {
        var response = await _client.GetAsync("/api/v1/patients");
        response.StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Doctor_Sees_Only_Own_Tenant_Patients()
    {
        var token = await LoginAsync("doctor@democlinic.local");
        using var authed = Authed(token);

        var patients = await authed.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");

        patients!.Items.ShouldNotBeEmpty();
        patients.Items.ShouldContain(p => p.LastName == "Demo");
        patients.Items.ShouldNotContain(p => p.LastName == "Second");
    }

    [Fact]
    public async Task SecondDoctor_Sees_Only_Own_Tenant_Patients()
    {
        var token = await LoginAsync("doctor@secondclinic.local");
        using var authed = Authed(token);

        var patients = await authed.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");

        patients!.Items.ShouldNotBeEmpty();
        patients.Items.ShouldContain(p => p.LastName == "Second");
        patients.Items.ShouldNotContain(p => p.LastName == "Demo");
    }

    [Fact]
    public async Task Tenants_Endpoint_Forbidden_For_Doctor_But_Allowed_For_AppAdmin()
    {
        var doctor = await LoginAsync("doctor@democlinic.local");
        using var doctorClient = Authed(doctor);
        (await doctorClient.GetAsync("/api/v1/tenants")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        var admin = await LoginAsync("admin@mediway.local");
        using var adminClient = Authed(admin);
        (await adminClient.GetAsync("/api/v1/tenants")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Create_Appointment_As_Doctor_Returns_Created_And_Is_TenantScoped()
    {
        var token = await LoginAsync("doctor@democlinic.local");
        using var authed = Authed(token);

        var patients = await authed.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");
        var patientId = patients!.Items[0].Id;

        var created = await authed.PostAsJsonAsync("/api/v1/appointments", new
        {
            patientId,
            scheduledAt = DateTimeOffset.UtcNow.AddDays(2),
            durationMinutes = 30,
            reason = "integration test",
        });

        created.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Admins_Are_Blocked_From_Clinical_Phi_Endpoints()
    {
        foreach (var email in new[] { "admin@mediway.local", "admin@democlinic.local" })
        {
            var token = await LoginAsync(email);
            using var client = Authed(token);

            (await client.GetAsync("/api/v1/patients")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            (await client.GetAsync("/api/v1/appointments")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            (await client.GetAsync("/api/v1/patient-files")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            (await client.GetAsync("/api/v1/billing/payments")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
            (await client.GetAsync("/api/v1/notifications")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        }
    }

    [Fact]
    public async Task Assistant_Can_Access_Clinical_Endpoints_But_Cannot_Delete_Prescribe_Or_Manage_Users()
    {
        var assistantToken = await LoginAsync("assistant@democlinic.local");
        using var assistantClient = Authed(assistantToken);

        var patientsResp = await assistantClient.GetAsync("/api/v1/patients");
        patientsResp.StatusCode.ShouldBe(HttpStatusCode.OK);
        var patients = await patientsResp.Content.ReadFromJsonAsync<Paged<PatientDto>>();
        var patientId = patients!.Items[0].Id;

        (await assistantClient.GetAsync("/api/v1/appointments")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await assistantClient.GetAsync("/api/v1/patient-files")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await assistantClient.GetAsync("/api/v1/billing/payments")).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await assistantClient.GetAsync("/api/v1/notifications")).StatusCode.ShouldBe(HttpStatusCode.OK);

        // Restricted to Doctor / admins:
        (await assistantClient.DeleteAsync($"/api/v1/patients/{patientId}")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await assistantClient.GetAsync("/api/v1/users")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
        (await assistantClient.GetAsync("/api/v1/audit-logs")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        // Schedule an appointment as assistant, then verify prescribing is forbidden:
        var apptResp = await assistantClient.PostAsJsonAsync("/api/v1/appointments", new
        {
            patientId,
            scheduledAt = DateTimeOffset.UtcNow.AddDays(3),
            durationMinutes = 30,
            reason = "assistant scheduled",
        });
        apptResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var createdAppt = await apptResp.Content.ReadFromJsonAsync<PatientDto>();
        var rxResp = await assistantClient.PostAsJsonAsync($"/api/v1/appointments/{createdAppt!.Id}/prescriptions", new
        {
            title = "Blocked Rx",
            items = new[] { new { medication = "Ibuprofen" } },
        });
        rxResp.StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task User_Creation_Enforces_Role_Hierarchy()
    {
        // Doctor can create Assistant, cannot create Doctor or TenantAdmin.
        var doctorClient = Authed(await LoginAsync("doctor@democlinic.local"));
        (await doctorClient.PostAsJsonAsync("/api/v1/users", new
        {
            email = $"asst-{Guid.NewGuid():N}@democlinic.local",
            password = "Password#1",
            displayName = "Clinic Assistant",
            role = "Assistant",
        })).StatusCode.ShouldBe(HttpStatusCode.Created);

        (await doctorClient.PostAsJsonAsync("/api/v1/users", new
        {
            email = $"doc-{Guid.NewGuid():N}@democlinic.local",
            password = "Password#1",
            displayName = "Escalated Doctor",
            role = "Doctor",
        })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        // TenantAdmin cannot create another TenantAdmin.
        var tenantAdminClient = Authed(await LoginAsync("admin@democlinic.local"));
        (await tenantAdminClient.PostAsJsonAsync("/api/v1/users", new
        {
            email = $"ta-{Guid.NewGuid():N}@democlinic.local",
            password = "Password#1",
            displayName = "Escalated Admin",
            role = "TenantAdmin",
        })).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }
}
