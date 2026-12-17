using System.Diagnostics;
using MediWay.SharedKernel.MultiTenancy;
using MediWay.SharedKernel.Security;

namespace MediWay.Api.Diagnostics;

/// <summary>
/// Runs after authentication to attach opaque tenant and actor identifiers (UUIDs only — never PII)
/// to the active <see cref="Activity"/> and structured logging scope.
/// </summary>
public sealed class TenantTelemetryMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<TenantTelemetryMiddleware> _logger;

    public TenantTelemetryMiddleware(RequestDelegate next, ILogger<TenantTelemetryMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context, ITenantContext tenantContext, ICurrentUser currentUser)
    {
        if (!currentUser.IsAuthenticated)
        {
            await _next(context);
            return;
        }

        var tenantTag = tenantContext.TenantId?.ToString()
            ?? (tenantContext.IgnoreTenantFilter ? "platform" : "none");

        Activity.Current?.SetTag("mediway.tenant_id", tenantTag);
        if (!string.IsNullOrEmpty(currentUser.UserId))
        {
            Activity.Current?.SetTag("mediway.actor_id", currentUser.UserId);
        }

        using var scope = _logger.BeginScope(new Dictionary<string, object?>
        {
            ["TenantId"] = tenantTag,
            ["ActorUserId"] = currentUser.UserId,
        });

        await _next(context);
    }
}
