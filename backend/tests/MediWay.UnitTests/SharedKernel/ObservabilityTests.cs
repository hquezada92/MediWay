using System.Collections.Concurrent;
using System.Diagnostics;
using System.Diagnostics.Metrics;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Shouldly;

namespace MediWay.UnitTests.SharedKernel;

public class ObservabilityTests
{
    private sealed record SampleTelemetryQuery : IRequest<Result<string>>;

    [Fact]
    public async Task TelemetryBehavior_Emits_Activity_And_Metrics_On_Success()
    {
        var activities = new ConcurrentBag<Activity>();
        var counters = new ConcurrentBag<(string RequestName, string Outcome, long Value)>();
        var durations = new ConcurrentBag<(string RequestName, string Outcome, double Value)>();

        using var activityListener = CreateActivityListener(activities);
        using var meterListener = CreateMeterListener(counters, durations);

        var behavior = new TelemetryPipelineBehavior<SampleTelemetryQuery, Result<string>>(
            NullLogger<TelemetryPipelineBehavior<SampleTelemetryQuery, Result<string>>>.Instance);

        var result = await behavior.Handle(
            new SampleTelemetryQuery(),
            () => Task.FromResult(Result.Success("ok")),
            CancellationToken.None);

        result.IsSuccess.ShouldBeTrue();

        var span = activities.FirstOrDefault(a => a.DisplayName == "CQRS SampleTelemetryQuery");
        span.ShouldNotBeNull();
        span.GetTagItem("cqrs.request").ShouldBe("SampleTelemetryQuery");
        span.GetTagItem("cqrs.outcome").ShouldBe("success");

        counters.ShouldContain(c => c.RequestName == "SampleTelemetryQuery" && c.Outcome == "success" && c.Value == 1);
        durations.ShouldContain(d => d.RequestName == "SampleTelemetryQuery" && d.Outcome == "success" && d.Value >= 0);
    }

    [Fact]
    public async Task TelemetryBehavior_Tags_ErrorCode_On_Result_Failure()
    {
        var activities = new ConcurrentBag<Activity>();
        var counters = new ConcurrentBag<(string RequestName, string Outcome, long Value)>();
        var durations = new ConcurrentBag<(string RequestName, string Outcome, double Value)>();

        using var activityListener = CreateActivityListener(activities);
        using var meterListener = CreateMeterListener(counters, durations);

        var behavior = new TelemetryPipelineBehavior<SampleTelemetryQuery, Result<string>>(
            NullLogger<TelemetryPipelineBehavior<SampleTelemetryQuery, Result<string>>>.Instance);

        var result = await behavior.Handle(
            new SampleTelemetryQuery(),
            () => Task.FromResult(Result.Failure<string>("not_found", "Missing")),
            CancellationToken.None);

        result.IsFailure.ShouldBeTrue();

        var span = activities.FirstOrDefault(a =>
            a.DisplayName == "CQRS SampleTelemetryQuery"
            && Equals(a.GetTagItem("cqrs.outcome"), "failure"));
        span.ShouldNotBeNull();
        span.GetTagItem("cqrs.error_code").ShouldBe("not_found");

        counters.ShouldContain(c => c.RequestName == "SampleTelemetryQuery" && c.Outcome == "failure");
    }

    [Fact]
    public async Task TelemetryBehavior_Marks_Error_Status_On_Exception()
    {
        var activities = new ConcurrentBag<Activity>();
        var counters = new ConcurrentBag<(string RequestName, string Outcome, long Value)>();
        var durations = new ConcurrentBag<(string RequestName, string Outcome, double Value)>();

        using var activityListener = CreateActivityListener(activities);
        using var meterListener = CreateMeterListener(counters, durations);

        var behavior = new TelemetryPipelineBehavior<SampleTelemetryQuery, Result<string>>(
            NullLogger<TelemetryPipelineBehavior<SampleTelemetryQuery, Result<string>>>.Instance);

        await Should.ThrowAsync<InvalidOperationException>(() =>
            behavior.Handle(
                new SampleTelemetryQuery(),
                () => throw new InvalidOperationException("boom"),
                CancellationToken.None));

        var span = activities.FirstOrDefault(a =>
            a.DisplayName == "CQRS SampleTelemetryQuery"
            && Equals(a.GetTagItem("cqrs.outcome"), "exception"));
        span.ShouldNotBeNull();
        span.Status.ShouldBe(ActivityStatusCode.Error);

        counters.ShouldContain(c => c.RequestName == "SampleTelemetryQuery" && c.Outcome == "exception");
    }

    private static ActivityListener CreateActivityListener(ConcurrentBag<Activity> sink)
    {
        var listener = new ActivityListener
        {
            ShouldListenTo = source => source.Name == MediWayTelemetry.ActivitySourceName,
            Sample = (ref ActivityCreationOptions<ActivityContext> _) => ActivitySamplingResult.AllDataAndRecorded,
            ActivityStopped = activity => sink.Add(activity),
        };
        ActivitySource.AddActivityListener(listener);
        return listener;
    }

    private static MeterListener CreateMeterListener(
        ConcurrentBag<(string RequestName, string Outcome, long Value)> counters,
        ConcurrentBag<(string RequestName, string Outcome, double Value)> durations)
    {
        var listener = new MeterListener
        {
            InstrumentPublished = (instrument, l) =>
            {
                if (instrument.Meter.Name == MediWayTelemetry.MeterName)
                {
                    l.EnableMeasurementEvents(instrument);
                }
            },
        };

        listener.SetMeasurementEventCallback<long>((instrument, value, tags, _) =>
        {
            if (instrument.Name == "mediway.cqrs.requests")
            {
                counters.Add((GetTag(tags, "request_name"), GetTag(tags, "outcome"), value));
            }
        });

        listener.SetMeasurementEventCallback<double>((instrument, value, tags, _) =>
        {
            if (instrument.Name == "mediway.cqrs.request.duration")
            {
                durations.Add((GetTag(tags, "request_name"), GetTag(tags, "outcome"), value));
            }
        });

        listener.Start();
        return listener;
    }

    private static string GetTag(ReadOnlySpan<KeyValuePair<string, object?>> tags, string key)
    {
        foreach (var kv in tags)
        {
            if (kv.Key == key)
            {
                return kv.Value?.ToString() ?? string.Empty;
            }
        }

        return string.Empty;
    }
}
