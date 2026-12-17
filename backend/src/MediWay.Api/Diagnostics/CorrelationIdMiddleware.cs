using System.Diagnostics;

namespace MediWay.Api.Diagnostics;

/// <summary>
/// Propagates or generates a safe <c>X-Correlation-ID</c> for every HTTP request, binds it to
/// <see cref="HttpContext.TraceIdentifier"/> (so audit logs and ProblemDetails share the same ID),
/// echoes it on the response, and opens a structured logging scope.
/// </summary>
public sealed class CorrelationIdMiddleware
{
    public const string HeaderName = "X-Correlation-ID";
    private const int MaxLength = 64;

    private readonly RequestDelegate _next;
    private readonly ILogger<CorrelationIdMiddleware> _logger;

    public CorrelationIdMiddleware(RequestDelegate next, ILogger<CorrelationIdMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(HttpContext context)
    {
        var incoming = context.Request.Headers[HeaderName].FirstOrDefault();
        var correlationId = Sanitize(incoming)
            ?? Activity.Current?.TraceId.ToString()
            ?? context.TraceIdentifier;

        context.TraceIdentifier = correlationId;
        Activity.Current?.SetTag("mediway.correlation_id", correlationId);

        context.Response.OnStarting(() =>
        {
            context.Response.Headers[HeaderName] = correlationId;
            return Task.CompletedTask;
        });

        using var scope = _logger.BeginScope(new Dictionary<string, object?>
        {
            ["CorrelationId"] = correlationId,
            ["TraceId"] = Activity.Current?.TraceId.ToString(),
        });

        await _next(context);
    }

    /// <summary>
    /// Accepts only short, single-line tokens (<c>[A-Za-z0-9._-]</c>, max 64 chars) to prevent
    /// header/log injection. Returns <c>null</c> for missing or unsafe values.
    /// </summary>
    public static string? Sanitize(string? candidate)
    {
        if (string.IsNullOrWhiteSpace(candidate))
        {
            return null;
        }

        var trimmed = candidate.Trim();
        if (trimmed.Length == 0 || trimmed.Length > MaxLength)
        {
            return null;
        }

        foreach (var ch in trimmed)
        {
            if (!char.IsAsciiLetterOrDigit(ch) && ch is not ('-' or '_' or '.'))
            {
                return null;
            }
        }

        return trimmed;
    }
}
