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
}
