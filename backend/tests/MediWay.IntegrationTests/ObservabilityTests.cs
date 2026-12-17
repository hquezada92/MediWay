using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using MediWay.Api.Diagnostics;
using MediWay.SharedKernel.Diagnostics;
using Shouldly;

namespace MediWay.IntegrationTests;

/// <summary>
/// End-to-end observability checks:
/// - Correlation ID generation, safe echo, sanitization, and propagation into audit_logs
/// - Structured JSON /health (liveness) and /ready (readiness with DB check) responses
/// - Live OpenTelemetry / ActivitySource spans for CQRS + Npgsql + tenant tags
/// </summary>
public class ObservabilityTests : IClassFixture<MediWayFactory>
{
    private readonly MediWayFactory _factory;
    private readonly HttpClient _client;

    public ObservabilityTests(MediWayFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private record LoginPayload(string AccessToken, string RefreshToken);

    private record Paged<T>(List<T> Items, int Page, int PageSize, int TotalCount);

    private record PatientDto(Guid Id, string FirstName, string LastName);

    private record AuditLogDto(Guid Id, string Action, string? EntityId, string? CorrelationId);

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
    public void CorrelationId_Sanitizer_Accepts_Safe_Tokens_And_Rejects_Injection()
    {
        CorrelationIdMiddleware.Sanitize("req-1234_abc.01").ShouldBe("req-1234_abc.01");
        CorrelationIdMiddleware.Sanitize("  valid-id  ").ShouldBe("valid-id");

        CorrelationIdMiddleware.Sanitize(null).ShouldBeNull();
        CorrelationIdMiddleware.Sanitize("   ").ShouldBeNull();
        CorrelationIdMiddleware.Sanitize("bad value with spaces").ShouldBeNull();
        CorrelationIdMiddleware.Sanitize("bad\r\ninjected").ShouldBeNull();
        CorrelationIdMiddleware.Sanitize(new string('a', 65)).ShouldBeNull();
    }

    [Fact]
    public async Task CorrelationId_Header_Is_Generated_Echoed_And_Sanitized()
    {
        // Generated when absent
        var generatedResp = await _client.GetAsync("/health");
        generatedResp.StatusCode.ShouldBe(HttpStatusCode.OK);
        generatedResp.Headers.TryGetValues(CorrelationIdMiddleware.HeaderName, out var generated).ShouldBeTrue();
        generated!.First().ShouldNotBeNullOrWhiteSpace();

        // Echoed verbatim when valid
        using var validReq = new HttpRequestMessage(HttpMethod.Get, "/health");
        validReq.Headers.Add(CorrelationIdMiddleware.HeaderName, "trace-check-9001");
        var validResp = await _client.SendAsync(validReq);
        validResp.Headers.GetValues(CorrelationIdMiddleware.HeaderName).First().ShouldBe("trace-check-9001");

        // Replaced when invalid (log-injection protection)
        using var badReq = new HttpRequestMessage(HttpMethod.Get, "/health");
        badReq.Headers.TryAddWithoutValidation(CorrelationIdMiddleware.HeaderName, "bad id with spaces!");
        var badResp = await _client.SendAsync(badReq);
        var returnedId = badResp.Headers.GetValues(CorrelationIdMiddleware.HeaderName).First();
        returnedId.ShouldNotBe("bad id with spaces!");
        returnedId.ShouldNotBeNullOrWhiteSpace();
    }

    [Fact]
    public async Task Health_And_Readiness_Return_Structured_Json()
    {
        var healthResp = await _client.GetAsync("/health");
        healthResp.StatusCode.ShouldBe(HttpStatusCode.OK);
        healthResp.Content.Headers.ContentType!.MediaType.ShouldBe("application/json");
        using (var healthJson = JsonDocument.Parse(await healthResp.Content.ReadAsStringAsync()))
        {
            healthJson.RootElement.GetProperty("status").GetString().ShouldBe("Healthy");
            healthJson.RootElement.GetProperty("checks").EnumerateObject().ShouldBeEmpty();
        }

        var readyResp = await _client.GetAsync("/ready");
        readyResp.StatusCode.ShouldBe(HttpStatusCode.OK);
        readyResp.Content.Headers.ContentType!.MediaType.ShouldBe("application/json");
        using (var readyJson = JsonDocument.Parse(await readyResp.Content.ReadAsStringAsync()))
        {
            readyJson.RootElement.GetProperty("status").GetString().ShouldBe("Healthy");
            var dbCheck = readyJson.RootElement.GetProperty("checks").GetProperty("database");
            dbCheck.GetProperty("status").GetString().ShouldBe("Healthy");
            dbCheck.GetProperty("description").GetString().ShouldBe("Database is reachable.");
        }
    }

    [Fact]
    public async Task CorrelationId_Propagates_To_AuditLogs_And_Traces_Capture_Cqrs_And_Npgsql()
    {
        const string correlationId = "obs-e2e-corr-7742";
        var activities = new ConcurrentBag<Activity>();

        using var listener = new ActivityListener
        {
            ShouldListenTo = source =>
                source.Name is MediWayTelemetry.ActivitySourceName or "Npgsql" or "Microsoft.AspNetCore",
            Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
            ActivityStopped = a => activities.Add(a),
        };
        ActivitySource.AddActivityListener(listener);

        var doctorToken = await LoginAsync("doctor@democlinic.local");
        using var doctor = Authed(doctorToken);

        using var createReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/patients")
        {
            Content = JsonContent.Create(new
            {
                firstName = "Elena",
                lastName = "Traced",
            }),
        };
        createReq.Headers.Add(CorrelationIdMiddleware.HeaderName, correlationId);

        var createResp = await doctor.SendAsync(createReq);
        createResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        createResp.Headers.GetValues(CorrelationIdMiddleware.HeaderName).First().ShouldBe(correlationId);
        var created = (await createResp.Content.ReadFromJsonAsync<PatientDto>())!;

        // Verify correlation ID landed on the audit log row
        var tenantAdminToken = await LoginAsync("admin@democlinic.local");
        using var tenantAdmin = Authed(tenantAdminToken);
        var logs = await tenantAdmin.GetFromJsonAsync<Paged<AuditLogDto>>(
            $"/api/v1/audit-logs?entityType=Patient&entityId={created.Id}");
        logs!.Items.ShouldContain(x => x.Action == "Patient.Created" && x.CorrelationId == correlationId);

        // Verify OpenTelemetry / ActivitySource spans captured CQRS + Npgsql + tenant/correlation tags
        activities.ShouldContain(a =>
            a.Source.Name == MediWayTelemetry.ActivitySourceName
            && a.DisplayName == "CQRS CreatePatientCommand"
            && Equals(a.GetTagItem("cqrs.outcome"), "success"));

        activities.ShouldContain(a => a.Source.Name == "Npgsql");

        var taggedHttpSpan = activities.FirstOrDefault(a =>
            Equals(a.GetTagItem("mediway.correlation_id"), correlationId)
            && a.GetTagItem("mediway.tenant_id") is string tid
            && Guid.TryParse(tid, out _));
        taggedHttpSpan.ShouldNotBeNull();
    }
}
