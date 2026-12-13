# MediWay — Architecture

This document describes the backend architecture and cross-cutting conventions. It is the
reference for how modules are built so the codebase stays consistent over many sessions.

## 1. Style: modular monolith + clean architecture

The backend is a **modular monolith**: one deployable .NET 10 host, but features are split into
**modules** that are separate projects with enforced boundaries. Each module contains its own
domain + application logic and exposes endpoints; a single composition root (`MediWay.Api`) wires
everything together and owns cross-cutting infrastructure concerns.

Why a modular monolith: it matches "each feature can be a module", keeps a small ops footprint for
a first deployment, and still lets us extract a module to a service later if needed.

### Project/dependency graph

```
                ┌─────────────────────────┐
                │       MediWay.Api        │  (host / composition root, Minimal API endpoints)
                └───────────┬─────────────┘
        references all      │            references
   ┌───────────────┬────────┴────────┬───────────────┐
   ▼               ▼                 ▼               ▼
 Modules/*   MediWay.Infrastructure        MediWay.SharedKernel
   │               │  (DbContext, tenancy,          ▲  ▲
   │               │   storage, email, crypto)      │  │
   └───────────────┴────────────► SharedKernel ◄────┘  │
                  Infrastructure ─► Identity module ───┘
```

- **MediWay.SharedKernel** — no dependency on modules or EF. Building blocks only.
- **Modules/\*** — depend on SharedKernel (+ EF Core for entity configurations). The Identity
  module additionally depends on ASP.NET Identity EF Core.
- **MediWay.Infrastructure** — depends on SharedKernel and the Identity module (for the
  `IdentityDbContext` base). Owns the `MediWayDbContext`, tenant resolution, storage/email/crypto.
- **MediWay.Api** — depends on Infrastructure + all modules; composes DI, middleware, endpoints.

> Rule: **modules never reference each other.** Cross-module needs go through SharedKernel
> abstractions or domain events (added later). This keeps boundaries clean.

## 2. Modules

| Module | Responsibility | Key aggregates (initial) |
|---|---|---|
| **Tenancy** | Tenant lifecycle (app-admin only), tenant resolution | `Tenant` |
| **Identity** | Users, roles, claims, JWT auth, doctor/helper accounts | `ApplicationUser`, `ApplicationRole` |
| **Patients** | Patient CRUD (logical delete), search | `Patient` |
| **PatientFiles** | Patient file + documents (secure upload) | `PatientFile`, `Document` |
| **Appointments** | Scheduling, tests, prescriptions, cancel/reschedule | `Appointment`, `Prescription` |
| **Notifications** | Types, rules, email delivery, scheduler, history | `NotificationType`, `Notification` |
| **Billing** | Payments, payment links, provider integration | `Payment` |

### Inside a module (feature-folder layout)

```
MediWay.Modules.<Name>/
├── Domain/           # entities, value objects, domain events, enums
├── Application/      # CQRS commands/queries + handlers, DTOs, validators, mappings
│   ├── <Feature>/    # one folder per feature (e.g. Patients/Create)
├── Infrastructure/   # EF configurations, repositories/adapters specific to the module
└── Endpoints/        # Minimal API endpoint definitions (MapXxxEndpoints extension)
```

## 3. Request flow (custom CQRS, no MediatR)

```
HTTP → Minimal API endpoint → build request (command/query) → ISender.SendAsync(request)
     → Dispatcher resolves IRequestHandler<TReq,TRes> from DI
     → runs IPipelineBehavior chain (validation, logging, [tx], ...) around the handler
     → handler executes domain/persistence logic → returns Result<T>
     → endpoint maps Result<T> → HTTP (200/201/400/404/403/...) via a helper
```

- `IRequest<TResponse>` / `IRequestHandler<TRequest,TResponse>` are our own abstractions.
- `ISender` implementation (`Dispatcher`) resolves handlers through `IServiceProvider`.
- `IPipelineBehavior<TRequest,TResponse>` provides cross-cutting concerns (e.g. `ValidationBehavior`
  using FluentValidation). Behaviors are composed in registration order.
- Handlers, validators and behaviors are registered by assembly scanning at startup.

## 4. Response pattern (`Result`)

Handlers and services return `Result` / `Result<T>` instead of throwing for expected failures.
`Result` carries `IsSuccess`, a value, and a list of errors (code + message). Endpoints translate a
`Result` into the correct HTTP status. Unexpected errors bubble to a global exception handler that
produces RFC 7807 **ProblemDetails**.

## 5. Multi-tenancy

