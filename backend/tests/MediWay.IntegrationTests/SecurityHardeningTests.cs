using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Shouldly;

namespace MediWay.IntegrationTests;

/// <summary>
/// Security hardening: baseline response headers, /health (liveness) vs /ready (readiness with
/// the database check), and the tightened password policy (non-alphanumeric required).
/// </summary>
public class SecurityHardeningTests : IClassFixture<MediWayFactory>
{
    private readonly MediWayFactory _factory;
    private readonly HttpClient _client;

    public SecurityHardeningTests(MediWayFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task Health_Liveness_Returns_Ok_With_Security_Headers()
    {
        var response = await _client.GetAsync("/health");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Headers.GetValues("X-Content-Type-Options").ShouldContain("nosniff");
        response.Headers.GetValues("X-Frame-Options").ShouldContain("DENY");
        response.Headers.GetValues("Referrer-Policy").ShouldContain("strict-origin-when-cross-origin");
    }

    [Fact]
    public async Task Readiness_Includes_Database_Check()
    {
        var response = await _client.GetAsync("/ready");

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Create_User_With_Weak_Password_Is_Rejected()
    {
        var token = await LoginAsync("admin@mediway.local");
        using var authed = Authed(token);

        var response = await authed.PostAsJsonAsync("/api/v1/users", new
        {
            email = "weak@example.com",
            password = "Password1", // no non-alphanumeric
            displayName = "Weak",
            role = "Doctor",
        });

        response.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Create_User_With_Strong_Password_Creates_User()
    {
        var token = await LoginAsync("admin@democlinic.local");
        using var authed = Authed(token);

        var response = await authed.PostAsJsonAsync("/api/v1/users", new
        {
            email = "strong@example.com",
            password = "Password#1",
            displayName = "Strong",
            role = "Doctor",
        });

        response.StatusCode.ShouldBe(HttpStatusCode.Created);
    }

    private record LoginPayload(string AccessToken, string RefreshToken);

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
}
