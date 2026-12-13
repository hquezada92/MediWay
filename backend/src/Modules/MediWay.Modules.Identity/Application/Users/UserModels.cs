namespace MediWay.Modules.Identity.Application.Users;

public sealed record UserResponse(
    Guid Id,
    string Email,
    string? DisplayName,
    Guid? TenantId,
    IReadOnlyList<string> Roles,
    bool IsActive);

/// <summary>
/// Admin-created account. <c>TenantId</c> is honored only for application admins; tenant admins
/// always create users within their own tenant (enforced in the handler).
/// </summary>
public sealed record CreateUserRequest(
    string Email,
    string Password,
    string DisplayName,
    string Role,
    Guid? TenantId = null);
