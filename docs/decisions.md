# Architecture Decision Records (ADRs)

Short, numbered records of significant decisions. Status: **Accepted** unless noted. New decisions
get the next number; superseded ones are marked and linked.

---

## ADR-0001 — Target .NET 10 LTS

**Context:** The guide requires .NET 10 LTS. The machine has SDK 10.0.115 installed.
**Decision:** Target `net10.0` across all projects; pin the SDK with `global.json`
(`10.0.100`, `rollForward: latestFeature`). Use EF Core / ASP.NET packages at `10.0.16`.
**Consequences:** Access to latest LTS features and long support window; must keep package
versions on the 10.x line (avoid 11.x previews).

## ADR-0002 — Monorepo

**Context:** Backend (.NET) and frontend (Angular) plus infra. Guide says frontend is a separate project.
**Decision:** Single repository with top-level `backend/`, `frontend/`, `infra/`, `docs/`.
**Consequences:** Atomic cross-stack changes, one CI, simpler coordination. "Separate project"
is honored as a separate application/folder, not a separate repo. Can split later if needed.

## ADR-0003 — Multi-tenancy: shared DB + `TenantId` + Row-Level Security

**Context:** Everything is tenant-scoped; medical data demands strong isolation; must stay operable.
**Decision:** One shared PostgreSQL database and schema. Every tenant-owned table has a `TenantId`
column. Isolation is enforced by (a) EF Core **global query filters**, and (b) PostgreSQL
**Row-Level Security** policies keyed on a session variable (`app.tenant_id`) as defense-in-depth.
The **app connects as a least-privilege, non-superuser role `mediway_app`** (created by the
`AddApplicationRoleAndGrants` migration); migrations run as the owner. This is essential: table
owners and superusers *bypass* RLS, so connecting as the owner/superuser would silently disable it.
**Alternatives rejected:** database-per-tenant (strongest isolation but heavy ops: migrations and
connection management across N DBs); schema-per-tenant (middle ground, complex migrations).
**Consequences:** Simple migrations and pooling; two layers of isolation; app-admin needs a
controlled **tenant-bypass** path (`app.bypass_rls`); RLS verified live (per-tenant visibility,
default-deny, bypass) and to be re-verified in integration tests.

## ADR-0004 — Custom CQRS (no MediatR) + FluentValidation + hand-written mapping

**Context:** Guide asks for CQRS, response pattern, mapping and validation, prefers custom/native
over libraries, and explicitly wants to avoid MediatR.
**Decision:**
- **CQRS:** implement our own `IRequest<T>` / `IRequestHandler<,>` / `ISender` dispatcher and an
  `IPipelineBehavior<,>` chain (validation, logging, etc.). Handlers resolved via built-in DI.
- **Validation:** **FluentValidation** (rich, testable, integrates with the behavior pipeline).
- **Mapping:** **hand-written** mapping (explicit `ToEntity`/`ToResponse`); no AutoMapper.
- **Response pattern:** custom `Result`/`Result<T>`.
**Alternatives rejected:** MediatR (explicitly excluded); full-native DataAnnotations-only
validation (weaker for complex rules); AutoMapper (hidden magic, extra dependency).
**Consequences:** A little more code to maintain, full control and no MediatR dependency;
FluentValidation is the one pragmatic third-party lib we accept for validation.

## ADR-0005 — Identity: ASP.NET Core Identity + JWT

**Context:** Need users, roles, claims; JWT bearer authorization; UI driven by roles/claims.
**Decision:** Use **ASP.NET Core Identity** with EF Core storage (`IdentityDbContext`), customized
`ApplicationUser` (adds `TenantId`) and `ApplicationRole`. Issue **JWT** access tokens (+ rotating
refresh tokens) carrying `tenant_id` and role/feature claims. Authorization via policies.
**Alternatives rejected:** external IdP (Keycloak/Duende) — powerful but extra infra and ops for a
first deployment; can be introduced later behind our auth abstraction if SSO/2FA demands grow.
**Consequences:** Native, full control, integrates with EF/tenant model. We implement token
issuance/refresh and claim design ourselves.

## ADR-0006 — Documents: MinIO (S3-compatible) + app-level encryption

