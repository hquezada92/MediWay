# MediWay — Backups, Disaster Recovery & Deployment Strategy

Operational blueprint for backing up MediWay's data stores, evolving the PostgreSQL schema without
downtime, and deploying new releases safely.

---

## 1. Recovery Objectives (Baseline Targets)

| Store | Primary mechanism | Target RPO | Target RTO |
|---|---|---|---|
| **PostgreSQL** (`mediway`) | Managed WAL/PITR archiving + daily encrypted `pg_dump -Fc` (`infra/scripts/backup-postgres.sh`) copied off-site | **≤ 15 min** (PITR) / **≤ 24 h** (logical dump only) | **≤ 60 min** |
| **Object storage** (`mediway-docs` S3/MinIO) | Bucket versioning + cross-region replication or scheduled `infra/scripts/backup-storage.sh` sync | **≤ 15 min** (CRR) / **≤ 24 h** (sync) | **≤ 60 min** |
| **Encryption keys** (`Security:FieldEncryptionKey`) | KMS / Secrets Manager with multi-region backup & restricted break-glass escrow | **0** (immutable versioned key) | **≤ 15 min** |

> **Critical Warning:** Patient PII columns (`Email`, `Phone`, `NationalId`) and all uploaded S3
> documents are encrypted with `Security:FieldEncryptionKey` (AES-256-GCM). **If this key is lost,
> database and storage backups cannot be decrypted.** Store and back up the key in an independent
> KMS/vault separate from the database and S3 backup bucket.

---

## 2. Backup & Restore Procedures

### PostgreSQL
- **Automated logical backup:**
  ```bash
  PGHOST=db.internal PGDATABASE=mediway PGUSER=mediway PGPASSWORD=... \
    BACKUP_DIR=/var/backups/mediway \
    BACKUP_S3_URI=s3://mediway-backups-dr/postgres \
    ./infra/scripts/backup-postgres.sh
  ```
  Produces a compressed custom-format dump (`mediway-pg-YYYYMMDDTHHMMSSZ.dump`, mode `0600`) plus
  a `.sha256` checksum, optional GPG encryption (`BACKUP_GPG_RECIPIENT`), and 30-day local pruning.
- **Restore & verification drill (run monthly against a staging/throwaway DB):**
  ```bash
  PGHOST=db-staging.internal PGDATABASE=mediway_drill PGUSER=mediway PGPASSWORD=... \
    ./infra/scripts/restore-postgres.sh /path/to/mediway-pg-YYYYMMDDTHHMMSSZ.dump --confirm
  ```
  The script verifies the `.sha256` checksum, restores atomically (`--single-transaction`), re-asserts
  `mediway_app` grants + `REVOKE UPDATE ON audit_logs`, and **fails loudly** if any of the 10
  tenant-owned tables lacks `ENABLE` + `FORCE ROW LEVEL SECURITY`.

### S3 / MinIO Document Storage
- Enable **S3 Versioning** and **Default SSE** (in addition to MediWay's app-level AES-256-GCM
  encryption) plus **Object Lock (Compliance/Governance)** on the backup bucket.
- Run `infra/scripts/backup-storage.sh` on a daily schedule (or configure native S3 Cross-Region
  Replication / MinIO site replication).

---

## 3. Database Migration Strategy (Zero-Downtime Expand-and-Contract)

1. **Never auto-migrate from the runtime API container:**
   - The runtime API connects as the least-privilege role `mediway_app` (cannot alter tables or
     bypass RLS), and multi-replica startup races are unsafe.
2. **Pre-deploy migration step:**
   - Run `infra/scripts/deploy-migrate.sh` (using owner credentials `MEDIWAY_DB`) or generate an
     idempotent SQL script (`./infra/scripts/deploy-migrate.sh --script-only`) for DBA review
     before shifting traffic to the new release.
3. **Expand-and-contract rules for rolling & blue/green deploys:**
   - **Expand (Release N):** Add new nullable columns, new tables (always with RLS + `mediway_app`
     grants), or new indexes (`CONCURRENTLY` for very large production tables) while remaining
     backward-compatible with Release N-1.
   - **Deploy & backfill (Release N):** Roll out the new API containers; both N-1 and N operate
     cleanly against the expanded schema.
   - **Contract (Release N+1):** Drop obsolete columns/tables only after Release N-1 is fully
     retired and rollback no longer depends on them.
   - **Destructive rollback rule:** Never run `ef database update <older>` automatically in
     production (dropping tables/columns destroys clinical data). Roll back the **application
     image** to N-1 against the backward-compatible expanded schema; restore from backup only for
     catastrophic data corruption.

---

## 4. Blue/Green & Rolling Deployment Flow

Production containers are defined in `backend/Dockerfile`, `frontend/Dockerfile` (Nginx with CSP &
immutable asset caching), and `infra/docker/docker-compose.prod.yml`.

### Rolling Deployment (zero downtime)
1. Build and scan immutable images tagged by Git SHA (`mediway-api:<sha>`, `mediway-web:<sha>`).
2. Run pre-deploy migrations (`infra/scripts/deploy-migrate.sh`) using owner credentials.
3. Start new `api` replica(s); wait until `GET /ready` returns `200 OK` (`checks.database.status == "Healthy"`).
4. Shift load-balancer traffic to the new replica(s) and send `SIGTERM` to old replicas (`stop_grace_period: 30s` drains in-flight requests cleanly).
5. Roll out `web` (`index.html` is served with `Cache-Control: no-store`, while hashed JS/CSS bundles are cached immutably so clients transition cleanly).

### Blue/Green Deployment (instant cutover & rollback)
1. Provision the **Green** environment (`api-green`, `web-green`) alongside live **Blue**, pointing at the expanded schema.
2. Run smoke checks against Green (`/health`, `/ready`, login + tenant-scoped read).
3. Flip the ingress/reverse proxy upstream from Blue → Green.
4. Monitor error rates, latency (`mediway.cqrs.request.duration`), and `audit_logs` for 15–30 minutes.
5. Keep Blue warm during the soak window for instant single-switch rollback; decommission Blue once stable.

### Background Workers on Multiple Replicas
- `NotificationWorker` uses unique `DedupeKey` constraints (`IX_notifications_DedupeKey`) for
  coming-soon reminders; when running >1 API replica in production, either run background workers
  on a single dedicated worker replica or coordinate pending-notification claims with PostgreSQL
  `FOR UPDATE SKIP LOCKED`.
