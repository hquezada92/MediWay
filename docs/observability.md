# MediWay — Observability

MediWay instruments logs, distributed traces, metrics, and health probes using native .NET
diagnostics (`ILogger`, `ActivitySource`, `Meter`) wired to OpenTelemetry in the API host.

## 1. Structured Logging & Correlation IDs

- **`CorrelationIdMiddleware`** (runs outermost in the HTTP pipeline):
  - Accepts an incoming `X-Correlation-ID` header if valid (`[A-Za-z0-9._-]`, max 64 chars — rejecting CRLF/injection payloads); otherwise uses the active OpenTelemetry `TraceId` (or ASP.NET `TraceIdentifier`).
  - Assigns the correlation ID to `HttpContext.TraceIdentifier` so **logs, `ProblemDetails` error responses, and `audit_logs.CorrelationId` share the exact same ID**.
  - Echoes `X-Correlation-ID` on every HTTP response.
  - Opens a structured logging scope containing `CorrelationId` and `TraceId`.
- **`TenantTelemetryMiddleware`** (runs right after `UseAuthentication()`):
  - Enriches the active `Activity` and logging scope with opaque `TenantId` (UUID or `"platform"`) and `ActorUserId` (UUID).
- **JSON Console Logging:**
  - Automatically enabled outside `Development` (or when `Observability:JsonConsoleLogs = true`) using native `AddJsonConsole` with UTC ISO-8601 timestamps and scopes enabled.

## 2. Distributed Tracing & Metrics (OpenTelemetry)

`MediWay.SharedKernel.Diagnostics.MediWayTelemetry` defines native telemetry sources so feature
modules stay decoupled from OpenTelemetry SDK packages:

| Signal | Source / Instrument | Details |
|---|---|---|
| **Traces** | `MediWay.Application` (`ActivitySource`) | `CQRS <RequestName>` spans emitted by `TelemetryPipelineBehavior` with `cqrs.request`, `cqrs.outcome`, `cqrs.error_code` |
| **Traces** | `Npgsql` (`ActivitySource`) | Automatic PostgreSQL query spans (useful for query profiling and N+1 detection) |
| **Traces** | ASP.NET Core & HttpClient | HTTP server/client spans; `/health` and `/ready` probes excluded to keep traces clean |
| **Metrics** | `mediway.cqrs.requests` (Counter) | Total CQRS commands/queries tagged by `request_name` and `outcome` (`success` \| `failure` \| `exception`) |
| **Metrics** | `mediway.cqrs.request.duration` (Histogram, ms) | CQRS execution latency tagged by `request_name` and `outcome` |
| **Metrics** | ASP.NET Core, HttpClient, .NET Runtime | Standard HTTP request rates/durations, GC, thread pool, and memory metrics |

## 3. Health & Readiness Probes

Both endpoints return machine-readable JSON (`HealthCheckResponseWriter`) without exposing stack
traces or connection strings:

- `GET /health` — **Liveness** (no dependency checks; fast 200 OK while the process is alive).
- `GET /ready` — **Readiness** (runs `DatabaseHealthCheck`; returns `status`, `totalDurationMs`, and per-check status under `checks.database`).

## 4. PII-Safety Rules for Telemetry

- Never log or attach patient PII (`FirstName`, `LastName`, `Email`, `Phone`, `NationalId`, clinical notes, document names, or request bodies) to log scopes, `Activity` tags, or metric labels.
- `TelemetryPipelineBehavior` logs only request type names, elapsed milliseconds, and error **codes** (not raw error strings or command properties).
- `TenantTelemetryMiddleware` records only opaque UUIDs (`TenantId`, `ActorUserId`).

## 5. Configuration (`appsettings.json` / Environment Variables)

```json
"Observability": {
  "ServiceName": "MediWay.Api",
  "OtlpEndpoint": "",
  "ConsoleExporter": false
}
```

To export traces, metrics, and logs to any OpenTelemetry Collector (Grafana Tempo/Loki/Prometheus,
Jaeger, Datadog, Honeycomb, Aspire Dashboard):

```bash
export Observability__OtlpEndpoint="http://otel-collector:4317"
```

Leaving `OtlpEndpoint` empty keeps exporters cleanly disabled in local dev and CI.
