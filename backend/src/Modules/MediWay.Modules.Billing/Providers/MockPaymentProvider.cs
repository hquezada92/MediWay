using System.Collections.Concurrent;
using MediWay.Modules.Billing.Domain;

namespace MediWay.Modules.Billing.Providers;

/// <summary>
/// Deterministic dev/CI provider: issues mock checkout links and lets a dev endpoint mark a
/// payment paid so the webhook/reconciliation path is exercisable without real credentials.
/// Real adapters (Wompi, Tilopay) implement <see cref="IPaymentProvider"/> and are selected via
/// <c>Billing:Provider</c> once onboarding credentials exist.
/// </summary>
public sealed class MockPaymentProvider : IPaymentProvider
{
    private readonly ConcurrentDictionary<string, bool> _paid = new();

    public string Name => "mock";

    public Task<PaymentLinkResult> CreatePaymentLinkAsync(Payment payment, CancellationToken cancellationToken = default)
    {
        var id = $"mock_{Guid.NewGuid():N}";
        var url = $"http://localhost:5080/api/v1/billing/mock/checkout/{id}";
        return Task.FromResult(new PaymentLinkResult(id, url));
    }

    /// <summary>Dev-only: mark a mock payment as paid (simulates the provider's async confirmation).</summary>
    public void MarkPaid(string providerPaymentId) => _paid[providerPaymentId] = true;

    public Task<PaymentWebhookEvent?> ParseWebhookAsync(string payload, string? signature, CancellationToken cancellationToken = default)
    {
        var id = payload.Trim();
        if (string.IsNullOrEmpty(id))
        {
            return Task.FromResult<PaymentWebhookEvent?>(null);
        }

        var paid = _paid.ContainsKey(id);
        return Task.FromResult<PaymentWebhookEvent?>(
            new PaymentWebhookEvent(id, paid, null, paid ? null : "Not yet paid in mock provider."));
    }
}