**Context:** Patient documents (pdf, word, png, jpg, jpeg) must be stored securely and encrypted at rest.
**Decision:** Store binaries in **MinIO** (S3-compatible) run via Docker in dev; swappable to AWS S3
in production behind an `IFileStorage` abstraction. **Encrypt files at the application layer before
upload** (AES-GCM) and store metadata (name, type, size, tenant, patient, hash) in PostgreSQL.
Downloads via short-lived signed URLs; optional virus-scan hook; type/size allow-list enforced.
**Alternatives rejected:** local encrypted filesystem (harder to scale/backup); managed cloud
storage now (needs accounts/creds; still the intended prod target via the same abstraction).
**Consequences:** Portable S3 API, encrypted at rest regardless of backend, clean swap to S3 in prod.
**Update (Phase 3):** MinIO's public images were removed from Docker Hub (rebranded AIStor; not
anonymously pullable). Decision: dev object storage is **LocalStack** (S3-compatible, public,
maintained), now part of the default compose stack; the `IFileStorage` abstraction keeps this a
dev-only concern and production still targets real S3 (or authenticated MinIO) via configuration.
Because files are encrypted at the **application layer**, downloads are served app-mediated
(authorized endpoint streams decrypted bytes) rather than via storage presigned URLs.

## ADR-0007 — API documentation: native OpenAPI + Scalar UI

**Context:** Guide requires API documentation.
**Decision:** Use **Microsoft.AspNetCore.OpenApi** to generate the document and **Scalar.AspNetCore**
to serve a modern UI at `/scalar/v1`. Annotate endpoints with tags/summaries and auth requirements.
**Alternatives:** Swashbuckle/Swagger UI (heavier, being de-emphasized in favor of native OpenAPI).
**Consequences:** Minimal dependencies, first-party support, good UI. Keep endpoint metadata complete.

## ADR-0008 — Central package management & build props

**Context:** Many projects; consistent versions and settings reduce drift.
**Decision:** `Directory.Packages.props` (central versions, `ManagePackageVersionsCentrally`) and
`Directory.Build.props` (shared TFM, nullable, implicit usings, analyzers) at `backend/`.
**Consequences:** Bump a version in one place; consistent compiler settings; csproj files stay minimal.

## ADR-0009 — Local infra via Docker Compose

**Context:** Need PostgreSQL, object storage, and an email sink for development.
**Decision:** `infra/docker/docker-compose.yml` provides **PostgreSQL 16**, **MinIO**, and
**Mailpit** (SMTP catcher + UI). Secrets/ports via `.env` (`.env.example` committed).
**Consequences:** Reproducible local env; no local installs beyond Docker; data lives in named volumes.

## ADR-0010 — Payments: provider-agnostic abstraction (provider TBD by research)

**Context:** Charge patients online / send payment links; El Salvador provider landscape unknown.
**Decision (interim):** Build an `IPaymentProvider` abstraction (charge, create payment link,
handle webhook). Choose the concrete provider(s) after a **research task** in Phase 7
(candidates: Wompi/Banco Agrícola, Tilopago, Kushki, Paymentez, Xomipay, Mercado Pago, Stripe
availability in SV). **Status:** provider selection **Deferred** to Phase 7.
**Consequences:** No lock-in; can support multiple providers; must design idempotent webhooks.

## ADR-0011 — Background notifications: durable job/outbox + IHostedService

**Context:** Need scheduled reminders ("appointment coming soon") and event notifications.
**Decision:** Persist notification jobs in a durable **outbox/jobs table**; a custom `IHostedService`
worker polls and dispatches via `IEmailSender`. No external scheduler library (per native preference).
**Consequences:** Reliable across restarts; simple to operate; we implement retry/backoff ourselves.

## ADR-0012 — Testing: xUnit + Shouldly + Testcontainers

**Context:** Need unit and integration tests, including tenant isolation and RLS.
**Decision:** **xUnit** + **Shouldly** for assertions; **Testcontainers** (real PostgreSQL) for
integration tests; `WebApplicationFactory` for endpoint tests. Avoid FluentAssertions (v8 licensing).
**Consequences:** Real DB behavior in tests (RLS, EF), readable assertions, CI-friendly.

## ADR-0013 — Audit Logging & Data Retention

