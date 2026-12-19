using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using MediWay.Infrastructure.Audit;
using MediWay.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Npgsql;
using Shouldly;

namespace MediWay.IntegrationTests;

/// <summary>
/// End-to-end verification of per-tenant audit logging:
/// - Role gating (TenantAdminOrAbove) on GET /api/v1/audit-logs
/// - Automatic capture of entity creates/updates/soft-deletes with zero plaintext PII
/// - Explicit capture of login succeeded/failed and clinical document downloads
/// - Cross-tenant isolation via EF query filters AND PostgreSQL Row-Level Security (mediway_app)
/// - DB-level append-only immutability (UPDATE revoked from mediway_app)
/// - Opt-in retention pruning via AuditRetentionWorker
/// </summary>
public class AuditLoggingTests : IClassFixture<MediWayFactory>
{
    private readonly MediWayFactory _factory;
    private readonly HttpClient _client;

    public AuditLoggingTests(MediWayFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private record LoginPayload(string AccessToken, string RefreshToken);

    private record Paged<T>(List<T> Items, int Page, int PageSize, int TotalCount);

    private record PatientDto(Guid Id, string FirstName, string LastName);

    private record PatientFileDto(Guid Id, Guid PatientId);

    private record DocumentDto(Guid Id, Guid PatientFileId, string FileName);

    private record AuditLogDto(
        Guid Id,
        Guid? TenantId,
        DateTimeOffset OccurredAt,
        string? ActorUserId,
        string? ActorEmail,
        string Action,
        string EntityType,
        string? EntityId,
        string? ChangedFields,
        string? CorrelationId,
        string? IpAddress,
        string? Details);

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
    public async Task AuditLogs_Endpoint_Requires_TenantAdmin_Or_Above()
    {
        (await _client.GetAsync("/api/v1/audit-logs")).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);

        var doctorToken = await LoginAsync("doctor@democlinic.local");
        using var doctorClient = Authed(doctorToken);
        (await doctorClient.GetAsync("/api/v1/audit-logs")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);

        var tenantAdminToken = await LoginAsync("admin@democlinic.local");
        using var tenantAdminClient = Authed(tenantAdminToken);
        (await tenantAdminClient.GetAsync("/api/v1/audit-logs")).StatusCode.ShouldBe(HttpStatusCode.OK);

        var appAdminToken = await LoginAsync("admin@mediway.local");
        using var appAdminClient = Authed(appAdminToken);
        (await appAdminClient.GetAsync("/api/v1/audit-logs")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Patient_Lifecycle_Records_Audit_Trail_Without_Leaking_Plaintext_Pii()
    {
        const string piiEmail = "secret.patient.pii@example.com";
        const string piiPhone = "+503-7777-8888";
        const string piiNationalId = "01234567-8";
        const string updatedEmail = "updated.secret.pii@example.com";

        var doctorToken = await LoginAsync("doctor@democlinic.local");
        using var doctor = Authed(doctorToken);

        // 1. Create patient with sensitive PII
        var createResp = await doctor.PostAsJsonAsync("/api/v1/patients", new
        {
            firstName = "Maria",
            lastName = "Audited",
            email = piiEmail,
            phone = piiPhone,
            nationalId = piiNationalId,
        });
        createResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var created = (await createResp.Content.ReadFromJsonAsync<PatientDto>())!;

        // 2. Update patient PII
        var updateResp = await doctor.PutAsJsonAsync($"/api/v1/patients/{created.Id}", new
        {
            firstName = "Maria",
            lastName = "Audited",
            email = updatedEmail,
            phone = piiPhone,
            nationalId = piiNationalId,
        });
        updateResp.StatusCode.ShouldBe(HttpStatusCode.OK);

        // 3. Soft-delete patient
        var deleteResp = await doctor.DeleteAsync($"/api/v1/patients/{created.Id}");
        deleteResp.StatusCode.ShouldBe(HttpStatusCode.OK);

        // Verify audit entries as TenantAdmin
        var tenantAdminToken = await LoginAsync("admin@democlinic.local");
        using var tenantAdmin = Authed(tenantAdminToken);

        var logs = await tenantAdmin.GetFromJsonAsync<Paged<AuditLogDto>>(
            $"/api/v1/audit-logs?entityType=Patient&entityId={created.Id}");

        logs.ShouldNotBeNull();
        var actions = logs.Items.Select(x => x.Action).ToList();
        actions.ShouldContain("Patient.Created");
        actions.ShouldContain("Patient.Updated");
        actions.ShouldContain("Patient.Deleted");

        var updateEntry = logs.Items.First(x => x.Action == "Patient.Updated");
        updateEntry.ActorEmail.ShouldBe("doctor@democlinic.local");
        updateEntry.ChangedFields.ShouldNotBeNull();
        updateEntry.ChangedFields.ShouldContain("Email");

        // Zero plaintext PII anywhere in the serialized audit log entries
        var serialized = JsonSerializer.Serialize(logs.Items);
        serialized.ShouldNotContain(piiEmail);
        serialized.ShouldNotContain(updatedEmail);
        serialized.ShouldNotContain(piiPhone);
        serialized.ShouldNotContain(piiNationalId);
    }

    [Fact]
    public async Task Login_Failures_And_Document_Downloads_Are_Explicitly_Audited()
    {
        const string badPassword = "WrongPassword#999";
        const string unknownAccountInput = "maybe-typed-password@unknown.test";
        const string sensitiveFileName = "John_Doe_Confidential_Diagnosis.pdf";

        // Failed login for known user
        var badPwdResp = await _client.PostAsJsonAsync("/api/v1/auth/login", new
        {
            email = "doctor@democlinic.local",
            password = badPassword,
        });
        badPwdResp.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        // Failed login for unknown user
        var unknownResp = await _client.PostAsJsonAsync("/api/v1/auth/login", new
        {
            email = unknownAccountInput,
            password = badPassword,
        });
        unknownResp.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        // Doctor uploads and downloads a clinical document
        var doctorToken = await LoginAsync("doctor@democlinic.local");
        using var doctor = Authed(doctorToken);

        var patients = await doctor.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");
        var patientId = patients!.Items[0].Id;

        var fileResp = await doctor.PostAsJsonAsync("/api/v1/patient-files", new
        {
            patientId,
            title = "Lab Results",
            summary = "Annual labs",
        });
        fileResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var file = (await fileResp.Content.ReadFromJsonAsync<PatientFileDto>())!;

        using var form = new MultipartFormDataContent();
        var docBytes = Encoding.UTF8.GetBytes("%PDF-1.4 sample content");
        var fileContent = new ByteArrayContent(docBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", sensitiveFileName);

        var uploadResp = await doctor.PostAsync($"/api/v1/patient-files/{file.Id}/documents", form);
        uploadResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var uploaded = (await uploadResp.Content.ReadFromJsonAsync<DocumentDto>())!;

        var downloadResp = await doctor.GetAsync($"/api/v1/documents/{uploaded.Id}/content");
        downloadResp.StatusCode.ShouldBe(HttpStatusCode.OK);

        // TenantAdmin sees the demo clinic login failure + document download (without filename PII)
        var tenantAdminToken = await LoginAsync("admin@democlinic.local");
        using var tenantAdmin = Authed(tenantAdminToken);

        var downloadLogs = await tenantAdmin.GetFromJsonAsync<Paged<AuditLogDto>>(
            $"/api/v1/audit-logs?action=Document.Downloaded&entityId={uploaded.Id}");
        downloadLogs!.Items.ShouldNotBeEmpty();
        var downloadEntry = downloadLogs.Items[0];
        downloadEntry.ActorEmail.ShouldBe("doctor@democlinic.local");
        downloadEntry.Details.ShouldNotBeNull();
        downloadEntry.Details.ShouldContain($"patientFileId={file.Id}");
        downloadEntry.Details.ShouldNotContain(sensitiveFileName);

        var failedLogs = await tenantAdmin.GetFromJsonAsync<Paged<AuditLogDto>>(
            "/api/v1/audit-logs?action=Auth.LoginFailed");
        failedLogs!.Items.ShouldContain(x =>
            x.ActorEmail == "doctor@democlinic.local"
            && x.Details == "reason=invalid_password");
        JsonSerializer.Serialize(failedLogs.Items).ShouldNotContain(badPassword);

        // AppAdmin sees unknown-account failure (platform-scoped, TenantId == null, raw input NOT stored)
        var appAdminToken = await LoginAsync("admin@mediway.local");
        using var appAdmin = Authed(appAdminToken);
        var allFailed = await appAdmin.GetFromJsonAsync<Paged<AuditLogDto>>(
            "/api/v1/audit-logs?action=Auth.LoginFailed&pageSize=100");
        var unknownEntry = allFailed!.Items.FirstOrDefault(x => x.Details == "reason=unknown_account");
        unknownEntry.ShouldNotBeNull();
        unknownEntry.TenantId.ShouldBeNull();
        unknownEntry.ActorEmail.ShouldBeNull();
        JsonSerializer.Serialize(unknownEntry).ShouldNotContain(unknownAccountInput);
    }

    [Fact]
    public async Task AuditLogs_Are_TenantIsolated_And_Immutable_At_Postgres_Rls_Layer()
    {
        // Second clinic creates a patient -> generates an audit row in second clinic's tenant
        var secondDoctorToken = await LoginAsync("doctor@secondclinic.local");
        using var secondDoctor = Authed(secondDoctorToken);

        var secondCreate = await secondDoctor.PostAsJsonAsync("/api/v1/patients", new
        {
            firstName = "Carlos",
            lastName = "SecondClinicOnly",
        });
        secondCreate.StatusCode.ShouldBe(HttpStatusCode.Created);
        var secondPatient = (await secondCreate.Content.ReadFromJsonAsync<PatientDto>())!;

        // Demo clinic TenantAdmin MUST NOT see second clinic's audit log or platform (null tenant) logs
        var demoAdminToken = await LoginAsync("admin@democlinic.local");
        using var demoAdmin = Authed(demoAdminToken);

        var demoLogs = await demoAdmin.GetFromJsonAsync<Paged<AuditLogDto>>(
            "/api/v1/audit-logs?pageSize=200");
        demoLogs!.Items.ShouldNotBeEmpty();
        demoLogs.Items.ShouldAllBe(x => x.TenantId != null);
        demoLogs.Items.ShouldNotContain(x => x.EntityId == secondPatient.Id.ToString());

        var demoTenantId = demoLogs.Items[0].TenantId!.Value;

        // Direct PostgreSQL check as least-privilege role mediway_app (RLS enforced, UPDATE revoked)
        var builder = new NpgsqlConnectionStringBuilder(_factory.ConnectionString)
        {
            Username = "mediway_app",
            Password = "mediway_app_dev_pwd",
        };

        await using var conn = new NpgsqlConnection(builder.ConnectionString);
        await conn.OpenAsync();

        // Set session tenant to demo clinic (bypass off)
        await using (var setCmd = new NpgsqlCommand(
                         "SELECT set_config('app.bypass_rls', 'off', false), set_config('app.tenant_id', @t, false);",
                         conn))
        {
            setCmd.Parameters.AddWithValue("t", demoTenantId.ToString());
            await setCmd.ExecuteNonQueryAsync();
        }

        // Verify RLS hides both second-clinic rows AND platform (TenantId IS NULL) rows
        await using (var queryCmd = new NpgsqlCommand(
                         """SELECT COUNT(*) FROM audit_logs WHERE "EntityId" = @secondId OR "TenantId" IS NULL;""",
                         conn))
        {
            queryCmd.Parameters.AddWithValue("secondId", secondPatient.Id.ToString());
            var leaked = (long)(await queryCmd.ExecuteScalarAsync())!;
            leaked.ShouldBe(0L);
        }

        // Verify DB-level immutability: mediway_app cannot UPDATE audit_logs
        var updateException = await Should.ThrowAsync<PostgresException>(async () =>
        {
            await using var updateCmd = new NpgsqlCommand(
                """UPDATE audit_logs SET "Action" = 'Tampered';""",
                conn);
            await updateCmd.ExecuteNonQueryAsync();
        });
        updateException.SqlState.ShouldBe(PostgresErrorCodes.InsufficientPrivilege);
    }

    [Fact]
    public async Task RetentionWorker_Prunes_Only_Expired_Audit_Logs()
    {
        var expiredId = Guid.NewGuid();
        var freshId = Guid.NewGuid();
        var now = DateTimeOffset.UtcNow;

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<MediWayDbContext>();
            await db.Database.OpenConnectionAsync();
            await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'on', false);");
            try
            {
                db.Set<AuditLog>().AddRange(
                    new AuditLog
                    {
                        Id = expiredId,
                        OccurredAt = now.AddDays(-3000),
                        Action = "Test.Expired",
                        EntityType = "Test",
                    },
                    new AuditLog
                    {
                        Id = freshId,
                        OccurredAt = now.AddDays(-10),
                        Action = "Test.Fresh",
                        EntityType = "Test",
                    });
                await db.SaveChangesAsync();
            }
            finally
            {
                await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'off', false);");
            }
        }

        var worker = new AuditRetentionWorker(
            _factory.Services.GetRequiredService<IServiceScopeFactory>(),
            Options.Create(new AuditRetentionOptions
            {
                AuditLogRetentionDays = 2555,
                EnableAutomaticPruning = true,
                BatchSize = 100,
            }),
            NullLogger<AuditRetentionWorker>.Instance);

        var pruned = await worker.PruneOnceAsync(now);
        pruned.ShouldBeGreaterThanOrEqualTo(1);

        using (var verifyScope = _factory.Services.CreateScope())
        {
            var db = verifyScope.ServiceProvider.GetRequiredService<MediWayDbContext>();
            await db.Database.OpenConnectionAsync();
            await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'on', false);");
            try
            {
                var expiredStillExists = await db.Set<AuditLog>().IgnoreQueryFilters()
                    .AnyAsync(a => a.Id == expiredId);
                var freshStillExists = await db.Set<AuditLog>().IgnoreQueryFilters()
                    .AnyAsync(a => a.Id == freshId);

                expiredStillExists.ShouldBeFalse();
                freshStillExists.ShouldBeTrue();
            }
            finally
            {
                await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'off', false);");
            }
        }
    }

    private sealed record CursorAuditPage(
        List<AuditLogDto> Items,
        int Page,
        int PageSize,
        int TotalCount,
        bool HasPrevious,
        bool HasNext,
        string? NextCursor);

    [Fact]
    public async Task AuditLogs_Supports_Keyset_Cursor_IncludeTotal_False_And_PlatformOnly()
    {
        // Generate several logins across AppAdmin (platform) and Doctor (Demo Clinic).
        var adminToken = await LoginAsync("admin@mediway.local");
        await LoginAsync("doctor@democlinic.local");
        await LoginAsync("admin@mediway.local");
        using var adminClient = Authed(adminToken);

        // Keyset page 1 with includeTotal=false skips COUNT(*) (totalCount = -1).
        var page1 = await adminClient.GetFromJsonAsync<CursorAuditPage>(
            "/api/v1/audit-logs?pageSize=2&includeTotal=false");
        page1.ShouldNotBeNull();
        page1.Items.Count.ShouldBe(2);
        page1.TotalCount.ShouldBe(-1);
        page1.HasNext.ShouldBeTrue();
        page1.NextCursor.ShouldNotBeNullOrWhiteSpace();

        // Keyset page 2 should return non-overlapping older rows.
        var page2 = await adminClient.GetFromJsonAsync<CursorAuditPage>(
            $"/api/v1/audit-logs?pageSize=2&includeTotal=false&cursor={Uri.EscapeDataString(page1.NextCursor!)}");
        page2.ShouldNotBeNull();
        page2.Items.ShouldNotBeEmpty();
        page2.Items.Select(x => x.Id).ShouldNotContain(page1.Items[0].Id);
        page2.Items.Select(x => x.Id).ShouldNotContain(page1.Items[1].Id);

        // platformOnly=true returns only platform-level events (TenantId == null).
        var platformOnly = await adminClient.GetFromJsonAsync<CursorAuditPage>(
            "/api/v1/audit-logs?platformOnly=true&pageSize=10&includeTotal=false");
        platformOnly.ShouldNotBeNull();
        platformOnly.Items.ShouldNotBeEmpty();
        platformOnly.Items.ShouldAllBe(x => x.TenantId == null);
    }
}
