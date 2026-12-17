# MediWay — Roadmap & Progress

Living document. Each phase spans one or more sessions. Check items off as they land and
add short notes/links. Keep the **Definition of Done (DoD)** honest before moving on.

Legend: ⬜ todo · 🚧 in progress · ✅ done · ⛔ blocked

---

## Confirmed foundations (see `docs/decisions.md`)

- **Multi-tenancy:** shared PostgreSQL DB, `TenantId` on every tenant-owned table, EF global
  query filters + PostgreSQL **Row-Level Security** (defense-in-depth).
- **Repo:** **monorepo** (`/backend`, `/frontend`, `/infra`, `/docs`).
- **Libraries:** **custom CQRS** dispatcher (no MediatR) + **FluentValidation** + **hand-written mapping**.
- **Identity:** **ASP.NET Core Identity + JWT** bearer; claims/roles drive authorization + UI.
- **Files:** **MinIO** (S3-compatible) via Docker + **app-level encryption**; metadata in Postgres.
- **Session scope:** plan docs + scaffold repo & backend skeleton.

---

## Phase 0 — Foundations ✅

Goal: a compiling, coherent skeleton + local dev stack + plan docs.

- ✅ Repo layout, `.gitignore`, `.editorconfig`, `README.md`, `ROADMAP.md`
- ✅ Architecture + decision docs (`docs/architecture.md`, `docs/decisions.md`)
- ✅ Docker dev stack: PostgreSQL + Mailpit + **LocalStack** (S3-compatible dev object storage;
      MinIO's public images were removed from Docker Hub, LocalStack community 3.x adopted in Phase 3).
- ✅ .NET 10 solution skeleton: SharedKernel, module projects, Infrastructure, Api, tests
- ✅ SharedKernel: custom CQRS (`ISender`/dispatcher/behaviors), `Result`, base entities,
      `ISoftDeletable`, `ITenantEntity`, `ITenantContext`
- ✅ Infrastructure: `MediWayDbContext` (Identity base) + tenant/soft-delete global query filters
- ✅ Api host: health checks, native OpenAPI + Scalar UI, JWT auth wiring, CORS
- ✅ Global exception handler → ProblemDetails; `Result`/`Result<T>` → HTTP mapping helper
- ✅ Solution-level `git init` + first commit; build (0/0) + tests (3/3) + API smoke test pass
- ✅ First EF migration `InitialSchema` (Identity + `tenants` + `patients`) via local `dotnet-ef` tool;
      `has-pending-model-changes` = clean (migrations match model)
- ✅ `TenantConnectionInterceptor` sets `app.tenant_id` / `app.bypass_rls` per connection
- ✅ PostgreSQL **Row-Level Security**: `AddRowLevelSecurity` (ENABLE + FORCE + default-deny
      `tenant_isolation` policy) + `AddApplicationRoleAndGrants` (least-privilege `mediway_app`
      role — owners/superusers bypass RLS, so the **app connects as `mediway_app`**, migrations as
      owner). **Verified live:** tenant A sees only its rows, tenant B only its own, no-tenant =
      0 rows (default-deny), bypass = all. Runtime connection string uses `mediway_app`.
- ✅ CI pipeline (GitHub Actions): build + test + migration-model check + **apply migrations to a
      real Postgres service** (validates schema + RLS DDL)
- ✅ GitHub remote + push (`origin/main`)

**DoD:** `dotnet build` and `dotnet test` pass; `docker compose up` gives Postgres/MinIO/Mailpit;
API runs and serves OpenAPI/Scalar; a tenant-scoped query is filtered by `TenantId`.

---

## Phase 1 — Identity, Tenancy & Access ✅

Goal: who can do what, scoped per tenant.

- ✅ **Tenancy module:** Tenant CRUD (app-admin only), tenant resolution (JWT `tenant_id` →
      `ITenantContext`), app-admin bypass.
- ✅ **Identity module:** login / refresh (rotating, hashed refresh tokens) / logout (revocation);
      JWT access tokens carrying `tenant_id` + role claims.
- ✅ Roles & claims: AppAdmin / TenantAdmin / Doctor / Assistant; policies `AppAdminOnly`,
      `TenantAdminOrAbove`, `DoctorOrAbove`, `AnyAuthenticated`; password + lockout policy.
- ✅ Doctor / sub-account creation by admin (`CreateUser`, tenant-scoped, role assignment) + `ListUsers`.
- ✅ Seed (dev-only, idempotent): roles, app admin, two demo tenants each with tenant admin /
      doctor + a patient; the seed session sets `app.bypass_rls` (privileged, resets after).
- ✅ Tenant-scoped read slice (`GET /api/v1/patients`, DoctorOrAbove) proving data isolation.
- ✅ Tests: unit (JWT claims, paging) 7/7 pass; live HTTP verification of login → authorization →
      cross-tenant isolation (doctor@demo sees only its patient; doctor@second only its own).
      Automated integration tests (Testcontainers + WebApplicationFactory) deferred.

**Restructure notes:** Identity persistence entities (`ApplicationUser`/`ApplicationRole`) moved to
Infrastructure (breaks the Identity↔Infrastructure cycle; feature modules reference Infrastructure
for the shared `DbContext`). `Result→HTTP` mapping moved to SharedKernel (ASP.NET framework ref) so
module endpoints can use it. `ApplicationUser` deliberately does NOT implement `ITenantEntity`
(login lookups run before a tenant is resolved).

**DoD:** ✅ a doctor logs in, receives a JWT with `tenant_id` + role claims, and can only reach
their tenant's data; app admin can manage tenants; RLS enforced at DB level.

---

## Phase 2 — Patients ✅

- ✅ Patient aggregate (basic fields), logical delete, audit fields, tenant scoping.
- ✅ CQRS commands/queries: Create / Update / Delete(soft) / GetById / Search (paging + name
      search + sort by name/created).
- ✅ FluentValidation validators; hand-written DTO↔entity mapping.
- ✅ Minimal API endpoints `/api/v1/patients` (DoctorOrAbove) with OpenAPI metadata.
- ✅ Field-level PII encryption: declarative `[Encrypted]` attribute → AES-256-GCM EF value
      converter applied module-agnostically by the DbContext (Email / Phone / NationalId);
      columns widened to `text` (migration `EncryptPatientPiiColumns`). Encrypted fields are
      not searchable by design.
- ✅ Tests: unit 10/10 (incl. encryption round-trip, nonce non-determinism, tamper detection);
      live HTTP verification of create/read/search/soft-delete + ciphertext-at-rest check.
      Automated endpoint integration tests deferred.

**DoD:** ✅ full patient CRUD with validation, soft delete, paging/search, encrypted PII, tenant-safe.

---

## Phase 3 — Patient Files & Documents ✅

- ✅ PatientFile aggregate tied to a Patient; logical delete; tenant-owned.
- ✅ Secure document upload pipeline: type allow-list (pdf, doc, docx, png, jpg/jpeg) + size cap,
      virus-scan hook (`IVirusScanner`, NoOp default → ClamAV later), **encrypt-before-store**
      (AES-256-GCM), store ciphertext in S3-compatible object storage, metadata in PostgreSQL.
- ✅ Download with authorization: app-mediated decrypt (client-side encryption means storage
      presigned URLs would only expose ciphertext, so authorized endpoints stream plaintext).
- ✅ Documents tied to patient file; `AppointmentId` link deferred to Phase 4.
- ✅ Dev object storage = **LocalStack** (community 3.x; `latest` now needs a license token).
      RLS enabled on `patient_files` + `documents`.
- ✅ Verified live: upload → metadata → download byte-identical round-trip; cross-tenant
      isolation (other tenant's doctor sees 0 files / 404 on doc). Encryption unit-tested.

**DoD:** ✅ documents upload/download securely, encrypted at rest, tenant- and patient-scoped.

---

## Phase 4 — Appointments ✅

- ✅ Appointment aggregate: patient, doctor, schedule, duration, status, required-tests child
      (`AppointmentTest`); status state machine (Scheduled is the only non-terminal state).
- ✅ Prescriptions: generate (`AddPrescription` w/ items) + list, attached to the appointment as
      clinical documentation.
- ✅ Documents: `Document.AppointmentId` link; upload reuses the Phase 3 encrypted pipeline with an
      optional `appointmentId`; list documents by appointment.
- ✅ Schedule-next (chained via `PreviousAppointmentId`); reschedule (records previous time);
      cancel (reason + timestamp); complete; no-show guard.
- ✅ Notification seam: `IDomainEventPublisher` + `AppointmentScheduled/Rescheduled/Canceled/Completed`
      events published on transitions (default = logging; Phase 6 swaps in the real dispatcher).
- ✅ Tests: state-guard unit tests (14/14 total); live HTTP verification of the full lifecycle,
      invalid-transition rejection (400), next-appointment chaining, and domain-event emission.

**DoD:** ✅ create/edit/cancel/reschedule appointments with tests, prescriptions and docs;
notification events emitted (delivery lands in Phase 6).

---

## Phase 5 — Appointment History ✅

- ✅ Query views: paged patient appointment history (`GET /patients/{id}/history`) including
      required-test status and linked document previews.
- ✅ Aggregate view: `GET /appointments/{id}/history-detail` = appointment + tests + linked
      documents + prescriptions + notifications slot (populated in Phase 6).
- ✅ Read-optimized projections: single paged query + one batched documents query per page
      (no N+1); composed in a host read-model (`AppointmentHistoryService`) because the view spans
      Appointments + PatientFiles, keeping the modules independent.
- ✅ Authorization DoctorOrAbove; tenant-scoped via EF global query filters.
- ⬜ Automated projection/authz tests (live-verified via HTTP instead); integration suite deferred.

**DoD:** ✅ doctor browses a patient's history and previews linked docs/tests/prescriptions from
one view (notifications slot ready for Phase 6).

---

## Phase 6 — Notifications ✅

- ✅ Notification types: Prescription, AppointmentScheduled, AppointmentComingSoon,
      AppointmentCanceled, AppointmentCompleted, Payment (enum + seeded templates).
- ✅ Rule engine: `NotificationEventDispatcher` (real `IDomainEventPublisher`) turns Phase-4
      domain events (+ new `PrescriptionCreated`) into Pending notification outbox rows, rendered
      from active templates, **deduped** by idempotency key; templates manageable
      (`GET/PUT /notification-templates`, auto-gen toggle per kind).
- ✅ Delivery: `IEmailSender` (native SMTP → Mailpit in dev); `NotificationWorker`
      (BackgroundService) delivers Pending with bounded retries and creates **coming-soon
      reminders** (48h look-ahead, deduped) — durable outbox, no external scheduler.
- ✅ Per-appointment notification history: `GET /notifications?appointmentId=` and the Phase-5
      history-detail notifications slot now populated.
- ✅ RLS on `notifications` (migration AddNotifications); templates global (no RLS).
- ✅ Verified live: create appointment → Scheduled notification → **email in Mailpit**;
      coming-soon reminder auto-created + sent; history shows both as Sent. Tests 16/16.

**DoD:** ✅ event-driven + scheduled notifications are generated, delivered, and recorded per appointment.

---

## Phase 7 — Billing & Payments ✅ (mock provider; real adapter pending onboarding)

- ✅ **Research:** `docs/payments-el-salvador.md` — **Wompi (Banco Agrícola)** recommended primary
      (SV-native, payment-links API, no monthly fee), **Tilopay** secondary, **QPayPro** local alt;
      **Mercado Pago & Stripe excluded** (no SV merchant onboarding); USD integer-cents modeling.
- ✅ Provider-agnostic `IPaymentProvider` (CreatePaymentLink / ParseWebhook) + `MockPaymentProvider`
      (dev/CI); adapter selection via `Billing:Provider` (Wompi/Tilopay on onboarding).
- ✅ `Payment` entity (USD cents, status, provider ref, hosted checkout link) + `payments` table w/ RLS.
- ✅ Create payment + hosted link; optional appointment association; send-link emails the patient
      via the Phase-6 seam (`Payment` notification kind).
- ✅ Webhook processing: idempotent (Pending-only transition), signature hook, tenant-bypass for
      server-to-server reconciliation; paid/failed domain events → notifications.
- ✅ Tests: mock-provider unit tests; 18/18 total. Live: create → send-link → simulate-paid →
      **Paid** + payment emails in Mailpit.

**DoD:** ✅ payment/payment-link created & sent, secure idempotent webhook handling, notifications
fired (via mock provider). Real SV provider adapter awaits sandbox credentials (see research doc).

---

## Phase 8 — Frontend (Angular) ✅ (feature modules complete; e2e deferred to Phase 9)

- ✅ Node LTS installed (v26.15.0, user-local); Angular **22** standalone app scaffolded in `frontend/`.
- ✅ Core: HTTP client + JWT auth guard/interceptor with single-flight 401 refresh + retry,
      role/claim-based route & view guards (`authGuard`, `roleGuard`), JWT → signals (roles + tenant_id).
- ✅ Routes: `/login` + guarded `/` shell (session/roles/tenant); lazy chunks; `ng build` +
      `ng serve` verified against the backend (CORS :4200).
- ⬜ Shared UI kit, theming, tenant-aware context, error handling.
- ✅ Feature module: **Patients** (searchable/paged list, create/edit reactive form with
      validation, logical delete) as the reference pattern; shared `Shell` layout with nav.
- ✅ Feature module: **Appointments** (filterable list w/ status badges + complete/cancel actions,
      create form with dynamic required-tests rows, detail view with reschedule/cancel/complete/
      schedule-next + prescriptions panel).
- ✅ Feature module: **Files** (per-patient file list + create; file detail with encrypted document
      upload (type/size validated client-side), download via app-mediated decrypt, delete).
- ✅ Feature modules: **History** (patient select → appointment timeline → aggregate detail with
      tests/documents/prescriptions/notifications + document download) and **Notifications**
      (paged history with status badges + AppAdmin template editor with placeholders/auto-gen toggle).
- ✅ Feature modules: **Billing** (payments list w/ status badges, create with optional appointment
      link + USD→cents, send-link, open hosted checkout) and **Tenants/Users admin** (app-admin
      tenant CRUD; tenant-scoped user creation with role assignment), role-guarded routes
      (`roleGuard`) + role-conditional nav.
- ✅ State via signals + reactive/template forms with validation across all modules.
- ✅ unit (Vitest) smoke (`app.spec.ts`, `auth.service.spec.ts`) & e2e (Playwright) smoke landed in Phase 9.

**DoD:** ✅ an authenticated user manages patients/files/appointments/history end-to-end against
the API (plus billing + admin); unit and e2e smoke tests passing.

---

## Phase 9 — Hardening & Delivery ✅

- ✅ 9a: integration test harness — new `backend/tests/MediWay.IntegrationTests` project
      (xunit + Shouldly, packages centrally managed): `MediWayFactory` boots the real API host
      on a throwaway PostgreSQL Testcontainer (Development env, dev seed data, email + storage
      stubbed, migrations applied to init). Tests: unauthenticated 401, role authz (Doctor →
      403 on `/api/v1/tenants`), cross-tenant isolation (each doctor sees only own patients),
      doctor appointment create.
- ✅ e2e (Playwright) smoke (`frontend/e2e`, `npx playwright test`): unauthenticated redirect,
      bad-login error, doctor role gating (no Tenants/Users nav, `/tenants` blocked) with
      tenant-scoped patients list, admin nav + `/tenants`, tenant admin `/users`.
      Requires the dev stack (API on :5080, frontend dev server on :4200).
- ✅ Security hardening (covered by integration tests): baseline response headers on every
      response (X-Content-Type-Options: nosniff, X-Frame-Options: DENY, Referrer-Policy,
      Permissions-Policy); opt-in rate limiting (global 100 req/min per client, enabled by
      default outside Development via `RateLimiting:Enabled`); password policy tightened
      (RequireNonAlphanumeric = true); `/health` = liveness (no checks), `/ready` = readiness
      (DatabaseHealthCheck runs the DB connectivity check).
- ✅ Audit logging (who did what, per tenant) & data-retention policy:
      `audit_logs` table (migration `AddAuditLogs`) with EF global query filter + PostgreSQL RLS
      (`ENABLE`/`FORCE` + `tenant_isolation`) + DB-level immutability (`REVOKE UPDATE` on
      `mediway_app`); automatic PII-safe `SaveChanges` capture (changed property names only,
      never values) + explicit `IAuditLogger` events (`Auth.LoginSucceeded/Failed`,
      `Auth.TokenRefreshed`, `Auth.LoggedOut`, `User.Created`, `Document.Downloaded`);
      read-only `GET /api/v1/audit-logs` (`TenantAdminOrAbove`, paged & filterable); opt-in
      `AuditRetentionWorker` (default 7-year / 2,555-day window, disabled by default) + policy
      documented in `docs/data-retention.md` and ADR-0013. Covered by unit (23/23) + integration
      (14/14, incl. direct `mediway_app` RLS + immutability check) tests.
- ✅ Security review: encryption at rest/in transit, RLS verification, OWASP ASVS pass, pen-test
      checklist (`docs/security-review.md`). Remediated 7 findings: enforced Identity lockout in
      `LoginCommandHandler` (`IsLockedOutAsync`/`AccessFailedAsync`/`ResetAccessFailedCountAsync`),
      gated dev mock payment simulation endpoint to Development only, added fail-closed
      `StartupSecurityValidator` (rejects missing/weak/dev `Jwt:Key` and `FieldEncryptionKey`
      outside Development; `ValidateIssuerSigningKey = true` unconditionally), added upload
      magic-byte `FileSignatureValidator` (PDF/DOC/DOCX/PNG/JPEG), upgraded rate limiting to
      per-client-IP partitions (`20 req/min` on `/api/v1/auth/*`, `100 req/min` elsewhere),
      gated OpenAPI/Scalar to Development (opt-in via `OpenApi:Enabled`) + `Cache-Control: no-store`
      on `/api/`, and replaced deprecated HTTP-only S3 bucket check (0 build warnings).
      Automated verification in `SecurityReviewTests` (24/24 integration tests pass, incl. all 10
      tenant tables RLS + default-deny as `mediway_app` + raw DB/blob ciphertext checks).
- ✅ Performance: query profiling, indexing, caching, pagination everywhere (`docs/performance.md`).
      Eliminated 3×N+1 loop in `NotificationWorker` (+ fixed `!IsDeleted` filter), split-query
      pagination without collection-join counts in `ListAppointments`/`ListPrescriptions`, clamped
      `AppointmentHistory` paging + skipped empty child round-trips in History & `ListUsers`;
      added 8 indexes across 6 tables (migration `AddPerformanceIndexes`); introduced fail-closed
      tenant-isolated `ITenantCache`/`MemoryTenantCache` (wired to notification templates with
      immediate write invalidation). Verified by unit (29/29) + integration (28/28) tests.
- ✅ Observability: structured logs, health/readiness, metrics, tracing (OpenTelemetry) —
      native `MediWayTelemetry` (`ActivitySource` + `Meter`) + outermost CQRS
      `TelemetryPipelineBehavior` (spans + request count/latency metrics + slow-request/failure
      structured logs, zero PII); `CorrelationIdMiddleware` (sanitized `X-Correlation-ID` echoed
      on responses, bound to `TraceIdentifier`, `ProblemDetails`, and `audit_logs.CorrelationId`);
      `TenantTelemetryMiddleware` (opaque `TenantId`/`ActorUserId` scopes/tags); native JSON
      console logs outside Development; structured JSON `/health` & `/ready` (`HealthCheckResponseWriter`);
      OpenTelemetry tracing/metrics/logs in `MediWay.Api` (ASP.NET Core, HttpClient, Runtime,
      `Npgsql`, `MediWay.Application`) with opt-in OTLP/Console exporters. Documented in
      `docs/observability.md` + ADR-0014; covered by unit (26/26) + integration (18/18) tests.
- ✅ Backups/DR for Postgres + S3/MinIO; migration strategy; blue/green or rolling deploy
      (`docs/deployment-and-dr.md`, ADR-0015). Added production multi-stage Dockerfiles
      (`backend/Dockerfile` non-root, `frontend/Dockerfile` + `frontend/nginx.conf` with CSP &
      immutable asset caching), `infra/docker/docker-compose.prod.yml` + `.env.prod.example`,
      and tested operational scripts (`infra/scripts/backup-postgres.sh`, `restore-postgres.sh`
      with checksum + post-restore 10-table RLS verification, `backup-storage.sh`,
      `deploy-migrate.sh` with `--script-only` idempotent SQL generation). Verified live via
      end-to-end throwaway Postgres migrate → backup → checksum → restore → RLS drill.
- ✅ Coverage gates; load tests; documentation (API + runbook):
      merged Cobertura coverage gate (`infra/scripts/check-coverage.py`, CI threshold ≥ 55% lines
      excluding generated `Migrations/`, currently ~60%) + frontend CI job (Vitest unit smoke +
      production build) in `.github/workflows/ci.yml`; load-test suite (`infra/loadtest/smoke.k6.js`
      + zero-dependency `infra/scripts/load-smoke.sh`); API catalog & incident runbook in
      `docs/runbook.md`; root `README.md` and `frontend/README.md` brought current.

**DoD:** ✅ production-ready, secure, observable, backed-up deployment with CI gates and docs.

---

## Backlog / parking lot

- Refresh-token rotation & revocation store.
- 2FA / MFA for staff.
- Localization (es-SV / en).
- Reporting & analytics (per tenant).
- Export (PDF) of patient file / appointment summary.
- Rate limiting & abuse protection on public endpoints.
