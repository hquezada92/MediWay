using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Shouldly;

namespace MediWay.IntegrationTests;

/// <summary>
/// End-to-end verification of enriched notifications and per-user read tracking:
/// - Appointment & payment notifications carry patient name, appointment details, and payment amount/reference
/// - Unread counts and read receipts are tracked independently per user (Doctor vs Assistant)
/// - Mark read, mark all read, unreadOnly filter, and single-notification detail endpoint work cleanly
/// - Cross-tenant isolation prevents another clinic from viewing or marking notifications
/// </summary>
public class NotificationCenterTests : IClassFixture<MediWayFactory>
{
    private readonly MediWayFactory _factory;
    private readonly HttpClient _client;

    public NotificationCenterTests(MediWayFactory factory)
    {
        _factory = factory;
        _client = factory.CreateClient();
    }

    private record LoginPayload(string AccessToken, string RefreshToken);

    private record Paged<T>(List<T> Items, int Page, int PageSize, int TotalCount);

    private record PatientDto(Guid Id, string FirstName, string LastName);

    private record AppointmentDto(Guid Id, Guid PatientId);

    private record PaymentDto(Guid Id, string Reference, Guid? AppointmentId);

    private record UnreadCountDto(int UnreadCount);

    private record NotificationDto(
        Guid Id,
        string Kind,
        Guid? AppointmentId,
        Guid? PatientId,
        string? PatientName,
        string? DoctorName,
        string Title,
        string Body,
        string Status,
        DateTimeOffset? AppointmentScheduledAt,
        Guid? PaymentId,
        string? PaymentReference,
        long? PaymentAmountCents,
        string? PaymentCurrency,
        string? PaymentStatus,
        bool IsRead,
        DateTimeOffset? ReadAt);

    private async Task<string> LoginAsync(string email)
    {
        var response = await _client.PostAsJsonAsync("/api/v1/auth/login", new { email, password = "MediWay#Dev1" });
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var payload = (await response.Content.ReadFromJsonAsync<LoginPayload>())!;
        return payload.AccessToken;
    }

