using MediWay.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace MediWay.Api.Diagnostics;

/// <summary>
/// Readiness check: verifies the database is reachable via EF Core's connection
/// (opens a physical connection, so connection/RLS setup included).
/// </summary>
public sealed class DatabaseHealthCheck : IHealthCheck
{
    private readonly IServiceProvider _provider;

    public DatabaseHealthCheck(IServiceProvider provider) => _provider = provider;

    public Task<HealthCheckResult> CheckHealthAsync(HealthCheckContext context, CancellationToken cancellationToken = default)
    {
        try
        {
            using var scope = _provider.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<MediWayDbContext>();
            if (!db.Database.CanConnect())
            {
                return Task.FromResult(HealthCheckResult.Unhealthy("Database is not reachable."));
            }

            return Task.FromResult(HealthCheckResult.Healthy("Database is reachable."));
        }
        catch (Exception ex)
        {
            return Task.FromResult(new HealthCheckResult(HealthStatus.Unhealthy, "Database is not reachable.", ex));
        }
    }
}
