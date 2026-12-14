using MediWay.Modules.Billing.Domain;
using MediWay.Modules.Billing.Providers;
using Shouldly;

namespace MediWay.UnitTests.Billing;

public class MockPaymentProviderTests
{
    private static Payment NewPayment() => new()
    {
        Id = Guid.NewGuid(),
        Reference = "PAY-TEST-1",
        PatientId = Guid.NewGuid(),
        AmountCents = 7500,
        Currency = "USD",
        Status = PaymentStatus.Pending,
        Provider = "mock",
    };

    [Fact]
    public async Task CreateLink_Returns_Id_And_Url_NotPaid()
    {
        var provider = new MockPaymentProvider();
        var link = await provider.CreatePaymentLinkAsync(NewPayment());

        link.ProviderPaymentId.ShouldNotBeNullOrWhiteSpace();
        link.PaymentUrl.ShouldContain(link.ProviderPaymentId);

        var webhook = await provider.ParseWebhookAsync(link.ProviderPaymentId, null);
        webhook.ShouldNotBeNull();
        webhook!.Paid.ShouldBeFalse();
    }

    [Fact]
    public async Task MarkPaid_Then_Webhook_Reports_Paid()
    {
        var provider = new MockPaymentProvider();
        var link = await provider.CreatePaymentLinkAsync(NewPayment());

        provider.MarkPaid(link.ProviderPaymentId);

        var webhook = await provider.ParseWebhookAsync(link.ProviderPaymentId, null);
        webhook!.Paid.ShouldBeTrue();
    }
}
