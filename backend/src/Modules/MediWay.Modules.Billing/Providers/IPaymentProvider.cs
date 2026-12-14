using MediWay.Modules.Billing.Domain;

namespace MediWay.Modules.Billing.Providers;

public sealed record PaymentLinkResult(string ProviderPaymentId, string PaymentUrl);

public sealed record PaymentWebhookEvent(
    string ProviderPaymentId,
    bool Paid,
    long? AmountCents,
    string? FailureReason);

/// <summary>
/// Provider-agnostic payment gateway (ADR-0010). Implementations: Mock (dev/CI), Wompi, Tilopay.
/// Selected via <c>Billing:Provider</c>. Payment links keep card data on the provider (PCI).
/// </summary>
public interface IPaymentProvider
{
    string Name { get; }

    Task<PaymentLinkResult> CreatePaymentLinkAsync(Payment payment, CancellationToken cancellationToken = default);

    Task<PaymentWebhookEvent?> ParseWebhookAsync(string payload, string? signature, CancellationToken cancellationToken = default);
}
