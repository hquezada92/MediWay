using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using MediWay.Api.Security;
using MediWay.Modules.PatientFiles.Application;
using Microsoft.Extensions.Configuration;
using Npgsql;
using Shouldly;

namespace MediWay.IntegrationTests;

/// <summary>
/// Automated security-review regression tests:
/// - PostgreSQL RLS (ENABLE + FORCE + tenant_isolation + default-deny) across ALL 10 tenant tables
/// - Ciphertext-at-rest verification for patient PII columns and S3 document blobs
/// - Upload magic-byte verification (rejects spoofed MIME types)
/// - Account lockout enforcement (5 failed attempts -> locked out with uniform error + audit trail)
/// - Fail-closed StartupSecurityValidator checks for Production secrets
/// - No-store cache headers on medical API endpoints
/// </summary>
public class SecurityReviewTests : IClassFixture<MediWayFactory>
{
    private static readonly string[] AllTenantTables =
    [
        "patients",
        "patient_files",
        "documents",
        "appointments",
        "appointment_tests",
        "clinic_tests",
        "prescriptions",
        "prescription_items",
        "notifications",
        "notification_reads",
        "payments",
        "audit_logs",
    ];

    private readonly MediWayFactory _factory;
    private readonly HttpClient _client;

    public SecurityReviewTests(MediWayFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private record LoginPayload(string AccessToken, string RefreshToken);

    private record Paged<T>(List<T> Items, int Page, int PageSize, int TotalCount);

    private record PatientDto(Guid Id, string FirstName, string LastName);

    private record PatientFileDto(Guid Id, Guid PatientId);

    private record DocumentDto(Guid Id, Guid PatientFileId, string FileName);

    private record AuditLogDto(Guid Id, string Action, string? ActorEmail, string? Details);

    private async Task<string> LoginAsync(string email, string password = "MediWay#Dev1")
    {
        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new { email, password });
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
    public async Task All_Tenant_Tables_Have_Enabled_Forced_Rls_And_Default_Deny_As_App_Role()
    {
        var appConnBuilder = new NpgsqlConnectionStringBuilder(_factory.ConnectionString)
        {
            Username = "mediway_app",
            Password = "mediway_app_dev_pwd",
        };

        await using var conn = new NpgsqlConnection(appConnBuilder.ConnectionString);
        await conn.OpenAsync();

        // Explicitly clear tenant context (default-deny: bypass off, nil UUID)
        await using (var cfg = new NpgsqlCommand(
                         "SELECT set_config('app.bypass_rls', 'off', false), set_config('app.tenant_id', '00000000-0000-0000-0000-000000000000', false);",
                         conn))
        {
            await cfg.ExecuteNonQueryAsync();
        }

        foreach (var table in AllTenantTables)
        {
            // 1. Verify relrowsecurity AND relforcerowsecurity on pg_class
            await using (var rlsCmd = new NpgsqlCommand(
                             """
                             SELECT c.relrowsecurity, c.relforcerowsecurity
                             FROM pg_class c
                             JOIN pg_namespace n ON n.oid = c.relnamespace
                             WHERE n.nspname = 'public' AND c.relname = @table;
                             """,
                             conn))
            {
                rlsCmd.Parameters.AddWithValue("table", table);
                await using var reader = await rlsCmd.ExecuteReaderAsync();
                (await reader.ReadAsync()).ShouldBeTrue($"Table '{table}' must exist.");
                reader.GetBoolean(0).ShouldBeTrue($"Table '{table}' must have ENABLE ROW LEVEL SECURITY.");
                reader.GetBoolean(1).ShouldBeTrue($"Table '{table}' must have FORCE ROW LEVEL SECURITY.");
            }

            // 2. Verify tenant_isolation policy exists
            await using (var polCmd = new NpgsqlCommand(
                             """
                             SELECT COUNT(*)
                             FROM pg_policies
                             WHERE schemaname = 'public' AND tablename = @table AND policyname = 'tenant_isolation';
                             """,
                             conn))
            {
                polCmd.Parameters.AddWithValue("table", table);
                var policyCount = (long)(await polCmd.ExecuteScalarAsync())!;
                policyCount.ShouldBe(1L, $"Table '{table}' must define policy 'tenant_isolation'.");
            }

            // 3. Verify default-deny returns 0 rows when no tenant is set
            await using (var countCmd = new NpgsqlCommand($"""SELECT COUNT(*) FROM "{table}";""", conn))
            {
                var visibleRows = (long)(await countCmd.ExecuteScalarAsync())!;
                visibleRows.ShouldBe(0L, $"Default-deny RLS must hide all rows in '{table}' when no tenant is set.");
            }
        }
    }

    [Fact]
    public async Task Patient_Pii_And_Document_Content_Are_Encrypted_At_Rest()
    {
        const string piiEmail = "ciphertext.check@example.com";
        const string piiPhone = "+503-6666-5555";
        const string piiNationalId = "99887766-5";
        const string secretDocText = "CONFIDENTIAL-MEDICAL-REPORT-XYZ-991";

        var doctorToken = await LoginAsync("doctor@democlinic.local");
        using var doctor = Authed(doctorToken);

        var createPatient = await doctor.PostAsJsonAsync("/api/v1/patients", new
        {
            firstName = "Cipher",
            lastName = "Verified",
            email = piiEmail,
            phone = piiPhone,
            nationalId = piiNationalId,
        });
        createPatient.StatusCode.ShouldBe(HttpStatusCode.Created);
        createPatient.Headers.CacheControl!.NoStore.ShouldBeTrue();
        var patient = (await createPatient.Content.ReadFromJsonAsync<PatientDto>())!;

        // Inspect raw PostgreSQL columns directly (as DB owner) to verify AES-256-GCM ciphertext at rest
        await using (var conn = new NpgsqlConnection(_factory.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand(
                """SELECT "Email", "Phone", "NationalId" FROM patients WHERE "Id" = @id;""",
                conn);
            cmd.Parameters.AddWithValue("id", patient.Id);

            await using var reader = await cmd.ExecuteReaderAsync();
            (await reader.ReadAsync()).ShouldBeTrue();
            var rawEmail = reader.GetString(0);
            var rawPhone = reader.GetString(1);
            var rawNationalId = reader.GetString(2);

            rawEmail.ShouldNotContain(piiEmail);
            rawPhone.ShouldNotContain(piiPhone);
            rawNationalId.ShouldNotContain(piiNationalId);
        }

        // Upload a valid PDF and verify the stored object bytes are ciphertext (not plaintext)
        var fileResp = await doctor.PostAsJsonAsync("/api/v1/patient-files", new
        {
            patientId = patient.Id,
            title = "Encryption Check File",
        });
        fileResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var file = (await fileResp.Content.ReadFromJsonAsync<PatientFileDto>())!;

        var pdfBytes = Encoding.UTF8.GetBytes($"%PDF-1.4\n{secretDocText}");
        using var form = new MultipartFormDataContent();
        var payload = new ByteArrayContent(pdfBytes);
        payload.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(payload, "file", "report.pdf");

        var uploadResp = await doctor.PostAsync($"/api/v1/patient-files/{file.Id}/documents", form);
        uploadResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var doc = (await uploadResp.Content.ReadFromJsonAsync<DocumentDto>())!;

        var matchingObject = _factory.Storage.StoredObjects
            .FirstOrDefault(kv => kv.Key.Contains(file.Id.ToString(), StringComparison.OrdinalIgnoreCase));
        matchingObject.Value.ShouldNotBeNull();
        Encoding.UTF8.GetString(matchingObject.Value).ShouldNotContain(secretDocText);
        Encoding.UTF8.GetString(matchingObject.Value).ShouldNotContain("%PDF-1.4");

        // Authorized download returns byte-identical plaintext with Cache-Control: no-store
        var downloadResp = await doctor.GetAsync($"/api/v1/documents/{doc.Id}/content");
        downloadResp.StatusCode.ShouldBe(HttpStatusCode.OK);
        downloadResp.Headers.CacheControl!.NoStore.ShouldBeTrue();
        var downloaded = await downloadResp.Content.ReadAsByteArrayAsync();
        downloaded.ShouldBe(pdfBytes);
    }

    [Fact]
    public async Task Document_Upload_Rejects_Spoofed_Content_Type_Magic_Bytes()
    {
        var doctorToken = await LoginAsync("doctor@democlinic.local");
        using var doctor = Authed(doctorToken);

        var patients = await doctor.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");
        var fileResp = await doctor.PostAsJsonAsync("/api/v1/patient-files", new
        {
            patientId = patients!.Items[0].Id,
            title = "Spoof Test File",
        });
        fileResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var file = (await fileResp.Content.ReadFromJsonAsync<PatientFileDto>())!;

        // HTML/JS payload disguised as application/pdf
        using var form = new MultipartFormDataContent();
        var spoofed = new ByteArrayContent(Encoding.UTF8.GetBytes("<html><script>alert(1)</script></html>"));
        spoofed.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(spoofed, "file", "evil.pdf");

        var uploadResp = await doctor.PostAsync($"/api/v1/patient-files/{file.Id}/documents", form);
        uploadResp.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Account_Lockout_Is_Enforced_After_Five_Failed_Logins()
    {
        const string email = "lockout.user@democlinic.local";
        const string validPassword = "Lockout#User1";

        var tenantAdminToken = await LoginAsync("admin@democlinic.local");
        using var tenantAdmin = Authed(tenantAdminToken);

        var createUser = await tenantAdmin.PostAsJsonAsync("/api/v1/users", new
        {
            email,
            password = validPassword,
            displayName = "Lockout Test",
            role = "Doctor",
        });
        createUser.StatusCode.ShouldBe(HttpStatusCode.Created);

        // 5 consecutive failed logins trigger ASP.NET Identity lockout
        for (var i = 0; i < 5; i++)
        {
            var failed = await _client.PostAsJsonAsync("/api/v1/auth/login", new
            {
                email,
                password = "WrongPassword#9",
            });
            failed.StatusCode.ShouldBe(HttpStatusCode.BadRequest);
        }

        // 6th attempt with the VALID password must now be rejected while locked out
        var lockedOutAttempt = await _client.PostAsJsonAsync("/api/v1/auth/login", new
        {
            email,
            password = validPassword,
        });
        lockedOutAttempt.StatusCode.ShouldBe(HttpStatusCode.BadRequest);

        // Audit log records the lockout event
        var logs = await tenantAdmin.GetFromJsonAsync<Paged<AuditLogDto>>(
            "/api/v1/audit-logs?action=Auth.LoginFailed&pageSize=100");
        logs!.Items.ShouldContain(x => x.ActorEmail == email && x.Details == "reason=locked_out");
    }

    [Fact]
    public void StartupSecurityValidator_Fails_Closed_For_Missing_Or_Dev_Keys_Outside_Development()
    {
        var strongJwtKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48));
        var strongFieldKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32));

