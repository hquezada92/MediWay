using MediWay.Infrastructure.Audit;
using MediWay.Modules.Appointments.Domain;
using MediWay.Modules.Billing.Domain;
using MediWay.Modules.Identity.Domain;
using MediWay.Modules.Notifications.Domain;
using Shouldly;

namespace MediWay.UnitTests.Infrastructure;

public class AuditTests
{
    [Fact]
    public void ShouldAudit_Includes_Domain_Entities_And_Excludes_Internal_Tables()
    {
        AuditEntryFactory.ShouldAudit(typeof(Appointment)).ShouldBeTrue();
        AuditEntryFactory.ShouldAudit(typeof(Payment)).ShouldBeTrue();

        AuditEntryFactory.ShouldAudit(typeof(AuditLog)).ShouldBeFalse();
        AuditEntryFactory.ShouldAudit(typeof(RefreshToken)).ShouldBeFalse();
        AuditEntryFactory.ShouldAudit(typeof(Notification)).ShouldBeFalse();
        AuditEntryFactory.ShouldAudit(typeof(string)).ShouldBeFalse();
    }

    [Fact]
    public void FormatChangedFields_Filters_Boilerplate_Deduplicates_And_Sorts()
    {
        var formatted = AuditEntryFactory.FormatChangedFields(
            ["Phone", "UpdatedAt", "Email", "UpdatedBy", "Phone", "ConcurrencyStamp", "NationalId"]);

        formatted.ShouldBe("Email, NationalId, Phone");
    }

    [Fact]
    public void FormatChangedFields_Returns_Null_When_Only_Boilerplate_Modified()
    {
        var formatted = AuditEntryFactory.FormatChangedFields(
            ["UpdatedAt", "UpdatedBy", "IsDeleted", "DeletedAt"]);

        formatted.ShouldBeNull();
    }

    [Fact]
    public void FormatChangedFields_Truncates_Safely_At_Max_Length()
    {
        var manyFields = Enumerable.Range(1, 300).Select(i => $"FieldNameNumber_{i:D3}");

        var formatted = AuditEntryFactory.FormatChangedFields(manyFields);

        formatted.ShouldNotBeNull();
        formatted.Length.ShouldBeLessThanOrEqualTo(2000);
        formatted.ShouldEndWith("...");
    }

    [Fact]
    public void RetentionOptions_ComputeCutoff_Respects_Configured_Days_And_Minimum()
    {
        var now = new DateTimeOffset(2026, 12, 16, 12, 0, 0, TimeSpan.Zero);

        var defaultOptions = new AuditRetentionOptions();
        defaultOptions.ComputeCutoff(now).ShouldBe(now.AddDays(-365 * 7));

        var invalidOptions = new AuditRetentionOptions { AuditLogRetentionDays = 0 };
        invalidOptions.ComputeCutoff(now).ShouldBe(now.AddDays(-1));
    }
}
