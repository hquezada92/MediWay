# MediWay Frontend (Angular)

The Angular SPA lives here. It is scaffolded in **Phase 8** of the [ROADMAP](../ROADMAP.md)
(and incrementally alongside backend phases once the API surface exists).

## Planned setup

- Latest stable Angular, **standalone components + signals**
- Core services: JWT auth (guard + interceptor with refresh), claim/role-based route & UI guards,
  tenant-aware context, normalized HTTP error handling
- Feature modules mirroring the backend: Auth, Tenants (admin), Patients, Patient Files,
  Appointments, History, Notifications, Billing
- Talks only to the versioned REST API (`/api/v1/...`)

## Prerequisites (not yet installed on this machine)

- Node.js LTS + npm

> When ready: `npm create angular@latest` (or `ng new`) into this folder, then wire the core
> services above. Keep it a separate deployable from the backend.