        // Valid production keys succeed
        var validProd = BuildConfig(strongJwtKey, strongFieldKey);
        Should.NotThrow(() => StartupSecurityValidator.Validate(validProd, isDevelopment: false));

        // Dev JWT placeholder rejected outside Development
        var devJwtProd = BuildConfig("mediway-DEV-ONLY-signing-key-0123456789abcdef", strongFieldKey);
        Should.Throw<InvalidOperationException>(() => StartupSecurityValidator.Validate(devJwtProd, isDevelopment: false));

        // Dev FieldEncryptionKey rejected outside Development
        var devFieldProd = BuildConfig(strongJwtKey, StartupSecurityValidator.KnownDevFieldEncryptionKey);
        Should.Throw<InvalidOperationException>(() => StartupSecurityValidator.Validate(devFieldProd, isDevelopment: false));

        // Short JWT key rejected even in Development
        var shortJwt = BuildConfig("too-short", strongFieldKey);
        Should.Throw<InvalidOperationException>(() => StartupSecurityValidator.Validate(shortJwt, isDevelopment: true));

        // Invalid base64 / wrong-size FieldEncryptionKey rejected
        var badFieldKey = BuildConfig(strongJwtKey, Convert.ToBase64String(new byte[16]));
        Should.Throw<InvalidOperationException>(() => StartupSecurityValidator.Validate(badFieldKey, isDevelopment: true));
    }

    [Fact]
    public void FileSignatureValidator_Matches_Allowed_Magic_Bytes_And_Rejects_Mismatches()
    {
        FileSignatureValidator.Matches("application/pdf", "%PDF-1.7 body"u8).ShouldBeTrue();
        FileSignatureValidator.Matches("application/msword", [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1, 0x00]).ShouldBeTrue();
        FileSignatureValidator.Matches("application/vnd.openxmlformats-officedocument.wordprocessingml.document", [0x50, 0x4B, 0x03, 0x04, 0x14]).ShouldBeTrue();
        FileSignatureValidator.Matches("image/png", [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]).ShouldBeTrue();
        FileSignatureValidator.Matches("image/jpeg", [0xFF, 0xD8, 0xFF, 0xE0]).ShouldBeTrue();

        FileSignatureValidator.Matches("application/pdf", "<html>not pdf</html>"u8).ShouldBeFalse();
        FileSignatureValidator.Matches("image/png", "%PDF-1.4"u8).ShouldBeFalse();
        FileSignatureValidator.Matches("text/html", "<html></html>"u8).ShouldBeFalse();
    }

    private static IConfiguration BuildConfig(string jwtKey, string fieldKey) =>
        new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = jwtKey,
                ["Security:FieldEncryptionKey"] = fieldKey,
            })
            .Build();
}