- Strategy: **shared database, shared schema**, discriminator column **`TenantId`**.
- Every tenant-owned entity implements `ITenantEntity { Guid TenantId }`.
- `ITenantContext` exposes the current `TenantId` (resolved from the JWT `tenant_id` claim;
  a header/claim fallback can be added). An app-admin can enter a **tenant-bypass** mode.
- `MediWayDbContext` applies **EF global query filters** so queries are tenant-scoped by default,
  and sets `TenantId` on `SaveChanges` for new entities.
- **Defense-in-depth:** PostgreSQL **Row-Level Security** policies keyed on a session variable
  (`SET app.tenant_id = ...`) so even a buggy query cannot cross tenants. (Added via migration in Phase 0/1.)

## 6. Persistence conventions

- **Logical delete:** entities implement `ISoftDeletable { bool IsDeleted; DateTimeOffset? DeletedAt }`;
  a global query filter hides soft-deleted rows.
- **Audit:** `AuditableEntity { CreatedAt, CreatedBy, UpdatedAt, UpdatedBy }` set in `SaveChanges`.
- **Keys:** `Guid` (v7 where possible) primary keys.
- **Entity configuration:** each module ships `IEntityTypeConfiguration<T>`; the DbContext applies
  configurations from all module assemblies (provided by `IModuleAssemblies`).
- **Migrations:** EF Core migrations live in Infrastructure, run against the shared DB; startup
  project is `MediWay.Api`.

## 7. Security

- **Transport:** HTTPS everywhere (TLS terminated at host/reverse proxy).
- **AuthN:** JWT bearer; short-lived access tokens + rotating refresh tokens (Phase 1).
- **AuthZ:** claim/role-based policies per feature; tenant isolation enforced twice (EF + RLS).
- **PII at rest:** sensitive fields encrypted via EF **value converters** (AES-GCM); keys from
  ASP.NET Data Protection / a key provider (later: KMS/vault). Decide the field list per module.
- **Documents:** uploaded files are **encrypted before storage** in MinIO; type/size allow-list;
  optional virus scan hook; downloads via short-lived signed URLs; never served from disk directly.
- **Secrets:** configuration via environment/user-secrets; `.env` never committed (`.env.example` only).
- **Headers/hardening:** CORS allow-list, HSTS, anti-clickjacking, rate limiting on public endpoints.

## 8. API & documentation

- Minimal APIs grouped per module (`/api/<resource>`), versioned (`/api/v1/...`) from the start.
- Native **Microsoft.AspNetCore.OpenApi** produces the OpenAPI document; **Scalar** serves the UI
  (`/scalar/v1`). Endpoints carry metadata (tags, summaries, `RequireAuthorization`).
- Consistent error shape via ProblemDetails; consistent paging shape for list endpoints.

## 9. Background work & notifications

- Scheduled notifications (e.g. "appointment coming soon") use a **durable job/outbox table** +
  an `IHostedService` worker (custom, no external scheduler library).
- Event-driven notifications are triggered from module handlers; delivery goes through an
  `IEmailSender` abstraction (SMTP/Mailpit in dev; provider-swappable later).

## 10. Configuration & environments

- `appsettings.json` + `appsettings.Development.json`; secrets via env vars / user-secrets.
- Connection strings, JWT settings, MinIO settings, CORS origins are configuration-driven.
- Local infra via `infra/docker/docker-compose.yml` (Postgres, MinIO, Mailpit).

## 11. Testing strategy

- **Unit:** handlers, validators, domain logic, Result mapping (xUnit + Shouldly).
- **Integration:** WebApplicationFactory + **Testcontainers** (real Postgres) for endpoints,
  EF behavior, tenant isolation, RLS.
- **Frontend:** unit + e2e (Playwright) once Angular is scaffolded.
- CI runs build + tests + OpenAPI generation on every push/PR.

## 12. Frontend (Angular) — high level

- Separate app in `frontend/`, latest stable Angular, **standalone components + signals**.
- Core services: auth (JWT), HTTP interceptors (attach token, refresh, error normalize),
  claim/role-based guards for routes and UI elements.
- Feature modules mirror backend modules; tenant-aware context.
- Communicates only through the versioned REST API.

## 13. Naming & conventions

- Namespaces match folder paths, file-scoped namespaces.
- One type per file where practical; DTOs suffixed by intent (`PatientResponse`, `CreatePatientRequest`).
- Commands `Verb+Noun` (`CreatePatient`), queries `Get/List/Search+Noun`.
- Follow `.editorconfig`; keep warnings clean.
