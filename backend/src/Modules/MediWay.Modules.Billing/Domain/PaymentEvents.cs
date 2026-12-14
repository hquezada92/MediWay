using MediWay.SharedKernel.Domain;

namespace MediWay.Modules.Billing.Domain;

/// <summary>Raised when a payment link is generated and sent to the patient.</summary>
public sealed record PaymentLinkSent(
    Guid PaymentId, Guid TenantId, Guid PatientId, long AmountCents, string Currency,
    string PaymentUrl, DateTimeOffset OccurredAt) : IDomainEvent;

/// <summary>Raised when a payment is confirmed paid (webhook/reconciliation).</summary>
public sealed record PaymentPaid(
    Guid PaymentId, Guid TenantId, Guid PatientId, long AmountCents, string Currency,
    DateTimeOffset PaidAt, DateTimeOffset OccurredAt) : IDomainEvent;

/// <summary>Raised when a payment fails.</summary>
public sealed record PaymentFailed(
    Guid PaymentId, Guid TenantId, Guid PatientId, long AmountCents, string Currency,
    string? Reason, DateTimeOffset OccurredAt) : IDomainEvent;
