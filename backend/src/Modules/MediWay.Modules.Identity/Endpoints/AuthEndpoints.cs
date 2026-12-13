using MediWay.Modules.Identity.Application.Auth;
using MediWay.SharedKernel.Cqrs;
using MediWay.SharedKernel.Http;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace MediWay.Modules.Identity.Endpoints;

/// <summary>Authentication endpoints: login, refresh, logout.</summary>
public static class AuthEndpoints
{
    public static IEndpointRouteBuilder MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/v1/auth").WithTags("Auth");

        group.MapPost("/login", async (LoginRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new LoginCommand(request), ct)).ToHttp())
        .WithName("Login")
        .WithSummary("Exchange email + password for JWT access + refresh tokens")
        .AllowAnonymous();

        group.MapPost("/refresh", async (RefreshRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new RefreshCommand(request), ct)).ToHttp())
        .WithName("RefreshToken")
        .WithSummary("Rotate a refresh token and issue a new access token")
        .AllowAnonymous();

        group.MapPost("/logout", async (RefreshRequest request, ISender sender, CancellationToken ct) =>
            (await sender.SendAsync(new LogoutCommand(request.RefreshToken), ct)).ToHttp())
        .WithName("Logout")
        .WithSummary("Revoke a refresh token")
        .RequireAuthorization();

        return app;
    }
}
