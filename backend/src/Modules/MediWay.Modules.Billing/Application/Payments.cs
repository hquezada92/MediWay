using FluentValidation;
using MediWay.Infrastructure.Persistence;
using MediWay.Modules.Billing.Domain;
using MediWay.Modules.Billing.Providers;
using MediWay.SharedKernel.Common.Paging;
using MediWay.SharedKernel.Common.Results;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Domain;
using Microsoft.EntityFrameworkCore;

namespace MediWay.Modules.Billing.Application;

public sealed record CreatePaymentCommand(CreatePaymentRequest Request) : IRequest<Result<PaymentResponse>>;

public sealed class CreatePaymentCommandValidator : AbstractValidator<CreatePaymentCommand>
{
    public CreatePaymentCommandValidator()
    {
        RuleFor(x => x.Request.PatientId).NotEmpty();
        RuleFor(x => x.Request.AmountCents).GreaterThan(0).WithMessage("Amount must be positive.");
    }
}

public sealed class CreatePaymentCommandHandler : IRequestHandler<CreatePaymentCommand, Result<PaymentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IPaymentProvider _provider;

    public CreatePaymentCommandHandler(MediWayDbContext db, IPaymentProvider provider)
    {
        _db = db;
        _provider = provider;
    }

    public async Task<Result<PaymentResponse>> Handle(CreatePaymentCommand request, CancellationToken cancellationToken)
    {
        var payment = new Payment
        {
            Id = Guid.NewGuid(),
            Reference = $"PAY-{DateTimeOffset.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}",
            PatientId = request.Request.PatientId,
            AppointmentId = request.Request.AppointmentId,
            AmountCents = request.Request.AmountCents,
            Currency = "USD",
            Status = PaymentStatus.Pending,
            Provider = _provider.Name,
            Description = request.Request.Description,
        };

        var link = await _provider.CreatePaymentLinkAsync(payment, cancellationToken);
        payment.ProviderPaymentId = link.ProviderPaymentId;
        payment.PaymentUrl = link.PaymentUrl;

        _db.Set<Payment>().Add(payment);
        await _db.SaveChangesAsync(cancellationToken);

        return Result.Success(payment.ToResponse());
    }
}

public sealed record SendPaymentLinkCommand(Guid PaymentId) : IRequest<Result<PaymentResponse>>;

/// <summary>Sends the payment link to the patient via the Phase-6 notification seam.</summary>
public sealed class SendPaymentLinkCommandHandler : IRequestHandler<SendPaymentLinkCommand, Result<PaymentResponse>>
{
    private readonly MediWayDbContext _db;
    private readonly IDomainEventPublisher _events;

    public SendPaymentLinkCommandHandler(MediWayDbContext db, IDomainEventPublisher events)
    {
        _db = db;
        _events = events;
    }

    public async Task<Result<PaymentResponse>> Handle(SendPaymentLinkCommand request, CancellationToken cancellationToken)
    {
        var payment = await _db.Set<Payment>().FirstOrDefaultAsync(p => p.Id == request.PaymentId, cancellationToken);
        if (payment is null)
        {
            return Result.Failure<PaymentResponse>("not_found", $"Payment '{request.PaymentId}' was not found.");
        }

        if (string.IsNullOrWhiteSpace(payment.PaymentUrl))
        {
            return Result.Failure<PaymentResponse>("invalid_state", "Payment has no link to send.");
        }

        await _events.PublishAsync(new PaymentLinkSent(
            payment.Id, payment.TenantId, payment.PatientId, payment.AmountCents, payment.Currency,
            payment.PaymentUrl, DateTimeOffset.UtcNow), cancellationToken);

        return Result.Success(payment.ToResponse());
    }
}

public sealed record GetPaymentQuery(Guid Id) : IRequest<Result<PaymentResponse>>;

public sealed class GetPaymentQueryHandler : IRequestHandler<GetPaymentQuery, Result<PaymentResponse>>
{
    private readonly MediWayDbContext _db;

    public GetPaymentQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PaymentResponse>> Handle(GetPaymentQuery request, CancellationToken cancellationToken)
    {
        var payment = await _db.Set<Payment>().AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);

        return payment is null
            ? Result.Failure<PaymentResponse>("not_found", $"Payment '{request.Id}' was not found.")
            : Result.Success(payment.ToResponse());
    }
}

public sealed record ListPaymentsQuery(Guid? PatientId) : PagedQuery, IRequest<Result<PagedResult<PaymentResponse>>>;

public sealed class ListPaymentsQueryHandler : IRequestHandler<ListPaymentsQuery, Result<PagedResult<PaymentResponse>>>
{
    private readonly MediWayDbContext _db;

    public ListPaymentsQueryHandler(MediWayDbContext db) => _db = db;

    public async Task<Result<PagedResult<PaymentResponse>>> Handle(ListPaymentsQuery request, CancellationToken cancellationToken)
    {
        var query = _db.Set<Payment>().AsNoTracking().AsQueryable();
        if (request.PatientId is not null)
        {
            query = query.Where(p => p.PatientId == request.PatientId);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var entities = await query
            .OrderByDescending(p => p.CreatedAt)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        var items = entities.Select(p => p.ToResponse()).ToList();
        return Result.Success(new PagedResult<PaymentResponse>(items, request.Page, request.PageSize, totalCount));
    }
}