    private HttpClient Authed(string token)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    [Fact]
    public async Task Notifications_Are_Enriched_With_Patient_Appointment_And_Payment_Context_And_PerUser_Reads()
    {
        using var doctor = Authed(await LoginAsync("doctor@democlinic.local"));
        using var assistant = Authed(await LoginAsync("assistant@democlinic.local"));
        using var secondDoctor = Authed(await LoginAsync("doctor@secondclinic.local"));

        var patients = await doctor.GetFromJsonAsync<Paged<PatientDto>>("/api/v1/patients");
        var patient = patients!.Items[0];

        // 1. Schedule an appointment -> triggers AppointmentScheduled notification
        var apptResp = await doctor.PostAsJsonAsync("/api/v1/appointments", new
        {
            patientId = patient.Id,
            scheduledAt = DateTimeOffset.UtcNow.AddDays(6),
            durationMinutes = 30,
            reason = "Annual checkup",
        });
        apptResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var appt = (await apptResp.Content.ReadFromJsonAsync<AppointmentDto>())!;

        // 2. Create a payment linked to that appointment and send payment link -> triggers Payment notification
        var payResp = await doctor.PostAsJsonAsync("/api/v1/billing/payments", new
        {
            patientId = patient.Id,
            appointmentId = appt.Id,
            amountCents = 4500,
            currency = "USD",
            description = "Consultation fee",
        });
        payResp.StatusCode.ShouldBe(HttpStatusCode.Created);
        var payment = (await payResp.Content.ReadFromJsonAsync<PaymentDto>())!;

        (await doctor.PostAsync($"/api/v1/billing/payments/{payment.Id}/send-link", null))
            .StatusCode.ShouldBe(HttpStatusCode.OK);

        // 3. List enriched notifications
        var list = await doctor.GetFromJsonAsync<Paged<NotificationDto>>("/api/v1/notifications?pageSize=50");
        list.ShouldNotBeNull();

        var apptNotif = list.Items.FirstOrDefault(n => n.AppointmentId == appt.Id && n.Kind == "AppointmentScheduled");
        apptNotif.ShouldNotBeNull();
        apptNotif.PatientName.ShouldBe($"{patient.FirstName} {patient.LastName}");
        apptNotif.DoctorName.ShouldNotBeNullOrWhiteSpace();
        apptNotif.AppointmentScheduledAt.ShouldNotBeNull();
        apptNotif.IsRead.ShouldBeFalse();

        var payNotif = list.Items.FirstOrDefault(n => n.PaymentId == payment.Id);
        payNotif.ShouldNotBeNull();
        payNotif.PatientName.ShouldBe($"{patient.FirstName} {patient.LastName}");
        payNotif.AppointmentId.ShouldBe(appt.Id);
        payNotif.PaymentReference.ShouldBe(payment.Reference);
        payNotif.PaymentAmountCents.ShouldBe(4500);
        payNotif.PaymentCurrency.ShouldBe("USD");
        payNotif.Body.ShouldContain("45.00");
        payNotif.IsRead.ShouldBeFalse();

        // 4. Single notification detail endpoint
        var detail = await doctor.GetFromJsonAsync<NotificationDto>($"/api/v1/notifications/{payNotif.Id}");
        detail.ShouldNotBeNull();
        detail.Id.ShouldBe(payNotif.Id);
        detail.PaymentReference.ShouldBe(payment.Reference);

        // 5. Per-user read tracking: Doctor marks payNotif read; Assistant still sees it unread!
        var docBefore = await doctor.GetFromJsonAsync<UnreadCountDto>("/api/v1/notifications/unread-count");
        var asstBefore = await assistant.GetFromJsonAsync<UnreadCountDto>("/api/v1/notifications/unread-count");
        docBefore!.UnreadCount.ShouldBeGreaterThanOrEqualTo(2);
        asstBefore!.UnreadCount.ShouldBeGreaterThanOrEqualTo(2);

        (await doctor.PostAsync($"/api/v1/notifications/{payNotif.Id}/read", null))
            .StatusCode.ShouldBe(HttpStatusCode.OK);

        var docAfterOne = await doctor.GetFromJsonAsync<UnreadCountDto>("/api/v1/notifications/unread-count");
        var asstAfterDocRead = await assistant.GetFromJsonAsync<UnreadCountDto>("/api/v1/notifications/unread-count");
        docAfterOne!.UnreadCount.ShouldBe(docBefore.UnreadCount - 1);
        asstAfterDocRead!.UnreadCount.ShouldBe(asstBefore.UnreadCount);

        // UnreadOnly filter excludes the read notification for doctor
        var docUnread = await doctor.GetFromJsonAsync<Paged<NotificationDto>>("/api/v1/notifications?unreadOnly=true&pageSize=50");
        docUnread!.Items.ShouldNotContain(n => n.Id == payNotif.Id);
        docUnread.Items.ShouldContain(n => n.Id == apptNotif.Id);

        // 6. Doctor marks all read -> unread count drops to 0; Assistant remains unaffected
        (await doctor.PostAsync("/api/v1/notifications/read-all", null)).StatusCode.ShouldBe(HttpStatusCode.OK);
        (await doctor.GetFromJsonAsync<UnreadCountDto>("/api/v1/notifications/unread-count"))!.UnreadCount.ShouldBe(0);
        (await assistant.GetFromJsonAsync<UnreadCountDto>("/api/v1/notifications/unread-count"))!.UnreadCount.ShouldBe(asstBefore.UnreadCount);

        // 7. Cross-tenant isolation: Second Clinic gets 404 on Demo Clinic's notification
        (await secondDoctor.GetAsync($"/api/v1/notifications/{payNotif.Id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await secondDoctor.PostAsync($"/api/v1/notifications/{payNotif.Id}/read", null)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }
}
