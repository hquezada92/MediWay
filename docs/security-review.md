# MediWay — Security Review, OWASP ASVS Pass & Pen-Test Checklist

Date: December 2026 (Phase 9 security review).
Scope: Backend (.NET 10 API, Infrastructure, 7 modules, PostgreSQL RLS, encryption, storage),
Angular 22 SPA (`frontend/`), and configuration/deployment posture.

---

## 1. Findings Remediated During Review

| # | Severity | Finding | Fix landed | Verification |
|---|---|---|---|---|
| 1 | **High** | ASP.NET Identity lockout (`MaxFailedAccessAttempts = 5`) was configured in `Program.cs`, but `LoginCommandHandler` called `CheckPasswordAsync` directly without checking `IsLockedOutAsync` or calling `AccessFailedAsync` / `ResetAccessFailedCountAsync`. | Enforced `IsLockedOutAsync`, `AccessFailedAsync`, and `ResetAccessFailedCountAsync` in `Login.cs`, keeping uniform `invalid_credentials` responses (no enumeration) and auditing `reason=locked_out`. | `SecurityReviewTests.Account_Lockout_Is_Enforced_After_Five_Failed_Logins` |
| 2 | **High** | Dev-only mock endpoint `POST /api/v1/billing/mock/simulate-paid/{id}` was registered unconditionally with `.AllowAnonymous()`. | Gated registration in `PaymentEndpoints.cs` behind `includeDevMockEndpoints: app.Environment.IsDevelopment()`. | Code review + `Program.cs` wiring |
| 3 | **High** | Production startup did not fail-closed when `Jwt:Key` or `Security:FieldEncryptionKey` were missing, short, or left at well-known dev placeholders; `ValidateIssuerSigningKey` depended on `jwt.IsConfigured`. | Added `StartupSecurityValidator.Validate(...)` failing startup on missing/weak/dev keys outside Development; forced `ValidateIssuerSigningKey = true` unconditionally. | `SecurityReviewTests.StartupSecurityValidator_Fails_Closed_For_Missing_Or_Dev_Keys_Outside_Development` |
| 4 | **Medium-High** | Document upload checked client-supplied `Content-Type` without verifying file magic bytes (allowing HTML/JS/EXE disguised as PDF/PNG). | Added `FileSignatureValidator` validating PDF, OLE2 (`.doc`), ZIP (`.docx`), PNG, and JPEG magic bytes in `UploadDocumentCommandHandler`. | `SecurityReviewTests.Document_Upload_Rejects_Spoofed_Content_Type_Magic_Bytes` & `FileSignatureValidator_Matches_Allowed_Magic_Bytes_And_Rejects_Mismatches` |
| 5 | **Medium** | Global rate limiter used a single `"global"` partition (one client could DoS all tenants) and lacked a stricter auth-endpoint limit. | Switched to per-client-IP partitions: `20 req/min` per IP on `/api/v1/auth/*` and `100 req/min` per IP elsewhere. | Code review (`Program.cs`) |
| 6 | **Medium** | OpenAPI (`/openapi/v1.json`) and Scalar UI (`/scalar/v1`) were exposed unconditionally; medical `/api/` responses lacked `Cache-Control: no-store`. | Gated OpenAPI/Scalar to Development (opt-in via `OpenApi:Enabled`); added `Cache-Control: no-store` and `Pragma: no-cache` to all `/api/` responses. | `SecurityReviewTests.Patient_Pii_And_Document_Content_Are_Encrypted_At_Rest` |
| 7 | **Low** | `S3FileStorage` used deprecated `DoesS3BucketExistAsync` (hardcoded HTTP, compiler warning `CS0618`). | Replaced with `AmazonS3Util.DoesS3BucketExistV2Async` (HTTPS-safe; 0 build warnings). | Clean Release build |

---

## 2. OWASP ASVS (Level 2 Baseline) Pass

