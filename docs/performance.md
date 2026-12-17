# MediWay — Performance, Indexing & Caching

Summary of Phase 9 query profiling, indexing, pagination, and tenant-safe caching controls.

## 1. Query Profiling & N+1 Eliminations

All read endpoints use `AsNoTracking()` and project/page in PostgreSQL. Profiling uncovered and
fixed the following bottlenecks:

| Area | Before | After |
|---|---|---|
| `NotificationWorker.CreateComingSoonAsync` | Ran 3 queries per upcoming appointment inside a loop (dedupe check + template lookup + patient lookup = `3×N` queries every 20s) and missed `!a.IsDeleted`. | Fetches template once, batch-loads existing dedupe keys in 1 query, batch-loads patients in 1 query (4 queries total regardless of batch size), and filters `!a.IsDeleted`. |
| `ListAppointmentsQueryHandler` | Ran `CountAsync()` with `.Include(a => a.Tests)` attached and loaded collection nav via a single Cartesian JOIN. | Runs `CountAsync()` on the filtered base query, then fetches the page with `.Include(a => a.Tests).AsSplitQuery()`. |
| `ListPrescriptionsQueryHandler` | Single JOIN over `prescription_items`. | Added `.AsSplitQuery()` on `.Include(p => p.Items)`. |
| `AppointmentHistoryService.GetPatientHistoryAsync` | Unclamped `page`/`pageSize`; executed a `Document` query even when the page had 0 appointments. | Clamps `page >= 1`, `pageSize` in `1..100`, and short-circuits the `Document` query when `ids.Count == 0`. |
| `ListUsersQueryHandler` | Executed `IdentityUserRole`/`ApplicationRole` join even when the page had 0 users. | Short-circuits the role join when `userIds.Count == 0`. |

## 2. Indexing Audit (`AddPerformanceIndexes` Migration)

Every tenant-owned table starts composite indexes with `"TenantId"` so PostgreSQL can satisfy both
RLS predicates and application filters via a single B-tree range scan:

| Table | Index | Query served |
|---|---|---|
| `patients` | `(TenantId, CreatedAt)` | `GET /api/v1/patients?sortBy=created` |
| `appointments` | `(TenantId, ScheduledAt)` | `GET /api/v1/appointments?from=&to=` |
| `appointments` | `(Status, ScheduledAt)` | `NotificationWorker` 48h upcoming reminder scan |
| `notifications` | `(TenantId, CreatedAt)` | `GET /api/v1/notifications` (newest-first) |
| `payments` | `(TenantId, CreatedAt)` | `GET /api/v1/billing/payments` (newest-first) |
| `payments` | `(TenantId, AppointmentId)` | Appointment-linked payment lookups |
| `AspNetUsers` | `(TenantId, Email)` | `GET /api/v1/users` (tenant-scoped, ordered by email) |
| `refresh_tokens` | `(ExpiresAt)` | Expired token retention cleanup |

## 3. Pagination Audit

Every collection endpoint is bounded:
- `PagedQuery`-backed endpoints (`patients`, `patient-files`, `documents`, `appointments`,
  `notifications`, `payments`, `tenants`, `users`) clamp `Page >= 1` and `PageSize` to `1..100`
  (default `20`).
- `GET /api/v1/patients/{patientId}/history` clamps `page >= 1` and `pageSize` to `1..100` (default `20`).
- `GET /api/v1/audit-logs` clamps `page >= 1` and `pageSize` to `1..200` (default `50`).
- Small bounded lookup collections (`GET /api/v1/notification-templates` = 6 enum kinds;
  `GET /api/v1/appointments/{id}/prescriptions` = single appointment's prescriptions).

## 4. Tenant-Safe Caching

`ITenantCache` (`MemoryTenantCache`, backed by native `IMemoryCache`) enforces strict tenant
namespacing:
- Tenant-scoped entries are prefixed `t:{tenantId:N}:{key}`. If no tenant context is active and
  `IgnoreTenantFilter` is false, caching is **bypassed (fail-closed)** so data can never leak
  across tenants.
- Truly global metadata (`NotificationTemplate` list) uses explicit `GetOrCreateGlobalAsync`
  (`g:notification-templates`, 5-minute TTL) and invalidates immediately via `RemoveGlobal` on
  `UpdateTemplateCommandHandler`.
- Patient PII and decrypted documents are **never** cached in shared process memory.
- When scaling horizontally beyond one API instance, swap `MemoryTenantCache` for a Redis-backed
  `ITenantCache` implementation using the same key-prefix rules.
