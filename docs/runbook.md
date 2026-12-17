# MediWay — API Reference & Operations Runbook

Quick operational reference for running, monitoring, troubleshooting, and evolving MediWay in
staging and production.

## 1. Documentation Index

| Topic | Document |
|---|---|
| System architecture & module layout | [`docs/architecture.md`](./architecture.md) |
| Architecture Decision Records (ADR-0001..0015) | [`docs/decisions.md`](./decisions.md) |
| Audit logging & data-retention policy | [`docs/data-retention.md`](./data-retention.md) |
| Observability (logs, correlation IDs, OpenTelemetry) | [`docs/observability.md`](./observability.md) |
| Security review, OWASP ASVS & pen-test checklist | [`docs/security-review.md`](./security-review.md) |
| Performance, indexing & tenant-safe caching | [`docs/performance.md`](./performance.md) |
| Backups, DR, migrations & blue/green deploy | [`docs/deployment-and-dr.md`](./deployment-and-dr.md) |
| El Salvador payment provider research | [`docs/payments-el-salvador.md`](./payments-el-salvador.md) |

---

## 2. API Endpoint Catalog (`/api/v1`)

In `Development` (or when `OpenApi:Enabled = true`), interactive docs are served at `/scalar/v1`
and the OpenAPI JSON at `/openapi/v1.json`.

| Module | Base route | Policy | Key operations |
|---|---|---|---|
| **Probes** | `/health`, `/ready` | Anonymous | Liveness (process only) and readiness (PostgreSQL check), JSON output |
| **Auth** | `/api/v1/auth` | Anonymous (`/login`, `/refresh`), Authenticated (`/logout`) | Login, rotating refresh token, logout revocation |
| **Tenants** | `/api/v1/tenants` | `AppAdminOnly` | Tenant CRUD (logical delete) |
| **Users** | `/api/v1/users` | `TenantAdminOrAbove` | Create staff/doctor accounts with roles; list users in scope |
| **Patients** | `/api/v1/patients` | `DoctorOrAbove` | Patient CRUD (logical delete), paged name search, AES-GCM encrypted PII |
| **Patient Files & Docs** | `/api/v1/patient-files`, `/api/v1/documents` | `DoctorOrAbove` | File CRUD; encrypted document upload (MIME + magic-byte validated), app-mediated decrypt download, soft delete |
| **Appointments** | `/api/v1/appointments` | `DoctorOrAbove` | Schedule, filter/list, reschedule, cancel, complete, schedule follow-up (`next`), required tests, prescriptions |
| **History** | `/api/v1/patients/{id}/history`, `/api/v1/appointments/{id}/history-detail` | `DoctorOrAbove` | Paged patient appointment timeline + aggregate detail (tests, docs, prescriptions, notifications) |
| **Notifications** | `/api/v1/notifications`, `/api/v1/notification-templates` | `DoctorOrAbove` (history), `TenantAdminOrAbove` (list templates), `AppAdminOnly` (update templates) | Notification outbox history & template/auto-gen management |
| **Billing** | `/api/v1/billing/payments`, `/api/v1/billing/webhooks/{provider}` | `AnyAuthenticated` (payments), Anonymous signed webhook | Create payment + hosted link, send link, idempotent webhook reconciliation (dev mock endpoint only in `Development`) |
| **Audit Logs** | `/api/v1/audit-logs` | `TenantAdminOrAbove` | Read-only, paged, filterable per-tenant audit trail (`entityType`, `entityId`, `action`, `actorUserId`, `tenantId`, `from`, `to`) |

---

## 3. Quality Gates & Load Testing

```bash
# Backend build + unit & integration tests with Cobertura coverage
dotnet build backend/MediWay.slnx -c Release
dotnet test backend/MediWay.slnx -c Release --no-build \
  --collect:"XPlat Code Coverage" --results-directory backend/TestResults

# Enforce coverage gate (CI requires >= 55% merged lines excluding generated Migrations/)
python3 infra/scripts/check-coverage.py backend/TestResults --min-line-rate 55

# Frontend unit tests + production bundle
cd frontend && npx ng test --watch=false && npx ng build --configuration production

# Load tests against a running API (k6 preferred; bash+curl fallback included)
k6 run -e BASE_URL=http://localhost:5080 infra/loadtest/smoke.k6.js
# or:
BASE_URL=http://localhost:5080 ./infra/scripts/load-smoke.sh
```

---

## 4. Recommended Production Alerts

| Signal | Suggested threshold | Action |
|---|---|---|
| `GET /ready` non-200 | > 2 consecutive probes | Check PostgreSQL reachability, pool saturation, and `mediway_app` credentials |
| HTTP 5xx rate | > 1% over 5 minutes | Pivot by `CorrelationId` / `TraceId` in structured JSON logs and OTLP traces |
| `mediway.cqrs.request.duration` p95 | > 500 ms sustained | Inspect `Npgsql` trace spans and `pg_stat_statements` for slow queries |
| HTTP 429 rate on `/api/v1/auth/*` | Spike above baseline | Check `GET /api/v1/audit-logs?action=Auth.LoginFailed` for credential stuffing |
| `NotificationWorker` failures | Repeated error logs | Verify SMTP host/TLS credentials and inspect `notifications` with `Status = 'Failed'` |

---

## 5. Incident Playbooks

### A. API Fails to Start in Production
- Check logs for `StartupSecurityValidator`: verify `Jwt__Key` (≥ 32 bytes, non-dev) and `Security__FieldEncryptionKey` (base64 32 bytes, non-dev) are injected from the secrets manager.
- Verify `ConnectionStrings__MediWay` uses `mediway_app` with `SSL Mode=Require`.

### B. `/ready` Returns Unhealthy (`503`)
1. Confirm `/health` still returns `200` (process alive; issue is downstream DB).
2. Test PostgreSQL connectivity from the network segment and inspect connection limits (`pg_stat_activity`).
3. Verify no long-running migration lock (`__EFMigrationsHistory`) is blocking startup.

### C. Suspected Brute-Force or Unauthorized Access
1. Query `GET /api/v1/audit-logs?action=Auth.LoginFailed` (as `AppAdmin` for cross-tenant view, or `TenantAdmin` for a single clinic) and correlate by `IpAddress` / `CorrelationId`.
2. Confirm accounts hit 5-attempt lockout (`reason=locked_out`) and rate limiter returns `429`.
3. For compromised sessions, revoke active refresh tokens in `refresh_tokens` and rotate `Jwt__Key` if signing material is suspected compromised.

### D. Bad Release Rollback
1. Switch traffic back to the previous image tag / Blue environment (schemas follow expand-and-contract, so N-1 stays compatible — **never** run destructive down-migrations in production).
2. Capture logs by `CorrelationId` and OTLP trace IDs before decommissioning the faulty container.
3. For data corruption, execute the restore drill in [`docs/deployment-and-dr.md`](./deployment-and-dr.md) using `infra/scripts/restore-postgres.sh <dump> --confirm`.
