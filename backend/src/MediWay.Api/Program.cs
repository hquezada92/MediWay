using System.Text;
using FluentValidation;
using MediWay.Api.Composition;
using MediWay.Api.Diagnostics;
using MediWay.Api.Endpoints;
using MediWay.Api.MultiTenancy;
using MediWay.Api.Persistence;
using MediWay.Api.ReadModels;
using MediWay.Api.Security;
using MediWay.Infrastructure;
using MediWay.Infrastructure.Identity;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Appointments.Endpoints;
using MediWay.Modules.Billing.Endpoints;
using MediWay.Modules.Billing.Providers;
using MediWay.Modules.Identity.Endpoints;
using MediWay.Modules.Identity.Services;
using MediWay.Modules.Notifications.Application;
using MediWay.Modules.Notifications.Endpoints;
using MediWay.Modules.PatientFiles.Endpoints;
using MediWay.Modules.Patients.Endpoints;
using MediWay.Modules.Tenancy.Endpoints;
using MediWay.SharedKernel.Audit;
using MediWay.SharedKernel.Common;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Domain;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;
using System.Threading.RateLimiting;

var builder = WebApplication.CreateBuilder(args);

// Fail closed on missing, weak, or dev-placeholder cryptographic keys (especially outside Development).
StartupSecurityValidator.Validate(builder.Configuration, builder.Environment.IsDevelopment());

// Observability: structured JSON console logs (outside Dev) + OpenTelemetry tracing/metrics.
builder.AddMediWayObservability();

// ---------------------------------------------------------------------------
// Cross-cutting services
// ---------------------------------------------------------------------------
builder.Services.AddHttpContextAccessor();
// Singleton is safe here: both read IHttpContextAccessor (AsyncLocal) on each access, so they
// resolve the correct per-request values while allowing singleton consumers (e.g. the RLS interceptor).
builder.Services.AddSingleton<ITenantContext, HttpContextTenantContext>();
builder.Services.AddSingleton<ICurrentUser, HttpContextCurrentUser>();
builder.Services.AddSingleton<IAuditRequestContext, HttpContextAuditRequestContext>();

var moduleAssemblies = new ModuleAssemblies();
builder.Services.AddSingleton<IModuleAssemblies>(moduleAssemblies);

// Custom CQRS dispatcher + handlers + validation behavior (no MediatR).
builder.Services.AddMediWayCqrs(moduleAssemblies.Assemblies);
builder.Services.AddValidatorsFromAssemblies(moduleAssemblies.Assemblies, includeInternalTypes: true);

// Persistence (EF Core + PostgreSQL) with tenant/soft-delete global query filters + RLS interceptor.
builder.Services.AddMediWayPersistence(builder.Configuration);

// JWT configuration (shared by the token generator and the bearer handler).
builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));
builder.Services.AddSingleton<IJwtTokenGenerator, JwtTokenGenerator>();

// Cross-module read-model (appointment history) for the composition host.
builder.Services.AddScoped<AppointmentHistoryService>();

// Phase 6: real domain-event dispatcher (persists pending notifications) + delivery worker.
builder.Services.AddScoped<IDomainEventPublisher, NotificationEventDispatcher>();
builder.Services.AddHostedService<NotificationWorker>();

// Phase 7: payment provider (mock for dev/CI; swap to Wompi/Tilopay via Billing:Provider when onboarded).
builder.Services.AddSingleton<MockPaymentProvider>();
builder.Services.AddSingleton<IPaymentProvider>(sp => sp.GetRequiredService<MockPaymentProvider>());

// ---------------------------------------------------------------------------
// Identity + Authentication (JWT) + Authorization policies
// ---------------------------------------------------------------------------
builder.Services
    .AddIdentityCore<ApplicationUser>(options =>
    {
        options.Password.RequiredLength = 8;
        options.Password.RequireNonAlphanumeric = true;
        options.Password.RequireDigit = true;
        options.Password.RequireUppercase = true;
        options.Password.RequireLowercase = true;
        options.User.RequireUniqueEmail = true;
        options.Lockout.MaxFailedAccessAttempts = 5;
        options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
    })
    .AddRoles<ApplicationRole>()
    .AddEntityFrameworkStores<MediWayDbContext>()
    .AddDefaultTokenProviders();

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        var jwt = builder.Configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>() ?? new JwtOptions();
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwt.Issuer,
            ValidateAudience = true,
            ValidAudience = jwt.Audience,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwt.Key)),
        };
    });

builder.Services.AddAuthorization(options =>
{
    options.AddPolicy(MediWayPolicies.AppAdminOnly, p => p.RequireRole(MediWayRoles.AppAdmin));
    options.AddPolicy(MediWayPolicies.TenantAdminOrAbove,
        p => p.RequireRole(MediWayRoles.AppAdmin, MediWayRoles.TenantAdmin));
    options.AddPolicy(MediWayPolicies.UserManagement,
        p => p.RequireRole(MediWayRoles.AppAdmin, MediWayRoles.TenantAdmin, MediWayRoles.Doctor));
    options.AddPolicy(MediWayPolicies.ClinicalStaff,
        p => p.RequireRole(MediWayRoles.Doctor, MediWayRoles.Assistant));
    options.AddPolicy(MediWayPolicies.ClinicMember,
        p => p.RequireRole(MediWayRoles.TenantAdmin, MediWayRoles.Doctor, MediWayRoles.Assistant));
    options.AddPolicy(MediWayPolicies.ClinicConfiguration,
        p => p.RequireRole(MediWayRoles.TenantAdmin, MediWayRoles.Doctor));
    options.AddPolicy(MediWayPolicies.DoctorOnly,
        p => p.RequireRole(MediWayRoles.Doctor));
    options.AddPolicy(MediWayPolicies.AnyAuthenticated, p => p.RequireAuthenticatedUser());
});

