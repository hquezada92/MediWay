using System.Text;
using FluentValidation;
using MediWay.Api.Composition;
using MediWay.Api.Diagnostics;
using MediWay.Api.MultiTenancy;
using MediWay.Api.Security;
using MediWay.Infrastructure;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Identity.Domain;
using MediWay.SharedKernel.Common;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using Scalar.AspNetCore;

var builder = WebApplication.CreateBuilder(args);

// ---------------------------------------------------------------------------
// Cross-cutting services
// ---------------------------------------------------------------------------
builder.Services.AddHttpContextAccessor();
// Singleton is safe here: both read IHttpContextAccessor (AsyncLocal) on each access, so they
// resolve the correct per-request values while allowing singleton consumers (e.g. the RLS interceptor).
builder.Services.AddSingleton<ITenantContext, HttpContextTenantContext>();
builder.Services.AddSingleton<ICurrentUser, HttpContextCurrentUser>();

var moduleAssemblies = new ModuleAssemblies();
builder.Services.AddSingleton<IModuleAssemblies>(moduleAssemblies);

// Custom CQRS dispatcher + handlers + validation behavior (no MediatR).
builder.Services.AddMediWayCqrs(moduleAssemblies.Assemblies);
builder.Services.AddValidatorsFromAssemblies(moduleAssemblies.Assemblies, includeInternalTypes: true);

// Persistence (EF Core + PostgreSQL) with tenant/soft-delete global query filters.
builder.Services.AddMediWayPersistence(builder.Configuration);

// ---------------------------------------------------------------------------
// Identity + Authentication (JWT) + Authorization
// ---------------------------------------------------------------------------
builder.Services
    .AddIdentityCore<ApplicationUser>(options =>
    {
        options.Password.RequiredLength = 8;
        options.Password.RequireNonAlphanumeric = false; // dev-friendly; tighten in Phase 1
        options.User.RequireUniqueEmail = true;
    })
    .AddRoles<ApplicationRole>()
    .AddEntityFrameworkStores<MediWayDbContext>()
    .AddDefaultTokenProviders();

var jwtKey = builder.Configuration["Jwt:Key"];
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidateAudience = true,
            ValidAudience = builder.Configuration["Jwt:Audience"],
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30),
            ValidateIssuerSigningKey = !string.IsNullOrWhiteSpace(jwtKey),
            IssuerSigningKey = string.IsNullOrWhiteSpace(jwtKey)
                ? null
                : new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
        };
    });

builder.Services.AddAuthorization();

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

builder.Services.AddOpenApi();
builder.Services.AddHealthChecks();
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

var app = builder.Build();

// ---------------------------------------------------------------------------
// Middleware pipeline
// ---------------------------------------------------------------------------
app.UseExceptionHandler();

if (!app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
    app.UseHsts();
}

app.UseCors(CorsPolicy);
app.UseAuthentication();
app.UseAuthorization();

// OpenAPI document + Scalar UI
app.MapOpenApi();
app.MapScalarApiReference(options => options.WithTitle("MediWay API"));

app.MapHealthChecks("/health");

app.MapGet("/", () => Results.Ok(new
{
    name = "MediWay API",
    status = "Phase 0 — foundations scaffold",
    docs = "/scalar/v1",
    openapi = "/openapi/v1.json",
    health = "/health",
})).ExcludeFromDescription();

app.Run();

/// <summary>Exposed for integration tests (WebApplicationFactory).</summary>
public partial class Program;
