using MediWay.Modules.Notifications.Application;
using MediWay.Modules.Notifications.Domain;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using MediWay.SharedKernel.Security;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Notifications.Endpoints;

/// <summary>Notification history + template management endpoints.</summary>
public static class NotificationEndpoints
{
    public static IEndpointRouteBuilder MapNotificationEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/notifications")
            .RequireAuthorization(MediWayPolicies.DoctorOrAbove)
            .WithTags("Notifications");

        group.MapGet("/", async (Guid? appointmentId, int? page, int? pageSize, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListNotificationsQuery(appointmentId) { Page = page ?? 1, PageSize = pageSize ?? 20 }, ct)).ToHttp())
        .WithName("ListNotifications")
        .WithSummary("Notification history (optionally per appointment)");

        var templates = app.MapGroup("/api/v1/notification-templates")
            .WithTags("Notification Templates");

        templates.MapGet("/", async (ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new ListTemplatesQuery(), ct)).ToHttp())
        .RequireAuthorization(MediWayPolicies.TenantAdminOrAbove)
        .WithName("ListNotificationTemplates")
        .WithSummary("List notification templates (auto-generation config)");

        templates.MapPut("/{kind}", async (string kind, UpdateTemplateRequest request, ISender sender, CancellationToken ct) =>
        {
            if (!Enum.TryParse<NotificationKind>(kind, true, out var parsed))
            {
                return Results.BadRequest(new { error = $"Unknown notification kind '{kind}'." });
            }

            return (await sender.SendAsync(new UpdateTemplateCommand(parsed, request), ct)).ToHttp();
        })
        .RequireAuthorization(MediWayPolicies.AppAdminOnly)
        .WithName("UpdateNotificationTemplate")
        .WithSummary("Update a notification template / toggle auto-generation (app admin)");

        return app;
    }
}
