using MediWay.SharedKernel.Audit;

namespace MediWay.Api.Security;

/// <summary>Extracts correlation ID and remote IP address from the active HTTP request for audit entries.</summary>
public sealed class HttpContextAuditRequestContext : IAuditRequestContext
{
    private readonly IHttpContextAccessor _accessor;

    public HttpContextAuditRequestContext(IHttpContextAccessor accessor) => _accessor = accessor;

    public string? CorrelationId => _accessor.HttpContext?.TraceIdentifier;

    public string? IpAddress => _accessor.HttpContext?.Connection.RemoteIpAddress?.ToString();
}
