# MediWay

A **multitenant** medical-practice platform. Doctors manage patients, patient files,
appointments, prescriptions and history; medics charge patients and send appointment /
payment notifications. Because the data is medical and personal, **security and tenant
isolation are first-class concerns**.

> Source of truth for scope: [`MediWayDevGuide.md`](./MediWayDevGuide.md)
> Plan & progress: [`ROADMAP.md`](./ROADMAP.md)
> Operations & API runbook: [`docs/runbook.md`](./docs/runbook.md)
> Design: [`docs/architecture.md`](./docs/architecture.md) · Decisions: [`docs/decisions.md`](./docs/decisions.md)
> Security & DR: [`docs/security-review.md`](./docs/security-review.md) · [`docs/data-retention.md`](./docs/data-retention.md) · [`docs/deployment-and-dr.md`](./docs/deployment-and-dr.md)
> Observability & Performance: [`docs/observability.md`](./docs/observability.md) · [`docs/performance.md`](./docs/performance.md)

---

## Tech stack

| Area | Choice |
|---|---|
| Backend | .NET 10 (LTS), Minimal APIs, modular clean architecture |
| Data | EF Core 10 + PostgreSQL (shared DB, `TenantId` + Row-Level Security) |
| Auth | ASP.NET Core Identity + JWT bearer, claims/roles |
| Patterns | Custom CQRS dispatcher (no MediatR), Result/Response pattern, FluentValidation, hand-written mapping |
| Files | S3-compatible object storage (LocalStack in dev, S3/MinIO in prod) + AES-256-GCM app-level encryption |
| Observability | Native `ActivitySource`/`Meter` + OpenTelemetry (OTLP/Console) + structured JSON logs + `X-Correlation-ID` |
| Docs | Native OpenAPI + Scalar UI (Development / opt-in) |
| Frontend | Angular 22 (standalone + signals, Vitest + Playwright) — separate app under `frontend/` |
| Ops | Dockerfiles, Docker Compose (dev + prod reference), backup/DR scripts, GitHub Actions CI + coverage gate |

## Repository layout (monorepo)

```
MediWay/
├── MediWayDevGuide.md     # original scope/spec
├── ROADMAP.md             # phased plan + progress (living document)
├── docs/                  # architecture, decisions (ADRs)
├── infra/docker/          # docker-compose dev stack (Postgres, MinIO, Mailpit)
├── backend/               # .NET 10 modular solution
│   ├── src/
│   │   ├── MediWay.SharedKernel/       # CQRS, Result, base entities, tenancy abstractions
│   │   ├── Modules/                    # Tenancy, Identity, Patients, PatientFiles,
│   │   │                               # Appointments, Notifications, Billing
│   │   ├── MediWay.Infrastructure/     # EF Core DbContext, tenancy, storage, email, crypto
│   │   └── MediWay.Api/                # Minimal API host / composition root
│   └── tests/
└── frontend/              # Angular app (added in the frontend phase)
```

## Prerequisites

- [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) (10.0.100+)
- Docker + Docker Compose (for PostgreSQL / MinIO / Mailpit)
- Node.js LTS + npm (only when working on the Angular frontend)

## Getting started (local dev)

```bash
# 1. Start local infrastructure (Postgres, LocalStack S3, Mailpit)
cp infra/docker/.env.example infra/docker/.env
docker compose -f infra/docker/docker-compose.yml up -d

# 2. Apply EF Core migrations (as DB owner)
MEDIWAY_DB="Host=localhost;Port=5432;Database=mediway;Username=mediway;Password=mediway_local_pwd" \
  ./infra/scripts/deploy-migrate.sh

# 3. Build, test & run the API (OpenAPI/Scalar UI at /scalar/v1 in Development)
dotnet build backend/MediWay.slnx
dotnet test backend/MediWay.slnx
dotnet run --project backend/src/MediWay.Api

# 4. Run the Angular frontend (separate terminal -> http://localhost:4200)
cd frontend && npm ci && npx ng serve
```

## Status

✅ **Phases 0–9 complete** (core features, Angular SPA, audit logging, observability, security review, performance/indexing, backups/DR, coverage gates & runbook). See [`ROADMAP.md`](./ROADMAP.md) for the full breakdown and backlog.
