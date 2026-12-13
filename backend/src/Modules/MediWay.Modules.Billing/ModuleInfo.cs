namespace MediWay.Modules.Billing;

/// <summary>
/// Billing module (Phase 7): generate payments and payment links for patients (optionally tied to
/// an appointment) through a provider-agnostic <c>IPaymentProvider</c> abstraction, with secure
/// idempotent webhooks and payment notifications. The concrete El Salvador provider is chosen after
/// the Phase 7 research task (see docs/decisions.md ADR-0010).
/// </summary>
public static class BillingModule
{
    public const string Name = "Billing";
}
