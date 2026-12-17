using MediWay.Modules.Billing.Application;
using MediWay.Modules.Billing.Providers;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Billing.Endpoints;

/// <summary>Billing: create/send payments, provider webhooks, dev mock simulation.</summary>
public static class PaymentEndpoints
{
    public static IEndpointRouteBuilder MapPaymentEndpoints(
        this IEndpointRouteBuilder app,
        bool includeDevMockEndpoints = false)
    {
        var group = app.MapGroup("/api/v1/billing/payments")
            .RequireAuthorization(MediWayPolicies.AnyAuthenticated)
            .WithTags("Billing");

        group.MapPost("/", async (CreatePaymentRequest request, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.SendAsync(new CreatePaymentCommand(request), ct);
            return result.IsSuccess
                ? Results.Created($"/api/v1/billing/payments/{result.Value!.Id}", result.Value)
                : result.ToHttp();
        })
        .WithName("CreatePayment")
        .WithSummary("Create a payment and generate a hosted checkout link");

        group.MapGet("/", async (Guid? patientId, int? page, int? pageSize, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListPaymentsQuery(patientId) { Page = page ?? 1, PageSize = pageSize ?? 20 }, ct)).ToHttp())
        .WithName("ListPayments")
        .WithSummary("List payments in the caller's tenant");

        group.MapGet("/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new GetPaymentQuery(id), ct)).ToHttp())
        .WithName("GetPayment")
        .WithSummary("Get a payment");

        group.MapPost("/{id:guid}/send-link", async (Guid id, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new SendPaymentLinkCommand(id), ct)).ToHttp())
        .WithName("SendPaymentLink")
        .WithSummary("Email the payment link to the patient");

        // Provider -> MediWay webhook. Anonymous; each provider verifies its own signature in ParseWebhookAsync.
        app.MapPost("/api/v1/billing/webhooks/{provider}", async (string provider, HttpRequest req, ISender sender, CancellationToken ct) =>
        {
            using var reader = new StreamReader(req.Body);
            var payload = await reader.ReadToEndAsync(ct);
            var signature = req.Headers["X-Signature"].ToString();
            return (await sender.SendAsync(new ProcessPaymentWebhookCommand(provider, payload, signature), ct)).ToHttp();
        })
        .WithName("PaymentWebhook")
        .WithTags("Billing")
        .AllowAnonymous();

        // Dev/CI only: simulate the mock provider confirming a payment (never mapped outside Development).
        if (includeDevMockEndpoints)
        {
            app.MapPost("/api/v1/billing/mock/simulate-paid/{providerPaymentId}",
                async (string providerPaymentId, MockPaymentProvider mock, ISender sender, CancellationToken ct) =>
                {
                    mock.MarkPaid(providerPaymentId);
                    return (await sender.SendAsync(
                        new ProcessPaymentWebhookCommand("mock", providerPaymentId, null), ct)).ToHttp();
                })
            .WithName("MockSimulatePaid")
            .WithTags("Billing")
            .WithSummary("DEV/CI: mark a mock payment paid and process its webhook")
            .AllowAnonymous();
        }

        return app;
    }
}
