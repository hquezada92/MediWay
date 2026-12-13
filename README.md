# MediWay

A **multitenant** medical-practice platform. Doctors manage patients, patient files,
appointments, prescriptions and history; medics charge patients and send appointment /
payment notifications. Because the data is medical and personal, **security and tenant
isolation are first-class concerns**.

> Source of truth for scope: [`MediWayDevGuide.md`](./MediWayDevGuide.md)
> Plan & progress: [`ROADMAP.md`](./ROADMAP.md)
> Design: [`docs/architecture.md`](./docs/architecture.md) · Decisions: [`docs/decisions.md`](./docs/decisions.md)

---

## Tech stack

| Area | Choice |
|---|---|
| Backend | .NET 10 (LTS), Minimal APIs, modular clean architecture |
| Data | EF Core 10 + PostgreSQL (shared DB, `TenantId` + Row-Level Security) |
| Auth | ASP.NET Core Identity + JWT bearer, claims/roles |
| Patterns | Custom CQRS dispatcher (no MediatR), Result/Response pattern, FluentValidation, hand-written mapping |
| Files | MinIO (S3-compatible) + app-level encryption |
| Docs | Native OpenAPI + Scalar UI |
| Frontend | Angular (latest stable, standalone + signals) — separate app under `frontend/` |
| Ops | Docker Compose dev stack, GitHub Actions CI |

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

## Getting started (backend)

```bash
# 1. Start the local infrastructure (Postgres, MinIO, Mailpit)
cp infra/docker/.env.example infra/docker/.env
docker compose -f infra/docker/docker-compose.yml up -d

# 2. Restore & build
dotnet build backend/MediWay.sln

# 3. Run the API (OpenAPI/Scalar UI at /scalar/v1)
dotnet run --project backend/src/MediWay.Api
```

## Status

🚧 **Phase 0 — Foundations** (scaffolding). See [`ROADMAP.md`](./ROADMAP.md) for the full plan.
