using MediWay.SharedKernel.Domain;
using Microsoft.Extensions.Logging;

namespace MediWay.Infrastructure.Events;

/// <summary>
/// Default <see cref="IDomainEventPublisher"/>: logs events. Phase 6 replaces this with a real
/// dispatcher/outbox consumer that drives notifications, without changing publish call-sites.
/// </summary>
public sealed class LoggingDomainEventPublisher : IDomainEventPublisher
{
    private readonly ILogger<LoggingDomainEventPublisher> _logger;

    public LoggingDomainEventPublisher(ILogger<LoggingDomainEventPublisher> logger) => _logger = logger;

    public Task PublishAsync<TEvent>(TEvent domainEvent, CancellationToken cancellationToken = default)
        where TEvent : IDomainEvent
    {
        _logger.LogInformation("Domain event {EventType}: {@DomainEvent}", typeof(TEvent).Name, domainEvent);
        return Task.CompletedTask;
    }
}
