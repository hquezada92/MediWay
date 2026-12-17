# MediWay Frontend (Angular)

Angular **22** (standalone components + signals) single-page app for MediWay. Talks only to the
versioned backend API (`/api/v1/...`).

## Status (Phase 8 & 9 — complete)

- ✅ Scaffold (standalone, lazy routes, production `ng build` clean, Nginx container in `Dockerfile`).
- ✅ Core auth: `AuthService` (login/refresh/logout, JWT claim decoding → `user` signal with
  roles + `tenant_id`), `authInterceptor` (Bearer attach + 401 refresh + retry),
  `authGuard` + `roleGuard(...)`.
- ✅ Feature modules: **Patients**, **Appointments** (with required tests + prescriptions),
  **Files** (encrypted document upload/download), **History** (patient timeline + aggregate detail),
  **Notifications** (history + AppAdmin template editor), **Billing** (payments + hosted links),
  and **Tenants / Users admin**.
- ✅ Tests: Vitest unit smoke (`npx ng test --watch=false`) and Playwright E2E smoke (`npx playwright test`).
- ✅ `environment.apiUrl` → `http://localhost:5080` (backend CORS allows `http://localhost:4200`).

## Prerequisites

- Node LTS (this repo was built with Node v26.15.0). If not on your PATH:
  ```bash
  export PATH="$HOME/.local/node-v26.15.0-linux-x64/bin:$PATH"   # or install Node LTS via dnf/nvm
  ```

## Run (dev)

```bash
# backend (separate terminal)
cd ../infra/docker && docker compose up -d
cd ../../backend && dotnet run --project src/MediWay.Api

# frontend
npm install
npx ng serve            # http://localhost:4200
```

Dev logins (seeded): `admin@mediway.local` (AppAdmin), `admin@democlinic.local` (TenantAdmin),
`doctor@democlinic.local` / `doctor@secondclinic.local` (Doctor) — password `MediWay#Dev1`.

## Build / test

```bash
npx ng build --configuration production   # production bundle -> dist/mediway-web/browser
npx ng test --watch=false                 # unit tests (Vitest)
npx playwright test                       # e2e smoke (needs the dev stack: API :5080, frontend :4200)
```

### e2e (Playwright)

Specs live in `e2e/` (auth redirect, bad login, doctor role gating + tenant-scoped patients,
admin nav + `/tenants`, tenant admin `/users`). The dev backend must already be running
(API on `http://localhost:5080`); Playwright reuses an existing frontend dev server
(`reuseExistingServer` locally) and starts one via `npm run start` otherwise.

## Conventions

- Standalone components; lazy-load feature routes.
- State via signals; HTTP via `HttpClient` + `authInterceptor`.
- Guard routes with `authGuard` / `roleGuard(...)` mirroring backend policies.
- Keep API base URL in `src/environments/environment.ts`.
