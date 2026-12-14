using MediWay.Modules.Billing.Domain;

namespace MediWay.Modules.Billing.Application;

public sealed record PaymentResponse(
    Guid Id,
    string Reference,
    Guid PatientId,
    Guid? AppointmentId,
    long AmountCents,
    string Currency,
    string Status,
    string Provider,
    string? PaymentUrl,
    string? Description,
    DateTimeOffset? PaidAt,
    DateTimeOffset CreatedAt);

public sealed record CreatePaymentRequest(
    Guid PatientId,
    Guid? AppointmentId,
    long AmountCents,
    string? Description);

internal static class PaymentMappings
{
    public static PaymentResponse ToResponse(this Payment p) => new(
        p.Id, p.Reference, p.PatientId, p.AppointmentId, p.AmountCents, p.Currency,
        p.Status.ToString(), p.Provider, p.PaymentUrl, p.Description, p.PaidAt, p.CreatedAt);
}