| ASVS Area | Status | Evidence / Implementation |
|---|---|---|
| **V1 Architecture & Multi-Tenancy** | ✅ Verified | Modular monolith with no cross-module references; defense-in-depth isolation via EF Core global query filters **and** PostgreSQL RLS (`ENABLE` + `FORCE` + `tenant_isolation`) across **all 10 tenant tables** (`patients`, `patient_files`, `documents`, `appointments`, `appointment_tests`, `prescriptions`, `prescription_items`, `notifications`, `payments`, `audit_logs`), runtime connects as least-privilege non-superuser `mediway_app`. Automated check in `SecurityReviewTests`. |
| **V2 Authentication** | ✅ Verified (MFA in backlog) | ASP.NET Core Identity PBKDF2 password hashing, strong password policy (min 8, upper/lower/digit/symbol), 5-attempt lockout (5m window), uniform login error messages (no user enumeration), short-lived JWT access tokens (30m), rotating SHA-256-hashed refresh tokens with revocation on logout. |
| **V3 Session Management** | ✅ Verified (SPA note below) | Stateless JWT validated for issuer, audience, lifetime (`ClockSkew = 30s`), and signing key (`ValidateIssuerSigningKey = true`). Refresh tokens stored hashed in PostgreSQL and rotated on every refresh. |
| **V4 Access Control** | ✅ Verified | Explicit authorization policies (`AppAdminOnly`, `TenantAdminOrAbove`, `DoctorOrAbove`, `AnyAuthenticated`) on every endpoint group; anonymous access strictly limited to `/api/v1/auth/login`, `/api/v1/auth/refresh`, `/api/v1/billing/webhooks/{provider}`, `/health`, and `/ready`. Role gating verified in integration and Playwright E2E suites. |
| **V5 Input Validation & Uploads** | ✅ Verified | FluentValidation pipeline behavior on CQRS commands; EF Core parameterized queries everywhere (no string-concatenated SQL); document upload enforces MIME allow-list + magic-byte signature verification + 10 MB cap + `IVirusScanner` hook + sanitized S3 keys. |
| **V6 Cryptography at Rest** | ✅ Verified | AES-256-GCM authenticated encryption (12-byte random CSPRNG nonce + 16-byte tag) via `EncryptionService` for `[Encrypted]` patient PII (`Email`, `Phone`, `NationalId`) and for all uploaded document binaries prior to S3 storage. Automated raw-DB & raw-blob ciphertext verification in `SecurityReviewTests`. |
| **V7 Error Handling, Logging & Audit** | ✅ Verified | RFC 7807 `ProblemDetails` via `GlobalExceptionHandler` (no stack traces leaked to clients); sanitized `X-Correlation-ID` preventing log/header injection; append-only `audit_logs` with `REVOKE UPDATE` on `mediway_app` and zero patient PII in audit entries or telemetry tags. |
| **V8 Data Protection & Caching** | ✅ Verified | `Cache-Control: no-store` and `Pragma: no-cache` on all `/api/` responses including decrypted document downloads; app-mediated document download (never direct unauthenticated S3 links). |
| **V9 Transport Security** | ✅ Code / ⚠️ Infra | `UseHttpsRedirection()` + `UseHsts()` enabled outside Development. TLS termination, TLS 1.2+/1.3 enforcement, Postgres `SslMode=Require`, S3 HTTPS endpoint, and SMTP STARTTLS must be configured in production deployment (see pre-prod checklist). |
| **V13 API & Web Security Headers** | ✅ Verified | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, strict CORS origin allow-list from config, per-IP rate limiting (stricter on `/api/v1/auth/*`), OpenAPI/Scalar disabled by default outside Development. |
| **V14 Dependency Security** | ✅ Verified | Central package management (`Directory.Packages.props`), patched `Microsoft.Bcl.Cryptography` and `OpenTelemetry` `1.20.1`/`1.21.0`; `dotnet restore` reports **zero** `NU190x` vulnerability warnings. |

---

## 3. Residual Risks & Pre-Production Requirements

Track these items before handling live patient PHI in production:

1. **Secrets & Key Management:** Provision `Jwt:Key`, `Security:FieldEncryptionKey`, DB password for `mediway_app`, S3 credentials, SMTP password, and payment webhook secrets via KMS / Vault / cloud Secrets Manager. Never commit production `.env` files. Plan periodic field-encryption key rotation (versioned ciphertext prefix).
2. **Transport Encryption (Infra):** Terminate TLS 1.2+/1.3 at the reverse proxy/ingress, enforce `SslMode=Require;Trust Server Certificate=false` on PostgreSQL, `UseSsl = true` on SMTP, and HTTPS on the S3 endpoint. Also configure `ForwardedHeadersMiddleware` with trusted proxy IPs so per-IP rate limiting and audit `IpAddress` see the real client IP behind a load balancer.
3. **Malware Scanning:** Replace `NoOpVirusScanner` with a real scanner (e.g., ClamAV sidecar) before accepting untrusted external uploads in production.
4. **Payment Provider Onboarding:** Implement HMAC signature verification and server-to-server reconciliation inside the Wompi / Tilopay `IPaymentProvider` adapter before enabling production billing webhooks (see `docs/payments-el-salvador.md`).
5. **SPA Token Storage (Hardening Backlog):** The Angular SPA currently stores JWT/refresh tokens in `localStorage` (`frontend/src/app/core/auth/auth.service.ts`). For stronger XSS resistance in high-compliance deployments, migrate refresh tokens to `HttpOnly; Secure; SameSite=Strict` cookies (or a BFF) and add a strict CSP header on the frontend host.
6. **2FA / MFA:** Recommended for staff/doctor accounts before production launch (tracked in `ROADMAP.md` backlog).

---

## 4. Pre-Release Penetration-Test Checklist

- [ ] **Cross-tenant IDOR:** Attempt `GET/PUT/DELETE` on Patients, PatientFiles, Documents, Appointments, Prescriptions, History, Notifications, Payments, and AuditLogs using valid UUIDs belonging to Tenant B while authenticated as Tenant A (expect `404`/`403`/empty).
- [ ] **Privilege escalation:** Verify `Assistant` and `Doctor` cannot reach `/api/v1/users`, `/api/v1/audit-logs`, `/api/v1/tenants`, or `/api/v1/notification-templates`; verify `TenantAdmin` cannot reach `/api/v1/tenants` or create `AppAdmin` users.
- [ ] **Auth abuse:** Verify 5 wrong passwords lock the account without disclosing whether the email exists; verify revoked/expired/replayed refresh tokens are rejected; verify per-IP rate limiting returns `429` on `/api/v1/auth/login` bursts.
- [ ] **File upload abuse:** Attempt polyglot/spoofed MIME types (HTML/SVG as PDF/PNG), >10 MB payloads, path-traversal filenames (`../../etc/passwd`), and downloading another tenant's document ID.
- [ ] **Injection & headers:** Verify SQLi payloads in search/filter params, CRLF in `X-Correlation-ID`, CORS origin reflection from untrusted origins, and absence of `/openapi/v1.json`, `/scalar/v1`, and `/api/v1/billing/mock/*` in Production mode.
- [ ] **DB & storage verification:** Confirm `mediway_app` is non-superuser, cannot bypass RLS, and cannot `UPDATE audit_logs`; confirm raw DB patient PII columns and S3 blobs are ciphertext.
