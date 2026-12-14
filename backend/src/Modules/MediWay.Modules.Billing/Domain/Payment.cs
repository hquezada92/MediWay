using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Billing.Domain;

public enum PaymentStatus
{
    Pending = 0,
    Paid = 1,
    Failed = 2,
    Canceled = 3,
    Refunded = 4,
}

/// <summary>
/// A charge against a patient (optionally tied to an appointment). Money is integer cents in USD
/// (El Salvador). The provider hosts the checkout (payment link), keeping MediWay out of PCI scope.
/// </summary>
public class Payment : TenantAggregateRoot
{
    /// <summary>Human-readable reference (e.g. PAY-000123).</summary>
    public string Reference { get; set; } = default!;

    public Guid PatientId { get; set; }

    public Guid? AppointmentId { get; set; }

    public long AmountCents { get; set; }

    public string Currency { get; set; } = "USD";

    public PaymentStatus Status { get; set; } = PaymentStatus.Pending;

    /// <summary>Provider adapter name ("mock", "wompi", "tilopay").</summary>
    public string Provider { get; set; } = default!;

    /// <summary>Provider-side payment id; doubles as the webhook idempotency key.</summary>
    public string? ProviderPaymentId { get; set; }

    /// <summary>Hosted-checkout URL sent to the patient.</summary>
    public string? PaymentUrl { get; set; }

    public string? Description { get; set; }

    public DateTimeOffset? PaidAt { get; set; }

    public string? FailureReason { get; set; }
}
