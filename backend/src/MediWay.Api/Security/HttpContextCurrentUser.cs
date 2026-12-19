using System.Security.Claims;
using MediWay.SharedKernel.Security;

namespace MediWay.Api.Security;

/// <summary>Exposes the authenticated user's identity for audit stamping and role checks.</summary>
public sealed class HttpContextCurrentUser : ICurrentUser
{
    private readonly IHttpContextAccessor _accessor;

    public HttpContextCurrentUser(IHttpContextAccessor accessor) => _accessor = accessor;

    public bool IsAuthenticated =>
        _accessor.HttpContext?.User?.Identity?.IsAuthenticated ?? false;

    public string? UserId =>
        _accessor.HttpContext?.User?.FindFirstValue(ClaimTypes.NameIdentifier);

    public string? UserName =>
        _accessor.HttpContext?.User?.FindFirstValue(ClaimTypes.Name)
        ?? _accessor.HttpContext?.User?.Identity?.Name;

    public bool IsInRole(string role) =>
        _accessor.HttpContext?.User?.IsInRole(role) ?? false;
}
