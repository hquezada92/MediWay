using System.Diagnostics;
using System.Diagnostics.Metrics;

namespace MediWay.SharedKernel.Diagnostics;

/// <summary>
/// Central native .NET telemetry sources (<see cref="ActivitySource"/> and <see cref="Meter"/>)
/// for MediWay. OpenTelemetry subscribes to these names in the API host without coupling any
/// module or SharedKernel to OTel SDK packages.
/// </summary>
public static class MediWayTelemetry
{
    public const string ServiceName = "MediWay.Api";
    public const string ActivitySourceName = "MediWay.Application";
    public const string MeterName = "MediWay.Application";

    public static readonly ActivitySource ActivitySource = new(ActivitySourceName, "1.0.0");

    public static readonly Meter Meter = new(MeterName, "1.0.0");

    public static readonly Counter<long> CqrsRequestsTotal = Meter.CreateCounter<long>(
        name: "mediway.cqrs.requests",
        unit: "{request}",
        description: "Total CQRS commands and queries processed, tagged by request name and outcome.");

    public static readonly Histogram<double> CqrsRequestDurationMs = Meter.CreateHistogram<double>(
        name: "mediway.cqrs.request.duration",
        unit: "ms",
        description: "Duration of CQRS command and query execution in milliseconds.");
}
