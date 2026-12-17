using System.Diagnostics;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Diagnostics;
using Microsoft.Extensions.Logging;

namespace MediWay.SharedKernel.Cqrs;

/// <summary>
/// Cross-cutting CQRS pipeline behavior that emits an OpenTelemetry-compatible <see cref="Activity"/>,
/// records request count and latency metrics, and writes PII-safe structured log events (request
/// type name, duration, outcome/error code — never request payloads).
/// </summary>
public sealed class TelemetryPipelineBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    private const double SlowRequestThresholdMs = 500;

    private readonly ILogger<TelemetryPipelineBehavior<TRequest, TResponse>> _logger;

    public TelemetryPipelineBehavior(ILogger<TelemetryPipelineBehavior<TRequest, TResponse>> logger) =>
        _logger = logger;

    public async Task<TResponse> Handle(
        TRequest request,
        RequestHandlerDelegate<TResponse> next,
        CancellationToken cancellationToken)
    {
        var requestName = typeof(TRequest).Name;
        var startedAt = Stopwatch.GetTimestamp();

        using var activity = MediWayTelemetry.ActivitySource.StartActivity($"CQRS {requestName}", ActivityKind.Internal);
        activity?.SetTag("cqrs.request", requestName);

        try
        {
            var response = await next();
            var elapsedMs = Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds;

            var outcome = "success";
            string? errorCode = null;
            if (response is Result result && !result.IsSuccess)
            {
                outcome = "failure";
                errorCode = result.Errors.FirstOrDefault()?.Code ?? "error";
                activity?.SetTag("cqrs.error_code", errorCode);
            }

            activity?.SetTag("cqrs.outcome", outcome);
            RecordMetrics(requestName, outcome, elapsedMs);

            if (outcome == "failure")
            {
                _logger.LogInformation(
                    "CQRS {RequestName} returned failure ({ErrorCode}) in {ElapsedMs:F1}ms",
                    requestName,
                    errorCode,
                    elapsedMs);
            }
            else if (elapsedMs >= SlowRequestThresholdMs)
            {
                _logger.LogWarning(
                    "Slow CQRS request {RequestName} completed in {ElapsedMs:F1}ms",
                    requestName,
                    elapsedMs);
            }
            else
            {
                _logger.LogDebug(
                    "CQRS {RequestName} completed in {ElapsedMs:F1}ms",
                    requestName,
                    elapsedMs);
            }

            return response;
        }
        catch (Exception ex)
        {
            var elapsedMs = Stopwatch.GetElapsedTime(startedAt).TotalMilliseconds;
            activity?.SetTag("cqrs.outcome", "exception");
            activity?.SetStatus(ActivityStatusCode.Error, ex.GetType().Name);
            RecordMetrics(requestName, "exception", elapsedMs);

            _logger.LogError(
                ex,
                "CQRS {RequestName} threw {ExceptionType} after {ElapsedMs:F1}ms",
                requestName,
                ex.GetType().Name,
                elapsedMs);
            throw;
        }
    }

    private static void RecordMetrics(string requestName, string outcome, double elapsedMs)
    {
        var tags = new TagList
        {
            { "request_name", requestName },
            { "outcome", outcome },
        };

        MediWayTelemetry.CqrsRequestsTotal.Add(1, tags);
        MediWayTelemetry.CqrsRequestDurationMs.Record(elapsedMs, tags);
    }
}
