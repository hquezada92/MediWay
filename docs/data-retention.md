# MediWay — Audit Logging & Data-Retention Policy

This document defines what MediWay records in its audit trail, how it prevents PII leakage and
tampering, and how long each category of data is retained.

## 1. Audit Trail Scope

MediWay maintains an append-only per-tenant audit log in PostgreSQL (`audit_logs`):

### Automatic mutation capture (`MediWayDbContext.SaveChanges`)
Every create, update, and logical/physical delete on domain aggregates (`Patient`, `PatientFile`,
`Document`, `Appointment`, `AppointmentTest`, `Prescription`, `PrescriptionItem`, `Payment`,
`NotificationTemplate`, `Tenant`) automatically records an `AuditLog` row in the same database
transaction:
- `TenantId`, `OccurredAt` (UTC), `ActorUserId`, `ActorEmail`
- `Action` (`<EntityType>.Created`, `<EntityType>.Updated`, `<EntityType>.Deleted`)
- `EntityType`, `EntityId`
- `ChangedFields` (for updates: sorted, comma-separated **property names only**)
- `CorrelationId` (`HttpContext.TraceIdentifier`) and `IpAddress`

High-churn internal tables (`AuditLog`, `RefreshToken`, `Notification`) are excluded from automatic
EF capture so the trail stays actionable; authentication lifecycle events are captured explicitly.

### Explicit security & clinical-access events (`IAuditLogger`)
- `Auth.LoginSucceeded` — successful sign-in (scoped to the user's tenant, or `null` for `AppAdmin`)
- `Auth.LoginFailed` — failed sign-in (`reason=unknown_account`, `inactive_account`, or `invalid_password`)
- `Auth.TokenRefreshed` — refresh-token rotation
- `Auth.LoggedOut` — refresh-token revocation
- `User.Created` — admin creation of a staff account (records assigned role)
- `Document.Downloaded` — app-mediated decryption and download of a clinical document

## 2. Privacy & Tamper-Resistance Controls

- **Zero patient PII in `audit_logs`:**
  - `ChangedFields` records **column names only** (never before/after values, encrypted or plaintext).
  - `Document.Downloaded` records `patientFileId`, `contentType`, and `sizeBytes` — never the file name (which could contain patient names or diagnoses).
  - `Auth.LoginFailed` for unknown accounts never persists the raw submitted email or password.
- **Tenant isolation (defense-in-depth):**
  - EF Core global query filter: `IgnoreTenantFilter || (CurrentTenantId != null && e.TenantId == CurrentTenantId)`.
  - PostgreSQL **Row-Level Security** (`ENABLE` + `FORCE` + `tenant_isolation` policy). Platform rows (`TenantId IS NULL`) are invisible to tenant-scoped roles because `NULL = uuid` is falsy.
- **Append-only immutability:**
  - Migration `AddAuditLogs` revokes `UPDATE` on `audit_logs` from the least-privilege runtime role `mediway_app`.
  - The API exposes **read-only** access (`GET /api/v1/audit-logs`, restricted to `TenantAdminOrAbove`); no update or delete endpoints exist.

## 3. Data-Retention Policy

| Data category | Storage | Retention baseline | Deletion mechanism |
|---|---|---|---|
| **Clinical records** (`patients`, `patient_files`, `documents`, `appointments`, `prescriptions`, encrypted blobs) | PostgreSQL + S3 object storage | **Minimum 7 years** (or longer per El Salvador medical-record regulations / clinic policy) | Logical delete (`IsDeleted = true`, `DeletedAt`) only. **Never auto-purged.** Physical erasure requires a formal tenant-approved retention/legal-hold workflow. |
| **Billing records** (`payments`) | PostgreSQL | **Minimum 7–10 years** (tax/accounting compliance) | Logical delete only; never auto-purged. |
| **Audit logs** (`audit_logs`) | PostgreSQL | **Default 7 years (2,555 days)** (`AuditRetention:AuditLogRetentionDays`) | Append-only during normal operation. Opt-in background pruning (`AuditRetentionWorker`) runs **only** when `AuditRetention:EnableAutomaticPruning = true`, deleting rows strictly older than the cutoff in bounded batches (`BatchSize = 500`). Archive to cold encrypted storage before enabling pruning. |
| **Notifications** (`notifications`) | PostgreSQL | **90–365 days** operational window | Eligible for periodic archival/cleanup once delivered or terminal. |
| **Refresh tokens** (`refresh_tokens`) | PostgreSQL | **30 days** post-expiry/revocation | Safe to prune expired/revoked rows periodically; hashes only, no plaintext tokens. |

## 4. Configuration (`appsettings.json`)

```json
"AuditRetention": {
  "AuditLogRetentionDays": 2555,
  "EnableAutomaticPruning": false,
  "PruningIntervalHours": 24,
  "BatchSize": 500
}
```

Operators enabling automatic pruning in production should first configure an encrypted archival
export (e.g., monthly `pg_dump` or `COPY` of rows approaching the retention cutoff to immutable
object storage with WORM/Object Lock).
