namespace MediWay.Infrastructure.Audit;

/// <summary>
/// Configuration for audit-log retention and background pruning. Clinical records are governed by
/// legal retention requirements and are never hard-deleted automatically; audit-log pruning is
/// opt-in (<see cref="EnableAutomaticPruning"/> defaults to <c>false</c>).
/// </summary>
public sealed class AuditRetentionOptions
{
    public const string SectionName = "AuditRetention";

    /// <summary>Minimum days to retain audit-log rows before they become eligible for pruning (default: 7 years).</summary>
    public int AuditLogRetentionDays { get; set; } = 365 * 7;

    /// <summary>When true, <see cref="AuditRetentionWorker"/> periodically deletes audit logs older than <see cref="AuditLogRetentionDays"/>.</summary>
    public bool EnableAutomaticPruning { get; set; }

    /// <summary>Hours between pruning runs when enabled (default: 24).</summary>
    public int PruningIntervalHours { get; set; } = 24;

    /// <summary>Maximum rows deleted per batch to avoid long table locks.</summary>
    public int BatchSize { get; set; } = 500;

    /// <summary>Computes the UTC cutoff timestamp; entries strictly older than this are eligible for pruning.</summary>
    public DateTimeOffset ComputeCutoff(DateTimeOffset now)
    {
        var days = Math.Max(1, AuditLogRetentionDays);
        return now.AddDays(-days);
    }
}
