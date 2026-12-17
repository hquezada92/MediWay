namespace MediWay.SharedKernel.Audit;

/// <summary>Ambient HTTP request metadata attached to audit entries (correlation ID and client IP).</summary>
public interface IAuditRequestContext
{
    string? CorrelationId { get; }

    string? IpAddress { get; }
}