**Context:** As a multitenant medical platform, MediWay must track who created, modified, deleted,
or accessed clinical records and security state, without leaking patient PII into audit payloads or
violating tenant isolation.
**Decision:**
- Persist append-only audit entries in `audit_logs` (nullable `TenantId`: tenant-scoped for clinic
  actions, `null` for platform/anonymous auth events) protected by EF Core global query filters,
  PostgreSQL Row-Level Security (`ENABLE` + `FORCE`), and `REVOKE UPDATE` on `mediway_app`.
- Capture domain entity mutations automatically inside `MediWayDbContext.SaveChanges` recording
  **property names only** (never values) in `ChangedFields`; capture non-EF security/access events
  (`Auth.LoginSucceeded/Failed`, `Auth.TokenRefreshed`, `Auth.LoggedOut`, `User.Created`,
  `Document.Downloaded`) explicitly via `IAuditLogger`.
- Expose a read-only, paged, filterable query endpoint (`GET /api/v1/audit-logs`, `TenantAdminOrAbove`).
- Keep clinical records on logical delete only (never auto-purged); make audit-log retention pruning
  (`AuditRetentionWorker`, default 7 years / 2,555 days) **opt-in** via `AuditRetention:EnableAutomaticPruning`.
**Consequences:** Strong compliance posture with zero PII duplication in audit logs; operators
retain explicit control over retention pruning and archival (see `docs/data-retention.md`).

## ADR-0014 — Observability (Native Diagnostics + OpenTelemetry)

**Context:** Production operations and performance profiling require correlated structured logs,
distributed traces (HTTP → CQRS → PostgreSQL), latency/error metrics, and machine-readable
health/readiness probes, without leaking medical PII or coupling modules to a vendor SDK.
**Decision:**
- Emit custom spans and metrics in `MediWay.SharedKernel` using native `ActivitySource` and `Meter`
  (`MediWayTelemetry`) plus an outermost CQRS `TelemetryPipelineBehavior<,>` (zero third-party
  logging/telemetry dependencies in SharedKernel or feature modules).
- Wire **OpenTelemetry** only in the `MediWay.Api` host (ASP.NET Core, HttpClient, Runtime,
  `Npgsql`, and `MediWay.Application` sources/meters) with opt-in OTLP (`Observability:OtlpEndpoint`)
  and Console exporters, plus native `AddJsonConsole` outside Development.
- Standardize request correlation via `CorrelationIdMiddleware` (`X-Correlation-ID`, sanitized
  against log injection) shared across logs, `ProblemDetails`, and `audit_logs.CorrelationId`,
  and enrich authenticated spans/scopes with opaque `TenantId`/`ActorUserId` UUIDs only.
- Return structured JSON payloads from `/health` and `/ready` via `HealthCheckResponseWriter`.
**Consequences:** Portable OTLP telemetry (Grafana/Jaeger/Datadog/Aspire) with zero overhead when
no collector is configured, and strict PII isolation across all telemetry signals (see
`docs/observability.md`).

## ADR-0015 — Backups, DR & Pre-Deploy Expand-and-Contract Migrations

**Context:** Medical records require verifiable backups, strict key separation, and zero-downtime
schema evolution without giving the runtime API DDL privileges.
**Decision:**
- Keep runtime containers (`backend/Dockerfile`, `frontend/Dockerfile`) least-privilege and
  read-only where possible; never auto-migrate on API startup.
- Apply EF Core migrations in an explicit pre-deploy step (`infra/scripts/deploy-migrate.sh`) as
  DB owner using expand-and-contract rules so both Blue and Green (or rolling N-1/N) API replicas
  remain compatible with the schema.
- Back up PostgreSQL via WAL/PITR + checksummed `pg_dump -Fc` (`infra/scripts/backup-postgres.sh`),
  replicate encrypted S3 blobs (`infra/scripts/backup-storage.sh`), back up
  `Security:FieldEncryptionKey` independently in KMS, and verify post-restore RLS across all 10
  tenant tables in `infra/scripts/restore-postgres.sh`.
**Consequences:** Safe rolling and blue/green deployments with instant app-level rollback, and
repeatable DR drills that verify tenant isolation survives restore (see `docs/deployment-and-dr.md`).

---

_Decision log for defaults not requiring a full ADR: file-scoped namespaces; Guid keys; versioned
routes (`/api/v1`); ProblemDetails for errors; CORS allow-list from config._
