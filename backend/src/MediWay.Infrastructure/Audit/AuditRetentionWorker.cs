using MediWay.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace MediWay.Infrastructure.Audit;

/// <summary>
/// Periodically prunes expired audit-log entries according to <see cref="AuditRetentionOptions"/>.
/// Automatic pruning is opt-in (<see cref="AuditRetentionOptions.EnableAutomaticPruning"/> defaults
/// to <c>false</c>) so audit records are never removed without explicit operator configuration.
/// </summary>
public sealed class AuditRetentionWorker : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly AuditRetentionOptions _options;
    private readonly ILogger<AuditRetentionWorker> _logger;

    public AuditRetentionWorker(
        IServiceScopeFactory scopes,
        IOptions<AuditRetentionOptions> options,
        ILogger<AuditRetentionWorker> logger)
    {
        _scopes = scopes;
        _options = options.Value;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_options.EnableAutomaticPruning)
        {
            _logger.LogInformation(
                "Automatic audit-log pruning is disabled (configured retention window: {RetentionDays} days).",
                _options.AuditLogRetentionDays);
            return;
        }

        var interval = TimeSpan.FromHours(Math.Max(1, _options.PruningIntervalHours));
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var deleted = await PruneOnceAsync(DateTimeOffset.UtcNow, stoppingToken);
                if (deleted > 0)
                {
                    _logger.LogInformation(
                        "Pruned {Count} expired audit-log rows older than {RetentionDays} days.",
                        deleted,
                        _options.AuditLogRetentionDays);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Audit-log retention pruning iteration failed.");
            }

            try
            {
                await Task.Delay(interval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }
    }

    /// <summary>
    /// Deletes audit-log entries strictly older than the configured retention cutoff in bounded
    /// batches. Returns the total number of deleted rows.
    /// </summary>
    public async Task<int> PruneOnceAsync(DateTimeOffset now, CancellationToken cancellationToken = default)
    {
        var cutoff = _options.ComputeCutoff(now);
        var batchSize = Math.Max(1, _options.BatchSize);
        var totalDeleted = 0;

        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<MediWayDbContext>();

        await db.Database.OpenConnectionAsync(cancellationToken);
        await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'on', false);", cancellationToken);
        try
        {
            while (!cancellationToken.IsCancellationRequested)
            {
                var expiredIds = await db.Set<AuditLog>().IgnoreQueryFilters()
                    .Where(a => a.OccurredAt < cutoff)
                    .OrderBy(a => a.OccurredAt)
                    .Select(a => a.Id)
                    .Take(batchSize)
                    .ToListAsync(cancellationToken);

                if (expiredIds.Count == 0)
                {
                    break;
                }

                var deleted = await db.Set<AuditLog>().IgnoreQueryFilters()
                    .Where(a => expiredIds.Contains(a.Id))
                    .ExecuteDeleteAsync(cancellationToken);

                totalDeleted += deleted;

                if (deleted < batchSize)
                {
                    break;
                }
            }
        }
        finally
        {
            await db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls', 'off', false);", cancellationToken);
        }

        return totalDeleted;
    }
}