// ---------------------------------------------------------------------------
// CORS, OpenAPI, health, error handling
// ---------------------------------------------------------------------------
const string CorsPolicy = "mediway-frontend";
builder.Services.AddCors(options =>
{
    options.AddPolicy(CorsPolicy, policy =>
    {
        var origins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>() ?? [];
        policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod();
    });
});

// Rate limiting (opt-in: enabled by default outside Development via config "RateLimiting:Enabled").
// Partitioned per client IP with a stricter bucket for /api/v1/auth/* endpoints to deter brute force
// without allowing one tenant/client to exhaust another's quota.
var enableRateLimiting = builder.Configuration.GetValue("RateLimiting:Enabled", !builder.Environment.IsDevelopment());
if (enableRateLimiting)
{
    builder.Services.AddRateLimiter(options =>
    {
        options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
        options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(CreateRateLimitPartition);
    });
}

builder.Services.AddOpenApi();
builder.Services.AddHealthChecks()
    .AddCheck<DatabaseHealthCheck>("database", tags: new[] { "ready" });
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

var app = builder.Build();

// ---------------------------------------------------------------------------
// Middleware pipeline
// ---------------------------------------------------------------------------
app.UseMiddleware<CorrelationIdMiddleware>();
app.UseExceptionHandler();

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
    app.UseHsts();
}

// Baseline security response headers on every response (+ no-store caching for /api/ medical data).
app.Use(async (context, next) =>
{
    context.Response.Headers["X-Content-Type-Options"] = "nosniff";
    context.Response.Headers["X-Frame-Options"] = "DENY";
    context.Response.Headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
    context.Response.Headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
    if (context.Request.Path.StartsWithSegments("/api", StringComparison.OrdinalIgnoreCase))
    {
        context.Response.Headers["Cache-Control"] = "no-store";
        context.Response.Headers["Pragma"] = "no-cache";
    }

    await next();
});

if (enableRateLimiting)
{
    app.UseRateLimiter();
}

app.UseCors(CorsPolicy);
app.UseAuthentication();
app.UseMiddleware<TenantTelemetryMiddleware>();
app.UseAuthorization();

// OpenAPI document + Scalar UI (Development by default; opt-in outside Development via OpenApi:Enabled).
if (app.Environment.IsDevelopment() || builder.Configuration.GetValue("OpenApi:Enabled", false))
{
    app.MapOpenApi();
    app.MapScalarApiReference(options => options.WithTitle("MediWay API"));
}

// Liveness: always healthy. Readiness: include the database check (tagged "ready").
app.MapHealthChecks("/health", new HealthCheckOptions
{
    Predicate = static _ => false,
    ResponseWriter = HealthCheckResponseWriter.WriteJsonAsync,
});
app.MapHealthChecks("/ready", new HealthCheckOptions
{
    ResponseWriter = HealthCheckResponseWriter.WriteJsonAsync,
});

// Feature endpoints (modules)
app.MapTenantEndpoints();
app.MapAuthEndpoints();
app.MapUserEndpoints();
app.MapPatientEndpoints();
app.MapPatientFileEndpoints();
app.MapAppointmentEndpoints();
app.MapClinicTestEndpoints();
app.MapHistoryEndpoints();
app.MapNotificationEndpoints();
app.MapPaymentEndpoints(includeDevMockEndpoints: app.Environment.IsDevelopment());
app.MapAuditLogEndpoints();

app.MapGet("/", () => Results.Ok(new
{
    name = "MediWay API",
    status = "Ready",
    docs = "/scalar/v1",
    openapi = "/openapi/v1.json",
    health = "/health",
    ready = "/ready",
})).ExcludeFromDescription();

// Dev-only seed: roles + app admin + demo tenant with tenant admin & doctor.
if (app.Environment.IsDevelopment())
{
    await DbSeeder.SeedAsync(app.Services, app.Logger);
}

// Ensure the object-storage bucket exists (best effort; do not block boot if storage is down).
try
{
    var storage = app.Services.GetRequiredService<MediWay.Infrastructure.Storage.IFileStorage>();
    await storage.EnsureBucketAsync();
}
catch (Exception ex)
{
    app.Logger.LogWarning(ex, "Could not ensure object-storage bucket; document upload will fail until storage is reachable.");
}

app.Run();

/// <summary>Per-client-IP fixed-window rate limiter: 20 req/min on auth endpoints, 100 req/min elsewhere.</summary>
static RateLimitPartition<string> CreateRateLimitPartition(HttpContext context)
{
    var ip = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    var isAuth = context.Request.Path.StartsWithSegments("/api/v1/auth", StringComparison.OrdinalIgnoreCase);

    return RateLimitPartition.GetFixedWindowLimiter(
        partitionKey: isAuth ? $"auth:{ip}" : $"api:{ip}",
        factory: _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = isAuth ? 20 : 100,
            Window = TimeSpan.FromMinutes(1),
        });
}

/// <summary>Exposed for integration tests (WebApplicationFactory).</summary>
public partial class Program;
