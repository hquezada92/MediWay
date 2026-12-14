using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Billing.Domain;
using MediWay.Modules.Billing.Providers;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Billing.Application;

/// <summary>
/// Processes a provider webhook: verifies/parses via the matching <see cref="IPaymentProvider"/>,
/// reconciles the payment by provider id (idempotent), and emits paid/failed domain events so the
/// Phase-6 notification seam emails the patient.
/// </summary>
public sealed record ProcessPaymentWebhookCommand(string Provider, string Payload, string? Signature)
    : IRequest<Result<PaymentResponse>>;

public sealed class ProcessPaymentWebhookCommandHandler : IRequestHandler<ProcessPaymentWebhookCommand, Result<PaymentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IEnumerable<IPaymentProvider> _providers;
    private readonly IDomainEventPublisher _events;

    public ProcessPaymentWebhookCommandHandler(
        MediWayDbContext db,
        IEnumerable<IPaymentProvider> providers,
        IDomainEventPublisher events)
    {
        _db = db;
        _providers = providers;
        _events = events;
    }

    public async Task<Result<PaymentResponse>> Handle(ProcessPaymentWebhookCommand request, CancellationToken cancellationToken)
    {
        var provider = _providers.FirstOrDefault(p =>
            string.Equals(p.Name, request.Provider, StringComparison.OrdinalIgnoreCase));
        if (provider is null)
        {
            return Result.Failure<PaymentResponse>("unknown_provider", $"Unknown payment provider '{request.Provider}'.");
        }

        var webhook = await provider.ParseWebhookAsync(request.Payload, request.Signature, cancellationToken);
        if (webhook is null)
        {
            return Result.Failure<PaymentResponse>("invalid_webhook", "Webhook payload could not be parsed.");
        }

        // Webhooks are server-to-server (provider-authenticated via signature), not tenant-user
        // requests, so they must bypass tenant scoping to reconcile by provider payment id.
        await _db.Database.OpenConnectionAsync(cancellationToken);
        await _db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls','on',false);", cancellationToken);
        try
        {
            var payment = await _db.Set<Payment>().IgnoreQueryFilters()
                .FirstOrDefaultAsync(p => p.ProviderPaymentId == webhook.ProviderPaymentId, cancellationToken);
            if (payment is null)
            {
                return Result.Failure<PaymentResponse>("not_found", $"No payment for provider id '{webhook.ProviderPaymentId}'.");
            }

            // Idempotent: only transition out of Pending.
            if (payment.Status != PaymentStatus.Pending)
            {
                return Result.Success(payment.ToResponse());
            }

            if (webhook.Paid)
            {
                payment.Status = PaymentStatus.Paid;
                payment.PaidAt = DateTimeOffset.UtcNow;
                await _db.SaveChangesAsync(cancellationToken);

                await _events.PublishAsync(new PaymentPaid(
                    payment.Id, payment.TenantId, payment.PatientId, payment.AmountCents, payment.Currency,
                    payment.PaidAt.Value, DateTimeOffset.UtcNow), cancellationToken);
            }
            else
            {
                payment.Status = PaymentStatus.Failed;
                payment.FailureReason = webhook.FailureReason;
                await _db.SaveChangesAsync(cancellationToken);

                await _events.PublishAsync(new PaymentFailed(
                    payment.Id, payment.TenantId, payment.PatientId, payment.AmountCents, payment.Currency,
                    webhook.FailureReason, DateTimeOffset.UtcNow), cancellationToken);
            }

            return Result.Success(payment.ToResponse());
        }
        finally
        {
            await _db.Database.ExecuteSqlRawAsync("SELECT set_config('app.bypass_rls','off',false);", cancellationToken);
        }
    }
}
