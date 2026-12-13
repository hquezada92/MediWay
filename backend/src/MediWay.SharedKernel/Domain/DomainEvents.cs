namespace MediWay.SharedKernel.Domain;

/// <summary>Marker for a domain event (something that happened in the business).</summary>
public interface IDomainEvent
{
    DateTimeOffset OccurredAt { get; }
}

/// <summary>
/// Seam for publishing domain events. Phase 4/5 publish appointment lifecycle events; the default
/// implementation logs. Phase 6 (Notifications) swaps in a real dispatcher/outbox consumer so
/// notification rules can react to these events without coupling modules.
/// </summary>
public interface IDomainEventPublisher
{
    Task PublishAsync<TEvent>(TEvent domainEvent, CancellationToken cancellationToken = default)
        where TEvent : IDomainEvent;
}
