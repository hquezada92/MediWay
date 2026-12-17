using MediWay.SharedKernel.Diagnostics;
using OpenTelemetry.Logs;
using OpenTelemetry.Metrics;
using OpenTelemetry.Resources;
using OpenTelemetry.Trace;

namespace MediWay.Api.Diagnostics;

/// <summary>Configuration for structured logging and OpenTelemetry tracing/metrics.</summary>
public sealed class ObservabilityOptions
{
    public const string SectionName = "Observability";

    /// <summary>OpenTelemetry <c>service.name</c> resource attribute.</summary>
    public string ServiceName { get; set; } = MediWayTelemetry.ServiceName;

    /// <summary>Optional OTLP gRPC/HTTP collector endpoint (e.g. <c>http://localhost:4317</c>). Disabled when empty.</summary>
    public string? OtlpEndpoint { get; set; }

    /// <summary>When true, exports traces and metrics to stdout (useful for local diagnostics).</summary>
    public bool ConsoleExporter { get; set; }

    /// <summary>Overrides structured JSON console logging (defaults to <c>true</c> outside Development).</summary>
    public bool? JsonConsoleLogs { get; set; }
}

/// <summary>Wires structured logging and OpenTelemetry tracing, metrics, and log export.</summary>
public static class ObservabilityExtensions
{
    public static WebApplicationBuilder AddMediWayObservability(this WebApplicationBuilder builder)
    {
        var section = builder.Configuration.GetSection(ObservabilityOptions.SectionName);
        builder.Services.Configure<ObservabilityOptions>(section);
        var options = section.Get<ObservabilityOptions>() ?? new ObservabilityOptions();

        var useJsonLogs = options.JsonConsoleLogs ?? !builder.Environment.IsDevelopment();
        if (useJsonLogs)
        {
            builder.Logging.AddJsonConsole(console =>
            {
                console.IncludeScopes = true;
                console.TimestampFormat = "O";
                console.UseUtcTimestamp = true;
            });
        }

        Uri? otlpUri = !string.IsNullOrWhiteSpace(options.OtlpEndpoint)
            && Uri.TryCreate(options.OtlpEndpoint, UriKind.Absolute, out var parsed)
                ? parsed
                : null;

        var serviceVersion = typeof(ObservabilityExtensions).Assembly.GetName().Version?.ToString() ?? "0.1.0";

        builder.Services
            .AddOpenTelemetry()
            .ConfigureResource(resource => resource.AddService(
                serviceName: string.IsNullOrWhiteSpace(options.ServiceName)
                    ? MediWayTelemetry.ServiceName
                    : options.ServiceName,
                serviceVersion: serviceVersion))
            .WithTracing(tracing =>
            {
                tracing
                    .AddSource(MediWayTelemetry.ActivitySourceName)
                    .AddSource("Npgsql")
                    .AddAspNetCoreInstrumentation(aspNet =>
                    {
                        aspNet.RecordException = true;
                        aspNet.Filter = ctx => !IsProbePath(ctx.Request.Path);
                    })
                    .AddHttpClientInstrumentation();

                if (otlpUri is not null)
                {
                    tracing.AddOtlpExporter(o => o.Endpoint = otlpUri);
                }

                if (options.ConsoleExporter)
                {
                    tracing.AddConsoleExporter();
                }
            })
            .WithMetrics(metrics =>
            {
                metrics
                    .AddMeter(MediWayTelemetry.MeterName)
                    .AddAspNetCoreInstrumentation()
                    .AddHttpClientInstrumentation()
                    .AddRuntimeInstrumentation();

                if (otlpUri is not null)
                {
                    metrics.AddOtlpExporter(o => o.Endpoint = otlpUri);
                }

                if (options.ConsoleExporter)
                {
                    metrics.AddConsoleExporter();
                }
            });

        if (otlpUri is not null)
        {
            builder.Logging.AddOpenTelemetry(otel =>
            {
                otel.IncludeScopes = true;
                otel.IncludeFormattedMessage = true;
                otel.AddOtlpExporter(o => o.Endpoint = otlpUri);
            });
        }

        return builder;
    }

    private static bool IsProbePath(PathString path) =>
        path.StartsWithSegments("/health", StringComparison.OrdinalIgnoreCase)
        || path.StartsWithSegments("/ready", StringComparison.OrdinalIgnoreCase);
}
